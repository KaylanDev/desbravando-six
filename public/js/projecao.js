// Projeção: coordenadas do jogo (x, y; y cresce para cima) <-> pixels da imagem de satélite.
// lat = y do jogo, lng = x do jogo. No zoom 6, 1 px do tile = 1 px da imagem (7500×10000).
// Constantes calibradas por tools/calibrate.mjs (resíduo máx. 24 unidades nos pontos de controle;
// o mosaico tem distorção local de até ~70 unidades em alguns pontos).
const X0 = -10821.6, Y0 = 10952.5; // canto superior esquerdo da imagem, em unidades do jogo
const SX = 1.9671, SY = 1.9953;    // unidades do jogo por pixel da imagem
const W = 7500, H = 10000;
const k = 1 / (SX * 64), m = 1 / (SY * 64);

export const CRS = L.extend({}, L.CRS.Simple, {
  transformation: new L.Transformation(k, -X0 * k, -m, Y0 * m),
});

export const ll = (x, y) => L.latLng(y, x);

// x de -10821.6 a 3931.7; y de -9000.5 a 10952.5
export const LIMITES = L.latLngBounds(ll(X0, Y0 - H * SY), ll(X0 + W * SX, Y0));

export const TILES = {
  url: 'tiles/{z}/{y}/{x}.webp', // layout google do sharp: y antes de x
  minZoom: 2,
  maxNativeZoom: 6,
  maxZoom: 8,
  bounds: LIMITES, // só existem tiles que cobrem a imagem; evita pedir 404 fora dela
  attribution: 'Imagem de satélite: <a href="https://map.gtadb.org">gtadb.org</a> (CC BY 4.0), fatiada em tiles pelo Desbravando Six',
};

// centro da extensão dos landmarks (x -9832..3147, y -8325..8929); no zoom 2 a ilha ocupa ~410×540 px
export const VISTA = { centro: ll(-3343, 302), zoom: 2 };
