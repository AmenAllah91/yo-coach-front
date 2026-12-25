import { fittedSize, hasTransparency, nameForType, shrinkWebsitePhoto, WEBSITE_PHOTO_MAX_SIDE } from './website-photo';

/** A photo of [width] × [height] made of noise (a phone photo does not compress well either). */
async function photo(width: number, height: number, type: string): Promise<File> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  const pixels = context.createImageData(width, height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] = (i * 7) % 256;
    pixels.data[i + 1] = Math.random() * 255;
    pixels.data[i + 2] = (i / 4) % 256;
    pixels.data[i + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), type, 0.98));
  return new File([blob], `IMG_1234.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
}

async function sizeOf(file: Blob): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  return { width: bitmap.width, height: bitmap.height };
}

describe('website photos made lighter (2026-12-25)', () => {
  let timeout = 0;
  beforeEach(() => { timeout = jasmine.DEFAULT_TIMEOUT_INTERVAL; jasmine.DEFAULT_TIMEOUT_INTERVAL = 30000; });
  afterEach(() => (jasmine.DEFAULT_TIMEOUT_INTERVAL = timeout));
  it('fits the largest side, never makes a photo bigger', () => {
    expect(fittedSize(4000, 3000)).toEqual({ width: 1920, height: 1440 });
    expect(fittedSize(3000, 4000)).toEqual({ width: 1440, height: 1920 });
    expect(fittedSize(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it('names the file after its new type', () => {
    expect(nameForType('IMG_1234.PNG', 'image/jpeg')).toBe('IMG_1234.jpg');
    expect(nameForType('logo.png', 'image/png')).toBe('logo.png');
    expect(nameForType('photo', 'image/jpeg')).toBe('photo.jpg');
  });

  it('sees a transparent pixel', () => {
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 1, 2, 3, 255]))).toBeFalse();
    expect(hasTransparency(new Uint8ClampedArray([1, 2, 3, 255, 1, 2, 3, 10]))).toBeTrue();
  });

  it('makes a big phone photo light and at most 1920 px', async () => {
    const big = await photo(4000, 3000, 'image/jpeg');
    const light = await shrinkWebsitePhoto(big);
    expect(light.size).toBeLessThan(big.size / 3);
    expect(light.type).toBe('image/jpeg');
    expect(await sizeOf(light)).toEqual({ width: WEBSITE_PHOTO_MAX_SIDE, height: 1440 });
  });

  it('keeps a small light photo as it is', async () => {
    const small = await photo(300, 200, 'image/jpeg');
    expect(await shrinkWebsitePhoto(small)).toBe(small);
  });

  it('keeps the transparency of a PNG logo', async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 2400;
    canvas.height = 1200;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#18aae8';
    context.beginPath();
    context.arc(600, 600, 500, 0, Math.PI * 2);
    context.fill();
    context.font = 'bold 400px sans-serif';
    context.fillText('YO', 1200, 750);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
    const logo = new File([blob], 'logo.png', { type: 'image/png' });
    const light = await shrinkWebsitePhoto(logo);
    expect(light.type).toBe('image/png');
    expect(await sizeOf(light)).toEqual({ width: 1920, height: 960 });
  });

  it('turns a big opaque PNG photo into a JPEG', async () => {
    const png = await photo(2400, 1800, 'image/png');
    const light = await shrinkWebsitePhoto(png);
    expect(light.type).toBe('image/jpeg');
    expect(light.name).toBe('IMG_1234.jpg');
  });

  it('sends a file it cannot read as it is', async () => {
    const broken = new File([new Uint8Array([1, 2, 3])], 'x.jpg', { type: 'image/jpeg' });
    expect(await shrinkWebsitePhoto(broken)).toBe(broken);
    const pdf = new File([new Uint8Array([1])], 'x.pdf', { type: 'application/pdf' });
    expect(await shrinkWebsitePhoto(pdf)).toBe(pdf);
  });
});
