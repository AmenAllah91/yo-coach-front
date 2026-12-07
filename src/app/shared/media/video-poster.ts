/**
 * An exercise's picture taken from its video (2026-12-07). Videos sent as files have no picture of their own
 * (YouTube used to give one): the coach's browser takes one when the video is chosen, from the file on the
 * coach's computer (nothing is downloaded), and it is sent as the exercise's image.
 */

/** The file name of a picture taken here: recognised later, so a new video can replace it. */
export const POSTER_SUFFIX = '-from-video.jpg';

export function isVideoPoster(url: string | null | undefined): boolean {
  return !!url && url.split('?')[0].toLowerCase().includes(POSTER_SUFFIX);
}

/** « Barbell Squat.mp4 » → « barbell-squat-from-video.jpg ». */
export function posterName(videoName: string): string {
  const base = videoName
    .replace(/\.[^.]+$/, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return (base || 'exercise') + POSTER_SUFFIX;
}

/** The second the picture is taken at: 1 s in (the starting position), earlier in a very short video. */
export function posterTime(duration: number): number {
  return Number.isFinite(duration) && duration > 0 ? Math.min(1, duration / 3) : 0;
}

/**
 * A JPEG (at most `maxWidth` px wide) of the video at `posterTime`. null when the browser cannot read the video
 * or takes longer than `timeoutMs`: the exercise then simply has no picture, as before.
 */
export function posterFromVideo(file: File, maxWidth = 1280, timeoutMs = 20000): Promise<File | null> {
  if (typeof document === 'undefined' || !file) return Promise.resolve(null);
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  const done = (result: File | null) => {
    URL.revokeObjectURL(url);
    video.removeAttribute('src');
    video.load();
    return result;
  };

  const capture = new Promise<File | null>((resolve) => {
    video.addEventListener('error', () => resolve(null), { once: true });
    video.addEventListener(
      'loadedmetadata',
      () => {
        video.addEventListener(
          'seeked',
          () => {
            const width = video.videoWidth;
            const height = video.videoHeight;
            if (!width || !height) return resolve(null);
            const scale = Math.min(1, maxWidth / width);
            const canvas = document.createElement('canvas');
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            const context = canvas.getContext('2d');
            if (!context) return resolve(null);
            context.drawImage(video, 0, 0, canvas.width, canvas.height);
            canvas.toBlob(
              (blob) => resolve(blob ? new File([blob], posterName(file.name), { type: 'image/jpeg' }) : null),
              'image/jpeg',
              0.82,
            );
          },
          { once: true },
        );
        video.currentTime = posterTime(video.duration);
      },
      { once: true },
    );
    video.src = url;
  });

  const late = new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs));
  return Promise.race([capture, late]).then(done, () => done(null));
}
