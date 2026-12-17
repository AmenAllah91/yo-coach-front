export type CoachOnboardingStep = 'business-goals' | 'location-timezone' | 'units' | 'completed';
export type CoachWeightUnit = 'kg' | 'lbs';
export type CoachDistanceUnit = 'km' | 'miles';
export type CoachMeasurementUnit = 'cm' | 'in';
export type CoachLanguage = 'English' | 'French' | 'Arabic';

export interface CoachOnboardingState {
  coachId: string;
  currentStep: CoachOnboardingStep;
  completedSteps: CoachOnboardingStep[];
  completed: boolean;

  coachRole: string;
  coachRoleOther: string;
  coachingMode: string;
  activeClientsRange: string;
  managementTools: string[];
  managementOther: string;
  coachingSoftware: string;
  biggestChallenge: string;
  biggestChallengeOther: string;
  businessGoals: string[];
  targetClientsRange: string;
  /** Several answers since 2026-12-17; the single fields above hold the first one. */
  coachRoles?: string[];
  coachingModes?: string[];
  biggestChallenges?: string[];
  /** « Do you have a laptop? »: YES, NO or empty. */
  hasLaptop?: string;
  completedAt?: string | null;
  updatedAt?: string | null;

  country: string;
  city: string;
  timezone: string;
  language: CoachLanguage;

  weightUnit: CoachWeightUnit;
  distanceUnit: CoachDistanceUnit;
  measurementUnit: CoachMeasurementUnit;
}

export interface CoachOnboardingStepPayload {
  coachRole?: string;
  coachRoleOther?: string;
  coachingMode?: string;
  activeClientsRange?: string;
  managementTools?: string[];
  managementOther?: string;
  coachingSoftware?: string;
  biggestChallenge?: string;
  biggestChallengeOther?: string;
  businessGoals?: string[];
  targetClientsRange?: string;
  coachRoles?: string[];
  coachingModes?: string[];
  biggestChallenges?: string[];
  hasLaptop?: string;

  country?: string;
  city?: string;
  timezone?: string;
  language?: CoachLanguage;

  weightUnit?: CoachWeightUnit;
  distanceUnit?: CoachDistanceUnit;
  measurementUnit?: CoachMeasurementUnit;
}
