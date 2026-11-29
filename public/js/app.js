// Desbravando Six: lógica do app. Usa os globais L e L.markerClusterGroup (carregados por <script> antes deste módulo).
import { CRS, TILES, LIMITES, VISTA, ll } from './projecao.js';

// Repositório do GitHub ("dono/repo") usado no link #sugerir. Se ficar vazio, o link vai para https://github.com/.
const REPO = "KaylanDev/desbravando-six";
const ABAS = ['mapa', 'veiculos', 'easter-eggs', 'sobre'];
const ARQUIVOS = { mapa: 'landmarks.json', veiculos: 'veiculos.json', 'easter-eggs': 'easter-eggs.json' };
// shortcut: a lista desenha só os primeiros POR_GRUPO itens de cada grupo, com "mostrar mais"; trocar por lista virtual se rolar tudo ficar lento.
const POR_GRUPO = 50;
const ZOOM_ROTULOS = 3;
const SEM_ROTULO = ['Leonida', 'Gellhorn International Raceway']; // o estado inteiro e um ponto só, não são áreas úteis no mapa
const CAT_PADRAO = { nome: 'Outros', icone: '📍', cor: '#888888', grupo: 'Outros' };
const TEXTO_VAZIO = 'Ainda não temos itens com fonte confirmada nesta aba. Viu algo no trailer, em um print ou num vídeo? Toque em "Sugerir local", diga onde fica e mande o link da fonte. A gente confere e coloca no mapa.';
const TEXTO_FILTRO = 'Nada bate com a busca e os filtros. Tente outra palavra, marque "Tudo" nas categorias ou troque para "Todos". Se o local ainda não está aqui, use "Sugerir local" e mande a fonte.';

