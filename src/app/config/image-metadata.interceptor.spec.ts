import { HttpEvent, HttpHandler, HttpRequest, HttpResponse } from '@angular/common/http';
import { Observable, lastValueFrom, of } from 'rxjs';
import { ImageMetadataInterceptor, cleanFormData } from './image-metadata.interceptor';
import {
  JPEG_PICTURE, bytesOf, jpegWithMetadata, jpegWithoutMetadata, pngWithMetadata, pngWithoutMetadata, textOf,
} from '@shared/image-metadata.test-files';

/** The requests the interceptor hands on, and whether it did so at once (before any waiting). */
function recorder(): { next: HttpHandler; sent: HttpRequest<unknown>[] } {
  const sent: HttpRequest<unknown>[] = [];
  return {
    sent,
    next: {
      handle: (request: HttpRequest<unknown>): Observable<HttpEvent<unknown>> => {
        sent.push(request);
        return of(new HttpResponse({ status: 200 }));
      },
    },
  };
}

function entriesOf(form: FormData): Array<[string, FormDataEntryValue]> {
  const entries: Array<[string, FormDataEntryValue]> = [];
  form.forEach((value, key) => entries.push([key, value]));
  return entries;
}

async function bytesOfFile(value: FormDataEntryValue | Blob): Promise<Uint8Array> {
  return new Uint8Array(await (value as Blob).arrayBuffer());
}

/** 2026-12-25: every photo uploaded from the site leaves without its GPS position and other metadata, in one place. */
describe('ImageMetadataInterceptor', () => {
  const interceptor = new ImageMetadataInterceptor();

  it('rebuilds a FormData with the cleaned photo, the other fields kept in the same order', async () => {
    const form = new FormData();
    form.append('conversationId', 'c-1');
    form.append('file', new File([jpegWithMetadata(6)], 'IMG_1234.jpg', { type: 'image/jpeg' }), 'IMG_1234.jpg');
    form.append('content', 'Ma photo du matin');
    const request = new HttpRequest('POST', '/api/chat/messages/upload', form);
    const { next, sent } = recorder();

    await lastValueFrom(interceptor.intercept(request, next));

    expect(sent.length).toBe(1);
    const body = sent[0].body as FormData;
    expect(body instanceof FormData).toBeTrue();
    expect(body).not.toBe(form);
    expect(sent[0].url).toBe('/api/chat/messages/upload');
    expect(sent[0].method).toBe('POST');
    const entries = entriesOf(body);
    expect(entries.map(([key]) => key)).toEqual(['conversationId', 'file', 'content']);
    expect(entries[0][1]).toBe('c-1');
    expect(entries[2][1]).toBe('Ma photo du matin');
    const photo = entries[1][1] as File;
    expect(photo.name).toBe('IMG_1234.jpg');
    expect(photo.type).toBe('image/jpeg');
    const bytes = await bytesOfFile(photo);
    expect(textOf(bytes)).not.toContain('GPS');
    expect(Array.from(bytes.subarray(bytes.length - JPEG_PICTURE.length))).toEqual(JPEG_PICTURE);
  });

  it('cleans a photo whose type is missing, found by its first bytes', async () => {
    const form = new FormData();
    form.append('file', new Blob([pngWithMetadata()]), 'capture.png');
    form.append('path', 'coach-websites/coach-1');
    const { next, sent } = recorder();

    await lastValueFrom(interceptor.intercept(new HttpRequest('POST', '/files/upload/in-path', form), next));

    const entries = entriesOf(sent[0].body as FormData);
    expect((entries[0][1] as File).name).toBe('capture.png');
    expect(Array.from(await bytesOfFile(entries[0][1]))).toEqual(Array.from(pngWithoutMetadata()));
    expect(entries[1]).toEqual(['path', 'coach-websites/coach-1']);
  });

  it('cleans a photo sent as the whole body', async () => {
    const photo = new Blob([jpegWithMetadata()], { type: 'image/jpeg' });
    const { next, sent } = recorder();

    await lastValueFrom(interceptor.intercept(new HttpRequest('PUT', '/upload', photo), next));

    expect(sent[0].body).not.toBe(photo);
    expect(Array.from(await bytesOfFile(sent[0].body as Blob))).toEqual(Array.from(jpegWithoutMetadata()));
  });

  it('leaves JSON and GET requests untouched, at once', () => {
    const json = new HttpRequest('POST', '/api/meals', { name: 'Lunch', coverImage: 'data:image/png;base64,AAAA' });
    const get = new HttpRequest('GET', '/api/meals');
    const { next, sent } = recorder();

    interceptor.intercept(json, next).subscribe();
    interceptor.intercept(get, next).subscribe();

    expect(sent.length).toBe(2); // no waiting
    expect(sent[0]).toBe(json);
    expect(sent[1]).toBe(get);
  });

  it('leaves a PDF in a FormData untouched, at once', () => {
    const form = new FormData();
    form.append('file', new File([new Uint8Array(bytesOf('%PDF-1.7 GPS'))], 'programme.pdf', { type: 'application/pdf' }));
    form.append('name', 'Programme');
    const request = new HttpRequest('POST', '/api/workouts/file', form);
    const { next, sent } = recorder();

    interceptor.intercept(request, next).subscribe();

    expect(sent.length).toBe(1);
    expect(sent[0]).toBe(request);
    expect(sent[0].body).toBe(form);
  });

  it('sends the same request when the photo has nothing to remove', async () => {
    const form = new FormData();
    form.append('file', new File([jpegWithoutMetadata()], 'plain.jpg', { type: 'image/jpeg' }));
    const request = new HttpRequest('POST', '/api/users/me/public-photo', form);
    const { next, sent } = recorder();

    await lastValueFrom(interceptor.intercept(request, next));

    expect(sent[0]).toBe(request);
    expect(await cleanFormData(form)).toBe(form);
  });
});
