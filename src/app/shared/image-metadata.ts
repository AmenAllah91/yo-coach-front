/**
 * Photos sent from the site leave the browser without what can tell where or when they were taken (2026-12-25): EXIF
 * (GPS position included), XMP, IPTC, text and comments. Before, a coach's photo, a website image or a client's
 * progress photo kept the phone's GPS position, and the file server stored it as it was. The mobile app does the same
 * since the same day (lib/utils/image_upload.dart).
 *
 * Every byte of the picture is kept as it is: no new drawing in a canvas, no loss of quality, transparency kept. Only
 * the parts around the picture are left out. JPEG, PNG and WebP are read; anything else (GIF, SVG, HEIC, PDF…) is left
 * as it is.
 */

/** The image types whose metadata can be removed here. */
export type CleanableImageType = 'image/jpeg' | 'image/png' | 'image/webp';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * The PNG chunks kept: the ones that draw the picture (critical chunks, whose name starts with a capital, are always
 * kept), its transparency (tRNS), its colors and its animation. Everything else goes: eXIf (EXIF, GPS position
 * included), tEXt / zTXt / iTXt (text, XMP), tIME, and unknown private chunks.
 */
const PNG_KEPT_CHUNKS = new Set([
  'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'mDCV', 'cLLI', 'mDCv', 'cLLi', 'sBIT', 'bKGD', 'pHYs', 'hIST',
  'sPLT', 'acTL', 'fcTL', 'fdAT',
]);

/** The WebP chunks kept: the picture, its transparency, its animation and its colors. EXIF and XMP go. */
const WEBP_KEPT_CHUNKS = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

/** EXIF tag of the orientation the phone saved the photo with (the browser turns the photo upright with it). */
const ORIENTATION_TAG = 0x0112;

/**
 * True when a file of this declared type may be a photo worth reading: any image type, or no type / a generic one
 * (the bytes then decide). A PDF, a video or a sound is never read.
 */
export function mayBeImage(mimeType: string | null | undefined): boolean {
  const type = (mimeType || '').trim().toLowerCase();
  return type === '' || type === 'application/octet-stream' || type.startsWith('image/');
}

/** JPEG, PNG or WebP as its first bytes show it (whatever its name or declared type); null for anything else. */
export function sniffImageType(bytes: Uint8Array): CleanableImageType | null {
  if (!bytes) return null;
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length >= 8 && PNG_SIGNATURE.every((value, i) => bytes[i] === value)) return 'image/png';
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * The bytes of a JPEG, PNG or WebP without its metadata (EXIF, GPS position included, XMP, IPTC, text, comments, time),
 * every byte of the picture kept as it is. The same array when there was nothing to remove; null when it is not a
 * JPEG / PNG / WebP that can be read (the caller then keeps the file as it is).
 *
 * [mimeType] is the declared type: a PDF, a video or a sound is never read; for an image or a file without type, the
 * first bytes decide (a JPEG named .png is read as a JPEG).
 */
export function withoutImageMetadata(bytes: Uint8Array, mimeType: string): Uint8Array | null {
  if (!bytes || !mayBeImage(mimeType)) return null;
  try {
    switch (sniffImageType(bytes)) {
      case 'image/jpeg': return jpegWithoutMetadata(bytes);
      case 'image/png': return pngWithoutMetadata(bytes);
      case 'image/webp': return webpWithoutMetadata(bytes);
      default: return null;
    }
  } catch {
    // A file whose sizes point outside of it (RangeError from a DataView).
    return null;
  }
}

/**
 * [file] as it should leave the browser: a new File (same name, type and date) without the metadata of the photo, or
 * [file] itself when it is not a JPEG / PNG / WebP, has nothing to remove or cannot be read. Never fails.
 */
