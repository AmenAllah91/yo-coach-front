import {
  cleanImageFile,
  exifOrientation,
  orientationExifSegment,
  sniffImageType,
  withoutImageMetadata,
} from './image-metadata';
import {
  APP0_JFIF, APP14_ADOBE, APP2_ICC, APP2_MPF, COM, DHT, DQT, EOI, JPEG_PICTURE, PNG_IDAT, PNG_IEND,
  PNG_IHDR, PNG_PLTE, PNG_SIGNATURE, PNG_TRNS, SCAN, SOF0, SOI, SOS, bytesOf, exifSegment, jpegSegment,
  jpegWithMetadata, jpegWithoutMetadata, pngChunk, pngWithMetadata, pngWithoutMetadata, textOf, webp,
} from './image-metadata.test-files';

/**
 * 2026-12-25: photos sent from the site kept the phone's GPS position (EXIF), XMP, IPTC, text and comments. They now
 * leave without them, every byte of the picture kept (no new drawing, no loss of quality, transparency kept).
 */
describe('withoutImageMetadata — JPEG', () => {
  it('removes EXIF (GPS), XMP, extended XMP, COM and APP13, and keeps APP0, APP2 ICC, APP14 and the picture', () => {
    const clean = withoutImageMetadata(jpegWithMetadata(), 'image/jpeg')!;

    expect(Array.from(clean)).toEqual(Array.from(jpegWithoutMetadata()));
    expect(Array.from(clean.subarray(clean.length - JPEG_PICTURE.length))).toEqual(JPEG_PICTURE);
    const text = textOf(clean);
    for (const secret of ['GPS', 'Exif', 'adobe.com', 'Taken at home', 'Photoshop', 'Tunis']) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain('JFIF');
    expect(text).toContain('ICC_PROFILE');
    expect(text).toContain('Adobe');
  });

  it('keeps the orientation (6) of a big-endian EXIF in a minimal EXIF block, where the EXIF was', () => {
    const clean = withoutImageMetadata(jpegWithMetadata(6, false), 'image/jpeg')!;

    const minimal = [
      0xff, 0xe1, 0x00, 0x22, ...bytesOf('Exif\0\0'),
      0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // MM, 42, IFD0 at 8
      0x00, 0x01, // one entry
      0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, // Orientation, SHORT, 1, 6
      0x00, 0x00, 0x00, 0x00, // no next IFD
    ];
    expect(Array.from(clean)).toEqual([...SOI, ...APP0_JFIF, ...minimal, ...APP2_ICC, ...APP14_ADOBE, ...DQT,
      ...SOF0, ...DHT, ...JPEG_PICTURE]);
    expect(textOf(clean)).not.toContain('GPS');
    expect(exifOrientation(clean.subarray(SOI.length + APP0_JFIF.length + 10, SOI.length + APP0_JFIF.length + 36)))
      .toEqual({ value: 6, littleEndian: false });
  });

  it('keeps the orientation (6) of a little-endian EXIF in a minimal EXIF block in the same byte order', () => {
    const clean = withoutImageMetadata(jpegWithMetadata(6, true), 'image/jpeg')!;

    const minimal = [
      0xff, 0xe1, 0x00, 0x22, ...bytesOf('Exif\0\0'),
      0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, // II, 42, IFD0 at 8
      0x01, 0x00,
      0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00,
    ];
    expect(Array.from(clean)).toEqual([...SOI, ...APP0_JFIF, ...minimal, ...APP2_ICC, ...APP14_ADOBE, ...DQT,
      ...SOF0, ...DHT, ...JPEG_PICTURE]);
    expect(Array.from(orientationExifSegment(6, true))).toEqual(minimal);
  });

  it('writes no EXIF block for an upright photo (orientation 1)', () => {
    const clean = withoutImageMetadata(jpegWithMetadata(1), 'image/jpeg')!;
    expect(Array.from(clean)).toEqual(Array.from(jpegWithoutMetadata()));
  });

  it('gives back the same bytes when there is nothing to remove, and when the photo was cleaned before', () => {
    const plain = jpegWithoutMetadata();
    expect(withoutImageMetadata(plain, 'image/jpeg')).toBe(plain);

    const turned = withoutImageMetadata(jpegWithMetadata(8), 'image/jpeg')!;
    expect(withoutImageMetadata(turned, 'image/jpeg')).toBe(turned);
  });

  it('handles 0xFF fill bytes and markers without a length before the picture', () => {
    const tem = [0xff, 0x01];
    const source = new Uint8Array([...SOI, 0xff, 0xff, ...APP0_JFIF, 0xff, 0xff, ...COM, ...tem, ...DQT, ...SOF0,
      ...JPEG_PICTURE]);
    const clean = withoutImageMetadata(source, 'image/jpeg')!;
    expect(Array.from(clean)).toEqual([...SOI, 0xff, 0xff, ...APP0_JFIF, ...tem, ...DQT, ...SOF0, ...JPEG_PICTURE]);
  });

  it('removes what follows the end of the picture (motion photo video, MPF pictures) and its MPF block', () => {
    const source = new Uint8Array([...SOI, ...APP0_JFIF, ...APP2_MPF, ...DQT, ...SOF0, ...JPEG_PICTURE,
      ...SOI, ...exifSegment(false), ...bytesOf('ftypmp42 GPS of the video')]);
    const clean = withoutImageMetadata(source, 'image/jpeg')!;
    expect(Array.from(clean)).toEqual([...SOI, ...APP0_JFIF, ...DQT, ...SOF0, ...JPEG_PICTURE]);
  });

  it('removes a comment put between two scans of a progressive JPEG, the scans kept as they are', () => {
    const secondScan = [...DHT, ...SOS, 0x9a, 0xff, 0x00, 0xbc];
    const source = new Uint8Array([...SOI, ...DQT, ...SOF0, ...SOS, ...SCAN.slice(0, 6), ...COM, ...secondScan, ...EOI]);
    const clean = withoutImageMetadata(source, 'image/jpeg')!;
    expect(Array.from(clean)).toEqual([...SOI, ...DQT, ...SOF0, ...SOS, ...SCAN.slice(0, 6), ...secondScan, ...EOI]);
  });

  it('keeps a picture cut before its end as it is, without the metadata before it', () => {
    const source = new Uint8Array([...SOI, ...exifSegment(false), ...DQT, ...SOF0, ...SOS, ...SCAN]);
    const clean = withoutImageMetadata(source, 'image/jpeg')!;
    expect(Array.from(clean)).toEqual([...SOI, ...DQT, ...SOF0, ...SOS, ...SCAN]);
  });

  it('reads the bytes, not the declared type: a JPEG named as a PNG is cleaned too', () => {
    const clean = withoutImageMetadata(jpegWithMetadata(), 'image/png')!;
    expect(Array.from(clean)).toEqual(Array.from(jpegWithoutMetadata()));
    expect(withoutImageMetadata(jpegWithMetadata(), '')).not.toBeNull();
  });
});

