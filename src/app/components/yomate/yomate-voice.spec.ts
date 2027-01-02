import { VOICE_TYPES, problemOf, voiceClock, voiceType, withHeard } from './yomate-voice';
import { voiceName } from 'app/service/yomate.service';

/** Fenko by voice (2027-01-02): the small rules of the microphone. */
describe('Fenko voice', () => {
  it('shows the time as 0:07 and 2:00', () => {
    expect(voiceClock(7.9)).toBe('0:07');
    expect(voiceClock(120)).toBe('2:00');
    expect(voiceClock(-3)).toBe('0:00');
  });

  it('puts what was said after the text of the box, with a space, within the limit', () => {
    expect(withHeard('', '  Bonjour Fenko ', 2000)).toBe('Bonjour Fenko');
    expect(withHeard('Pour Sami :  ', 'nheb programme', 2000)).toBe('Pour Sami : nheb programme');
    expect(withHeard('Déjà écrit', '   ', 2000)).toBe('Déjà écrit');
    expect(withHeard('abc', 'defgh', 6)).toBe('abc de');
  });

  it('records in the first format the browser knows, else lets it choose', () => {
    expect(voiceType((t) => t === 'audio/mp4')).toBe('audio/mp4'); // Safari
    expect(voiceType((t) => t.startsWith('audio/webm'))).toBe(VOICE_TYPES[0]); // Chrome, Edge
    expect(voiceType(() => false)).toBe('');
    expect(voiceType(() => { throw new Error('old browser'); })).toBe('');
  });

  it('tells a blocked microphone from a missing one', () => {
    expect(problemOf({ name: 'NotAllowedError' })).toBe('DENIED');
    expect(problemOf({ name: 'NotFoundError' })).toBe('NONE');
    expect(problemOf(new Error('x'))).toBe('OTHER');
  });

  it('sends the recording under a name of its format', () => {
    expect(voiceName('audio/webm;codecs=opus')).toBe('voice.webm');
    expect(voiceName('audio/mp4')).toBe('voice.m4a');
    expect(voiceName('audio/ogg;codecs=opus')).toBe('voice.ogg');
    expect(voiceName('')).toBe('voice.webm');
  });
});
