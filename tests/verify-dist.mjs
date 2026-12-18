import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const distFile = path.resolve(process.cwd(), 'dist/index.html');
if (!fs.existsSync(distFile)) {
  throw new Error(`Missing built artifact: ${distFile}`);
}

const html = fs.readFileSync(distFile, 'utf8');

const bodyCloseMatches = html.match(/<\/body>/g) ?? [];
if (bodyCloseMatches.length !== 1) {
  throw new Error(`Expected exactly 1 </body> tag in dist/index.html, found ${bodyCloseMatches.length}`);
}

const scriptMatches = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
if (scriptMatches.length !== 1) {
  throw new Error(`Expected exactly 1 classic inline <script> block in dist/index.html, found ${scriptMatches.length}`);
}

const scriptBody = scriptMatches[0][1];
if (!scriptBody || scriptBody.length < 1000) {
  throw new Error('Inline script in dist/index.html is unexpectedly empty or truncated');
}

// Compile with V8 parser to guarantee zero syntax corruption (e.g., from $& / $' replace bugs)
new vm.Script(scriptBody, { filename: 'dist/index.html#inline-script' });

console.log(`[L1 Dist Check] PASS — valid single-file bundle (${html.length} bytes, 1 script block, 0 syntax errors)`);
