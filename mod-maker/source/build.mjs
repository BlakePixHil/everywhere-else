// Puts the program into one file without anything to install: dist/server.js.
import { build } from 'esbuild';
import fs from 'node:fs';
const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const { metafile } = await build({ metafile: true, entryPoints: ['src/index.js'], outfile: 'dist/server.js', bundle: true, platform: 'node', target: 'node20', format: 'esm', minifySyntax: true, legalComments: 'none',
	banner: { js: `#!/usr/bin/env node\n// Everywhere Else mod maker ${version}. Built from src/ with build.mjs; the licences of what is in it are in LICENCES.txt.\nimport { createRequire as __make } from 'node:module'; const require = __make(import.meta.url);` } });
console.log('dist/server.js', fs.statSync('dist/server.js').size);

// Whose work is in it, and under which licence.
const packs = [...new Set(Object.values(metafile.outputs)[0] && Object.entries(metafile.outputs['dist/server.js'].inputs).filter(([, { bytesInOutput }]) => bytesInOutput).map(([at]) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(at)?.[1]).filter(Boolean))].sort();
const text = packs.map(at => { const { name, version: v, license } = JSON.parse(fs.readFileSync(`${at}/package.json`, 'utf8')), file = fs.readdirSync(at).find(f => /^licen[cs]e/i.test(f)); if (!file) console.log('no licence file:', name); return `${'='.repeat(80)}\n${name} ${v} (${license})\n${'='.repeat(80)}\n\n${file ? fs.readFileSync(`${at}/${file}`, 'utf8').trim() : ''}\n`; }).join('\n');
fs.writeFileSync('LICENCES.txt', `Everywhere Else mod maker: MIT licence, by the makers of Everywhere Else.\nIn server.js there is also the work of others:\n\n${text}`);
console.log('licences:', packs.map(p => p.replace(/^.*node_modules\//, '')).join(', '));
