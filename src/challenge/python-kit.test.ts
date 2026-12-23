import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** The publishing workflow runs `npm test` but not `npm run test:python`, so the take-home kit's own
 * rules (limits, messages, the separate process for student code) are checked from here as well. */
describe('Python kit', () => {
  it('passes its own unittest suite', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const result = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', 'python/tests'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 110_000,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    });
    const summary = (result.stderr ?? '').split('\n').filter((line) => /^(Ran \d+ tests|OK|FAILED)/.test(line));
    console.log(summary.join('\n'));
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(result.stderr).toMatch(/^Ran \d+ tests/m);
  });
});
