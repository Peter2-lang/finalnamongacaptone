/** Reads an image file and shrinks it to at most `maxSide` px as a PNG data URL (keeps transparency). */
export function imageFileToDataUrl(file: File, maxSide = 360): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpe?g|webp|gif|svg\+xml)$/.test(file.type)) return reject(new Error('Choose a PNG, JPG, WEBP, GIF or SVG image.'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('The image is larger than 8 MB.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || maxSide, h = img.naturalHeight || maxSide;
      const scale = Math.min(1, maxSide / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(w * scale)); canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) { URL.revokeObjectURL(url); return reject(new Error('This browser cannot process images.')); }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The image could not be read.')); };
    img.src = url;
  });
}
