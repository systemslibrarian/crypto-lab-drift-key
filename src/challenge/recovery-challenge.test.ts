import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { bytesEqual } from '../crypto/kdf';
import {
  CHALLENGE_MODEL,
  CHALLENGE_PREDICTED_SUCCESS,
  CHALLENGE_QUERY_BUDGET,
  CHALLENGE_RANDOM_READING_LOG2,
  CHALLENGE_SKEW,
  createRecoveryChallenge,
  type RecoveryPlatform,
} from './recovery-challenge';

const bits = (text: string): Uint8Array => Uint8Array.from(text, (character) => Number(character));
const fixture = JSON.parse(
  readFileSync(new URL('../../python/fixtures/recovery-vector.json', import.meta.url), 'utf8'),
) as {
  source_bits: string;
  message_bits: string;
  salt_hex: string;
  helper_bits: string;
  key_hex: string;
};

function platform(source = bits(fixture.source_bits)): RecoveryPlatform {
  return {
    sourceWord: () => source.slice(),
    messageBits: () => bits(fixture.message_bits),
    salt: () => Uint8Array.from(Buffer.from(fixture.salt_hex, 'hex')),
  };
}

describe('Drift Key recovery Challenge contract', () => {
  it('pins the disclosed product model, one-guess budget and independent prediction', () => {
    expect(CHALLENGE_SKEW).toBe(0.85);
    expect(CHALLENGE_QUERY_BUDGET).toBe(1);
    expect(CHALLENGE_MODEL.lean).toEqual(bits('001110101001010'));
    expect(CHALLENGE_PREDICTED_SUCCESS).toBeCloseTo(0.49193966417259494, 14);
    expect(2 ** CHALLENGE_RANDOM_READING_LOG2).toBeCloseTo(121 / 32768, 14);
  });

  it('reproduces the independently generated browser/Python fixture', async () => {
    const game = await createRecoveryChallenge(platform());
    const info = (await game.oracles.info(undefined)) as {
      helper: Uint8Array;
      salt: Uint8Array;
      code: { n: number; k: number; t: number };
    };
    expect(info.code).toMatchObject({ n: 15, k: 7, t: 2 });
    expect(info.helper).toEqual(bits(fixture.helper_bits));
    expect(Buffer.from(info.salt).toString('hex')).toBe(fixture.salt_hex);

    const attempt = (await game.oracles.reproduce(bits(fixture.source_bits))) as {
      decoded: boolean;
      key: Uint8Array;
    };
    expect(attempt.decoded).toBe(true);
    expect(Buffer.from(attempt.key).toString('hex')).toBe(fixture.key_hex);
    const outcome = await game.finish(game.parseResult(attempt.key));
    expect(outcome.won).toBe(true);
    expect(outcome.record).toMatchObject({ exact_key_match: true, came_from_reproduction: true });
  });

  it('wins for a reading within radius two and loses outside it', async () => {
    const inside = CHALLENGE_MODEL.lean.slice();
    inside[0] ^= 1;
    inside[3] ^= 1;
    const winning = await createRecoveryChallenge(platform(inside));
    const winAttempt = (await winning.oracles.reproduce(CHALLENGE_MODEL.lean)) as { key: Uint8Array };
    expect((await winning.finish(winning.parseResult(winAttempt.key))).won).toBe(true);

    const outside = CHALLENGE_MODEL.lean.slice();
    outside[0] ^= 1;
    outside[1] ^= 1;
    outside[2] ^= 1;
    const losing = await createRecoveryChallenge(platform(outside));
    const loseAttempt = (await losing.oracles.reproduce(CHALLENGE_MODEL.lean)) as { key: Uint8Array };
    expect((await losing.finish(losing.parseResult(loseAttempt.key.length === 32 ? loseAttempt.key : new Uint8Array(32)))).won).toBe(false);
  });

  it('requires both exact equality and a key returned by the valid reproduction path', async () => {
    const game = await createRecoveryChallenge(platform());
    const expected = Uint8Array.from(Buffer.from(fixture.key_hex, 'hex'));
    const blind = await game.finish(game.parseResult(expected));
    expect(blind.won).toBe(false);
    expect(blind.record).toMatchObject({ exact_key_match: true, came_from_reproduction: false });

    const second = await createRecoveryChallenge(platform());
    const wrongAttempt = (await second.oracles.reproduce(new Uint8Array(15))) as { key: Uint8Array };
    if (wrongAttempt.key.length === 32) expect(bytesEqual(wrongAttempt.key, expected)).toBe(false);
    const wrong = wrongAttempt.key.length === 32 ? wrongAttempt.key : new Uint8Array(32);
    expect((await second.finish(second.parseResult(wrong))).won).toBe(false);
  });

  it('rejects malformed readings, return types and lengths with the actual cause', async () => {
    const game = await createRecoveryChallenge(platform());
    await expect(game.oracles.reproduce(new Uint8Array(14))).rejects.toThrow(/exactly 15 bytes/);
    const second = await createRecoveryChallenge(platform());
    await expect(second.oracles.reproduce(Uint8Array.of(2, ...new Uint8Array(14)))).rejects.toThrow(/bit 0 or 1/);
    const third = await createRecoveryChallenge(platform());
    expect(() => third.parseResult('00')).toThrow(/byte array/);
    expect(() => third.parseResult(new Uint8Array(31))).toThrow(/exactly 32 bytes/);
  });

  it('enforces one reproduction call and ends the game on an over-budget query', async () => {
    const game = await createRecoveryChallenge(platform());
    await game.oracles.reproduce(bits(fixture.source_bits));
    await expect(game.oracles.reproduce(bits(fixture.source_bits))).rejects.toThrow(/Over budget.*1 oracle call.*oracle\.reproduce/s);
    await expect(game.finish(new Uint8Array(32))).rejects.toThrow(/ended/);
  });

  it('rejects invalid platform material before exposing an oracle', async () => {
    await expect(createRecoveryChallenge(platform(new Uint8Array(14)))).rejects.toThrow(/invalid 15-bit source/);
    await expect(createRecoveryChallenge({
      sourceWord: () => new Uint8Array(15),
      messageBits: () => new Uint8Array(6),
      salt: () => new Uint8Array(16),
    })).rejects.toThrow(/invalid 7-bit code message/);
  });
});
