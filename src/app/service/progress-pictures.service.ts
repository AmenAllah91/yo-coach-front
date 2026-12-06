import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface ProgressPicture {
  id: string;
  imageUrl: string;
  groupId?: string;
  weight: number;
  pose?: string;
  note?: string;
  date: string;
  createdBy?: string;
  addedByRole?: "COACH" | "CLIENT";
  client?: { id: string };
  createdAt?: string;
  updatedAt?: string;
}

export interface SaveProgressPictureRequest {
  imageUrl: string;
  groupId?: string;
  /** None for a picture taken in a check-in (the check-in has its own weight question). */
  weight: number | null;
  pose?: string;
  note?: string;
  date: string;
  clientId: string;
}

@Injectable({
  providedIn: 'root'
})
export class ProgressPicturesService {
  private apiUrl = `${environment.baseApiUrl}/api/progress-pictures/`;

  constructor(private http: HttpClient) {}

  createProgressPicture(body: SaveProgressPictureRequest, skipLoader = false): Observable<ProgressPicture> {
    return this.http.post<ProgressPicture>(this.apiUrl, body, { headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {} });
  }

  updateProgressPicture(id: string, body: SaveProgressPictureRequest): Observable<ProgressPicture> {
    return this.http.put<ProgressPicture>(`${this.apiUrl}${id}`, body);
  }

  getProgressPicturesByClient(clientId: string, skipLoader = false): Observable<ProgressPicture[]> {
    return this.http.get<ProgressPicture[]>(`${this.apiUrl}client/${clientId}`, {
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    });
  }

  deleteProgressPicture(id: string, skipLoader = false): Observable<void> {
    return this.http.delete<void>(`${this.apiUrl}${id}`, { headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {} });
  }
}
