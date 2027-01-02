import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { AdminCoachesService } from '../../../service/admin-coaches.service';
import { CoachOnboardingState } from '../../../models/coach-onboarding.model';

/** One question of the sign-up and what the coach chose (a translation key each), plus a text typed in « Autre ». */
interface AnswerRow { question: string; answers: string[]; other?: string; }

/**
 * « Réponses à l'inscription » (2026-12-17): what a coach answered to the sign-up questions, for the administrators to
 * understand who signs up (role, way of coaching, clients, laptop, tools, challenges, goals).
 */
@Component({
  selector: 'app-coach-onboarding-answers', standalone: true, imports: [CommonModule, TranslateModule],
  templateUrl: './coach-onboarding-answers.component.html', styleUrl: './coach-onboarding-answers.component.scss',
})
export class CoachOnboardingAnswersComponent implements OnChanges {
  @Input({ required: true }) coachId = '';
  state: CoachOnboardingState | null = null;
  rows: AnswerRow[] = [];
  loading = true;
  error = false;

  constructor(private readonly api: AdminCoachesService) {}

  ngOnChanges(): void { this.load(); }

  load(): void {
    this.loading = true; this.error = false; this.state = null; this.rows = [];
    this.api.onboarding(this.coachId).subscribe({
      next: (state) => { this.state = state; this.rows = state ? answerRows(state) : []; this.loading = false; },
      error: () => { this.error = true; this.loading = false; },
    });
  }
}

/** The questions in the order the coach saw them; an answer saved before 2026-12-17 (one only) is a list of one. */
export function answerRows(s: CoachOnboardingState): AnswerRow[] {
  const many = (list: string[] | undefined, one: string | undefined) => list?.length ? list : one ? [one] : [];
  const keys = (group: string, values: string[]) => values.map((v) => v === 'OTHER' ? 'COACH_ONBOARDING.OTHER' : `COACH_ONBOARDING.${group}.${v}`);
  const roleKey = (v: string) => ({ PERSONAL_TRAINER: 'PERSONAL_TRAINER', ONLINE_COACH: 'ONLINE_COACH', NUTRITION_COACH: 'NUTRITION_COACH', STRENGTH_CONDITIONING_COACH: 'STRENGTH', GYM_OWNER: 'GYM_OWNER' } as Record<string, string>)[v] ?? v;
  const modeKey = (v: string) => ({ IN_PERSON_ONLY: 'IN_PERSON', ONLINE_ONLY: 'ONLINE', BOTH: 'BOTH', JUST_GETTING_STARTED: 'STARTING' } as Record<string, string>)[v] ?? v;
  const toolKey = (v: string) => ({ WHATSAPP_MESSENGER: 'WHATSAPP', SPREADSHEETS: 'SPREADSHEETS', PDF_DOCUMENTS: 'PDF', COACHING_SOFTWARE: 'SOFTWARE', OWN_SYSTEM: 'OWN_SYSTEM', NOTHING_YET: 'NOTHING' } as Record<string, string>)[v] ?? v;
  const roles = many(s.coachRoles, s.coachRole);
  const challenges = many(s.biggestChallenges, s.biggestChallenge);
  const tools = s.managementTools || [];
  const otherTools = [tools.includes('COACHING_SOFTWARE') ? s.coachingSoftware : '', tools.includes('OTHER') ? s.managementOther : ''].filter(Boolean).join(' · ');
  // The questions no longer asked since 2027-01-02 (too many questions): shown only for a coach who answered them before.
  const retired: AnswerRow[] = [
    { question: 'COACH_ONBOARDING.QUESTIONS.LAPTOP', answers: keys('LAPTOP', s.hasLaptop ? [s.hasLaptop] : []) },
    { question: 'COACH_ONBOARDING.QUESTIONS.MANAGEMENT', answers: keys('TOOLS', tools.map(toolKey)), other: otherTools },
    { question: 'COACH_ONBOARDING.QUESTIONS.CHALLENGE', answers: keys('CHALLENGE', challenges), other: challenges.includes('OTHER') ? s.biggestChallengeOther : '' },
    { question: 'COACH_ONBOARDING.QUESTIONS.GOALS', answers: keys('GOAL', s.businessGoals || []) },
    { question: 'COACH_ONBOARDING.QUESTIONS.TARGET_CLIENTS', answers: keys('TARGET_RANGE', s.targetClientsRange ? [s.targetClientsRange] : []) },
  ];
  return [
    { question: 'COACH_ONBOARDING.QUESTIONS.ROLE', answers: keys('ROLE', roles.map(roleKey)), other: roles.includes('OTHER') ? s.coachRoleOther : '' },
    { question: 'COACH_ONBOARDING.QUESTIONS.MODE', answers: keys('MODE', many(s.coachingModes, s.coachingMode).map(modeKey)) },
    { question: 'COACH_ONBOARDING.QUESTIONS.ACTIVE_CLIENTS', answers: keys('CLIENT_RANGE', s.activeClientsRange ? [s.activeClientsRange] : []) },
    ...retired.filter((row) => row.answers.length || row.other),
  ];
}
