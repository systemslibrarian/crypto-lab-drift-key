import 'crypto-lab-hidden-bit/experiments/style.css';
import { mountStudentWorkspace, type StudentExercise, type StudentWorkspace } from 'crypto-lab-hidden-bit/experiments';

import starter from '../python/starters/recover.py?raw';
import solution from '../python/solutions/likely_reading.py?raw';
import {
  CHALLENGE_MIN_ENTROPY,
  CHALLENGE_MODEL,
  CHALLENGE_PREDICTED_SUCCESS,
  CHALLENGE_PUBLIC_LIMIT,
  CHALLENGE_SKETCH_LOSS,
  createRecoveryChallenge,
} from './challenge/recovery-challenge';
import { withReading } from './reading';

export const PYTHON_STARTER = starter;
export const PYTHON_LIKELY_READING = solution;

const prediction = `${(100 * CHALLENGE_PREDICTED_SUCCESS).toFixed(2)}%`;
const lowest = Math.min(...CHALLENGE_MODEL.pMax).toFixed(2);
const highest = Math.max(...CHALLENGE_MODEL.pMax).toFixed(2);
const minEntropy = CHALLENGE_MIN_ENTROPY.toFixed(1);

/** The two lines of the shared Python quick reference that name other games' oracles and answers.
 * Text and code alternate: every second part is shown as code. */
export const QUICK_REFERENCE_CALLS = [
  'Synchronous functions receive the actual answer: ', 'public = oracle.info()', ' and ', 'attempt = oracle.reproduce(reading)',
  '. ', 'attempt', ' is a dict with ', 'decoded', ', ', 'key', ', ', 'status', ' and ', 'corrected', '.',
] as const;
export const QUICK_REFERENCE_RETURN = [
  'Return shape: ', 'return attempt["key"]', ', the 32 bytes that reproduce gave you. When ', 'decoded', ' is ', 'False',
  ', the key is empty; ', 'return bytes(32)', ' instead (it loses, but it is not an error).',
] as const;

function fillLine(item: Element, parts: readonly string[]): void {
  item.replaceChildren(...parts.map((part, index) => {
    if (index % 2 === 0) return document.createTextNode(part);
    const code = document.createElement('code');
    code.textContent = part;
    return code;
  }));
}

export const EXERCISE: StudentExercise<Uint8Array> = {
  id: 'drift-key-public-helper-recovery',
  label: 'Recover the key from public data',
  description:
    'Choose one 15-bit reading, send it to oracle.reproduce once, and return the 32-byte key that it gives back.',
  inputHint: 'Return exactly 32 bytes: the key from oracle.reproduce, unchanged.',
  apiHint:
    `def recover(oracle) -> bytes: call oracle.info() (at most ${CHALLENGE_PUBLIC_LIMIT} times) and oracle.reproduce(reading) (once, with 15 bytes, each 0 or 1), then return 32 bytes.`,
  metric: {
    kind: 'recovery',
    explanation:
      `Success rate is the share of games in which you returned this game’s key, taken from your one reproduce call. For the reading made of every cell’s likely bit, the cell model predicts ${prediction}. A uniformly random reading wins with probability 121/32768, about 0.37%. A key that did not come from reproduce never wins.`,
  },
  card: withReading('challenge', {
    construction:
      `A simulated device with 15 cells. Each cell gives its likely bit (its lean) with a probability between ${lowest} and ${highest}. Enrolment adds a random BCH(15, 7) codeword to the reading and publishes the sum as the helper. The key is HKDF-SHA-256 of the reading, with a public 16-byte salt. The code corrects up to 2 wrong bits.`,
    game: 'Your program gets the public values from oracle.info(): the helper, the salt, the code and the cell model. It may send one reading to oracle.reproduce. It must return the key of this game’s enrolment.',
    budget: `oracle.info(): at most ${CHALLENGE_PUBLIC_LIMIT} calls. oracle.reproduce(reading): 1 call. The enrolled reading, the codeword and the key stay hidden.`,
    predict:
      'Which single reading is most likely to be at most 2 bits away from the enrolled reading? Work out how often it is, from the probabilities in info(), before you run. For comparison, a uniformly random reading succeeds with probability 121/32768.',
  }),
  starter: 'async function attack(_oracle) { return new Uint8Array(32); }',
  python: {
    starter,
    apiHint:
      `def recover(oracle) -> bytes: call oracle.info() (at most ${CHALLENGE_PUBLIC_LIMIT} times) and oracle.reproduce(reading) (once), then return 32 bytes.`,
  },
  worked: {
    source: 'async function attack(_oracle) { return new Uint8Array(32); }',
    pythonSource: solution,
    title: 'Send the most likely reading to Reproduce',
    prediction: `The cell model predicts that this program wins ${prediction} of games.`,
    explanation:
      `Each cell gives its lean most of the time, so the reading made of all the leans is often close to the enrolled reading. Reproduce adds the helper, corrects up to 2 wrong bits, and returns the enrolled key whenever at most 2 cells differ. That happens in ${prediction} of games. The helper may cost up to n − k = ${CHALLENGE_SKETCH_LOSS} bits of min-entropy, but this source had only about ${minEntropy} bits, so nothing is guaranteed to stay secret. What fixes it is a source with much more min-entropy than n − k: if every cell were 50/50, the same program would win with probability 121/32768. You can also do better than this program: only 128 readings fit the helper, and you can send the most likely of them.`,
  },
  createGame: () => createRecoveryChallenge(),
};

