/**
 * Fenko by voice (2027-01-02): the microphone of the chat. The coach speaks, presses « Terminer », the recording is
 * written down by YoCoach (CE /api/yomate/voice) and the text goes in the box, to read before sending. The sound is
 * small on purpose (32 kbit/s, one channel: 2 minutes ≈ 480 KB) and never kept.
 */

/** The formats the browsers record, best first (Chrome / Edge / Firefox: WebM-Opus; Safari: MP4-AAC). */
export const VOICE_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];

/** What the server reads at most (2 minutes); the server says the same in the status. */
export const VOICE_MAX_SECONDS = 120;

/** What a recording gives: the sound and its length, measured here (the server checks it against the size). */
export interface VoiceTake {
  blob: Blob;
  seconds: number;
}

/** The microphone can be used here: a secure page, a browser that records. */
export function voiceSupported(): boolean {
  return typeof window !== 'undefined'
    && typeof (window as any).MediaRecorder === 'function'
    && !!navigator?.mediaDevices?.getUserMedia;
}

/** The format this browser records, or '' to let it choose. */
export function voiceType(isSupported: (type: string) => boolean = (t) => (window as any).MediaRecorder.isTypeSupported?.(t) ?? false): string {
  return VOICE_TYPES.find((type) => {
    try {
      return isSupported(type);
    } catch {
      return false;
    }
  }) ?? '';
}

/**
 * Why the microphone did not start: DENIED (the coach or the browser said no), NONE (no microphone), OTHER.
 */
export type VoiceProblem = 'DENIED' | 'NONE' | 'OTHER';

export class VoiceStartError extends Error {
  constructor(readonly problem: VoiceProblem) {
    super(problem);
  }
}

export function problemOf(e: unknown): VoiceProblem {
  const name = (e as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'DENIED';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'NONE';
  return 'OTHER';
}

/** One recording at a time; the microphone is let go as soon as it stops. */
export class FenkoVoiceRecorder {
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private finished: ((take: VoiceTake | null) => void) | null = null;
  private cancelled = false;

  constructor(private readonly now: () => number = () => Date.now()) {}

  get recording(): boolean {
    return !!this.recorder;
  }

  /** Seconds since the start (0 when not recording). */
  get elapsed(): number {
    return this.recorder ? Math.max(0, (this.now() - this.startedAt) / 1000) : 0;
  }

  async start(): Promise<void> {
    if (this.recorder) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch (e) {
      throw new VoiceStartError(problemOf(e));
    }
    const type = voiceType();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32_000 } : { audioBitsPerSecond: 32_000 });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      throw new VoiceStartError('OTHER');
    }
    this.stream = stream;
    this.recorder = recorder;
    this.chunks = [];
    this.cancelled = false;
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) this.chunks.push(event.data);
    };
    recorder.onstop = () => {
      const seconds = Math.round((this.now() - this.startedAt) / 1000);
      const blob = new Blob(this.chunks, { type: recorder.mimeType || type || 'audio/webm' });
      const done = this.finished;
      const cancelled = this.cancelled;
      this.release();
      done?.(cancelled ? null : { blob, seconds });
    };
    this.startedAt = this.now();
    recorder.start(1000);
  }

  /** Stops and gives the recording (null if nothing was recording). */
  stop(): Promise<VoiceTake | null> {
    const recorder = this.recorder;
    if (!recorder) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.finished = resolve;
      try {
        recorder.stop();
      } catch {
        this.release();
        resolve(null);
      }
    });
  }

  /** Stops and throws the recording away; the microphone is let go. */
  cancel(): void {
    if (!this.recorder) return;
    this.cancelled = true;
    this.finished = null;
    try {
      this.recorder.stop();
    } catch {
      this.release();
    }
  }

  private release(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
    this.chunks = [];
    this.finished = null;
  }
}

/** 0:07, 1:42: the time shown while recording. */
export function voiceClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The text heard goes after what is already in the box (with a space), cut at the box's limit. */
export function withHeard(box: string, heard: string, max: number): string {
  const said = (heard ?? '').trim();
  if (!said) return box;
  const before = (box ?? '').replace(/\s+$/, '');
  return (before ? `${before} ${said}` : said).slice(0, max);
}