export function cleanImageFile(file: File): Promise<File>;
export function cleanImageFile(file: Blob & { name?: string }): Promise<Blob>;
export async function cleanImageFile(file: Blob & { name?: string }): Promise<Blob> {
  try {
    if (!isBlob(file) || !mayBeImage(file.type)) return file;
    // The first bytes first: a HEIC or GIF photo is not read whole for nothing.
    if (!sniffImageType(await readBytes(file.slice(0, 16)))) return file;
    const bytes = await readBytes(file);
    const clean = withoutImageMetadata(bytes, file.type);
    if (!clean || clean === bytes) return file;
    if (typeof file.name === 'string' && typeof File === 'function') {
      const lastModified = (file as File).lastModified;
      return new File([clean], file.name, { type: file.type, lastModified: lastModified ?? Date.now() });
    }
    return new Blob([clean], { type: file.type });
  } catch {
    return file;
  }
}

export function isBlob(value: unknown): value is Blob {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

function readBytes(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then((buffer) => new Uint8Array(buffer));
  // Older Safari (before 14): no Blob.arrayBuffer().
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let text = '';
  for (let i = start; i < start + length && i < bytes.length; i++) text += String.fromCharCode(bytes[i]);
  return text;
}

function startsWith(bytes: Uint8Array, prefix: string): boolean {
  return bytes.length >= prefix.length && ascii(bytes, 0, prefix.length) === prefix;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function concat(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

// ---------------------------------------------------------------------------------------------------------------- JPEG

/** RSTn and TEM: markers without a length. */
function isStandaloneMarker(marker: number): boolean {
  return marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7);
}

/** APPn and COM: the segments that can hold metadata. */
function isMetadataMarker(marker: number): boolean {
  return (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
}

/**
 * The APPn / COM segments kept: APP0 JFIF (how to read the colors), APP2 ICC_PROFILE (the colors) and APP14 Adobe
 * (needed for CMYK colors). Everything else goes: APP1 Exif (GPS position, date, phone) and XMP (extended XMP too),
 * APP13 Photoshop / IPTC, COM, APP2 MPF (the other pictures put after the end of the photo) and every other APPn.
 */
function keepsJpegMetadataSegment(marker: number, data: Uint8Array): boolean {
  if (marker === 0xe0) return startsWith(data, 'JFIF\0') || startsWith(data, 'JFXX\0');
  if (marker === 0xe2) return startsWith(data, 'ICC_PROFILE\0');
  if (marker === 0xee) return startsWith(data, 'Adobe');
  return false;
}

/** The orientation (2 to 8) an EXIF block gives the photo, with its byte order; null for 1, none, or unreadable. */
export function exifOrientation(tiff: Uint8Array): { value: number; littleEndian: boolean } | null {
  if (tiff.length < 8) return null;
  let littleEndian: boolean;
  if (tiff[0] === 0x49 && tiff[1] === 0x49) littleEndian = true; // II
  else if (tiff[0] === 0x4d && tiff[1] === 0x4d) littleEndian = false; // MM
  else return null;
  const view = viewOf(tiff);
  if (view.getUint16(2, littleEndian) !== 42) return null;
  const ifd = view.getUint32(4, littleEndian);
  if (ifd < 8 || ifd + 2 > tiff.length) return null;
  const count = view.getUint16(ifd, littleEndian);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + 12 * i;
    if (entry + 12 > tiff.length) return null;
    if (view.getUint16(entry, littleEndian) !== ORIENTATION_TAG) continue;
    const type = view.getUint16(entry + 2, littleEndian);
    if (view.getUint32(entry + 4, littleEndian) < 1) return null;
    // SHORT as written by every camera; LONG accepted from careless writers.
    const value = type === 3 ? view.getUint16(entry + 8, littleEndian)
      : type === 4 ? view.getUint32(entry + 8, littleEndian) : 0;
    return value >= 2 && value <= 8 ? { value, littleEndian } : null;
  }
  return null;
}

/**
 * The smallest APP1 segment that keeps the photo upright: "Exif\0\0", a TIFF header in [littleEndian] order, and
 * IFD0 with the Orientation entry only. Nothing else (no GPS, no date, no phone, no thumbnail).
 */
export function orientationExifSegment(value: number, littleEndian: boolean): Uint8Array {
  const out = new Uint8Array(36);
  const view = viewOf(out);
  out[0] = 0xff;
  out[1] = 0xe1;
  view.setUint16(2, 34); // the length counts itself, not the marker
  out.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4); // Exif\0\0
  const tiff = 10;
  out[tiff] = out[tiff + 1] = littleEndian ? 0x49 : 0x4d;
  view.setUint16(tiff + 2, 42, littleEndian);
  view.setUint32(tiff + 4, 8, littleEndian); // IFD0 right after the header
  view.setUint16(tiff + 8, 1, littleEndian); // one entry
  view.setUint16(tiff + 10, ORIENTATION_TAG, littleEndian);
  view.setUint16(tiff + 12, 3, littleEndian); // SHORT
  view.setUint32(tiff + 14, 1, littleEndian); // one value
  view.setUint16(tiff + 18, value, littleEndian); // in the first two bytes of the four; next IFD: 0
  return out;
}

/**
 * A JPEG without its metadata. The segments before the picture are read one by one (0xFF fill bytes and markers
 * without a length handled); from the first scan (SOS) on, every byte is copied as it is, up to the end of the picture
 * (EOI). Two things go there too: APPn / COM segments put between the scans of a progressive JPEG, and what follows
 * EOI (the video of a « motion photo », the other pictures of an MPF file, a phone's trailer), which can carry the
 * position and the date as well. A file cut in the middle of the picture keeps what it has.
 */
function jpegWithoutMetadata(bytes: Uint8Array): Uint8Array | null {
  const n = bytes.length;
  if (n < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let removed = false;
  let exifSeen = false;
  let pos = 2;

  // Up to the first scan.
  for (;;) {
    if (pos >= n || bytes[pos] !== 0xff) return null;
    let code = pos + 1;
    while (code < n && bytes[code] === 0xff) code++; // fill bytes
    if (code >= n) return null;
    const marker = bytes[code];
    // A stuffed byte, a second SOI or the end before any picture: not a JPEG that can be read.
    if (marker === 0x00 || marker === 0xd8 || marker === 0xd9) return null;
    if (isStandaloneMarker(marker)) {
      parts.push(bytes.subarray(pos, code + 1));
      pos = code + 1;
      continue;
    }
    if (code + 2 >= n) return null;
    const length = (bytes[code + 1] << 8) | bytes[code + 2];
    const end = code + 1 + length;
    if (length < 2 || end > n) return null;
    if (marker === 0xda) break; // SOS: the picture starts at pos

    const segment = bytes.subarray(pos, end);
    const data = bytes.subarray(code + 3, end);
    if (!isMetadataMarker(marker) || keepsJpegMetadataSegment(marker, data)) {
      parts.push(segment);
    } else if (marker === 0xe1 && !exifSeen && startsWith(data, 'Exif\0')) {
      // The first EXIF block: only its orientation stays, or the photo would show sideways.
      exifSeen = true;
      const orientation = exifOrientation(data.subarray(6));
      if (orientation) {
        const minimal = orientationExifSegment(orientation.value, orientation.littleEndian);
        if (sameBytes(minimal, segment)) {
          parts.push(segment); // already clean (a photo cleaned before)
        } else {
          parts.push(minimal);
          removed = true;
        }
      } else {
        removed = true;
      }
    } else {
      removed = true;
    }
    pos = end;
  }

  // From the first scan to the end of the picture: copied as it is.
  let copyFrom = pos;
  let search = pos;
  for (;;) {
    const ff = bytes.indexOf(0xff, search);
    if (ff < 0) break; // cut file: the rest is kept as it is
    let code = ff + 1;
    while (code < n && bytes[code] === 0xff) code++;
    if (code >= n) break;
    const marker = bytes[code];
    if (marker === 0x00 || isStandaloneMarker(marker)) { // a 0xFF of the picture data, or a restart marker
      search = code + 1;
      continue;
    }
    if (marker === 0xd9) { // EOI: the end of the picture
      parts.push(bytes.subarray(copyFrom, code + 1));
      copyFrom = n;
      if (code + 1 < n) removed = true;
      break;
    }
    if (code + 2 >= n) break;
    const length = (bytes[code + 1] << 8) | bytes[code + 2];
    const end = code + 1 + length;
    if (length < 2 || end > n) break;
    if (isMetadataMarker(marker) && !keepsJpegMetadataSegment(marker, bytes.subarray(code + 3, end))) {
      parts.push(bytes.subarray(copyFrom, ff));
      copyFrom = end;
      removed = true;
    }
    search = end; // tables (DHT, DQT, DRI…) or the next scan (SOS), whose data follows
  }
  if (copyFrom < n) parts.push(bytes.subarray(copyFrom));
  return removed ? concat(parts) : bytes;
}

// ----------------------------------------------------------------------------------------------------------------- PNG

function pngWithoutMetadata(bytes: Uint8Array): Uint8Array | null {
  const n = bytes.length;
  if (n < 8 || !PNG_SIGNATURE.every((value, i) => bytes[i] === value)) return null;
  const view = viewOf(bytes);
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  let removed = false;
  let pos = 8;
  while (pos < n) {
    // length (4) + type (4) + data + CRC (4); a chunk is copied whole, so its CRC stays right.
    if (pos + 12 > n) return null;
    const length = view.getUint32(pos);
    if (length > 0x7fffffff) return null;
    const end = pos + 12 + length;
    if (end > n) return null;
    const type = ascii(bytes, pos + 4, 4);
    if (!/^[A-Za-z]{4}$/.test(type)) return null;
    const critical = type.charCodeAt(0) < 0x61; // a capital: IHDR, PLTE, IDAT, IEND
    if (critical || PNG_KEPT_CHUNKS.has(type)) parts.push(bytes.subarray(pos, end));
    else removed = true;
    pos = end;
    if (type === 'IEND') break;
  }
  // Bytes after the end of the picture are not kept either.
  if (pos < n) removed = true;
  return removed ? concat(parts) : bytes;
}

// ---------------------------------------------------------------------------------------------------------------- WebP

function webpWithoutMetadata(bytes: Uint8Array): Uint8Array | null {
  const n = bytes.length;
  if (n < 12 || ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') return null;
  const view = viewOf(bytes);
  const riffEnd = 8 + view.getUint32(4, true);
  if (riffEnd < 12 || riffEnd > n) return null;
  const parts: Uint8Array[] = [];
  let removed = false;
  let pos = 12;
  while (pos + 8 <= riffEnd) {
    const type = ascii(bytes, pos, 4);
    const size = view.getUint32(pos + 4, true);
    if (pos + 8 + size > riffEnd) return null;
    // A chunk of odd size is followed by one byte of padding (missing on the last chunk of a careless writer).
    const end = Math.min(pos + 8 + size + (size % 2), riffEnd);
    if (WEBP_KEPT_CHUNKS.has(type)) {
      if (type === 'VP8X' && size >= 1 && (bytes[pos + 8] & 0x0c)) {
        // VP8X says which chunks follow: EXIF (0x08) and XMP (0x04) no longer do.
        const chunk = bytes.slice(pos, end);
        chunk[8] &= ~0x0c;
        parts.push(chunk);
      } else {
        parts.push(bytes.subarray(pos, end));
      }
    } else {
      removed = true;
    }
    pos = end;
  }
  if (pos < n) removed = true;
  if (!removed) return bytes;
  const body = concat(parts);
  const header = new Uint8Array(12);
  header.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  viewOf(header).setUint32(4, 4 + body.length, true);
  header.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return concat([header, body]);
}
