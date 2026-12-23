import { describe, expect, it } from 'vitest';

import { codeById, syndromeBits } from './crypto/bch';
import {
  CHALLENGE_MIN_ENTROPY,
  CHALLENGE_MODEL,
  CHALLENGE_PREDICTED_SUCCESS,
  CHALLENGE_SKETCH_LOSS,
} from './challenge/recovery-challenge';
import { EXERCISE, PYTHON_LIKELY_READING, PYTHON_STARTER, QUICK_REFERENCE_CALLS, QUICK_REFERENCE_RETURN } from './student-challenge';

describe('Challenge panel text', () => {
  it('states the numbers that the model gives', () => {
    // Values from a separate Python calculation over the same 15 probabilities.
    expect(CHALLENGE_MIN_ENTROPY).toBeCloseTo(4.257857147003849, 12);
    expect(CHALLENGE_SKETCH_LOSS).toBe(8);
    expect(EXERCISE.card?.construction).toContain('between 0.68 and 0.99');
    expect(EXERCISE.metric.explanation).toContain('predicts 49.19%');
    expect(EXERCISE.metric.explanation).toContain('121/32768, about 0.37%');
    expect(121 / 32768).toBeCloseTo(0.0037, 4);
    expect(EXERCISE.worked?.prediction).toContain('49.19%');
    expect(EXERCISE.worked?.explanation).toContain('n − k = 8 bits');
    expect(EXERCISE.worked?.explanation).toContain('only about 4.3 bits');
    expect(EXERCISE.card?.budget).toContain('at most 2 calls');
  });

  it('is right that the most likely reading among the 128 that fit the helper does better', () => {
    // Group all 2^15 readings by syndrome (the helper fixes it) and keep the most likely one in each group.
    const code = codeById('bch-15-7');
    const best = new Map<string, number>();
    for (let value = 0; value < 2 ** 15; value += 1) {
      const word = Uint8Array.from({ length: 15 }, (_, index) => (value >> index) & 1);
      let probability = 1;
      word.forEach((bit, index) => {
        const pMax = CHALLENGE_MODEL.pMax[index];
        probability *= bit === CHALLENGE_MODEL.lean[index] ? pMax : 1 - pMax;
      });
      const syndrome = syndromeBits(code, word).join('');
      best.set(syndrome, Math.max(best.get(syndrome) ?? 0, probability));
    }
    const success = [...best.values()].reduce((sum, probability) => sum + probability, 0);
    expect(best.size).toBe(256);
    expect(success).toBeCloseTo(0.6048495537975035, 10);
    expect(success).toBeGreaterThan(CHALLENGE_PREDICTED_SUCCESS + 0.1);
  });

  it('gives the starter no attack and the solution the lean, and corrects the quick reference', () => {
    expect(PYTHON_STARTER).toMatch(/^def recover\(oracle\) -> bytes:/);
    expect(PYTHON_STARTER.match(/TODO/g)).toHaveLength(1);
    const code = PYTHON_STARTER.split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
    expect(code).not.toContain('reproduce(');
    expect(code).not.toContain('lean');
    expect(PYTHON_LIKELY_READING).toContain('bytes(public["lean"])');
    expect(QUICK_REFERENCE_CALLS.join('')).toContain('attempt = oracle.reproduce(reading)');
    expect(QUICK_REFERENCE_RETURN.join('')).toContain('return attempt["key"]');
  });
});
