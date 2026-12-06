import { FormAssignment } from '../../forms/services/assignments-api.service';
import { ProfilClientComponent } from './profil-client.component';

/**
 * The profile's « Check-ins » tab (2026-12-03): one list (late, waiting, to review, reviewed), the chosen one read beside
 * it. Checked on the component's own logic (the page needs the whole app to be created).
 */
describe('ProfilClientComponent check-ins list', () => {
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString();
  const a = (id: string, status: FormAssignment['status'], extra: Partial<FormAssignment> = {}): FormAssignment =>
    ({ id, formId: 'f1', formName: 'Bilan', ownerId: 'coach', assigneeId: 'c1', status, ...extra }) as FormAssignment;

  function page(): ProfilClientComponent {
    const c: any = Object.create(ProfilClientComponent.prototype);
    Object.assign(c, {
      clientId: 'c1', activeTab: 'checkins', submissionFormFilter: '', checkinFilter: 'all', reviewedShown: 10,
      selectedCheckinKey: null, checkinDetailOpen: false, linkedCheckin: null, signupAnswers: null,
      submissionsLoaded: true, assignedLoaded: true, MISSED_AFTER_DAYS: 7,
      allSubmissions: [
        a('r-new', 'SUBMITTED', { submittedAt: day(-1) }),
        a('ok-1', 'REVIEWED', { submittedAt: day(-8) }),
        a('r-old', 'SUBMITTED', { submittedAt: day(-15) }),
      ],
      assignedAssignments: [],
    });
    c.assignedAssignments = [a('late', 'ASSIGNED', { dueAt: day(-2) }), a('due', 'OPENED', { dueAt: day(3) }), a('gone', 'ASSIGNED', { dueAt: day(-20) })];
    c.groupAssigned();
    return c as ProfilClientComponent;
  }

  it('lists late, waiting, to review then reviewed; the missed ones apart', () => {
    const c = page();
    expect(c.checkinItems.map(i => `${i.kind}:${i.key}`)).toEqual(['late:late', 'due:due', 'to_review:r-new', 'to_review:r-old', 'reviewed:ok-1']);
    expect(c.missedItems.map(i => i.key)).toEqual(['gone']);
    expect(c.pendingSubmissionsCount).toBe(2);
    expect(c.lateCount).toBe(1);
  });

  it('the chips show only what to review, or only what is late', () => {
    const c = page();
    c.setCheckinFilter('to_review');
    expect(c.checkinItems.map(i => i.key)).toEqual(['r-new', 'r-old']);
    c.setCheckinFilter('late');
    expect(c.checkinItems.map(i => i.key)).toEqual(['late']);
    c.setCheckinFilter('late');
    expect(c.checkinFilter).toBe('all');
  });

  it('opens on the first to review, else the newest one received', () => {
    const c = page();
    (c as any).chooseDefaultCheckin();
    expect(c.selectedCheckinKey).toBe('r-new');

    const reviewedOnly = page();
    reviewedOnly.allSubmissions = [a('ok-1', 'REVIEWED', { submittedAt: day(-8) })];
    (reviewedOnly as any).chooseDefaultCheckin();
    expect(reviewedOnly.selectedCheckinKey).toBe('ok-1');
  });

  it('after « Traité, suivant », the next one to review is shown and the list follows', () => {
    const c = page();
    c.selectedCheckinKey = 'r-new';
    expect(c.nextToReview?.id).toBe('r-old');

    c.onCheckinReviewed({ updated: a('r-new', 'REVIEWED', { submittedAt: day(-1), coachFeedback: 'Bravo' }), goNext: true });

    expect(c.selectedCheckinKey).toBe('r-old');
    expect(c.pendingSubmissionsCount).toBe(1);
    expect(c.allSubmissions.find(x => x.id === 'r-new')?.coachFeedback).toBe('Bravo');
  });

  it('a check-in from a link that is in no list is still shown', () => {
    const c = page();
    const old = a('elsewhere', 'REVIEWED', { submittedAt: day(-90) });
    c.showCheckin(old);
    expect(c.selectedCheckinKey).toBe('elsewhere');
    expect(c.selectedCheckin?.id).toBe('elsewhere');
    expect(c.checkinDetailOpen).toBeTrue();
  });

  it('keeps the oldest reviewed ones behind « Voir plus »', () => {
    const c = page();
    c.allSubmissions = Array.from({ length: 13 }, (_, i) => a(`ok-${i}`, 'REVIEWED', { submittedAt: day(-i - 1) }));
    expect(c.checkinItems.filter(i => i.kind === 'reviewed').length).toBe(10);
    expect(c.hiddenReviewedCount).toBe(3);
    c.showMoreReviewed();
    expect(c.hiddenReviewedCount).toBe(0);
  });
});
