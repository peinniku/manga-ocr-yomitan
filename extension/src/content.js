// pic_yomi content script.
//  - Shift + hover an image  → OCR it (desktop app), keep an invisible per-character layer over it.
//  - Shift + hover OCR'd text or any page text → dictionary popup with Chinese explanation and "add to word list".
(() => {
  'use strict';
  if (window.__picyomi) return;
  window.__picyomi = true;

  const api = typeof browser !== 'undefined' ? browser : chrome;
  const MIN_DIM = 200;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');

  function send(type, payload) {
    return new Promise((resolve, reject) => {
      api.runtime.sendMessage({ type, payload }, (res) => {
        const err = api.runtime.lastError;
        if (err) return reject(new Error(err.message));
        if (!res) return reject(new Error('no response'));
        res.ok ? resolve(res.data) : reject(new Error(res.error));
      });
    });
  }

  // ---------------------------------------------------------------- styles
  // Overlay glyphs live in the page, so they are styled through the CSSOM
  // (allowed under strict CSP). Everything else (popup, toast, highlight,
  // scan feedback) lives in one closed shadow root.
  function css(el, styles) {
    for (const [k, v] of Object.entries(styles)) el.style.setProperty(k, v, 'important');
    return el;
  }

  const EASE = 'cubic-bezier(.2,.8,.2,1)';
  const STYLE = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .ui { --bg: rgba(255,255,255,.94); --fg: #1c1c1f; --muted: #6b6b75; --line: rgba(0,0,0,.09); --soft: rgba(0,0,0,.045);
      --accent: #3b5bdb; --accent-soft: rgba(59,91,219,.11); --mark: rgba(255,196,0,.36);
      font: 14px/1.6 "Hiragino Sans","Noto Sans JP","PingFang SC",system-ui,sans-serif; color: var(--fg); }
    @media (prefers-color-scheme: dark) {
      .ui { --bg: rgba(32,32,36,.93); --fg: #ececf0; --muted: #9d9da7; --line: rgba(255,255,255,.1); --soft: rgba(255,255,255,.06);
        --accent: #8296ff; --accent-soft: rgba(130,150,255,.16); --mark: rgba(255,196,0,.3); }
    }

    /* popup */
    .pop { position: fixed; z-index: 2147483647; width: 384px; max-height: 460px; overflow: auto; overscroll-behavior: contain; pointer-events: auto;
      background: var(--bg); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px 12px;
      box-shadow: 0 1px 2px rgba(0,0,0,.06), 0 10px 28px rgba(0,0,0,.14), 0 28px 56px rgba(0,0,0,.08);
      -webkit-backdrop-filter: blur(22px) saturate(1.6); backdrop-filter: blur(22px) saturate(1.6);
      scrollbar-width: thin; scrollbar-color: var(--line) transparent;
      display: none; opacity: 0; transform: scale(.96); transform-origin: var(--ox, 0) var(--oy, 0);
      transition: opacity .14s ease-out, transform .2s ${EASE}; }
    .pop.open { opacity: 1; transform: none; }
    .pop.closing { transition-duration: .1s, .1s; }
    .body.swap { animation: swap .16s ease-out; }
    @keyframes swap { from { opacity: .35; } }

    .head { display: flex; align-items: center; gap: 8px; }
    .title { display: flex; align-items: baseline; gap: 8px; min-width: 0; flex-wrap: wrap; }
    .word { font-size: 24px; font-weight: 700; letter-spacing: .01em; line-height: 1.25; }
    .reading { color: var(--muted); font-size: 14px; }
    .meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 4px; font-size: 11.5px; color: var(--muted); }
    .pill { background: var(--soft); border-radius: 999px; padding: 1px 8px; }
    .muted { color: var(--muted); font-size: 12px; }

    button { font: inherit; color: inherit; border: 0; background: transparent; cursor: pointer; -webkit-tap-highlight-color: transparent; }
    .say { opacity: .55; padding: 4px; line-height: 0; border-radius: 7px; align-self: center;
      transition: opacity .12s, background-color .12s, transform .1s ease-out; }
    .say:active { transform: scale(.9); }
    .say.busy { animation: pulse .8s ease-in-out infinite alternate; }
    .say svg { width: 16px; height: 16px; }
    @keyframes pulse { from { opacity: .25; } to { opacity: .7; } }

    .add { margin-left: auto; flex: none; border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 600; line-height: 1;
      background: var(--accent); color: #fff; transition: transform .1s ease-out, background-color .2s, color .2s; }
    .add:active { transform: scale(.96); }
    .add[disabled] { cursor: default; }
    .add.busy { opacity: .7; }
    .add.done { background: var(--accent-soft); color: var(--accent); }
    .add.done.fresh { animation: pop .3s ${EASE}; }
    @keyframes pop { 0% { transform: scale(.9); } 60% { transform: scale(1.04); } 100% { transform: none; } }

    .tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; margin: 10px -16px 0; padding: 0 16px; }
    .tabs::-webkit-scrollbar { display: none; }
    .tab { flex: none; border-radius: 999px; padding: 3px 10px; font-size: 12px; background: var(--soft); color: var(--muted);
      transition: background-color .12s, color .12s; }
    .tab.on { background: var(--accent-soft); color: var(--accent); font-weight: 600; }

    .dict { margin: 12px 0 4px; font-size: 11px; letter-spacing: .06em; color: var(--muted); }
    .defs { font-size: 13.5px; }
    .defs ul, .defs ol { margin: 2px 0; padding-left: 18px; }
    .defs a { color: var(--accent); cursor: pointer; text-decoration: none; }
    ruby rt { font-size: 9px; }

    .row { display: flex; gap: 6px; align-items: center; margin-top: 10px; }
    .ask { border-radius: 999px; padding: 4px 11px; font-size: 12px; background: var(--soft); transition: background-color .12s, transform .1s ease-out; }
    .ask:active { transform: scale(.96); }
    .zh { background: var(--soft); border-radius: 10px; padding: 10px 12px; margin-top: 10px; font-size: 13px; animation: rise .22s ${EASE}; }
    .zh .ex { margin-top: 6px; }
    .zh .tr { margin-top: 4px; }
    .sk { height: 9px; border-radius: 5px; margin: 6px 0; background: linear-gradient(90deg, var(--soft) 25%, var(--line) 50%, var(--soft) 75%);
      background-size: 300% 100%; animation: shimmer 1.3s linear infinite; }
    .sk:nth-child(2) { width: 82%; } .sk:nth-child(3) { width: 58%; }
    @keyframes shimmer { from { background-position: 100% 0; } to { background-position: -200% 0; } }
    @keyframes rise { from { opacity: 0; transform: translateY(4px); } }

    @media (hover: hover) and (pointer: fine) {
      .say:hover { opacity: 1; background: var(--soft); }
      .tab:not(.on):hover { color: var(--fg); background: var(--line); }
      .ask:hover { background: var(--line); }
      .add:not([disabled]):hover { filter: brightness(1.08); }
    }

    /* the matched word on the page */
    .mark { position: fixed; z-index: 2147483646; pointer-events: none; border-radius: 3px; background: var(--mark);
      animation: fadein .1s ease-out; }
    @keyframes fadein { from { opacity: 0; } }

    /* OCR feedback: a pulsing frame while reading, then the found text flashes once */
    .scan { position: fixed; z-index: 2147483645; pointer-events: none; border-radius: 6px;
      box-shadow: inset 0 0 0 2px var(--accent), 0 0 0 4px var(--accent-soft); animation: scan .9s ease-in-out infinite alternate; }
    @keyframes scan { from { opacity: .25; } to { opacity: .9; } }
    .scan.done { animation: none; opacity: 0; transition: opacity .25s ease-out; }
    .blk { position: fixed; z-index: 2147483645; pointer-events: none; border-radius: 5px;
      background: var(--accent-soft); box-shadow: inset 0 0 0 1.5px var(--accent); opacity: 0;
      animation: blk 1.1s ease-out forwards; }
    @keyframes blk { 0% { opacity: 0; transform: scale(.97); } 18% { opacity: 1; transform: none; } 65% { opacity: 1; } 100% { opacity: 0; } }

    /* toast */
    .toast { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; display: flex; align-items: center; gap: 8px;
      padding: 8px 14px; border-radius: 999px; background: rgba(26,26,30,.9); color: #fff; font-size: 13px; line-height: 1.3;
      -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); box-shadow: 0 8px 24px rgba(0,0,0,.22); pointer-events: none;
      opacity: 0; transform: translateY(8px) scale(.98); transition: opacity .18s ease-out, transform .24s ${EASE}; }
    .toast.show { opacity: 1; transform: none; }
    .toast.err { background: rgba(176,38,38,.92); }
    .spin { width: 12px; height: 12px; border-radius: 50%; border: 2px solid rgba(255,255,255,.3); border-top-color: #fff; animation: spin .7s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }

    @media (prefers-reduced-motion: reduce) {
      .pop, .toast { transform: none !important; }
      .body.swap, .zh, .add.done.fresh, .blk { animation-duration: 0s !important; }
      .scan, .sk, .say.busy { animation: none !important; }
    }
  `;

  const VOID_FS = /^(IMG|VIDEO|CANVAS|IFRAME|OBJECT|EMBED)$/;
  let host, root, ui;

  /** Container that paints above any active HTML5 fullscreen element. */
  function uiParent() {
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    if (fs && !VOID_FS.test(fs.tagName)) return fs;
    return document.documentElement;
  }

  /** Keep <picyomi-ui> visible in the Top Layer during fullscreen (and back on exit). */
  function mountHost() {
    if (!host) return;
    const fs = document.fullscreenElement || document.webkitFullscreenElement;
    const target = uiParent();
    if (host.parentNode !== target) target.appendChild(host);
    // If a void element like <img> itself is fullscreened, it cannot hold children;
    // promote <picyomi-ui> to the Top Layer via the Popover API instead.
    const needPopover = !!fs && VOID_FS.test(fs.tagName);
    if (needPopover && typeof host.showPopover === 'function') {
      if (host.getAttribute('popover') !== 'manual') {
        host.setAttribute('popover', 'manual');
        css(host, {
          position: 'fixed', inset: '0', width: '0', height: '0',
          margin: '0', padding: '0', border: '0', background: 'transparent',
          overflow: 'visible', 'pointer-events': 'none',
        });
      }
      try { if (!host.matches(':popover-open')) host.showPopover(); } catch (_) {}
    } else if (host.hasAttribute('popover')) {
      try { host.hidePopover(); } catch (_) {}
      host.removeAttribute('popover');
      host.removeAttribute('style');
    }
  }

  function ensureUi() {
    if (!host) {
      host = document.createElement('picyomi-ui');
      root = host.attachShadow({ mode: 'closed' });
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(STYLE);
      root.adoptedStyleSheets = [sheet];
      ui = document.createElement('div');
      ui.className = 'ui';
      root.appendChild(ui);
    }
    mountHost();
  }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // ---------------------------------------------------------------- status toast
  let toast, toastTimer;
  function status(text, ms = 1600, kind = '') {
    ensureUi();
    if (!toast) {
      toast = el('div', 'toast');
      ui.appendChild(toast);
    }
    toast.replaceChildren();
    if (kind === 'busy') toast.append(el('span', 'spin'));
    toast.append(el('span', null, text));
    toast.classList.toggle('err', kind === 'error');
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), ms);
  }

  // ---------------------------------------------------------------- OCR overlays
  /** img -> { key, page, layer, cleanup } */
  const overlays = new Map();
  const pending = new WeakSet();
  let showText = false;
  let lastImg = null;

  function imgSrc(img) {
    return img.currentSrc || img.src || '';
  }

  function eligible(img) {
    return img instanceof HTMLImageElement && (img.naturalWidth >= MIN_DIM || img.naturalHeight >= MIN_DIM) && imgSrc(img);
  }

  /** A pulsing frame over the image while it is read. */
  function scanFrame(img) {
    ensureUi();
    const r = img.getBoundingClientRect();
    const f = el('div', 'scan');
    Object.assign(f.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    ui.appendChild(f);
    return () => {
      f.classList.add('done');
      setTimeout(() => f.remove(), 300);
    };
  }

  /** Flash the text blocks just found, so it is clear where to point. */
  function flashBlocks(img, page) {
    const r = img.getBoundingClientRect();
    const sx = r.width / page.width, sy = r.height / page.height;
    page.blocks.slice(0, 40).forEach((b, i) => {
      const [x0, y0, x1, y1] = b.box;
      const d = el('div', 'blk');
      Object.assign(d.style, {
        left: `${r.left + x0 * sx - 3}px`, top: `${r.top + y0 * sy - 3}px`,
        width: `${(x1 - x0) * sx + 6}px`, height: `${(y1 - y0) * sy + 6}px`,
        animationDelay: `${Math.min(i * 35, 350)}ms`,
      });
      ui.appendChild(d);
      setTimeout(() => d.remove(), 1600);
    });
  }

  function imageToDataUrl(img) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/jpeg', 0.92);
  }

  async function ocrImage(img) {
    if (!eligible(img) || pending.has(img)) return;
    const existing = overlays.get(img);
    if (existing && existing.src === imgSrc(img)) return;
    if (existing) existing.cleanup();
    pending.add(img);
    status('识别中…', 20000, 'busy');
    const stopScan = scanFrame(img);
    try {
      const src = imgSrc(img);
      let payload;
      if (src.startsWith('data:')) {
        payload = { src: `data:${src.length}:${src.slice(-64)}`, dataUrl: src };
      } else if (src.startsWith('blob:')) {
        payload = { src, dataUrl: imageToDataUrl(img) };
      } else {
        payload = { src };
      }
      const { key, page } = await send('ocr', payload);
      const n = page.blocks.length;
      attachOverlay(img, src, key, page);
      stopScan();
      if (n) flashBlocks(img, page);
      status(n ? `识别到 ${n} 段文字` : '这张图里没有识别到日语文字');
    } catch (e) {
      stopScan();
      status(`识别失败：${e.message}`, 4000, 'error');
    } finally {
      pending.delete(img);
    }
  }

  /** Overlay root: fixed-position box that follows the image. */
  function attachOverlay(img, src, key, page) {
    const layer = css(document.createElement('div'), {
      position: 'fixed', left: '0', top: '0', width: '0', height: '0', 'pointer-events': 'none', 'z-index': '2147483644',
    });
    const glyphs = [];
    page.blocks.forEach((b, bi) => {
      let off = 0;
      for (const ch of b.chars) {
        const g = css(document.createElement('span'), {
          position: 'absolute', 'line-height': '1', color: 'transparent', 'white-space': 'nowrap',
          'font-family': '"Hiragino Sans","Noto Sans JP",sans-serif', 'text-align': 'center',
        });
        g.textContent = ch.c;
        g.dataset.block = String(bi);
        g.dataset.offset = String(off);
        off += [...ch.c].length;
        glyphs.push({ el: g, box: ch.box });
        layer.appendChild(g);
      }
    });
    const layerParent = () => {
      const fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs && !VOID_FS.test(fs.tagName) && fs.contains(img)) return fs;
      return img.closest('dialog[open]') || document.body;
    };
    layerParent().appendChild(layer);

    let lastKey = '';
    function place() {
      if (!document.contains(img)) return cleanup();
      const target = layerParent();
      if (layer.parentNode !== target) target.appendChild(layer);
      const r = img.getBoundingClientRect();
      const k = `${r.left}|${r.top}|${r.width}|${r.height}|${showText}`;
      if (k === lastKey) return;
      lastKey = k;
      css(layer, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, display: r.width < 4 ? 'none' : 'block' });
      const sx = r.width / page.width, sy = r.height / page.height;
      for (const { el: g, box } of glyphs) {
        const w = (box[2] - box[0]) * sx, h = (box[3] - box[1]) * sy;
        css(g, {
          left: `${box[0] * sx}px`, top: `${box[1] * sy}px`, width: `${w}px`, height: `${h}px`,
          'font-size': `${Math.max(6, Math.min(w, h) * 0.95)}px`,
          color: showText ? 'rgba(20,20,24,.95)' : 'transparent',
          background: showText ? 'rgba(255,255,255,.86)' : 'transparent',
          'border-radius': showText ? '2px' : '0',
        });
      }
    }
    const ro = new ResizeObserver(place);
    ro.observe(img);
    const onScroll = () => place();
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    let n = 0;
    const poll = setInterval(() => { place(); if (++n > 40) clearInterval(poll); }, 100);
    function cleanup() {
      ro.disconnect();
      clearInterval(poll);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      layer.remove();
      overlays.delete(img);
    }
    overlays.set(img, { src, key, page, layer, place, cleanup, img });
    place();
  }

  function refreshOverlays() {
    for (const o of overlays.values()) o.place();
  }

  /** Map a viewport point to (overlay, block index, char offset) if it is on OCR'd text. */
  function hitOcr(x, y) {
    for (const o of overlays.values()) {
      const r = o.img.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const px = ((x - r.left) / r.width) * o.page.width;
      const py = ((y - r.top) / r.height) * o.page.height;
      let best = null;
      o.page.blocks.forEach((b, bi) => {
        let off = 0;
        for (const ch of b.chars) {
          const [x0, y0, x1, y1] = ch.box;
          const pad = Math.max(x1 - x0, y1 - y0) * 0.15;
          const dx = Math.max(x0 - pad - px, 0, px - x1 - pad);
          const dy = Math.max(y0 - pad - py, 0, py - y1 - pad);
          const d = Math.hypot(dx, dy);
          if (!best || d < best.d) best = { d, bi, off };
          off += [...ch.c].length;
        }
      });
      if (best && best.d === 0) return { overlay: o, block: best.bi, offset: best.off };
    }
    return null;
  }

  // ---------------------------------------------------------------- page text
  function caretAt(x, y) {
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      return p && { node: p.offsetNode, offset: p.offset };
    }
    if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      return r && { node: r.startContainer, offset: r.startOffset };
    }
    return null;
  }

  const SENTENCE_END = /[。！？!?\n]/;
  const JP = /[぀-ヿ㐀-鿿ｦ-ﾟ々〆ヵヶー]/;
  const SKIP = 'rt, rp, script, style, noscript, textarea, picyomi-ui';
  const REACH = 160; // characters gathered on each side of the caret

  /** The nearest ancestor that is not laid out inline: text runs on across inline elements inside it. */
  function blockOf(node, cache) {
    let e = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    while (e && e !== document.body && e !== document.documentElement) {
      let d = cache.get(e);
      if (d === undefined) cache.set(e, (d = getComputedStyle(e).display));
      if (!d.startsWith('inline') && d !== 'contents' && !d.startsWith('ruby')) return e;
      e = e.parentElement;
    }
    return document.body;
  }

  /** Text nodes around `node` that read as one run (same block; furigana skipped). */
  function textRun(node) {
    const cache = new Map();
    const block = blockOf(node, cache);
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    const same = (n) => blockOf(n, cache) === block;
    const skipped = (n) => !n.parentElement || n.parentElement.closest(SKIP);
    const before = [];
    walker.currentNode = node;
    for (let len = 0; len < REACH; ) {
      const n = walker.previousNode();
      if (!n || !same(n)) break;
      if (skipped(n)) continue;
      before.unshift(n);
      len += n.textContent.length;
    }
    const after = [];
    walker.currentNode = node;
    for (let len = 0; len < REACH; ) {
      const n = walker.nextNode();
      if (!n || !same(n)) break;
      if (skipped(n)) continue;
      after.push(n);
      len += n.textContent.length;
    }
    const segs = [];
    let at = 0;
    for (const n of [...before, node, ...after]) {
      segs.push({ node: n, at });
      at += n.textContent.length;
    }
    return { segs, text: segs.map((s) => s.node.textContent).join('') };
  }

  /** (node, offset) for a UTF-16 position in a run's joined text. */
  function runPoint(segs, pos) {
    for (let i = segs.length - 1; i >= 0; i--) {
      if (segs[i].at <= pos) return { node: segs[i].node, offset: Math.min(pos - segs[i].at, segs[i].node.textContent.length) };
    }
    return { node: segs[0].node, offset: 0 };
  }

  /** Sentence around the caret (across inline elements), with the caret's character offset in it. */
  function textAt(x, y) {
    const c = caretAt(x, y);
    if (!c || !c.node || c.node.nodeType !== Node.TEXT_NODE) return null;
    if (c.node.parentElement && c.node.parentElement.closest(SKIP)) return null;
    const own = c.node.textContent;
    let i = c.offset;
    // caret positions can land just after the glyph under the pointer
    if (i >= own.length || !JP.test(own[i])) {
      if (i > 0 && JP.test(own[i - 1])) i -= 1;
      else return null;
    }
    // make sure the pointer is really over that glyph
    const range = document.createRange();
    range.setStart(c.node, i);
    range.setEnd(c.node, i + 1);
    const rect = range.getBoundingClientRect();
    if (x < rect.left - 1 || x > rect.right + 1 || y < rect.top - 1 || y > rect.bottom + 1) return null;

    const { segs, text } = textRun(c.node);
    const caret = segs.find((s) => s.node === c.node).at + i;
    let s = caret;
    while (s > 0 && !SENTENCE_END.test(text[s - 1]) && caret - s < 120) s--;
    let e = caret;
    while (e < text.length && !SENTENCE_END.test(text[e]) && e - caret < 120) e++;
    if (e < text.length) e++;
    const raw = text.slice(s, e);
    const base = s + (raw.length - raw.trimStart().length);
    return { segs, base, sentence: raw.trim(), offset: [...text.slice(base, caret)].length };
  }

  // ---------------------------------------------------------------- highlight
  const marks = [];
  function clearMarks() {
    while (marks.length) marks.pop().remove();
  }
  function mark(rect) {
    ensureUi();
    const m = el('div', 'mark');
    Object.assign(m.style, { left: `${rect.left - 1}px`, top: `${rect.top}px`, width: `${rect.width + 2}px`, height: `${rect.height}px` });
    ui.appendChild(m);
    marks.push(m);
  }
  function markOcr(hit, start, len) {
    clearMarks();
    const o = hit.overlay, b = o.page.blocks[hit.block];
    const r = o.img.getBoundingClientRect();
    const sx = r.width / o.page.width, sy = r.height / o.page.height;
    // Neighbouring glyphs on one line merge into one highlight.
    let cur = null;
    const flush = () => cur && mark(cur);
    let off = 0;
    for (const ch of b.chars) {
      if (off >= start && off < start + len) {
        const [x0, y0, x1, y1] = ch.box;
        const g = { left: r.left + x0 * sx, top: r.top + y0 * sy, width: (x1 - x0) * sx, height: (y1 - y0) * sy };
        const sameColumn = cur && Math.abs(cur.left - g.left) < g.width * 0.6 && g.top - (cur.top + cur.height) < g.height * 0.8;
        const sameRow = cur && Math.abs(cur.top - g.top) < g.height * 0.6 && g.left - (cur.left + cur.width) < g.width * 0.8;
        if (sameColumn || sameRow) {
          const l = Math.min(cur.left, g.left), t = Math.min(cur.top, g.top);
          cur = { left: l, top: t, width: Math.max(cur.left + cur.width, g.left + g.width) - l, height: Math.max(cur.top + cur.height, g.top + g.height) - t };
        } else {
          flush();
          cur = g;
        }
      }
      off += [...ch.c].length;
    }
    flush();
  }
  function markText(t, start, len) {
    clearMarks();
    // code-point offsets in the sentence -> UTF-16 positions in the run -> DOM points
    const chars = [...t.sentence];
    const from = t.base + chars.slice(0, start).join('').length;
    const to = from + chars.slice(start, start + len).join('').length;
    const a = runPoint(t.segs, from), b = runPoint(t.segs, to);
    const range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    for (const rect of range.getClientRects()) if (rect.width && rect.height) mark(rect);
  }

  // ---------------------------------------------------------------- popup (shadow DOM)
  let popup, body, current = null, open = false, hideTimer = 0;

  function ensurePopup() {
    ensureUi();
    if (popup && popup.isConnected) return;
    popup = el('div', 'pop');
    body = el('div', 'body');
    popup.appendChild(body);
    ui.appendChild(popup);
  }

  function showPopup() {
    clearTimeout(hideTimer);
    popup.classList.remove('closing');
    if (open) return;
    open = true;
    popup.style.display = 'block';
    popup.getBoundingClientRect(); // start the transition from the closed state
    popup.classList.add('open');
  }

  function hidePopup() {
    clearMarks();
    current = null;
    if (!popup || !open) return;
    open = false;
    popup.classList.add('closing');
    popup.classList.remove('open');
    hideTimer = setTimeout(() => { if (!open) popup.style.display = 'none'; }, REDUCED.matches ? 0 : 120);
  }

  const SC_TAGS = new Set(['span', 'div', 'ruby', 'rt', 'rp', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'ol', 'ul', 'li', 'details', 'summary', 'br', 'a', 'b', 'i', 'em', 'strong', 'sup', 'sub']);
  const SC_STYLE = { fontWeight: 'font-weight', fontStyle: 'font-style', fontSize: 'font-size', textDecorationLine: 'text-decoration-line', verticalAlign: 'vertical-align', textAlign: 'text-align', marginLeft: 'margin-left', marginTop: 'margin-top', listStyleType: 'list-style-type' };

  /** Render Yomitan structured content safely (whitelisted tags, no innerHTML). */
  function renderSC(node, parent) {
    if (node == null) return;
    if (typeof node === 'string') return parent.appendChild(document.createTextNode(node));
    if (Array.isArray(node)) return node.forEach((n) => renderSC(n, parent));
    if (typeof node !== 'object') return;
    if (node.type === 'text') return parent.appendChild(document.createTextNode(node.text || ''));
    if (node.type === 'structured-content') return renderSC(node.content, parent);
    if (node.type === 'image' || node.tag === 'img') return;
    const tag = SC_TAGS.has(node.tag) ? node.tag : 'span';
    const e = document.createElement(tag);
    if (node.style && typeof node.style === 'object') {
      for (const [k, v] of Object.entries(node.style)) if (SC_STYLE[k] && typeof v === 'string') e.style.setProperty(SC_STYLE[k], v);
    }
    if (tag === 'a' && typeof node.href === 'string') {
      const m = node.href.match(/[?&]query=([^&]+)/);
      if (m) e.addEventListener('click', () => lookupWord(decodeURIComponent(m[1])));
    }
    renderSC(node.content, e);
    parent.appendChild(e);
  }

  // ---------------------------------------------------------------- pronunciation
  // Web Audio, not <audio>: a decoded buffer needs no URL, so page CSP can't block it.
  let audioCtx = null, playing = null;
  const clips = new Map();

  function speakerIcon() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    for (const d of ['M11 4.7a.7.7 0 0 0-1.2-.5L6.4 7.6A1.4 1.4 0 0 1 5.4 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.4a1.4 1.4 0 0 1 1 .4l3.4 3.4a.7.7 0 0 0 1.2-.5z', 'M16 9a5 5 0 0 1 0 6', 'M19.4 18.4a9 9 0 0 0 0-12.8']) {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  async function play(req, btn) {
    const key = `${req.s || ''}|${req.e}|${req.r}`;
    btn?.classList.add('busy');
    try {
      audioCtx = audioCtx || new AudioContext();
      if (audioCtx.state === 'suspended') await audioCtx.resume();
      let buf = clips.get(key);
      if (!buf) {
        const a = await send('audio', req);
        const bin = atob(a.data);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        buf = await audioCtx.decodeAudioData(bytes.buffer);
        clips.set(key, buf);
      }
      if (playing) try { playing.stop(); } catch (_) {}
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(audioCtx.destination);
      src.start();
      playing = src;
    } catch (err) {
      status(`发音失败：${err.message}`, 3000, 'error');
    } finally {
      btn?.classList.remove('busy');
    }
  }

  function sayButton(title, req) {
    const b = el('button', 'say');
    b.title = title;
    b.append(speakerIcon());
    b.addEventListener('click', (ev) => { ev.stopPropagation(); play(req, b); });
    return b;
  }

  function renderPopup(state, swap = false) {
    ensurePopup();
    const { res, sel } = state;
    const entries = res.entries;
    const e = entries[sel];
    const freq = (e.frequencies || []).map((f) => f.display).filter(Boolean);
    const out = [];

    const head = el('div', 'head');
    const title = el('div', 'title');
    title.append(el('span', 'word', e.expression));
    if (e.reading && e.reading !== e.expression) title.append(el('span', 'reading', e.reading));
    title.append(sayButton('发音', { e: e.expression, r: e.reading }));
    head.append(title);
    const saved = res.saved && res.saved[sel];
    const add = el('button', `add${saved ? ' done' : ''}${saved && state.justSaved ? ' fresh' : ''}`, saved ? '✓ 已在词单' : '＋ 加入词单');
    add.disabled = !!saved;
    add.addEventListener('click', () => addCard(state, add));
    head.append(add);
    out.push(head);
    state.justSaved = false;

    if (freq.length || (e.reasons && e.reasons.length)) {
      const meta = el('div', 'meta');
      for (const f of freq) meta.append(el('span', 'pill', `频率 ${f}`));
      if (e.reasons && e.reasons.length) meta.append(el('span', null, e.reasons.join(' ← ')));
      out.push(meta);
    }

    if (entries.length > 1) {
      const tabs = el('div', 'tabs');
      entries.forEach((x, i) => {
        const label = x.reading && x.reading !== x.expression ? `${x.expression}【${x.reading}】` : x.expression;
        const t = el('button', `tab${i === sel ? ' on' : ''}`, label);
        t.addEventListener('click', () => { state.sel = i; state.zh = undefined; renderPopup(state, true); });
        tabs.append(t);
      });
      out.push(tabs);
    }

    out.push(el('div', 'dict', e.dict));
    const defs = el('div', 'defs');
    renderSC(e.glossary, defs);
    out.push(defs);

    // Chinese explanation only on request; adding to the word list generates one for the card.
    const sentenceSay = state.sentence && state.sentence.trim() !== e.expression
      ? sayButton('朗读整句', { s: state.sentence, e: e.expression, r: e.reading }) : null;
    if (state.zh === undefined) {
      const row = el('div', 'row');
      const ask = el('button', 'ask', '中文解释');
      ask.addEventListener('click', () => explain(state));
      row.append(ask);
      if (sentenceSay) row.append(sentenceSay);
      out.push(row);
    } else {
      if (sentenceSay) { const row = el('div', 'row'); row.append(el('span', 'muted', '整句'), sentenceSay); out.push(row); }
      const zh = el('div', 'zh');
      if (state.zh === null) zh.append(el('div', 'sk'), el('div', 'sk'), el('div', 'sk'));
      else if (state.zh.error) zh.textContent = `中文解释不可用：${state.zh.error}`;
      else {
        const z = state.zh;
        if (z.meaning_zh) zh.append(el('div', null, z.meaning_zh));
        if (z.gloss_zh) zh.append(el('div', 'muted', `义项：${z.gloss_zh}`));
        if (z.sentence_zh) zh.append(el('div', 'tr', `译：${z.sentence_zh}`));
        for (const ex of z.examples || []) {
          const d = el('div', 'ex');
          d.append(el('div', null, ex.ja), el('div', 'muted', ex.zh));
          zh.append(d);
        }
      }
      out.push(zh);
    }
    body.replaceChildren(...out);
    if (swap && open && !REDUCED.matches) {
      body.classList.remove('swap');
      void body.offsetWidth;
      body.classList.add('swap');
    }
    if (swap) popup.scrollTop = 0;
    showPopup();
  }

  function placePopup(x, y) {
    ensurePopup();
    // Reserve the maximum height: the Chinese explanation arrives later and grows the popup.
    const w = 384, h = Math.min(460, innerHeight - 16);
    let left = x + 16, top = y + 18;
    if (left + w > innerWidth - 8) left = Math.max(8, x - w - 16);
    if (top + h > innerHeight - 8) top = Math.max(8, innerHeight - h - 8);
    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
    // Grow out of the pointer.
    popup.style.setProperty('--ox', `${Math.max(0, Math.min(w, x - left))}px`);
    popup.style.setProperty('--oy', `${Math.max(0, Math.min(h, y - top))}px`);
  }

  async function explain(state) {
    const e = state.res.entries[state.sel];
    state.zh = null;
    renderPopup(state);
    try {
      const z = await send('explain', { expression: e.expression, reading: e.reading, sentence: state.sentence, definition_hint: '' });
      if (current === state) {
        // The model read the sentence and chose another reading: show that entry.
        const j = z.reading ? state.res.entries.findIndex((x) => x.expression === e.expression && x.reading === z.reading) : -1;
        if (j >= 0) state.sel = j;
        state.zh = z;
        renderPopup(state);
      }
    } catch (err) {
      if (current === state) {
        state.zh = { error: /not configured/.test(err.message) ? '还没配置（pic_yomi → 设置 → 中文解释）' : err.message };
        renderPopup(state);
      }
    }
  }

  async function addCard(state, btn) {
    const e = state.res.entries[state.sel];
    btn.disabled = true;
    btn.classList.add('busy');
    btn.textContent = '加入中…';
    try {
      const card = await send('addCard', {
        expression: e.expression, reading: e.reading, sentence: state.sentence,
        source_url: location.href, source_title: document.title,
        image_key: state.imageKey || null, crop: state.crop || null,
        explanation: state.zh && !state.zh.error ? state.zh : null,
        frequency: (e.frequencies || [])[0]?.display || null,
      });
      state.res.saved[state.sel] = card.id;
      state.justSaved = true;
      if (current === state) renderPopup(state);
      status(`已加入词单：${card.expression}`);
    } catch (err) {
      btn.disabled = false;
      btn.classList.remove('busy');
      btn.textContent = '＋ 加入词单';
      status(`加入失败：${err.message}`, 4000, 'error');
    }
  }

  const sameMatch = (a, b) =>
    a && b && a.match_start === b.match_start && a.match_length === b.match_length && a.entries[0]?.expression === b.entries[0]?.expression;

  async function lookupAt(sentence, offset, x, y, extra, onMatch) {
    const sig = `${sentence}|${offset}`;
    if (current && current.sig === sig) return;
    const prev = current;
    const state = { sig, sentence, offset, sel: 0, zh: undefined, ...extra };
    current = state;
    let res;
    try {
      res = await send('lookup', { text: sentence, offset });
    } catch (err) {
      status(err.message, 4000, 'error');
      return;
    }
    if (current !== state) return;
    if (!res.entries.length) { hidePopup(); current = { sig }; return; }
    // Still the same word (the pointer moved within it): leave the popup alone.
    if (open && prev && prev.res && prev.sentence === sentence && sameMatch(prev.res, res)) {
      prev.sig = sig;
      current = prev;
      return;
    }
    state.res = res;
    onMatch(res.match_start ?? offset, res.match_length);
    const wasOpen = open;
    if (!wasOpen) placePopup(x, y);
    renderPopup(state, wasOpen);
    if (wasOpen) placePopup(x, y);
  }

  function lookupWord(word) {
    if (!current) return;
    const { x, y } = lastPointer;
    lookupAt(word, 0, x, y, {}, () => clearMarks());
  }

  // ---------------------------------------------------------------- input
  const lastPointer = { x: 0, y: 0 };
  let scheduled = false;

  function scan(x, y) {
    const hit = hitOcr(x, y);
    if (hit) {
      const b = hit.overlay.page.blocks[hit.block];
      return lookupAt(b.text, hit.offset, x, y, { imageKey: hit.overlay.key, crop: b.bubble || b.box }, (start, len) => markOcr(hit, start, len));
    }
    const t = textAt(x, y);
    if (t && t.sentence) return lookupAt(t.sentence, t.offset, x, y, {}, (start, len) => markText(t, start, len));
  }

  const inUi = (e) => host && e.composedPath().includes(host);

  document.addEventListener('mousemove', (e) => {
    lastPointer.x = e.clientX;
    lastPointer.y = e.clientY;
    if (e.target instanceof HTMLImageElement) lastImg = e.target;
    if (!e.shiftKey || scheduled) return;
    if (inUi(e)) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (e.target instanceof HTMLImageElement && !overlays.has(e.target)) ocrImage(e.target);
      else scan(lastPointer.x, lastPointer.y);
    });
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Shift' && !e.repeat) {
      const t = document.elementFromPoint(lastPointer.x, lastPointer.y);
      const img = t instanceof HTMLImageElement ? t : lastImg && lastImg.matches(':hover') ? lastImg : null;
      if (img && !overlays.has(img)) ocrImage(img);
      else scan(lastPointer.x, lastPointer.y);
    } else if (e.key === 'Escape') {
      hidePopup();
    }
  }, true);

  document.addEventListener('mousedown', (e) => {
    if (inUi(e)) return;
    hidePopup();
  }, true);

  // Marks are fixed to where the word was; scrolling moves the word away.
  window.addEventListener('scroll', () => { if (marks.length) clearMarks(); }, { capture: true, passive: true });
  // Reparent UI into/out of fullscreen Top Layer and refresh overlay coordinates.
  function onFullscreen() {
    mountHost();
    if (marks.length) clearMarks();
    refreshOverlays();
  }
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('webkitfullscreenchange', onFullscreen);

  api.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'toggleText') {
      showText = !showText;
      refreshOverlays();
      status(showText ? '显示识别文字' : '隐藏识别文字');
    }
  });
})();
