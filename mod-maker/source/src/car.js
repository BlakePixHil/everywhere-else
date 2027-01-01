// Puts a car together from a list of shapes and decals: a .glb in the game's own materials, the picture over its paint, and what burns at night.
import { make, V, Wrong } from './shapes.js';
import { LOOKS, writeGlb, bounds } from './glb.js';
import { canvas, colour, box, draw, bleed, paste, resized, sample } from './paint.js';
import { WHEELS } from './look.js';
import { TRIANGLES } from './rules.js';

const SHARP = Math.cos(38 * Math.PI / 180);
const SWATCH = 8, GAP = 3;
const LAMPS = { headlamp: ['#fdf6dc', [255, 0, 0, 255]], taillamp: ['#c9251c', [0, 255, 0, 255]] };
const SIDES = ['left', 'right', 'top', 'front', 'back'];

/**
 * Builds it: {glb, decals, lamps, notes, triangles, size}. `spec` is {shapes, decals, sharpness}. `base` is a finished car to build on, as {heaps, decals, lamps}:
 * where it has a decal or a lamp it keeps its own picture, and everywhere else new decals go over it as they do over shapes.
 */
export function buildCar(spec, called, open, base) {
	const shapes = spec.shapes || [], swatches = new Map();
	if (!Array.isArray(shapes) || !shapes.length && !base) throw new Wrong('A car needs "shapes".');
	if (shapes.length > 300) throw new Wrong('A car may have 300 shapes.');
	// A colour is one of the game's looks by its name, or anything else from a swatch beside the decals.
	const inks = [], ink = what => {
		const name = what === undefined ? 'paint' : String(what).toLowerCase();
		if (!LOOKS[name] && !LAMPS[name]) { const key = colour(what).slice(0, 3).join(); if (!swatches.has(key)) swatches.set(key, { colour: colour(what), lamp: [0, 0, 0, 255] }); return `=${key}`; }
		if (LAMPS[name] && !swatches.has(name)) swatches.set(name, { colour: colour(LAMPS[name][0]), lamp: LAMPS[name][1] });
		return LAMPS[name] ? `=${name}` : name;
	};
	const paint = what => { inks.push(ink(what)); return inks.length - 1; }, all = [], notes = [];
	shapes.forEach((s, i) => { for (const m of make(s, paint)) all.push({ ...m, s, called: s.name || `${s.shape} ${i + 1}` }); });
	const least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity];
	let triangles = 0;
	for (const m of all) { m.least = [0, 1, 2].map(k => m.at.reduce((n, p) => Math.min(n, p[k]), Infinity)); m.most = [0, 1, 2].map(k => m.at.reduce((n, p) => Math.max(n, p[k]), -Infinity)); for (let k = 0; k < 3; k++) { least[k] = Math.min(least[k], m.least[k]); most[k] = Math.max(most[k], m.most[k]); } }
	if (base) {
		base.size = bounds(base.heaps);
		for (let k = 0; k < 3; k++) { least[k] = Math.min(least[k], base.size.least[k]); most[k] = Math.max(most[k], base.size.most[k]); }
		for (const h of base.heaps) h.ink = ink(h.look || '#' + h.colour.map(c => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join(''));
	}
	const size = V.sub(most, least);
	if (Math.max(size[0] - 4, size[1] - 4, size[2] - 6) > 0) throw new Wrong(`It is ${size.map(n => n.toFixed(2)).join(' x ')} m (wide, high, long), and 4 x 4 x 6 m is the most. A car is about 1.8 x 1.4 x 3.1 m.`);

	// The sheet: a part for each side of the car, one for each sign, and the swatches.
	const ppm = Math.min(300, Math.max(40, spec.sharpness || 110)), parts = [], px = (w, h, more) => { const p = { w: Math.max(4, Math.ceil(w * ppm)), h: Math.max(4, Math.ceil(h * ppm)), ...more }; parts.push(p); return p; };
	const sheet = { left: px(size[2], size[1], { name: 'left' }), right: px(size[2], size[1], { name: 'right' }), top: px(size[2], size[0], { name: 'top' }), front: px(size[0], size[1], { name: 'front' }), back: px(size[0], size[1], { name: 'back' }) };
	const signs = new Map();
	for (const m of all) if (m.sign && !signs.has(m.s)) { const k = Math.min(2.2, 250 / Math.max(m.sign.w, m.sign.h) / ppm); signs.set(m.s, px(m.sign.w * Math.max(1, k), m.sign.h * Math.max(1, k), { sign: m.s })); }
	const worn = base && (base.decals || base.lamps) ? { w: (base.decals || base.lamps).w, h: (base.decals || base.lamps).h } : null;
	if (worn) parts.push(worn);
	for (const [key, s] of swatches) { s.part = { w: SWATCH, h: SWATCH, swatch: key }; parts.push(s.part); }
	const W = Math.max(128, ...parts.map(p => p.w + GAP * 2), Math.ceil(Math.sqrt(parts.reduce((sum, p) => sum + (p.w + GAP * 2) * (p.h + GAP * 2), 0)) / 64) * 64);
	let x = 0, y = 0, row = 0;
	for (const p of [...parts].sort((a, b) => b.h - a.h)) { if (x + p.w + GAP * 2 > W) { x = 0; y += row; row = 0; } p.x = x + GAP; p.y = y + GAP; x += p.w + GAP * 2; row = Math.max(row, p.h + GAP * 2); }
	const H = y + row;
	if (W > 2048 || H > 2048) throw new Wrong('Its decals don\'t fit on one picture. Use a smaller "sharpness".');

	const decals = canvas(W, H), lamps = canvas(W, H);
	box(lamps, [W / 2, H / 2], W + 4, H + 4, [0, 0, 0, 255]);
	for (const { part: p, colour: c, lamp } of swatches.values()) { box(decals, [p.x + p.w / 2, p.y + p.h / 2], p.w + 2, p.h + 2, c); box(lamps, [p.x + p.w / 2, p.y + p.h / 2], p.w, p.h, lamp); }
	if (worn && base.decals) paste(decals, base.decals, [worn.x, worn.y]);
	if (worn && base.lamps) paste(lamps, resized(base.lamps, worn.w, worn.h), [worn.x, worn.y]);
	const where = { left: ([a, u]) => [(most[2] + a) * -1 + size[2] + 0, most[1] - u], right: ([a, u]) => [a + most[2], most[1] - u], top: ([a, r]) => [a + most[2], r - least[0]], front: ([r, u]) => [most[0] - r, most[1] - u], back: ([r, u]) => [r - least[0], most[1] - u] };
	for (const d of spec.decals || []) {
		const on = d.on === 'sides' || d.on === undefined ? ['left', 'right'] : [d.on];
		if (!on.every(n => SIDES.includes(n))) throw new Wrong(`A decal is "on": ${['sides', ...SIDES].join(', ')}.`);
		for (const name of on) {
			const p = sheet[name];
			// What points ahead points the other way on the left side.
			const op = name === 'left' ? { ...d, turn: -(d.turn || 0), way: d.draw === 'flames' ? 'right' : d.way } : d.draw === 'flames' ? { ...d, way: name === 'right' || name === 'top' ? 'left' : d.way } : d;
			if (name === 'left' && d.draw === 'text') op.turn = d.turn || 0;
			draw(decals, [op], { to: q => { const [a, b] = where[name](q); return [p.x + a * ppm, p.y + b * ppm]; }, scale: ppm, area: [p.x, p.y, p.x + p.w, p.y + p.h], open, told: notes });
		}
	}
	for (const [s, p] of signs) {
		const k = p.w / Math.abs(s.size[0]), area = [p.x, p.y, p.x + p.w, p.y + p.h];
		box(decals, [p.x + p.w / 2, p.y + p.h / 2], p.w + 2, p.h + 2, colour(s.background ?? '#f7f5ef'));
		draw(decals, s.draw || [], { to: ([a, b]) => [p.x + p.w / 2 + a * k, p.y + p.h / 2 - b * k], scale: k, area, open });
		for (let i = 0; i < p.h; i++) for (let j = 0; j < p.w; j++) decals.data[((p.y + i) * W + p.x + j) * 4 + 3] = 255;
		if (s.glows) box(lamps, [p.x + p.w / 2, p.y + p.h / 2], p.w, p.h, [110, 0, 0, 255]);
	}

	const groups = {}, hides = [0, 0], low = [];
	const facing = n => Math.abs(n[0]) >= Math.abs(n[1]) * 0.9 && Math.abs(n[0]) >= Math.abs(n[2]) * 0.8 ? (n[0] > 0 ? 'right' : 'left') : n[1] > Math.abs(n[2]) * 0.75 ? 'top' : n[1] < -Math.abs(n[2]) * 1.2 ? '' : n[2] < 0 ? 'front' : 'back';
	const nowhere = [0.5 / W, 0.5 / H], on_side = (side, p) => {
		const part = sheet[side], [u, v] = where[side](side === 'left' || side === 'right' ? [-p[2], p[1]] : side === 'top' ? [-p[2], p[0]] : [p[0], p[1]]);
		return [(part.x + Math.min(part.w - 0.5, Math.max(0.5, u * ppm))) / W, (part.y + Math.min(part.h - 0.5, Math.max(0.5, v * ppm))) / H];
	}, on_swatch = key => { const part = swatches.get(key).part; return [(part.x + part.w / 2) / W, (part.y + part.h / 2) / H]; };
	for (const h of base?.heaps || []) {
		const heap = groups[h.ink[0] === '=' ? 'paint' : h.ink] ??= { at: [], normal: [], uv: [] }, painted = h.ink === 'paint' || h.ink === 'under';
		for (let i = 0; i < h.corners.length; i += 3) {
			const three = h.corners.slice(i, i + 3), n = V.cross(V.sub(three[1].p, three[0].p), V.sub(three[2].p, three[0].p));
			if (V.length(n) < 1e-10) continue;
			triangles++;
			const tile = [0, 1].map(k => Math.floor((three[0].uv[k] + three[1].uv[k] + three[2].uv[k]) / 3)), side = painted ? facing(V.unit(n)) : '', own = painted && worn && hasOwn(base, three);
			for (const c of three) {
				heap.at.push(c.p); heap.normal.push(c.n);
				heap.uv.push(h.ink[0] === '=' ? on_swatch(h.ink.slice(1)) : own ? [0, 1].map(k => (worn['xy'[k]] + Math.min(1, Math.max(0, c.uv[k] - tile[k])) * worn['wh'[k]]) / [W, H][k]) : side ? on_side(side, c.p) : nowhere);
			}
		}
	}
	for (const m of all) {
		const flat = m.faces.map(([a, b, c]) => V.cross(V.sub(m.at[b], m.at[a]), V.sub(m.at[c], m.at[a]))), around = new Map(), id = p => p.map(q => Math.round(q * 2e4)).join(), ids = m.at.map(id);
		m.faces.forEach((f, i) => { for (const q of f.slice(0, 3)) { const k = ids[q]; if (!around.has(k)) around.set(k, []); around.get(k).push(i); } });
		const units = flat.map(n => V.unit(n));
		m.faces.forEach(([a, b, c, k], i) => {
			if (V.length(flat[i]) < 1e-8) return;
			triangles++;
			const n = units[i], what = typeof k === 'string' ? k : inks[k], group = what === 'front' || what === 'back' || what[0] === '=' ? 'paint' : what, heap = groups[group] ??= { at: [], normal: [], uv: [] };
			const side = facing(n);
			for (const q of [a, b, c]) {
				const p = m.at[q], normal = V.unit(around.get(ids[q]).filter(j => V.dot(units[j], n) > SHARP).reduce((sum, j) => V.add(sum, flat[j]), [0, 0, 0]));
				let uv = nowhere;
				if (typeof k === 'string') {
					const part = signs.get(m.s), at = m.sign[what].indexOf(q), left = (at === 0 || at === 3) !== (!!m.mirrored !== (what === 'back'));
					uv = [(part.x + (left ? 0.5 : part.w - 0.5)) / W, (part.y + (at > 1 ? 0.5 : part.h - 0.5)) / H];
				} else if (what[0] === '=') uv = on_swatch(what.slice(1));
				else if ((what === 'paint' || what === 'under') && side && m.s.decals !== false) uv = on_side(side, p);
				heap.at.push(p); heap.normal.push(normal); heap.uv.push(uv);
			}
			// Whether the skin runs through a wheel, or hides it from the side.
			WHEELS.forEach(([wx, r, z], w) => { const mid = V.by(V.add(V.add(m.at[a], m.at[b]), m.at[c]), 1 / 3); for (const q of [m.at[a], m.at[b], m.at[c], mid]) if (Math.abs(q[0]) > wx - 0.1 && Math.abs(q[0]) < wx + 0.22 && Math.hypot(q[1] - r, q[2] - z) < r - 0.02) hides[w]++; });
		});
		if (m.least[1] < 0.1) low.push(m.called);
	}
	if (triangles > TRIANGLES) throw new Wrong(`It has ${triangles} triangles, and ${TRIANGLES} is the most. Use fewer or simpler shapes.`);
	hides.forEach((n, w) => { if (n > 2) notes.push(`Something covers or runs through the ${w ? 'back' : 'front'} wheels (${w ? '0.66 m behind' : '0.68 m ahead of'} the middle, ${WHEELS[w][0]} m to each side, radius ${WHEELS[w][1]}). Fine for a car with covered wheels, otherwise cut it back or use a "body" with "arches".`); });
	if (low.length) notes.push(`Very close to the ground (under 0.1 m), so it may scrape through the road: ${[...new Set(low)].slice(0, 5).join(', ')}.`);
	if (size[2] < 2.2 || size[2] > 4) notes.push(`It is ${size[2].toFixed(2)} m long. The game's cars are about 3.1 m, and the camera and the garage are made for that.`);
	if (size[0] > 2.1) notes.push(`It is ${size[0].toFixed(2)} m wide. The game's cars are about 1.8 m.`);
	if (size[1] > 2.1) notes.push(`It is ${most[1].toFixed(2)} m high, which may poke through low roofs. The game's cars are 1.3 to 1.9 m.`);
	// A part that touches nothing hangs in the air.
	if (base) all.push({ ...base.size, called: 'the car it is built on' });
	const group = all.map((_, i) => i), root = i => { while (group[i] !== i) i = group[i]; return i; }, near = (a, b) => [0, 1, 2].every(k => a.least[k] - 0.015 <= b.most[k] && b.least[k] - 0.015 <= a.most[k]);
	for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (root(i) !== root(j) && near(all[i], all[j])) group[root(j)] = root(i);
	const many = {};
	all.forEach((_, i) => { many[root(i)] = (many[root(i)] || 0) + 1; });
	const main = base ? String(root(all.length - 1)) : Object.keys(many).sort((a, b) => many[b] - many[a])[0], loose = [...new Set(all.filter((_, i) => String(root(i)) !== main).map(m => m.called))];
	if (loose.length) notes.push(`These touch nothing and hang in the air: ${loose.slice(0, 8).join(', ')}.`);
	return { glb: writeGlb(groups, called), decals: bleed(decals), lamps, notes, triangles, size };
}

/** Whether a triangle of a finished car shows something of its own decals or lamps. */
function hasOwn({ decals, lamps }, three) {
	for (let i = 0; i <= 8; i++) for (let j = 0; i + j <= 8; j++) {
		const a = i / 8, b = j / 8, c = 1 - a - b, [u, v] = [0, 1].map(k => three[0].uv[k] * a + three[1].uv[k] * b + three[2].uv[k] * c);
		if (decals && sample(decals, u, v)[3] > 100) return true;
		if (lamps) { const l = sample(lamps, u, v); if (l[0] > 20 || l[1] > 20) return true; }
	}
	return false;
}
