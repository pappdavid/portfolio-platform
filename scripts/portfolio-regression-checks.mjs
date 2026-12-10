// Portfolio content consistency checks.
//
// These fail the build if recruiter-facing sources drift away from the verified
// project scope or approved professional facts. Run via `npm run check:content`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();

function read(path) {
  return readFileSync(resolve(root, path), 'utf8');
}

function demoBundlePath(slug) {
  const html = read(`public/demos/${slug}/index.html`);
  const script = html.match(/<script[^>]+src=["']([^"']+\.js)["']/i)?.[1];
  assert(script, `${slug} entry document must reference its built JavaScript`);
  const pathname = new URL(
    script,
    `https://davidpapp.dev/demos/${slug}/index.html`
  ).pathname;
  const hostedPath = pathname.startsWith('/assets/')
    ? `/demos/${slug}${pathname}`
    : pathname;
  return `public${hostedPath}`;
}

const RECRUITER_FACING = [
  'src/components/landing/landing-content.tsx',
  'src/lib/job-type.ts',
  'src/lib/company-slug.ts',
  'src/config/demos.ts',
  'src/components/demos/demo-strip.tsx',
  'src/components/projects/projects-content.tsx',
  'src/components/saas-projects/saas-projects-content.tsx',
  'src/data/github-projects-rag.json',
  'src/data/saas-projects.json',
  'src/lib/ama/corpus.ts',
  'src/lib/ama/answer.ts',
  'src/app/api/chat/route.ts',
  'src/app/(public)/page.tsx',
  'src/app/(public)/saas-projects/page.tsx',
  'src/app/(public)/projects/page.tsx',
  'src/app/(public)/security/page.tsx',
  'src/app/(public)/terms-of-service/page.tsx',
  'src/app/(public)/privacy-policy/page.tsx',
  'src/components/landing/three-canvas.tsx',
  'src/app/layout.tsx',
  'public/cv.html',
  demoBundlePath('self-interview'),
  demoBundlePath('rolefit-quiz'),
  'README.md'
];

// Prevent specific unsupported recruiter-facing claims without mistaking CSS
// percentages or layout values for performance metrics.
const DISALLOWED = [
  [/40\s*%/i, 'superseded quantified cost-reduction claim'],
  [/students aged 10[–-]16/i, 'superseded teaching age range'],
  [/100%\s*(?:of\s*)?(?:agent\s*)?executions?/i, 'execution-coverage claim'],
  [/99\.9%\s*(?:uptime|availability)/i, 'uptime claim'],
  [/97%\s*(?:token|reduction|savings)/i, 'token-savings claim'],
  [/0%\s*context\s*bloat/i, 'context-bloat claim'],
  [/\bp99\b/i, 'percentile metric'],
  [/production-ready/i, 'production-readiness claim for a prototype'],
  [/fine-tuning pipelines?/i, 'experience scope drift'],
  [/calendly\.com/i, 'stale booking link'],
  [/agentsec\.davidpapp\.dev/i, 'stale deployment link'],
  [/~?7(?:,?300|k)[-\s]?line/i, 'unverified source-line count'],
  [/\bused daily\b/i, 'unverified usage-frequency claim'],
  [
    /(?:more than 20|20\+\s+(?:delivered\s+)?websites|20\s+websites?\/webshops?)/i,
    'false WEBINFORM delivery-count claim'
  ]
];

for (const path of RECRUITER_FACING) {
  const source = read(path);
  for (const [pattern, label] of DISALLOWED) {
    assert(!pattern.test(source), `${path}: disallowed ${label}`);
  }
}

