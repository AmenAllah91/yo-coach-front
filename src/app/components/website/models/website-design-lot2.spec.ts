import { normalizeDesign } from './website-design';

/** Lot 2 (2026-12-20): shapes of the sections and the new questions section. */
describe('normalizeDesign — lot 2', () => {
  it('puts the questions before the contact form in an order saved before they existed', () => {
    const d = normalizeDesign({ sectionOrder: ['services', 'about', 'contact', 'video'] as any });
    expect(d.sectionOrder.indexOf('faq')).toBe(d.sectionOrder.indexOf('contact') - 1);
    expect(d.sectionOrder.slice(0, 2)).toEqual(['services', 'about']);
  });

  it('keeps known shapes and falls back to cards and grid', () => {
    expect(normalizeDesign({ servicesStyle: 'pricing', testimonialsStyle: 'quote' } as any).servicesStyle).toBe('pricing');
    const d = normalizeDesign({ servicesStyle: 'table', testimonialsStyle: 'wall' } as any);
    expect(d.servicesStyle).toBe('cards');
    expect(d.testimonialsStyle).toBe('grid');
  });
});
