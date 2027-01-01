// The shapes that a car is put together from. Each gives a closed skin: {at: corners as [right, up, back] in metres, faces: [a, b, c, colour]}.
// Whoever writes a car says [right, up, ahead] in metres, with 0 on the ground in the middle of the car. In the file, ahead is -z.
const AXLES = [[0.68, 0.331], [-0.66, 0.380]];
const P = ([r, u, a]) => [r, u, -a];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], by = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = a => Math.hypot(...a), unit = a => by(a, 1 / (length(a) || 1));
const clamp = (n, least, most) => Math.min(most, Math.max(least, n));
export const V = { sub, add, by, dot, cross, length, unit };

class Wrong extends Error {}
const fail = (s, words) => { throw new Wrong(`${s.name ? `"${s.name}" (${s.shape})` : `a ${s.shape}`}: ${words}`); };
const num = (s, key, or, least = -50, most = 50) => {
	const n = s[key] ?? or;
	if (typeof n !== 'number' || !Number.isFinite(n) || n < least || n > most) fail(s, `"${key}" must be a number from ${least} to ${most}.`);
	return n;
};
const list = (s, key, many, or) => {
	const l = s[key] ?? or;
	if (!Array.isArray(l) || l.length !== many || !l.every(Number.isFinite)) fail(s, `"${key}" must be ${many} numbers, like [${[0.5, 0.6, 1.2].slice(0, many).join(', ')}].`);
	return l;
};
const points = (s, key, many, least, or) => {
	const l = s[key] ?? or;
	if (!Array.isArray(l) || l.length < least || l.length > 400 || !l.every(q => Array.isArray(q) && q.length === many && q.every(Number.isFinite))) fail(s, `"${key}" must be a list of at least ${least} points with ${many} numbers each.`);
	return l;
};

/** A line through points [along, value], flowing and never beyond them, for any place along. Points less than 2 cm apart make a corner. */
function flow(all, smooth = true) {
	const p = [...all].sort((a, b) => a[0] - b[0]), n = p.length;
	if (n === 1) return () => p[0][1];
	const slope = p.slice(1).map((q, i) => (q[1] - p[i][1]) / Math.max(1e-6, q[0] - p[i][0])), sharp = p.slice(1).map((q, i) => q[0] - p[i][0] < 0.02);
	const m = p.map((_, i) => i === 0 ? slope[0] : i === n - 1 ? slope[n - 2] : sharp[i - 1] ? slope[i] : sharp[i] ? slope[i - 1] : slope[i - 1] * slope[i] <= 0 ? 0 : 2 * slope[i - 1] * slope[i] / (slope[i - 1] + slope[i]));
	return x => {
		if (x <= p[0][0]) return p[0][1];
		if (x >= p[n - 1][0]) return p[n - 1][1];
		const i = p.findIndex(q => q[0] > x) - 1, h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h;
		if (!smooth || sharp[i]) return p[i][1] + (p[i + 1][1] - p[i][1]) * t;
		const t2 = t * t, t3 = t2 * t;
		return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * p[i + 1][1] + (t3 - t2) * h * m[i + 1];
	};
}

const skin = () => ({ at: [], faces: [] });
const quad = (m, a, b, c, d, colour) => m.faces.push([a, b, c, colour], [a, c, d, colour]);

/** Joins rings of corners, one after the other, and closes both ends. `colour(ring, side)` paints the strip between a ring and the next. */
function loft(rings, colour, caps = [0, 0], open = false) {
	const m = skin(), n = rings[0].length;
	for (const ring of rings) m.at.push(...ring);
	for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) quad(m, i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k, colour(i, k));
	if (!open) for (const [i, at] of [[0, 0], [1, (rings.length - 1) * n]]) for (const [a, b, c] of cover(rings[i ? rings.length - 1 : 0])) m.faces.push(i ? [at + a, at + b, at + c, caps[1]] : [at + a, at + c, at + b, caps[0]]);
	return m;
}

/** Fills a flat outline in space with triangles. */
function cover(ring) {
	let n = [0, 0, 0];
	for (let i = 0; i < ring.length; i++) n = add(n, cross(ring[i], ring[(i + 1) % ring.length]));
	const k = [0, 1, 2].reduce((best, i) => Math.abs(n[i]) > Math.abs(n[best]) ? i : best, 0), [u, v] = [[1, 2], [2, 0], [0, 1]][k];
	return ears(ring.map(p => n[k] >= 0 ? [p[u], p[v]] : [p[v], p[u]])).map(([a, b, c]) => [a, b, c]);
}

