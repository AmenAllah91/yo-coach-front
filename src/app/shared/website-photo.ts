/**
 * Photos of the coach's website and contact form, made light before they are sent (2026-12-25).
 *
 * Before, a photo left exactly as the phone took it (up to 5 MB, 4000 px and more): the builder, the preview and the
 * coach's public site then downloaded tens of MB, and a photo over 5 MB (most recent phones) was refused. Now the photo
 * is drawn again at most [WEBSITE_PHOTO_MAX_SIDE] px wide or high, as a JPEG of good quality (a PNG with transparency,
 * such as a logo, stays a PNG). The photo stays upright: the browser turns it with its EXIF orientation when it reads it.
 *
 * The photo is kept as it is when it is already small, when it cannot be read here, or when the new one is not lighter.
 */

/** Largest side of a photo on the website (enough for a full-width background on a big screen). */
export const WEBSITE_PHOTO_MAX_SIDE = 1920;

/** Largest photo the coach can pick: it is made lighter before it is sent. */
export const WEBSITE_PHOTO_PICK_LIMIT = 20 * 1024 * 1024;

/** Largest photo actually sent (the file server's limit for these images). */
export const WEBSITE_PHOTO_SEND_LIMIT = 5 * 1024 * 1024;

/** A photo within the size and under this weight is sent as it is. */
const ALREADY_LIGHT_BYTES = 350 * 1024;

const JPEG_QUALITY = 0.85;

const READABLE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Width and height of a photo once its largest side is at most [maxSide] (never made bigger). */
export function fittedSize(width: number, height: number, maxSide = WEBSITE_PHOTO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The file name with the extension of [type] (photo.png → photo.jpg). */
export function nameForType(name: string, type: string): string {
  const extension = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const base = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
  return `${base || 'photo'}.${extension}`;
}

/** True when one pixel at least is not fully opaque. */
export function hasTransparency(pixels: Uint8ClampedArray): boolean {
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 255) return true;
  }
  return false;
}

/** The photo made lighter for the website, or [file] itself when there is nothing to gain. */
export async function shrinkWebsitePhoto(file: File, maxSide = WEBSITE_PHOTO_MAX_SIDE): Promise<File> {
  if (!READABLE_TYPES.includes(file.type)) return file;
  let image: HTMLImageElement;
  try {
    image = await readImage(file);
  } catch {
    return file;
  }
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!width || !height) return file;
  if (Math.max(width, height) <= maxSide && file.size <= ALREADY_LIGHT_BYTES) return file;

  const size = fittedSize(width, height, maxSide);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) return file;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, size.width, size.height);

  let type = 'image/jpeg';
  if (file.type !== 'image/jpeg') {
    try {
      if (hasTransparency(context.getImageData(0, 0, size.width, size.height).data)) type = 'image/png';
    } catch {
      return file;
    }
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, JPEG_QUALITY));
  canvas.width = canvas.height = 0; // frees the memory at once (Safari keeps it otherwise)
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], nameForType(file.name, blob.type || type), {
    type: blob.type || type,
    lastModified: file.lastModified,
  });
}

function readImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const image = new Image();
  return new Promise<HTMLImageElement>((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('unreadable'));
    image.src = url;
  }).finally(() => URL.revokeObjectURL(url));
}
