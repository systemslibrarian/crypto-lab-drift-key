import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const SOLUTION = readFileSync(new URL('../python/solutions/likely_reading.py', import.meta.url), 'utf8');
const ZERO = 'def recover(oracle) -> bytes:\n    oracle.info()\n    return bytes(32)\n';
const PREDICTED = 0.49193966417259494;
// The control: the worked solution with its idea reversed. That reading is within 2 bits of the
// enrolled reading with probability below 1e-8, so 20 games never win.
const REVERSED = SOLUTION.replace('bytes(public["lean"])', 'bytes(1 - bit for bit in public["lean"])');

async function enter(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('./#challenge');
  await expect(page.locator('#mode-explore')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('tab', { name: /^Challenge$/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#student-code')).toBeVisible({ timeout: 180_000 });
}

async function runBatch(page: Page, source: string, trials: number): Promise<number> {
  await page.locator('#student-code').fill(source);
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

test.describe('Python recovery Challenge', () => {
  test.setTimeout(300_000);

  test('uses the standard entry, final tab, lazy runtime, deep links, control order and visible reading section', async ({ page }) => {
    const pyodideRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) pyodideRequests.push(request.url());
    });
    await page.goto('.');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    await expect(page.locator('#further-reading')).toBeVisible();
    await expect(page.locator('main #further-reading')).toHaveCount(0);
    await expect(page.locator('#further-reading h2')).toHaveText('Further reading');
    await expect(page.locator('#further-reading li')).toHaveCount(4);
    // The end of the page: Further reading, Related demos, then the verse, all after <main>.
    await expect(page.locator('main ~ #further-reading ~ nav.related-demos ~ footer.scripture-footer')).toHaveCount(1);
    await expect(page.locator('nav.related-demos li')).toHaveCount(5);
    expect(pyodideRequests).toEqual([]);

    // The exhibit strip is on screen during the guided tour, with nothing selected, and a cell opens its exhibit.
    await expect(page.locator('.exhibit-strip')).toBeVisible();
    await expect(page.locator('.exhibit-strip [aria-selected="true"]')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Enrolling Twice', exact: true }).click();
    await expect(page.locator('#mode-explore')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#panel-reuse')).toBeVisible();
    await expect(page.locator('.exhibit-strip [aria-selected="true"]')).toHaveId('tab-reuse');
    await page.locator('#mode-guided').click();
    await expect(page.locator('.exhibit-strip [aria-selected="true"]')).toHaveCount(0);

    await page.locator('#mode-explore').click();
    // The strip numbers each cell; the number is aria-hidden, so the tab is still named by its title alone.
    await expect(page.getByRole('tab').last()).toHaveText('07 Challenge');
    await expect(page.getByRole('tab').last()).toHaveAccessibleName('Challenge');
    await expect(page.locator('.panels > section').last()).toHaveId('challenge');
    await page.locator('#mode-guided').click();
    await expect(page.locator('#further-reading')).toBeVisible();
    await page.locator('#mode-explore').click();
    await expect(page.locator('#further-reading')).toBeVisible();

    // The address Further reading had before still lands on it, clear of the sticky top bar.
    await page.goto('./#lecture-reading');
    await expect(page).toHaveURL(/#further-reading$/);
    await expect(page.locator('#further-reading')).toBeInViewport();
    const barBottom = await page.locator('.cl-topbar').evaluate((node) => node.getBoundingClientRect().bottom);
    expect(await page.locator('#further-reading').evaluate((node) => node.getBoundingClientRect().top)).toBeGreaterThanOrEqual(barBottom);

    for (const anchor of ['student-adversary', 'attack-challenge', 'challenge']) {
      await page.goto(`./#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#explore')).toBeVisible();
      await expect(page.getByRole('tab', { name: /^Challenge$/ })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('#student-code')).toBeVisible({ timeout: 180_000 });
    }
    await expect(page.locator('#challenge h2')).toHaveText('Challenge');
    await expect(page.locator('.challenge-kind')).toHaveText('Recover');
    await expect(page.locator('.challenge-level')).toHaveText('Advanced');
    await expect(page.locator('#challenge')).toHaveAttribute('data-language', 'python');
    await expect(page.locator('input[name="student-language"]')).toHaveCount(0);
    await expect(page.locator('#student-code')).toHaveValue(/^def recover\(oracle\) -> bytes:/);
    expect(
      await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.challengePart),
      ),
    ).toEqual(['title', 'goal', 'intro', 'reference', 'editor', 'execution', 'results', 'solution', 'share', 'kit']);
    await expect(page.locator('#student-python-kit a')).toHaveAttribute('href', 'drift-key-python-kit.zip');
    expect(pyodideRequests).toEqual([]);
  });

  test('the likely-reading program measures the predicted rate and the blind-key control never wins', async ({ page }) => {
    await enter(page);
    const wins = await runBatch(page, SOLUTION, 80);
    expect(wins).toBeGreaterThanOrEqual(25);
    expect(wins).toBeLessThanOrEqual(55);
    const low = Number(await page.locator('#student-interval').getAttribute('data-low'));
    const high = Number(await page.locator('#student-interval').getAttribute('data-high'));
    expect(low).toBeLessThan(PREDICTED);
    expect(high).toBeGreaterThan(PREDICTED);
    const goodId = await page.locator('#student-state').getAttribute('data-run-id');
    expect(await runBatch(page, ZERO, 20)).toBe(0);
    expect(await page.locator('#student-state').getAttribute('data-run-id')).not.toBe(goodId);
    expect(REVERSED).not.toBe(SOLUTION);
    expect(await runBatch(page, REVERSED, 20)).toBe(0);
  });

  test('the quick reference names this game\'s oracle calls and answer', async ({ page }) => {
    await enter(page);
    const reference = page.locator('#student-python-reference');
    await reference.locator('summary').click();
    await expect(reference).toContainText('attempt = oracle.reproduce(reading)');
    await expect(reference).toContainText('return attempt["key"]');
    await expect(reference).not.toContainText('oracle.encrypt');
    await expect(reference).not.toContainText('return m, t');
    await expect(reference.locator('li code', { hasText: 'public = oracle.info()' })).toHaveCount(1);
  });

  test('edits retire results, no-op events preserve them, reruns are fresh and duplicates are ignored', async ({ page }) => {
    await enter(page);
    await page.locator('#student-code').fill(ZERO);
    await page.locator('#student-trials').fill('10');
    await page.locator('#student-run').click();
    await page.locator('#student-run').dispatchEvent('click');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
    const first = await page.locator('#student-state').getAttribute('data-run-id');
    await expect(page.locator('#student-batches-attempted')).toHaveText('1');
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(page.locator('#student-state')).toHaveAttribute('data-run-id', first!);
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
    expect(await page.locator('#student-state').getAttribute('data-run-id')).not.toBe(first);
    await expect(page.locator('#student-batches-attempted')).toHaveText('2');
    await page.locator('#student-code').fill(`${ZERO}\n# changed\n`);
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'retired');
    await expect(page.locator('#student-state')).toContainText('Run again');
  });

  test('wrong schemas, over-budget calls, exceptions, timeout and oversized sharing fail closed', async ({ page }) => {
    await enter(page);
    for (const [source, message] of [
      ['def recover(oracle) -> bytes:\n    return "not bytes"\n', 'must be a byte array'],
      ['def recover(oracle) -> bytes:\n    info = oracle.info()\n    oracle.reproduce(info["lean"])\n    oracle.reproduce(info["lean"])\n    return bytes(32)\n', 'Over budget'],
      ["def recover(oracle) -> bytes:\n    raise ValueError('student boom')\n", 'student boom'],
      ['def recover(oracle) -> bytes:\n    oracle.reproduce(bytes(14))\n    return bytes(32)\n', 'Wrong length: oracle.reproduce(reading) must be exactly 15 bytes, but you sent 14.'],
      ['def recover(oracle) -> bytes:\n    oracle.reproduce(bytes([2]) + bytes(14))\n    return bytes(32)\n', 'oracle.reproduce(reading): byte 0 must be the bit 0 or 1.'],
      ['def recover(oracle) -> bytes:\n    for _ in range(3):\n        oracle.info()\n    return bytes(32)\n', 'This game allows at most 2 calls to its public helper oracles.'],
      ['def recover(oracle) -> bytes:\n    return bytes(31)\n', 'Wrong length: recover(oracle) must be exactly 32 bytes (2 blocks), but you sent 31.'],
    ] as const) {
      await page.locator('#student-code').fill(source);
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
      await expect(page.locator('#student-state')).toContainText(message);
      await expect(page.locator('#student-completed')).toHaveText('0');
    }
    await page.locator('#student-code').fill('def recover(oracle) -> bytes:\n    while True:\n        pass\n');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
    await expect(page.locator('#student-state')).toContainText('time limit');
    expect(await runBatch(page, ZERO, 10)).toBe(0);
    await page.locator('#student-code').fill(`# ${'x'.repeat(9000)}\n${ZERO}`);
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
  });

  test('runtime-load failure names the cause, links the kit, and later recovers', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.fulfill({ status: 404, body: 'gone' }));
    await enter(page);
    await page.locator('#student-code').fill(ZERO);
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 60_000 });
    await expect(page.locator('#student-state')).toContainText('Python could not be loaded');
    await expect(page.locator('#student-python-fallback a')).toHaveAttribute('href', 'drift-key-python-kit.zip');
    await page.unroute('**/pyodide/**');
    expect(await runBatch(page, ZERO, 10)).toBe(0);
  });

  test('Share my solution stores only code in the fragment and never auto-runs it', async ({ page, context }) => {
    await enter(page);
    await page.locator('#student-code').fill(ZERO);
    await page.locator('#student-share').click();
    const link = await page.locator('#student-share-link').inputValue();
    const url = new URL(link);
    expect(url.search).toBe('');
    expect(url.hash.startsWith('#share=')).toBe(true);
    const second = await context.newPage();
    const requests: string[] = [];
    second.on('request', (request) => requests.push(request.url()));
    await second.goto(link);
    await expect(second.locator('#student-code')).toHaveValue(ZERO);
    await expect(second.locator('#student-share-status')).toContainText('It has not been run');
    await expect(second.locator('#student-attempted')).toHaveText('0');
    expect(requests.some((request) => request.includes('share='))).toBe(false);
    expect(requests.some((request) => request.includes('/pyodide/'))).toBe(false);
  });
});
