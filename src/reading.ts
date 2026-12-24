import {
  withReadingNotes,
  type ReadingData,
  type ReadingPaper,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';
import readingList from './reading.json';

/** One record of src/reading.json, the page's Further reading list. That list is written into
 * index.html and README.md by scripts/reading-sync.mjs (npm run reading:write). */
export interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string;
  /** Left out when the paper is not in the Master Catalog. */
  readonly catalogId?: string;
  readonly checkedUtc: string;
  readonly note: string;
}

/** For the entries checked on 13 December 2026, relevant sections were read from
 * the Master Catalog copies before their notes were written, and DOI metadata was
 * verified with Crossref; the RFC Editor record supplies the RFC series fields
 * Crossref omits. The entries checked on 24 December 2026 were verified against
 * OpenAlex (docs/doi-verification.json). */
export const READING_LIST: readonly ReadingRecord[] = readingList;

/** The Challenge card points at two of those sources from inside its own panel: the entries with
 * these DOIs, under the short names the card's links show. */
const FUZZY = '10.1007/978-3-540-24676-3_31';
const HKDF = '10.17487/RFC5869';
const SHORT_NAMES: Readonly<Record<string, string>> = {
  [FUZZY]: 'Dodis, Reyzin and Smith (2004)',
  [HKDF]: 'Krawczyk and Eronen (2010)',
};

function paperFromList(doi: string): ReadingPaper {
  const record = READING_LIST.find((entry) => entry.doi === doi);
  if (!record) throw new Error(`The Challenge card cites ${doi}, which is not in src/reading.json.`);
  return {
    doi: record.doi,
    cite: record.citation.replace(/\.$/, ''),
    short: SHORT_NAMES[doi],
    library: record.catalogId ?? doi,
    checkedUtc: record.checkedUtc,
  };
}

/** The card's own sentences. Each one also closes that source's note in src/reading.json. */
export const EXHIBIT_NOTES = {
  challenge: [
    {
      paper: FUZZY,
      why: 'The code-offset construction and its entropy-loss theorem: the helper may cost up to n − k bits of the source’s min-entropy, so a source with less min-entropy than that may keep no secret at all.',
    },
    {
      paper: HKDF,
      why: 'Appendix A gives the HKDF-SHA-256 test vectors that both the page’s and the Python kit’s key derivation are checked against.',
    },
  ],
} as const;

const CARD_READING: ReadingData = {
  papers: Object.fromEntries(Object.keys(SHORT_NAMES).map((doi) => [doi, paperFromList(doi)])),
  exhibits: EXHIBIT_NOTES,
  labels: {},
};

export function withReading(id: keyof typeof EXHIBIT_NOTES, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(CARD_READING, id, card);
}
