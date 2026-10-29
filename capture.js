// Injected on demand: area selection, full-page stitching, and the copy/save toast.
(() => {
  if (window.__screenshot) return;

  // Chrome's canvas limits: 32767px per side and about 268M pixels in total.
  const MAX_SIDE = 32767;
  const MAX_AREA = 268435456;

  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  let toastHost = null;
  let busy = false;

  function mount(css) {
    const host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;z-index:2147483647;' + css;
    const root = host.attachShadow({ mode: 'closed' });
    document.documentElement.append(host);
    return [host, root];
  }

  function canvas(width, height) {
    const cv = document.createElement('canvas');
    cv.width = width;
    cv.height = height;
    return [cv, cv.getContext('2d')];
  }

  // Decode by hand instead of loading the data URL into an <img>, which the page's CSP could block.
  async function grab() {
    const res = await chrome.runtime.sendMessage({ type: 'capture' });
    if (res.error) throw new Error(res.error);
    const bin = atob(res.dataUrl.slice(res.dataUrl.indexOf(',') + 1));
    const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
    return createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  }

  function selectArea() {
    return new Promise(resolve => {
      const [host, root] = mount('inset:0;cursor:crosshair;user-select:none;');
      root.innerHTML = `<style>
        #dim { position: fixed; inset: 0; background: rgba(0,0,0,.4); }
        #box { position: fixed; outline: 1px solid #fff; box-shadow: 0 0 0 100vmax rgba(0,0,0,.4); }
        #size { position: absolute; left: 0; top: -26px; padding: 2px 6px; border-radius: 4px; background: rgba(0,0,0,.75); color: #fff; font: 12px/18px system-ui, sans-serif; white-space: nowrap; }
        #hint { position: fixed; top: 16px; left: 50%; transform: translateX(-50%); padding: 8px 14px; border-radius: 8px; background: rgba(0,0,0,.75); color: #fff; font: 13px/1.4 system-ui, sans-serif; pointer-events: none; }
        [hidden] { display: none !important; }
      </style>
      <div id="dim"></div>
      <div id="box" hidden><span id="size"></span></div>
      <div id="hint">Drag to select an area. Press Esc to cancel.</div>`;
      const [dim, box, size, hint] = ['dim', 'box', 'size', 'hint'].map(id => root.getElementById(id));
      let origin = null;
      let rect = null;

      const reset = () => {
        origin = rect = null;
        dim.hidden = hint.hidden = false;
        box.hidden = true;
      };
      const done = r => {
        host.remove();
        removeEventListener('keydown', onKey, true);
        resolve(r);
      };
      const onKey = e => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        done(null);
      };
      addEventListener('keydown', onKey, true);

      host.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        e.preventDefault();
        origin = [e.clientX, e.clientY];
        host.setPointerCapture(e.pointerId);
      });
      host.addEventListener('pointermove', e => {
        if (!origin) return;
        const cx = Math.min(Math.max(e.clientX, 0), innerWidth);
        const cy = Math.min(Math.max(e.clientY, 0), innerHeight);
        const x = Math.min(origin[0], cx);
        const y = Math.min(origin[1], cy);
        rect = { x, y, w: Math.abs(cx - origin[0]), h: Math.abs(cy - origin[1]) };
        dim.hidden = hint.hidden = true;
        box.hidden = false;
        Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${rect.w}px`, height: `${rect.h}px` });
        size.style.top = y < 26 ? '4px' : '-26px';
        size.style.left = y < 26 ? '4px' : '0';
        size.textContent = `${Math.round(rect.w)} × ${Math.round(rect.h)}`;
      });
      host.addEventListener('pointerup', () => {
        if (rect && rect.w >= 4 && rect.h >= 4) done(rect);
        else reset();
      });
      host.addEventListener('contextmenu', e => {
        e.preventDefault();
        done(null);
      });
    });
  }

  async function captureArea() {
    const r = await selectArea();
    if (!r) return null;
    await frame();
    const img = await grab();
    const s = img.width / innerWidth;
    const [cv, ctx] = canvas(Math.round(r.w * s), Math.round(r.h * s));
    ctx.drawImage(img, Math.round(r.x * s), Math.round(r.y * s), cv.width, cv.height, 0, 0, cv.width, cv.height);
    img.close();
    return { cv };
  }

  async function captureVisible() {
    const img = await grab();
    const [cv, ctx] = canvas(img.width, img.height);
    ctx.drawImage(img, 0, 0);
    img.close();
    return { cv };
  }

  // Scrolls the window and stitches one capture per viewport.
  // Pages that scroll an inner container instead of the window only get their visible part, and horizontal overflow is cut off.
  async function captureFull() {
    const scroller = document.scrollingElement || document.documentElement;
    const [x0, y0] = [scrollX, scrollY];
    const style = document.createElement('style');
    style.textContent = 'html{scroll-behavior:auto!important;scrollbar-width:none!important}html::-webkit-scrollbar{display:none!important}[data-screenshot-hide]{visibility:hidden!important}';
    document.documentElement.append(style);

    // Sticky elements render in their normal place.
    // Fixed elements in the top half of the viewport show only in the first frame, the rest only in the last, so none repeats down the image.
    const restore = [];
    const topFixed = [];
    const bottomFixed = [];
    for (const el of document.body?.querySelectorAll('*') ?? []) {
      const pos = getComputedStyle(el).position;
      if (pos === 'fixed') (el.getBoundingClientRect().top < innerHeight / 2 ? topFixed : bottomFixed).push(el);
      else if (pos === 'sticky') {
        for (const [prop, value] of [['position', 'relative'], ['inset', 'auto']]) {
          restore.push([el, prop, el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
          el.style.setProperty(prop, value, 'important');
        }
      }
    }
    const show = (els, visible) => els.forEach(el => el.toggleAttribute('data-screenshot-hide', !visible));

    try {
      const vh = innerHeight;
      const total = scroller.scrollHeight;
      const s = devicePixelRatio;
      const width = Math.round(innerWidth * s);
      const fullHeight = Math.round(total * s);
      const [cv, ctx] = canvas(width, Math.min(fullHeight, MAX_SIDE, Math.floor(MAX_AREA / width)));
      let prev = -1;
      for (let y = 0; ; y += vh) {
        scrollTo(0, y);
        if (scrollY <= prev) break;
        prev = scrollY;
        const last = scrollY + vh >= total || (scrollY + vh) * s >= cv.height;
        show(topFixed, scrollY === 0);
        show(bottomFixed, last);
        await frame();
        const img = await grab();
        ctx.drawImage(img, 0, Math.round(scrollY * s));
        img.close();
        if (last) break;
      }
      return { cv, note: cv.height < fullHeight ? 'The page is too long, so only the top part was captured.' : '' };
    } finally {
      style.remove();
      show([...topFixed, ...bottomFixed], true);
      for (const [el, prop, value, priority] of restore.reverse()) el.style.setProperty(prop, value, priority);
      scrollTo(x0, y0);
    }
  }

  function fileName() {
    const d = new Date();
    const p = n => String(n).padStart(2, '0');
    return `Screenshot ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.png`;
  }

  function save(blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName();
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  const copy = blob => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);

  function toast(blob, title, note, offerCopy = false) {
    toastHost?.remove();
    const [host, root] = mount('right:16px;bottom:16px;');
    toastHost = host;
    root.innerHTML = `<style>
      .card { display: flex; align-items: center; gap: 12px; max-width: 360px; padding: 12px 12px 12px 16px; border-radius: 10px; background: #fff; color: #1f2328; box-shadow: 0 4px 20px rgba(0,0,0,.25); font: 13px/1.4 system-ui, sans-serif; }
      .text { display: flex; flex-direction: column; gap: 2px; }
      .note { color: #59636e; }
      button { border: 0; border-radius: 6px; font: inherit; cursor: pointer; }
      .save, .copy { padding: 6px 14px; background: #1a73e8; color: #fff; font-weight: 600; }
      .copy { background: rgba(26,115,232,.12); color: #1a73e8; }
      .close { width: 28px; height: 28px; background: none; color: inherit; font-size: 18px; line-height: 1; }
      .close:hover { background: rgba(0,0,0,.08); }
      [hidden] { display: none !important; }
      @media (prefers-color-scheme: dark) {
        .card { background: #2d2e30; color: #e8eaed; }
        .note { color: #9aa0a6; }
        .save { background: #8ab4f8; color: #202124; }
        .copy { background: rgba(138,180,248,.16); color: #8ab4f8; }
        .close:hover { background: rgba(255,255,255,.1); }
      }
    </style>
    <div class="card" role="status">
      <div class="text"><strong></strong><span class="note"></span></div>
      <button class="copy">Copy</button>
      <button class="save">Save</button>
      <button class="close" aria-label="Close">×</button>
    </div>`;
    const titleEl = root.querySelector('strong');
    const noteEl = root.querySelector('.note');
    const setNote = text => {
      noteEl.textContent = text || '';
      noteEl.hidden = !text;
    };
    titleEl.textContent = title;
    setNote(note);

    let timer;
    const close = () => {
      clearTimeout(timer);
      host.remove();
      if (toastHost === host) toastHost = null;
    };
    const saveButton = root.querySelector('.save');
    saveButton.hidden = !blob;
    saveButton.onclick = () => {
      save(blob);
      close();
    };
    // Clicking gives the page focus, which the clipboard needs.
    const copyButton = root.querySelector('.copy');
    copyButton.hidden = !offerCopy;
    copyButton.onclick = async () => {
      try {
        await copy(blob);
        titleEl.textContent = 'Screenshot copied to clipboard';
        copyButton.hidden = true;
        setNote('');
      } catch (e) {
        setNote(`Copy failed: ${e.message}`);
      }
    };
    root.querySelector('.close').onclick = close;
    timer = setTimeout(close, 8000);
    host.addEventListener('mouseenter', () => clearTimeout(timer));
    host.addEventListener('mouseleave', () => { timer = setTimeout(close, 4000); });
  }

  async function finish({ cv, note }) {
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    if (!blob) return toast(null, 'Screenshot failed', 'The image is too large.');
    // The clipboard rejects writes from an unfocused page, and focus can take a moment to come back from the popup or toolbar.
    if (!document.hasFocus()) await new Promise(r => { addEventListener('focus', r, { once: true }); setTimeout(r, 1500); });
    try {
      await copy(blob);
      toast(blob, 'Screenshot copied to clipboard', note);
    } catch {
      toast(blob, "Couldn't copy to the clipboard", note || 'Click Copy to try again, or save it as a file.', true);
    }
  }

  window.__screenshot = async mode => {
    if (busy) return;
    busy = true;
    try {
      if (toastHost) {
        toastHost.remove();
        toastHost = null;
        await frame();
      }
      const shot = await (mode === 'area' ? captureArea() : mode === 'full' ? captureFull() : captureVisible());
      if (shot) await finish(shot);
    } catch (e) {
      toast(null, 'Screenshot failed', e.message);
    } finally {
      busy = false;
    }
  };
})();
