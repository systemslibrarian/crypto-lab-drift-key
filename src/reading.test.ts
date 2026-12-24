import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import readme from '../README.md?raw';

import { EXHIBIT_NOTES, READING_LIST, withReading } from './reading';

/** The exhibit names a Further reading label may use, and the tab each stands for. */
const EXHIBIT_TABS: Readonly<Record<string, string>> = {
  'Noisy Source': 'tab-source',
  'Enrol & Reproduce': 'tab-enroll',
  'Measured Reliability': 'tab-reliability',
  'What the Helper Costs': 'tab-cost',
  'Enrolling Twice': 'tab-reuse',
  'Why It Matters': 'tab-context',
  Challenge: 'tab-challenge',
};
const DOIS = [
  '10.1145/319709.319714',
  '10.1007/978-3-540-24676-3_31',
  '10.17487/RFC5869',
  '10.1007/978-3-662-48324-4_26',
  '10.1145/1030083.1030096',
  '10.1007/s00145-020-09367-8',
  '10.1007/978-3-030-90453-1_24',
  '10.1109/tcad.2014.2370531',
];
/** Catalog id and check date of each entry, in the list's order. Juels and
 * Wattenberg (1999) is not in the Master Catalog, so its entry has no id. */
const RECORDS = [
  [undefined, '2026-12-24'],
  ['EP2003-0235', '2026-12-13'],
  ['CL18604', '2026-12-13'],
  ['EP2015-0583', '2026-12-24'],
  ['EP2004-0358', '2026-12-24'],
  ['CL1010', '2026-12-13'],
  ['CL991', '2026-12-13'],
  ['CL36731', '2026-12-24'],
];

/** The generated Further reading block of a file, between its two markers. */
function generatedBlock(text: string): string {
  const start = text.indexOf('<!-- BEGIN GENERATED FURTHER READING -->');
  const end = text.indexOf('<!-- END GENERATED FURTHER READING -->');
  expect(start).toBeGreaterThan(-1);
  expect(end).toBeGreaterThan(start);
  return text.slice(start, end);
}

describe('Further reading data', () => {
  it('pins the verified DOI list and names only existing exhibits', () => {
    expect(READING_LIST.map((paper) => paper.doi)).toEqual(DOIS);
    expect(READING_LIST.map((paper) => [paper.catalogId, paper.checkedUtc])).toEqual(RECORDS);
    const used = new Set<string>();
    for (const paper of READING_LIST) {
      let rest = paper.note;
      const names = paper.label.split(', ');
      for (const [index, name] of names.entries()) {
        expect(Object.keys(EXHIBIT_TABS)).toContain(name);
        expect(indexHtml).toContain(`id="${EXHIBIT_TABS[name]}"`);
        used.add(name);
        // The note holds one "Name: sentence" part for each name, in the label's order.
        expect(rest.startsWith(`${name}: `)).toBe(true);
        const next = index + 1 < names.length ? rest.indexOf(` ${names[index + 1]}: `) : rest.length;
        expect(next).toBeGreaterThan(name.length + 2);
        rest = rest.slice(next + 1);
      }
    }
    expect([...used].sort()).toEqual(Object.keys(EXHIBIT_TABS).sort());
  });

  it('renders one visible shared section with matching DOI text and hrefs', () => {
    const markup = generatedBlock(indexHtml);
    expect(markup).toContain('<h2 id="further-reading-title">Further reading</h2>');
    expect(indexHtml.split('<section id="further-reading"')).toHaveLength(2);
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
    // Citation, sentence and link all come from the same records as the page's list.
    for (const [index, { paper, why }] of EXHIBIT_NOTES.challenge.entries()) {
      const record = READING_LIST.find((entry) => entry.doi === paper)!;
      expect(record.note.endsWith(`Challenge: ${why}`)).toBe(true);
      expect(card.notes?.[index]).toBe(`Read: ${record.citation} ${why}`);
      expect(card.links?.[index].href).toBe(`https://doi.org/${paper}`);
    }
  });

  it('keeps the README source list rendered from the same data', () => {
    const block = generatedBlock(readme);
    for (const { label, citation, doi, note } of READING_LIST) {
      expect(block).toContain(`- **${label}.** ${citation} [doi:${doi}](https://doi.org/${doi}). ${note}`);
    }
  });
});
