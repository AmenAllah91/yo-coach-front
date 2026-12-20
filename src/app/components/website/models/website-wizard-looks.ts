import {
  ButtonStyle, FontPairing, HeroLayout, Radius, ServicesStyle, SiteColors, TestimonialsStyle, THEME_PRESETS, WebsiteDesign,
} from './website-design';
import { PhotoPalette } from './photo-palette';
import { WizardSpecialty, WizardTone } from './website-wizard-texts';

/**
 * Website assistant (2026-12-20): three finished looks to choose from. They always differ (top of the page, light or
 * dark, how services and reviews are shown) and are drawn at random within what suits the coach's tone, so two coaches
 * with the same answers do not get the same sites. Colors come from the coach's photo when it could be read, else
 * from the ready palettes that suit the job.
 */
export interface WizardLook {
  key: string;
  presetKey: string;
  design: Partial<WebsiteDesign>;
  colors: SiteColors;
}

type Random = () => number;

const BY_TONE: Record<WizardTone, { fonts: FontPairing[]; radius: Radius[]; buttons: ButtonStyle[] }> = {
  SERIOUS: { fonts: ['modern', 'classic'], radius: ['soft', 'sharp'], buttons: ['rounded', 'square'] },
  FRIENDLY: { fonts: ['friendly', 'modern'], radius: ['round', 'soft'], buttons: ['pill', 'rounded'] },
  MOTIVATING: { fonts: ['bold', 'modern'], radius: ['sharp', 'soft'], buttons: ['square', 'pill'] },
  PREMIUM: { fonts: ['editorial', 'classic'], radius: ['sharp', 'soft'], buttons: ['square', 'rounded'] },
};

/** Ready palettes that suit each job (light ones); the dark look takes noir or violet. */
const LIGHT_BY_JOB: Record<WizardSpecialty, string[]> = {
  WEIGHT_LOSS: ['energy', 'nature', 'ocean', 'terracotta'],
  MUSCLE: ['energy', 'studio', 'prestige', 'minimal'],
  FITNESS: ['energy', 'ocean', 'studio', 'nature'],
  SPORT: ['studio', 'energy', 'ocean', 'prestige'],
  NUTRITION: ['nature', 'terracotta', 'ocean', 'editorial'],
  YOGA_PILATES: ['nature', 'terracotta', 'editorial', 'minimal'],
  OTHER: ['studio', 'nature', 'ocean', 'editorial'],
};
const DARK = ['noir', 'violet'];

function shuffle<T>(list: T[], random: Random): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1)) % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pick<T>(list: T[], random: Random): T {
  return list[Math.floor(random() * list.length) % list.length];
}

export function wizardLooks(tone: WizardTone | '', specialty: WizardSpecialty | '', photo: PhotoPalette[],
                            random: Random = Math.random): WizardLook[] {
  const style = BY_TONE[(tone || 'FRIENDLY') as WizardTone];
  const layouts = shuffle<HeroLayout>(['split', 'centered', 'cover', 'card'], random);
  const services = shuffle<ServicesStyle>(['cards', 'list', 'pricing'], random);
  const reviews = shuffle<TestimonialsStyle>(['grid', 'carousel', 'quote'], random);
  const darkIndex = Math.floor(random() * 3) % 3;
  const lightPresets = shuffle(LIGHT_BY_JOB[(specialty || 'OTHER') as WizardSpecialty], random);
  const photoLight = photo.filter((p) => p.mode === 'light');
  const photoDark = photo.find((p) => p.mode === 'dark');

  let light = 0;
  return [0, 1, 2].map((i) => {
    const dark = i === darkIndex;
    let presetKey: string;
    let colors: SiteColors;
    if (dark) {
      presetKey = pick(DARK, random);
      colors = photoDark ? { ...photoDark.colors } : { ...THEME_PRESETS.find((p) => p.key === presetKey)!.colors };
    } else {
      presetKey = lightPresets[light % lightPresets.length];
      const fromPhoto = photoLight[light];
      colors = fromPhoto ? { ...fromPhoto.colors } : { ...THEME_PRESETS.find((p) => p.key === presetKey)!.colors };
      light++;
    }
    return {
      key: `look-${i}`,
      presetKey,
      design: {
        layout: layouts[i],
        font: pick(style.fonts, random),
        radius: pick(style.radius, random),
        buttonStyle: pick(style.buttons, random),
        mode: dark ? 'dark' : 'light',
        heroBackground: random() < 0.5 ? 'gradient' : 'solid',
        servicesStyle: services[i],
        testimonialsStyle: reviews[i],
      },
      colors,
    };
  });
}
