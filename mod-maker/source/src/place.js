// Where everything is on this computer: the game's folder with the mods, the installed game, and its own files to start from.
// This writes into folders of mods that the player made here, and into a folder of its own. Nothing else is ever changed, and nothing leaves the computer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { kind, readAbout, faultInMod, faultInFile, JSON_BYTES, FILE_BYTES } from './rules.js';

/** The first version of the game that knows mods. */
export const SINCE = '20270101-1430';
const env = process.env, home = os.homedir();
const DATA = env.EVERYWHERE_ELSE_DATA || { win32: env.APPDATA || path.join(home, 'AppData', 'Roaming'), darwin: path.join(home, 'Library', 'Application Support') }[process.platform] || env.XDG_DATA_HOME || path.join(home, '.local', 'share');
export const GAME = path.join(DATA, 'Everywhere Else'), MODS = path.join(GAME, 'mods'), LAUNCHER = path.join(DATA, 'Everywhere Else Launcher'), OWN = path.join(DATA, 'Everywhere Else Mod Maker');
/** What this program keeps in a mod's folder. The game and the launcher leave out whatever begins with a point. */
const MAKING = '.making';

export class Problem extends Error {}
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
const isFile = file => { try { return fs.statSync(file).isFile(); } catch { return false; } };
const isFolder = at => { try { return fs.lstatSync(at).isDirectory(); } catch { return false; } };

/** Writes a file so that it is either the old one or the whole new one. */
function store(file, data) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	try {
		fs.writeFileSync(file + '.new', data);
		for (let turn = 0; ; turn++) try { fs.renameSync(file + '.new', file); break; } catch (e) { if (turn > 4 || process.platform !== 'win32') throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120); }
	} catch (e) {
		fs.rmSync(file + '.new', { force: true });
		throw new Problem(`I can't write ${file} (${e.code}). Is the disk full, or is another program using the file?`);
	}
}

// ---------------------------------------------------------------- Mods