export function mountDriftKeyChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  panel.setAttribute('aria-label', 'Challenge');
  return mountStudentWorkspace(panel, {
    exercises: [EXERCISE],
    kind: 'Recover',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Recover this game’s 32-byte key from public data only: the helper, the salt and the cell model.',
    intro:
      'In “What the Helper Costs” you saw an attacker guess the most likely reading. Now you write that attacker in Python. Each cell of this simulated device usually gives the same bit, so a good guess is often close to the enrolled reading, and the device’s own Reproduce step corrects the rest. This shows a weakness of this lab’s toy source only; it does not break HKDF or fuzzy extractors in general.',
    rules:
      `Every game enrols a new 15-bit reading drawn from the public cell model, with a new random BCH codeword and a new 16-byte salt. oracle.info() gives the public values; you may call it at most ${CHALLENGE_PUBLIC_LIMIT} times. oracle.reproduce(reading) runs the device’s Reproduce step on your reading; you may call it once. You win a game when you return exactly this game’s 32-byte key and your reproduce call returned it. A wrong argument, a second reproduce call, a wrong return value, an exception or a timeout stops the run as an error. It never counts as a win.`,
    runtimeHint:
      'Every game starts with a fresh Python namespace and a fresh enrolment. One game may run for at most 4 seconds; after a timeout, Python restarts on the next run.',
    traceHint:
      'These are the oracle calls of the last game: your inputs and the replies. The enrolled reading and the codeword never appear here.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Read the cell model from info(): for each cell, its lean and the probability of the lean.',
        'Predict how often the reading made of all the leans is at most 2 bits away from the enrolled reading.',
        'Write recover(oracle) so that it sends that reading to oracle.reproduce once and returns the key.',
        `Run 100 games. Check whether the Wilson interval contains the model’s ${prediction}.`,
        'Change one thing: send the reading with every lean reversed, and explain the new result.',
      ],
      handIn:
        'Your Python program, your prediction, the run identifier, the number of wins and the Wilson interval, and one sentence that explains why this does not show that HKDF is broken.',
    },
    defaultTrials: 40,
    maxTrials: 100,
    pythonKit: {
      href: 'drift-key-python-kit.zip',
      label: 'Download the Python kit',
    },
    exportFilename: 'drift-key-recovery-experiment.json',
    onMount: (mounted) => {
      // The shared quick reference names other games' oracles (encrypt, lr) and answers (m, t).
      for (const item of mounted.querySelectorAll('#student-python-reference li')) {
        const text = item.textContent ?? '';
        if (text.startsWith('Synchronous functions receive the actual answer')) fillLine(item, QUICK_REFERENCE_CALLS);
        else if (text.startsWith('Return shapes:')) fillLine(item, QUICK_REFERENCE_RETURN);
      }
    },
  });
}
