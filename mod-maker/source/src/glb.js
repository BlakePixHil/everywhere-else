// Models: reading a .glb as the game does (mods/model.gd), and writing one.
import { readModel } from './rules.js';
import { V } from './shapes.js';
import { decodePicture } from './png.js';

/** The materials that the game paints or lights itself, with their colour and shine there (game/car_view.gd). */
export const LOOKS = { paint: ['#1f62e0', 0.35], under: ['#1f62e0', 0.35], glass: ['#0b1218', 0.7], black: ['#101012', 0], amber: ['#f2b61c', 0.2], steel: ['#c2cad4', 0.5], iron: ['#4a4a52', 0.3], red: ['#d8322a', 0.3], blue: ['#2f62d8', 0.3], white: ['#f7f5ef', 0.3], gold: ['#ffcb45', 0.6] };
const SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const srgb = c => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) * 255;
const linear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

/** Writes groups {material: {at, normal, uv}}, three corners for each triangle, into one mesh. Corners that are the same are kept once. */
export function writeGlb(groups, called) {
	const views = [], accessors = [], parts = [], materials = [], primitives = [];
	let long = 0;
	const add = (data, target) => { const pad = (4 - long % 4) % 4; if (pad) { parts.push(Buffer.alloc(pad)); long += pad; } views.push({ buffer: 0, byteOffset: long, byteLength: data.byteLength, target }); parts.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength)); long += data.byteLength; return views.length - 1; };
	for (const [name, { at, normal, uv }] of Object.entries(groups)) {
		if (!at.length) continue;
		const known = new Map(), p = [], n = [], t = [], index = [];
		at.forEach((q, i) => {
			const all = [...q, ...normal[i], ...uv[i]], key = all.map(x => Math.round(x * 2e4)).join();
			if (!known.has(key)) { known.set(key, p.length / 3); p.push(...q); n.push(...normal[i]); t.push(...uv[i]); }
			index.push(known.get(key));
		});
		const many = p.length / 3, least = [0, 1, 2].map(k => { let m = Infinity; for (let i = k; i < p.length; i += 3) m = Math.min(m, Math.fround(p[i])); return m; }), most = [0, 1, 2].map(k => { let m = -Infinity; for (let i = k; i < p.length; i += 3) m = Math.max(m, Math.fround(p[i])); return m; });
		accessors.push({ bufferView: add(new Float32Array(p), 34962), componentType: 5126, count: many, type: 'VEC3', min: least, max: most }, { bufferView: add(new Float32Array(n), 34962), componentType: 5126, count: many, type: 'VEC3' },
			{ bufferView: add(new Float32Array(t), 34962), componentType: 5126, count: many, type: 'VEC2' }, { bufferView: add(many < 65536 ? new Uint16Array(index) : new Uint32Array(index), 34963), componentType: many < 65536 ? 5123 : 5125, count: index.length, type: 'SCALAR' });
		const a = accessors.length - 4, c = LOOKS[name]?.[0] || '#ffffff';
		materials.push({ name, pbrMetallicRoughness: { baseColorFactor: [...[1, 3, 5].map(i => linear(parseInt(c.slice(i, i + 2), 16))), 1], metallicFactor: 0, roughnessFactor: 0.6 } });
		primitives.push({ attributes: { POSITION: a, NORMAL: a + 1, TEXCOORD_0: a + 2 }, indices: a + 3, material: materials.length - 1, mode: 4 });
	}
	const json = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: 'Everywhere Else mod maker' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: called, mesh: 0 }], meshes: [{ name: called, primitives }], materials, accessors, bufferViews: views, buffers: [{ byteLength: long + (4 - long % 4) % 4 }] }));
	const head = Buffer.alloc(20), text = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]), bin = Buffer.concat([...parts, Buffer.alloc((4 - long % 4) % 4)]), mid = Buffer.alloc(8);
	head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + bin.length, 8); head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
	mid.writeUInt32LE(bin.length, 0); mid.writeUInt32LE(0x004e4942, 4);
	return Buffer.concat([head, text, mid, bin]);
}

const numbers = (json, bin, which) => {
	const one = json.accessors[which], view = json.bufferViews[one.bufferView], wide = WIDE[one.type], size = SIZES[one.componentType], step = Math.max(view.byteStride || 0, wide * size), from = (view.byteOffset || 0) + (one.byteOffset || 0), d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength), out = [];
	const get = { 5126: a => d.getFloat32(a, true), 5121: a => d.getUint8(a) / 255, 5123: a => d.getUint16(a, true) / 65535, 5120: a => Math.max(-1, d.getInt8(a) / 127), 5122: a => Math.max(-1, d.getInt16(a, true) / 32767), 5125: a => d.getUint32(a, true) }[one.componentType];
	for (let i = 0; i < one.count; i++) out.push(Array.from({ length: wide }, (_, k) => get(from + i * step + k * size)));
	return out;
};
const indices = (json, bin, which) => {
	const one = json.accessors[which], view = json.bufferViews[one.bufferView], size = SIZES[one.componentType], from = (view.byteOffset || 0) + (one.byteOffset || 0), d = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
	return Array.from({ length: one.count }, (_, i) => size === 1 ? d.getUint8(from + i) : size === 2 ? d.getUint16(from + i * 2, true) : d.getUint32(from + i * 4, true));
};
const times = (a, b) => Array.from({ length: 16 }, (_, i) => { let n = 0; for (let k = 0; k < 4; k++) n += a[k * 4 + i % 4] * b[(i >> 2) * 4 + k]; return n; });
const place = node => {
	if (node.matrix) return node.matrix;
	const [x, y, z, w] = node.rotation || [0, 0, 0, 1], [a, b, c] = node.scale || [1, 1, 1], [p, q, r] = node.translation || [0, 0, 0];
	return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0, 2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, p, q, r, 1];
};

