/* eslint-disable @typescript-eslint/no-explicit-any */
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface MealTemplateDto {
  id?: string;
  name: string;
  mealType?: string;
  servings?: number;
  totalTimeMinutes?: number | null;
  coverImage?: string | null;
  directions?: string[];
  foods: any[];
  template?: boolean;
  draft?: boolean;
  macrosOnly?: boolean;
  /** 2026-12-23: the other versions of the meal (options), kept in the library. */
  optionName?: string | null;
  options?: { id?: string | null; name?: string | null; foods: any[]; mealTargets?: any }[];
}

/** Filter of the meals page: every meal, recipes only, or meals with foods only. */
export type MealKindFilter = 'all' | 'recipe' | 'meal';

@Injectable({ providedIn: 'root' })
export class MealsService {
  private readonly base = `${environment.baseApiUrl}/api/meals`;
  private readonly templatesBase = `${environment.baseApiUrl}/api/meal-templates`;
  /** Writes show their own progress (button, optimistic list): no full-screen loader. */
  private readonly quiet = { headers: { 'X-Skip-Loader': 'true' } };

  constructor(private http: HttpClient) {}

  getMeals(page = 0, size = 10, search?: string, kind: MealKindFilter = 'all', mine = false): Observable<any> {
    const params: Record<string, string | number> = { page, size };
    if (search?.trim()) params['search'] = search.trim();
    if (mine) params['mine'] = 'true'; // « Les miens » of a team (2026-12-24)
    if (kind !== 'all') params['recipe'] = String(kind === 'recipe');
    return this.http.get<any>(this.base, { params });
  }


  /**
   * Only used by the "Add a meal from a template" modal, which shows its own skeletons: without the quiet header,
   * the preload and the refresh at each opening put the full-screen loader over the modal.
   */
  getMealLibrary(recipe: boolean, page = 0, size = 3, search = ''): Observable<any> {
    let params = new HttpParams()
      .set('recipe', String(recipe))
      .set('page', String(page))
      .set('size', String(size));

    if (search.trim()) {
      params = params.set('search', search.trim());
    }

    return this.http.get<any>(`${this.base}/library`, { params, ...this.quiet });
  }

  /** First rows of each library list, kept for the whole session: the modal opens filled in the next editor too. */
  private readonly librarySnapshots = new Map<boolean, { meals: any[]; total: number }>();

  librarySnapshot(recipe: boolean): { meals: any[]; total: number } | null {
    return this.librarySnapshots.get(recipe) ?? null;
  }

  rememberLibrary(recipe: boolean, meals: any[], total: number): void {
    this.librarySnapshots.set(recipe, { meals, total });
  }

  getMeal(id: string): Observable<any> {
    return this.http.get<any>(`${this.base}/${id}`);
  }

  createMeal(payload: any): Observable<any> {
    return this.http.post<any>(this.base, payload, this.quiet);
  }

  updateMeal(id: string, payload: any): Observable<any> {
    return this.http.put<any>(`${this.base}/${id}`, payload, this.quiet);
  }

  deleteMeal(id: string): Observable<any> {
    return this.http.delete<any>(`${this.base}/${id}`, this.quiet);
  }

  duplicateMeal(id: string): Observable<any> {
    return this.http.post<any>(`${this.base}/${id}/duplicate`, {}, this.quiet);
  }

  getTemplates(): Observable<MealTemplateDto[]> {
    return this.http.get<MealTemplateDto[]>(this.templatesBase);
  }

  saveTemplate(payload: MealTemplateDto): Observable<any> {
    return this.http.post<any>(this.templatesBase, payload, this.quiet);
  }
}