/** Cuts a flat outline, going round to the left, into triangles. */
export function ears(ring) {
	const left = ring.map((_, i) => i), made = [], turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
	let tries = 0;
	while (left.length > 3 && tries < left.length * 2) {
		let best = -1, size = -Infinity;
		for (let i = 0; i < left.length; i++) {
			const [a, b, c] = [left.at(i - 1), left[i], left[(i + 1) % left.length]], [pa, pb, pc] = [ring[a], ring[b], ring[c]], area = turn(pa, pb, pc);
			if (area < -1e-12) continue;
			if (left.some(j => j !== a && j !== b && j !== c && turn(pa, pb, ring[j]) > 1e-12 && turn(pb, pc, ring[j]) > 1e-12 && turn(pc, pa, ring[j]) > 1e-12)) continue;
			// The roundest ear first, so that no slivers are left.
			const long = Math.max(Math.hypot(pa[0] - pb[0], pa[1] - pb[1]), Math.hypot(pb[0] - pc[0], pb[1] - pc[1]), Math.hypot(pc[0] - pa[0], pc[1] - pa[1]));
			const score = area / (long * long || 1);
			if (score > size) [best, size] = [i, score];
		}
		if (best < 0) { left.push(left.shift()); tries++; continue; }
		tries = 0;
		made.push([left.at(best - 1), left[best], left[(best + 1) % left.length]]);
		left.splice(best, 1);
	}
	for (let i = 1; i + 1 < left.length; i++) made.push([left[0], left[i], left[i + 1]]);
	return made;
}

// ---- The shapes.

