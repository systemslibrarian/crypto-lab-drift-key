import {
  createBudgetedGame,
  readBytes,
  type KitLogEntry,
  type StudentGame,
} from 'crypto-lab-hidden-bit/experiments';

import { type BitVec, equal } from '../crypto/bits';
import { codeById } from '../crypto/bch';
import { bytesEqual, KEY_BYTES } from '../crypto/kdf';
import { enroll, reproduce } from '../crypto/sketch';
import { exactAttackSuccess, log2ChanceLevel } from '../model/stats';
import { makeDevice, type DeviceModel } from '../model/source';

export const CHALLENGE_CODE_ID = 'bch-15-7';
export const CHALLENGE_DEVICE_SEED = 2026;
export const CHALLENGE_SKEW = 0.85;
export const CHALLENGE_QUERY_BUDGET = 1;

const code = codeById(CHALLENGE_CODE_ID);
export const CHALLENGE_MODEL = makeDevice(code.n, CHALLENGE_DEVICE_SEED, CHALLENGE_SKEW);
export const CHALLENGE_PREDICTED_SUCCESS = exactAttackSuccess(CHALLENGE_MODEL.pMax, code.t);
export const CHALLENGE_RANDOM_READING_LOG2 = log2ChanceLevel(code.n, code.t);

export interface RecoveryPlatform {
  sourceWord(model: DeviceModel): BitVec;
  messageBits(length: number): BitVec;
  salt(length: number): Uint8Array;
}

function randomBits(length: number): Uint8Array {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Uint8Array.from(bytes, (byte) => byte & 1);
}

function sampleSource(model: DeviceModel): BitVec {
  const draws = crypto.getRandomValues(new Uint32Array(model.n));
  return Uint8Array.from(model.pMax, (probability, index) =>
    draws[index] / 0x1_0000_0000 < probability ? model.lean[index] : model.lean[index] ^ 1,
  );
}

const webPlatform: RecoveryPlatform = {
  sourceWord: sampleSource,
  messageBits: randomBits,
  salt: (length) => crypto.getRandomValues(new Uint8Array(length)),
};

function parseReading(raw: unknown): BitVec {
  const reading = readBytes(raw, 'oracle.reproduce(reading)', { exact: code.n });
  for (let index = 0; index < reading.length; index += 1) {
    if (reading[index] > 1) throw new Error(`oracle.reproduce(reading): byte ${index} must be the bit 0 or 1.`);
  }
  return reading;
}

function reproducedAnswer(log: readonly KitLogEntry[], answer: Uint8Array): boolean {
  return log.some((entry) => {
    if (entry.method !== 'reproduce' || !entry.output || typeof entry.output !== 'object'
      || Array.isArray(entry.output) || entry.output instanceof Uint8Array) return false;
    const output = entry.output as { readonly decoded?: unknown; readonly key?: unknown };
    return output.decoded === true && output.key instanceof Uint8Array && bytesEqual(output.key, answer);
  });
}

/** A fresh, one-guess public-helper recovery game. The only secret retained by
 * the checker is this trial's enrollment; all oracle output is public data or
 * the result of applying the ordinary reproduction algorithm to one guess. */
export async function createRecoveryChallenge(
  platform: RecoveryPlatform = webPlatform,
): Promise<StudentGame<Uint8Array>> {
  const sourceWord = platform.sourceWord(CHALLENGE_MODEL);
  const message = platform.messageBits(code.k);
  const salt = platform.salt(16);
  if (sourceWord.length !== code.n || sourceWord.some((bit) => bit !== 0 && bit !== 1)) {
    throw new Error(`Recovery platform returned an invalid ${code.n}-bit source word.`);
  }
  if (message.length !== code.k || message.some((bit) => bit !== 0 && bit !== 1)) {
    throw new Error(`Recovery platform returned an invalid ${code.k}-bit code message.`);
  }
  if (salt.length !== 16) throw new Error('Recovery platform returned an invalid 16-byte salt.');

  const enrollment = await enroll(code, sourceWord, message, salt);
  return createBudgetedGame({
    budget: CHALLENGE_QUERY_BUDGET,
    publicLimit: 2,
    methods: {
      info: {
        counted: false,
        run: () => ({
          code: { id: CHALLENGE_CODE_ID, n: code.n, k: code.k, t: code.t, label: code.label },
          helper: enrollment.pub.helper,
          salt: enrollment.pub.salt,
          p_max: [...CHALLENGE_MODEL.pMax],
          lean: CHALLENGE_MODEL.lean,
          guess_budget: CHALLENGE_QUERY_BUDGET,
        }),
      },
      reproduce: {
        counted: true,
        run: async (raw) => {
          const reading = parseReading(raw);
          const attempt = await reproduce(code, enrollment.pub, reading);
          return {
            decoded: attempt.recoveredKey !== null,
            key: attempt.recoveredKey ?? new Uint8Array(),
            status: attempt.decodeStatus,
            corrected: attempt.errorPositions.length,
          };
        },
      },
    },
    parseResult(raw) {
      return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES });
    },
    judge(answer, log) {
      const exact = bytesEqual(answer, enrollment.secret.key);
      const reproduced = reproducedAnswer(log, answer);
      const won = exact && reproduced;
      return {
        won,
        title: won ? 'Public-helper key recovered' : 'Candidate key rejected',
        detail: won
          ? 'The returned 32 bytes exactly match this trial’s fresh key and came from the authoritative reproduction path for the submitted reading.'
          : exact
            ? 'The bytes match, but this program did not obtain them from a valid oracle.reproduce result in this trial.'
            : 'The returned 32 bytes do not match this trial’s fresh derived key.',
        record: {
          exact_key_match: exact,
          came_from_reproduction: reproduced,
          code_id: CHALLENGE_CODE_ID,
          query_budget: CHALLENGE_QUERY_BUDGET,
        },
      };
    },
  });
}

export function challengeModelMatches(model: DeviceModel): boolean {
  return model.n === CHALLENGE_MODEL.n
    && equal(model.lean, CHALLENGE_MODEL.lean)
    && [...model.pMax].every((value, index) => value === CHALLENGE_MODEL.pMax[index]);
}
