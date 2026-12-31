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
  return { shrink, LIMIT };
})();
