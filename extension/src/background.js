// pic_yomi extension background: talks to the desktop app's local API (127.0.0.1:7331).
// Content scripts never call the API directly; they message this worker, which holds the token.

const API = 'http://127.0.0.1:7331';
const api = typeof browser !== 'undefined' ? browser : chrome;

let token = null;

// Image hosts that refuse a download unless it says it comes from their site
// (pixiv answers 403 otherwise). Only this extension's own requests
// (tabIds -1) are changed; pages you browse are not touched.
const REFERERS = [{ domains: ['pximg.net'], referer: 'https://www.pixiv.net/' }];

async function setReferers() {
  const dnr = api.declarativeNetRequest;
  if (!dnr?.updateSessionRules) return;
  const rules = REFERERS.map((r, i) => ({
    id: 100 + i,
    priority: 1,
    action: { type: 'modifyHeaders', requestHeaders: [{ header: 'Referer', operation: 'set', value: r.referer }] },
    condition: { requestDomains: r.domains, tabIds: [-1], resourceTypes: ['xmlhttprequest', 'other'] },
  }));
  try {
    await dnr.updateSessionRules({ removeRuleIds: rules.map((r) => r.id), addRules: rules });
  } catch (e) {
    console.warn('pic_yomi: referer rules', e);
  }
}
const referersReady = setReferers();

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

async function fetchImage(src) {
  await referersReady;
  let lastStatus = 0;
  const preferred = preferOriginal(src);
  for (const url of preferred === src ? [src] : [preferred, src]) {
    try {
      const r = await fetch(url, { credentials: 'include' });
      if (r.ok) return { key: url, data: toBase64(await r.arrayBuffer()) };
      lastStatus = r.status;
    } catch (_) {}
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
  async ocr({ src, dataUrl }) {
    if (dataUrl) return { key: src, page: await call('/api/ocr', { method: 'POST', body: { image: dataUrl, key: src } }) };
    const img = await fetchImage(src);
    return { key: img.key, page: await call('/api/ocr', { method: 'POST', body: { image: img.data, key: img.key } }) };
  },
  lookup: ({ text, offset }) => call('/api/lookup', { method: 'POST', body: { text, offset } }),
  explain: (req) => call('/api/explain', { method: 'POST', body: req }),
  addCard: (req) => call('/api/cards', { method: 'POST', body: req }),
  stats: () => call('/api/stats'),
  health: async () => (await fetch(`${API}/health`)).json(),
};

api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const h = handlers[msg && msg.type];
  if (!h) return false;
  Promise.resolve(h(msg.payload || {}))
    .then((data) => sendResponse({ ok: true, data }))
    .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
  return true; // async response
});
