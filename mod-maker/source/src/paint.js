// A small canvas: shapes with soft edges, text, patterns and other pictures on it, and changes to all of its colours.
import { strokes } from './font.js';

export const canvas = (w, h) => ({ w, h, data: new Uint8ClampedArray(w * h * 4) });
export const copy = p => ({ w: p.w, h: p.h, data: new Uint8ClampedArray(p.data) });

const NAMED = { black: '#101012', white: '#f7f5ef', red: '#d8322a', orange: '#f07a1c', yellow: '#f2c40f', green: '#2fae4e', blue: '#2f62d8', purple: '#7a3fc0', pink: '#ec7fb4', brown: '#7a4a2a', grey: '#8a8f98', gray: '#8a8f98', silver: '#c2cad4', gold: '#ffcb45', cream: '#f4ead2', navy: '#1c2a52', teal: '#1f8f8a' };
export function colour(what) {
	const text = typeof what === 'string' ? NAMED[what.toLowerCase()] || what : '';
	const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text)?.[1];
	if (!hex) throw new Error(`"${what}" isn't a colour. Write it like "#f2c40f".`);
	const long = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex;
	return [0, 2, 4, 6].map(i => i < long.length ? parseInt(long.slice(i, i + 2), 16) : 255);
}

function put(p, x, y, [r, g, b], a) {
	if (a <= 0) return;
	const i = (y * p.w + x) * 4, d = p.data, under = d[i + 3] / 255, all = a + under * (1 - a);
	d[i] = (r * a + d[i] * under * (1 - a)) / all;
	d[i + 1] = (g * a + d[i + 1] * under * (1 - a)) / all;
	d[i + 2] = (b * a + d[i + 2] * under * (1 - a)) / all;
	d[i + 3] = all * 255;
}

/** Fills wherever `away`, the distance to the shape's edge in pixels, is below zero. `inks` gives the colour of a pixel. */
function fill(p, [x0, y0, x1, y1], away, inks, clear = 1) {
	const from = [Math.max(0, Math.floor(x0 - 1)), Math.max(0, Math.floor(y0 - 1))], to = [Math.min(p.w - 1, Math.ceil(x1 + 1)), Math.min(p.h - 1, Math.ceil(y1 + 1))];
	for (let y = from[1]; y <= to[1]; y++) for (let x = from[0]; x <= to[0]; x++) {
		const cover = Math.min(1, Math.max(0, 0.5 - away(x + 0.5, y + 0.5)));
		if (cover > 0) {
			const ink = typeof inks === 'function' ? inks(x + 0.5, y + 0.5) : inks;
			put(p, x, y, ink, cover * clear * ink[3] / 255);
		}
	}
}

const to_line = (x, y, [ax, ay], [bx, by]) => {
	const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
	return Math.hypot(x - ax - dx * t, y - ay - dy * t);
};

export function polygon(p, points, ink, clear, band = 0) {
	const xs = points.map(q => q[0]), ys = points.map(q => q[1]);
	fill(p, [Math.min(...xs) - band, Math.min(...ys) - band, Math.max(...xs) + band, Math.max(...ys) + band], (x, y) => {
		let inside = false, near = Infinity;
		for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
			const a = points[i], b = points[j];
			if (a[1] > y !== b[1] > y && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
			near = Math.min(near, to_line(x, y, a, b));
		}
		return band ? near - band / 2 : inside ? -near : near;
	}, ink, clear);
}

export function line(p, points, thick, ink, clear) {
	const xs = points.map(q => q[0]), ys = points.map(q => q[1]), half = thick / 2;
	fill(p, [Math.min(...xs) - half, Math.min(...ys) - half, Math.max(...xs) + half, Math.max(...ys) + half], (x, y) => {
		let near = points.length === 1 ? Math.hypot(x - points[0][0], y - points[0][1]) : Infinity;
		for (let i = 0; i + 1 < points.length; i++) near = Math.min(near, to_line(x, y, points[i], points[i + 1]));
		return near - half;
	}, ink, clear);
}