function body(s, paint) {
	const top = points(s, 'top', 2, 2), ahead = Math.max(...top.map(p => p[0])), back = Math.min(...top.map(p => p[0]));
	if (ahead - back < 0.5) fail(s, '"top" must reach from the nose to the tail, as [ahead, height].');
	const smooth = s.smooth !== false, high = flow(top, smooth), wide = flow(typeof (s.width ?? 1.7) === 'number' ? [[0, s.width ?? 1.7]] : points(s, 'width', 2, 1), smooth);
	const low = flow(typeof (s.bottom ?? 0.22) === 'number' ? [[0, s.bottom ?? 0.22]] : points(s, 'bottom', 2, 1), smooth);
	const round = num(s, 'round', 0.1, 0, 1), corner = num(s, 'corner', 0.16, 0, 1.5), tuck = num(s, 'tuck', 0.05, -0.5, 0.6), lean = num(s, 'lean', 0.05, -0.5, 0.8), crown = num(s, 'crown', 0.03, -0.3, 0.6);
	const [lean_front, lean_back] = [num(s, 'front_lean', 0.04, -1, 1.5), num(s, 'back_lean', 0.03, -1, 1.5)], arches = s.arches !== false, skirt = num(s, 'skirt', 0, 0, 1), flare = num(s, 'flare', 0.03, 0, 0.2), inside = num(s, 'well', 0.52, 0.2, 0.7);
	const dark = paint(s.underneath ?? 'black'), main = paint(s.color), under = paint(s.skirt_color ?? 'under'), rim = s.arch_color ? paint(s.arch_color) : main;
	const wells = arches ? AXLES.map(([z, r]) => [z, r, r + num(s, 'gap', 0.065, 0.02, 0.3)]) : [];
	// Where to cut it: everywhere something bends.
	let along = [back, ahead, ...top.map(p => p[0]), ...(Array.isArray(s.width) ? s.width.map(p => p[0]) : []), ...(Array.isArray(s.bottom) ? s.bottom.map(p => p[0]) : [])];
	for (const [z, , R] of wells) { for (let i = 1; i < 12; i++) along.push(z + Math.cos(Math.PI * i / 12) * R); along.push(z + R * 0.995, z - R * 0.995, z + R + 0.004, z - R - 0.004); }
	for (const t of [0.04, 0.13, 0.3, 0.55, 1]) if (corner > 0) along.push(ahead - corner * t, back + corner * t);
	along = [...new Set(along.filter(z => z >= back && z <= ahead).map(z => Math.round(z * 1e4) / 1e4))].sort((a, b) => b - a);
	for (let i = 0; i + 1 < along.length; i++) if (along[i] - along[i + 1] > 0.13) along.splice(i + 1, 0, (along[i] + along[i + 1]) / 2), i--;
	along = along.filter((z, i) => i === 0 || i === along.length - 1 || along[i - 1] - z > 0.003);
	const SIDE = 7, ARC = 4, rings = along.map(z => {
		const d = Math.min(ahead - z, z - back), shrink = d < corner ? corner - Math.sqrt(corner * corner - (corner - d) ** 2) : 0;
		const h0 = high(z), b0 = low(z), squash = Math.min(shrink * 0.45, (h0 - b0) * 0.22), h = h0 - squash, b = b0 + squash * 0.7, w = Math.max(0.05, wide(z) / 2 - shrink);
		if (h - b < 0.05) fail(s, `at ${z.toFixed(2)} m ahead, its top (${h0.toFixed(2)}) is not above its bottom (${b0.toFixed(2)}).`);
		let edge = b;
		for (const [az, ar, R] of wells) if (Math.abs(z - az) < R) edge = Math.max(edge, Math.min(h - 0.05, ar + Math.sqrt(R * R - (z - az) ** 2)));
		// Over a wheel the shoulder gets as tight as it has to.
		const r = Math.max(0.02, Math.min(round, (h - b) * 0.45, w * 0.6, h - edge - 0.02));
		const belt = b + (h - b) * 0.5, sw = y => {
			let x = w - (y < belt ? tuck * ((belt - y) / (belt - b)) ** 2 : lean * ((y - belt) / Math.max(0.01, h - r - belt)) ** 2);
			for (const [az, ar, R] of wells) x += flare * Math.max(0, 1 - Math.max(0, Math.hypot(z - az, y - ar) - R) / 0.09) * (Math.hypot(z - az, y - ar) < R + 0.09 && d > corner * 0.5 ? 1 : 0);
			return Math.max(0.04, x);
		};
		const half = [[0, b], [Math.min(inside, sw(b) * 0.9), b], [Math.min(inside, sw(b) * 0.9), edge]], hs = h - r;
		const first = clamp(edge + 0.035, edge, hs), line = skirt > 0 ? Math.max(first + 0.001, Math.min(hs - 0.01, b + skirt)) : 0;
		half.push([sw(edge), edge]);
		for (let i = 0; i < SIDE; i++) {
			const y = line ? (i < 3 ? first + (line - first) * i / 2 : line + (hs - line) * (i - 2) / (SIDE - 3)) : first + (hs - first) * i / (SIDE - 1);
			half.push([sw(y), y]);
		}
		const edge_x = sw(hs);
		for (let i = 1; i <= ARC; i++) { const a = Math.PI / 2 * i / ARC; half.push([edge_x - r + Math.cos(a) * r, hs + Math.sin(a) * r]); }
		const flat = edge_x - r;
		half.push([flat * 0.55, h + crown * 0.7], [0, h + crown]);
		const set = ([x, y]) => {
			const f = (y - b0) / Math.max(0.1, h0 - b0), fade = e => Math.max(0, 1 - e / 0.55);
			return [x, y, -(z - lean_front * f * fade(ahead - z) + lean_back * f * fade(z - back))];
		};
		return [...half.map(set), ...half.slice(1, -1).reverse().map(([x, y]) => set([-x, y]))];
	});
	const N = rings[0].length, top_i = 3 + SIDE + ARC + 2;
	const arched = along.map(z => wells.some(([az, , R]) => Math.abs(z - az) < R + 0.01));
	const colour = (at, k) => { const i = k <= top_i - 1 ? k : N - 1 - k; return i < 3 ? dark : i === 3 && arched[at] && s.arch_color ? rim : skirt > 0 && i < 6 ? under : main; };
	const ends = s.end_color ? paint(s.end_color) : main;
	return loft(rings, colour, [ends, ends]);
}

