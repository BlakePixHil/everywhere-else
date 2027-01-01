// Draws icon.png with the program's own tools: the truck of the guide.
import fs from 'node:fs';
import { buildCar } from './src/car.js';
import { readGlb } from './src/glb.js';
import { shoot } from './src/look.js';
import { canvas, draw, resized } from './src/paint.js';
import { encodePng } from './src/png.js';
import { EXAMPLE } from './src/guide.js';
const c = buildCar(EXAMPLE, 'taco'), truck = shoot({ heaps: readGlb(c.glb), decals: c.decals, lamps: c.lamps, paint: EXAMPLE.paint, under: EXAMPLE.under }, { view: [140, 14], w: 1000, h: 1000, clear: true, close: 0.9 }), p = canvas(1024, 1024), sky = canvas(1024, 1024);
draw(sky, [{ draw: 'gradient', color: '#2f86d6', second: '#bfe6ff' }, { draw: 'circle', at: [512, 1160], size: [1500, 760], color: '#62b04a' }, { draw: 'picture', path: 'x', at: [512, 520], size: [1000, 1000] }], { open: () => truck });
draw(p, [{ draw: 'box', at: [512, 512], size: [1024, 1024], corner: 210, color: 'white' }]);
for (let i = 0; i < p.data.length; i += 4) for (let k = 0; k < 3; k++) p.data[i + k] = sky.data[i + k];
fs.writeFileSync('icon.png', encodePng(resized(p, 512, 512)));