export function ellipse(p, [cx, cy], rx, ry, ink, clear, band = 0) {
	fill(p, [cx - rx - band, cy - ry - band, cx + rx + band, cy + ry + band], (x, y) => {
		const dx = x - cx, dy = y - cy, k = Math.hypot(dx / rx, dy / ry), g = Math.hypot(dx / (rx * rx), dy / (ry * ry));
		const away = g > 1e-9 ? k * (k - 1) / g : -Math.min(rx, ry);
		return band ? Math.abs(away) - band / 2 : away;
	}, ink, clear);
}

export function box(p, [cx, cy], w, h, ink, { corner = 0, turn = 0, clear = 1, band = 0 } = {}) {
	const r = Math.min(corner, w / 2, h / 2), c = Math.cos(turn), s = Math.sin(turn), far = Math.hypot(w, h) / 2 + band;
	fill(p, [cx - far, cy - far, cx + far, cy + far], (x, y) => {
		const dx = Math.abs((x - cx) * c + (y - cy) * s) - w / 2 + r, dy = Math.abs(-(x - cx) * s + (y - cy) * c) - h / 2 + r;
		const away = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
		return band ? Math.abs(away) - band / 2 : away;
	}, ink, clear);
}

/** Text with its middle at a place. Returns how wide it became. */
export function text(p, words, [cx, cy], high, ink, { weight = 0.17, slant = 0, turn = 0, spacing = 0.28, width = 1, clear = 1, align = 'center', most = Infinity, more = 0 } = {}) {
	const { lines, wide } = strokes(String(words), spacing + weight * 0.4, slant);
	if (wide * high * width > most) high = most / (wide * width);
	const c = Math.cos(turn), s = Math.sin(turn), off = align === 'left' ? 0 : align === 'right' ? wide : wide / 2, thick = high * (weight + more);
	for (const one of lines) line(p, one.map(([x, y]) => {
		const dx = (x - off) * high * width, dy = -(y - 0.5) * high * (1 - weight);
		return [cx + dx * c - dy * s, cy + dx * s + dy * c];
	}), thick, ink, clear);
	return wide * high * width;
}

/** Lays another picture over a part of this one. */
export function picture(p, other, [cx, cy], w, h, { turn = 0, clear = 1, flip = false } = {}) {
	const c = Math.cos(turn), s = Math.sin(turn), far = Math.hypot(w, h) / 2, small = shrunk(other, w, h);
	fill(p, [cx - far, cy - far, cx + far, cy + far], (x, y) => Math.max(Math.abs((x - cx) * c + (y - cy) * s) - w / 2, Math.abs(-(x - cx) * s + (y - cy) * c) - h / 2), (x, y) => {
		const u = ((x - cx) * c + (y - cy) * s) / w + 0.5, v = (-(x - cx) * s + (y - cy) * c) / h + 0.5;
		return sample(small, flip ? 1 - u : u, v);
	}, clear);
}

/** Halves a picture until it is less than twice as large as it is needed, so that nothing is skipped. */
function shrunk(p, w, h) {
	while (p.w >= w * 2 && p.h >= h * 2 && p.w > 1 && p.h > 1) {
		const half = canvas(p.w >> 1, p.h >> 1);
		for (let y = 0; y < half.h; y++) for (let x = 0; x < half.w; x++) {
			let all = 0;
			const sum = [0, 0, 0];
			for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
				const i = ((y * 2 + dy) * p.w + x * 2 + dx) * 4, a = p.data[i + 3];
				all += a;
				for (let k = 0; k < 3; k++) sum[k] += p.data[i + k] * a;
			}
			half.data.set([all ? sum[0] / all : 0, all ? sum[1] / all : 0, all ? sum[2] / all : 0, all / 4], (y * half.w + x) * 4);
		}
		p = half;
	}
	return p;
}

