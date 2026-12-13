import { describe, expect, it } from 'vitest';
import readme from '../README.md?raw';
import { readingMarkdown } from 'crypto-lab-hidden-bit/experiments';

import { READING_DATA, readingSectionMarkup, withReading } from './reading';

const IDS = new Set(['source', 'enroll', 'reliability', 'cost', 'reuse', 'context', 'challenge']);
const DOIS = [
  '10.1007/978-3-540-24676-3_31',
  '10.17487/RFC5869',
  '10.1007/s00145-020-09367-8',
  '10.1007/978-3-030-90453-1_24',
];

describe('Further reading data', () => {
  it('pins the verified DOI list and names only existing exhibits', () => {
    expect(Object.values(READING_DATA.papers).map((paper) => paper.doi)).toEqual(DOIS);
    for (const id of Object.keys(READING_DATA.exhibits)) expect(IDS.has(id)).toBe(true);
  });

  it('renders one visible shared section with matching DOI text and hrefs', () => {
    const markup = readingSectionMarkup();
    expect(markup).toContain('<h2 id="lecture-reading-title">Further reading</h2>');
    for (const doi of DOIS) {
      expect(markup).toContain(`href="https://doi.org/${doi}"`);
      expect(markup).toContain(`>doi:${doi}</a>`);
    }
    const positions = DOIS.map((doi) => markup.indexOf(`doi:${doi}`));
    expect(positions).toEqual([...positions].sort((left, right) => left - right));
  });

  it('adds source-specific notes without decimal fractions to the Challenge card', () => {
    const card = withReading('challenge', {
      construction: 'construction',
      game: 'game',
      budget: 'budget',
      predict: 'prediction',
    });
    expect(card.notes).toHaveLength(2);
    expect(card.notes?.join(' ')).not.toMatch(/\b\d+\.\d+\b/);
    expect(card.links).toHaveLength(2);
  });

  it('keeps the README source list rendered from the same data module', () => {
    expect(readme).toContain(readingMarkdown(READING_DATA).trim());
  });
});
