// A helper for the player's own AI (Claude, Codex or any other that speaks MCP): it makes mods for Everywhere Else on the player's computer.
// It runs there and talks to nobody but the AI that started it. It writes data only, never programs, and only into mods that were made here.
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod';
import * as place from './place.js';
import { kind, faultInFile, readAbout, sorts } from './rules.js';
import { buildCar } from './car.js';
import { readGlb, bounds, heights } from './glb.js';
import { shoot, shootAll, VIEWS } from './look.js';
import { canvas, copy, colour, draw, adjust, resized, sheet, box } from './paint.js';
import { encodePng, encodeJpg, decodePicture } from './png.js';
import { mix, wav, readWav, shape } from './sound.js';
import { INSTRUCTIONS, TOPICS } from './guide.js';
import PARTS from './parts.json' with { type: 'json' };
import about from '../package.json' with { type: 'json' };

const { Problem } = place;
const GOES_ROUND = /^(horn_(0|1|2|5|9|11|16)|engine_.*|voice_(?!.*lift).*|skid|gravel|rumble|wet|fuel|lift|rev|tow|wind_gust|river_rush|wheel_turns)$/;
const MAX_LOOK = 24;

// ---------------------------------------------------------------- What the tools share

const say = (...parts) => ({ content: parts.flat(Infinity).filter(Boolean).map(p => typeof p === 'string' ? { type: 'text', text: p } : p) });
/** A picture for the AI, and a file of it for an AI that is only shown text. */
function show(picture, mod, name) {
	const data = encodeJpg(picture, 86), at = place.preview(mod, `look/${name}.jpg`, data);
	return [{ type: 'image', data: data.toString('base64'), mimeType: 'image/jpeg' }, `(If you can't see the picture: ${at})`];
}
const tool = (name, title, description, inputSchema, work, hints = {}) => server => server.registerTool(name, { title, description, inputSchema: z.object(inputSchema).strict(), annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false, ...hints } }, async args => {
	try { return say(await work(args)); } catch (e) {
		if (!(e instanceof Problem) && process.env.EVERYWHERE_ELSE_DEBUG) console.error(e);
		return { ...say(e.message), isError: true };
	}
});
const LOOKS = { readOnlyHint: true };
const carName = z.string().regex(/^[a-z0-9_]{1,24}$/, 'small letters, digits and _, at most 24').describe('The name of its files: small letters, digits and _');
const mod = z.string().describe('The id of the mod, from my_mods or new_mod');
const view = z.union([z.enum(Object.keys(VIEWS)), z.tuple([z.number(), z.number()])]);
const op = z.looseObject({ draw: z.string() });