/** The colour at a place from 0 to 1, between the pixels around it. */
export function sample(p, u, v) {
	const x = Math.min(p.w - 1, Math.max(0, u * p.w - 0.5)), y = Math.min(p.h - 1, Math.max(0, v * p.h - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
	const out = [0, 0, 0, 0];
	for (const [dx, dy, by] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) {
		if (!by) continue;
		const i = (Math.min(p.h - 1, y0 + dy) * p.w + Math.min(p.w - 1, x0 + dx)) * 4, a = p.data[i + 3] * by;
		for (let k = 0; k < 3; k++) out[k] += p.data[i + k] * a;
		out[3] += a;
	}
	return out[3] > 0 ? [out[0] / out[3], out[1] / out[3], out[2] / out[3], out[3]] : out;
}

export function resized(p, w, h) {
	const made = canvas(w, h), from = shrunk(p, w, h);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) made.data.set(sample(from, (x + 0.5) / w, (y + 0.5) / h), (y * w + x) * 4);
	return made;
}

/** What is transparent gets the colour of what is beside it, so that no dark edge shows where the game blends the two. */
export function bleed(p, far = 6) {
	let edge = [];
	const done = new Uint8Array(p.w * p.h);
	for (let i = 0; i < done.length; i++) if (p.data[i * 4 + 3] > 0) { done[i] = 1; edge.push(i); }
	for (let n = 0; n < far && edge.length; n++) {
		const next = [];
		for (const i of edge) {
			const x = i % p.w;
			for (const j of [x > 0 ? i - 1 : -1, x < p.w - 1 ? i + 1 : -1, i - p.w, i + p.w]) if (j >= 0 && j < done.length && !done[j]) {
				done[j] = 1;
				p.data.copyWithin(j * 4, i * 4, i * 4 + 3);
				next.push(j);
			}
		}
		edge = next;
	}
	return p;
}

const wave = (x, y, seed) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 2147483647 ^ 12345); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
/** Soft noise from 0 to 1 that fits together at the edges after `round` steps. */
export function noise(x, y, seed, round = 1 << 20) {
	const x0 = Math.floor(x), y0 = Math.floor(y), s = t => t * t * (3 - 2 * t), fx = s(x - x0), fy = s(y - y0), at = (i, j) => wave(((x0 + i) % round + round) % round, ((y0 + j) % round + round) % round, seed);
	return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy;
}

const to_hsl = ([r, g, b]) => {
	r /= 255; g /= 255; b /= 255;
	const most = Math.max(r, g, b), least = Math.min(r, g, b), l = (most + least) / 2, d = most - least;
	if (d < 1e-6) return [0, 0, l];
	const s = d / (1 - Math.abs(2 * l - 1)), h = most === r ? ((g - b) / d + 6) % 6 : most === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return [h * 60, Math.min(1, s), l];
};
const to_rgb = ([h, s, l]) => {
	const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
	const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
	return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
};

/** Changes the colours of a whole picture. `only_hues` [from, to] leaves everything else as it is; grey has no hue, so it stays too. */
export function adjust(p, { hue = 0, set_hue, saturation = 1, brightness = 1, contrast = 1, tint, tint_amount = 0.5, only_hues, invert = false }) {
	const over = tint ? colour(tint) : null;
	for (let i = 0; i < p.data.length; i += 4) {
		if (!p.data[i + 3]) continue;
		const was = [p.data[i], p.data[i + 1], p.data[i + 2]];
		let [h, s, l] = to_hsl(was), much = 1;
		if (only_hues) {
			const [from, to] = only_hues, wide = ((to - from) % 360 + 360) % 360, off = ((h - from) % 360 + 360) % 360;
			const out = off <= wide ? 0 : Math.min(off - wide, 360 - off);
			much = Math.max(0, 1 - out / 12) * Math.min(1, s / 0.08);
			if (!much) continue;
		}
		h = ((set_hue ?? h) + hue + 720) % 360;
		let now = to_rgb([h, Math.min(1, s * saturation), l]).map(c => ((c - 128) * contrast + 128) * brightness);
		if (invert) now = now.map(c => 255 - c);
		if (over) {
			const light = (0.3 * now[0] + 0.59 * now[1] + 0.11 * now[2]) / 150;
			now = now.map((c, k) => c + (Math.min(255, over[k] * light) - c) * tint_amount);
		}
		for (let k = 0; k < 3; k++) p.data[i + k] = was[k] + (now[k] - was[k]) * much;
	}
	return p;
}