function cabin(s, paint) {
	const [f0, b0] = list(s, 'base', 2), [f1, b1] = list(s, 'roof', 2), y0 = num(s, 'from', undefined), y1 = num(s, 'to', undefined), [w0, w1] = typeof s.width === 'number' ? [s.width, s.width - 0.24] : list(s, 'width', 2, [1.5, 1.2]);
	if (f0 <= b0 || f1 <= b1 || y1 - y0 < 0.1) fail(s, '"base" and "roof" are [front, back] with the front further ahead, and "to" is above "from".');
	const round = num(s, 'round', 0.06, 0, 0.5), cut_ = num(s, 'corner', 0.06, 0.005, 0.6), crown = num(s, 'crown', 0.03, 0, 0.5), pillar = num(s, 'pillar', 0.055, 0, 0.4), sill = num(s, 'sill', 0.05, 0, 1), head = num(s, 'head', 0.035, 0, 1);
	const main = paint(s.color), glass = paint(s.glass ?? 'glass'), roof = paint(s.roof_color ?? s.color), which = s.windows === true || s.windows === undefined ? ['front', 'sides', 'back'] : s.windows || [], posts = s.posts ?? 1;
	if (!Array.isArray(which) || !Number.isInteger(posts) && !Array.isArray(posts)) fail(s, '"windows" is a list of "front", "sides" and "back", and "posts" the number of pillars between the side windows, or where they stand from 0 (front) to 1.');
	const stand = Array.isArray(posts) ? posts : Array.from({ length: posts }, (_, i) => (i + 1) / (posts + 1));
	// Eight corners, from the front right one round to the left as seen from above.
	const ring = (t, more, y) => {
		const f = f0 + (f1 - f0) * t - more, b = b0 + (b1 - b0) * t + more, w = (w0 + (w1 - w0) * t) / 2 - more, c = Math.min(cut_, w * 0.5, (f - b) * 0.25);
		return [[w - c, y, f], [-(w - c), y, f], [-w, y, f - c], [-w, y, b + c], [-(w - c), y, b], [w - c, y, b], [w, y, b + c], [w, y, f - c]].map(P);
	};
	const m = skin(), t1 = 1 - Math.min(0.4, round / (y1 - y0)), levels = [ring(0, 0, y0), ring(t1, 0, y0 + (y1 - y0) * t1)];
	for (const a of [0.35, 0.7, 1]) levels.push(ring(1, round * (1 - Math.cos(a * Math.PI / 2)), y1 - round * (1 - Math.sin(a * Math.PI / 2))));
	levels.push(ring(1, round + Math.max(0.01, Math.min(0.3, w1 * 0.25, (f1 - b1) * 0.3 - round)), y1 + crown));
	levels.forEach(l => m.at.push(...l));
	m.faces.push(...cover(levels[0]).map(([a, b, c]) => [a, c, b, main]), ...cover(levels.at(-1)).map(([a, b, c]) => [a, b, c, roof].map((q, i) => i < 3 ? q + (levels.length - 1) * 8 : q)));
	for (let i = 1; i + 1 < levels.length; i++) for (let k = 0; k < 8; k++) quad(m, i * 8 + k, i * 8 + (k + 1) % 8, (i + 1) * 8 + (k + 1) % 8, (i + 1) * 8 + k, roof);
	const high = length(sub(levels[1][0], levels[0][0]));
	for (let k = 0; k < 8; k++) {
		const [a, b, c, d] = [levels[0][k], levels[0][(k + 1) % 8], levels[1][(k + 1) % 8], levels[1][k]], side = ['front', '', 'sides', '', 'back', '', 'sides', ''][k];
		if (!side || !which.includes(side)) { quad(m, k, (k + 1) % 8, 8 + (k + 1) % 8, 8 + k, main); continue; }
		// A pane for each gap between the posts, with the frame round it in the same plane.
		const long = (length(sub(b, a)) + length(sub(c, d))) / 2, p = pillar / long, ends = [0, p], backwards = k === 6;
		if (side === 'sides') for (const at of stand.map(q => backwards ? 1 - q : q).sort((x, y) => x - y)) ends.push(clamp(at - p / 2, p, 1 - p), clamp(at + p / 2, p, 1 - p));
		ends.push(1 - p, 1);
		const ups = [0, clamp(sill / high, 0, 0.8), clamp(1 - head / high, 0.2, 1), 1], base = m.at.length;
		for (const v of ups) for (const u of ends) m.at.push(add(by(add(by(a, 1 - u), by(b, u)), 1 - v), by(add(by(d, 1 - u), by(c, u)), v)));
		for (let j = 0; j < 3; j++) for (let i = 0; i + 1 < ends.length; i++) quad(m, base + j * ends.length + i, base + j * ends.length + i + 1, base + (j + 1) * ends.length + i + 1, base + (j + 1) * ends.length + i, j === 1 && i % 2 === 1 ? glass : main);
	}
	return m;
}

