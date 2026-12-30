import { limitRefusal, uploadRefusal } from './AuthInterceptor';

/** 2026-12-30: the refusals of the file service get their own message, not « Failed to submit data. ». */
describe('uploadRefusal', () => {
  it('reads the code of the file service, even when the body came as text', () => {
    expect(uploadRefusal({ status: 429, error: '{"code":"DAILY_UPLOAD_LIMIT","message":"x"}' })).toBe('DAILY_UPLOAD_LIMIT');
    expect(uploadRefusal({ status: 415, error: { code: 'FILE_TYPE_NOT_ALLOWED', error: 'x' } })).toBe('FILE_TYPE_NOT_ALLOWED');
    expect(uploadRefusal({ status: 413, error: { code: 'VIDEO_TOO_LARGE' } })).toBe('VIDEO_TOO_LARGE');
  });

  it('a file refused before the server, without a code, is too large all the same', () => {
    expect(uploadRefusal({ status: 413, error: '<html>413 Request Entity Too Large</html>' })).toBe('FILE_TOO_LARGE');
  });

  it('leaves the other errors alone (Fenko going too fast is not an upload)', () => {
    expect(uploadRefusal({ status: 429, error: { code: 'AI_RATE_LIMITED' } })).toBeNull();
    expect(uploadRefusal({ status: 500, error: { code: 'FILE_TOO_LARGE' } })).toBeNull();
    expect(uploadRefusal({ status: 415, error: null })).toBeNull();
  });
});

/** 2026-12-30: too many invitations today, a call full or too long: their own message too. */
describe('limitRefusal', () => {
  it('reads the limits of invitations and calls', () => {
    expect(limitRefusal({ status: 429, error: { code: 'INVITATION_DAILY_LIMIT', message: 'x' } })).toBe('INVITATION_DAILY_LIMIT');
    expect(limitRefusal({ status: 409, error: { code: 'CALL_FULL', maxParticipants: 12 } })).toBe('CALL_FULL');
    expect(limitRefusal({ status: 409, error: { code: 'CALL_TOO_LONG' } })).toBe('CALL_TOO_LONG');
  });

  it('leaves the other refusals alone', () => {
    expect(limitRefusal({ status: 409, error: { code: 'EXERCISE_EXISTS' } })).toBeNull();
    expect(limitRefusal({ status: 500, error: { code: 'CALL_FULL' } })).toBeNull();
  });
});
