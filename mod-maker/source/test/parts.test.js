// The pieces on their own: pictures, shapes, cars and sounds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodePng, decodePng, decodePicture, encodeJpg } from '../src/png.js';
import { canvas, draw, adjust, DRAWS } from '../src/paint.js';
import { SHAPES, make } from '../src/shapes.js';
import { buildCar } from '../src/car.js';
import { readGlb, heights } from '../src/glb.js';
import { shoot } from '../src/look.js';
import { mix, wav, readWav, hertz } from '../src/sound.js';
import { faultInFile, TRIANGLES } from '../src/rules.js';
import { EXAMPLE } from '../src/guide.js';

test('a picture comes back as it was', () => {
	const p = canvas(61, 37);
	draw(p, [{ draw: 'gradient', color: '#ff0000', second: '#0000ff80' }, { draw: 'text', text: 'Hé 12!', at: [30, 18], high: 14, edge: 'black', color: 'white' }]);
	assert.deepEqual(decodePng(encodePng(p)).data, p.data);
	assert.equal(faultInFile('cover.png', encodePng(p)), '');
	assert.equal(decodePicture(encodeJpg(p)).w, 61);
});

test('everything can be drawn, also beyond the edge', () => {
	for (const what of DRAWS.filter(d => d !== 'picture')) {
		const p = canvas(64, 64);
		draw(p, [{ draw: what, at: [60, 5], size: [30, 20], points: [[-5, -5], [70, 30], [10, 80]], text: 'AB', high: 20, color: 'red', amount: 0.9 }]);
		assert.ok(p.data.some(n => n), what);
	}
	assert.throws(() => draw(canvas(8, 8), [{ draw: 'cat' }]), /can't draw/);
});

test('only the greens change', () => {
	const p = canvas(2, 1);
	p.data.set([40, 160, 40, 255, 200, 40, 40, 255]);
	adjust(p, { set_hue: 330, only_hues: [60, 170] });
	assert.ok(p.data[0] > p.data[1]);
	assert.deepEqual([...p.data.slice(4)], [200, 40, 40, 255]);
});

const PLAIN = {
	body: { top: [[1.5, 0.7], [0, 0.9], [-1.5, 0.8]] }, cabin: { base: [0.6, -1], roof: [0.2, -0.8], from: 0.8, to: 1.3 }, box: { at: [0, 1, 0], size: [1, 0.5, 0.7] }, slab: { outline: [[0, 0], [1, 0], [0.5, 0.3], [0.6, 1], [0, 0.8]], from: -0.1, to: 0.1, corner: 0.1 },
	cylinder: { from: [0, 0.5, 0], to: [0.3, 1, 0.2], r: [0.2, 0.1], round: 0.03 }, ball: { at: [0, 1, 0], size: [0.3, 0.5, 0.4], cut: -0.3 }, lathe: { at: [0, 1, 0], profile: [[0.3, 0], [0.2, 0.3], [0.25, 0.4], [0, 0.5]] },
	tube: { path: [[0, 0.5, 0], [0.5, 0.7, 0.3], [0.2, 1, -0.4]] }, lamp: { at: [0.5, 0.6, 1.5] }, sign: { at: [0, 0.6, -1.5], size: [0.5, 0.2] },
};
test('every shape is closed, and its faces look out', () => {
	assert.deepEqual(Object.keys(PLAIN).sort(), Object.keys(SHAPES).sort());
	for (const [shape, more] of Object.entries(PLAIN)) for (const m of make({ shape, ...more, mirror: true }, () => 0)) {
		const edges = new Map(), id = p => p.map(n => Math.round(n * 1e4)).join();
		let holds = 0;
		for (const [a, b, c] of m.faces) {
			const [p, q, r] = [a, b, c].map(i => m.at[i]);
			holds += p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
			for (const [x, y] of [[p, q], [q, r], [r, p]]) { const [k, l] = [id(x), id(y)]; if (k !== l) { edges.set(`${k}|${l}`, (edges.get(`${k}|${l}`) || 0) + 1); } }
		}
		assert.ok(holds > 0, `${shape} is inside out`);
		// The cabin's panes have corners of their own along the frame, in one line with it.
		if (shape === 'cabin') continue;
		const open = [...edges].filter(([e, n]) => (edges.get(e.split('|').reverse().join('|')) || 0) !== n);
		assert.equal(open.length, 0, `${shape} has ${open.length} open edges`);
	}
});

test('the example in the guide is a good car', () => {
	const c = buildCar(EXAMPLE, 'taco');
	assert.deepEqual(c.notes.filter(n => !/high/.test(n)), []);
	assert.ok(c.triangles < TRIANGLES / 2);
	assert.equal(faultInFile('cars/taco.glb', c.glb), '');
	assert.equal(faultInFile('cars/taco_decals.png', encodePng(c.decals)), '');
	const heaps = readGlb(c.glb), high = heights(heaps);
	assert.ok(high.find(([a]) => a === 1)[1] > 0.8 && high.find(([a]) => a === -0.5)[1] > 1.9);
	const seen = shoot({ heaps, decals: c.decals, lamps: c.lamps, paint: EXAMPLE.paint, under: EXAMPLE.under }, { view: 'tail', w: 120, h: 90, clear: true });
	assert.ok([...seen.data].filter((n, i) => i % 4 === 3 && n > 200).length > 1500);
});

test('a car can be built on another one, and keeps its lamps', () => {
	const c = buildCar(EXAMPLE, 'taco'), base = { heaps: readGlb(c.glb), decals: c.decals, lamps: c.lamps }, two = buildCar({ shapes: [{ name: 'hat', shape: 'ball', at: [0, 2.15, -0.6], size: 0.4, color: 'red' }], decals: [{ draw: 'box', at: [0.2, 0.5], size: [0.2, 0.1], color: 'blue' }] }, 'two', null, base);
	assert.equal(faultInFile('cars/two.glb', two.glb), '');
	assert.ok(two.triangles > c.triangles);
	assert.deepEqual(two.notes.filter(n => /hang/.test(n)), []);
	assert.ok(two.lamps.data.some((n, i) => i % 4 === 0 && n > 200));
});

test('mistakes in shapes are explained', () => {
	assert.throws(() => buildCar({ shapes: [{ shape: 'pyramid' }] }, 'x'), /I don't know the shape "pyramid"/);
	assert.throws(() => buildCar({ shapes: [{ name: 'nose', shape: 'box', at: [0, 1], size: [1, 1, 1] }] }, 'x'), /"nose" \(box\): "at" must be 3 numbers/);
	assert.throws(() => buildCar({ shapes: [{ shape: 'box', at: [0, 9, 0], size: [1, 1, 1] }, { shape: 'box', at: [0, 1, 0], size: [1, 1, 1] }] }, 'x'), /is the most/);
});

test('sounds', () => {
	assert.equal(Math.round(hertz('A4')), 440);
	assert.equal(Math.round(hertz('C4')), 262);
	const s = mix([{ wave: 'saw', tone: ['A3', 'A4'], volume: 1 }, { wave: 'noise', decay: 8, low_pass: [4000, 300] }, { wave: 'crackle', tone: 300, echo: [0.1, 0.4] }], { long: 0.5, loop: true }), file = wav(s, 44100, true), said = readWav(file);
	assert.equal(faultInFile('game/sound/horn_0.wav', file), '');
	assert.ok(said.loops && Math.abs(said.long - 0.47) < 0.01);
	assert.ok(!readWav(wav(mix([{ wave: 'sine' }], { long: 0.2 }), 44100)).loops);
	assert.ok(Math.abs(s[0] - s.at(-1)) < 9000);		// no click where it begins again
});
