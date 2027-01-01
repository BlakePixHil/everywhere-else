// Takes pictures of a car much as the game draws it in its Classic look: lit at the corners, paint with decals over it, the game's own wheels' places.
import { canvas, colour, ellipse, sample, resized, paste, text, draw } from './paint.js';
import { LOOKS, bounds } from './glb.js';
import { V } from './shapes.js';

const SUN = V.unit([0.45, 0.8, 0.4]);
export const WHEELS = [[0.744, 0.331, -0.68], [0.727, 0.380, 0.66]];
const TYRE = 0.2;
export const VIEWS = { front: [215, 14], back: [325, 14], left: [270, 4], right: [90, 4], nose: [180, 6], tail: [0, 6], top: [180, 88], low_front: [205, 3], back_left: [325, 14], back_right: [35, 14], front_left: [215, 14], front_right: [145, 14] };

function wheels() {
	const all = { tyre: [], rim: [] };
	for (const [x, r, z] of WHEELS) for (const side of [-1, 1]) {
		const ring = (q, off) => Array.from({ length: 16 }, (_, i) => { const a = Math.PI * 2 * i / 16; return [side * (x + off), r + Math.cos(a) * q, z + Math.sin(a) * q]; });
		const strips = [[ring(r * 0.60, TYRE / 2), ring(r * 0.94, TYRE / 2), 'tyre'], [ring(r * 0.94, TYRE / 2), ring(r, TYRE / 2 - 0.03), 'tyre'], [ring(r, TYRE / 2 - 0.03), ring(r, -TYRE / 2), 'tyre'], [ring(r, -TYRE / 2), ring(0.001, -TYRE / 2), 'tyre'], [ring(0.001, TYRE / 2 - 0.02), ring(r * 0.60, TYRE / 2), 'rim']];
		for (const [a, b, what] of strips) for (let i = 0; i < 16; i++) {
			const j = (i + 1) % 16;
			for (const t of [[a[i], a[j], b[j]], [a[i], b[j], b[i]]]) {
				let n = V.cross(V.sub(t[1], t[0]), V.sub(t[2], t[0]));
				if (V.length(n) < 1e-9) continue;
				const mid = V.by(V.add(V.add(t[0], t[1]), t[2]), 1 / 3), out = what === 'rim' || a === strips[0]?.[0] ? [side, 0, 0] : V.sub(mid, [side * x, r, z]);
				if (V.dot(n, out) < 0) { t.reverse(); n = V.by(n, -1); }
				n = V.unit(n);
				all[what].push(...t.map(p => ({ p, n, uv: [0, 0], tone: null })));
			}
		}
	}
	return [{ look: 'tyre', corners: all.tyre }, { look: 'steel', corners: all.rim }];
}

