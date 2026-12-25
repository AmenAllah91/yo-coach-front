/**
 * Tiny JPEG / PNG / WebP files built byte by byte for the tests of image-metadata.ts (only the structure matters, the
 * pictures are not drawn). Used by the specs only.
 */

export function bytesOf(text: string): number[] {
  return Array.from(text, (char) => char.charCodeAt(0));
}

/** The bytes read as text (Latin-1), to look for « GPS » in them. */
export function textOf(bytes: Uint8Array | number[]): string {
  let text = '';
  for (const byte of Array.from(bytes)) text += String.fromCharCode(byte);
  return text;
}

// ---------------------------------------------------------------------------------------------------------------- JPEG

/** A JPEG segment: 0xFF, the marker, the length (it counts itself) and the data. */
export function jpegSegment(marker: number, data: number[]): number[] {
  const length = data.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...data];
}

export const SOI = [0xff, 0xd8];
export const EOI = [0xff, 0xd9];
export const APP0_JFIF = jpegSegment(0xe0, [...bytesOf('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
export const APP2_ICC = jpegSegment(0xe2, [...bytesOf('ICC_PROFILE\0'), 1, 1, ...bytesOf('colour profile')]);
export const APP14_ADOBE = jpegSegment(0xee, [...bytesOf('Adobe'), 0, 100, 0, 0, 0, 0, 1]);
export const DQT = jpegSegment(0xdb, [0, ...new Array(64).fill(1)]);
export const SOF0 = jpegSegment(0xc0, [8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
export const DHT = jpegSegment(0xc4, [0, 1, ...new Array(15).fill(0), 0]);
export const SOS = jpegSegment(0xda, [1, 1, 0, 0, 0x3f, 0]);
/** Picture data with a stuffed 0xFF (FF 00) and a restart marker (FF D0): copied as they are. */
export const SCAN = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0x78];

export const XMP = jpegSegment(0xe1, [
  ...bytesOf('http://ns.adobe.com/xap/1.0/\0'), ...bytesOf('<exif:GPSLongitude>10.18</exif:GPSLongitude>'),
]);
export const EXTENDED_XMP = jpegSegment(0xe1, [
  ...bytesOf('http://ns.adobe.com/xmp/extension/\0'), ...bytesOf('<exif:GPSAltitude>12</exif:GPSAltitude>'),
]);
export const COM = jpegSegment(0xfe, bytesOf('Taken at home, 2026-12-25 09:30'));
export const APP13_IPTC = jpegSegment(0xed, [...bytesOf('Photoshop 3.0\0'), ...bytesOf('8BIM City: Tunis')]);
export const APP2_MPF = jpegSegment(0xe2, [...bytesOf('MPF\0'), ...bytesOf('MM'), 0, 42, 0, 0, 0, 8]);

/**
 * An EXIF block (TIFF data) as a phone writes it: IFD0 with the camera's make, the orientation when given, and a link
 * to a GPS IFD holding the latitude; then the text « GPSLatitude 36.8065 » to find it easily.
 */
export function exifTiff(littleEndian: boolean, orientation?: number): number[] {
  const entries: Array<[tag: number, type: number, count: number, value: number]> = [];
  entries.push([0x010f, 2, 4, 0]); // Make « Yo\0\0 » (inline ASCII, written below)
  if (orientation != null) entries.push([0x0112, 3, 1, orientation]);
  const ifd0Size = 2 + 12 * (entries.length + 1) + 4;
  const gpsOffset = 8 + ifd0Size;
  entries.push([0x8825, 4, 1, gpsOffset]); // GPSInfo
  const gpsSize = 2 + 12 + 4;
  const text = bytesOf('GPSLatitude 36.8065');
  const out = new Uint8Array(gpsOffset + gpsSize + text.length);
  const view = new DataView(out.buffer);
  out[0] = out[1] = littleEndian ? 0x49 : 0x4d;
  view.setUint16(2, 42, littleEndian);
  view.setUint32(4, 8, littleEndian);
  view.setUint16(8, entries.length, littleEndian);
  entries.forEach(([tag, type, count, value], i) => {
    const entry = 10 + 12 * i;
    view.setUint16(entry, tag, littleEndian);
    view.setUint16(entry + 2, type, littleEndian);
    view.setUint32(entry + 4, count, littleEndian);
    if (tag === 0x010f) out.set(bytesOf('Yo\0\0'), entry + 8);
    else if (type === 3) view.setUint16(entry + 8, value, littleEndian);
    else view.setUint32(entry + 8, value, littleEndian);
  });
  view.setUint32(10 + 12 * entries.length, 0, littleEndian); // no IFD1
  // GPS IFD: GPSLatitudeRef « N ».
  view.setUint16(gpsOffset, 1, littleEndian);
  view.setUint16(gpsOffset + 2, 0x0001, littleEndian);
  view.setUint16(gpsOffset + 4, 2, littleEndian);
  view.setUint32(gpsOffset + 6, 2, littleEndian);
  out.set(bytesOf('N\0'), gpsOffset + 10);
  view.setUint32(gpsOffset + 14, 0, littleEndian);
  out.set(text, gpsOffset + gpsSize);
  return Array.from(out);
}

export function exifSegment(littleEndian: boolean, orientation?: number): number[] {
  return jpegSegment(0xe1, [...bytesOf('Exif\0\0'), ...exifTiff(littleEndian, orientation)]);
}

/** The picture itself, from the first scan to the end: what must come out byte for byte. */
export const JPEG_PICTURE = [...SOS, ...SCAN, ...EOI];

/** A JPEG as a phone or an editor sends it: EXIF with GPS, XMP, a comment and IPTC around the picture. */
export function jpegWithMetadata(orientation?: number, littleEndian = false): Uint8Array {
  return new Uint8Array([
    ...SOI, ...APP0_JFIF, ...exifSegment(littleEndian, orientation), ...XMP, ...EXTENDED_XMP, ...APP2_ICC,
    ...APP13_IPTC, ...COM, ...APP14_ADOBE, ...DQT, ...SOF0, ...DHT, ...JPEG_PICTURE,
  ]);
}

/** The same JPEG without any metadata. */
export function jpegWithoutMetadata(): Uint8Array {
  return new Uint8Array([...SOI, ...APP0_JFIF, ...APP2_ICC, ...APP14_ADOBE, ...DQT, ...SOF0, ...DHT, ...JPEG_PICTURE]);
}

// ----------------------------------------------------------------------------------------------------------------- PNG

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: number[]): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** A PNG chunk: length, type, data and its CRC. */
export function pngChunk(type: string, data: number[]): number[] {
  const typed = [...bytesOf(type), ...data];
  const crc = crc32(typed);
  const length = data.length;
  return [
    (length >>> 24) & 0xff, (length >>> 16) & 0xff, (length >>> 8) & 0xff, length & 0xff, ...typed,
    (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff,
  ];
}

/** A 1 × 1 palette picture with a transparent color: IHDR, PLTE, tRNS, IDAT, IEND. */
export const PNG_IHDR = pngChunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 3, 0, 0, 0]);
export const PNG_PLTE = pngChunk('PLTE', [255, 0, 0, 0, 0, 255]);
export const PNG_TRNS = pngChunk('tRNS', [0]);
export const PNG_IDAT = pngChunk('IDAT', [0x78, 0x9c, 0x63, 0x60, 0x00, 0x00, 0x00, 0x02, 0x00, 0x01]);
export const PNG_IEND = pngChunk('IEND', []);

export function pngWithoutMetadata(): Uint8Array {
  return new Uint8Array([...PNG_SIGNATURE, ...PNG_IHDR, ...PNG_PLTE, ...PNG_TRNS, ...PNG_IDAT, ...PNG_IEND]);
}

/** The same picture with what a phone or an editor adds: EXIF (GPS position), text, XMP, a date, a private chunk. */
export function pngWithMetadata(): Uint8Array {
  return new Uint8Array([
    ...PNG_SIGNATURE, ...PNG_IHDR,
    ...pngChunk('eXIf', exifTiff(false, 6)),
    ...PNG_PLTE,
    ...pngChunk('tEXt', [...bytesOf('Comment'), 0, ...bytesOf('Taken at home')]),
    ...PNG_TRNS,
    ...pngChunk('iTXt', [...bytesOf('XML:com.adobe.xmp'), 0, 0, 0, 0, 0, ...bytesOf('<exif:GPSLongitude>10.18')]),
    ...pngChunk('zTXt', [...bytesOf('Author'), 0, 0, 0x78, 0x9c]),
    ...pngChunk('tIME', [7, 234, 12, 25, 9, 30, 0]),
    ...PNG_IDAT,
    ...pngChunk('prVt', bytesOf('GPS private')),
    ...PNG_IEND,
    ...bytesOf('GPS after the end'),
  ]);
}

// ---------------------------------------------------------------------------------------------------------------- WebP

/** A WebP chunk: type, size (little-endian), data, and one byte of padding when the size is odd. */
export function webpChunk(type: string, data: number[]): number[] {
  const size = data.length;
  return [...bytesOf(type), size & 0xff, (size >>> 8) & 0xff, (size >>> 16) & 0xff, (size >>> 24) & 0xff, ...data,
    ...(size % 2 ? [0] : [])];
}

/** A WebP with transparency (VP8X, ALPH of odd size, VP8L), and EXIF (GPS position) and XMP when [withMetadata]. */
export function webp(withMetadata: boolean): Uint8Array {
  // Flags: alpha (0x10), plus EXIF (0x08) and XMP (0x04) when they follow. Canvas 1 × 1 (stored minus one).
  const vp8x = [0x10 | (withMetadata ? 0x0c : 0), 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const body = [
    ...bytesOf('WEBP'),
    ...webpChunk('VP8X', vp8x),
    ...webpChunk('ALPH', [0, 255, 7]),
    ...webpChunk('VP8L', [0x2f, 0, 0, 0, 0]),
    ...(withMetadata ? webpChunk('EXIF', exifTiff(false)) : []),
    ...(withMetadata ? webpChunk('XMP ', bytesOf('<exif:GPSLongitude>10.18</exif:GPSLongitude>')) : []),
  ];
  const size = body.length;
  return new Uint8Array([...bytesOf('RIFF'), size & 0xff, (size >>> 8) & 0xff, (size >>> 16) & 0xff,
    (size >>> 24) & 0xff, ...body]);
}

/** Waits until [ready] is true (a FileReader, a Promise), at most about two seconds. */
export async function until(ready: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !ready(); i++) await new Promise((resolve) => setTimeout(resolve, 10));
}
