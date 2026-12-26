import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../..');
const outHtmlPath = join(repoRoot, 'plugin/web-dist/index.html');

// 1. Run standard Vite build so dist/assets/*.css is guaranteed up to date & type-checked
execFileSync('npm', ['run', 'build'], { cwd: repoRoot, stdio: 'inherit' });

// 2. Read compiled CSS from dist/assets/
const assetsDir = join(repoRoot, 'dist/assets');
const cssFiles = readdirSync(assetsDir).filter((f) => f.endsWith('.css'));
const combinedCss = cssFiles.map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');

// 3. Bundle src/main.tsx into a single self-contained IIFE script (zero external network fetches)
const builtMain = esbuild.buildSync({
  entryPoints: [join(repoRoot, 'src/main.tsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['safari15', 'chrome108'],
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  loader: {
    '.css': 'empty',
  },
  write: false,
});

const mainJs = builtMain.outputFiles[0].text;

// Escape </script> inside JS bundle defensively
const safeMainJs = mainJs.replace(/<\/script>/gi, '<\\/script>');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>INESSA Harmonic Workstation</title>
<style>${combinedCss}</style>
</head>
<body>
<div id="root"></div>
<script>${safeMainJs}</script>
</body>
</html>
`;

mkdirSync(dirname(outHtmlPath), { recursive: true });
writeFileSync(outHtmlPath, html, 'utf8');
console.log(`[bundle_webui] Wrote ${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB -> ${outHtmlPath}`);
