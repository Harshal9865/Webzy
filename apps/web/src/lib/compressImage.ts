'use client';

/**
 * Low-RAM Android-safe client image pre-compressor:
 * Runs one photo at a time, scales longest edge <= 1280px, exports WebP (or JPEG fallback),
 * and closes ImageBitmap immediately to prevent OOM crashes on 2-3 GB RAM phones.
 */
export async function compressImageForMobileUpload(file: File): Promise<File> {
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Photo must be smaller than 15 MB before compression.');
  }

  const supportedQuickCheck =
    file.type === 'image/jpeg' ||
    file.type === 'image/png' ||
    file.type === 'image/webp' ||
    file.type === '';

  if (!supportedQuickCheck && !file.name.match(/\.(jpe?g|png|webp)$/i)) {
    throw new Error('Please choose a JPEG, PNG, or WebP photo.');
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to initialize canvas compressor.');
    }

    const MAX_TARGET_BYTES = Math.floor(1.9 * 1024 * 1024);
    const PASSES: Array<{ maxEdge: number; webpQuality: number; jpegQuality: number }> = [
      { maxEdge: 1280, webpQuality: 0.82, jpegQuality: 0.84 },
      { maxEdge: 1024, webpQuality: 0.68, jpegQuality: 0.72 },
      { maxEdge: 800, webpQuality: 0.54, jpegQuality: 0.58 },
    ];

    let finalBlob: Blob | null = null;
    for (const pass of PASSES) {
      const scale = Math.min(1, pass.maxEdge / Math.max(bitmap.width, bitmap.height));
      const targetW = Math.max(1, Math.round(bitmap.width * scale));
      const targetH = Math.max(1, Math.round(bitmap.height * scale));

      canvas.width = targetW;
      canvas.height = targetH;
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);

      const webpBlob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), 'image/webp', pass.webpQuality);
      });

      const candidate =
        webpBlob && webpBlob.type === 'image/webp'
          ? webpBlob
          : await new Promise<Blob | null>((resolve) => {
            canvas.toBlob((b) => resolve(b), 'image/jpeg', pass.jpegQuality);
          });

      if (candidate) {
        finalBlob = candidate;
        if (candidate.size <= MAX_TARGET_BYTES) {
          break;
        }
      }
    }

    if (!finalBlob) {
      throw new Error('Compression failed for this photo.');
    }

    const ext = finalBlob.type === 'image/webp' ? 'webp' : 'jpg';
    return new File([finalBlob], `photo.${ext}`, { type: finalBlob.type });
  } finally {
    if (bitmap) {
      bitmap.close();
    }
  }
}