export const star = ([cx, cy], r, points = 5, inner = 0.42, turn = 0) => Array.from({ length: points * 2 }, (_, i) => { const a = Math.PI * i / points - Math.PI / 2 + turn, k = i % 2 ? r * inner : r; return [cx + Math.cos(a) * k, cy + Math.sin(a) * k]; });

const two = (what, key, op) => { if (!Array.isArray(what) || what.length !== 2 || !what.every(Number.isFinite)) throw new Error(`"${key}" of a ${op.draw} must be two numbers, like [0.5, 0.8].`); return what; };
const some = (what, key, op, least) => { if (!Array.isArray(what) || what.length < least || !what.every(q => Array.isArray(q) && q.length === 2 && q.every(Number.isFinite))) throw new Error(`"${key}" of a ${op.draw} must be a list of at least ${least} points, like [[0, 0], [1, 0.5]].`); return what; };

export const DRAWS = ['box', 'circle', 'polygon', 'line', 'text', 'star', 'stripes', 'checks', 'flames', 'gradient', 'noise', 'picture'];

/**
 * Draws a list of things. `to` turns a place of theirs into pixels and `scale` a length, so that the same list works in pixels and in metres on a car.
 * `area` is what they are kept to, in pixels: [left, top, right, bottom]. `open` fetches a picture by its path.
 */