function box(s, paint) {
	const at = list(s, 'at', 3), size = list(s, 'size', 3).map(Math.abs), r = Math.min(num(s, 'round', 0.02, 0, 5), ...size.map(n => n / 2 - 1e-4)), [tw, tl] = list(s, 'top', 2, [1, 1]), shift = num(s, 'shift', 0), colour = paint(s.color), n = r > 0.012 ? (r > 0.08 ? 4 : 2) : r > 0 ? 1 : 0;
	const m = skin(), found = new Map(), half = size.map(q => q / 2 - r), steps = n ? [...Array.from({ length: n + 1 }, (_, i) => [-1, i / n - 1]), ...Array.from({ length: n + 1 }, (_, i) => [1, i / n])] : [[-1, 0], [1, 0]];
	const corner = q => {
		const way = q.map(([, e]) => e), tan = way.map(e => Math.tan(e * Math.PI / 4)), l = length(tan) || 1, p = q.map(([side], i) => side * half[i] + (n ? tan[i] / l * r : 0)), key = p.map(x => Math.round(x * 1e5)).join();
		if (!found.has(key)) { found.set(key, m.at.length); const t = p[1] / size[1] + 0.5; m.at.push([p[0] * (1 + (tw - 1) * t), p[1], p[2] * (1 + (tl - 1) * t) - shift * t]); }
		return found.get(key);
	};
	for (let k = 0; k < 3; k++) for (const side of [-1, 1]) for (let i = 0; i + 1 < steps.length; i++) for (let j = 0; j + 1 < steps.length; j++) {
		const q = (a, b) => { const c = []; c[k] = [side, n ? side : 0]; c[(k + 1) % 3] = a; c[(k + 2) % 3] = b; return corner(c); };
		const four = [q(steps[i], steps[j]), q(steps[i + 1], steps[j]), q(steps[i + 1], steps[j + 1]), q(steps[i], steps[j + 1])];
		quad(m, ...(side > 0 ? four : four.reverse()), colour);
	}
	return placed(m, s, at);
}

/** Turns a shape round its own middle and puts it where it belongs. */
function placed(m, s, at) {
	const [x, y, z] = list(s, 'turn', 3, [0, 0, 0]).map(a => a * Math.PI / 180), rot = (p, i, j, a) => { const c = Math.cos(a), t = Math.sin(a), q = [...p]; q[i] = p[i] * c - p[j] * t; q[j] = p[i] * t + p[j] * c; return q; };
	const to = P(at);
	m.at = m.at.map(p => add(rot(rot(rot(p, 0, 1, -z), 1, 2, x), 2, 0, y), to));
	return m;
}

const PLANES = { side: ([a, u], d) => [d, u, a], front: ([r, u], d) => [r, u, d], top: ([r, a], d) => [r, d, a] };
function slab(s, paint) {
	const plane = PLANES[s.plane ?? 'side'];
	if (!plane) fail(s, '"plane" is "side" (points are [ahead, up]), "front" ([right, up]) or "top" ([right, ahead]).');
	let ring = points(s, 'outline', 2, 3).map(p => [...p]), from = num(s, 'from', undefined), to = num(s, 'to', undefined);
	if (from > to) [from, to] = [to, from];
	if (to - from < 0.004) fail(s, '"from" and "to" say how far it reaches across, and need some space between them.');
	const area = ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
	if (Math.abs(area) < 1e-5) fail(s, 'its "outline" has no area.');
	if (area < 0) ring.reverse();
	const soft = num(s, 'corner', 0, 0, 3);
	if (soft > 0) ring = ring.flatMap((p, i) => {
		const a = ring.at(i - 1), b = ring[(i + 1) % ring.length], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), d = Math.min(soft, la * 0.48, lb * 0.48);
		const u = [(a[0] - p[0]) / (la || 1), (a[1] - p[1]) / (la || 1)], v = [(b[0] - p[0]) / (lb || 1), (b[1] - p[1]) / (lb || 1)];
		if (u[0] * v[0] + u[1] * v[1] < -0.985 || d < 0.004) return [p];
		return [0, 0.25, 0.5, 0.75, 1].map(t => [0, 1].map(k => (1 - t) ** 2 * (p[k] + u[k] * d) + 2 * t * (1 - t) * p[k] + t * t * (p[k] + v[k] * d)));
	});
	const r = Math.min(num(s, 'round', 0.02, 0, 1), (to - from) / 2 - 0.001), inset = d => ring.map((p, i) => {
		const a = ring.at(i - 1), b = ring[(i + 1) % ring.length], na = unit([p[1] - a[1], a[0] - p[0], 0]), nb = unit([b[1] - p[1], p[0] - b[0], 0]), n = add(na, nb), l = Math.max(0.5, dot(n, n) / 2);
		return [p[0] - n[0] / l * d, p[1] - n[1] / l * d];
	});
	const colour = paint(s.color), sides = s.side_color ? paint(s.side_color) : colour, steps = r > 0.03 ? [0, 0.3, 0.65, 1] : r > 0 ? [0, 1] : [0];
	const levels = [...steps.map(t => [from + r * (1 - Math.cos((t) * Math.PI / 2)) * 1, r * (1 - Math.sin(t * Math.PI / 2))]), ...[...steps].reverse().map(t => [to - r * (1 - Math.cos(t * Math.PI / 2)), r * (1 - Math.sin(t * Math.PI / 2))])];
	// The ends of the quarter circles: flat on the face, and straight on the edge.
	const rings = (r > 0 ? levels : [[from, 0], [to, 0]]).map(([d, off]) => inset(off).map(p => P(plane(p, d))));
	const m = skin(), flat = ears(rings === null ? [] : inset(r > 0 ? r : 0)), n = ring.length;
	rings.forEach(q => m.at.push(...q));
	for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) quad(m, i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k, colour);
	const last = (rings.length - 1) * n;
	for (const [a, b, c] of flat) m.faces.push([a, c, b, sides], [last + a, last + b, last + c, sides]);
	if (s.turn) { const mid = by(m.at.reduce(add, [0, 0, 0]), 1 / m.at.length); m.at = m.at.map(p => sub(p, mid)); return placed(m, s, P(mid)); }
	return m;
}

