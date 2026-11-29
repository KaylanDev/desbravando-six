// Calibra a projeção jogo -> pixel da imagem de satélite (constantes de public/js/projecao.js).
// Modelo linear por eixo: px = (x - X0) / SX, py = (Y0 - y) / SY.
//   node tools/calibrate.mjs            ajusta por mínimos quadrados, imprime resíduos, gera overlay
//   node tools/calibrate.mjs recortes   gera recortes 600x600 em volta do pixel previsto pelo chute (tools/out/)
//
// A imagem é um mosaico Voronoi de pedaços de satélite do mundo real, cada célula posicionada à parte.
// Por isso o "objeto" de cada ponto é a contraparte real (torre, roda-gigante, farol) vista na imagem,
// e pontos de área sem um ponto nítido ficam fora do ajuste (px: null, com o motivo).
import sharp from 'sharp';
import { mkdirSync, readFileSync } from 'node:fs';

const SRC = '_ref/gtadb/files/LeonidaSatelliteMapVoronoiTessellation.jpg';
const W = 7500, H = 10000;
const CHUTE = { X0: -10752, Y0: 10752, SX: 2, SY: 2 };

// x, y do jogo (landmarks.json) e px, py = pixel real do objeto na imagem, lido nos recortes.
const PONTOS = [
  { id: 'L345', nome: 'torre do aeroporto', x: -2382.9, y: -775.31, px: 4289, py: 5878 }, // base da sombra da torre FAA de MIA
  { id: 'L281', nome: 'autódromo Gellhorn', x: -6733.31, y: 2325.45, px: null, py: null,
    motivo: 'paddock de Sebring repetido em 3+ células vizinhas, sem ponto único' },
  { id: 'L438', nome: 'roda-gigante', x: 23.65, y: 128.02, px: 5512, py: 5413 }, // plataforma octogonal da Skyviews (há 2ª cópia em 5452,5505)
  { id: 'L1362', nome: 'farol Catalan Key', x: -398.41, y: -2851.2, px: 5301, py: 6925 }, // farol de Cape Florida, junto à praia
  { id: 'L354', nome: 'base aérea Mile Zero', x: -6956.5, y: -6402.87, px: null, py: null,
    motivo: 'base inteira (NAS Key West), geocódigo genérico, sem objeto pontual' },
  { id: 'L512', nome: 'pista de lama', x: -4006.58, y: 4756.3, px: 3465, py: 3110 }, // entrada/escritório do Redneck Mud Park
];
// Conferência fora do ajuste: caixas-d'água, objetos pontuais em outras partes do mapa.
const CONFERENCIA = [
  { id: 'L280', nome: "caixa-d'água Kelly County", x: -5031.8, y: 1638, px: 2948, py: 4682 },
  { id: 'L262', nome: "caixa-d'água Hamlet", x: -2982, y: -3084, px: 4019, py: 7046 },
  { id: 'L162', nome: "caixa-d'água Waning Sands", x: 432, y: 4187, px: 5704, py: 3419 },
];

mkdirSync('tools/out', { recursive: true });
const img = () => sharp(SRC, { limitInputPixels: false });
const pixel = (c, x, y) => [(x - c.X0) / c.SX, (c.Y0 - y) / c.SY];

