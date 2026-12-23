import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface MoodOfDay { date: string; mood: number; }

/** « Humeur du jour » (2026-12-23, CE DailyMoodService): one face a day, for the client only. */
@Injectable({ providedIn: 'root' })
export class MyMoodService {
  private readonly url = `${environment.baseApiUrl}/api/me/moods`;

  constructor(private http: HttpClient) {}

  mine(days = 7): Observable<MoodOfDay[]> {
    return this.http.get<MoodOfDay[]>(this.url, { params: { days } });
  }

  set(date: string, mood: number): Observable<MoodOfDay> {
    return this.http.put<MoodOfDay>(`${this.url}/${date}`, { mood });
  }

  clear(date: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/${date}`);
  }
}
