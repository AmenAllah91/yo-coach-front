import { Injectable } from '@angular/core';
import { HttpEvent, HttpHandler, HttpInterceptor, HttpRequest } from '@angular/common/http';
import { Observable, defer, switchMap } from 'rxjs';
import { cleanImageFile, isBlob, mayBeImage } from '@shared/image-metadata';

/**
 * Every photo sent from the site leaves without what can tell where or when it was taken (2026-12-25): EXIF (GPS
 * position included), XMP, IPTC, text and comments (see image-metadata.ts). All the uploads of the site go through
 * HttpClient with a FormData (coach photo, public photo, branding logo, website images, contact form cover, exercise
 * and food images, chat attachments, progress and check-in photos, meal photos…): they are cleaned here, in one place,
 * before the request leaves. Before, the file server stored them with the phone's position.
 *
 * Only a request carrying an image (or a file without type) waits for the cleaning; every other request goes on at
 * once, untouched.
 */
@Injectable()
export class ImageMetadataInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<unknown>, next: HttpHandler): Observable<HttpEvent<unknown>> {
    const body = req.body;
    if (isFormData(body)) {
      if (!formDataMayHoldImage(body)) return next.handle(req);
      return defer(() => cleanFormData(body)).pipe(
        switchMap((clean) => next.handle(clean === body ? req : req.clone({ body: clean }))),
      );
    }
    if (isBlob(body) && mayBeImage(body.type)) {
      return defer(() => cleanImageFile(body)).pipe(
        switchMap((clean) => next.handle(clean === body ? req : req.clone({ body: clean }))),
      );
    }
    return next.handle(req);
  }
}

function isFormData(value: unknown): value is FormData {
  return typeof FormData !== 'undefined' && value instanceof FormData;
}

/** True when a file of the form may be a photo (an image, or a file without type); a PDF or a video is not. */
export function formDataMayHoldImage(form: FormData): boolean {
  let found = false;
  form.forEach((value) => {
    if (!found && isBlob(value) && mayBeImage(value.type)) found = true;
  });
  return found;
}

/**
 * [form] with its photos cleaned: a new FormData with the same fields in the same order (texts and other files as they
 * were), or [form] itself when no photo had anything to remove.
 */
export async function cleanFormData(form: FormData): Promise<FormData> {
  const entries: Array<[string, FormDataEntryValue]> = [];
  form.forEach((value, key) => entries.push([key, value]));
  const cleaned = await Promise.all(entries.map(([, value]) =>
    typeof value === 'string' || !mayBeImage(value.type) ? Promise.resolve(value) : cleanImageFile(value)));
  if (cleaned.every((value, i) => value === entries[i][1])) return form;
  const copy = new FormData();
  entries.forEach(([key, original], i) => {
    const value = cleaned[i];
    if (typeof value === 'string') copy.append(key, value);
    else copy.append(key, value, (value as File).name ?? (original as File).name);
  });
  return copy;
}
