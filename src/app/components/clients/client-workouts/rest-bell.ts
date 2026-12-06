/**
 * Cloche de fin du repos (mode guidé), la même que dans l'appli mobile : une cloche de boxe (ding-ding-ding) et une
 * vibration là où le navigateur sait vibrer (téléphones Android). Le client peut couper le son depuis le player ; son
 * choix est gardé dans ce navigateur. Sans son (navigateur qui bloque, pas de sortie audio), le player marche pareil :
 * l'alerte rouge s'affiche quand même.
 */
export class RestBell {
  static readonly asset = 'assets/sounds/rest_over.wav';
  private static readonly storageKey = 'yc.workoutPlayer.sound';

  soundOn = RestBell.readPreference();
  private audio: HTMLAudioElement | null = null;
  private unlocked = false;

  /**
   * Les navigateurs (Safari sur iPhone surtout) ne laissent jouer un son qu'après un geste du client. Appelé sur ses
   * gestes (ouvrir le player, valider une série) : la cloche est jouée muette puis arrêtée, elle pourra sonner ensuite.
   */
  unlock(): void {
    const audio = this.element();
    if (!audio || this.unlocked) return;
    audio.muted = true;
    const done = () => {
      audio.pause();
      audio.currentTime = 0;
      audio.muted = false;
    };
    try {
      Promise.resolve(audio.play()).then(() => { done(); this.unlocked = true; }, () => { audio.muted = false; });
    } catch {
      audio.muted = false;
    }
  }

  /** La cloche (si le son est allumé) et une double vibration. */
  ring(): void {
    try {
      // Chrome refuses (and logs an error) a vibration before any tap on the page.
      const activation = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
      if (activation?.hasBeenActive !== false) navigator.vibrate?.([400, 150, 400]);
    } catch {
      // Vibration refusée : la cloche et l'alerte suffisent.
    }
    if (!this.soundOn) return;
    const audio = this.element();
    if (!audio) return;
    try {
      audio.muted = false;
      audio.currentTime = 0;
      Promise.resolve(audio.play()).catch(() => undefined);
    } catch {
      // Son bloqué par le navigateur : l'alerte rouge reste.
    }
  }

  setSoundOn(on: boolean): void {
    this.soundOn = on;
    if (!on) this.stop();
    try {
      localStorage.setItem(RestBell.storageKey, on ? 'on' : 'off');
    } catch {
      // Stockage indisponible (navigation privée) : le choix vaut pour cette séance.
    }
  }

  stop(): void {
    if (!this.audio) return;
    this.audio.pause();
    this.audio.currentTime = 0;
  }

  dispose(): void {
    this.stop();
    this.audio = null;
  }

  private element(): HTMLAudioElement | null {
    if (this.audio) return this.audio;
    if (typeof Audio === 'undefined') return null;
    this.audio = new Audio(RestBell.asset);
    this.audio.preload = 'auto';
    return this.audio;
  }

  private static readPreference(): boolean {
    try {
      return localStorage.getItem(RestBell.storageKey) !== 'off';
    } catch {
      return true;
    }
  }
}
