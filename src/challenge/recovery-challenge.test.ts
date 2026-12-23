import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { wireFromJson } from 'crypto-lab-hidden-bit/python-runtime';

import { encode as encodeCodeword, codeById } from '../crypto/bch';
import { bytesEqual } from '../crypto/kdf';
import {
  CHALLENGE_MODEL,
  CHALLENGE_PREDICTED_SUCCESS,
  CHALLENGE_PUBLIC_LIMIT,
  CHALLENGE_QUERY_BUDGET,
  CHALLENGE_RANDOM_READING_LOG2,
  CHALLENGE_SKEW,
  createRecoveryChallenge,
  WEB_RECOVERY_PLATFORM,
  type RecoveryPlatform,
} from './recovery-challenge';

const bits = (text: string): Uint8Array => Uint8Array.from(text, (character) => Number(character));
const fixture = JSON.parse(
  readFileSync(new URL('../../python/fixtures/recovery-vector.json', import.meta.url), 'utf8'),
) as {
  source_bits: string;
  message_bits: string;
  salt_hex: string;
  codeword_bits: string;
  helper_bits: string;
  key_hex: string;
};

const model = JSON.parse(
  readFileSync(new URL('../../python/fixtures/challenge-model.json', import.meta.url), 'utf8'),
) as { p_max: number[]; lean_bits: string; predicted_success: number };
const misuse = JSON.parse(
  readFileSync(new URL('../../python/fixtures/misuse-cases.json', import.meta.url), 'utf8'),
) as {
  reproduce: { argument: unknown; error: string | null }[];
  answer: { answer: unknown; error: string | null }[];
};
const wire = (value: unknown): unknown => wireFromJson(JSON.stringify(value));
const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString('hex');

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
    // The same numbers that the Python kit test checks, so the page and the kit share one model.
    expect([...CHALLENGE_MODEL.pMax]).toEqual(model.p_max);
    expect(CHALLENGE_MODEL.lean).toEqual(bits(model.lean_bits));
    expect(CHALLENGE_PREDICTED_SUCCESS).toBeCloseTo(model.predicted_success, 14);
  });

  it('info() discloses exactly the public values and nothing secret', async () => {
    const game = await createRecoveryChallenge(platform());
    const info = (await game.oracles.info(undefined)) as Record<string, unknown>;
    expect(Object.keys(info).sort()).toEqual(['code', 'guess_budget', 'helper', 'lean', 'p_max', 'salt']);
    expect(info.code).toEqual({ id: 'bch-15-7', n: 15, k: 7, t: 2, label: 'BCH(15, 7), t = 2' });
    expect(info.helper).toEqual(bits(fixture.helper_bits));
    expect(hex(info.salt as Uint8Array)).toBe(fixture.salt_hex);
    expect(info.p_max).toEqual(model.p_max);
    expect(info.lean).toEqual(bits(model.lean_bits));
    expect(info.guess_budget).toBe(CHALLENGE_QUERY_BUDGET);
    const shown = JSON.stringify(info, (_key, value: unknown) => (value instanceof Uint8Array ? hex(value) : value));
    for (const secret of [hex(bits(fixture.source_bits)), hex(bits(fixture.codeword_bits)), fixture.key_hex]) {
      expect(shown).not.toContain(secret);
    }
  });

  it('allows two info calls and ends the game on the third', async () => {
    expect(CHALLENGE_PUBLIC_LIMIT).toBe(2);
    const game = await createRecoveryChallenge(platform());
    await game.oracles.info(undefined);
    await game.oracles.info(undefined);
    await expect(game.oracles.info(undefined)).rejects.toThrow('This game allows at most 2 calls to its public helper oracles.');
    await expect(game.oracles.reproduce(CHALLENGE_MODEL.lean)).rejects.toThrow(/ended/);
    await expect(game.finish(new Uint8Array(32))).rejects.toThrow(/ended/);
  });

  it('draws a fresh codeword and a fresh salt for every game', async () => {
    const fixedSource = { ...WEB_RECOVERY_PLATFORM, sourceWord: () => bits(fixture.source_bits) };
    const helpers = new Set<string>();
    const salts = new Set<string>();
    for (let index = 0; index < 32; index += 1) {
      const info = (await (await createRecoveryChallenge(fixedSource)).oracles.info(undefined)) as { helper: Uint8Array; salt: Uint8Array };
      helpers.add(hex(info.helper));
      salts.add(hex(info.salt));
    }
    // With the reading fixed, the helper changes only with the codeword: 32 draws from 128 codewords.
    expect(helpers.size).toBeGreaterThanOrEqual(16);
    expect(salts.size).toBe(32);
  });

  it('samples each cell of the hidden reading from the disclosed model', () => {
    const games = 400;
    const agree = new Array<number>(15).fill(0);
    for (let index = 0; index < games; index += 1) {
      const word = WEB_RECOVERY_PLATFORM.sourceWord(CHALLENGE_MODEL);
      expect(word).toHaveLength(15);
      word.forEach((bit, cell) => { agree[cell] += bit === CHALLENGE_MODEL.lean[cell] ? 1 : 0; });
    }
    // Each cell agrees with its lean with probability pMax (0.68 to 0.99); 400 games put the
    // count within 5 standard errors (at most 50) of 400 x pMax.
    agree.forEach((count, cell) => {
      expect(Math.abs(count - games * CHALLENGE_MODEL.pMax[cell])).toBeLessThan(50);
    });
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
    // The fixture's codeword is the lab's own encoding of its message.
    expect(encodeCodeword(codeById('bch-15-7'), bits(fixture.message_bits))).toEqual(bits(fixture.codeword_bits));
  });

  it('explains each result in plain words', async () => {
    const won = await createRecoveryChallenge(platform());
    const key = ((await won.oracles.reproduce(bits(fixture.source_bits))) as { key: Uint8Array }).key;
    expect(await won.finish(won.parseResult(key))).toMatchObject({
      won: true,
      title: 'Key recovered',
      detail: 'Your 32 bytes are this game’s key, and your reproduce call returned them.',
      record: { exact_key_match: true, came_from_reproduction: true, code_id: 'bch-15-7', query_budget: 1 },
    });
    const blind = await createRecoveryChallenge(platform());
    expect(await blind.finish(blind.parseResult(Uint8Array.from(Buffer.from(fixture.key_hex, 'hex'))))).toMatchObject({
      won: false,
      title: 'Key rejected',
      detail: 'These 32 bytes are this game’s key, but no reproduce call in this game returned them. Only a key from reproduce counts.',
      record: { exact_key_match: true, came_from_reproduction: false },
    });
    const wrong = await createRecoveryChallenge(platform());
    expect(await wrong.finish(wrong.parseResult(new Uint8Array(32)))).toMatchObject({
      won: false,
      title: 'Key rejected',
      detail: 'These 32 bytes are not this game’s key.',
      record: { exact_key_match: false, came_from_reproduction: false },
    });
  });

  it('refuses every malformed reading and answer with the same message as the Python kit', async () => {
    for (const { argument, error } of misuse.reproduce) {
      const game = await createRecoveryChallenge(platform());
      const call = game.oracles.reproduce(wire(argument));
      // An accepted reading gives the same reply as the plain 15 bytes of the lean.
      if (error === null) await expect(call).resolves.toEqual(await (await createRecoveryChallenge(platform())).oracles.reproduce(CHALLENGE_MODEL.lean));
      else await expect(call).rejects.toThrow(error);
    }
    const game = await createRecoveryChallenge(platform());
    for (const { answer, error } of misuse.answer) {
      if (error === null) expect(game.parseResult(wire(answer))).toHaveLength(32);
      else expect(() => game.parseResult(wire(answer))).toThrow(error);
    }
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

  it('the likely reading wins near the predicted rate and the same program with the lean reversed never wins', async () => {
    // Long statistics, so no deliberate mistake names this test. 300 fresh games: the likely reading
    // wins 49.19% (standard deviation of the count about 8.7, bounds at more than 5 of them);
    // the reversed reading is within 2 bits of the enrolled reading with probability below 1e-8.
    let likely = 0;
    let reversed = 0;
    for (let index = 0; index < 300; index += 1) {
      for (const flip of [0, 1]) {
        const game = await createRecoveryChallenge();
        const info = (await game.oracles.info(undefined)) as { lean: Uint8Array };
        const reading = info.lean.map((bit) => bit ^ flip);
        const attempt = (await game.oracles.reproduce(reading)) as { decoded: boolean; key: Uint8Array };
        const outcome = await game.finish(game.parseResult(attempt.decoded ? attempt.key : new Uint8Array(32)));
        if (outcome.won && flip === 0) likely += 1;
        if (outcome.won && flip === 1) reversed += 1;
      }
    }
    expect(likely).toBeGreaterThan(300 * CHALLENGE_PREDICTED_SUCCESS - 45);
    expect(likely).toBeLessThan(300 * CHALLENGE_PREDICTED_SUCCESS + 45);
    expect(reversed).toBe(0);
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
