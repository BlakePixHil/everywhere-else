// Sounds from a few layers: tones that glide, and noise, each with its own beginning and end.
const WAVES = {
	sine: p => Math.sin(p * Math.PI * 2), triangle: p => 1 - 4 * Math.abs(((p + 0.25) % 1 + 1) % 1 - 0.5), square: p => p % 1 < 0.5 ? 0.8 : -0.8, saw: p => 2 * (p % 1) - 1,
	pulse: p => p % 1 < 0.18 ? 1 : -0.22, noise: null, crackle: null,
};
const NOTES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** A tone in Hz, or a note like "C4", "F#5" or "Bb3". */
export function hertz(what) {
	if (typeof what === 'number' && what > 0 && what < 20000) return what;
	const m = /^([A-G])([#b]?)(-?\d)$/.exec(what);
	if (!m) throw new Error(`"${what}" isn't a tone. Write Hertz, like 440, or a note, like "A4", "F#5" or "Bb3".`);
	return 440 * 2 ** ((NOTES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12 - 9) / 12);
}
const within = (n, or, least, most, what) => { const v = n ?? or; if (typeof v !== 'number' || !(v >= least && v <= most)) throw new Error(`"${what}" of a sound's layer must be a number from ${least} to ${most}.`); return v; };

/** Mixes layers into 16 bit samples. */
export function mix(layers, { long, rate = 44100, loop = false, loudest = 0.89 }) {
	if (!Array.isArray(layers) || !layers.length || layers.length > 400) throw new Error('A sound needs "layers", at least one and at most 400.');
	const many = Math.round(long * rate), out = new Float64Array(many);
	for (const l of layers) {
		if (!(l.wave in WAVES)) throw new Error(`"wave" is one of ${Object.keys(WAVES).join(', ')}.`);
		const start = within(l.start, 0, 0, long, 'start'), lasts = within(l.long, long - start, 0.001, 30, 'long'), loud = within(l.volume, 0.5, 0, 2, 'volume'), attack = within(l.attack, loop ? 0 : 0.005, 0, 30, 'attack'), release = within(l.release, loop ? 0 : Math.min(0.05, lasts / 2), 0, 30, 'release'), decay = within(l.decay, 0, 0, 60, 'decay');
		const path = (Array.isArray(l.tone) ? l.tone : [l.tone ?? 440]).map(hertz), vibrato = l.vibrato || [0, 0], low = l.low_pass ? (Array.isArray(l.low_pass) ? l.low_pass : [l.low_pass, l.low_pass]) : null, high = l.high_pass || 0, echo = l.echo || null;
		let phase = 0, held = 0, a1 = 0, a2 = 0, b1 = 0, seed = (l.seed || 1) * 7919 % 2147483647, next = 0;
		const random = () => { seed = seed * 48271 % 2147483647; return seed / 1073741823.5 - 1; }, from = Math.round(start * rate), n = Math.min(many - from, Math.round(lasts * rate)), dry = echo ? new Float64Array(many) : out;
		for (let i = 0; i < n; i++) {
			const t = i / rate, u = i / n, k = u * (path.length - 1), j = Math.min(path.length - 2, Math.floor(k)), hz = (path.length === 1 ? path[0] : path[j] * (path[j + 1] / path[j]) ** (k - j)) * 2 ** (Math.sin(t * Math.PI * 2 * vibrato[0]) * vibrato[1] / 12);
			phase += hz / rate;
			let v;
			if (l.wave === 'noise') v = random();
			else if (l.wave === 'crackle') v = random() > 1 - hz / rate * 2 ? random() * 1.6 : 0;
			else v = WAVES[l.wave](phase);
			if (low) { const c = 1 - Math.exp(-2 * Math.PI * Math.min(0.45, low[0] * (low[1] / low[0]) ** u / rate)); a1 += (v - a1) * c; a2 += (a1 - a2) * c; v = a2; }
			if (high) { b1 += (v - b1) * (1 - Math.exp(-2 * Math.PI * high / rate)); v -= b1; }
			let e = loud * Math.min(1, attack ? t / attack : 1) * Math.min(1, release ? (lasts - t) / release : 1);
			if (decay) e *= Math.exp(-t * decay);
			if (l.tremolo) e *= 1 - l.tremolo[1] * (0.5 + 0.5 * Math.sin(t * Math.PI * 2 * l.tremolo[0]));
			dry[from + i] += v * Math.max(0, e);
		}
		if (echo) { const d = Math.max(1, Math.round((echo[0] || 0.15) * rate)), k = Math.min(0.9, echo[1] || 0.4); for (let i = d; i < many; i++) dry[i] += dry[i - d] * k; for (let i = 0; i < many; i++) out[i] += dry[i]; }
	}
	if (loop) {		// the end runs into the beginning
		const f = Math.min(Math.round(0.03 * rate), many >> 2), body = many - f;
		for (let i = 0; i < f; i++) { const t = i / f; out[i] = out[i] * Math.sqrt(t) + out[body + i] * Math.sqrt(1 - t); }
		return finish(out.subarray(0, body), loudest);
	}
	for (let i = 0; i < Math.min(64, many); i++) out[many - 1 - i] *= i / 64;
	return finish(out, loudest);
}

function finish(out, loudest) {
	let most = 0;
	for (const v of out) most = Math.max(most, Math.abs(v));
	if (most < 1e-5) throw new Error('Nothing can be heard in it.');
	return Int16Array.from(out, v => Math.round(v / most * loudest * 32767));
}

export function wav(samples, rate, loop = false) {
	const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength), extra = loop ? 68 : 0, head = Buffer.alloc(44);
	head.write('RIFF', 0); head.writeUInt32LE(36 + data.length + extra, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
	if (!loop) return Buffer.concat([head, data]);
	const s = Buffer.alloc(68);		// says that it goes round, from the first sample to the last
	s.write('smpl', 0); s.writeUInt32LE(60, 4); s.writeUInt32LE(Math.round(1e9 / rate), 16); s.writeUInt32LE(60, 20); s.writeUInt32LE(1, 36); s.writeUInt32LE(samples.length - 1, 56);
	return Buffer.concat([head, data, s]);
}

/** What a WAV says about itself: {rate, channels, long, loops}. */
export function readWav(d) {
	let at = 12, rate = 0, channels = 0, bits = 0, long = 0, loops = false;
	while (at + 8 <= d.length) {
		const id = d.toString('latin1', at, at + 4), n = d.readUInt32LE(at + 4);
		if (id === 'fmt ') { channels = d.readUInt16LE(at + 10); rate = d.readUInt32LE(at + 12); bits = d.readUInt16LE(at + 22); }
		if (id === 'data') long = n / (channels * bits / 8 * rate);
		if (id === 'smpl') loops = at + 40 <= d.length && d.readUInt32LE(at + 36) > 0;
		at += 8 + n + (n & 1);
	}
	return { rate, channels, long, loops };
}

/** A picture of how loud it is over time, so that somebody who can't hear it can see it. */
export function shape(samples, rate) {
	const w = 560, h = 120, p = { w, h, data: new Uint8ClampedArray(w * h * 4) };
	for (let i = 0; i < w * h; i++) p.data.set([28, 32, 40, 255], i * 4);
	for (let x = 0; x < w; x++) {
		let least = 0, most = 0;
		for (let i = Math.floor(x / w * samples.length); i < (x + 1) / w * samples.length; i++) { least = Math.min(least, samples[i]); most = Math.max(most, samples[i]); }
		for (let y = Math.round(h / 2 - most / 32768 * h / 2); y <= Math.round(h / 2 - least / 32768 * h / 2); y++) if (y >= 0 && y < h) p.data.set([255, 193, 46, 255], (y * w + x) * 4);
	}
	return p;
}