const AXES = { up: [0, 1, 0], right: [1, 0, 0], ahead: [0, 0, -1], back: [0, 0, 1], front: [0, 0, -1], left: [-1, 0, 0], down: [0, -1, 0] };
function way(s, key, or) {
	const w = s[key] ?? or, v = typeof w === 'string' ? AXES[w] : Array.isArray(w) && w.length === 3 && w.every(Number.isFinite) && length(w) > 0 ? unit(P(w)) : null;
	if (!v) fail(s, `"${key}" is one of ${Object.keys(AXES).join(', ')}, or a direction like [0, 0.3, 1].`);
	return v;
}
const beside = n => { const u = unit(cross(Math.abs(n[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0], n)); return [u, cross(n, u)]; };

/** A profile [radius, how far along] that goes once round an axis. */
function turned(at, n, profile, sides, colours) {
	const [u, v] = beside(n), m = skin(), ring = (r, h) => Array.from({ length: sides }, (_, i) => { const a = Math.PI * 2 * i / sides; return add(add(at, by(n, h)), add(by(u, Math.cos(a) * r), by(v, Math.sin(a) * r))); });
	const rows = profile.map(([r, h]) => { const from = m.at.length; if (r < 1e-4) m.at.push(add(at, by(n, h))); else m.at.push(...ring(r, h)); return [from, r < 1e-4]; });
	for (let i = 0; i + 1 < rows.length; i++) {
		const [a, pa] = rows[i], [b, pb] = rows[i + 1], c = colours(i);
		for (let k = 0; k < sides; k++) { const k1 = (k + 1) % sides; if (pa && pb) continue; if (pa) m.faces.push([a, b + k1, b + k, c]); else if (pb) m.faces.push([a + k, a + k1, b, c]); else quad(m, a + k, a + k1, b + k1, b + k, c); }
	}
	return m;
}

function cylinder(s, paint) {
	const a = P(list(s, 'from', 3)), b = P(list(s, 'to', 3)), long = length(sub(b, a)), [r0, r1] = typeof s.r === 'number' ? [s.r, s.r] : list(s, 'r', 2), sides = clamp(Math.round(num(s, 'sides', 14, 3, 48)), 3, 48), soft = Math.min(num(s, 'round', 0, 0, 1), long * 0.45, Math.max(r0, r1) * 0.9), c = paint(s.color), cap = s.end_color ? paint(s.end_color) : c;
	if (long < 0.003 || Math.max(r0, r1) < 0.002) fail(s, 'it needs two different ends "from" and "to", and a radius "r".');
	const profile = [[0, 0]];
	if (soft && r0 > soft) profile.push([r0 - soft, 0], [r0 - soft * 0.3, soft * 0.3], [r0, soft]); else profile.push([r0, 0]);
	if (soft && r1 > soft) profile.push([r1, long - soft], [r1 - soft * 0.3, long - soft * 0.3], [r1 - soft, long]); else profile.push([r1, long]);
	profile.push([0, long]);
	return turned(a, unit(sub(b, a)), profile, sides, i => i === 0 || i === profile.length - 2 ? cap : c);
}

function ball(s, paint) {
	const at = list(s, 'at', 3), size = (typeof s.size === 'number' ? [s.size, s.size, s.size] : list(s, 'size', 3)).map(n => Math.abs(n) / 2), sides = clamp(Math.round(num(s, 'sides', 16, 6, 40)), 6, 40), rows = Math.max(4, Math.round(sides / 2)), c = paint(s.color), from = num(s, 'cut', -1, -1, 0.95);
	const profile = [];
	for (let i = 0; i <= rows; i++) { const h = Math.sin(-Math.PI / 2 + Math.PI * i / rows); if (h > from + 0.02) profile.push([Math.sqrt(Math.max(0, 1 - h * h)), h]); }
	if (from > -1) profile.unshift([0, from], [Math.sqrt(1 - from * from), from]);
	const m = turned([0, 0, 0], [0, 1, 0], profile, sides, () => c);
	m.at = m.at.map(p => [p[0] * size[0], p[1] * size[1], p[2] * size[2]]);
	return placed(m, s, at);
}

function lathe(s, paint) {
	const at = P(list(s, 'at', 3)), profile = points(s, 'profile', 2, 2).map(([r, h]) => [Math.abs(r), h]), c = paint(s.color), colours = s.colors ? s.colors.map(paint) : null;
	if (profile[0][0] > 1e-4) { profile.unshift([0, profile[0][1]]); colours?.unshift(colours[0]); }
	if (profile.at(-1)[0] > 1e-4) { profile.push([0, profile.at(-1)[1]]); colours?.push(colours.at(-1)); }
	return turned(at, way(s, 'axis', 'up'), profile, clamp(Math.round(num(s, 'sides', 20, 3, 48)), 3, 48), i => colours?.[Math.min(i, colours.length - 1)] ?? c);
}

function tube(s, paint) {
	let path = points(s, 'path', 3, 2).map(P);
	const r = num(s, 'r', 0.03, 0.003, 1), sides = clamp(Math.round(num(s, 'sides', 8, 3, 24)), 3, 24), closed = s.closed === true, c = paint(s.color);
	if (s.smooth !== false && path.length > 2) {
		const get = i => closed ? path[(i + path.length) % path.length] : path[clamp(i, 0, path.length - 1)], more = [];
		for (let i = 0; i < path.length - (closed ? 0 : 1); i++) for (let k = 0; k < 4; k++) { const t = k / 4, [a, b, d, e] = [get(i - 1), get(i), get(i + 1), get(i + 2)]; more.push([0, 1, 2].map(j => 0.5 * (2 * b[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * d[j] - e[j]) * t * t + (3 * b[j] - a[j] - 3 * d[j] + e[j]) * t ** 3))); }
		if (!closed) more.push(path.at(-1));
		path = more;
	}
	const n = path.length, along = path.map((_, i) => unit(sub(path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], path[closed ? (i - 1 + n) % n : Math.max(0, i - 1)])));
	let [u] = beside(along[0]);
	const rings = path.map((p, i) => { u = unit(sub(u, by(along[i], dot(u, along[i])))); const v = cross(along[i], u); return Array.from({ length: sides }, (_, k) => { const a = Math.PI * 2 * k / sides; return add(p, add(by(u, Math.cos(a) * r), by(v, Math.sin(a) * r))); }); });
	const m = loft(rings, () => c, [c, c], closed);
	if (closed) for (let k = 0; k < sides; k++) quad(m, (n - 1) * sides + k, (n - 1) * sides + (k + 1) % sides, (k + 1) % sides, k, c);
	return m;
}