describe('withoutImageMetadata — PNG', () => {
  it('removes eXIf, tEXt, iTXt, zTXt, tIME, private chunks and what follows IEND; the picture stays byte for byte',
    () => {
      const clean = withoutImageMetadata(pngWithMetadata(), 'image/png')!;

      expect(Array.from(clean)).toEqual([...PNG_SIGNATURE, ...PNG_IHDR, ...PNG_PLTE, ...PNG_TRNS, ...PNG_IDAT,
        ...PNG_IEND]);
      expect(textOf(clean)).not.toContain('GPS');
      expect(textOf(clean)).not.toContain('Taken at home');
    });

  it('keeps the color and animation chunks', () => {
    const extra = [...pngChunk('gAMA', [0, 0, 0xb1, 0x8f]), ...pngChunk('sRGB', [0]), ...pngChunk('pHYs',
      [0, 0, 0x0e, 0xc4, 0, 0, 0x0e, 0xc4, 1])];
    const source = new Uint8Array([...PNG_SIGNATURE, ...PNG_IHDR, ...extra, ...pngChunk('tIME', [7, 234, 12, 25, 9, 30,
      0]), ...PNG_IDAT, ...PNG_IEND]);
    const clean = withoutImageMetadata(source, 'image/png')!;
    expect(Array.from(clean)).toEqual([...PNG_SIGNATURE, ...PNG_IHDR, ...extra, ...PNG_IDAT, ...PNG_IEND]);
  });

  it('gives back the same bytes when there is nothing to remove', () => {
    const plain = pngWithoutMetadata();
    expect(withoutImageMetadata(plain, 'image/png')).toBe(plain);
  });
});

describe('withoutImageMetadata — WebP', () => {
  it('removes EXIF and XMP, clears their flags in VP8X, keeps the odd-size padding and rewrites the RIFF size', () => {
    const clean = withoutImageMetadata(webp(true), 'image/webp')!;

    expect(Array.from(clean)).toEqual(Array.from(webp(false)));
    expect(new DataView(clean.buffer, clean.byteOffset).getUint32(4, true)).toBe(clean.length - 8);
    expect(clean[20] & 0x0c).toBe(0); // VP8X flags
    expect(clean[20] & 0x10).toBe(0x10); // transparency kept
    expect(textOf(clean)).not.toContain('GPS');
  });

  it('gives back the same bytes when there is nothing to remove', () => {
    const plain = webp(false);
    expect(withoutImageMetadata(plain, 'image/webp')).toBe(plain);
  });
});

