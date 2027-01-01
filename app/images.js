// Shrinks a picture in the browser until it is under the portal's 300KB limit.
'use strict';
const Images = (() => {
  const LIMIT = 290 * 1024; // a little under 300KB

  function load(file) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('לא הצלחתי לקרוא את התמונה ' + file.name));
      img.src = URL.createObjectURL(file);
    });
  }
  function toBlob(canvas, q) { return new Promise(r => canvas.toBlob(r, 'image/jpeg', q)); }

  async function shrink(file) {
    if (file.size <= LIMIT && /jpe?g/i.test(file.type)) return file;
    const img = await load(file);
    let maxSide = 1600;
    for (let round = 0; round < 8; round++) {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      for (const q of [0.88, 0.8, 0.72, 0.64]) {
        const b = await toBlob(c, q);
        if (b.size <= LIMIT) return new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
      maxSide = Math.round(maxSide * 0.8);
    }
    throw new Error('לא הצלחתי להקטין את התמונה ' + file.name + ' מתחת ל־300KB');
  }
  const isImg = f => /^image\//.test(f.type) || /\.(jpe?g|png|gif|webp|bmp)$/i.test(f.name || '');
  // Must be called inside the drop event itself: the browser empties the drag data right after it.
  const isZip = f => /zip/.test(f.type) || /\.zip$/i.test(f.name || '');
  // Opens a zip (like Gmail's "download all") and returns the pictures inside it.
  async function fromZip(file) {
    const zip = XLSX.CFB.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
    const out = [];
    zip.FullPaths.forEach((path, i) => {
      const e = zip.FileIndex[i];
      const name = path.split('/').pop();
      if (!e || e.type !== 2 || !e.content || !/\.(jpe?g|png|gif|webp|bmp)$/i.test(name) || /^__MACOSX|\/\./.test(path)) return;
      const ext = name.split('.').pop().toLowerCase().replace('jpg', 'jpeg');
      out.push(new File([e.content], name, { type: 'image/' + ext }));
    });
    return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }
  async function expand(files) {
    const out = [];
    for (const f of files) {
      if (isZip(f)) { try { out.push(...await fromZip(f)); } catch {} }
      else if (isImg(f)) out.push(f);
    }
    return out;
  }
  // Pictures from the clipboard (Ctrl+V), for example after "Copy image" in an email.
  function fromPaste(e) {
    const cd = e.clipboardData; if (!cd) return [];
    const files = [...(cd.files || [])].filter(isImg);
    if (files.length) return files;
    return [...(cd.items || [])].filter(it => it.kind === 'file' && /^image\//.test(it.type)).map(it => it.getAsFile()).filter(Boolean)
      .map((f, i) => new File([f], f.name && f.name !== 'image.png' ? f.name : `תמונה-מודבקת-${i + 1}.png`, { type: f.type }));
  }
  function readDrop(dt) {
    const files = [...(dt.files || [])].filter(f => isImg(f) || isZip(f));
    const urls = [];
    if (!files.length) {
      try {
        const html = dt.getData('text/html');
        if (html) new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img[src]').forEach(i => urls.push(i.getAttribute('src')));
        if (!urls.length) (dt.getData('text/uri-list') || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).forEach(u => urls.push(u));
      } catch {}
    }
    return { files, urls: [...new Set(urls)].filter(u => /^(data:image\/|https?:)/i.test(u)).slice(0, 6), other: !files.length && !urls.length && (dt.files || []).length };
  }
  // Pictures dragged from a web page arrive as addresses. A picture that needs a sign-in (like an email attachment) can't be fetched.
  async function fromDrop(got) {
    const out = await expand(got.files); let failed = 0;
    for (const u of got.urls) {
      try {
        const r = await fetch(u, { credentials: 'omit' });
        const b = await r.blob();
        if (!r.ok || !/^image\//.test(b.type)) throw new Error('not image');
        const name = (u.startsWith('data:') ? 'picture' : decodeURIComponent(new URL(u).pathname.split('/').pop() || 'picture')).replace(/\.\w+$/, '') + '.' + (b.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
        out.push(new File([b], name, { type: b.type }));
      } catch { failed++; }
    }
    return { files: out, failed, other: got.other };
  }
  const DROP_FAIL = 'תמונה מהמייל נעולה בחשבון הגוגל שלך, ולכן אי אפשר לגרור אותה ישר מהדפדפן. אפשר ללחוץ עליה בכפתור הימני, לבחור "העתקת תמונה", וכאן ללחוץ Ctrl+V. להרבה תמונות: "הורדת הכל" במייל, וגוררים לכאן את קובץ ה־zip שירד.';
  return { shrink, LIMIT, isImg, isZip, expand, fromPaste, readDrop, fromDrop, DROP_FAIL };
})();