// Source maps are public but not recruiter-facing copy; check the stale facts
// without applying page-level contact requirements to embedded source metadata.
const selfInterviewBundlePath = resolve(root, demoBundlePath('self-interview'));
const selfInterviewSourceMap = readFileSync(
  selfInterviewBundlePath,
  'utf8'
).match(/\/\/[#@]\s*sourceMappingURL=([^\s]+)/);
if (selfInterviewSourceMap && !selfInterviewSourceMap[1].startsWith('data:')) {
  const path = resolve(
    dirname(selfInterviewBundlePath),
    selfInterviewSourceMap[1]
  );
  if (!existsSync(path)) {
    throw new Error(
      'Self-Interview source map reference must resolve to a public file'
    );
  }
  const source = readFileSync(path, 'utf8');
  assert(
    !/started September 2026|started Sept 2026|more than 20 websites|20\+\s+(?:delivered\s+)?websites/i.test(
      source
    ),
    `${path}: stale candidate education or delivery-count fact`
  );
}

// Guard against leaking private execution/session records or incident-specific
// cleanup language into tracked files or public commit metadata. Fragments keep
// this checker from containing the strings it is meant to reject.
const PRIVATE_TRACE_MARKERS = [
  ['Claude', '-Session'].join(''),
  ['Claude', ' Fable', ' 5'].join(''),
  ['session_', '01LzCNoz2', 'JPJUB4NxGE7LiLW'].join(''),
  ['sent to ', 'hundreds of employers'].join(''),
  ['unsupported, obsolete, ', 'or invented claims'].join(''),
  ['nonexistent ', 'hosted'].join('')
];

const trackedFiles = execFileSync('git', ['ls-files', '-z'])
  .toString('utf8')
  .split('\0')
  .filter(Boolean)
  .filter((path) => existsSync(resolve(root, path)));
for (const path of trackedFiles) {
  const bytes = readFileSync(resolve(root, path));
  if (bytes.includes(0)) continue;
  const text = bytes.toString('utf8');
  for (const marker of PRIVATE_TRACE_MARKERS) {
    assert(!text.includes(marker), `${path}: private execution trace detected`);
  }
}
const headMessage = execFileSync('git', ['log', '-1', '--pretty=%B']).toString(
  'utf8'
);
for (const marker of PRIVATE_TRACE_MARKERS) {
  assert(
    !headMessage.includes(marker),
    'private execution trace detected in commit metadata'
  );
}

// Core professional facts.
const landing = read('src/components/landing/landing-content.tsx');
assert(
  landing.includes('Oct 2024'),
  'landing: WEBINFORM start date must be Oct 2024'
);
assert(landing.includes('WEBINFORM IT Ltd'), 'landing: employer name');
assert(
  landing.replace(/\s+/g, ' ').includes('reducing LLM API costs'),
  'landing: retain corrected inherited-service wording'
);
assert(
  landing.includes('pre-made curricula'),
  'landing: corrected teaching scope'
);
// The status bar shows measured values only. Simulated telemetry and
// invented session labels must not return.
for (const fake of [
  'SIM.',
  'Math.random',
  'GUEST_ACCESS',
  'guest_access',
  'TTY0'
]) {
  assert(
    !landing.includes(fake),
    `landing: status bar must not show invented values (${fake})`
  );
}
assert(
  !landing.includes('setCommitCount'),
  'landing: generated commit counter must not return'
);

// Education framing uses university study dates and the confirmed programme change.
// JSX source wrapping must not turn correct rendered copy into a false failure.
const landingCopy = landing.replace(/\s+/g, ' ');
assert(
  landingCopy.includes('I began university studies in 2024') &&
    landingCopy.includes('Science at VU Amsterdam in September 2026'),
  'landing: education dates must reflect university study since 2024 and the September 2026 programme change'
);
assert(
  !/studying AI at VU/.test(landing),
  'landing: stale "studying AI" hero claim must not return'
);
assert(
  /Econometrics and Data Science/.test(landing),
  'landing: current programme must appear in the copy'
);
assert(
  !/BSc AI 2024[–-]2027|2024\s*[–-]\s*2027/.test(landing),
  'landing: superseded AI 2024-2027 graduation claim must not return'
);

// The engineering notes are retired: no route, data or landing section.
assert(
  !existsSync('src/data/field-notes.json') &&
    !existsSync('src/app/(public)/notes'),
  'field notes must stay retired'
);
assert(!landing.includes('/notes/'), 'landing: no links to retired notes');

const cvHtml = read('public/cv.html');
assert(cvHtml.includes('Oct 2024'), 'cv.html: WEBINFORM start date');
assert(
  landing.includes('Sep 2026 — 2028 (Expected)'),
  'landing: current programme dates'
);
assert.match(
  cvHtml,
  /Econometrics and Data Science \(BSc\)<\/span>\s*<span class="date">2026 – 2028 \(expected\)/,
  'cv.html: current programme with expected graduation'
);
assert.match(
  cvHtml,
  /Artificial Intelligence \(BSc programme\)<\/span>\s*<span class="date">2024 – 2026/,
  'cv.html: previous studies described as a programme'
);

for (const path of [
  'src/app/layout.tsx',
  'src/app/(public)/page.tsx',
  'src/lib/ama/answer.ts',
  'src/lib/ama/corpus.ts',
  'src/data/github-projects-rag.json',
  'README.md'
]) {
  const source = read(path);
  assert(
    source.includes('2024'),
    `${path}: university studies must begin in 2024`
  );
  assert(
    source.includes('September 2026'),
    `${path}: programme change must be dated September 2026`
  );
  assert(
    source.includes('2028'),
    `${path}: expected graduation year must remain 2028`
  );
}

for (const path of RECRUITER_FACING) {
  assert(
    !/started September 2026|started Sept 2026|more than 20 websites|20\+\s+(?:delivered\s+)?websites/i.test(
      read(path)
    ),
    `${path}: stale candidate education or delivery-count fact`
  );
}
assert(
  cvHtml.includes('cut its LLM API costs'),
  'cv.html: qualitative inherited-service cost improvement'
);
assert(
  cvHtml.includes('page-break-inside: avoid'),
  'cv.html: print pagination guard'
);

// Public profile and default retrieval copy must not volunteer eligibility facts.
for (const path of [
  'src/components/landing/landing-content.tsx',
  'src/data/github-projects-rag.json',
  'src/lib/ama/corpus.ts',
  'public/cv.html'
]) {
  assert(
    !/sponsor|work authori[sz]ation|work permit|right to work/i.test(
      read(path)
    ),
    path + ': unsolicited work-eligibility copy'
  );
}

// The PDF must be current and usable.
const cvStat = statSync(resolve(root, 'public/cv.pdf'));
assert(cvStat.size > 20_000, 'public/cv.pdf must be the generated CV');
const cvPdf = readFileSync(resolve(root, 'public/cv.pdf'), 'latin1');
assert(cvPdf.startsWith('%PDF-'), 'public/cv.pdf must be a valid PDF');
assert(cvPdf.includes('/URI'), 'public/cv.pdf must contain clickable links');

// Contact identity must remain consistent.
for (const path of RECRUITER_FACING) {
  assert(
    !read(path).includes('linkedin.com/in/pappdavid'),
    `${path}: must use the current LinkedIn profile`
  );
}

// Previously shared routes must remain redirects, while retired pages stay absent.
const nextConfig = read('next.config.ts');
for (const route of [
  '/mcp',
  '/training',
  '/chat',
  '/projects/mcp-sentinel',
  '/projects/rag-chat',
  '/projects/training',
  '/projects/portfolio'
]) {
  assert(
    nextConfig.includes(`'${route}'`),
    `next.config.ts: missing redirect for ${route}`
  );
}
for (const gone of [
  'public/og/mcp-sentinel.png',
  'public/screenshots',
  'src/app/(public)/mcp/page.tsx',
  'src/app/(public)/training/page.tsx',
  'src/app/(public)/chat/page.tsx',
  'src/components/mcp/mcp-content.tsx',
  'src/components/training/training-content.tsx',
  'src/components/chat/chat-content.tsx'
]) {
  assert(
    !existsSync(resolve(root, gone)),
    `${gone}: retired content must stay removed`
  );
}

const about = read('src/app/(public)/about/page.tsx');
assert(
  about.includes('redirect('),
  '/about should redirect into the current homepage'
);

// Assistant grounding must point to current projects and current routes.
const ragData = JSON.parse(read('src/data/github-projects-rag.json'));
for (const project of ragData) {
  const text = JSON.stringify(project);
  assert(
    !/davidpapp\.dev\/(mcp|training|chat)/.test(text),
    `rag data (${project.id}): references a retired route`
  );
}
const corpus = read('src/lib/ama/corpus.ts');
assert(
  corpus.includes('not commercial products'),
  'assistant corpus: personal projects must stay framed as prototypes'
);

// Working prototypes lead, followed by VoidArch Context and Studio.
// Withheld projects (AgentSec and its components, saas-core and the six
// hosted showcases) must not reappear on recruiter-facing surfaces.
const primaryProjectIds = [
  'active-companion',
  'voidarch-context',
  'voidarch-studio'
];
const primaryProjectNames = [
  'Active Companion',
  'Faultline',
  'VoidArch Context',
  'VoidArch Studio'
];
const withheldProjectMarkers = [
  'Client Studio',
  'client-studio',
  'source-excerpt company assistant',
  'VelocityTruth',
  'AgentSec',
  'PromptShield',
  'MCPGuard',
  'AgentMap',
  'ApproveOps',
  'saas-core',
  'promptshield-cyan',
  'Hosted AI Product Showcases',
  '-showcase.vercel.app'
];
const retiredProjectMarkers = [
  'thesys-c1-dashboard',
  'THESYS_C1',
  'voidarch-context-portal'
];
const standaloneAgentSecIds = [
  "id: 'promptshield'",
  "id: 'agentsec-hook-pack'",
  "id: 'mcpguard-lite'",
  "id: 'agentmap'",
  "id: 'approveops'"
];

const projectsSource = read('src/components/projects/projects-content.tsx');
for (const name of primaryProjectNames) {
  assert(projectsSource.includes(name), `projects page: missing ${name}`);
  assert(landing.includes(name), `landing page: missing ${name}`);
  assert(corpus.includes(name), `assistant corpus: missing ${name}`);
}
// The general public CV uses the approved builder's four work samples only.
for (const name of [
  'Active Companion',
  'LLM Stream Normalizer',
  'Order Extract Review',
  'Faultline'
]) {
  assert(cvHtml.includes(name), `CV: missing ${name}`);
}
for (const marker of [
  'AgentSec',
  'PromptShield',
  'MCPGuard',
  'saas-core',
  'CloudShame',
  'Client Studio',
  'VoidArch Context',
  'VoidArch Studio'
]) {
  assert(!cvHtml.includes(marker), `CV: withheld project ${marker}`);
}
assert(cvHtml.includes('<title>David Papp - CV</title>'), 'CV: document title');
assert.match(
  cvHtml,
  /<div class="headline">AI Engineer<\/div>/,
  'CV: public headline'
);
const cvProfile = cvHtml.match(/<div class="profile">([\s\S]*?)<\/div>/)?.[1];
assert(cvProfile, 'CV: profile');
assert.doesNotMatch(
  cvProfile,
  /WEBINFORM|4iG|Logiscool/i,
  'CV: general profile'
);
assert.doesNotMatch(
  cvHtml,
  /no degree (?:was )?awarded|RAG prototyping|helped trace|visual block-based tool|active-development/i,
  'CV: retired language'
);
assert.match(
  cvHtml,
  /name="viewport" content="width=device-width, initial-scale=1"/,
  'CV: mobile viewport'
);
assert.match(cvHtml, /href="\/cv\.pdf" download=/, 'CV: current PDF download');
assert.doesNotMatch(
  cvHtml,
  /href="tel:/,
  'CV: preserve the public contact channels'
);
for (const path of [
  'src/components/projects/projects-content.tsx',
  'src/components/landing/landing-content.tsx',
  'src/data/github-projects-rag.json',
  'src/lib/ama/corpus.ts',
  'src/lib/job-type.ts',
  'src/app/api/chat/route.ts'
]) {
  const source = read(path);
  for (const marker of withheldProjectMarkers) {
    assert(
      !source.includes(marker),
      `${path}: withheld project marker ${marker}`
    );
  }
}
// Hosted demos are served as built files, so they are checked as served.
for (const entry of readdirSync(resolve(root, 'public/demos'), {
  recursive: true
})) {
  const path = `public/demos/${entry}`;
  if (!/\.(?:js|mjs|html)$/.test(path)) continue;
  const source = read(path);
  for (const marker of withheldProjectMarkers) {
    assert(
      !source.includes(marker),
      `${path}: withheld project marker ${marker}`
    );
  }
}
for (const demo of JSON.parse(read('demos.lock.json')).demos) {
  if (!demo.host_text_edits) continue;
  const built = read(demo.host_text_edits.file);
  for (const edit of demo.host_text_edits.replacements) {
    assert(built.includes(edit.to), `${demo.slug}: recorded host edit missing`);
    assert(!built.includes(edit.from), `${demo.slug}: host edit reverted`);
  }
}
for (const marker of retiredProjectMarkers) {
  for (const path of RECRUITER_FACING) {
    assert(
      !read(path).includes(marker),
      `${path}: retired project marker ${marker}`
    );
  }
}
for (const marker of standaloneAgentSecIds) {
  assert(
    !projectsSource.includes(marker),
    `projects page: AgentSec component must not be a standalone card (${marker})`
  );
}
for (const retiredDemo of [
  'https://mcpguard-lite.vercel.app',
  'https://agentmap-fawn.vercel.app',
  'https://approveops.vercel.app'
]) {
  assert(
    !projectsSource.includes(retiredDemo),
    `projects page: component demo must not be a primary CTA (${retiredDemo})`
  );
  assert(
    !landing.includes(retiredDemo),
    `landing page: component demo must not be a primary CTA (${retiredDemo})`
  );
}

const studyIds = ['faultline', 'mercury-renderer'];
const studyEntries = ragData.filter((entry) => studyIds.includes(entry.id));
assert.deepEqual(
  studyEntries.map((entry) => entry.id),
  studyIds
);
for (const study of studyEntries) {
  assert.match(
    study.details,
    /no (network calls|Mercury model connection)/i,
    `${study.id}: browser study must disclose simulation boundaries`
  );
}
const projectEntries = ragData.filter(
  (entry) => entry.id !== 'about-david' && !studyIds.includes(entry.id)
);
assert.equal(
  projectEntries.length,
  3,
  'RAG data: exactly three project entries required'
);
assert.deepEqual(
  projectEntries.map((entry) => entry.id),
  primaryProjectIds,
  'RAG data: project order and identities must match the approved portfolio'
);

// CV case-study anchors: public projects link their verified repository;
// private projects never link a public source repository.
const anchoredProjects = {
  faultline: 'https://github.com/pappdavid/faultline',
  'active-companion': 'https://github.com/pappdavid/active-companion',
  'voidarch-context': 'https://github.com/VoidArch-Labs/voidarch-context',
  'voidarch-router': null
};
for (const [id, repoUrl] of Object.entries(anchoredProjects)) {
  const entry = projectsSource
    .split(/\n  \{\n    id: /)
    .find((chunk) => chunk.startsWith(`'${id}'`));
  assert(entry, `projects page: missing #${id} anchor`);
  const linked = entry.match(/repoUrl:\s*'([^']+)'/)?.[1] ?? null;
  assert.equal(linked, repoUrl, `projects page: #${id} repository link`);
}

// /#projects is the work-section alias, so it must activate the PROJECTS tab.
assert.match(
  landing,
  /hash === 'projects' \? 'work' : hash/,
  'landing: #projects must select the work section'
);
// The public surface is always dark; diagram lines must not follow the
// system theme into Mermaid's light-theme dark-gray arrows.
const mermaidSource = read('src/components/shared/mermaid-diagram.tsx');
assert.match(mermaidSource, /theme: 'dark',/, 'mermaid: fixed dark theme');
assert.match(mermaidSource, /lineColor: '#9ca3af'/, 'mermaid: light lines');

console.log('portfolio content consistency checks passed');

// Source provenance must remain inspectable without publishing separate repos.
const demoLock = JSON.parse(read('demos.lock.json'));
assert.equal(
  demoLock.demos.find((demo) => demo.slug === 'rolefit-quiz').source_patch.path,
  'patches/demos/rolefit-quiz-claims.patch',
  'Rolefit must rebuild from the reviewed source patch, not the retired UX bundle patch'
);
for (const slug of ['self-interview', 'rolefit-quiz']) {
  for (const entry of readdirSync(resolve(root, 'public/demos', slug), {
    recursive: true
  })) {
    if (!/\.(?:js|mjs|html|map)$/.test(entry)) continue;
    assert.doesNotMatch(
      read(`public/demos/${slug}/${entry}`),
      /agentsec|promptshield/i,
      `${slug}/${entry}: retired claims must not ship, including in source maps`
    );
  }
}

for (const demo of demoLock.demos) {
  assert(
    /^[a-f0-9]{40}$/.test(demo.commit),
    `${demo.slug}: full upstream source revision required`
  );
  if (!demo.source_patch) continue;
  assert(
    demo.source_patch.path.startsWith('patches/demos/') &&
      !demo.source_patch.path.includes('..'),
    `${demo.slug}: patch must stay in the repository's demo patch directory`
  );
  const patch = readFileSync(resolve(root, demo.source_patch.path));
  assert.equal(
    createHash('sha256').update(patch).digest('hex'),
    demo.source_patch.sha256,
    `${demo.slug}: demo source patch hash must match`
  );
}

const readme = read('README.md');
assert.doesNotMatch(
  readme,
  /field notes|field-note|`SIM`|openrouter\/free/i,
  'README must describe the current UI and model defaults'
);
const modelSource = read('src/lib/openrouter.ts');
for (const model of [
  'deepseek/deepseek-v4-flash-0731',
  'inception/mercury-2.5'
]) {
  assert(
    modelSource.includes(model) && readme.includes(model),
    `README model default must match code: ${model}`
  );
}
const interview = read(demoBundlePath('self-interview'));
assert.match(
  interview,
  /no degree was awarded/i,
  'served interview must clarify the unfinished AI degree'
);
assert.match(
  interview,
  /2024–2026/,
  'served interview must date the AI studies'
);
assert.match(
  interview,
  /graduation expected in 2028/,
  'served interview must date expected graduation'
);
assert.match(
  interview,
  /Task-to-Flow/,
  'served interview must point to a working demo'
);