/** All triangles of a model as the game would show them: [{look, colour, shine, picture, corners: [{p, n, uv, tone}]}] by material. `car` is what mod.json says about it. */
export function readGlb(file, car = {}) {
	const { json, bin, fault } = readModel(file);
	if (fault) throw new Error(fault);
	const a = (car.turn || 0) * Math.PI / 180, k = car.size || 1, stand = [Math.cos(a) * k, 0, -Math.sin(a) * k, 0, 0, k, 0, 0, Math.sin(a) * k, 0, Math.cos(a) * k, 0, 0, car.up || 0, 0, 1], heaps = new Map(), pictures = new Map();
	const picture = which => {
		if (!pictures.has(which)) { const view = json.bufferViews[json.images[which].bufferView]; let got = null; try { got = decodePicture(bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength)); } catch { /* it is shown in its colour alone */ } pictures.set(which, got); }
		return pictures.get(which);
	};
	const walk = (which, from, deep) => {
		const node = json.nodes?.[which];
		if (!node || deep > 32) return;
		const here = times(from, place(node)), mesh = json.meshes?.[node.mesh];
		for (const piece of mesh?.primitives || []) {
			const at = numbers(json, bin, piece.attributes.POSITION), normal = piece.attributes.NORMAL !== undefined ? numbers(json, bin, piece.attributes.NORMAL) : null, uv = piece.attributes.TEXCOORD_0 !== undefined ? numbers(json, bin, piece.attributes.TEXCOORD_0) : null, tone = piece.attributes.COLOR_0 !== undefined ? numbers(json, bin, piece.attributes.COLOR_0) : null;
			const index = piece.indices !== undefined ? indices(json, bin, piece.indices) : at.map((_, i) => i), id = piece.material ?? -1;
			if (!heaps.has(id)) {
				const m = json.materials?.[id] || {}, name = String(m.name || ''), plain = name.replace(/\.\d+$/, '').trim().toLowerCase(), look = car.looks?.[name] || car.looks?.[plain] || plain, worn = m.pbrMetallicRoughness || {}, c = worn.baseColorFactor || [1, 1, 1, 1], image = json.textures?.[worn.baseColorTexture?.index]?.source;
				heaps.set(id, { look: LOOKS[look] ? look : '', name, colour: c.slice(0, 3).map(srgb), shine: 0.6 * (1 - (worn.roughnessFactor ?? 1)), picture: image !== undefined ? picture(image) : null, corners: [] });
			}
			const heap = heaps.get(id), M = here, det = V.dot([M[0], M[1], M[2]], V.cross([M[4], M[5], M[6]], [M[8], M[9], M[10]])), cof = [V.cross([M[4], M[5], M[6]], [M[8], M[9], M[10]]), V.cross([M[8], M[9], M[10]], [M[0], M[1], M[2]]), V.cross([M[0], M[1], M[2]], [M[4], M[5], M[6]])];
			const P = at.map(([x, y, z]) => [0, 1, 2].map(i => M[i] * x + M[4 + i] * y + M[8 + i] * z + M[12 + i])), N = normal?.map(([x, y, z]) => V.unit(V.by(V.add(V.add(V.by(cof[0], x), V.by(cof[1], y)), V.by(cof[2], z)), det < 0 ? -1 : 1)));
			for (let i = 0; i + 2 < index.length; i += 3) {
				const three = det < 0 ? [index[i], index[i + 2], index[i + 1]] : [index[i], index[i + 1], index[i + 2]];
				if (three.some(q => !P[q])) continue;
				const flat = N ? null : V.unit(V.cross(V.sub(P[three[1]], P[three[0]]), V.sub(P[three[2]], P[three[0]])));
				for (const q of three) heap.corners.push({ p: P[q], n: N ? N[q] : flat, uv: uv ? uv[q] : [0, 0], tone: tone ? [tone[q][0], tone[q][1], tone[q][2], tone[q][3] ?? 1] : null });
			}
		}
		for (const child of node.children || []) walk(child, here, deep + 1);
	};
	for (const root of json.scenes?.length ? json.scenes[json.scene || 0]?.nodes || [] : (json.nodes || []).map((_, i) => i)) walk(root, stand, 0);
	return [...heaps.values()].filter(h => h.corners.length);
}

/** How large it is: {least, most} of all its corners. */
export function bounds(heaps) {
	const least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity];
	for (const h of heaps) for (const { p } of h.corners) for (let k = 0; k < 3; k++) { least[k] = Math.min(least[k], p[k]); most[k] = Math.max(most[k], p[k]); }
	return { least, most };
}

/** How high it is along its middle, every quarter of a metre from front to back: [[ahead, up], …]. Whoever puts a hat on it has to know. */
export function heights(heaps, right = 0) {
	const { least, most } = bounds(heaps), found = [];
	for (let a = Math.floor(-least[2] * 4) / 4; a >= -most[2]; a -= 0.25) {
		let high = -Infinity;
		for (const h of heaps) for (let i = 0; i < h.corners.length; i += 3) {
			const [p, q, r] = [h.corners[i].p, h.corners[i + 1].p, h.corners[i + 2].p], x = right + 0.0013, z = -a + 0.0017, area = (q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2]);
			if (Math.abs(area) < 1e-12) continue;
			const s = ((x - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (z - p[2])) / area, t = ((q[0] - p[0]) * (z - p[2]) - (x - p[0]) * (q[2] - p[2])) / area;
			if (s >= 0 && t >= 0 && s + t <= 1) high = Math.max(high, p[1] + (q[1] - p[1]) * s + (r[1] - p[1]) * t);
		}
		if (high > -Infinity) found.push([a, Math.round(high * 100) / 100]);
	}
	return found;
}
