import { fenkoBlocks, fenkoLine, fenkoPage } from './yomate-links';

describe('Fenko answers easy to read (2026-12-28)', () => {
  it('opens only YoCoach pages, never a web address or an unknown page', () => {
    expect(fenkoPage('yocoach:programs')).toEqual({ path: ['/workout/program-library'] });
    expect(fenkoPage('yocoach:meal-plans')).toEqual({ path: ['/nutrition/plans'] });
    expect(fenkoPage('yocoach:branding')).toEqual({ path: ['/theme'] });
    expect(fenkoPage('yocoach:client/abc123')).toEqual({ path: ['/clients/profil-client', 'abc123'] });
    expect(fenkoPage('yocoach:client/abc123/workouts')).toEqual({ path: ['/clients/profil-client', 'abc123'], query: { tab: 'workouts' } });
    expect(fenkoPage('yocoach:program/p1')).toEqual({ path: ['/workout/edit-workout', 'p1'] });
    expect(fenkoPage('yocoach:meal-plan/m1')).toEqual({ path: ['/nutrition/create-full-plan', 'm1'] });
    expect(fenkoPage('yocoach:questionnaire/f1')).toEqual({ path: ['/forms', 'f1', 'edit'] });

    for (const bad of ['https://evil.example', 'javascript:alert(1)', 'yocoach:admin', 'yocoach:constructor',
      'yocoach:client/../admin', 'yocoach:client/abc/payments', 'yocoach:program/p1/x', 'yocoach:client/a%2Fb', '/clients']) {
      expect(fenkoPage(bad)).withContext(bad).toBeNull();
    }
  });

  it('cuts a line into plain text, bold words and links; a web link keeps only its label', () => {
    expect(fenkoLine('Ouvrez [Programmes](yocoach:programs) puis **Créer un programme**.')).toEqual([
      { text: 'Ouvrez ' },
      { text: 'Programmes', link: { path: ['/workout/program-library'] } },
      { text: ' puis ' },
      { text: 'Créer un programme', bold: true },
      { text: '.' },
    ]);
    expect(fenkoLine('Voir [ici](https://evil.example) <b>x</b>')).toEqual([{ text: 'Voir ici <b>x</b>' }]);
  });

  it('makes paragraphs, lists and steps', () => {
    const blocks = fenkoBlocks('Voici comment faire :\n\n1. Ouvrez Clients\n2. Cliquez sur Julie\n\n- un\n- deux\nFin.');
    expect(blocks.map((b) => b.kind)).toEqual(['p', 'ol', 'ul', 'p']);
    expect(blocks[1].start).toBe(1);
    expect(blocks[1].lines.length).toBe(2);
    expect(blocks[2].lines[1]).toEqual([{ text: 'deux' }]);
    expect(fenkoBlocks('Bonjour\nça va ?')).toEqual([{ kind: 'p', lines: [[{ text: 'Bonjour' }], [{ text: 'ça va ?' }]] }]);
    expect(fenkoBlocks('')).toEqual([]);
  });
});
