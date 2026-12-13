// pic_yomi extension background: talks to the desktop app's local API (127.0.0.1:7331).
// Content scripts never call the API directly; they message this worker, which holds the token.

const API = 'http://127.0.0.1:7331';
const api = typeof browser !== 'undefined' ? browser : chrome;

let token = null;

// Image hosts that refuse a download unless it says it comes from their site
// (pixiv / hitomi answer 403 otherwise). Only this extension's own requests
// (tabIds -1) are changed; pages you browse are not touched.
const REFERERS = [
  { domains: ['pximg.net'], referer: 'https://www.pixiv.net/' },
  { domains: ['gold-usergeneratedcontent.net', 'hitomi.la'], referer: 'https://hitomi.la/' },
];

const RESOURCE_TYPES = ['xmlhttprequest', 'other', 'image'];
let nextDynamicRuleId = 200;

async function setReferers() {
  const dnr = api.declarativeNetRequest;
  if (!dnr?.updateSessionRules) return;
  const rules = REFERERS.map((r, i) => ({
    id: 100 + i,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        { header: 'Referer', operation: 'set', value: r.referer },
        { header: 'Origin', operation: 'remove' },
      ],
    },
    condition: { requestDomains: r.domains, tabIds: [-1], resourceTypes: RESOURCE_TYPES },
  }));
  try {
    await dnr.updateSessionRules({ removeRuleIds: rules.map((r) => r.id), addRules: rules });
  } catch (e) {
    console.warn('pic_yomi: referer rules', e);
  }
}
const referersReady = setReferers();

/** Temporarily spoof Referer to the originating page's origin for an image host. */
async function withPageReferer(imgUrl, pageUrl, fn) {
  const dnr = api.declarativeNetRequest;
  if (!dnr?.updateSessionRules || !pageUrl) return fn();
  let domain, referer;
  try {
    domain = new URL(imgUrl).hostname;
    const pu = new URL(pageUrl);
    if (pu.protocol !== 'http:' && pu.protocol !== 'https:') return fn();
    referer = `${pu.origin}/`;
  } catch (_) {
    return fn();
  }
  const id = 200 + (nextDynamicRuleId++ % 50);
  try {
    await dnr.updateSessionRules({
      removeRuleIds: [id],
      addRules: [
        {
          id,
          priority: 2,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [
              { header: 'Referer', operation: 'set', value: referer },
              { header: 'Origin', operation: 'remove' },
            ],
          },
          condition: { requestDomains: [domain], tabIds: [-1], resourceTypes: RESOURCE_TYPES },
        },
      ],
    });
    return await fn();
  } finally {
    dnr.updateSessionRules({ removeRuleIds: [id] }).catch(() => {});
  }
}

async function loadToken() {
  if (token) return token;
  const stored = await api.storage.local.get('token');
  if (stored.token) {
    token = stored.token;
    return token;
  }
  return pair();
}

/** Ask the desktop app for its pairing token (only answered for callers on this Mac). */
async function pair() {
  const r = await fetch(`${API}/api/pair-local`);
  if (!r.ok) throw new Error(`pairing failed (${r.status})`);
  token = (await r.json()).token;
  await api.storage.local.set({ token });
  return token;
}

async function call(path, { method = 'GET', body } = {}, retry = true) {
  const t = await loadToken();
  let r;
  try {
    r = await fetch(API + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    throw new Error('pic_yomi 桌面程序没有运行');
  }
  if (r.status === 401 && retry) {
    token = null;
    await api.storage.local.remove('token');
    await pair();
    return call(path, { method, body }, false);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

/** X serves downscaled images by default; OCR reads the original much better. */
function preferOriginal(src) {
  try {
    const u = new URL(src);
    if (u.hostname === 'pbs.twimg.com' && u.pathname.startsWith('/media/')) {
      u.searchParams.set('name', 'orig');
      return u.href;
    }
  } catch (_) {}
  return src;
}

function toBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Formats picyomi-core decodes natively (JPEG, PNG, WebP, GIF, BMP). */
function isCoreImage(buf) {
  const b = new Uint8Array(buf, 0, Math.min(buf.byteLength, 12));
  if (b.length < 4) return false;
  if (b[0] === 0xff && b[1] === 0xd8) return true; // JPEG
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return true; // PNG
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return true; // GIF
  if (b[0] === 0x42 && b[1] === 0x4d) return true; // BMP
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    return true; // WebP
  }
  return false;
}

/** Convert browser-only formats (e.g. AVIF on hitomi.la) to JPEG before sending to core. */
async function encodeForCore(blob) {
  const buf = await blob.arrayBuffer();
  if (isCoreImage(buf)) return toBase64(buf);
  const bmp = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(bmp.width, bmp.height);
    canvas.getContext('2d').drawImage(bmp, 0, 0);
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    return toBase64(await out.arrayBuffer());
  } finally {
    bmp.close();
  }
}

async function fetchImage(src, pageUrl) {
  await referersReady;
  let lastStatus = 0;
  const preferred = preferOriginal(src);
  for (const url of preferred === src ? [src] : [preferred, src]) {
    try {
      const r = await fetch(url, { credentials: 'include' });
      if (r.ok) return { key: url, data: await encodeForCore(await r.blob()) };
      lastStatus = r.status;
    } catch (_) {}
    // Retry with the current page's origin as Referer (covers hotlink-protected CDNs).
    if (pageUrl) {
      try {
        const r = await withPageReferer(url, pageUrl, () => fetch(url, { credentials: 'include' }));
        if (r.ok) return { key: url, data: await encodeForCore(await r.blob()) };
        lastStatus = r.status;
      } catch (_) {}
    }
  }
  throw new Error(lastStatus ? `无法下载图片（${lastStatus}）` : '无法下载图片');
}

/** Pronunciation clip as base64 (message passing is JSON in Chrome). */
async function audio({ e = '', r = '', s = '' }, retry = true) {
  const t = await loadToken();
  const q = new URLSearchParams({ e, r, s });
  let res;
  try {
    res = await fetch(`${API}/api/audio?${q}`, { headers: { Authorization: `Bearer ${t}` } });
  } catch (_) {
    throw new Error('pic_yomi 桌面程序没有运行');
  }
  if (res.status === 401 && retry) {
    token = null;
    await api.storage.local.remove('token');
    await pair();
    return audio({ e, r, s }, false);
  }
  if (!res.ok) throw new Error(`没有找到发音（${res.status}）`);
  return { mime: res.headers.get('content-type') || 'audio/mpeg', data: toBase64(await res.arrayBuffer()), source: res.headers.get('x-audio-source') };
}

const handlers = {
  audio,
  async ocr({ src, dataUrl }, sender) {
    if (dataUrl) return { key: src, page: await call('/api/ocr', { method: 'POST', body: { image: dataUrl, key: src } }) };
    const pageUrl = sender?.url || sender?.tab?.url || '';
    const img = await fetchImage(src, pageUrl);
    return { key: img.key, page: await call('/api/ocr', { method: 'POST', body: { image: img.data, key: img.key } }) };
  },
  lookup: ({ text, offset }) => call('/api/lookup', { method: 'POST', body: { text, offset } }),
  explain: (req) => call('/api/explain', { method: 'POST', body: req }),
  addCard: (req) => call('/api/cards', { method: 'POST', body: req }),
  stats: () => call('/api/stats'),
  health: async () => (await fetch(`${API}/health`)).json(),
};

api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const h = handlers[msg && msg.type];
  if (!h) return false;
  Promise.resolve(h(msg.payload || {}, sender))
    .then((data) => sendResponse({ ok: true, data }))
    .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
  return true; // async response
});