/** One picture of a car. `view` is a name from VIEWS or [round it, up] in degrees: 0 is from behind, 90 from its right, 180 from the front. */
export function shoot(car, { view = 'front', w = 480, h = 360, night = false, ground = true, clear = false, close = 1, braking = false } = {}) {
	const S = 2, W = w * S, H = h * S, made = canvas(W, H), depth = new Float32Array(W * H).fill(Infinity);
	const [round, up] = (Array.isArray(view) ? view : VIEWS[view] || VIEWS.front).map(a => a * Math.PI / 180);
	const size = bounds(car.heaps), least = size.least.map((n, k) => Math.min(n, [-0.85, 0, -1.02][k])), most = size.most.map((n, k) => Math.max(n, [0.85, 0.7, 1.02][k])), mid = least.map((n, k) => (n + most[k]) / 2), reach = V.length(V.sub(most, least)) / 2;
	const eye_way = [Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up)], fov = 26 * Math.PI / 180, away = reach / Math.sin(fov / 2) * (w / h > 1.25 ? 0.80 : 0.95) / close, eye = V.add(mid, V.by(eye_way, away));
	const back = eye_way, right = V.unit(V.cross(Math.abs(back[1]) > 0.99 ? [0, 0, -1] : [0, 1, 0], back)), over = V.cross(back, right), f = H / 2 / Math.tan(fov / 2);
	const see = p => { const q = V.sub(p, eye), z = -V.dot(q, back); return [W / 2 + V.dot(q, right) / z * f, H / 2 - V.dot(q, over) / z * f, z]; };
	const dark = night ? [0.34, 0.38, 0.56] : [1, 1, 1];
	if (!clear) {
		draw(made, [night ? { draw: 'gradient', color: '#0c1230', second: '#2a3358' } : { draw: 'gradient', color: '#7fb4e4', second: '#e6eef2' }]);
		if (ground) {
			const g = (night ? [44, 50, 62] : [158, 164, 158]), flat = up > 0.02;
			if (flat) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
				const way = V.add(V.add(V.by(right, (x - W / 2) / f), V.by(over, (H / 2 - y) / f)), V.by(back, -1));
				if (way[1] > -1e-4) continue;
				const t = -eye[1] / way[1], px = eye[0] + way[0] * t, pz = eye[2] + way[2] * t, far = Math.min(1, t / (away * 5)), line = (Math.floor(px * 2) + Math.floor(pz * 2)) % 2 ? 1 : 0.965, d = Math.max(Math.abs(px) / 1.02, Math.abs(pz - mid[2]) / ((most[2] - least[2]) / 2 + 0.12)), shade = d < 1 ? 0.58 : d < 1.15 ? 0.58 + (d - 1) * 2.8 : 1, i = (y * W + x) * 4, sky = [made.data[i], made.data[i + 1], made.data[i + 2]];
				for (let k = 0; k < 3; k++) made.data[i + k] = g[k] * line * shade * (1 - far) + sky[k] * far;
			}
		}
	}
	const paint = colour(car.paint || LOOKS.paint[0]), under = colour(car.under || car.paint || LOOKS.paint[0]), split = car.split || [-10, 0];
	for (const heap of [...car.heaps, ...(car.wheels === false ? [] : wheels())]) {
		const painted = heap.look === 'paint' || heap.look === 'under', own = heap.look === 'tyre' ? [38, 38, 42] : painted ? null : heap.look ? colour(LOOKS[heap.look][0]) : heap.colour, shine = heap.look === 'tyre' ? 0 : heap.look ? LOOKS[heap.look][1] : heap.shine, decals = painted ? car.decals : heap.look ? null : heap.picture, lamps = painted ? car.lamps : null;
		for (let i = 0; i < heap.corners.length; i += 3) {
			const c = [heap.corners[i], heap.corners[i + 1], heap.corners[i + 2]], s = c.map(q => see(q.p));
			if (s.some(q => q[2] < 0.05)) continue;
			const area = (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[1][1] - s[0][1]) * (s[2][0] - s[0][0]);
			if (area >= 0) continue;		// its back is to us, and the game doesn't draw that either
			const lit = c.map(({ p, n }) => { const eye_to = V.unit(V.sub(eye, p)); return [0.46 + 0.16 * n[1] + 0.58 * Math.max(0, V.dot(n, SUN)), Math.max(0, V.dot(n, V.unit(V.add(SUN, eye_to)))) ** 18 * shine * 255]; });
			const x0 = Math.max(0, Math.floor(Math.min(s[0][0], s[1][0], s[2][0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(s[0][0], s[1][0], s[2][0]))), y0 = Math.max(0, Math.floor(Math.min(s[0][1], s[1][1], s[2][1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(s[0][1], s[1][1], s[2][1])));
			for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
				const px = x + 0.5, py = y + 0.5, w0 = ((s[1][0] - px) * (s[2][1] - py) - (s[1][1] - py) * (s[2][0] - px)) / area, w1 = ((s[2][0] - px) * (s[0][1] - py) - (s[2][1] - py) * (s[0][0] - px)) / area, w2 = 1 - w0 - w1;
				if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
				const iz = w0 / s[0][2] + w1 / s[1][2] + w2 / s[2][2], z = 1 / iz, at = y * W + x;
				if (z >= depth[at]) continue;
				depth[at] = z;
				const b = [w0 / s[0][2] * z, w1 / s[1][2] * z, w2 / s[2][2] * z], light = lit[0][0] * b[0] + lit[1][0] * b[1] + lit[2][0] * b[2], gleam = lit[0][1] * b[0] + lit[1][1] * b[1] + lit[2][1] * b[2];
				let base = own, burns = null;
				if (painted) {
					const py3 = c[0].p[1] * b[0] + c[1].p[1] * b[1] + c[2].p[1] * b[2], pz3 = c[0].p[2] * b[0] + c[1].p[2] * b[1] + c[2].p[2] * b[2];
					base = heap.look === 'under' || py3 - split[0] - split[1] * pz3 < 0 ? under : paint;
				}
				if (c[0].tone) { const t = [0, 1, 2, 3].map(k => c[0].tone[k] * b[0] + c[1].tone[k] * b[1] + c[2].tone[k] * b[2]); base = [0, 1, 2].map(k => t[k] * (255 + (base[k] - 255) * t[3])); }
				if (decals || lamps) {
					const u = c[0].uv[0] * b[0] + c[1].uv[0] * b[1] + c[2].uv[0] * b[2], v = c[0].uv[1] * b[0] + c[1].uv[1] * b[1] + c[2].uv[1] * b[2], d = decals && sample(decals, u, v);
					if (d && d[3] >= 127.5) base = d;
					if (lamps && (night || braking)) burns = sample(lamps, u, v);
				}
				let seen = [0, 1, 2].map(k => (base[k] * light + gleam) * dark[k]);
				if (burns) { const r = night ? burns[0] / 255 : 0, g = burns[1] / 255 * (braking ? 1 : 0.55); seen = seen.map((q, k) => q + ([255, 247, 209][k] - q) * r).map((q, k) => q + ([255, 41, 26][k] - q) * g); }
				made.data.set([Math.min(255, seen[0]), Math.min(255, seen[1]), Math.min(255, seen[2]), 255], at * 4);
			}
		}
	}
	return resized(made, w, h);
}

/** Four sides of it on one sheet, or as many as asked for. */
export function shootAll(car, views = ['front', 'back', 'left', 'top'], more = {}) {
	const many = views.length, across = many === 1 ? 1 : 2, w = many === 1 ? 640 : 440, h = many === 1 ? 480 : 330, made = canvas(w * across, h * Math.ceil(many / across));
	views.forEach((view, i) => {
		const one = shoot(car, { view, w, h, ...more });
		text(one, Array.isArray(view) ? view.join(' / ') : view.replace('_', ' '), [8, h - 14], 11, [20, 24, 30, 255], { align: 'left', weight: 0.15 });
		paste(made, one, [(i % across) * w, Math.floor(i / across) * h]);
	});
	return made;
}
