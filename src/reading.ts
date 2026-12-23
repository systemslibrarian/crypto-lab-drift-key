import {
  renderReadingSection,
  withReadingNotes,
  type ReadingData,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';

/** Relevant sections were read from the Master Catalog copies before these
 * notes were written. DOI metadata was verified with Crossref on 13 December
 * 2026; the RFC Editor record supplies the RFC series fields Crossref omits. */
export const READING_DATA = {
  papers: {
    fuzzy: {
      doi: '10.1007/978-3-540-24676-3_31',
      cite: 'Yevgeniy Dodis, Leonid Reyzin and Adam Smith, “Fuzzy Extractors: How to Generate Strong Keys from Biometrics and Other Noisy Data,” Lecture Notes in Computer Science, 2004, pp. 523–540',
      short: 'Dodis, Reyzin and Smith (2004)',
      library: 'EP2003-0235',
      checkedUtc: '2026-12-13',
    },
    hkdf: {
      doi: '10.17487/RFC5869',
      cite: 'H. Krawczyk and P. Eronen, “HMAC-based Extract-and-Expand Key Derivation Function (HKDF),” RFC 5869, 2010',
      short: 'Krawczyk and Eronen (2010)',
      library: 'CL18604',
      checkedUtc: '2026-12-13',
    },
    reusable: {
      doi: '10.1007/s00145-020-09367-8',
      cite: 'Ran Canetti, Benjamin Fuller, Omer Paneth, Leonid Reyzin and Adam Smith, “Reusable Fuzzy Extractors for Low-Entropy Distributions,” Journal of Cryptology, vol. 34, no. 1, 2021',
      short: 'Canetti et al. (2021)',
      library: 'CL1010',
      checkedUtc: '2026-12-13',
    },
    robust: {
      doi: '10.1007/978-3-030-90453-1_24',
      cite: 'Hanwen Feng and Qiang Tang, “Computational Robust (Fuzzy) Extractors for CRS-Dependent Sources with Minimal Min-entropy,” Lecture Notes in Computer Science, 2021, pp. 689–717',
      short: 'Feng and Tang (2021)',
      library: 'CL991',
      checkedUtc: '2026-12-13',
    },
  },
  exhibits: {
    source: [
      {
        paper: 'fuzzy',
        why: 'The introduction and Section 2 separate a noisy source from the metric-space recovery guarantee used by the source model.',
      },
    ],
    enroll: [
      {
        paper: 'fuzzy',
        why: 'Construction 2 gives the code-offset sketch and Lemma 4.1 composes a secure sketch with extraction.',
      },
      {
        paper: 'hkdf',
        why: 'Sections 2–3 define the extract-and-expand interface used by the lab’s practical key-derivation step.',
      },
    ],
    reliability: [
      {
        paper: 'fuzzy',
        why: 'The metric-space correctness definition supplies the decoding-radius boundary measured by the reliability sweep.',
      },
    ],
    cost: [
      {
        paper: 'fuzzy',
        why: 'The secure-sketch entropy-loss theorem bounds average min-entropy loss by the binary code redundancy; it does not state this lab’s product-distribution attack rate.',
      },
    ],
    reuse: [
      {
        paper: 'reusable',
        why: 'The security model and constructions explain why repeated helpers require a separate reusable-fuzzy-extractor guarantee.',
      },
    ],
    context: [
      {
        paper: 'robust',
        why: 'The robustness definition treats active helper manipulation, a property the ordinary code-offset construction here does not provide.',
      },
      {
        paper: 'reusable',
        why: 'The low-entropy reusable-helper setting marks the boundary between the one-enrolment exhibit and a reusable construction.',
      },
    ],
    challenge: [
      {
        paper: 'fuzzy',
        why: 'The code-offset construction and its entropy-loss theorem: the helper may cost up to n − k bits of the source’s min-entropy, so a source with less min-entropy than that may keep no secret at all.',
      },
      {
        paper: 'hkdf',
        why: 'Appendix A gives the HKDF-SHA-256 test vectors that both the page’s and the Python kit’s key derivation are checked against.',
      },
    ],
  },
  labels: {
    source: 'Noisy Source',
    enroll: 'Enrol & Reproduce',
    reliability: 'Measured Reliability',
    cost: 'What the Helper Costs',
    reuse: 'Enrolling Twice',
    context: 'Why It Matters',
    challenge: 'Challenge',
  },
} as const satisfies ReadingData;

export function withReading(id: string, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(READING_DATA, id, card);
}

export function readingSectionMarkup(): string {
  return renderReadingSection(READING_DATA, {
    exhibitOrder: ['source', 'enroll', 'reliability', 'cost', 'reuse', 'context', 'challenge'],
  });
}