// ---------- funções puras (cobertas por testes()) ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ');
const chave = (i) => `${i.aba}:${i.id}`;
const temLocal = (i) => !i.sem_local && Number.isFinite(i.x) && Number.isFinite(i.y);
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function parseHash(h) {
  let txt;
  try { txt = decodeURIComponent(String(h || '').replace(/^#/, '')); } catch { txt = ''; }
  const [aba, ...resto] = txt.split('/');
  return ABAS.includes(aba) ? { aba, id: resto.join('/') || null } : { aba: 'mapa', id: null };
}

// Fonte única dos números de #fala e #progresso.
function contar(itens, achados = st.achados) {
  let a = 0, n = 0;
  for (const i of itens) { if (achados.has(chave(i))) a++; if (temLocal(i)) n++; }
  return { achados: a, total: itens.length, noMapa: n };
}

// Valida marcadores vindos do localStorage ou de um arquivo importado. Devolve null se o formato não bate.
function validarMarcadores(v) {
  if (!Array.isArray(v) || v.length > 5000) return null;
  const ok = [];
  for (const m of v) {
    if (!m || typeof m.nome !== 'string' || !m.nome.trim() || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return null;
    ok.push({ id: `U${ok.length + 1}`, fonte: 'usuario', nome: m.nome.trim().slice(0, 80), sub: '', desc: '', cat: null,
      x: m.x, y: m.y, sem_local: false, precisao: 'exato', spoiler: false, confirmar: false });
  }
  return ok;
}
const validarAchados = (v) => Array.isArray(v) && v.length < 100000 && v.every((s) => typeof s === 'string' && /^(mapa|veiculos|easter-eggs):[^\s:]{1,80}$/.test(s)) ? v : null;

function ler(k, padrao) {
  try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; }
}
function gravar(k, v) {
  try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) { console.error(`Não deu para salvar ${k}:`, e); }
}

// ---------- estado ----------
const st = {
  aba: null,
  itens: { mapa: [], veiculos: [], 'easter-eggs': [] },
  porChave: new Map(),
  cats: {},
  ativas: {},            // aba -> Set de categorias ligadas
  achados: new Set(validarAchados(ler('ds:achados', [])) || []),
  marcadores: validarMarcadores(ler('ds:marcadores', [])) || [],
  revelados: new Set(),  // spoilers que a pessoa tocou para ver
  limites: {},           // grupo -> quantos itens mostrar
  vis: [],
};
const cat = (id) => st.cats[id] || CAT_PADRAO;

// ---------- DOM ----------
const $ = (s) => document.querySelector(s);
const $lista = $('#lista'), $chips = $('#chips'), $busca = $('#busca'), $spoilers = $('#spoilers');
const $abas = [...document.querySelectorAll('#abas [data-aba]')];
const filtro = () => document.querySelector('input[name="filtro"]:checked')?.value || 'todos';
const oculto = (i) => i.spoiler && !$spoilers.checked && !st.revelados.has(chave(i));

// Cria elemento; filhos string viram texto (nunca HTML).
function h(nome, attrs = {}, ...filhos) {
  const el = document.createElement(nome);
  for (const [a, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(a, v);
  el.append(...filhos.filter((f) => f != null && f !== false && f !== ''));
  return el;
}
function botao(texto, fn, attrs = {}) {
  const b = h('button', { type: 'button', ...attrs }, texto);
  b.addEventListener('click', (e) => { e.stopPropagation(); fn(e); });
  return b;
}
const comCor = (el, cor) => (el.style.setProperty('--cor', cor), el);
const calmo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- mapa ----------
const mapa = L.map('mapa', { crs: CRS, zoomControl: false, zoomSnap: 0.25, maxBounds: LIMITES, minZoom: TILES.minZoom, maxZoom: TILES.maxZoom });
L.control.zoom({ position: 'topright' }).addTo(mapa);
L.tileLayer(TILES.url, TILES).addTo(mapa);
mapa.setView(VISTA.centro, VISTA.zoom);
const paneRotulos = mapa.createPane('rotulos');
paneRotulos.style.zIndex = 450;
paneRotulos.style.pointerEvents = 'none';

// O markercluster continua um lote pendente mesmo depois de clearLayers, então novos pedidos esperam o lote atual acabar.
let carregando = false, fila = null, aoCarregar = null;
const grupo = L.markerClusterGroup({
  disableClusteringAtZoom: 6, chunkedLoading: true, showCoverageOnHover: false,
  iconCreateFunction: (c) => L.divIcon({ className: 'cluster', html: `<span>${c.getChildCount()}</span>`, iconSize: [40, 40] }),
  chunkProgress: (feito, total) => {
    if (feito < total) return;
    setTimeout(() => {
      carregando = false;
      if (fila) { const v = fila; fila = null; pinos(v); } else if (aoCarregar) { const f = aoCarregar; aoCarregar = null; f(); }
    });
  },
}).addTo(mapa);
const areas = L.layerGroup().addTo(mapa);
const camadaMeus = L.layerGroup().addTo(mapa);

const Pino = L.DivIcon.extend({
  createIcon(old) { return comCor(L.DivIcon.prototype.createIcon.call(this, old), this.options.cor); },
});
const icones = {};
const icone = (id, achado) => (icones[`${id}|${achado}`] ??= new Pino({ className: achado ? 'pino achado' : 'pino', html: `<span>${esc(cat(id).icone)}</span>`, cor: cat(id).cor, iconSize: [26, 26] }));
const iconeMeu = new Pino({ className: 'pino', html: '<span>📌</span>', cor: '#ff4fa3', iconSize: [26, 26] });

const marcas = new Map();
function marca(item) {
  const k = chave(item);
  let m = marcas.get(k);
  if (!m) {
    m = L.marker(ll(item.x, item.y), { icon: icone(item.cat, false), title: item.spoiler ? 'Spoiler' : item.nome });
    m.bindPopup(() => popup(item), { className: 'popup' });
    if (item.precisao === 'aproximado' && item.raio > 0) {
      m.area = L.circle(ll(item.x, item.y), { radius: item.raio, className: 'area-aproximada', color: cat(item.cat).cor, interactive: false });
    }
    marcas.set(k, m);
  }
  pintar(m, item);
  return m;
}

function pintar(m, item) {
  const ic = icone(item.cat, st.achados.has(chave(item)));
  if (m.options.icon !== ic) m.setIcon(ic);
}

function pinos(vis) {
  if (carregando) { fila = vis; return; }
  carregando = true;
  grupo.clearLayers();
  areas.clearLayers();
  const ms = vis.filter(temLocal).map(marca);
  for (const m of ms) if (m.area) areas.addLayer(m.area);
  grupo.addLayers(ms);
}

function abrir(item) {
  if (!temLocal(item)) return;
  if (carregando) { aoCarregar = () => abrir(item); return; }
  const m = marca(item);
  if (grupo.hasLayer(m)) return grupo.zoomToShowLayer(m, () => m.openPopup());
  // item escondido pelos filtros: mostra o popup solto no lugar
  mapa.setView(m.getLatLng(), 6, { animate: !calmo() });
  L.popup({ className: 'popup' }).setLatLng(m.getLatLng()).setContent(popup(item)).openOn(mapa);
}

const linkDe = (item) => `${location.href.split('#')[0]}#${item.aba}/${encodeURIComponent(item.id)}`;

function popup(item) {
  const k = chave(item), c = cat(item.cat);
  const marcar = botao('', () => { alternar(item); rotular(); }, { class: 'principal' });
  const rotular = () => {
    const sim = st.achados.has(k);
    marcar.textContent = sim ? '✓ Achado' : 'Marcar como achado';
    marcar.setAttribute('aria-pressed', String(sim));
  };
  rotular();
  const copiar = botao('Copiar link', async () => {
    try { await navigator.clipboard.writeText(linkDe(item)); copiar.textContent = 'Link copiado'; } catch { prompt('Copie o link:', linkDe(item)); }
  });
  const ref = typeof item.ref === 'string' && /^https?:\/\//i.test(item.ref)
    ? h('a', { href: item.ref, target: '_blank', rel: 'noopener noreferrer' }, 'Ver fonte') : null;
  const el = comCor(h('div', { class: 'popup' + (oculto(item) ? ' spoiler-oculto' : '') },
    h('h3', {}, `${c.icone} ${item.nome}`),
    item.sub && h('span', { class: 'item-sub' }, item.sub),
    item.desc && h('p', { class: 'item-desc' }, item.desc),
    (item.confirmar || item.precisao === 'aproximado') && h('div', {},
      item.confirmar && h('span', { class: 'selo-confirmar' }, 'a confirmar'),
      item.precisao === 'aproximado' && h('span', { class: 'area-aproximada' }, 'área aproximada')),
    ref,
    h('div', { class: 'acoes' }, marcar, copiar)), c.cor);
  // Spoiler: o primeiro toque só revela, sem acionar os botões.
  el.addEventListener('click', (e) => {
    if (!el.classList.contains('spoiler-oculto')) return;
    e.stopPropagation(); e.preventDefault();
    el.classList.remove('spoiler-oculto');
    st.revelados.add(k);
    $lista.querySelector(`[data-key="${CSS.escape(k)}"]`)?.classList.remove('spoiler-oculto');
  }, true);
  return el;
}

// ---------- lista, chips, contadores ----------
function render() {
  const sobre = st.aba === 'sobre';
  $('#sobre').hidden = !sobre;
  $('#ferramentas').hidden = sobre;
  if (sobre) { pinos([]); return contadores(); }
  const todos = st.itens[st.aba];
  const q = norm($busca.value.trim()), f = filtro();
  const base = todos.filter((i) => (!q || i._busca.includes(q)) && (f === 'todos' || (f === 'achados') === st.achados.has(chave(i))));
  const ativas = st.ativas[st.aba];
  st.vis = base.filter((i) => ativas.has(i.cat));
  chips(todos, base);
  lista();
  pinos(st.vis);
  contadores();
}

function chips(todos, base) {
  const conta = {};
  for (const i of base) conta[i.cat] = (conta[i.cat] || 0) + 1;
  const ids = [...new Set(todos.map((i) => i.cat))]; // já na ordem de categorias.json
  $chips.replaceChildren(...ids.map((id) => comCor(h('button',
    { type: 'button', class: 'chip', 'aria-pressed': String(st.ativas[st.aba].has(id)), 'data-cat': id },
    `${cat(id).icone} ${cat(id).nome}`, h('b', {}, String(conta[id] || 0))), cat(id).cor)));
}

function lista() {
  const vis = st.vis;
  if (!vis.length) return $lista.replaceChildren(h('p', { class: 'vazio' }, st.itens[st.aba].length ? TEXTO_FILTRO : TEXTO_VAZIO));
  const grupos = new Map();
  for (const i of vis) {
    const g = cat(i.cat).grupo;
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g).push(i);
  }
  const frag = document.createDocumentFragment();
  for (const [g, itens] of grupos) {
    const n = st.limites[g] ?? POR_GRUPO;
    frag.append(h('section', {},
      h('h3', { class: 'grupo-titulo' }, `${g} `, h('span', {}, String(itens.length)),
        h('button', { type: 'button', class: 'grupo-so-este', 'data-grupo': g }, 'só este')),
      ...itens.slice(0, n).map(linha),
      itens.length > n && h('button', { type: 'button', class: 'mais', 'data-grupo': g }, `Mostrar mais (${itens.length - n} restantes)`)));
  }
  $lista.replaceChildren(frag);
}

function linha(i) {
  const k = chave(i), c = cat(i.cat);
  return comCor(h('div', { class: 'item' + (oculto(i) ? ' spoiler-oculto' : ''), 'data-key': k, tabindex: '0' },
    h('span', { class: 'item-ico', 'aria-hidden': 'true' }, c.icone),
    h('span', { class: 'item-nome' }, `${i.nome} `, i.confirmar && h('span', { class: 'selo-confirmar' }, 'a confirmar')),
    i.sub && h('span', { class: 'item-sub' }, i.sub),
    i.desc && h('span', { class: 'item-desc' }, i.desc),
    h('button', { type: 'button', class: 'item-check', 'aria-pressed': String(st.achados.has(k)), 'aria-label': 'Marcar como achado', title: 'Marcar como achado' }, '✓')), c.cor);
}

function contadores() {
  const aba = st.aba === 'sobre' ? null : st.aba;
  const c = contar(aba ? st.itens[aba] : Object.values(st.itens).flat());
  $('#progresso').textContent = `${plural(c.achados, 'achado', 'achados')} · ${plural(c.total, 'item', 'itens')} · ${c.noMapa} no mapa`;
  $('#fala').textContent = !c.total ? 'Esta aba ainda está vazia. Viu algo? Sugira um local com a fonte!'
    : c.achados === c.total ? `Você achou todos os ${c.total}${aba ? ' desta aba' : ''}. Lenda!`
    : `Você já achou ${c.achados} de ${c.total}${aba ? ' nesta aba' : ''}. Faltam ${c.total - c.achados}.`;
}

function alternar(item) {
  const k = chave(item);
  st.achados.has(k) ? st.achados.delete(k) : st.achados.add(k);
  gravar('ds:achados', [...st.achados]);
  if (filtro() !== 'todos') return render();
  if (marcas.has(k)) pintar(marcas.get(k), item);
  $lista.querySelector(`[data-key="${CSS.escape(k)}"] .item-check`)?.setAttribute('aria-pressed', String(st.achados.has(k)));
  contadores();
}

function usarLista(e) {
  const t = e.target;
  const so = t.closest('.grupo-so-este');
  if (so) {
    st.ativas[st.aba] = new Set(st.itens[st.aba].map((i) => i.cat).filter((id) => cat(id).grupo === so.dataset.grupo));
    return render();
  }
  const mais = t.closest('.mais');
  if (mais) { st.limites[mais.dataset.grupo] = (st.limites[mais.dataset.grupo] ?? POR_GRUPO) + 200; return lista(); }
  const el = t.closest('.item');
  const item = el && st.porChave.get(el.dataset.key);
  if (!item) return;
  if (el.classList.contains('spoiler-oculto')) { st.revelados.add(el.dataset.key); return el.classList.remove('spoiler-oculto'); }
  if (t.closest('.item-check')) return alternar(item);
  if (temLocal(item)) { history.replaceState(null, '', `#${item.aba}/${encodeURIComponent(item.id)}`); abrir(item); }
}

// ---------- abas e hash ----------
function rota() {
  const { aba, id } = parseHash(location.hash);
  if (aba !== st.aba) {
    st.aba = aba;
    st.limites = {};
    for (const b of $abas) b.setAttribute('aria-selected', String(b.dataset.aba === aba));
    render();
  }
  const item = id && st.porChave.get(`${aba}:${id}`);
  if (item) abrir(item);
}

// ---------- meus marcadores ----------
const $meus = $('#meus-marcadores');
const $semMeus = $meus.querySelector('.vazio'); // texto do index.html para lista vazia
let modoNovo = false;

function meus() {
  camadaMeus.clearLayers();
  $meus.replaceChildren(...st.marcadores.map((m) => {
    const pin = L.marker(ll(m.x, m.y), { icon: iconeMeu, title: m.nome })
      .bindPopup(() => h('div', { class: 'popup' }, h('h3', {}, `📌 ${m.nome}`), h('div', { class: 'acoes' }, botao('Excluir', () => excluir(m)))))
      .addTo(camadaMeus);
    return h('li', { class: 'item' },
      h('span', { class: 'item-ico', 'aria-hidden': 'true' }, '📌'),
      h('span', { class: 'item-nome' }, m.nome),
      h('span', { style: 'grid-area: check; display: flex; gap: 4px' },
        botao('Ver', () => { mapa.setView(pin.getLatLng(), Math.max(mapa.getZoom(), 6), { animate: !calmo() }); pin.openPopup(); }, { class: 'btn-mini' }),
        botao('Excluir', () => excluir(m), { class: 'btn-mini perigo' })));
  }));
  if (!st.marcadores.length && $semMeus) $meus.append($semMeus);
}
function salvarMeus() { gravar('ds:marcadores', st.marcadores); meus(); }
function excluir(m) {
  if (!confirm(`Excluir o marcador "${m.nome}"? Não dá para desfazer.`)) return;
  st.marcadores = st.marcadores.filter((x) => x !== m);
  mapa.closePopup();
  salvarMeus();
}
function modo(on) {
  modoNovo = on;
  mapa.getContainer().style.cursor = on ? 'crosshair' : '';
  $('#novo-marcador').setAttribute('aria-pressed', String(on));
  if (on) $('#fala').textContent = 'Toque no mapa onde quer o marcador. Esc cancela.';
  else contadores();
}
mapa.on('click', (e) => {
  if (!modoNovo) return;
  modo(false);
  const nome = prompt('Nome do marcador:')?.trim();
  if (!nome) return;
  st.marcadores.push(...validarMarcadores([{ nome, x: e.latlng.lng, y: e.latlng.lat }]));
  st.marcadores.forEach((m, i) => { m.id = `U${i + 1}`; });
  salvarMeus();
});

function exportar() {
  const dados = { app: 'desbravando-six', versao: 1, exportado: new Date().toISOString(), achados: [...st.achados], marcadores: st.marcadores };
  const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' }));
  h('a', { href: url, download: 'desbravando-six-progresso.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function importar(e) {
  const arq = e.target.files?.[0];
  e.target.value = '';
  if (!arq) return;
  try {
    if (arq.size > 5e6) throw new Error('arquivo grande demais');
    const d = JSON.parse(await arq.text());
    const achados = validarAchados(d?.achados), marcadores = validarMarcadores(d?.marcadores);
    if (!achados || !marcadores) throw new Error('formato inválido');
    if (!confirm(`Importar ${plural(achados.length, 'achado', 'achados')} e ${plural(marcadores.length, 'marcador', 'marcadores')}? Isso substitui o que está salvo neste navegador.`)) return;
    st.achados = new Set(achados);
    st.marcadores = marcadores;
    gravar('ds:achados', achados);
    salvarMeus();
    render();
  } catch (err) {
    console.error('Importação recusada:', err);
    alert('Esse arquivo não parece um backup do Desbravando Six. Use um arquivo gerado pelo botão Exportar.');
  }
}

// ---------- tema ----------
function tema(t) {
  document.documentElement.dataset.tema = t;
  gravar('ds:tema', t);
  $('#tema').setAttribute('aria-label', t === 'escuro' ? 'Mudar para o tema claro' : 'Mudar para o tema escuro');
}

// ---------- dados ----------
async function baixar(nome, padrao) {
  try {
    const r = await fetch(`data/${nome}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } catch (e) {
    console.error(`Falha ao carregar data/${nome}:`, e);
    return padrao;
  }
}

async function iniciar() {
  let t0 = null;
  try { t0 = localStorage.getItem('ds:tema'); } catch { /* sem storage: fica no padrão */ }
  tema(t0 === 'claro' ? 'claro' : 'escuro');
  $('#tema').addEventListener('click', () => tema(document.documentElement.dataset.tema === 'claro' ? 'escuro' : 'claro'));
  $('#sugerir').href = REPO ? `https://github.com/${REPO}/issues/new?title=${encodeURIComponent('Sugestão de local: ')}` : 'https://github.com/';

  const [cats, regioes, ...listas] = await Promise.all([
    baixar('categorias.json', {}), baixar('regions.json', []), ...Object.values(ARQUIVOS).map((a) => baixar(a, [])),
  ]);
  const ordemCat = {}, ordemGrupo = {};
  for (const [id, c] of Object.entries(cats || {})) {
    st.cats[id] = { ...CAT_PADRAO, ...c, id, cor: /^#[0-9a-f]{3,8}$/i.test(c?.cor) ? c.cor : CAT_PADRAO.cor };
    ordemCat[id] = Object.keys(ordemCat).length;
    ordemGrupo[st.cats[id].grupo] ??= Object.keys(ordemGrupo).length;
  }
  const pos = (o, k) => o[k] ?? 1e9;
  Object.keys(ARQUIVOS).forEach((aba, n) => {
    const itens = (Array.isArray(listas[n]) ? listas[n] : [])
      .filter((i) => i && i.id != null && typeof i.nome === 'string')
      .map((i) => ({ ...i, aba, id: String(i.id), _busca: norm(`${i.nome} ${i.sub ?? ''} ${i.desc ?? ''}`) }));
    itens.sort((a, b) => pos(ordemGrupo, cat(a.cat).grupo) - pos(ordemGrupo, cat(b.cat).grupo)
      || pos(ordemCat, a.cat) - pos(ordemCat, b.cat) || a.nome.localeCompare(b.nome, 'pt-BR'));
    st.itens[aba] = itens;
    st.ativas[aba] = new Set(itens.map((i) => i.cat));
    for (const i of itens) st.porChave.set(chave(i), i);
  });

  const rotulos = L.layerGroup();
  for (const r of Array.isArray(regioes) ? regioes : []) {
    if (!Number.isFinite(r?.x) || !Number.isFinite(r?.y) || SEM_ROTULO.includes(r.nome)) continue;
    L.marker(ll(r.x, r.y), { pane: 'rotulos', interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'rotulo-regiao', html: `<span>${esc(r.nome)}</span>`, iconSize: [0, 0] }) }).addTo(rotulos);
  }
  // shortcut: rótulos somem abaixo de ZOOM_ROTULOS para não se amontoarem; trocar por detecção de colisão se precisar de rótulos na vista inicial.
  const verRotulos = () => (mapa.getZoom() >= ZOOM_ROTULOS ? rotulos.addTo(mapa) : rotulos.remove());
  mapa.on('zoomend', verRotulos);
  verRotulos();

  let espera;
  $busca.addEventListener('input', () => { clearTimeout(espera); espera = setTimeout(render, 150); });
  for (const r of document.querySelectorAll('input[name="filtro"]')) r.addEventListener('change', render);
  $spoilers.addEventListener('change', () => lista());
  $('#grupos-tudo').addEventListener('click', () => { st.ativas[st.aba] = new Set(st.itens[st.aba]?.map((i) => i.cat)); render(); });
  $('#grupos-nada').addEventListener('click', () => { st.ativas[st.aba] = new Set(); render(); });
  $chips.addEventListener('click', (e) => {
    const id = e.target.closest('.chip')?.dataset.cat;
    if (id == null) return;
    const s = st.ativas[st.aba];
    s.has(id) ? s.delete(id) : s.add(id);
    render();
  });
  $('#limpar').addEventListener('click', () => {
    if (st.aba === 'sobre') return;
    const nomeAba = $abas.find((b) => b.dataset.aba === st.aba)?.textContent.trim() || st.aba;
    if (!confirm(`Limpar todos os achados da aba ${nomeAba}? Não dá para desfazer.`)) return;
    for (const k of [...st.achados]) if (k.startsWith(`${st.aba}:`)) st.achados.delete(k);
    gravar('ds:achados', [...st.achados]);
    render();
  });
  $lista.addEventListener('click', usarLista);
  $lista.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('item')) usarLista(e); });
  for (const b of $abas) b.addEventListener('click', () => { location.hash = b.dataset.aba; });
  $('#novo-marcador').addEventListener('click', () => modo(!modoNovo));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modoNovo) modo(false); });
  const $gaveta = $('#gaveta');
  $gaveta?.addEventListener('click', () => {
    const fechado = $('#painel').classList.toggle('recolhido');
    $gaveta.setAttribute('aria-expanded', String(!fechado));
    $gaveta.setAttribute('aria-label', fechado ? 'Abrir painel' : 'Recolher painel');
  });
  $('#exportar').addEventListener('click', exportar);
  $('#importar').addEventListener('change', importar);
  addEventListener('hashchange', rota);

  meus();
  rota();
}

