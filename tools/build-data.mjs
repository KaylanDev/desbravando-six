// Gera public/data/*.json a partir de _ref/gtadb/map/data/6/landmarks.json. Uso: node tools/build-data.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';

const raiz = new URL('../', import.meta.url);
const fonte = JSON.parse(readFileSync(new URL('_ref/gtadb/map/data/6/landmarks.json', raiz), 'utf8'));
const saida = new URL('public/data/', raiz);
mkdirSync(saida, { recursive: true });

// Categorias: { id: [nome, emoji, cor, grupo, aba] }. Cores com luminância entre ~0,11 e ~0,27 (contraste >= 3:1 nos dois temas).
const CATS = {
  hoteis:     ['Hotéis',              '🏨', '#e0457b', 'Onde ficar',        'mapa'],
  moradias:   ['Moradias',            '🏠', '#b8722a', 'Onde ficar',        'mapa'],
  comercio:   ['Comércio',            '🛍️', '#b05ce0', 'Compras e comida',  'mapa'],
  comida:     ['Comida e bebida',     '🍔', '#e2611f', 'Compras e comida',  'mapa'],
  lazer:      ['Lazer e esporte',     '🎡', '#c946c9', 'Diversão',          'mapa'],
  marcos:     ['Marcos',              '📍', '#a87a0a', 'Diversão',          'mapa'],
  transporte: ['Transporte',          '🚌', '#3d7fd9', 'Cidade',            'mapa'],
  oficinas:   ['Veículos e oficinas', '🔧', '#2f9a8f', 'Cidade',            'mapa'],
  governo:    ['Governo e serviços',  '🏛️', '#6a6fd6', 'Cidade',            'mapa'],
  industria:  ['Indústria',           '🏭', '#7f8c99', 'Cidade',            'mapa'],
  natureza:   ['Natureza',            '🌴', '#3a9a4a', 'Natureza',          'mapa'],
  outros:     ['Outros locais',       '❔', '#8c7aa8', 'Outros',            'mapa'],
  'veic-aereos':     ['Aeronaves',    '🎈', '#3d7fd9', 'Veículos únicos',   'veiculos'],
  'ee-referencias':  ['Referências',  '🎬', '#e0457b', 'Referências',       'easter-eggs'],
  'ee-curiosidades': ['Curiosidades', '🥚', '#a87a0a', 'Curiosidades',      'easter-eggs'],
};
const categorias = Object.fromEntries(Object.entries(CATS).map(([id, [nome, icone, cor, grupo, aba]]) => [id, { nome, icone, cor, grupo, aba }]));

// Prioridade fixa: a primeira linha com alguma tag do item decide a categoria. Tags "#" (específicas) vêm antes das genéricas.
const PRIORIDADE = [
  ['oficinas',   "#gas #modshop #pay'n'spray #carwash #bikeshop #garage"],
  ['comida',     '#food #fastfood #bar #drinks'],
  ['comercio',   '#supermarket #clothes #hair #guns #electronics #shoes #tattoos #liquor #jewelry #pharmacy #diamonds #fence #vendor'],
  ['lazer',      '#tennis #golf #volleyball #racetrack #gym #ferriswheel #nightclub #stripclub'],
  ['governo',    '#police #hospital #jail #airbase'],
  ['transporte', '#bus #train #metromover #metro #airport #marina'],
  ['moradias',   '#safehouse'],
  ['marcos',     '#landmark #sculpture #curiosity landmark point-of-interest'],
  ['hoteis',     'hotel'],
  ['comida',     'restaurant fastfood'],
  ['comercio',   'retail supermarket office fence'],
  ['lazer',      'leisure recreation'],
  ['governo',    'government public church service'],
  ['transporte', 'transportation'],
  ['industria',  'industrial utilities construction'],
  ['natureza',   'natural agriculture'],
  ['moradias',   'residential'],
].map(([cat, tags]) => [cat, tags.split(' ')]);
const categoria = tags => PRIORIDADE.find(([, t]) => t.some(x => tags.includes(x)))?.[0] ?? 'outros';