export function draw(p, ops, { to = q => q, scale = 1, area = [0, 0, p.w, p.h], open, turn_way = 1, told = [] } = {}) {
	if (!Array.isArray(ops)) throw new Error('"draw" must be a list, like [{"draw": "box", ...}].');
	const part = area[0] === 0 && area[1] === 0 && area[2] === p.w && area[3] === p.h ? p : cut(p, area), back = [part === p ? 0 : area[0], part === p ? 0 : area[1]];
	const at = q => { const [x, y] = to(q); return [x - back[0], y - back[1]]; }, all = [[0, 0], [part.w, 0], [part.w, part.h], [0, part.h]];
	for (const op of ops) {
		if (!op || !DRAWS.includes(op.draw)) throw new Error(`I can't draw "${op?.draw}". I can draw: ${DRAWS.join(', ')}.`);
		const ink = op.draw === 'picture' ? null : colour(op.color ?? '#101012'), clear = op.opacity ?? 1, turn = (op.turn || 0) * Math.PI / 180 * turn_way, band = (op.outline || 0) * scale;
		const size = () => (typeof op.size === 'number' ? [op.size, op.size] : two(op.size, 'size', op)).map(n => Math.abs(n) * scale);
		switch (op.draw) {
			case 'box': { const [w, h] = size(); box(part, at(two(op.at, 'at', op)), w, h, ink, { corner: (op.corner || 0) * scale, turn, clear, band }); break; }
			case 'circle': { const [w, h] = size(); ellipse(part, at(two(op.at, 'at', op)), w / 2, h / 2, ink, clear, band); break; }
			case 'polygon': polygon(part, some(op.points, 'points', op, 3).map(at), ink, clear, band); break;
			case 'line': line(part, some(op.points, 'points', op, 2).map(at), (op.thick ?? 0.03 * (scale === 1 ? 100 : 1)) * scale, ink, clear); break;
			case 'star': polygon(part, star(at(two(op.at, 'at', op)), size()[0] / 2, op.count || 5, op.inner || 0.42, turn), ink, clear, band); break;
			case 'text': {
				const high = (op.high ?? (typeof op.size === 'number' ? op.size : 0)) * scale;
				if (!(high > 0) || typeof op.text !== 'string') throw new Error('A text needs "text" and "high", the height of its letters.');
				const more = { weight: op.weight, slant: op.slant, turn, spacing: op.spacing, width: op.width, clear, align: op.align, most: Math.min(op.most ? op.most * scale : Infinity, (Math.abs(Math.sin(turn)) > 0.7 ? part.h : part.w) * 0.96) };
				if (op.edge) text(part, op.text, at(two(op.at, 'at', op)), high, colour(op.edge), { ...more, more: 0.16 });
				const wide = text(part, op.text, at(two(op.at, 'at', op)), high, ink, more), [x] = at(two(op.at, 'at', op)), left = x - wide * ({ left: 0, right: 1 }[op.align] ?? 0.5);
				if (Math.abs(Math.sin(turn)) < 0.1 && (left < (op.edge ? high * 0.08 : 0) - 1 || left + wide > part.w + 1 - (op.edge ? high * 0.08 : 0))) told.push(`The text "${op.text}" runs over the edge. Move it, or make it smaller.`);
				break;
			}
			case 'stripes': case 'checks': {
				const usual = scale === 1 ? 12 : 0.1, wide = (op.thick ?? op.each ?? usual) * scale, gap = (op.gap ?? op.thick ?? op.each ?? usual) * scale, c = Math.cos(turn), s = Math.sin(turn), other = op.second ? colour(op.second) : null;
				if (!(wide > 0) || wide + gap < 1) throw new Error(`"thick" of the ${op.draw} is too small.`);
				const [cx, cy] = op.at ? at(op.at) : [0, 0], lies = op.size && op.at ? size() : null;
				const shape = lies ? [[cx - lies[0] / 2, cy - lies[1] / 2], [cx + lies[0] / 2, cy - lies[1] / 2], [cx + lies[0] / 2, cy + lies[1] / 2], [cx - lies[0] / 2, cy + lies[1] / 2]] : all;
				const none = [0, 0, 0, 0];
				polygon(part, shape, (x, y) => {
					const u = (x - cx) * c + (y - cy) * s, v = -(x - cx) * s + (y - cy) * c, on = op.draw === 'stripes' ? ((u % (wide + gap)) + wide + gap) % (wide + gap) < wide : (Math.floor(u / wide) + Math.floor(v / wide)) % 2 === 0;
					return on ? ink : other || none;
				}, clear);
				break;
			}
			case 'flames': {
				// From `at`, the front edge, backwards: tongues of fire, each of them a curved spike.
				const [w, h] = size(), [cx, cy] = at(two(op.at, 'at', op)), many = op.count || 5, way = op.way === 'left' || op.flip ? -1 : 1, colours = [ink, colour(op.second || '#f2c40f')];
				colours.forEach((c, k) => {
					const less = 1 - k * 0.35;
					for (let i = 0; i < many; i++) {
						const mid = cy - h / 2 + h * (i + 0.5) / many, half = h / many * 0.62 * less, long = w * less * (0.62 + 0.38 * wave(i, 3, op.seed || 1)), rise = h * 0.10 * (i % 2 ? 1 : -1), up = [], down = [];
						for (let n = 0; n <= 10; n++) {
							const t = n / 10, thin = half * (1 - t) ** 0.8, bend = Math.sin(t * Math.PI * 1.4) * rise;
							up.push([cx + way * long * t, mid - thin + bend]);
							down.unshift([cx + way * long * t, mid + thin + bend]);
						}
						polygon(part, [...up, ...down], c, clear);
					}
				});
				break;
			}
			case 'gradient': {
				const other = colour(op.second || '#ffffff'), c = Math.sin(turn), s = Math.cos(turn), far = Math.abs(c) * part.w + Math.abs(s) * part.h;
				polygon(part, op.at && op.size ? (() => { const [w, h] = size(), [x, y] = at(op.at); return [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]]; })() : all, (x, y) => {
					const t = Math.min(1, Math.max(0, ((x - part.w / 2) * c + (y - part.h / 2) * s) / far + 0.5));
					return [0, 1, 2, 3].map(k => ink[k] + (other[k] - ink[k]) * t);
				}, clear);
				break;
			}
			case 'noise': {
				const steps = Math.max(1, Math.round(part.w / Math.max(1, (op.each ?? 8) * scale))), much = op.amount ?? 0.3, seed = op.seed || 1;
				for (let y = 0; y < part.h; y++) for (let x = 0; x < part.w; x++) {
					const u = (x + 0.5) / part.w * steps, v = (y + 0.5) / part.w * steps, n = noise(u, v, seed, steps) * 0.65 + noise(u * 2, v * 2, seed + 7, steps * 2) * 0.35, i = (y * part.w + x) * 4;
					if (op.color) put(part, x, y, ink, Math.max(0, n - 1 + much * 1.5) / Math.max(0.01, much) * clear);
					else if (part.data[i + 3]) for (let k = 0; k < 3; k++) part.data[i + k] *= 1 + (n - 0.5) * 2 * much;
				}
				break;
			}
			case 'picture': {
				if (!open || typeof op.path !== 'string') throw new Error('A picture needs "path".');
				const other = open(op.path, op), [w, h] = op.size ? size() : [other.w * scale, other.h * scale], fit = op.stretch ? [w, h] : (k => [other.w * k, other.h * k])(Math.min(w / other.w, h / other.h));
				picture(part, other, op.at ? at(two(op.at, 'at', op)) : [part.w / 2, part.h / 2], fit[0], fit[1], { turn, clear, flip: op.flip });
				break;
			}
		}
	}
	if (part !== p) paste(p, part, area);
	return p;
}

