import { uploadRefusal } from './AuthInterceptor';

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
