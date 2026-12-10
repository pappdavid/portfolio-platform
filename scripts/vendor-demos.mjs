// Rebuild pinned demos plus their cumulative source patches; never edit bundles.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const lockPath = resolve(root, 'demos.lock.json');
const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
const sources = process.argv.slice(2);
if (sources.length !== 2)
  throw new Error(
    'Usage: node scripts/vendor-demos.mjs SELF_INTERVIEW_REPO ROLEFIT_QUIZ_REPO'
  );
for (const [index, slug] of ['self-interview', 'rolefit-quiz'].entries()) {
  const demo = lock.demos.find((entry) => entry.slug === slug);
  const source = resolve(sources[index]);
  const stage = mkdtempSync(resolve(tmpdir(), `${slug}-vendor-`));
  const run = (command, args, options = {}) =>
    execFileSync(command, args, {
      cwd: stage,
      stdio: ['pipe', 'inherit', 'inherit'],
      ...options
    });
  try {
    const archive = execFileSync('git', ['-C', source, 'archive', demo.commit]);
    run('tar', ['-x'], { input: archive });
    const patch = readFileSync(resolve(root, demo.source_patch.path));
    run('git', ['apply', '--check', '-'], { input: patch });
    run('git', ['apply', '-'], { input: patch });
    const env = {
      ...process.env,
      npm_config_cache: resolve(tmpdir(), 'npm-cache-portfolio-demos')
    };
    run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], { env });
    run('npm', ['test'], { env });
    if (slug === 'rolefit-quiz') run('npm', ['run', 'lint'], { env });
    run('npm', ['run', 'build', '--', '--base=./'], { env });
    const destination = resolve(root, 'public/demos', slug);
    rmSync(destination, { recursive: true, force: true });
    cpSync(resolve(stage, 'dist'), destination, { recursive: true });
    demo.source_patch.sha256 = createHash('sha256').update(patch).digest('hex');
    demo.built_at = new Date().toISOString();
    for (const key of [
      'host_ui_source',
      'host_text_note',
      'host_ui_patch',
      'host_text_edits'
    ])
      delete demo[key];
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n');
