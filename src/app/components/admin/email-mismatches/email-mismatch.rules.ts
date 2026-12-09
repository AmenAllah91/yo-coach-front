/**
 * Admin list of the accounts whose two addresses differ (2026-12-09): the small rules of the page. No imports: tested in
 * Node (tests/petits-restes-site.test.cjs).
 */
export type EmailRepair = 'keep-login' | 'use-profile';

export interface EmailMismatchLike {
  userId?: string | null;
  login?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  profileEmail?: string | null;
  loginEmail?: string | null;
}

const text = (value: string | null | undefined): string => String(value ?? '').trim();

/** The name shown for the account: first and last name, else the login, else the id. */
export function accountName(account: EmailMismatchLike | null | undefined): string {
  const name = `${text(account?.firstName)} ${text(account?.lastName)}`.trim();
  return name || text(account?.login) || text(account?.userId);
}

/** The address the account will have everywhere after this choice. */
export function repairAddress(account: EmailMismatchLike | null | undefined, repair: EmailRepair): string {
  return text(repair === 'keep-login' ? account?.loginEmail : account?.profileEmail);
}

/** A choice is offered only when its address exists (an empty side cannot be copied). */
export function canRepair(account: EmailMismatchLike | null | undefined, repair: EmailRepair): boolean {
  return repairAddress(account, repair).includes('@');
}

/** The message of a refusal of the server (CE EmailChangeService codes). */
export function repairErrorKey(error: any): string {
  const code = String(error?.error?.code ?? '').toUpperCase();
  if (code === 'EMAIL_IN_USE') return 'ADMIN_EMAILS_ERROR_IN_USE';
  if (code === 'EMAIL_INVALID') return 'ADMIN_EMAILS_ERROR_INVALID';
  if (code === 'LOGIN_NOT_FOUND') return 'ADMIN_EMAILS_ERROR_NO_LOGIN';
  return 'ADMIN_EMAILS_ERROR_FAILED';
}