export function cut(p, [x0, y0, x1, y1]) {
	const made = canvas(x1 - x0, y1 - y0);
	for (let y = 0; y < made.h; y++) made.data.set(p.data.subarray(((y0 + y) * p.w + x0) * 4, ((y0 + y) * p.w + x1) * 4), y * made.w * 4);
	return made;
}
export function paste(p, part, [x0, y0]) {
	for (let y = 0; y < part.h; y++) if (y0 + y < p.h) p.data.set(part.data.subarray(y * part.w * 4, (y * part.w + Math.min(part.w, p.w - x0)) * 4), ((y0 + y) * p.w + x0) * 4);
}

/** Several pictures on one sheet, each with its name below it, over a chequered ground where they are transparent. */
export function sheet(list, { side = 256, across = 0 } = {}) {
	const many = across || Math.min(list.length, Math.ceil(Math.sqrt(list.length * 1.4))), rows = Math.ceil(list.length / many), under = 18, made = canvas(many * (side + 8) + 8, rows * (side + under + 8) + 8);
	box(made, [made.w / 2, made.h / 2], made.w + 4, made.h + 4, [44, 48, 56, 255]);
	list.forEach(({ name, picture: one }, i) => {
		const k = Math.min(side / one.w, side / one.h, Math.max(1, Math.floor(side / Math.max(one.w, one.h)))), w = Math.max(1, Math.round(one.w * k)), h = Math.max(1, Math.round(one.h * k));
		const x0 = 8 + (i % many) * (side + 8) + ((side - w) >> 1), y0 = 8 + Math.floor(i / many) * (side + under + 8) + ((side - h) >> 1), small = k > 1 ? null : resized(one, w, h);
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const grey = ((x >> 3) + (y >> 3)) % 2 ? 120 : 150, j = k > 1 ? (Math.floor(y / k) * one.w + Math.floor(x / k)) * 4 : (y * w + x) * 4, from = small || one, a = from.data[j + 3] / 255;
			made.data.set([0, 1, 2].map(c => from.data[j + c] * a + grey * (1 - a)).concat(255), ((y0 + y) * made.w + x0 + x) * 4);
		}
		text(made, name, [8 + (i % many) * (side + 8) + side / 2, 8 + Math.floor(i / many) * (side + under + 8) + side + 9], 9, [235, 235, 240, 255], { weight: 0.14, most: side - 4 });
	});
	return made;
}
