import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { concat, Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { environment } from '@env/environment';

export interface FoodReplacementGroupItem {
  foodRefId: string;
  quantity: number;
  unit: string;
  servingId?: string | null;

  name?: string;
  energy?: number;
  protein?: number;
  carbohydrates?: number;
  fat?: number;
  servingSize?: number;
  servingDescription?: string;
  general?: boolean;
  /** 2026-11-23: only for a plan line: the quantity the client gets, scaled by CE on the planned quantity. */
  adjustedQuantity?: number | null;
}

export interface FoodReplacementGroup {
  id?: string;
  name: string;
  description?: string;
  clientNote?: string;
  active: boolean;
  foods: FoodReplacementGroupItem[];
  coachId?: string;
  createdBy?: string;
  /** Who made it in a team (2026-12-24); null or absent: the head coach. */
  authorId?: string | null;
  createdDate?: string;
  lastModifiedDate?: string;
}

export interface Page<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

@Injectable({
  providedIn: 'root',
})
export class FoodReplacementGroupsService {
  private readonly baseUrl = `${environment.baseApiUrl}/api/food-replacement-groups`;
  private readonly groupsCache = new Map<string, Page<FoodReplacementGroup>>();

  constructor(private http: HttpClient) {}

  getGroups(
    page = 0,
    size = 20,
    search?: string,
    active?: boolean,
    skipLoader = false,
    /** « Les miens » of a team (2026-12-24). */
    mine = false,
  ): Observable<Page<FoodReplacementGroup>> {
    let params = new HttpParams()
      .set('page', page)
      .set('size', size);

    if (search?.trim()) {
      params = params.set('search', search.trim());
    }

    if (active !== undefined) {
      params = params.set('active', active);
    }

    if (mine) {
      params = params.set('mine', true);
    }

    const cacheKey = `${page}|${size}|${search?.trim() || ''}|${active ?? 'all'}|${mine ? 'mine' : 'team'}`;
    const request = this.http.get<Page<FoodReplacementGroup>>(this.baseUrl, {
      params,
      headers: skipLoader ? { 'X-Skip-Loader': 'true' } : {},
    }).pipe(tap((result) => this.groupsCache.set(cacheKey, result)));
    const cached = this.groupsCache.get(cacheKey);

    // Returning cached data first makes revisits instant; the HTTP response then
    // refreshes the list without blocking the interface.
    return cached ? concat(of(cached), request) : request;
  }

  getGroup(id: string): Observable<FoodReplacementGroup> {
    return this.http.get<FoodReplacementGroup>(`${this.baseUrl}/${id}`);
  }

  createGroup(group: FoodReplacementGroup): Observable<FoodReplacementGroup> {
    return this.http.post<FoodReplacementGroup>(this.baseUrl, group, { headers: { 'X-Skip-Loader': 'true' } }).pipe(
      tap(() => this.groupsCache.clear()),
    );
  }

  updateGroup(id: string, group: FoodReplacementGroup): Observable<FoodReplacementGroup> {
    return this.http.put<FoodReplacementGroup>(`${this.baseUrl}/${id}`, group, { headers: { 'X-Skip-Loader': 'true' } }).pipe(
      tap(() => this.groupsCache.clear()),
    );
  }

  deleteGroup(id: string): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/${id}`, { headers: { 'X-Skip-Loader': 'true' } }).pipe(
      tap(() => this.groupsCache.clear()),
    );
  }

  getGroupsByFood(foodRefId: string): Observable<FoodReplacementGroup[]> {
    return this.http.get<FoodReplacementGroup[]>(
      `${this.baseUrl}/by-food/${foodRefId}`
    );
  }

  /** quiet: no page loader nor error toast (the client's « Changer », read in the background). */
  getFoodRefIdsWithReplacementGroups(mealPlanId: string, quiet = false): Observable<string[]> {
    const headers = quiet ? { 'X-Skip-Loader': 'true', 'X-Skip-Toast': 'true' } : {};
    return this.http.get<string[]>(
      `${this.baseUrl}/plan/${mealPlanId}/food-ref-ids`, { headers }
    );
  }

  getReplacementGroupsForAssignedFood(
    mealPlanId: string,
    mealDayId: string,
    mealId: string,
    foodId: string
  ): Observable<FoodReplacementGroup[]> {
    return this.http.get<FoodReplacementGroup[]>(
      `${this.baseUrl}/assigned-plan/${mealPlanId}/days/${mealDayId}/meals/${mealId}/foods/${foodId}`
    );
  }
}
