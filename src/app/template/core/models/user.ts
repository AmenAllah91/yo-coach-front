export class User {
  id!: string;
  login!: string;
  password!: string;
  email!: string;
  firstName!: string;
  lastName!: string;
  token!: string;
  avatarUrl!: string;
  authorities: [];
  birthDate: null;
  phoneNumber!: string;
  identificationNumber!: string;
  bio!: string
  /** Founding Coach badge (2026-12-18), read only. */
  foundingCoach?: boolean;
  foundingCoachNumber?: number | null;
  /** True while the Founding Coach has not seen the welcome window (2026-12-18). */
  foundingWelcomePending?: boolean;


}