const known = () => { const list = readJson(path.join(MODS, 'list.json'))?.mods; return list && typeof list === 'object' ? list : {}; };
/** All folders with a mod in them: {id, mine, on, about, fault, files}. */
export function mods() {
	const list = known();
	return folders(MODS).filter(id => isFile(path.join(MODS, id, 'mod.json')) || !list[id]).filter(id => isFile(path.join(MODS, id, 'mod.json'))).map(id => {
		const note = list[id] ?? { mine: true };
		return { id, mine: note.mine === true, on: note.on !== false, shared: !!note.shared, maker: note.maker || '', ...look(id) };
	});
}
const folders = at => { try { return fs.readdirSync(at, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.')).map(e => e.name).sort(); } catch { return []; } };

/** The folder of a mod that the player made here, and of no other. */
export function mine(id) {
	if (typeof id !== 'string' || !folders(MODS).includes(id)) throw new Problem(`There is no mod "${id}" here. ${mods().filter(m => m.mine).length ? `The player's own mods: ${mods().filter(m => m.mine).map(m => m.id).join(', ')}.` : 'Start one with new_mod.'}`);
	const note = known()[id];
	if (note && note.mine !== true) throw new Problem(`"${id}" is somebody else's mod, from the marketplace. I only change mods that were made on this computer.`);
	return path.join(MODS, id);
}

/** What is in a mod: {about, fault, files: {path: bytes}, left}. */
export function look(id) {
	const folder = path.join(MODS, id), files = {}, left = [];
	const walk = (inner, deep) => {
		for (const e of fs.readdirSync(path.join(folder, inner), { withFileTypes: true })) {
			const at = inner ? `${inner}/${e.name}` : e.name;
			if (e.name.startsWith('.') || deep > 6 || Object.keys(files).length + left.length > 2000) continue;
			if (e.isDirectory()) walk(at, deep + 1);
			else if (e.isFile() && kind(at)) files[at] = fs.statSync(path.join(folder, at)).size;
			else left.push(at);
		}
	};
	walk('', 1);
	const said = files['mod.json'] > JSON_BYTES ? { fault: 'mod.json is too long.' } : readAbout(fs.readFileSync(path.join(folder, 'mod.json'), 'utf8').replace(/^\ufeff/, ''));
	return { about: said.about || {}, fault: said.fault || faultInMod(files, said.about), files, left };
}

export function begin(name, about) {
	let plain = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_/, '').slice(0, 30).replace(/_$/, '');
	if (plain.length < 2) plain = 'my_mod';
	let id = plain;
	for (let n = 2; fs.existsSync(path.join(MODS, id)) || /^[a-z0-9]{10}$/.test(id); n++) id = `${plain}_${n}`;		// ten letters alone could be one from the marketplace
	const said = { form: 1, name, about }, { fault } = readAbout(JSON.stringify(said));
	if (fault) throw new Problem(fault);
	for (const inner of ['cars', 'songs', 'game']) fs.mkdirSync(path.join(MODS, id, inner), { recursive: true });
	writeAbout(id, said);
	return id;
}

export const about = id => { const { about, fault } = readAbout(read(id, 'mod.json').toString('utf8').replace(/^\ufeff/, '')); if (!about) throw new Problem(`${fault} Mend the file by hand, or ask me to write it anew.`); return about; };
export function writeAbout(id, what) {
	const order = ['form', 'name', 'about', 'version', 'cars', 'songs', 'tune'], all = Object.fromEntries(Object.entries({ form: 1, ...what }).sort(([a], [b]) => order.indexOf(a) - order.indexOf(b))), text = JSON.stringify(all, null, '\t') + '\n', { fault } = readAbout(text);
	if (fault) throw new Problem(fault);
	write(id, 'mod.json', Buffer.from(text));
}

/** A path in a mod on this disk. No folder on the way may be a link to somewhere else. */
function inside(id, inner) {
	const folder = mine(id), parts = inner.split('/');
	if (parts.some(p => !p || p === '.' || p === '..' || /[\\:*?"<>|\0]/.test(p))) throw new Problem(`"${inner}" isn't a path in a mod.`);
	for (let i = 1; i <= parts.length; i++) { const at = path.join(folder, ...parts.slice(0, i)); try { if (fs.lstatSync(at).isSymbolicLink()) throw new Problem(`${at} is a link to another place, and I don't follow those.`); } catch (e) { if (e instanceof Problem) throw e; } }
	return path.join(folder, ...parts);
}
const before = inner => `${MAKING}/before/${inner}`;

/** Puts a file into a mod, if it's one that a mod can have and there is nothing wrong with it. What was there before is kept. */
export function write(id, inner, data) {
	if (!kind(inner)) throw new Problem(`${inner} isn't something a mod can have. Paths look like game/tex/course/tree.png, cars/my_car.glb, songs/My song.mp3 or cover.png, in small letters, digits and _.`);
	const fault = data.length > FILE_BYTES ? `${inner} would be ${(data.length / 1048576).toFixed(1)} MB, and 8 MB is the most.` : faultInFile(inner, data);
	if (fault) throw new Problem(fault);
	const at = inside(id, inner), old = isFile(at) ? fs.readFileSync(at) : null;
	if (old?.equals(data)) return false;
	if (old) store(inside(id, before(inner)), old); else fs.rmSync(inside(id, before(inner)), { force: true });
	store(at, data);
	return true;
}
/** Takes a file out, or puts back what was there before. */
export function drop(id, inner) {
	const at = inside(id, inner);
	if (!kind(inner) || inner === 'mod.json' || !isFile(at)) throw new Problem(`There is no ${inner} that could be taken out of this mod.`);
	store(inside(id, before(inner)), fs.readFileSync(at));
	fs.rmSync(at);
}
export function back(id, inner) {
	const at = inside(id, inner), old = inside(id, before(inner));
	if (!kind(inner) || !isFile(old)) return false;
	const was = fs.readFileSync(old);
	if (isFile(at)) store(old, fs.readFileSync(at)); else fs.rmSync(old);
	store(at, was);
	return true;
}
export function read(id, inner) {
	const at = inside(id, inner);
	if (!isFile(at)) throw new Problem(`There is no ${inner} in this mod.`);
	return fs.readFileSync(at);
}
export const has = (id, inner) => isFile(inside(id, inner));

/** Notes on how a car was put together, so that it can be changed later. */
export const notes = (id, car) => readJson(inside(id, `${MAKING}/${car}.json`));
export function keepNotes(id, car, what) {
	const at = inside(id, `${MAKING}/${car}.json`);
	if (isFile(at)) store(inside(id, before(`${car}.json`)), fs.readFileSync(at));
	store(at, Buffer.from(JSON.stringify(what, null, '\t')));
}
export function notesBack(id, car) {
	const at = inside(id, `${MAKING}/${car}.json`), old = inside(id, before(`${car}.json`));
	if (isFile(old) && isFile(at)) { const was = fs.readFileSync(old); store(old, fs.readFileSync(at)); store(at, was); }
}
/** A picture to look at, for AIs that can open files but don't get to see what a tool answers. */
export function preview(id, name, data) { const at = id ? inside(id, `${MAKING}/${name}`) : path.join(OWN, 'looked-at', name); store(at, data); return at; }

/** A picture or sound that the player has somewhere on this computer. */
export function fromDisk(file) {
	const at = path.resolve(file.replace(/^~(?=[/\\])/, home));
	if (!path.isAbsolute(file.replace(/^~(?=[/\\])/, home))) throw new Problem('Give the whole path of the file, from the top of the disk.');
	if (!/\.(png|jpe?g|glb|mp3|ogg|wav)$/i.test(at)) throw new Problem('I can take .png, .jpg, .glb, .mp3, .ogg and .wav files.');
	if (!isFile(at)) throw new Problem(`There is no file ${at}.`);
	if (fs.statSync(at).size > 64 * 1048576) throw new Problem(`${at} is too large.`);
	return fs.readFileSync(at);
}

// ---------------------------------------------------------------- The game

/** The installed game: {version, program, from} or nothing. */
export function game() {
	if (env.EVERYWHERE_ELSE_GAME) return isFile(env.EVERYWHERE_ELSE_GAME) ? { version: '', program: env.EVERYWHERE_ELSE_GAME, from: 'set by hand' } : null;
	const set = readJson(path.join(LAUNCHER, 'settings.json')) || {}, usual = process.platform === 'win32' ? path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Everywhere Else Launcher', 'games') : path.join(LAUNCHER, 'games');
	for (const edition of [...new Set(['standard', set.edition, 'old-pc'])].filter(e => typeof e === 'string' && /^[a-z0-9-]+$/.test(e))) for (const folder of [set.folder, usual].filter(Boolean)) {
		const here = readJson(path.join(folder, edition, 'installed.json')), program = here && typeof here.run === 'string' && path.join(folder, edition, 'game', here.run);
		if (program && isFile(program)) return { version: String(here.version), program, from: 'the launcher' };
	}
	return null;
}
export const knowsMods = g => !!g && (g.version === '' || g.version >= SINCE);
const NO_GAME = 'I can\'t find the game. It has to be installed with the launcher (https://blakelyn.itch.io/everywhere-else). If the player has it from elsewhere, set EVERYWHERE_ELSE_GAME to the path of its program.';
const OLD = g => `The installed game is version ${g.version}, which doesn't know mods yet. The player should open the launcher and let it update the game.`;
function needed() {
	const g = game();
	if (!g) throw new Problem(NO_GAME);
	if (!knowsMods(g)) throw new Problem(OLD(g));
	return g;
}
export const gameFault = () => { const g = game(); return !g ? NO_GAME : knowsMods(g) ? '' : OLD(g); };

/** Runs the game without a window until it ends, or for so many seconds at most. */
function run(program, args, seconds, more = {}) {
	return new Promise(done => {
		let said = '';
		const p = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...(process.platform === 'win32' && { APPDATA: DATA }), ...env, ...more } }), clock = setTimeout(() => p.kill('SIGKILL'), seconds * 1000), hear = d => { said = (said + d).slice(-400000); };
		p.stdout.on('data', hear); p.stderr.on('data', hear);
		p.on('error', e => { clearTimeout(clock); done({ code: -1, said: String(e.message) }); });
		p.on('close', code => { clearTimeout(clock); done({ code: code ?? -1, said }); });
	});
}

let fetching = null;
/** The folder with the game's own files, which the installed game writes out by itself. It is done once for each version. */
export async function kit() {
	const g = needed(), to = path.join(OWN, 'game-files', g.version || `of-${fs.statSync(g.program).mtimeMs.toFixed(0)}`);
	if (isFile(path.join(to, 'READ ME.txt'))) return to;
	fetching ??= (async () => {
		const at = `${to}-coming`;
		fs.rmSync(at, { recursive: true, force: true });
		fs.mkdirSync(at, { recursive: true });
		const { code, said } = await run(g.program, ['--headless', '--', '--mod-kit', at], 400);
		if (code !== 0 || !isFile(path.join(at, 'READ ME.txt'))) throw new Problem(`The game couldn't write its files out. ${/mod kit: -1/.test(said) ? 'Is there enough room on the disk?' : 'Is it up to date, and does it start at all?'}`);
		for (const old of folders(path.dirname(to))) if (path.join(path.dirname(to), old) !== at) fs.rmSync(path.join(path.dirname(to), old), { recursive: true, force: true });
		fs.renameSync(at, to);
		return to;
	})().finally(() => { fetching = null; });
	return fetching;
}
export const kitThere = () => { const g = game(), at = g && path.join(OWN, 'game-files', g.version || `of-${fs.statSync(g.program).mtimeMs.toFixed(0)}`); return at && isFile(path.join(at, 'READ ME.txt')) ? at : null; };
/** The paths of all files of the game. */
export function kitFiles(folder) {
	const all = [], walk = inner => { for (const e of fs.readdirSync(path.join(folder, inner), { withFileTypes: true })) e.isDirectory() ? walk(inner ? `${inner}/${e.name}` : e.name) : inner && all.push(`${inner}/${e.name}`); };
	walk('');
	return all.sort();
}

/** What the game itself says to a mod: it is started without a window, with this mod alone and a folder of its own, so that the player's saves are left alone. */
export async function trial(id) {
	const g = needed(), room = path.join(OWN, 'trial'), to = path.join(room, 'Everywhere Else', 'mods', id), { files } = look(id);
	fs.rmSync(room, { recursive: true, force: true });
	for (const inner of Object.keys(files)) { const at = path.join(to, ...inner.split('/')); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.copyFileSync(inside(id, inner), at); }
	// The game looks for its folder where the system says: each system says it in its own way. On a Mac that is below HOME.
	const more = process.platform === 'win32' ? { APPDATA: room } : process.platform === 'darwin' ? { HOME: path.join(room, 'home') } : { XDG_DATA_HOME: room };
	if (process.platform === 'darwin') { const real = path.join(room, 'home', 'Library', 'Application Support'); fs.mkdirSync(real, { recursive: true }); fs.renameSync(path.join(room, 'Everywhere Else'), path.join(real, 'Everywhere Else')); }
	const { code, said } = await run(g.program, ['--headless', '--quit-after', '400'], 120, more);
	fs.rmSync(room, { recursive: true, force: true });
	return { came_up: code === 0, faults: faults(said) };
}
const faults = text => [...new Set([...text.matchAll(/^mod (.+?): (.+)$/gm)].filter(m => m[1] !== 'kit').map(m => `${m[1]}: ${m[2]}`.trim()))];
/** What the game said when the player last started it: {when, faults, fell}. */
export function lastStart() {
	const log = path.join(GAME, 'logs', 'godot.log');
	try { return { when: fs.statSync(log).mtime, faults: faults(fs.readFileSync(log, 'utf8')), fell: isFile(path.join(MODS, 'trying')) }; } catch { return null; }
}
