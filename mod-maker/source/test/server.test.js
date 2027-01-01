// The finished program, as an AI's app runs it, with a folder of its own and a pretend game.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { encodePng } from '../src/png.js';
import { canvas, draw } from '../src/paint.js';
import { wav, mix } from '../src/sound.js';
import { EXAMPLE } from '../src/guide.js';

const room = fs.mkdtempSync(path.join(os.tmpdir(), 'mods-')), home = path.join(room, 'Everywhere Else', 'mods'), game = path.join(room, 'game.mjs');
fs.writeFileSync(game, `#!/usr/bin/env node
import fs from 'node:fs'; import path from 'node:path';
const at = process.argv.indexOf('--mod-kit');
if (at > 0) { const to = process.argv[at + 1]; fs.cpSync(${JSON.stringify(path.join(room, 'kit'))}, to, { recursive: true }); console.log('mod kit: 3 files'); }
else { const mods = path.join(process.env.XDG_DATA_HOME || '', 'Everywhere Else', 'mods'); for (const id of fs.readdirSync(mods)) if (fs.existsSync(path.join(mods, id, 'game/tex/wrong.png'))) console.log('mod ' + id + ': The game has no tex/wrong.png.'); fs.writeFileSync(${JSON.stringify(path.join(room, 'ran'))}, mods); }
`, { mode: 0o755 });
const green = canvas(16, 16); draw(green, [{ draw: 'box', at: [8, 8], size: [10, 10], color: '#30a030' }]);
for (const [at, data] of [['READ ME.txt', 'x'], ['game/tex/course/tree.png', encodePng(green)], ['game/sound/horn_0.wav', wav(mix([{ wave: 'sine' }], { long: 0.3 }), 22050)]]) { fs.mkdirSync(path.dirname(path.join(room, 'kit', at)), { recursive: true }); fs.writeFileSync(path.join(room, 'kit', at), data); }
fs.mkdirSync(path.join(home, 'abcdefghij'), { recursive: true });
fs.writeFileSync(path.join(home, 'abcdefghij', 'mod.json'), '{"name":"Not mine","tune":{"horns":{"0":{"price":1}}}}');
fs.writeFileSync(path.join(home, 'list.json'), '{"mods":{"abcdefghij":{"on":true,"n":1,"name":"Not mine","maker":"Somebody"}}}');

const client = new Client({ name: 'test', version: '1' });
await client.connect(new StdioClientTransport({ command: 'node', args: [new URL('../dist/server.js', import.meta.url).pathname], env: { ...process.env, EVERYWHERE_ELSE_DATA: room, EVERYWHERE_ELSE_GAME: game } }));
const call = async (name, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { bad: !!r.isError, text: r.content.filter(c => c.type === 'text').map(c => c.text).join('\n'), pictures: r.content.filter(c => c.type === 'image').length }; };
const good = async (name, args) => { const r = await call(name, args); assert.ok(!r.bad, r.text); return r; }, bad = async (name, args, why) => { const r = await call(name, args); assert.ok(r.bad, `${name} should have failed: ${r.text}`); assert.match(r.text, why); };
const mod = 'my_first_mod', there = at => fs.existsSync(path.join(home, mod, at));
test.after(async () => { await client.close(); fs.rmSync(room, { recursive: true, force: true }); });