// Rótulos da desc, na ordem deste objeto (tipo antes, observações no fim). Tag sem rótulo fica fora da desc.
const ROTULO = {
  hotel: 'hotel', residential: 'residência', retail: 'loja', restaurant: 'restaurante', transportation: 'transporte',
  natural: 'área natural', industrial: 'indústria', leisure: 'lazer', government: 'governo', public: 'espaço público',
  utilities: 'infraestrutura', landmark: 'marco', construction: 'obra', office: 'escritório', agriculture: 'agricultura',
  supermarket: 'supermercado', '#supermarket': 'supermercado', fastfood: 'fast-food', '#fastfood': 'fast-food',
  church: 'igreja', service: 'serviços', recreation: 'recreação', 'point-of-interest': 'ponto de interesse', fence: 'receptador',
  '#bus': 'ônibus', '#train': 'trem', '#metromover': 'Metromover', '#metro': 'metrô', '#airport': 'aeroporto', '#marina': 'marina',
  '#gas': 'posto de gasolina', '#hair': 'cabeleireiro', '#clothes': 'roupas', '#guns': 'armas', '#food': 'comida', '#bar': 'bar',
  '#drinks': 'bebidas', '#vendor': 'vendedor', '#tennis': 'tênis', '#golf': 'golfe', '#volleyball': 'vôlei',
  '#racetrack': 'pista de corrida', '#gym': 'academia', '#ferriswheel': 'roda-gigante', '#nightclub': 'boate',
  '#stripclub': 'clube de strip', '#police': 'polícia', '#hospital': 'hospital', '#jail': 'prisão', '#airbase': 'base aérea',
  '#modshop': 'oficina de modificação', "#pay'n'spray": "Pay 'n' Spray", '#carwash': 'lava-rápido', '#bikeshop': 'loja de motos',
  '#garage': 'garagem', '#safehouse': 'esconderijo', '#tattoos': 'tatuagem', '#electronics': 'eletrônicos', '#shoes': 'calçados',
  '#liquor': 'loja de bebidas', '#jewelry': 'joalheria', '#diamonds': 'diamantes', '#pharmacy': 'farmácia', '#fence': 'receptador',
  '#curiosity': 'curiosidade', '#sculpture': 'escultura', '#landmark': 'marco', '#blimp': 'dirigível',
  enterable: 'dá para entrar', events: 'citado na lista de eventos de 2022', reused: 'prédio repetido no jogo',
  demolished: 'demolido na vida real', closed: 'fechado na vida real', cancelled: 'cancelado na vida real', fictional: 'fictício',
  gtav: 'referência a GTA V', scarface: 'referência a Scarface', badboys: 'referência a Bad Boys', dexter: 'referência a Dexter',
};
const descDe = tags => {
  const s = [...new Set(Object.keys(ROTULO).filter(t => tags.includes(t)).map(t => ROTULO[t]))].join(' · ');
  return s && s[0].toUpperCase() + s.slice(1);
};

const r1 = v => Math.round(v * 10) / 10;
const partes = campo => campo.split(',').map(s => s.trim());

// Landmarks
const landmarks = [];
for (const [id, reg] of Object.entries(fonte)) {
  if (reg[1].length !== 2) continue; // sem [x,y]
  const tags = reg[6].map(t => t.toLowerCase());
  const util = tags.filter(t => !t.startsWith('/') && !/^l\d+$/.test(t)); // "//..." e l1..l9 são internas do gtadb
  const [nome, ...resto] = partes(reg[0]);
  landmarks.push({
    id, fonte: 'gtadb',
    nome: !nome || nome === '?' ? 'Local sem nome' : nome,
    sub: resto.filter(Boolean).join(', '),
    desc: descDe(util),
    cat: categoria(util),
    x: r1(reg[1][0]), y: r1(reg[1][1]),
    sem_local: false, precisao: 'exato',
    spoiler: util.some(t => t.startsWith('@')),
    confirmar: util.includes('unconfirmed'),
    landmark: id,
  });
}