describe('withoutImageMetadata — files it leaves alone', () => {
  it('gives null for unreadable or cut files', () => {
    expect(withoutImageMetadata(new Uint8Array(300).fill(3), 'image/jpeg')).toBeNull();
    expect(withoutImageMetadata(new Uint8Array(0), 'image/jpeg')).toBeNull();
    // Cut in the middle of the EXIF block.
    expect(withoutImageMetadata(jpegWithMetadata().subarray(0, 40), 'image/jpeg')).toBeNull();
    // No picture at all.
    expect(withoutImageMetadata(new Uint8Array([...SOI, ...APP0_JFIF, ...EOI]), 'image/jpeg')).toBeNull();
    // A segment longer than the file.
    expect(withoutImageMetadata(new Uint8Array([...SOI, ...jpegSegment(0xe1, [1, 2]).slice(0, 4), 1]), 'image/jpeg'))
      .toBeNull();
    expect(withoutImageMetadata(pngWithMetadata().subarray(0, 50), 'image/png')).toBeNull();
    expect(withoutImageMetadata(webp(true).subarray(0, 40), 'image/webp')).toBeNull();
  });

  it('gives null for the types it does not read (GIF, SVG, HEIC, PDF) and never reads a PDF or a video', () => {
    expect(withoutImageMetadata(new Uint8Array([...bytesOf('GIF89a'), 1, 0, 1, 0]), 'image/gif')).toBeNull();
    expect(withoutImageMetadata(new Uint8Array(bytesOf('<svg xmlns="http://www.w3.org/2000/svg"/>')), 'image/svg+xml'))
      .toBeNull();
    expect(withoutImageMetadata(new Uint8Array([0, 0, 0, 24, ...bytesOf('ftypheic')]), 'image/heic')).toBeNull();
    expect(withoutImageMetadata(new Uint8Array(bytesOf('%PDF-1.7')), 'application/pdf')).toBeNull();
    expect(withoutImageMetadata(jpegWithMetadata(), 'application/pdf')).toBeNull();
    expect(withoutImageMetadata(jpegWithMetadata(), 'video/mp4')).toBeNull();
  });

  it('recognises JPEG, PNG and WebP by their first bytes', () => {
    expect(sniffImageType(jpegWithMetadata())).toBe('image/jpeg');
    expect(sniffImageType(pngWithMetadata())).toBe('image/png');
    expect(sniffImageType(webp(true))).toBe('image/webp');
    expect(sniffImageType(new Uint8Array(bytesOf('%PDF-1.7')))).toBeNull();
  });
});

describe('cleanImageFile', () => {
  it('gives a new file with the same name, type and date, without the metadata', async () => {
    const photo = new File([jpegWithMetadata(6)], 'IMG_1234.jpg', { type: 'image/jpeg', lastModified: 1766650000000 });

    const clean = await cleanImageFile(photo);

    expect(clean).not.toBe(photo);
    expect(clean.name).toBe('IMG_1234.jpg');
    expect(clean.type).toBe('image/jpeg');
    expect(clean.lastModified).toBe(1766650000000);
    const bytes = new Uint8Array(await clean.arrayBuffer());
    expect(textOf(bytes)).not.toContain('GPS');
    expect(Array.from(bytes.subarray(bytes.length - JPEG_PICTURE.length))).toEqual(JPEG_PICTURE);
  });

  it('gives back the same file when there is nothing to remove, or when it is not a photo', async () => {
    const plain = new File([jpegWithoutMetadata()], 'plain.jpg', { type: 'image/jpeg' });
    const pdf = new File([jpegWithMetadata()], 'programme.pdf', { type: 'application/pdf' });
    const gif = new File([new Uint8Array([...bytesOf('GIF89a'), 1, 0, 1, 0])], 'a.gif', { type: 'image/gif' });

    expect(await cleanImageFile(plain)).toBe(plain);
    expect(await cleanImageFile(pdf)).toBe(pdf);
    expect(await cleanImageFile(gif)).toBe(gif);
    const notABlob = { type: 'image/png', size: 8, name: 'not-a-blob.png' } as unknown as File;
    expect(await cleanImageFile(notABlob)).toBe(notABlob);
  });

  it('cleans a blob without type by its first bytes, and keeps it a blob', async () => {
    const blob = new Blob([pngWithMetadata()]);

    const clean = await cleanImageFile(blob);

    expect(clean).not.toBe(blob);
    expect(clean instanceof File).toBeFalse();
    expect(Array.from(new Uint8Array(await clean.arrayBuffer()))).toEqual(Array.from(pngWithoutMetadata()));
  });
});