const KINDS = { head: 'headlamp', tail: 'taillamp', amber: 'amber', red: 'red', blue: 'blue', white: 'white' };
function lamp(s, paint) {
	const at = P(list(s, 'at', 3)), kind = s.kind ?? 'head', lens = paint(s.color ?? (KINDS[kind] || fail(s, `"kind" is one of ${Object.keys(KINDS).join(', ')}.`))), ring = s.ring === null || s.ring === false ? null : paint(s.ring ?? 'steel'), n = way(s, 'facing', kind === 'tail' ? 'back' : 'front'), deep = num(s, 'deep', 0.08, 0.005, 2);
	if (s.size) {
		const [w, h] = list(s, 'size', 2), m = box({ shape: 'lamp', name: s.name, at: [0, 0, 0], size: [w, h, deep], round: Math.min(0.025, w / 4, h / 4) }, () => lens), all = [m], [u, v] = frame(n);
		if (ring !== null) all.push(box({ shape: 'lamp', at: [0, 0, -0.015], size: [w + 0.05, h + 0.05, deep], round: Math.min(0.03, w / 4, h / 4) }, () => ring));
		return joined(all.map(q => ({ ...q, at: q.at.map(p => add(at, add(add(by(u, p[0]), by(v, p[1])), by(n, -p[2])))) })));
	}
	const r = num(s, 'r', 0.11, 0.01, 1), bulge = num(s, 'bulge', 0.3, 0, 1) * r, rim = ring === null ? 0 : Math.max(0.012, r * 0.16), sides = clamp(Math.round(num(s, 'sides', 16, 4, 40)), 4, 40);
	const profile = [[0, -deep], [r + rim, -deep], [r + rim, 0], ...(rim ? [[r + rim * 0.5, 0.014], [r, 0.004]] : []), [r * 0.72, bulge * 0.66], [r * 0.38, bulge * 0.93], [0, bulge]];
	return turned(at, n, profile, sides, i => ring !== null && i < 4 ? ring : lens);
}

