import { ManageCheckinsComponent } from './manage-checkins.component';

/** The inbox list reads the 2026-12-03 answers too: a photo count on a row (the opened check-in is CheckinDetailComponent). */
describe('ManageCheckinsComponent question kinds', () => {
  const words: Record<string, string> = { CHECKIN_PHOTOS_ONE: '1 photo', CHECKIN_PHOTOS_MANY: '{{count}} photos' };
  // Only the reading helpers: no screen, no request.
  const component: ManageCheckinsComponent = Object.create(ManageCheckinsComponent.prototype);
  (component as any).translate = { instant: (key: string, params?: any) => (words[key] ?? key).replace('{{count}}', params?.count) };

  it('shows a photo answer on a row as its count', () => {
    expect(component.previewValue({ questionId: 'q3', label: 'Photos', kind: 'PHOTO', value: '1', number: 1, alert: false })).toBe('1 photo');
    expect(component.previewValue({ questionId: 'q3', label: 'Photos', kind: 'PHOTO', value: '3', number: 3, alert: false })).toBe('3 photos');
  });
});
