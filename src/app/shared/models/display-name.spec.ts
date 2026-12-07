import { displayFullName, displayName } from './display-name';
import { DisplayNamePipe } from 'app/pipes/display-name.pipe';

describe('displayName', () => {
  it('puts a capital on each word, after a space, a « - » or an apostrophe', () => {
    expect(displayName('khalil arfaoui')).toBe('Khalil Arfaoui');
    expect(displayName("jean-luc o'neil")).toBe("Jean-Luc O'Neil");
    expect(displayName('d’artagnan')).toBe('D’Artagnan');
    expect(displayName('élodie  ben salem')).toBe('Élodie  Ben Salem');
  });

  it('keeps the rest as typed', () => {
    expect(displayName('McDonald')).toBe('McDonald');
    expect(displayName('KHALIL')).toBe('KHALIL');
    expect(displayName('')).toBe('');
    expect(displayName(null)).toBe('');
  });

  it('a full name without « undefined » when a part is missing', () => {
    expect(displayFullName('khalil', undefined)).toBe('Khalil');
    expect(displayFullName(null, null)).toBe('');
  });

  it('the pipe shows the same', () => {
    expect(new DisplayNamePipe().transform('khalil arfaoui')).toBe('Khalil Arfaoui');
  });
});
