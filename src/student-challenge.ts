import 'crypto-lab-hidden-bit/experiments/style.css';
import { mountStudentWorkspace, type StudentExercise, type StudentWorkspace } from 'crypto-lab-hidden-bit/experiments';

import starter from '../python/starters/recover.py?raw';
import solution from '../python/solutions/likely_reading.py?raw';
import {
  CHALLENGE_PREDICTED_SUCCESS,
  createRecoveryChallenge,
} from './challenge/recovery-challenge';
import { withReading } from './reading';

export const PYTHON_STARTER = starter;
export const PYTHON_LIKELY_READING = solution;

const prediction = `${(100 * CHALLENGE_PREDICTED_SUCCESS).toFixed(2)}%`;

const exercise: StudentExercise<Uint8Array> = {
  id: 'drift-key-public-helper-recovery',
  label: 'Recover the key from public helper data',
  description:
    'Choose one reading from the disclosed product distribution, run the ordinary reproduction path, and return its 32-byte candidate key.',
  inputHint: 'Return exactly 32 bytes: the HKDF-SHA-256 key in its natural byte order.',
  apiHint:
    'def recover(oracle) calls info() for public parameters and reproduce(reading) at most once with exactly fifteen 0/1 bytes, then returns exactly 32 key bytes.',
  metric: {
    kind: 'recovery',
    explanation:
      `Recovery success is the fraction of fresh enrollments whose exact 32-byte key came from the submitted reading. The most-likely reading is predicted independently to win ${prediction}; a random reading succeeds with probability 121/32768 and a blind key guess with probability 2^-256.`,
  },
  card: withReading('challenge', {
    construction:
      'A fresh fifteen-bit product-distribution reading, BCH(15, 7) code-offset helper, public sixteen-byte salt and HKDF-SHA-256 key',
    game: 'Use only the public model and helper to recover the exact fresh 32-byte key through one reproduction attempt.',
    budget: 'Two public info calls and one counted reproduce call. The enrolled reading, random codeword and expected key stay hidden.',
    predict:
      `The per-cell lean lands within the radius-two decoding ball with probability ${prediction}; a random reading reaches some fixed target ball with probability 121/32768.`,
  }),
  starter: 'async function attack(_oracle) { return new Uint8Array(32); }',
  python: {
    starter,
    apiHint:
      'def recover(oracle) -> bytes calls info(), may call reproduce(reading) once, and returns exactly 32 bytes.',
  },
  worked: {
    source: 'async function attack(_oracle) { return new Uint8Array(32); }',
    pythonSource: solution,
    title: 'Submit the most-likely reading to the ordinary reproducer',
    prediction:
      `The disclosed independent-cell model predicts ${prediction} exact key recovery across fresh enrollments.`,
    explanation:
      'The solution takes each cell’s public lean, submits that one reading, and returns the resulting candidate key. It wins exactly when the fresh enrolled reading is within the BCH radius. The theorem bounds helper-data entropy loss; this measured product-distribution probability is a separate calculation.',
  },
  createGame: () => createRecoveryChallenge(),
};

export function mountDriftKeyChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  panel.setAttribute('aria-label', 'Challenge');
  return mountStudentWorkspace(panel, {
    exercises: [exercise],
    kind: 'Recover',
    level: 'Intermediate',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Recover a fresh 32-byte key from public helper data and a disclosed weak-source model.',
    intro:
      'A fuzzy extractor can reproduce a key from a nearby reading, but it cannot manufacture entropy that the source never had. Your program gets the same public helper and source characterization an attacker gets, chooses one reading, and measures how often ordinary reproduction yields the fresh key. This isolates one weak-source toy model; it does not break HKDF or every fuzzy extractor.',
    rules:
      'Every trial samples a fresh fifteen-bit enrollment from the declared independent-cell distribution, a fresh uniform BCH message and a fresh sixteen-byte HKDF salt. info() exposes only public parameters. reproduce(reading) accepts fifteen 0/1 bytes and may be called once. A win requires exact 32-byte key equality and proof that those bytes came from that trial’s valid reproduction result. Invalid calls, malformed returns, exceptions and timeouts fail closed.',
    runtimeHint:
      'Every trial receives a fresh Python namespace, enrollment, helper and salt. Python runs in an isolated worker with an external deadline; a timeout terminates it and a later Run starts clean.',
    traceHint:
      'The transcript contains the public model, helper, salt, submitted reading and candidate result. It never exports the enrolled reading, random codeword or expected key.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Predict which bit value is most likely at every modeled cell.',
        'Submit that fifteen-bit reading to the ordinary reproduction path once.',
        `Compare the measured interval with the independently calculated ${prediction} probability.`,
        'Keep the conclusion separate from reusable-helper security, active helper robustness and physical-device claims.',
      ],
      handIn:
        'Submit your Python program, prediction, completed run identifier, successes and Wilson interval, plus one sentence explaining why this does not show that HKDF is broken.',
    },
    defaultTrials: 40,
    maxTrials: 100,
    pythonKit: {
      href: 'drift-key-python-kit.zip',
      label: 'Download the Python kit',
    },
    exportFilename: 'drift-key-recovery-experiment.json',
  });
}
