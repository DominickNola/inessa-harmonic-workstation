import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import esbuild from 'esbuild';

const rootDir = process.cwd();
const checkerDir = resolve(rootDir, 'checker');

// 1. Non-negotiable Independence Guard (Section 5.2 Rule 2):
// Fail immediately if ANY file in checker/ (other than checker/generateCorpus.ts and generated reports/corpus)
// contains `from '../src`, `from "../src`, or `src/`.
// In fact, we scan ALL files in checker/ (excluding only checker/generateCorpus.ts and binary .mid files)!
function enforceIndependenceGuard(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const rel = relative(rootDir, full).replace(/\\/g, '/');
    const st = statSync(full);
    if (st.isDirectory()) {
      enforceIndependenceGuard(full);
      continue;
    }
    if (rel === 'checker/generateCorpus.ts' || rel.endsWith('.mid')) continue;
    const text = readFileSync(full, 'utf8');
    if (
      text.includes("from '../src") ||
      text.includes('from "../src') ||
      text.includes('src/')
    ) {
      console.error(`INDEPENDENCE GUARD FAILED: Forbidden engine reference found in ${rel}`);
      process.exit(1);
    }
  }
}

async function runTsEntry(entryPoint) {
  const slug = entryPoint.replace(/[^a-z0-9]/gi, '_');
  const outFile = join(tmpdir(), `inessa-checker-${slug}-${process.pid}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [entryPoint],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: outFile,
      logLevel: 'silent',
    });
    execFileSync(process.execPath, [outFile], { stdio: 'inherit' });
  } finally {
    try {
      unlinkSync(outFile);
    } catch {
      // ignore cleanup failure
    }
  }
}

const mode = process.argv[2] ?? 'report';
enforceIndependenceGuard(checkerDir);

if (mode === 'fixtures') {
  await runTsEntry('checker/runFixtures.ts');
} else if (mode === 'report') {
  await runTsEntry('checker/generateCorpus.ts');
  await runTsEntry('checker/runCorpusReport.ts');
  // Re-run guard after report generation to guarantee generated reports contain zero forbidden paths too
  enforceIndependenceGuard(checkerDir);
} else {
  console.error(`Unknown checker mode: ${mode} (expected 'fixtures' or 'report')`);
  process.exit(1);
}
