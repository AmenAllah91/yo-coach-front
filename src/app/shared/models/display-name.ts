/**
 * A client's name as shown (2026-11-26, as on the mobile): the first letter of each word in capital, after a space, a
 * « - » or an apostrophe (« khalil arfaoui » → « Khalil Arfaoui », « jean-luc o'neil » → « Jean-Luc O'Neil »). The
 * rest stays as typed (« McDonald »). Display only: the stored, searched and sent values never change.
 */
export function displayName(value: string | null | undefined): string {
  return (value ?? '').replace(/(^|[\s'’-])(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase());
}

/** « Prénom Nom » as shown, without « undefined » when a part is missing. */
export function displayFullName(firstName: string | null | undefined, lastName: string | null | undefined): string {
  return displayName(`${firstName ?? ''} ${lastName ?? ''}`.trim());
}
