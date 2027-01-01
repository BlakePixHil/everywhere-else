// Pictures in and out, without anything that has to be installed: PNG by hand, JPG through jpeg-js.
import { deflateSync, inflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';

const TABLE = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = data => { let c = 0xffffffff; for (const b of data) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function chunk(type, data) {
	const out = Buffer.alloc(12 + data.length);
	out.writeUInt32BE(data.length, 0);
	out.write(type, 4, 'latin1');
	Buffer.from(data).copy(out, 8);
	out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
	return out;
}

/** {w, h, data: RGBA} as a PNG. Without any transparency it is written as RGB. */
export function encodePng({ w, h, data }) {
	let clear = false;
	for (let i = 3; i < data.length && !clear; i += 4) clear = data[i] !== 255;
	const bytes = clear ? 4 : 3, line = w * bytes, raw = Buffer.alloc((line + 1) * h);
	const now = new Uint8Array(line), up = new Uint8Array(line);
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) for (let k = 0; k < bytes; k++) now[x * bytes + k] = data[(y * w + x) * 4 + k];
		// The filter with the smallest sum, as encoders usually choose.
		let best = null, least = Infinity, which = 0;
		for (const f of [0, 1, 2, 4]) {
			const tried = new Uint8Array(line);
			let sum = 0;
			for (let i = 0; i < line; i++) {
				const a = i >= bytes ? now[i - bytes] : 0, b = up[i], c = i >= bytes ? up[i - bytes] : 0;
				const v = (now[i] - (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : paeth(a, b, c))) & 255;
				tried[i] = v;
				sum += v < 128 ? v : 256 - v;
			}
			if (sum < least) [best, least, which] = [tried, sum, f];
		}
		raw[y * (line + 1)] = which;
		raw.set(best, y * (line + 1) + 1);
		up.set(now);
	}
	const head = Buffer.alloc(13);
	head.writeUInt32BE(w, 0);
	head.writeUInt32BE(h, 4);
	head.set([8, clear ? 6 : 2, 0, 0, 0], 8);
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };

const MOST = 4096;

export function decodePng(file) {
	const d = Buffer.from(file.buffer, file.byteOffset, file.length);
	if (d.length < 33 || d.readUInt32BE(0) !== 0x89504e47) throw new Error("This isn't a PNG picture.");
	const w = d.readUInt32BE(16), h = d.readUInt32BE(20), depth = d[24], kind = d[25], laced = d[28];
	if (!w || !h || w > MOST || h > MOST) throw new Error(`The picture is ${w} x ${h} pixels. ${MOST} x ${MOST} is the most.`);
	const parts = [];
	let palette = null, clear = null;
	for (let at = 8; at + 12 <= d.length;) {
		const long = d.readUInt32BE(at), type = d.toString('latin1', at + 4, at + 8), body = d.subarray(at + 8, at + 8 + long);
		if (type === 'IDAT') parts.push(body);
		else if (type === 'PLTE') palette = body;
		else if (type === 'tRNS') clear = body;
		else if (type === 'IEND') break;
		at += 12 + long;
	}
	const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[kind];
	if (!channels || ![1, 2, 4, 8, 16].includes(depth)) throw new Error('This PNG is written in a way I can\'t read.');
	const bits = channels * depth, step = Math.max(1, bits >> 3), out = new Uint8ClampedArray(w * h * 4);
	const passes = laced ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]] : [[0, 0, 1, 1]];
	const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: (Math.ceil(w * bits / 8) + 1) * h * 2 + 4096 });
	let at = 0;
	for (const [x0, y0, dx, dy] of passes) {
		const pw = Math.ceil((w - x0) / dx), ph = Math.ceil((h - y0) / dy), line = Math.ceil(pw * bits / 8);
		if (pw <= 0 || ph <= 0) continue;
		let up = new Uint8Array(line);
		for (let y = 0; y < ph; y++) {
			const f = raw[at++], now = new Uint8Array(line);
			for (let i = 0; i < line; i++) {
				const a = i >= step ? now[i - step] : 0, b = up[i], c = i >= step ? up[i - step] : 0;
				now[i] = raw[at + i] + (f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? paeth(a, b, c) : 0);
			}
			at += line;
			up = now;
			for (let x = 0; x < pw; x++) {
				const get = k => {
					if (depth === 8) return now[x * channels + k];
					if (depth === 16) return now[(x * channels + k) * 2];
					const v = (now[(x * depth) >> 3] >> (8 - depth - (x * depth) % 8)) & ((1 << depth) - 1);
					return kind === 3 ? v : v * 255 / ((1 << depth) - 1);
				};
				const to = ((y0 + y * dy) * w + x0 + x * dx) * 4, one = get(0);
				if (kind === 3) out.set([palette[one * 3], palette[one * 3 + 1], palette[one * 3 + 2], clear && one < clear.length ? clear[one] : 255], to);
				else if (channels < 3) out.set([one, one, one, channels === 2 ? get(1) : clear && depth === 8 && clear[1] === one ? 0 : 255], to);
				else out.set([one, get(1), get(2), channels === 4 ? get(3) : clear && depth === 8 && clear[1] === one && clear[3] === get(1) && clear[5] === get(2) ? 0 : 255], to);
			}
		}
	}
	return { w, h, data: out };
}

export function decodePicture(file) {
	if (file[0] === 0xff && file[1] === 0xd8) {
		const made = jpeg.decode(file, { useTArray: true, maxResolutionInMP: 20, maxMemoryUsageInMB: 512 });
		return { w: made.width, h: made.height, data: new Uint8ClampedArray(made.data) };
	}
	return decodePng(file);
}

export const encodeJpg = ({ w, h, data }, quality = 88) => jpeg.encode({ width: w, height: h, data: Buffer.from(data.buffer, data.byteOffset, data.length) }, quality).data;