// ---------- self-check: abra com ?teste ----------
function testes() {
  const itens = [{ aba: 'mapa', id: 'A', x: 1, y: 2, sem_local: false }, { aba: 'mapa', id: 'B', x: null, y: null, sem_local: true }];
  const c = contar(itens, new Set(['mapa:A', 'veiculos:A']));
  console.assert(c.achados === 1 && c.total === 2 && c.noMapa === 1, 'contar', c);
  console.assert(contar([], new Set()).total === 0, 'contar vazio');
  console.assert(norm('São JOÃO Ação') === 'sao joao acao', 'norm');
  console.assert(norm(null) === '', 'norm null');
  console.assert(norm('Roda-Gigante').includes(norm('roda gigante')), 'norm hífen');
  const p = parseHash('#veiculos/L1');
  console.assert(p.aba === 'veiculos' && p.id === 'L1', 'hash com id', p);
  console.assert(parseHash('#sobre').id === null && parseHash('#sobre').aba === 'sobre', 'hash sem id');
  console.assert(parseHash('#xyz/1').aba === 'mapa' && parseHash('').aba === 'mapa', 'hash inválido');
  console.assert(parseHash('#%E0%A4%A').aba === 'mapa', 'hash malformado');
  console.assert(esc('<a "x">&') === '&lt;a &quot;x&quot;&gt;&amp;', 'esc');
  console.assert(validarMarcadores([{ nome: 'a', x: 1, y: 2 }])?.length === 1, 'marcador ok');
  console.assert(validarMarcadores([{ nome: 'a', x: '1', y: 2 }]) === null && validarMarcadores({}) === null, 'marcador ruim');
  console.assert(validarAchados(['mapa:L1']) && !validarAchados(['outra:L1']) && !validarAchados([1]), 'achados');
  console.info('testes() terminou; falhas aparecem acima como "Assertion failed".');
}
if (new URLSearchParams(location.search).has('teste')) testes();

iniciar().catch((e) => {
  console.error('Falha ao iniciar o app:', e);
  $lista?.replaceChildren(h('p', { class: 'vazio' }, 'Algo deu errado ao abrir o mapa. Recarregue a página.'));
});
