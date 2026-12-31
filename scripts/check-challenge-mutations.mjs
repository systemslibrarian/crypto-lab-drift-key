/** Tier A Challenge mutations. Every mutant builds, changes the production
 * artifact, fails its named owner, and is restored in an isolated copy. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'drift-key-challenge-mutations-'));
const sourceFile = 'src/challenge/recovery-challenge.ts';
const testFile = 'src/challenge/recovery-challenge.test.ts';
const original = readFileSync(join(root, sourceFile), 'utf8');

const owners = {
  'reproduction proof omitted': 'requires both exact equality and a key returned by the valid reproduction path',
  'exact key equality omitted': 'requires both exact equality and a key returned by the valid reproduction path',
  'all reproduction keys accepted as exact': 'requires both exact equality and a key returned by the valid reproduction path',
  'second recovery guess allowed': 'enforces one reproduction call and ends the game on an over-budget query',
  'thirty-one-byte result accepted': 'rejects malformed readings, return types and lengths with the actual cause',
  'bit value two accepted': 'rejects malformed readings, return types and lengths with the actual cause',
  'source model skew changed': 'pins the disclosed product model, one-guess budget and independent prediction',
  'short platform word accepted': 'rejects invalid platform material before exposing an oracle',
  'third info call allowed': 'allows two info calls and ends the game on the third',
  'source word disclosed by info': 'info() discloses exactly the public values and nothing secret',
  'salt fixed for every game': 'draws a fresh codeword and a fresh salt for every game',
  'codeword fixed for every game': 'draws a fresh codeword and a fresh salt for every game',
  'hidden reading drawn against the lean': 'samples each cell of the hidden reading from the disclosed model',
  'win reported with the loss title': 'explains each result in plain words',
  'boolean bytes accepted': 'refuses every malformed reading and answer with the same message as the Python kit',
};

const mutations = [
  ['reproduction proof omitted', 'const won = exact && reproduced;', 'const won = exact;'],
  ['exact key equality omitted', 'const won = exact && reproduced;', 'const won = reproduced;'],
  ['all reproduction keys accepted as exact', 'const exact = bytesEqual(answer, enrollment.secret.key);', 'const exact = true;'],
  ['second recovery guess allowed', 'export const CHALLENGE_QUERY_BUDGET = 1;', 'export const CHALLENGE_QUERY_BUDGET = 2;'],
  ['thirty-one-byte result accepted', "return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES });", "return readBytes(raw, 'recover(oracle)', { exact: KEY_BYTES - 1 });"],
  ['bit value two accepted', 'if (reading[index] > 1)', 'if (reading[index] > 2)'],
  ['source model skew changed', 'export const CHALLENGE_SKEW = 0.85;', 'export const CHALLENGE_SKEW = 0.75;'],
  ['short platform word accepted', 'if (sourceWord.length !== code.n ||', 'if (sourceWord.length !== code.n - 1 ||'],
  ['third info call allowed', 'export const CHALLENGE_PUBLIC_LIMIT = 2;', 'export const CHALLENGE_PUBLIC_LIMIT = 3;'],
  ['source word disclosed by info', '          guess_budget: CHALLENGE_QUERY_BUDGET,\n', '          guess_budget: CHALLENGE_QUERY_BUDGET,\n          source: sourceWord,\n'],
  ['salt fixed for every game', 'salt: (length) => crypto.getRandomValues(new Uint8Array(length)),', 'salt: (length) => new Uint8Array(length),'],
  ['codeword fixed for every game', '  messageBits: randomBits,', '  messageBits: (length) => randomBits(length).fill(0),'],
  ['hidden reading drawn against the lean', '< probability ? model.lean[index] : model.lean[index] ^ 1', '< probability ? model.lean[index] ^ 1 : model.lean[index]'],
  ['win reported with the loss title', "title: won ? 'Key recovered' : 'Key rejected',", "title: 'Key rejected',"],
  ['boolean bytes accepted', "const reading = readBytes(raw, 'oracle.reproduce(reading)', { exact: code.n });", "const reading = readBytes(Array.isArray(raw) ? raw.map(Number) : raw, 'oracle.reproduce(reading)', { exact: code.n });"],
];

function run(command, args) {
  return spawnSync(command, args, {
    cwd: temporary,
    encoding: 'utf8',
    timeout: 600_000,
    maxBuffer: 32 * 1024 * 1024,
  });
}

function requirePass(command, args, label) {
  const result = run(command, args);
  if (result.error || result.status !== 0) throw new Error(`${label}\n${result.stdout}\n${result.stderr}`);
  return result;
}

function artifactHash() {
  const dist = join(temporary, 'dist');
  const files = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory).sort()) {
      const path = join(directory, entry);
      if (statSync(path).isDirectory()) walk(path);
      else files.push(path);
    }
  };
  walk(dist);
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(relative(dist, file));
    hash.update(readFileSync(file));
  }
  return hash.digest('hex');
}

const build = () => {
  requirePass('npm', ['run', 'build'], 'production build failed');
  return artifactHash();
};
const test = () => run('npx', ['vitest', 'run', testFile]);
const restore = () => writeFileSync(join(temporary, sourceFile), original);
const skipped = new Set([
  '.git',
  'node_modules',
  'dist',
  'coverage',
  'test-results',
  'playwright-report',
  'mutation-logs',
  '__pycache__',
]);
const evidence = {
  recordedAt: new Date().toISOString(),
  baselinePassed: false,
  baselineArtifactSha256: '',
  sourceSha256: createHash('sha256').update(original).digest('hex'),
  mutations: [],
  restored: false,
  restoredArtifactSha256: '',
  allKilled: false,
};

try {
  cpSync(root, temporary, {
    recursive: true,
    filter: (path) => !skipped.has(relative(root, path).split(/[\\/]/)[0]),
  });
  symlinkSync(join(root, 'node_modules'), join(temporary, 'node_modules'), 'dir');
  const baselineTest = test();
  if (baselineTest.status !== 0) throw new Error(`baseline focused test failed\n${baselineTest.stdout}\n${baselineTest.stderr}`);
  evidence.baselinePassed = true;
  evidence.baselineArtifactSha256 = build();
  for (const [name, before, after] of mutations) {
    restore();
    const current = readFileSync(join(temporary, sourceFile), 'utf8');
    if (current.split(before).length !== 2) throw new Error(`${name}: mutation anchor must occur exactly once`);
    writeFileSync(join(temporary, sourceFile), current.replace(before, after));
    const mutantArtifactSha256 = build();
    if (mutantArtifactSha256 === evidence.baselineArtifactSha256) {
      throw new Error(`${name}: production artifact did not change`);
    }
    const result = test();
    const output = (result.stdout + result.stderr).replace(/\x1b\[[0-9;]*m/g, '');
    const owner = owners[name];
    if (result.status === 0 || !output.includes(owner) || !/AssertionError|expected|promise rejected/.test(output)) {
      throw new Error(`${name}: named owner did not kill the mutant\n${output}`);
    }
    evidence.mutations.push({ name, owner, mutantArtifactSha256, killed: true });
    console.log(`KILLED: ${name} (${owner}).`);
  }
  restore();
  const restoredTest = test();
  evidence.restoredArtifactSha256 = build();
  evidence.restored = restoredTest.status === 0
    && evidence.restoredArtifactSha256 === evidence.baselineArtifactSha256
    && readFileSync(join(temporary, sourceFile), 'utf8') === original
    && readFileSync(join(root, sourceFile), 'utf8') === original;
  if (!evidence.restored) throw new Error('restoration did not return the exact source, artifact and passing test');
  evidence.allKilled = evidence.mutations.length === mutations.length;
  console.log(`All ${mutations.length} Challenge mutations were killed; exact artifact and focused tests restored.`);
  writeFileSync(join(root, 'mutation-evidence-challenge.json'), `${JSON.stringify(evidence, null, 2)}\n`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