/** What is to the right and up for somebody who looks at a thing that faces them. */
function frame(n) { const up = Math.abs(n[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0], u = unit(cross(up, n)); return [u, cross(n, u)]; }

const joined = all => { const m = skin(); for (const q of all) { const from = m.at.length; m.at.push(...q.at); m.faces.push(...q.faces.map(([a, b, c, k]) => [a + from, b + from, c + from, k])); } return m; };

/** A flat board with a picture of its own: {…, sign: the corners that show it}. */
function sign(s, paint) {
	const at = P(list(s, 'at', 3)), [w, h] = list(s, 'size', 2), n = way(s, 'facing', 'back'), thick = num(s, 'thick', 0.02, 0.002, 1), [u0, v0] = frame(n), a = num(s, 'tilt', 0, -180, 180) * Math.PI / 180, u = add(by(u0, Math.cos(a)), by(v0, Math.sin(a))), v = sub(by(v0, Math.cos(a)), by(u0, Math.sin(a)));
	const m = skin(), edge = paint(s.color ?? 'steel'), q = (x, y, z) => m.at.push(add(add(at, by(n, z)), add(by(u, x * w / 2), by(v, y * h / 2)))) - 1;
	const f = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => q(x, y, 0)), b = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => q(x, y, -thick));
	quad(m, ...f, 'front');
	quad(m, b[3], b[2], b[1], b[0], s.both ? 'back' : edge);
	for (let i = 0; i < 4; i++) quad(m, b[i], b[(i + 1) % 4], f[(i + 1) % 4], f[i], edge);
	return { ...m, sign: { w, h, front: f, back: b } };
}

export const SHAPES = { body, cabin, box, slab, cylinder, ball, lathe, tube, lamp, sign };

/** All copies of one shape: itself, its repeats, and their mirror images on the other side. */
export function make(s, paint) {
	if (!s || typeof s !== 'object' || !SHAPES[s.shape]) throw new Wrong(`I don't know the shape "${s?.shape}". There are: ${Object.keys(SHAPES).join(', ')}.`);
	const one = SHAPES[s.shape](s, paint), all = [one];
	if (s.repeat) {
		const many = s.repeat.count, step = s.repeat.step;
		if (!Number.isInteger(many) || many < 1 || many > 60 || !Array.isArray(step) || step.length !== 3 || !step.every(Number.isFinite)) fail(s, '"repeat" is {"count": 5, "step": [right, up, ahead]}.');
		for (let i = 1; i < many; i++) all.push({ ...one, at: one.at.map(p => add(p, by(P(step), i))) });
	}
	if (s.mirror) for (const m of [...all]) all.push({ ...m, at: m.at.map(([x, y, z]) => [-x, y, z]), mirrored: true });
	return all.map(m => {
		if (!m.at.every(p => p.every(Number.isFinite))) fail(s, 'some of its numbers don\'t work together.');
		// Every skin is closed, so what it holds says whether it is inside out.
		const holds = m.faces.reduce((sum, [a, b, c]) => sum + dot(m.at[a], cross(m.at[b], m.at[c])), 0);
		return holds < 0 ? { ...m, faces: m.faces.map(([a, b, c, k]) => [a, c, b, k]) } : m;
	});
}
export { Wrong };