if (process.argv[2] === 'recortes') {
  const R = 300;
  for (const p of [...PONTOS, ...CONFERENCIA]) {
    const [cx, cy] = pixel(CHUTE, p.x, p.y).map(Math.round);
    const left = Math.max(0, cx - R), top = Math.max(0, cy - R);
    const w = Math.min(W, cx + R) - left, h = Math.min(H, cy + R) - top;
    // grade a cada 50 px com rótulo em coordenada absoluta da imagem, para ler o pixel real
    let g = '';
    for (let a = Math.ceil(left / 50) * 50; a < left + w; a += 50)
      g += `<line x1="${a - left}" y1="0" x2="${a - left}" y2="${h}" stroke="yellow" stroke-opacity=".5"/><text x="${a - left + 2}" y="12" fill="yellow" font-size="11">${a}</text>`;
    for (let b = Math.ceil(top / 50) * 50; b < top + h; b += 50)
      g += `<line x1="0" y1="${b - top}" x2="${w}" y2="${b - top}" stroke="yellow" stroke-opacity=".5"/><text x="2" y="${b - top - 2}" fill="yellow" font-size="11">${b}</text>`;
    g += `<circle cx="${cx - left}" cy="${cy - top}" r="8" fill="none" stroke="red" stroke-width="2"/>`;
    await img().extract({ left, top, width: w, height: h })
      .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${g}</svg>`) }])
      .png().toFile(`tools/out/recorte-${p.id}.png`);
    console.log(`tools/out/recorte-${p.id}.png  previsto (${cx}, ${cy})  ${p.nome}`);
  }
  process.exit(0);
}

// Mínimos quadrados por eixo: x = X0 + SX*px ; y = Y0 - SY*py
function reta(us, vs) {
  const n = us.length, mu = us.reduce((a, b) => a + b) / n, mv = vs.reduce((a, b) => a + b) / n;
  let suv = 0, suu = 0;
  for (let i = 0; i < n; i++) { suv += (us[i] - mu) * (vs[i] - mv); suu += (us[i] - mu) ** 2; }
  const b = suv / suu;
  return [mv - b * mu, b];
}
const medidos = PONTOS.filter((p) => p.px != null);
if (medidos.length < 3) throw new Error('meça px, py nos recortes primeiro (node tools/calibrate.mjs recortes)');
const [X0, SX] = reta(medidos.map((p) => p.px), medidos.map((p) => p.x));
const [Y0, mSY] = reta(medidos.map((p) => p.py), medidos.map((p) => p.y));
const C = { X0, Y0, SX, SY: -mSY };
console.log('constantes:', Object.fromEntries(Object.entries(C).map(([k, v]) => [k, +v.toFixed(4)])));

const residuo = (p) => {
  const dx = C.X0 + C.SX * p.px - p.x, dy = C.Y0 - C.SY * p.py - p.y;
  return [dx, dy, Math.hypot(dx, dy)];
};
let pior = 0;
for (const p of PONTOS) {
  if (p.px == null) { console.log(`${p.id.padEnd(6)} ${p.nome.padEnd(26)} fora do ajuste: ${p.motivo}`); continue; }
  const [dx, dy, d] = residuo(p);
  pior = Math.max(pior, d);
  console.log(`${p.id.padEnd(6)} ${p.nome.padEnd(26)} resíduo dx=${dx.toFixed(1)} dy=${dy.toFixed(1)} |d|=${d.toFixed(1)}`);
}
for (const p of CONFERENCIA) {
  const [dx, dy, d] = residuo(p);
  console.log(`${p.id.padEnd(6)} ${p.nome.padEnd(26)} conferência dx=${dx.toFixed(1)} dy=${dy.toFixed(1)} |d|=${d.toFixed(1)}`);
}
console.assert(pior < 30, `resíduo máximo ${pior.toFixed(1)} >= 30 unidades`);
if (pior >= 30) process.exitCode = 1;
console.log(`resíduo máximo nos pontos de controle: ${pior.toFixed(1)} unidades`);

// Overlay: landmarks válidos sobre a imagem reduzida 10x (750x1000)
const L = JSON.parse(readFileSync('_ref/gtadb/map/data/6/landmarks.json', 'utf8'));
const pts = Object.values(L).filter((v) => v[1]?.length === 2);
console.log(`${pts.length} landmarks com [x,y]`);
const fora = pts.filter(([, [x, y]]) => { const [a, b] = pixel(C, x, y); return a < 0 || b < 0 || a > W || b > H; });
console.assert(fora.length === 0, `${fora.length} landmarks fora da imagem`);
const dots = pts.map(([, [x, y]]) => { const [a, b] = pixel(C, x, y); return `<circle cx="${(a / 10).toFixed(1)}" cy="${(b / 10).toFixed(1)}" r="1.6"/>`; }).join('');
await img().resize(750, 1000)
  .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="750" height="1000"><g fill="#ff2bd6" stroke="black" stroke-width=".4">${dots}</g></svg>`) }])
  .png().toFile('tools/out/overlay.png');
console.log('tools/out/overlay.png');
