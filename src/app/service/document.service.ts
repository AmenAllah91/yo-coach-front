import { Injectable } from '@angular/core';
import {Observable, of, throwError} from "rxjs";
import {catchError, map, tap} from "rxjs/operators";
import {HttpClient} from "@angular/common/http";
import {environment} from "@env/environment";

@Injectable({
  providedIn: 'root'
})
export class DocumentService {

  constructor(private http: HttpClient) {}

  private documentUrl=environment.documentServiceUrl;
  private apiUrl=environment.baseApiUrl;

  uploadPublicProfilePhoto(file: File): Observable<{ photoUrl: string }> {
    const formData = new FormData();
    formData.append('file', file);
    return this.http.post<{ photoUrl: string }>(`${this.apiUrl}/api/users/me/public-photo`, formData);
  }

  getFilesInFolder(path: string, skipLoader = false): Observable<string[]> {
    const url = `${this.documentUrl}/files/list`;
    return this.http.get<string[]>(url, {
      params: { path },
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }

  simpleUploadPhoto(file: File,directoryUrl:string):Observable<any>
  {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('filePath', directoryUrl);
    const uploadUrl = `${this.documentUrl+"/client-photo/upload/path"}`;
    return this.http.post(uploadUrl, formData,{ responseType: 'text' });
  }
  uploadPhoto(file: File, id: string,directoryUrl:string):Observable<any>
  {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('filePath', directoryUrl+'/'+id);
    const uploadUrl = `${this.documentUrl+"/client-photo/upload/path"}`;
    return this.http.post(uploadUrl, formData,{ responseType: 'text' });
  }
  getPhoto(id: string,directoryUrl:string, skipLoader = false): Observable<any> {
    const requestBody = {
      objectPath: `${directoryUrl}/${id}`
    };
    const downloadUrl = `${this.documentUrl}/client-photo/client-photo/generate-url`;
    return this.http.post(downloadUrl, requestBody, {
      responseType: 'text',
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }
  simpleGenerateFileUrl(pathToFile:string, skipLoader = false){
    const getPhototUrl = `${this.documentUrl}/client-photo/client-photo/generate-url`;
    const body = {objectPath:  pathToFile};
    return this.http.post(getPhototUrl, body, {responseType: 'text', headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {}});
  }

  /**
   * A file sent to our server is saved as a signed link valid 2 hours (exercise pictures and videos…).
   * For display: the stored link at once, then a renewed one (asked once per link, kept 90 minutes).
   * Any other link is returned unchanged.
   */
  private readonly freshUrls = new Map<string, { url: string; at: number }>();
  freshUrl(stored: string | null | undefined): string {
    if (!stored || !/[?&]X-Amz-Signature=/i.test(stored)) return stored || '';
    const known = this.freshUrls.get(stored);
    if (known && Date.now() - known.at < 90 * 60 * 1000) return known.url;
    const shown = known?.url ?? stored;
    this.freshUrls.set(stored, { url: shown, at: Date.now() });
    this.refreshStoredFileUrl(stored).subscribe({
      next: (url) => { if (/^https?:\/\//.test(url)) this.freshUrls.set(stored, { url, at: Date.now() }); },
      error: () => {},
    });
    return shown;
  }

  /**
   * For a video about to play: one link that works now (asked again unless renewed less than 90 minutes ago).
   * Unlike freshUrl it never changes afterwards, so the video does not restart while it plays.
   */
  playableUrl(stored: string | null | undefined): Observable<string> {
    if (!stored || !/[?&]X-Amz-Signature=/i.test(stored)) return of(stored || '');
    const known = this.freshUrls.get(stored);
    if (known && known.url !== stored && Date.now() - known.at < 90 * 60 * 1000) return of(known.url);
    return this.refreshStoredFileUrl(stored).pipe(
      map((url) => (/^https?:\/\//.test(url) ? url : stored)),
      tap((url) => { if (url !== stored) this.freshUrls.set(stored, { url, at: Date.now() }); }),
      catchError(() => of(stored)),
    );
  }

  refreshStoredFileUrl(storedUrl: string): Observable<string> {
    try {
      const parsed = new URL(storedUrl);
      const segments = parsed.pathname
        .split('/')
        .filter(Boolean)
        .map((segment) => decodeURIComponent(segment));

      // MinIO URLs contain the bucket first. The document service expects the
      // exact object key, including the generated filename.
      if (segments.length < 2) {
        return throwError(() => new Error('Invalid stored document URL'));
      }

      return this.simpleGenerateFileUrl(segments.slice(1).join('/'), true); // a display refresh: no full-screen loader
    } catch (error) {
      return throwError(() => error);
    }
  }
  downloadFile(path: string): Observable<Blob> {
    const downloadUrl = `${this.documentUrl}/files/downloadFile`;
    const body = { objectPath: path };
    return this.http.post(downloadUrl, body, { responseType: 'blob' });
  }
  downloadZip(paths: string[], zipName?: string) {
    const url = `${this.documentUrl}/files/downloadZip`;
    const body = { objectPaths: paths, zipName };
    return this.http.post(url, body, { responseType: 'blob' });
  }

  /** skipLoader: the screen shows its own progress (a check-in photo slot), not the full-screen loader. */
  uploadFileInPath(file: File,path: string, skipLoader = false): Observable<string> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('path', path);

    const url = `${this.documentUrl}/files/upload/in-path`;

    return this.http.post(url, formData, { responseType: 'text', headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {} });
  }

  deleteFile(objectPath: string): Observable<void> {
    const url = `${this.documentUrl}/files/delete`;
    return this.http.delete<void>(url, {
      params: { objectPath }
    });
  }

}