const clean = inner => String(inner).replace(/\\/g, '/').replace(/^\.?\//, '');
/** A file of a mod, or else of the game. */
async function fetch(id, inner, original = false) {
	const at = clean(inner);
	if (at.split('/').includes('..')) throw new Problem(`"${inner}" isn't a path in a mod or in the game.`);
	if (!original && id && kind(at) && place.has(id, at)) return { data: place.read(id, at), from: 'mod' };
	const kit = await place.kit(), file = path.join(kit, ...at.split('/'));
	if (!place.kitFiles(kit).includes(at)) {
		const near = place.kitFiles(kit).filter(f => f.includes(path.posix.basename(at).replace(/\.\w+$/, '').slice(0, 5)) && path.extname(f) === path.extname(at)).slice(0, 8);
		throw new Problem(`Neither the mod nor the game has ${at}.${near.length ? ` Did you mean: ${near.join(', ')}?` : ' game_files finds names.'}`);
	}
	return { data: (await import('node:fs')).readFileSync(file), from: 'game' };
}
const open = data => { const p = decodePicture(data); if (!p) throw new Problem('I can\'t read that picture. PNG and JPG work.'); return p; };

/** A finished car: one of a mod, or one of the game's. */
async function carOf(id, name) {
	const own = id && place.has(id, `cars/${name}.glb`), said = own ? place.about(id).cars?.[name] || {} : {}, get = async inner => own ? (place.has(id, inner) ? place.read(id, inner) : null) : fetch(null, inner).then(f => f.data, () => null);
	const glb = own ? place.read(id, `cars/${name}.glb`) : (await fetch(null, `cars/${name}.glb`)).data, [decals, lamps] = await Promise.all([get(`cars/${name}_decals.png`), get(`cars/${name}_lamps.png`)]), heaps = readGlb(glb, said);
	return { own, said, heaps, decals: decals ? open(decals) : heaps.find(h => h.look === 'paint' && h.picture)?.picture || null, lamps: lamps && open(lamps), paint: said.paint, under: said.under, split: said.split };
}

/** Everything that drawings may ask for is fetched before anything is drawn, because drawing can't wait. */
async function opener(id, lists) {
	const found = new Map(), seek = async what => {
		if (!what || typeof what !== 'object') return;
		if (Array.isArray(what)) { for (const w of what) await seek(w); return; }
		if (what.draw === 'picture' && typeof what.path === 'string' && !found.has(what.path)) {
			const car = /^car:([a-z0-9_]+)(?:\/([\w-]+(?:,-?\d+)?))?(\/night)?$/.exec(what.path);
			if (car) {
				const angle = /^-?\d+,-?\d+$/.test(car[2] || '') ? car[2].split(',').map(Number) : car[2] || 'front_left';
				if (!Array.isArray(angle) && !VIEWS[angle]) throw new Problem(`A car can be seen from: ${Object.keys(VIEWS).join(', ')}, or from angles like car:${car[1]}/215,14.`);
				found.set(what.path, trimmed(shoot(await carOf(id, car[1]), { view: angle, w: 900, h: 675, clear: true, night: !!car[3] })));
			} else found.set(what.path, open(/^([/~]|[A-Za-z]:[\\/])/.test(what.path) ? place.fromDisk(what.path) : (await fetch(id, what.path)).data));
		}
		for (const key of ['draw', 'shapes', 'decals']) if (Array.isArray(what[key])) await seek(what[key]);
	};
	await seek(lists);
	return at => found.get(at) || (() => { throw new Problem(`I didn't find ${at}.`); })();
}
/** Without the empty space around it. */
function trimmed(p) {
	let [x0, y0, x1, y1] = [p.w, p.h, 0, 0];
	for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.data[(y * p.w + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
	if (x1 <= x0) return p;
	const made = canvas(x1 - x0, y1 - y0);
	for (let y = y0; y < y1; y++) made.data.set(p.data.subarray((y * p.w + x0) * 4, (y * p.w + x1) * 4), (y - y0) * made.w * 4);
	return made;
}
const size = n => n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`;
const metres = heaps => { const { least, most } = bounds(heaps); return `${(most[0] - least[0]).toFixed(2)} m wide, ${most[1].toFixed(2)} m high, ${(most[2] - least[2]).toFixed(2)} m long`; };
const tall = heaps => `Height along its middle, from front to back ([ahead, up]): ${JSON.stringify(heights(heaps))}`;
/** Names with * in them, as a test for paths. */
const like = pattern => new RegExp(`^${clean(pattern).split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);
const again = 'The game reads mods when it starts, so a running game has to be started again.';

// ---------------------------------------------------------------- The tools

const TOOLS = [
	tool('how_to', 'Read how it\'s done', 'Explains how mods are made here. Read "start" first, and the topic before you begin with it: "car" before the first build_car (it has all shapes and a whole example), "pictures", "sounds", "tuning", and "share" when the player wants others to have the mod.',
		{ topic: z.enum(Object.keys(TOPICS)) }, ({ topic }) => TOPICS[topic], LOOKS),

	tool('my_mods', 'See the mods', 'Shows the mods on this computer, what is in one of them, and whether the game is installed. Begin with this.',
		{ mod: mod.optional() }, ({ mod: id }) => {
			const wrong = place.gameFault(), all = place.mods();
			if (id) {
				place.mine(id);
				const m = all.find(a => a.id === id);
				if (!m) throw new Problem(`There is no mod.json in "${id}".`);
				return [`${id}, in ${path.join(place.MODS, id)}\nmod.json: ${JSON.stringify(m.about, null, 1)}\nFiles:\n${Object.entries(m.files).map(([f, n]) => `  ${f} (${size(n)})`).join('\n')}`, m.left.length ? `Not part of the mod, because no mod can have them: ${m.left.slice(0, 20).join(', ')}` : '', m.fault ? `Wrong with it: ${m.fault}` : ''];
			}
			const line = m => `  ${m.id}: "${m.about.name ?? '?'}"${m.on ? '' : ', turned off in the launcher'}${m.shared ? ', shared' : ''}; ${sorts(Object.keys(m.files), m.about).join(', ') || 'empty'}${m.fault ? `. ${m.fault}` : ''}`, own = all.filter(m => m.mine), others = all.filter(m => !m.mine);
			return [own.length ? `The player's own mods, in ${place.MODS}:\n${own.map(line).join('\n')}` : 'The player has no mods of their own yet. Start one with new_mod.', others.length ? `From the marketplace, and not to be changed: ${others.map(m => `"${m.about.name ?? m.id}"`).join(', ')}` : '', wrong || 'The game is installed and knows mods.'];
		}, LOOKS),

	tool('new_mod', 'Start a mod', 'Starts a new mod: a folder in the game\'s own folder. It is on at once. Put things that belong to one idea into one mod, and use the mod that is there already if the player goes on with it.',
		{ name: z.string().min(1).max(40).describe('What players see, up to 40 letters'), about: z.string().max(1200).default('').describe('What it is, in a few plain words. Can be changed later') }, ({ name, about: words }) => {
			const id = place.begin(name.trim(), words.trim());
			return [`"${name}" is there, and its id is "${id}". Its folder: ${path.join(place.MODS, id)}`, place.gameFault()];
		}),

	tool('set_mod', 'Change a mod\'s words and numbers', 'Changes what mod.json says: name, about, version, words and colours of cars, titles of songs, and the numbers of parts ("tune", see how_to "tuning"). Give only what is to change. null takes something out.',
		{ mod, set: z.looseObject({ name: z.string().nullish(), about: z.string().nullish(), version: z.string().nullish(), cars: z.record(z.string(), z.any()).nullish(), songs: z.record(z.string(), z.any()).nullish(), tune: z.record(z.string(), z.any()).nullish() }).describe('For example {"cars": {"taco_truck": {"paint": "#2f9e6e"}}, "tune": {"engines": {"1": {"force": 2500}}}}') }, ({ mod: id, set }) => {
			const is = w => w && typeof w === 'object' && !Array.isArray(w), merge = (to, by) => { const made = { ...to }; for (const [k, v] of Object.entries(by)) { if (k === '__proto__') continue; if (v === null) delete made[k]; else if (is(v)) { made[k] = merge(is(made[k]) ? made[k] : {}, v); if (!Object.keys(made[k]).length) delete made[k]; } else made[k] = v; } return made; };
			place.mine(id);
			const made = merge(place.about(id), set), notes = [];
			for (const [list, parts] of Object.entries(made.tune || {})) for (const n of Object.keys(parts)) if (PARTS[list] && !PARTS[list].some(p => String(p.id) === n)) notes.push(`I don't know ${list} ${n}. "parts" has those of the shops; check with check_mod and in_game whether the game has it.`);
			place.writeAbout(id, made);
			return [`mod.json now says:\n${JSON.stringify(place.about(id), null, 1)}`, ...notes, again];
		}),

	tool('build_car', 'Build a car', 'Builds a new car out of simple shapes and decals, or changes one that was built here, puts it into the mod and shows it from four sides. Read how_to "car" before the first one. Start with a "body" and a "cabin", add what makes it special, look at the pictures, and call it again with only what should be different. With "base" it puts your shapes and decals on one of the game\'s own cars.',
		{
			mod, car: carName,
			name: z.string().min(1).max(18).optional().describe('In the parts list, up to 18 letters'), note: z.array(z.string().max(26)).max(2).optional().describe('Two short lines in the parts list, up to 26 letters each'),
			paint: z.string().optional().describe('The first colour, like "#f2b21c". The player can change it'), under: z.string().optional().describe('The second colour'),
			split: z.union([z.tuple([z.number(), z.number()]), z.null()]).optional().describe('[height, slope]: below this height the paint is in the second colour. null for none'),
			shapes: z.array(z.looseObject({ shape: z.string() })).max(300).optional().describe('New shapes, or other ones for those with the same name'),
			remove: z.array(z.string()).optional().describe('Names of shapes to take out'),
			decals: z.array(op).max(300).optional().describe('All decals. They take the place of the ones before'),
			base: z.string().nullish().describe('One of the game\'s cars to build on, like "coupe", or null for none'),
			sharpness: z.number().min(40).max(300).optional().describe('Pixels of the decals for each metre, 110 unless told otherwise'),
			start_over: z.boolean().default(false).describe('Forget the shapes and decals that were there'),
			views: z.array(view).min(1).max(6).optional(), night: z.boolean().optional(),
		}, async ({ mod: id, car, name, note, paint, under, split, shapes, remove, decals, base, sharpness, start_over, views, night }) => {
			place.mine(id);
			const was = place.notes(id, car), there = place.has(id, `cars/${car}.glb`), notes = [];
			if (there && !was && !start_over) throw new Problem(`The mod has a car "${car}" that wasn't built here. Use another name, or start_over if it should be replaced.`);
			const old = start_over || !was ? { shapes: [], decals: [] } : was, made = { shapes: [...old.shapes], decals: decals ?? old.decals, sharpness: sharpness ?? old.sharpness, base: base === undefined ? old.base : base || undefined };
			for (const gone of remove || []) { const n = made.shapes.length; made.shapes = made.shapes.filter(s => s.name !== gone); if (made.shapes.length === n) notes.push(`There was no shape called "${gone}".`); }
			for (const s of shapes || []) { const at = s.name ? made.shapes.findIndex(o => o.name === s.name) : -1; if (at >= 0) made.shapes[at] = s; else made.shapes.push(s); }
			for (const c of [paint, under]) if (c) colour(c);
			const hex = c => '#' + colour(c).slice(0, 3).map(n => n.toString(16).padStart(2, '0')).join(''), all = place.about(id), said = { ...(all.cars?.[car] || {}) };
			if (name) said.name = name; if (note) said.note = note; if (paint) said.paint = hex(paint); if (under) said.under = hex(under); if (split === null) delete said.split; else if (split) said.split = split;
			said.name ??= car.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).slice(0, 18); said.paint ??= '#1f62e0';
			for (const key of ['size', 'turn', 'up', 'looks']) delete said[key];		// what is built here stands right already
			const { fault } = readAbout(JSON.stringify({ ...all, cars: { ...all.cars, [car]: said } }));
			if (fault) throw new Problem(fault);
			if (made.base === car && !there) throw new Problem('A car can\'t be built on itself.');
			const under_it = made.base ? await carOf(null, made.base) : undefined, done = buildCar(made, said.name, await opener(id, [made.shapes, made.decals]), under_it);
			for (const [inner, data] of [[`cars/${car}.glb`, done.glb], [`cars/${car}_decals.png`, encodePng(done.decals)], [`cars/${car}_lamps.png`, encodePng(done.lamps)]]) { const wrong = faultInFile(inner, data); if (wrong) throw new Problem(wrong); place.write(id, inner, data); }
			place.writeAbout(id, { ...all, cars: { ...all.cars, [car]: said } });
			place.keepNotes(id, car, made);
			if (place.has(id, `cars/${car}_icon.png`)) place.drop(id, `cars/${car}_icon.png`);		// it showed the old one; the game takes a new one by itself
			const ready = { heaps: readGlb(done.glb), decals: done.decals, lamps: done.lamps, ...said };
			return [`${said.name} is in the mod: ${done.triangles} triangles, ${metres(ready.heaps)}.`, ...[...notes, ...done.notes].map(n => `Look at this: ${n}`), made.shapes.length ? `Shapes: ${made.shapes.map((s, i) => s.name || `(${i + 1}: ${s.shape}, no name)`).join(', ')}` : '', tall(ready.heaps), show(shootAll(ready, views || ['front', 'back', 'left', 'top'], { night }), id, car), again];
		}),

	tool('see_car', 'Look at a car', 'Shows a car of the mod, or one of the game\'s own (without "mod"), from any side, by day or by night. Good for a close look, and for choosing one of the game\'s cars to build on.',
		{ mod: mod.optional(), car: z.string().regex(/^[a-z0-9_]{1,60}$/), views: z.array(view).min(1).max(6).default(['front', 'back', 'left', 'top']).describe('Names, or [round it, up] in degrees: 0 is from behind, 90 from its right, 180 from the front'), night: z.boolean().default(false), close: z.number().min(0.5).max(4).default(1).describe('2 is twice as close'), paint: z.string().optional().describe('Try another colour. Nothing is changed') },
		async ({ mod: id, car, views, night, close, paint }) => {
			if (id) place.mine(id);
			const c = await carOf(id, car);
			if (paint) c.paint = paint;
			return [`${c.said.name || car}${c.own ? '' : ', one of the game\'s cars'}: ${metres(c.heaps)}, ${c.heaps.reduce((n, h) => n + h.corners.length / 3, 0)} triangles. Materials: ${c.heaps.map(h => h.look || h.name || 'no name').join(', ')}`, tall(c.heaps), show(shootAll(c, views, { night, close }), id, `${car}-look`)];
		}, LOOKS),

	tool('game_files', 'Find the game\'s own files', 'Finds pictures, sounds, songs and cars of the game that a mod can replace or start from. The installed game writes them out the first time, which takes up to two minutes.',
		{ find: z.string().default('').describe('A part of the name, like "tree" or "horn". Words with a space between them must all be in it'), kind: z.enum(['pictures', 'sounds', 'music', 'cars', 'all']).default('all') }, async ({ find, kind: what }) => {
			const kit = await place.kit(), ends = { pictures: /^game\/.*\.png$/, sounds: /\.wav$/, music: /\.mp3$/, cars: /^cars\/.*\.glb$/, all: /^(game|cars)\/.*(?<!_decals|_lamps)\.\w+$/ }[what], words_ = find.toLowerCase().split(/\s+/).filter(Boolean), all = place.kitFiles(kit).filter(f => ends.test(f) && words_.every(w => f.includes(w)));
			if (!all.length) return `Nothing of the game has "${find}" in its name. Try a shorter or another word, or an empty one for the folders.`;
			if (all.length > 150) { const many = {}; for (const f of all) { const at = f.slice(0, f.lastIndexOf('/')); (many[at] ??= []).push(f.slice(at.length + 1).replace(/\.\w+$/, '')); } return `${all.length} files. Ask for a part of a name to see the whole paths.\n${Object.entries(many).map(([at, names]) => `${at}/ (${names.length}): ${names.slice(0, 60).join(' ')}${names.length > 60 ? ' ...' : ''}`).join('\n')}`; }
			return `${all.join('\n')}\n\n${what === 'sounds' ? '' : 'see_pictures shows pictures, and see_car shows cars. '}They belong to the game: use them in mods for it, and nowhere else.`;
		}, LOOKS),

	tool('see_pictures', 'Look at pictures', `Shows pictures of the mod or the game, up to ${MAX_LOOK} on one sheet, with their sizes. * stands for anything: "game/tex/world/autumn*.png". Where nothing is, the ground is chequered.`,
		{ mod: mod.optional(), pictures: z.array(z.string()).min(1).max(MAX_LOOK), original: z.boolean().default(false).describe('The game\'s own, also where the mod has another one') }, async ({ mod: id, pictures, original }) => {
			if (id) place.mine(id);
			const found = await named(id, pictures);
			const list = [];
			for (const at of found.slice(0, MAX_LOOK)) { const { data, from } = await fetch(id, at, original), p = open(data); list.push({ picture: p, name: `${path.posix.basename(at, '.png')} ${p.w}x${p.h}`, at, from }); }
			const one = list.length === 1;
			return [list.map(l => `${l.at}: ${l.picture.w} x ${l.picture.h}${l.from === 'mod' ? ', from the mod' : ''}`).join('\n'), found.length > MAX_LOOK ? `And ${found.length - MAX_LOOK} more.` : '', show(sheet(list, { side: one ? 512 : list.length > 9 ? 150 : 256 }), id, 'pictures')];
		}, LOOKS),

	tool('draw_picture', 'Draw a picture', 'Draws a picture of the mod: one that goes in place of the game\'s with the same path, the cover (cover.png), or a car\'s icon. It starts from nothing, from the picture that is there ("from"), or from a picture of the player\'s. Read how_to "pictures" first.',
		{
			mod, picture: z.string().describe('Where it goes: game/tex/..., game/ui/... or cover.png'), from: z.string().optional().describe('What to start from: a path in the mod or the game, or the whole path of a picture on this computer. "same" is the game\'s own one that it replaces'),
			size: z.tuple([z.number().int().min(1).max(2048), z.number().int().min(1).max(2048)]).optional().describe('In pixels. Otherwise as large as what it starts from or replaces, and 640 x 360 for the cover'),
			adjust: z.looseObject({}).optional().describe('Changes its colours first: see recolor_pictures'), draw: z.array(op).max(500).default([]), keep_shape: z.boolean().default(false).describe('Draw only where the picture wasn\'t transparent, for leaves, fences and signs'),
		}, async ({ mod: id, picture: to, from, size: wanted, adjust: by, draw: ops, keep_shape }) => {
			place.mine(id);
			const at = clean(to), cover = /^cover\.(png|jpg)$/.test(at);
			if (!['picture', 'cover'].includes(kind(at))) throw new Problem(`${to} isn't a picture that a mod can have. Use a path like game/tex/course/tree.png, or cover.png.`);
			if (/^cars\/.*_(decals|lamps)\.png$/.test(at) && place.notes(id, at.slice(5).replace(/_(decals|lamps)\.png$/, ''))) throw new Problem('build_car draws this picture itself. Use its "decals".');
			const same = at.startsWith('game/') ? await fetch(null, at, true).then(f => open(f.data), () => null) : null;
			if (from === 'same' && !same) throw new Problem(`The game has no ${at}, or keeps it to itself.`);
			let p = from === 'same' ? copy(same) : from ? open(/^([/~]|[A-Za-z]:[\\/])/.test(from) ? place.fromDisk(from) : (await fetch(id, from)).data) : null;
			const [w, h] = wanted || (p && !cover ? [p.w, p.h] : cover ? [640, 360] : same ? [same.w, same.h] : [256, 256]);
			if (p && (p.w !== w || p.h !== h)) p = cover && !wanted ? filling(p, w, h) : resized(p, w, h);
			p ??= canvas(w, h);
			if (by) p = adjust(p, by) || p;
			const notes = [], mask = keep_shape ? copy(p) : null, done = draw(p, ops, { open: await opener(id, [ops]), told: notes }) || p;
			if (mask) for (let i = 3; i < done.data.length; i += 4) done.data[i] = mask.data[i];
			if (cover) for (const other of ['cover.png', 'cover.jpg']) if (other !== at && place.has(id, other)) place.drop(id, other);
			place.write(id, at, at.endsWith('.jpg') ? encodeJpg(done, 90) : encodePng(done));
			const list = [{ picture: done, name: 'new' }, ...(same ? [{ picture: same, name: 'the game\'s' }] : [])];
			if (same && Math.abs(same.w / same.h - w / h) > 0.02) notes.push(`The game's is ${same.w} x ${same.h}, and yours has another form, so it will look stretched.`);
			if (at.startsWith('game/') && !same) notes.push(`The game doesn't seem to have a ${at}, so it may change nothing. game_files finds the right name.`);
			if (same && !holes(done) && holes(same)) notes.push('The game\'s has transparent places, and yours has none: there will be boxes around leaves or signs. Start from "same", or use keep_shape.');
			return [`${at} is in the mod, ${w} x ${h}.`, ...notes, show(cover && !wanted ? done : sheet(list, { side: same ? 300 : 560 }), id, 'picture'), again];
		}),

	tool('recolor_pictures', 'Change colours', 'Takes pictures of the game, or of the mod, changes their colours and puts them into the mod. * stands for anything, so a whole set goes at once: ["game/tex/world/autumn*.png"]. Shows before and after.',
		{
			mod, pictures: z.array(z.string()).min(1).max(60),
			hue: z.number().min(-360).max(360).optional().describe('Turns all colours by so many degrees'), set_hue: z.number().min(0).max(360).optional().describe('Gives them all this one: 0 red, 30 orange, 60 yellow, 120 green, 200 sky blue, 240 blue, 290 violet, 330 pink'),
			saturation: z.number().min(0).max(5).optional().describe('1 is as it was, 0 grey'), brightness: z.number().min(0).max(5).optional(), contrast: z.number().min(0).max(5).optional(), tint: z.string().optional().describe('A colour to lay over it'), tint_amount: z.number().min(0).max(1).optional(),
			only_hues: z.tuple([z.number(), z.number()]).optional().describe('Change only these colours, from and to in degrees. [60, 170] are the greens'), invert: z.boolean().optional(),
			from_original: z.boolean().default(true).describe('Start from the game\'s own, so that trying again doesn\'t pile up'),
		}, async ({ mod: id, pictures, from_original, ...by }) => {
			const grey = [];
			place.mine(id);
			const found = (await named(id, pictures)).filter(f => kind(f) === 'picture'), list = [];
			if (!found.length) throw new Problem('None of those is a picture.');
			for (const at of found) {
				const got = await fetch(id, at, from_original && at.startsWith('game/')).catch(() => fetch(id, at)), was = open(got.data), made = copy(was), p = adjust(made, by) || made;
				if (isGrey(was)) grey.push(at);
				place.write(id, at, encodePng(p));
				if (list.length < 16) list.push({ picture: was, name: path.posix.basename(at, '.png') }, { picture: p, name: 'new' });
			}
			return [`${found.length} ${found.length === 1 ? 'picture is' : 'pictures are'} in the mod:\n${found.join('\n')}`, grey.length ? `Without colours of their own, because the game gives them several: ${grey.join(', ')}. set_hue and only_hues do nothing to them. "tint" with a light colour does: it comes on top of the game's.` : '', show(sheet(list, { side: list.length > 8 ? 130 : 256, across: list.length > 8 ? 6 : 4 }), id, 'pictures'), again];
		}),

	tool('make_sound', 'Make a sound', 'Makes a sound out of tones and noise, and puts it in place of one of the game\'s, like the first horn: game/sound/horn_0.wav. Read how_to "sounds" first.',
		{ mod, sound: z.string().describe('Like game/sound/horn_0.wav'), long: z.number().min(0.03).max(20).describe('Seconds'), layers: z.array(z.looseObject({ wave: z.string() })).min(1).max(400), loop: z.boolean().optional().describe('It goes round for as long as it is needed. Known by itself for horns and engines'), loudest: z.number().min(0.05).max(1).default(0.85) }, async ({ mod: id, sound, long, layers, loop, loudest }) => {
			place.mine(id);
			const at = clean(sound), name = path.posix.basename(at, '.wav'), round = loop ?? GOES_ROUND.test(name);
			if (kind(at) !== 'sound') throw new Problem('A sound goes to a path like game/sound/horn_0.wav. game_files finds their names.');
			const kit = await place.kit(), there = place.kitFiles(kit).includes(at), samples = mix(layers, { long, loop: round, loudest });
			place.write(id, at, wav(samples, 44100, round));
			const was = there ? readWav((await fetch(null, at, true)).data) : null;
			return [`${at} is in the mod: ${(samples.length / 44100).toFixed(2)} s${round ? ', and goes round without a gap' : ''}.`, was ? `The game's own is ${was.long.toFixed(2)} s long.` : 'The game doesn\'t seem to have a sound with this name, so it may never be heard. game_files finds the right one.', show(shape(samples, 44100), id, 'sound'), again];
		}),

	tool('add_file', 'Put in a file of the player\'s', 'Puts a file from this computer into the mod, if the game can use it: a picture (.png, .jpg), a model (.glb), a recording (.wav) or a song (.mp3, .ogg). Only use files that the player named.',
		{ mod, file: z.string().describe('The whole path on this computer'), to: z.string().describe('Where it goes: songs/My song.mp3, cars/my_car.glb, game/tex/..., game/sound/..., cover.png'), title: z.string().max(60).optional().describe('For a song: its name on the radio') }, async ({ mod: id, file, to, title }) => {
			place.mine(id);
			const at = clean(to), what = kind(at), notes = [];
			if (!what || what === 'about') throw new Problem(`${to} isn't a place for a file in a mod. Songs go to songs/, cars to cars/NAME.glb, and what replaces something of the game to game/...`);
			let data = place.fromDisk(file);
			if (what === 'picture' || what === 'cover') {
				let p = open(data);
				if (what === 'cover') { p = filling(p, 640, 360); for (const other of ['cover.png', 'cover.jpg']) if (other !== at && place.has(id, other)) place.drop(id, other); } else if (Math.max(p.w, p.h) > 2048) { const k = 2048 / Math.max(p.w, p.h); p = resized(p, Math.max(1, Math.round(p.w * k)), Math.max(1, Math.round(p.h * k))); notes.push(`It was larger than a mod can have, so it's now ${p.w} x ${p.h}.`); }
				data = at.endsWith('.jpg') ? encodeJpg(p, 90) : encodePng(p);
				place.write(id, at, data);
				return [`${at} is in the mod.`, ...notes, show(sheet([{ picture: p, name: `${p.w}x${p.h}` }], { side: 480 }), id, 'picture'), again];
			}
			if (what === 'sound') {
				const w = data.toString('latin1', 0, 4) === 'RIFF' ? readWav(data) : null, name = path.posix.basename(at, '.wav');
				if (w && GOES_ROUND.test(name) && !w.loops) notes.push('The game plays this one round and round for as long as it lasts, and this recording doesn\'t say that it may. It is heard once each time. For a voice as a horn that is fine.');
				if (w && w.long > 20) notes.push(`It is ${Math.round(w.long)} s long, which is a lot for a sound.`);
			}
			place.write(id, at, data);
			if (what === 'song' && at.startsWith('songs/')) { const all = place.about(id), name = path.posix.basename(at); place.writeAbout(id, { ...all, songs: { ...all.songs, [name]: title || all.songs?.[name] || name.replace(/\.\w+$/, '').slice(0, 60) } }); notes.push('It plays on the radio station My Music. Only music that the player made, or that is free to share, may be in a mod that gets shared.'); }
			if (what === 'car') {
				const name = path.posix.basename(at, '.glb'), all = place.about(id);
				if (!all.cars?.[name]) place.writeAbout(id, { ...all, cars: { ...all.cars, [name]: { name: (title || name.replace(/_/g, ' ')).slice(0, 18), paint: '#1f62e0' } } });
				const c = await carOf(id, name);
				return [`${at} is in the mod: ${metres(c.heaps)}. Materials: ${c.heaps.map(h => `${h.name || 'no name'}${h.look ? ` (the game's ${h.look})` : ''}`).join(', ')}.`, 'A car is about 1.75 m wide and 3.1 m long, stands on the ground and looks away from you in the view "tail". If it doesn\'t, set_mod can change it: {"cars": {"' + name + '": {"size": 0.5, "turn": 180, "up": 0.1}}}. The game puts its own wheels on, so the model should have none.', show(shootAll(c), id, name), again];
			}
			return [`${at} is in the mod, ${size(data.length)}.`, ...notes, again];
		}),

	tool('remove_file', 'Take a file out', 'Takes a file out of the mod, or with put_back brings back the one that was there before the last change. A car goes with all that belongs to it.',
		{ mod, file: z.string().describe('Like game/sound/horn_0.wav or cars/taco_truck.glb'), put_back: z.boolean().default(false) }, ({ mod: id, file, put_back }) => {
			place.mine(id);
			const at = clean(file), car = /^cars\/([a-z0-9_]+?)(_decals|_lamps)?\.(glb|png)$/.exec(at)?.[1], all = place.about(id), group = car && (at.endsWith('.glb') || place.notes(id, car)) ? ['.glb', '_decals.png', '_lamps.png', '_icon.png'].map(e => `cars/${car}${e}`) : [at];
			if (put_back) {
				const done = group.filter(f => place.back(id, f));
				if (!done.length) throw new Problem(`There is no older ${at}.`);
				if (car) { place.notesBack(id, car); if (place.has(id, `cars/${car}.glb`) && !all.cars?.[car]) place.writeAbout(id, { ...all, cars: { ...all.cars, [car]: { name: car.replace(/_/g, ' ').slice(0, 18), paint: '#1f62e0' } } }); }
				return [`Put back: ${done.join(', ')}.`, again];
			}
			if (!place.has(id, at)) throw new Problem(`There is no ${at} in this mod.`);
			const gone = group.filter(f => place.has(id, f)), songs = { ...all.songs }, cars = { ...all.cars };
			for (const f of gone) place.drop(id, f);
			if (at.startsWith('songs/')) delete songs[at.slice(6)];
			if (car && at.endsWith('.glb')) delete cars[car];
			const { songs: _, cars: __, ...rest } = all;
			place.writeAbout(id, { ...rest, ...(Object.keys(cars).length && { cars }), ...(Object.keys(songs).length && { songs }) });
			return [`Taken out: ${gone.join(', ')}. put_back brings it back. To delete a whole mod, the player uses the launcher: Mods, On this computer.`, again];
		}, { destructiveHint: true }),

	tool('parts', 'See the game\'s parts', 'Lists the game\'s parts with their numbers, as they are without mods: what "tune" in set_mod can change. Read how_to "tuning" for what the numbers do.',
		{ kind: z.enum(Object.keys(PARTS)) }, ({ kind: list }) => `${PARTS[list].map(({ id, name, price, note, ...numbers }) => `${id}: ${name}, ${price} gold${Object.keys(numbers).length ? `, ${JSON.stringify(numbers)}` : ''}. ${(note || []).join(' / ')}`).join('\n')}\n\nThese are the parts of the shops. The game has more for players to find, and it's nicer not to ask about them.`, LOOKS),

	tool('check_mod', 'Check a mod', 'Looks at everything in the mod as the game and the marketplace do. With in_game it also starts the installed game for some seconds, without a window and away from the player\'s saves, and tells what the game says. Do that before you tell the player that it\'s done.',
		{ mod, in_game: z.boolean().default(true) }, async ({ mod: id, in_game }) => {
			place.mine(id);
			const { about: said, fault, files, left } = place.look(id), wrong = fault ? [fault] : [], hints = [];
			for (const f of Object.keys(files)) { const w = faultInFile(f, place.read(id, f)); if (w && !wrong.includes(w)) wrong.push(w); }
			const kit = place.kitThere();
			if (kit) { const all = new Set(place.kitFiles(kit)); for (const f of Object.keys(files)) if (f.startsWith('game/') && !all.has(f) && !f.startsWith('game/cars/')) hints.push(`I don't find ${f} among the game's files, so it may change nothing.`); }
			if (left.length) hints.push(`These stay out, because no mod can have them: ${left.slice(0, 10).join(', ')}`);
			if (!Object.keys(files).some(f => f.startsWith('cover.'))) hints.push('There is no cover yet. It needs one before it is shared: draw_picture to "cover.png".');
			if (!said.about) hints.push('"about" is empty. Say in a few words what it is, before it is shared.');
			if (in_game && !wrong.length) {
				const t = await place.trial(id);
				wrong.push(...t.faults);
				if (!t.came_up) wrong.push('The game didn\'t come up with this mod within two minutes.');
				else if (!t.faults.length) hints.unshift('The game started with this mod and had nothing to complain about.');
			}
			const last = place.lastStart();
			if (last?.fell) hints.push('When the player last started the game, it didn\'t come up with the mods. At the next start it leaves them all out.');
			else if (last?.faults.length) hints.push(`At the player's last start (${last.when.toLocaleString()}) the game said: ${last.faults.slice(0, 5).join('; ')}`);
			return [wrong.length ? `Wrong with it:\n${wrong.map(w => `- ${w}`).join('\n')}` : `Everything in "${said.name}" is as it should be: ${sorts(Object.keys(files), said).join(', ')}, ${Object.keys(files).length} files, ${size(Object.values(files).reduce((a, b) => a + b, 0))}.`, hints.join('\n'), wrong.length ? '' : `To see it, the player starts the game with the launcher.${Object.keys(said.cars || {}).length ? ' The car is in Q\'s Factory, under Change parts, Body.' : ''}`];
		}, LOOKS),
];

const isGrey = p => { for (let i = 0; i < p.data.length; i += 4 * 7) if (p.data[i + 3] > 100 && Math.max(p.data[i], p.data[i + 1], p.data[i + 2]) - Math.min(p.data[i], p.data[i + 1], p.data[i + 2]) > 14) return false; return true; };
const holes = p => { let n = 0; for (let i = 3; i < p.data.length; i += 4) if (p.data[i] < 100) n++; return n > p.w * p.h * 0.02; };
/** Cut to another form from its middle, so that nothing is stretched. */
function filling(p, w, h) {
	const k = Math.max(w / p.w, h / p.h), q = resized(p, Math.max(w, Math.round(p.w * k)), Math.max(h, Math.round(p.h * k))), made = canvas(w, h), x0 = (q.w - w) >> 1, y0 = (q.h - h) >> 1;
	for (let y = 0; y < h; y++) made.data.set(q.data.subarray(((y + y0) * q.w + x0) * 4, ((y + y0) * q.w + x0 + w) * 4), y * w * 4);
	return made;
}
/** Paths, with * in some of them, as files of the mod and the game. */
async function named(id, patterns) {
	const found = new Set();
	let all = null;
	for (const p of patterns) {
		if (!p.includes('*')) { found.add(clean(p)); continue; }
		all ??= [...new Set([...(id ? Object.keys(place.look(id).files) : []), ...place.kitFiles(await place.kit())])].filter(f => /\.(png|jpg)$/.test(f));
		const test = like(p), some = all.filter(f => test.test(f));
		if (!some.length) throw new Problem(`Nothing is called ${p}. game_files finds names.`);
		some.forEach(f => found.add(f));
	}
	return [...found];
}

serveStdio(() => {
	const server = new McpServer({ name: about.name, title: 'Everywhere Else mod maker', version: about.version }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });
	for (const add of TOOLS) add(server);
	return server;
});
