// What a mod may be made of: the same as mods/check.gd in the game and code/mod_check.gd in the launcher, which both look at a mod themselves.
// test.mjs and the game's tests/mods.gd try both on the same files, so change one only together with the other.

export const FORM = 1, FILES = 100, FILE_BYTES = 8 * 1024 * 1024, ALL_BYTES = 40 * 1024 * 1024, JSON_BYTES = 64 * 1024, COVER_BYTES = 1024 * 1024;
export const SIDE = 2048, SONGS = 30, CARS = 12, TRIANGLES = 40000, NODES = 2000, LOOKS = 32;
export const NAME = 40, ABOUT = 1200, PART = 18, LINES = 4, NOTE = 26;
const PAINTS = ['paint', 'under', 'glass', 'black', 'amber', 'steel', 'iron', 'red', 'blue', 'white', 'gold'];
const PLACES = [
	['about', /^mod\.json$/], ['cover', /^cover\.(png|jpg)$/],
	['car', /^cars\/[a-z0-9_]{1,24}\.glb$/],
	['picture', /^cars\/[a-z0-9_]{1,24}_(decals|lamps|icon)\.png$/],
	['picture', /^game\/(tex|cars|ui)\/([a-z0-9_]{1,60}\/){0,3}[a-z0-9_]{1,60}\.png$/],
	['model', /^game\/cars\/[a-z0-9_]{1,60}\.glb$/],
	['song', /^songs\/[A-Za-z0-9][A-Za-z0-9 _.,&'()-]{0,79}\.(mp3|ogg)$/],
	['song', /^game\/music\/[a-z0-9_]{1,60}\.mp3$/],
	['sound', /^game\/sound\/[a-z0-9_]{1,60}\.wav$/],
];
const NUMBERS = {
	tires: { grip_raw: [7, -256, 1024] }, engines: { force: [1, 0, 60000], overrev_drain: [1, 0, 100] }, chassis: { mass: [1, 5, 200] }, transmissions: { ratios: [8, -2000, 2000] },
	steering: { rate: [1, 8, 512] }, brakes: { curve: [32, 0, 255] }, bodies: {}, wheels: {}, lights: {}, meters: {}, horns: {}, wings: {}, propellers: {}, specials: {}, stickers: {}, kits: {}, trims: {}, voices: {},
};
const PRICE = [1, 0, 999999];
const EXTRAS = ['unlit', 'emissive_strength', 'specular', 'ior', 'clearcoat', 'transmission', 'volume', 'sheen', 'iridescence', 'anisotropy'].map(n => 'KHR_materials_' + n);
const SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const PARTS_OF = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

const is = what => what !== null && typeof what === 'object' && !Array.isArray(what);
const has = (what, key) => Object.hasOwn(what, key);
const long = text => [...text].length;
const number = n => typeof n === 'number';
const between = (n, least, most) => number(n) && n >= least && n <= most;
const whole = (what, [many, least, most]) => {
	const fits = n => between(n, least, most) && Number.isInteger(n);
	return many === 1 ? fits(what) : Array.isArray(what) && what.length === many && what.every(fits);
};
// Plain words: no signs that do something else than being read.
export const words = (what, least, most, breaks = false) => typeof what === 'string' && long(what.replace(/^[\0- ]+|[\0- ]+$/g, '')) >= least && long(what) <= most
	&& !(breaks ? /[\0-\t\v-\x1f]/ : /[\0-\x1f]/).test(what) && !/[\x7f-\x9f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/.test(what);
const lines = (what, most) => Array.isArray(what) && what.length <= most && what.every(line => words(line, 0, NOTE));
const colour = what => typeof what === 'string' && /^#[0-9a-fA-F]{6}$/.test(what);

export const kind = path => PLACES.find(([, form]) => form.test(path))?.[0] || '';
export const sortOf = path => path.slice(path.lastIndexOf('.') + 1);

// What mod.json says: {about, fault}.
export function readAbout(text) {
	if (new TextEncoder().encode(text).length > JSON_BYTES) return { fault: 'mod.json is too long.' };
	let about;
	try { about = JSON.parse(text); } catch { return { fault: "mod.json isn't written right." }; }
	return is(about) ? { about, fault: inAbout(about) } : { fault: 'mod.json must begin with { and end with }.' };
}

function inAbout(about) {
	if ((has(about, 'form') ? about.form : FORM) !== FORM) return 'This mod is made for a newer version.';
	if (!words(about.name, 1, NAME)) return `The mod needs a "name" of at most ${NAME} letters.`;
	if (has(about, 'about') && !words(about.about, 0, ABOUT, true)) return `"about" may have ${ABOUT} letters.`;
	for (const key of Object.keys(about)) if (!['form', 'name', 'about', 'version', 'cars', 'songs', 'tune'].includes(key)) return `mod.json has "${key.slice(0, 30)}", which means nothing to the game.`;
	if (has(about, 'version') && !words(about.version, 1, 20)) return '"version" must be words in quotes, like "1.0".';
	if (has(about, 'cars')) {
		if (!is(about.cars) || Object.keys(about.cars).length > CARS) return `"cars" must be a list in { }, with at most ${CARS} cars.`;
		for (const [key, car] of Object.entries(about.cars)) {
			const fault = inCar(key, car);
			if (fault) return fault;
		}
	}
	if (has(about, 'songs')) {
		if (!is(about.songs) || Object.keys(about.songs).length > SONGS) return `"songs" must be a list in { }, with at most ${SONGS} songs.`;
		for (const [file, title] of Object.entries(about.songs)) if (!words(title, 1, 60)) return `The song ${file.slice(0, 40)} needs a title of at most 60 letters.`;
	}
	return has(about, 'tune') ? inTune(about.tune) : '';
}

function inCar(key, car) {
	if (!is(car) || kind(`cars/${key}.glb`) !== 'car') return `The car "${key.slice(0, 30)}" isn't written right.`;
	for (const what of Object.keys(car)) if (!['name', 'note', 'paint', 'under', 'split', 'size', 'turn', 'up', 'looks'].includes(what)) return `The car "${key}" has "${what.slice(0, 30)}", which means nothing to the game.`;
	if (has(car, 'name') && !words(car.name, 1, PART)) return `The car "${key}" needs a name of at most ${PART} letters.`;
	if (has(car, 'note') && !lines(car.note, 2)) return `The note of the car "${key}" may have 2 lines of ${NOTE} letters.`;
	for (const what of ['paint', 'under']) if (has(car, what) && !colour(car[what])) return `The colour "${what}" of the car "${key}" must look like "#f2c40f".`;
	if (has(car, 'split') && !(Array.isArray(car.split) && car.split.length === 2 && car.split.every(n => between(n, -10, 10)))) return `"split" of the car "${key}" must be two numbers.`;
	for (const [ask, least, most] of [['size', 0.001, 1000], ['turn', -360, 360], ['up', -5, 5]]) if (has(car, ask) && !between(car[ask], least, most)) return `"${ask}" of the car "${key}" must be a number from ${least} to ${most}.`;
	if (has(car, 'looks') && !(is(car.looks) && Object.keys(car.looks).length <= LOOKS && Object.values(car.looks).every(look => PAINTS.includes(look)))) return `"looks" of the car "${key}" can use: ${PAINTS.join(', ')}.`;
	return '';
}

function inTune(tune) {
	if (!is(tune)) return '"tune" must be a list in { }.';
	for (const [list, parts] of Object.entries(tune)) {
		if (!has(NUMBERS, list) || !is(parts)) return `"tune" can't change "${list.slice(0, 30)}".`;
		for (const [id, part] of Object.entries(parts)) {
			if (!/^\d{1,3}$/.test(id) || !is(part)) return `In "tune", "${list}" needs the numbers of its parts.`;
			for (const [what, to] of Object.entries(part)) {
				const limits = what === 'price' ? PRICE : has(NUMBERS[list], what) ? NUMBERS[list][what] : null;
				const good = what === 'name' ? list !== 'bodies' && words(to, 1, PART) : what === 'note' ? lines(to, LINES)
					: list === 'bodies' && ['paint', 'under'].includes(what) ? colour(to) : limits !== null && whole(to, limits);
				if (!good) return `"${what.slice(0, 30)}" of ${list} ${id} isn't something a mod can set like that.`;
			}
		}
	}
	return '';
}

// The files of a mod as a whole: {path: size}.
export function faultInMod(sizes, about) {
	const paths = Object.keys(sizes), count = {}, same = new Set();
	let all = 0;
	if (!has(sizes, 'mod.json')) return 'There is no mod.json.';
	if (paths.length > FILES) return `A mod may have ${FILES} files, and this one has ${paths.length}.`;
	for (const path of paths) {
		const what = kind(path), size = sizes[path];
		if (!what) return `${path.slice(0, 120)} isn't something a mod can have.`;
		if (same.has(path.toLowerCase())) return `There are two files called ${path}.`;
		same.add(path.toLowerCase());
		if (!path.startsWith('game/')) count[what] = (count[what] || 0) + 1;
		if (!(Number.isInteger(size) && size > 0)) return `${path} is empty.`;
		if (size > ({ about: JSON_BYTES, cover: COVER_BYTES }[what] || FILE_BYTES)) return `${path} is too large.`;
		all += size;
	}
	if (all > ALL_BYTES) return `The mod is too large: ${Math.ceil(all / 1048576)} MB, and ${ALL_BYTES / 1048576} MB is the most.`;
	if (count.cover > 1) return 'There are two covers. Keep one.';
	if (count.car > CARS) return `A mod may have ${CARS} cars.`;
	if (count.song > SONGS) return `A mod may have ${SONGS} songs for the radio.`;
	for (const key of Object.keys(about.cars || {})) if (!has(sizes, `cars/${key}.glb`)) return `mod.json has a car "${key}", but there is no cars/${key}.glb.`;
	for (const file of Object.keys(about.songs || {})) if (!has(sizes, 'songs/' + file)) return `mod.json has a song ${file.slice(0, 80)}, but there is no such file in songs/.`;
	for (const path of paths) if (/^cars\/.*\.png$/.test(path) && !has(sizes, path.replace(/_(decals|lamps|icon)\.png$/, '.glb'))) return `${path} belongs to a car that isn't there.`;
	return paths.every(path => ['about', 'cover'].includes(kind(path))) && !Object.keys(about.tune || {}).length ? 'There is nothing in this mod yet.' : '';
}

export function sorts(paths, about) {
	const found = new Set(paths.map(path => ({ car: 'cars', model: 'cars', song: 'music', sound: 'sounds' })[kind(path)] || (/^game\/.*\.png$/.test(path) ? 'looks' : '')));
	if (Object.keys(about.tune || {}).length) found.add('tuning');
	return ['cars', 'looks', 'sounds', 'music', 'tuning'].filter(sort => found.has(sort));
}

// The files themselves. `data` is a Uint8Array.
export function faultInFile(path, data) {
	switch (kind(path)) {
		case 'about': return readAbout(new TextDecoder().decode(data)).fault;
		case 'cover': case 'picture': {
			const png = path.endsWith('.png'), size = png ? pngSize(data) : jpgSize(data);
			if (!size) return `${path} isn't a ${png ? 'PNG' : 'JPG'} picture.`;
			return size[0] <= SIDE && size[1] <= SIDE ? '' : `${path} is ${size[0]} x ${size[1]} pixels, and ${SIDE} x ${SIDE} is the most.`;
		}
		case 'car': case 'model': {
			const { fault } = readModel(data);
			return fault && `${path}: ${fault}`;
		}
		case 'song': case 'sound': {
			const four = at => String.fromCharCode(...data.subarray(at, at + 4));
			const good = data.length > 16 && { wav: () => four(0) === 'RIFF' && four(8) === 'WAVE', ogg: () => four(0) === 'OggS',
				mp3: () => four(0).startsWith('ID3') || data[0] === 0xff && (data[1] & 0xe0) === 0xe0 }[sortOf(path)]();
			return good ? '' : `${path} isn't a ${sortOf(path).toUpperCase()} sound.`;
		}
	}
	return `${path} isn't something a mod can have.`;
}

const big = (data, at, many) => { let n = 0; for (let i = 0; i < many; i++) n = n * 256 + data[at + i]; return n; };
function pngSize(data) {
	if (data.length < 33 || [137, 80, 78, 71, 13, 10, 26, 10].some((b, i) => data[i] !== b) || String.fromCharCode(...data.subarray(12, 16)) !== 'IHDR') return null;
	const size = [big(data, 16, 4), big(data, 20, 4)];
	return size[0] || size[1] ? size : null;
}
function jpgSize(data) {
	if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null;
	let at = 2;
	while (at + 9 < data.length) {
		if (data[at] !== 0xff) return null;
		const mark = data[at + 1];
		if (mark === 0xff) at += 1;
		else if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [big(data, at + 7, 2), big(data, at + 5, 2)];
		else if (mark === 0xd9 || mark === 0xda) return null;
		else at += 2 + Math.max(big(data, at + 2, 2), 2);
	}
	return null;
}

// A model (glTF 2 in one file): {json, bin, fault}. Nothing in it may point out of the file.
export function readModel(data) {
	const look = new DataView(data.buffer, data.byteOffset, data.byteLength), BROKEN = { fault: 'The model is broken.' };
	if (data.length < 28 || look.getUint32(0, true) !== 0x46546c67 || look.getUint32(4, true) !== 2) return { fault: "This isn't a GLB model. Export it as glTF Binary (.glb)." };
	const size = look.getUint32(12, true);
	if (look.getUint32(16, true) !== 0x4e4f534a || size > data.length - 20 || size > 4 * 1024 * 1024) return BROKEN;
	let json;
	try { json = JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + size))); } catch { return BROKEN; }
	if (!is(json)) return BROKEN;
	const at = 20 + size;
	let bin = new Uint8Array();
	if (at + 8 <= data.length && look.getUint32(at + 4, true) === 0x004e4942 && look.getUint32(at, true) <= data.length - at - 8) bin = data.subarray(at + 8, at + 8 + look.getUint32(at, true));
	return { json, bin, fault: inModel(json, bin) };
}

