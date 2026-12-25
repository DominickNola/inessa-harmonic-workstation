import { execFileSync } from 'node:child_process';
import { unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import esbuild from 'esbuild';

const outFile = join(tmpdir(), `inessa-harmony-tests-${process.pid}.mjs`);

try {
  await esbuild.build({
    entryPoints: ['tests/harmonySuite.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    logLevel: 'silent',
  });

  const args = process.argv.slice(2);
  execFileSync(process.execPath, [outFile, ...args], { stdio: 'inherit' });
} finally {
  try {
    unlinkSync(outFile);
  } catch {
    // ignore cleanup failure
  }
}
