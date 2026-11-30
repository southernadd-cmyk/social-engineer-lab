// Cloudflare previews may run from the repository root; local development also
// uses worker/. Keep both entry points derived from the same configuration.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = readFileSync(new URL('../worker/wrangler.toml', import.meta.url), 'utf8');
if (!/^main = "src\//m.test(source)) throw new Error('Expected a Worker entry point under src/.');
const generated = '# GENERATED — edit worker/wrangler.toml and run npm run sync.\n' +
  source.replace(/^main = "src\//m, 'main = "worker/src/');
const destination = new URL('../wrangler.toml', import.meta.url);
if (process.argv.includes('--check')) {
  if (readFileSync(destination, 'utf8') !== generated) throw new Error('Root Worker config is out of sync. Run npm run sync.');
} else writeFileSync(destination, generated);
console.log(`Checked Worker entry points: ${fileURLToPath(destination)}`);