test('what the apps are told fits into what they read', async () => {
	assert.ok(client.getInstructions().length < 2000);
	for (const t of (await client.listTools()).tools) assert.ok(t.description.length < 1500, t.name);
	for (const topic of ['start', 'car', 'pictures', 'sounds', 'tuning', 'share']) assert.ok((await good('how_to', { topic })).text.length > 800);
});
test('a mod from nothing to the check', async () => {
	assert.match((await good('my_mods')).text, /no mods of their own.*\n.*Not mine/s);
	assert.match((await good('new_mod', { name: 'My first mod!' })).text, /"my_first_mod"/);
	assert.match((await good('check_mod', { mod })).text, /nothing in this mod yet/);
	const made = await good('build_car', { mod, ...EXAMPLE });
	assert.equal(made.pictures, 1);
	assert.ok(['cars/taco_truck.glb', 'cars/taco_truck_decals.png', 'cars/taco_truck_lamps.png', '.making/taco_truck.json'].every(there));
	assert.match((await good('recolor_pictures', { mod, pictures: ['game/tex/*/tree*.png'], set_hue: 330 })).text, /1 picture is/);
	await good('draw_picture', { mod, picture: 'cover.png', draw: [{ draw: 'picture', path: 'car:taco_truck/tail', at: [320, 180], size: [500, 300] }] });
	assert.match((await good('make_sound', { mod, sound: 'game/sound/horn_0.wav', long: 0.5, layers: [{ wave: 'pulse', tone: 'C5' }] })).text, /goes round/);
	await good('set_mod', { mod, set: { about: 'Words', tune: { engines: { 1: { force: 2500 } } } } });
	assert.match((await good('check_mod', { mod })).text, /as it should be: cars, looks, sounds, tuning.*nothing to complain/s);
	assert.ok(fs.readFileSync(path.join(room, 'ran'), 'utf8').startsWith(path.join(room, 'Everywhere Else Mod Maker', 'trial')));
	assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, 'list.json'), 'utf8')).mods.abcdefghij.n, 1);
});
test('changing a car leaves the rest of it', async () => {
	assert.doesNotMatch((await good('build_car', { mod, car: 'taco_truck', shapes: [{ name: 'flag', shape: 'box', at: [0.5, 1.9, -0.6], size: [0.02, 0.5, 0.02], color: 'red' }], remove: ['tomatoes'] })).text, /tomatoes/);
	const all = JSON.parse(fs.readFileSync(path.join(home, mod, '.making/taco_truck.json'), 'utf8'));
	assert.ok(all.shapes.some(s => s.name === 'flag') && all.shapes.some(s => s.name === 'body') && all.decals.length);
	assert.equal(JSON.parse(fs.readFileSync(path.join(home, mod, 'mod.json'), 'utf8')).cars.taco_truck.name, 'Taco Truck');
	await good('remove_file', { mod, file: 'cars/taco_truck.glb', put_back: true });
	assert.ok(JSON.parse(fs.readFileSync(path.join(home, mod, '.making/taco_truck.json'), 'utf8')).shapes.some(s => s.name === 'tomatoes'));
});
test('taking out and putting back', async () => {
	await good('remove_file', { mod, file: 'cars/taco_truck.glb' });
	assert.ok(!there('cars/taco_truck.glb') && !there('cars/taco_truck_decals.png'));
	assert.match((await good('check_mod', { mod })).text, /as it should be/);
	await good('remove_file', { mod, file: 'cars/taco_truck.glb', put_back: true });
	assert.ok(there('cars/taco_truck.glb') && there('cars/taco_truck_lamps.png'));
});
test('files of the player', async () => {
	const song = path.join(room, 'song.mp3'), note = path.join(room, 'secret.txt'), face = path.join(room, 'face.png');
	fs.writeFileSync(song, Buffer.concat([Buffer.from('ID3'), Buffer.alloc(100)])); fs.writeFileSync(note, 'x'); fs.writeFileSync(face, encodePng(green));
	await good('add_file', { mod, file: song, to: 'songs/My song.mp3', title: 'Mine' });
	assert.equal(JSON.parse(fs.readFileSync(path.join(home, mod, 'mod.json'), 'utf8')).songs['My song.mp3'], 'Mine');
	await good('add_file', { mod, file: face, to: 'game/tex/course/tree.png' });
	await bad('add_file', { mod, file: note, to: 'songs/My song.mp3' }, /I can take/);
	await bad('add_file', { mod, file: face, to: 'cars/car.glb' }, /GLB/);
	await bad('add_file', { mod, file: face, to: 'run.gd' }, /isn't a place/);
	await good('remove_file', { mod, file: 'songs/My song.mp3' });
});
test('it stays inside the player\'s own mods', async () => {
	await bad('set_mod', { mod: 'abcdefghij', set: { about: 'x' } }, /somebody else's/);
	await bad('remove_file', { mod: 'abcdefghij', file: 'mod.json' }, /somebody else's/);
	for (const id of ['..', '../mods/my_first_mod', '', '.', 'nothing']) await bad('set_mod', { mod: id, set: { about: 'x' } }, /no mod/);
	for (const at of ['../../save.json', 'game/../../x.png', '/etc/passwd', 'game/tex/../../../x.png', 'C:\\x.png']) { await bad('draw_picture', { mod, picture: at }, /isn't a picture/); await bad('see_pictures', { mod, pictures: [at] }, /isn't a path|Neither/); }
	fs.mkdirSync(path.join(room, 'away')); fs.symlinkSync(path.join(room, 'away'), path.join(home, mod, 'game', 'ui'));
	await bad('draw_picture', { mod, picture: 'game/ui/x.png' }, /link/);
	assert.deepEqual(fs.readdirSync(path.join(room, 'away')), []);
	fs.rmSync(path.join(home, mod, 'game', 'ui'));
	await bad('remove_file', { mod, file: 'mod.json' }, /no mod.json that could/);
});
test('wrong words and wrong files are explained', async () => {
	await bad('set_mod', { mod, set: { cars: { taco_truck: { name: 'A name that is much too long' } } } }, /18 letters/);
	await bad('set_mod', { mod, set: { tune: { engines: { 1: { force: 99999999 } } } } }, /force/);
	await bad('draw_picture', { mod, picture: 'game/tex/course/tree.png', from: 'game/tex/course/tre.png' }, /Did you mean: game\/tex\/course\/tree.png/);
	await good('draw_picture', { mod, picture: 'game/tex/wrong.png', size: [8, 8], draw: [{ draw: 'gradient', color: 'red' }] });
	assert.match((await good('check_mod', { mod })).text, /The game has no tex\/wrong.png/);
});
