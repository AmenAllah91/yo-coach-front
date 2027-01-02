import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { FeatherModule } from 'angular-feather';
import { allIcons } from 'angular-feather/icons';
import { of } from 'rxjs';

import { MealplanDayService } from '../../../service/mealplan-day.service';
import { ClientNutritionComponent } from './client-nutrition.component';

/** « Modifié » ticked off food by food (2027-01-02): the client unticks what he did not eat. */
describe('ClientNutritionComponent foods not eaten', () => {
  let component: any;
  let sent: any[];
  const today = new Date();
  const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const food = (id: string, name: string, calories: number, protein: number, carbs: number, fat: number, quantity = 150) =>
    ({ id, name, quantity, unit: 'g', manual: true, calories, protein, carbs, fat });
  const lunch = () => ({
    id: 'l', name: 'Déjeuner',
    mealTargets: { calories: 600, proteinG: 54, carbsG: 45, fatG: 22 },
    foods: [food('chicken', 'Poulet', 300, 50, 0, 10), food('rice', 'Riz', 200, 4, 45, 1), food('oil', 'Huile d’olive', 100, 0, 0, 11, 10)],
  });

  beforeEach(async () => {
    sent = [];
    await TestBed.configureTestingModule({
      imports: [ClientNutritionComponent, HttpClientTestingModule, RouterTestingModule, TranslateModule.forRoot(), FeatherModule.pick(allIcons)],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { paramMap: of(convertToParamMap({})), queryParamMap: of(convertToParamMap({})), queryParams: of({}), snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}), queryParams: {} } },
        },
        { provide: MealplanDayService, useValue: { updatePlanDay: (day: any) => { sent.push(day); return of(day); }, getMealPhotoUrl: () => of(null) } },
      ],
    }).compileComponents();
    TestBed.inject(TranslateService).use('fr');
    component = TestBed.createComponent(ClientNutritionComponent).componentInstance;
    const day = { id: 'd1', date: iso, dayNumber: 1, status: 'PENDING', dayTargets: { calories: 1800 }, meals: [lunch()], clientMealLogs: [] };
    const plan = { id: 'p1', name: 'Maintien', mealDays: [day] };
    component.plans = [plan];
    component.item = { plan, day, date: today };
  });

  it('shows each food ticked under « Modifié », sends the foods unticked and the part they leave', () => {
    component.openReport(component.day.meals[0]);
    component.reportStatus = 'MODIFIED';
    expect(component.reportTicksFoods).toBeTrue();
    expect(component.reportFoods.map((f: any) => f.id)).toEqual(['chicken', 'rice', 'oil']);
    component.toggleReportFood({ id: 'rice' });
    component.saveReport();
    expect(sent.length).toBe(1);
    const log = sent[0].clientMealLogs.find((entry: any) => entry.mealId === 'l');
    expect(log.status).toBe('MODIFIED');
    expect(log.notEatenFoodIds).toEqual(['rice']);
    expect(log.portion).toBe(0.67);
    expect(component.foodNotEaten(component.day.meals[0], { id: 'rice' })).toBeTrue();
    expect(component.mealChip(component.day.meals[0]).label).toBe('Modifié');
  });

  it('every food unticked: no save, « Sauté » is the answer', () => {
    component.openReport(component.day.meals[0]);
    component.reportStatus = 'MODIFIED';
    ['chicken', 'rice', 'oil'].forEach(id => component.toggleReportFood({ id }));
    expect(component.reportAllLeftOut).toBeTrue();
    expect(component.reportCanSave).toBeFalse();
    component.saveReport();
    expect(sent.length).toBe(0);
    expect(component.reportMeal).not.toBeNull();
  });

  it('another answer drops the foods; a meal with only macros keeps ¼ ½ ¾', () => {
    component.openReport(component.day.meals[0]);
    component.reportStatus = 'MODIFIED';
    component.toggleReportFood({ id: 'rice' });
    component.reportStatus = 'AS_PLANNED';
    component.saveReport();
    const log = sent[0].clientMealLogs.find((entry: any) => entry.mealId === 'l');
    expect(log.notEatenFoodIds).toBeUndefined();
    expect(log.portion).toBeUndefined();

    component.day.meals[0].macrosOnly = true;
    component.openReport(component.day.meals[0]);
    component.reportStatus = 'MODIFIED';
    expect(component.reportTicksFoods).toBeFalse();
  });
});
