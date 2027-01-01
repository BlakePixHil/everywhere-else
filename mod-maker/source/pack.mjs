// Puts together what players get, in out/: the plugin for Claude Code and Codex as it lies in the public repository, and the bundle for the Claude app.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const pack = JSON.parse(fs.readFileSync('package.json', 'utf8')), { version, description, license } = pack, out = 'out', repo = `${out}/repo`, plugin = `${repo}/mod-maker`, app = `${out}/app`;
const home = 'https://github.com/BlakePixHil/everywhere-else', name = 'mod-maker', shop = 'everywhere-else', write = (at, what) => { fs.mkdirSync(at.slice(0, at.lastIndexOf('/')), { recursive: true }); fs.writeFileSync(at, typeof what === 'string' ? what : JSON.stringify(what, null, '\t') + '\n'); };
fs.rmSync(out, { recursive: true, force: true });

const author = { name: 'Everywhere Else', url: 'https://blakelyn.itch.io/everywhere-else' }, words = ['game', 'mods', 'modding', '3d'];
write(`${repo}/.claude-plugin/marketplace.json`, { name: shop, owner: author, metadata: { description: 'Helpers for players of Everywhere Else.' }, plugins: [{ name, source: `./${name}`, description }] });
write(`${plugin}/.claude-plugin/plugin.json`, { name, version, description, author, homepage: `${home}/tree/main/${name}`, repository: home, license, keywords: words, mcpServers: { [shop]: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/server.js'] } } });
write(`${repo}/.agents/plugins/marketplace.json`, { name: shop, interface: { displayName: 'Everywhere Else' }, plugins: [{ name, source: { source: 'local', path: `./${name}` }, policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Games' }] });
write(`${plugin}/.codex-plugin/plugin.json`, { name, version, description, author, homepage: `${home}/tree/main/${name}`, repository: home, license, keywords: words, mcpServers: './codex-mcp.json', interface: { displayName: 'Everywhere Else mod maker', shortDescription: 'Make mods for the game by saying what you want', category: 'Games' } });
write(`${plugin}/codex-mcp.json`, { mcpServers: { [shop]: { command: 'node', args: ['./server.js'], cwd: '.' } } });
fs.copyFileSync('dist/server.js', `${plugin}/server.js`);
for (const file of ['README.md', 'LICENCES.txt']) if (fs.existsSync(file)) fs.copyFileSync(file, `${plugin}/${file}`);
if (fs.existsSync('icon.png')) fs.copyFileSync('icon.png', `${plugin}/.claude-plugin/icon.png`);
for (const part of ['src', 'test', 'build.mjs', 'pack.mjs', 'icon.mjs', 'package.json', 'package-lock.json', 'icon.png']) if (fs.existsSync(part)) fs.cpSync(part, `${plugin}/source/${part}`, { recursive: true, filter: at => !at.includes('private') });

const tools = [...fs.readFileSync('src/index.js', 'utf8').matchAll(/^\ttool\('(\w+)', '((?:[^'\\]|\\.)*)'/gm)].map(([, n, title]) => ({ name: n, description: title.replace(/\\'/g, "'") }));
write(`${app}/manifest.json`, { manifest_version: '0.3', name: 'everywhere-else-mod-maker', display_name: 'Everywhere Else mod maker', version, description, long_description: 'Say "make me a taco truck", and Claude builds the car, looks at pictures of it, mends it and puts it into your game. It makes cars, changes pictures and sounds, adds songs to the radio and tunes parts. It runs on your computer, writes only into your own mods, and never uploads anything. You need the game, installed with its launcher.',
	author, homepage: author.url, documentation: `${home}/tree/main/${name}`, support: 'https://discord.gg/a2hvjtYKxf', license, keywords: words, ...(fs.existsSync('icon.png') && { icon: 'icon.png' }),
	server: { type: 'node', entry_point: 'server.js', mcp_config: { command: 'node', args: ['${__dirname}/server.js'], env: {} } }, tools, compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=20' } } });
write(`${app}/package.json`, { name: 'everywhere-else-mod-maker', version, type: 'module', private: true });
fs.copyFileSync('dist/server.js', `${app}/server.js`);
for (const file of ['icon.png', 'LICENCES.txt']) if (fs.existsSync(file)) fs.copyFileSync(file, `${app}/${file}`);
const mcpb = (...a) => execFileSync('node_modules/.bin/mcpb', a, { stdio: 'inherit' });
mcpb('validate', `${app}/manifest.json`);
mcpb('pack', app, `${plugin}/everywhere-else-mod-maker.mcpb`);