function inModel(model, bin) {
	const BROKEN = 'The model is broken.', OUT = 'It keeps something in other files. Export it with everything inside.';
	const out = (what, deep) => deep > 64 || what !== null && typeof what === 'object' && (is(what) && has(what, 'uri') || Object.values(what).some(one => out(one, deep + 1)));
	if (out(model, 0)) return OUT;
	for (const ask of Array.isArray(model.extensionsRequired) ? model.extensionsRequired : []) if (!EXTRAS.includes(ask)) return `It is packed in a way the game can't read (${String(ask).slice(0, 40)}).`;
	const list = name => model[name] === undefined ? [] : model[name];
	for (const name of ['accessors', 'bufferViews', 'buffers', 'images', 'materials', 'meshes', 'nodes', 'scenes', 'textures']) if (!Array.isArray(list(name)) || !list(name).every(is)) return BROKEN;
	if (list('buffers').length > 1) return OUT;
	if (list('nodes').length > NODES || list('meshes').length > NODES) return 'It has too many pieces. Join them into one.';
	if (list('materials').length > LOOKS) return `It has ${model.materials.length} materials, and ${LOOKS} is the most.`;
	const or = (what, otherwise) => what === undefined ? otherwise : what;
	const there = (name, which) => Number.isInteger(which) && which >= 0 && which < list(name).length;
	for (const view of list('bufferViews'))
		if (!whole(view.byteLength, [1, 1, bin.length]) || !whole(or(view.byteOffset, 0), [1, 0, bin.length]) || or(view.byteOffset, 0) + view.byteLength > bin.length || !whole(or(view.byteStride, 4), [1, 1, 252])) return BROKEN;
	for (const one of list('accessors')) {
		if (has(one, 'sparse')) return "It is packed in a way the game can't read (sparse).";
		if (!there('bufferViews', one.bufferView) || !has(PARTS_OF, String(one.type)) || !has(SIZES, String(one.componentType)) || !whole(one.count, [1, 1, 4000000]) || !whole(or(one.byteOffset, 0), [1, 0, bin.length])) return BROKEN;
		const view = model.bufferViews[one.bufferView], each = PARTS_OF[one.type] * SIZES[one.componentType];
		if (or(one.byteOffset, 0) + (one.count - 1) * Math.max(or(view.byteStride, each), each) + each > view.byteLength) return BROKEN;
	}
	for (const picture of list('images')) {
		if (!there('bufferViews', picture.bufferView)) return BROKEN;
		const view = model.bufferViews[picture.bufferView], from = or(view.byteOffset, 0), head = bin.subarray(from, from + view.byteLength);
		const size = picture.mimeType === 'image/png' ? pngSize(head) : picture.mimeType === 'image/jpeg' ? jpgSize(head) : null;
		if (!size) return 'One of its pictures is neither PNG nor JPG.';
		if (size[0] > SIDE || size[1] > SIDE) return `One of its pictures is ${size[0]} x ${size[1]} pixels, and ${SIDE} x ${SIDE} is the most.`;
	}
	let many = 0;
	for (const mesh of list('meshes')) {
		if (!Array.isArray(mesh.primitives)) return BROKEN;
		for (const piece of mesh.primitives) {
			if (!is(piece) || !is(piece.attributes) || !whole(or(piece.mode, 4), [1, 0, 6])) return BROKEN;
			if (or(piece.mode, 4) !== 4) return 'It has lines or points in it. Only faces can be drawn.';
			const corners = piece.attributes.POSITION;
			if (![...Object.values(piece.attributes), ...(has(piece, 'indices') ? [piece.indices] : [])].every(which => there('accessors', which))) return BROKEN;
			if (corners === undefined || model.accessors[corners].type !== 'VEC3' || model.accessors[corners].componentType !== 5126) return BROKEN;
			if (has(piece, 'material') && !there('materials', piece.material)) return BROKEN;
			many += Math.floor(model.accessors[has(piece, 'indices') ? piece.indices : corners].count / 3);
		}
	}
	if (!many) return 'There is nothing in it.';
	return many <= TRIANGLES ? '' : `It has ${many} triangles, and ${TRIANGLES} is the most.`;
}
