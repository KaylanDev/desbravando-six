// Fatia a imagem de satélite do gtadb em tiles 256px WebP para o Leaflet (CRS em public/js/projecao.js).
// Layout "google" do sharp gera tiles/{z}/{y}/{x}.webp (y antes de x!), imagem presa no canto
// superior esquerdo do tile 0/0/0 (centre: false). Só gera tiles que cobrem a imagem; z6 = 1:1.
import sharp from 'sharp';
import { rmSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SRC = '_ref/gtadb/files/LeonidaSatelliteMapVoronoiTessellation.jpg';
const OUT = 'public/tiles';
const QUALITY = Number(process.env.Q ?? 75);
const MAR = { r: 8, g: 24, b: 40 }; // cor dominante da imagem (polígonos de mar escuro)

rmSync(OUT, { recursive: true, force: true });
await sharp(SRC, { limitInputPixels: false })
  .webp({ quality: QUALITY })
  .tile({ size: 256, overlap: 0, layout: 'google', centre: false, background: MAR, skipBlanks: -1 })
  .toFile(OUT);
rmSync(join(OUT, 'blank.png'), { force: true }); // o Leaflet não usa

let n = 0, bytes = 0;
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f), s = statSync(p);
    if (s.isDirectory()) walk(p);
    else { n++; bytes += s.size; }
  }
})(OUT);
const zooms = readdirSync(OUT).map(Number).sort((a, b) => a - b);
console.log(`${n} tiles, ${(bytes / 1e6).toFixed(1)} MB, zooms ${zooms.join(',')}, q${QUALITY}`);
console.assert(zooms.join() === '0,1,2,3,4,5,6', 'esperava zooms 0 a 6');
console.assert(readdirSync(join(OUT, '6')).length === Math.ceil(10000 / 256), 'z6 deveria ser 1:1 com a imagem');