// Regiões: mediana de x e y das regiões com 20+ itens
const mediana = a => { a.sort((p, q) => p - q); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const porRegiao = {};
for (const it of landmarks) {
  const reg = partes(fonte[it.id][0]).filter(Boolean);
  const nome = reg.length > 1 ? reg.at(-1) : ''; // campo com um pedaço só é nome, não região
  if (nome && nome !== '?') (porRegiao[nome] ??= []).push(it);
}
const regions = Object.entries(porRegiao).filter(([, a]) => a.length >= 20)
  .map(([nome, a]) => ({ nome, x: r1(mediana(a.map(i => i.x))), y: r1(mediana(a.map(i => i.y))), n: a.length }))
  .sort((a, b) => b.n - a.n);

// Veículos e easter eggs: só itens com fonte no gtadb, posição do próprio landmark
const deLandmark = (id, cat, extra) => {
  const l = landmarks.find(i => i.id === id);
  assert.ok(l, `${id} não existe em landmarks`);
  return { id, fonte: 'gtadb', nome: extra.nome, sub: l.sub, desc: extra.desc, cat, x: l.x, y: l.y,
    sem_local: false, precisao: 'exato', spoiler: false, confirmar: true, landmark: id, ...(extra.tipo && { tipo: extra.tipo }) };
};
const veiculos = [
  deLandmark('L274', 'veic-aereos', { nome: 'Dirigível', desc: 'Dirigível que fica em Maroon Key.', tipo: 'unico' }),
];
const easterEggs = [
  deLandmark('L734', 'ee-curiosidades', { nome: 'Tanque submerso', desc: 'Tanque debaixo d’água, citado na lista de eventos de 2022.' }),
  deLandmark('L1039', 'ee-curiosidades', { nome: 'Wonder Whale', desc: 'Estátua de beira de estrada na Route 1. O nome ainda não é certo.' }),
  deLandmark('L890', 'ee-curiosidades', { nome: 'Memorial das motos', desc: 'Monumento ao motociclismo, citado na lista de eventos de 2022.' }),
  deLandmark('L456', 'ee-referencias', { nome: 'Letreiro de Vice City', desc: 'Letreiro perto do aeroporto, referência ao letreiro fictício do filme Bad Boys.' }),
];

// Asserts
const confere = (arq, itens, total) => {
  if (total != null) assert.equal(itens.length, total, `${arq}: esperado ${total} itens`);
  assert.equal(new Set(itens.map(i => i.id)).size, itens.length, `${arq}: ids repetidos`);
  for (const i of itens) {
    if (i.sem_local) assert.ok(i.x === null && i.y === null, `${arq} ${i.id}: sem_local exige x,y null`);
    else assert.ok(Number.isFinite(i.x) && Number.isFinite(i.y), `${arq} ${i.id}: x,y não numéricos`);
    assert.ok(categorias[i.cat], `${arq} ${i.id}: categoria ${i.cat} inexistente`);
    if (i.fonte === 'proprio') assert.ok(i.ref, `${arq} ${i.id}: fonte proprio exige ref`);
  }
};
confere('landmarks.json', landmarks, 4710);
confere('veiculos.json', veiculos);
confere('easter-eggs.json', easterEggs);
assert.ok(veiculos.every(i => categorias[i.cat].aba === 'veiculos') && easterEggs.every(i => categorias[i.cat].aba === 'easter-eggs'));

const grava = (arq, dados, porLinha) => writeFileSync(new URL(arq, saida),
  porLinha ? '[\n' + dados.map(d => JSON.stringify(d)).join(',\n') + '\n]\n' : JSON.stringify(dados, null, 2) + '\n');
grava('landmarks.json', landmarks, true);
grava('veiculos.json', veiculos, true);
grava('easter-eggs.json', easterEggs, true);
grava('categorias.json', categorias);
grava('regions.json', regions.map(({ nome, x, y }) => ({ nome, x, y })), true);

const cont = {};
for (const i of landmarks) cont[i.cat] = (cont[i.cat] ?? 0) + 1;
console.log('landmarks:', landmarks.length, cont);
console.log('regiões:', regions.map(r => `${r.nome} (${r.n})`).join(', '));
console.log('veiculos:', veiculos.length, '· easter-eggs:', easterEggs.length);
