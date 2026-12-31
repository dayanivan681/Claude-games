/* Papel, versión web: el lector de la app nativa, con sus medidas, sus gestos y sus textos.
   Trae un libro de muestra. Los de Kindle no se abren aquí: una web no puede entrar en la página de Amazon. */
'use strict';
{
const $ = id => document.getElementById(id);
const raiz = document.documentElement, app = $('app');
const entre = (valor, minimo, maximo) => Math.min(Math.max(valor, minimo), maximo);
const simbolo = (nombre, clase = '') => `<svg class="${clase}" aria-hidden="true"><use href="#i-${nombre}"/></svg>`;
const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)');

const LIBRO = { autor: 'Miguel de Cervantes', titulo: 'Don Quijote de la Mancha' };

/** Lo que se recuerda en este aparato. Si el navegador no deja guardar, se lee igual. */
const almacen = {
  leer(clave, siFalta) {
    try { return JSON.parse(localStorage.getItem(`papel.${clave}`)) ?? siFalta; } catch { return siFalta; }
  },
  guardar(clave, valor) {
    try { localStorage.setItem(`papel.${clave}`, JSON.stringify(valor)); } catch { /* Sin sitio, o en privado. */ }
  },
};


// ------------------------------------------------------------------ Ajustes

const PAPELES = [
  { id: 'electronica', nombre: 'Tinta electrónica', pagina: '#e3e1d9', tinta: '#2b2b29', grano: 'tinta' },
  { id: 'novela', nombre: 'Novela', pagina: '#f6eddb', tinta: '#2d251c', grano: 'fibra' },
  { id: 'antiguo', nombre: 'Libro antiguo', pagina: '#ebdabb', tinta: '#3b2b1b', grano: 'fibra' },
  { id: 'algodon', nombre: 'Algodón', pagina: '#fcfaf5', tinta: '#1f1f1e', grano: 'fibra' },
  { id: 'noche', nombre: 'Noche', pagina: '#1c1a17', tinta: '#b9af9f', grano: 'tinta' },
];
const PROPIO = { id: 'propio', nombre: 'A mi gusto', pagina: '#e9ebdd', tinta: '#26302a', grano: 'fibra' };

const LETRAS = {
  iowan: ['Iowan', '"Iowan Old Style", Palatino, Georgia, serif'],
  newyork: ['New York', 'ui-serif, "New York", Georgia, serif'],
  sanfrancisco: ['San Francisco', '-apple-system, system-ui, "Helvetica Neue", Arial, sans-serif'],
};
const TAMANOS = [14, 15, 16, 17.25, 18.5, 20, 21.5, 23, 25, 27, 29.5, 32, 35, 38];
const RENGLON = 1.52;
const MARGENES = { estrecho: ['Estrechos', 22], medio: ['Medios', 40], ancho: ['Anchos', 60] };

/** Lo que se puede ver al pie de la página, en el orden en que se recorre al tocarlo. */
const PROGRESOS = {
  pagina: ['Página', l => `Página ${l.numero} de ${l.total}`],
  capitulo: ['Capítulo', l => l.capitulo.numero],
  porcentaje: ['% completado', l => `${l.porcentaje} %`],
  tiempoCapitulo: ['Tiempo restante del\u00a0capítulo', l => quedan(l.finDelCapitulo - l.posicion, 'del capítulo')],
  tiempoLibro: ['Tiempo restante del\u00a0libro', l => quedan(total - l.posicion, 'del libro')],
  nada: ['Ninguno', () => ''],
};

/** Los que devuelve «Restablecer». La letra y su tamaño no cambian con él, igual que en la app. */
const DE_SERIE = {
  papel: 'electronica', propio: PROPIO, textura: 0.6, calidez: 0,
  margen: 'medio', progreso: 'pagina', progresoDerecho: 'porcentaje',
};
const ajustes = { ...DE_SERIE, letra: 'iowan', tamano: 4, ...almacen.leer('ajustes', {}) };
if (!(ajustes.letra in LETRAS)) ajustes.letra = 'iowan';
if (!(ajustes.margen in MARGENES)) ajustes.margen = 'medio';
if (!(ajustes.tamano in TAMANOS)) ajustes.tamano = 4;

function cambiar(nuevos) {
  Object.assign(ajustes, nuevos);
  almacen.guardar('ajustes', ajustes);
  if ('margen' in nuevos || 'letra' in nuevos || 'tamano' in nuevos) componer();
  else pintar();
  vestirTodo();
  pintarAjustes();
}

const papeles = () => [...PAPELES, ajustes.propio];
const elegido = () => papeles().find(p => p.id === ajustes.papel) ?? PAPELES[0];


// ------------------------------------------------------------------ Papel y tinta

/** Claridad media de cada grano: con ella se calcula el color liso que lo imita. */
const MEDIA = { tinta: 0.9623, fibra: 0.9555 };
const CONTRASTE_MINIMO = 4.5;

const aRGB = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const aHex = color => '#' + color.map(v => Math.round(entre(v, 0, 1) * 255).toString(16).padStart(2, '0')).join('');
const mezclar = (a, b, cuanto) => a.map((v, i) => v + (b[i] - v) * (cuanto[i] ?? cuanto));

function luminancia(color) {
  const [r, g, b] = color.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contraste(a, b) {
  const [claro, oscuro] = [luminancia(aRGB(a)), luminancia(aRGB(b))].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

/** Pone un papel, con la luz cálida que haya, en un elemento y en todo lo que lleva dentro. */
function vestir(elemento, papel) {
  const luz = [1, 1 - 0.10 * ajustes.calidez, 1 - 0.34 * ajustes.calidez];
  const pagina = aRGB(papel.pagina).map((v, i) => v * luz[i]);
  const tinta = aRGB(papel.tinta).map((v, i) => v * luz[i]);
  const noche = luminancia(tinta) > luminancia(pagina);
  // Sobre una página oscura el grano solo se ve si aclara.
  const textura = ajustes.textura * (noche ? 0.55 : 1), sombra = textura * (1 - MEDIA[papel.grano]);
  const franja = pagina.map(v => noche ? v + sombra * (1 - v) : v * (1 - sombra));
  const variables = {
    pagina: aHex(pagina), tinta: aHex(tinta), franja: aHex(franja),
    grano: `var(--png-${papel.grano})`, textura,
    mezcla: noche ? 'screen' : 'multiply', filtro: noche ? 'invert(1)' : 'none',
  };
  for (const nombre in variables) elemento.style.setProperty(`--${nombre}`, variables[nombre]);
  return { pagina, tinta, noche, franja: variables.franja };
}

/** Los colores de subrayar, como los de Kindle. De noche se ven oscuros, para que se lea la letra clara. */
const COLORES = {
  azul: ['#54f7f7', [0, .282, .506]],
  rosa: ['#ffd6e2', [.51, .082, .302]],
  naranja: ['#ffdbb5', [.522, .161, 0]],
  amarillo: ['#f2e36d', [.345, .267, 0]],
  verde: ['#4cfcc1', [0, .322, .153]],
};
const MARCA = ['#dae0e2', [.32, .32, .32]];
const subrayador = document.head.appendChild(document.createElement('style'));

function vestirTodo() {
  const { pagina, tinta, noche, franja } = vestir(raiz, elegido());
  raiz.classList.toggle('noche', noche);
  raiz.style.setProperty('--tinta-elegida', aHex(tinta));
  subrayador.textContent = Object.entries({ ...COLORES, marca: MARCA, hallazgo: MARCA }).map(([nombre, [deDia, deNoche]]) => {
    const color = noche ? mezclar(pagina, tinta, deNoche) : mezclar(tinta, pagina, aRGB(deDia));
    return `::highlight(${nombre}) { background-color: ${aHex(color)} }`;
  }).join('\n');
  document.querySelector('meta[name="theme-color"]').content = franja;
}


// ------------------------------------------------------------------ Hoja

/** Medidas de la pantalla en este momento y dónde cabe el texto en ella. */
let hoja = {};

function medir() {
  const segura = getComputedStyle($('regla-segura'));
  const [arriba, derecha, abajo, izquierda] =
    ['Top', 'Right', 'Bottom', 'Left'].map(lado => parseFloat(segura[`padding${lado}`]) || 0);
  const sola = window.top === window;
  const instalada = sola && (navigator.standalone === true
    || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches);

  const ancho = innerWidth;
  // Después de girar el teléfono, iOS le da a una web instalada un alto que no es. Este sí lo es.
  const alto = instalada
    ? Math.min(Math.max(innerHeight, $('regla-alta').offsetHeight), outerHeight || Infinity)
    : innerHeight;

  // En el iPhone Duo, iOS reserva una franja a un lado para la hora. Una web solo puede darle color.
  const esDuo = Math.min(screen.width, screen.height) === 466 && Math.max(screen.width, screen.height) === 678;
  const franja = esDuo && sola ? entre(outerWidth - ancho, 0, 120) : 0;
  // Cerrado y tumbado hacia la izquierda, la franja queda a ese lado.
  const franjaIzquierda = franja > 0 && ancho > alto && ancho < 700 && (screen.orientation?.angle ?? window.orientation) === 90;

  const dos = ancho > alto && ancho >= 800;
  const doblez = (ancho + franja) / 2;
  const [, margen] = MARGENES[ajustes.margen];
  const maximo = Math.max(480, TAMANOS[ajustes.tamano] * 27);

  let canal = 45, columna, x;
  if (dos) {
    // Las dos páginas son iguales a cada lado del doblez. Si la franja se come el margen de fuera,
    // el que se elige se nota en el del lomo.
    const tapado = Math.max(franja, derecha, izquierda);
    const fuera = tapado ? Math.max(margen, tapado + 4 + Math.max(0, margen - 40) * 0.8) : margen;
    if (tapado) canal = 2 * margen + 1;
    if ((2 * doblez - canal) % 2) canal += 1;
    columna = Math.floor(Math.min(doblez - fuera - canal / 2, maximo));
    x = doblez - canal / 2 - columna;
  } else {
    const junto = 4 + Math.max(0, margen - 40);
    const x0 = franjaIzquierda ? junto : Math.max(margen, izquierda + 4);
    const x1 = ancho - (franja && !franjaIzquierda ? junto : Math.max(margen, derecha + 4));
    columna = Math.floor(Math.min(x1 - x0, maximo));
    // En el centro de la pantalla, contando la franja, o lo más cerca que se pueda.
    x = entre((ancho + franja - columna) / 2 - (franjaIzquierda ? franja : 0), x0, x1 - columna);
  }

  // Cerrado y de pie, el encabezado va a la altura de la cámara y el texto empieza debajo, como en la app.
  let y = arriba + 48, encabezado = y - 22;
  if (!dos && franja && alto > ancho) [y, encabezado] = [86, 48];
  else if (instalada && esDuo && arriba > 40) [y, encabezado] = [arriba + 14, 48];
  let altoTexto = alto - y - Math.max(44, abajo + 10);
  if (altoTexto > 900) {
    y += (altoTexto - 900) / 2;
    altoTexto = 900;
    encabezado = y - 22;
  }

  const renglon = TAMANOS[ajustes.tamano] * RENGLON;
  const libre = dos ? doblez + 20 : 0;
  const barra = Math.min(ancho - libre - 56, 420);
  const pie = alto - 36 - (abajo > 34 ? abajo + 5 : dos ? 5 : 24);

  return {
    ancho, alto, franja, franjaIzquierda, dos, doblez, canal, columna, x, y, altoTexto, encabezado, arriba, abajo,
    paginas: dos ? 2 : 1,
    anchoTexto: dos ? 2 * columna + canal : columna,
    paso: columna + canal,
    pies: dos ? [x + columna / 2, x + columna * 1.5 + canal] : [x + columna / 2],
    renglon,
    botonesX: ancho - (franja && !franjaIzquierda ? 32 : Math.max(48.4, derecha + 32)),
    botonesY: franja && alto > 600 ? (dos ? 148 : 198) : arriba + 44,
    barra: {
      x: dos ? libre + (ancho - libre - barra) / 2 : entre(x + (columna - barra) / 2, 8, ancho - barra - 8),
      y: pie,
      ancho: barra,
    },
    // Un aviso baja lo justo para no pisar el último renglón.
    avisoY: Math.max(0, Math.min(y + Math.floor(altoTexto / renglon) * renglon + 2, alto - 50) - pie),
  };
}

function colocarHoja() {
  const px = {
    alto: hoja.alto, doblez: hoja.doblez, x: hoja.x, y: hoja.y, ancho: hoja.anchoTexto, 'alto-texto': hoja.altoTexto,
    canal: hoja.canal, tamano: TAMANOS[ajustes.tamano], 'botones-x': hoja.botonesX, 'botones-y': hoja.botonesY,
    'pie-x': hoja.barra.x, 'pie-y': hoja.barra.y, 'pie-ancho': hoja.barra.ancho,
    'aviso-y': hoja.avisoY,
  };
  for (const nombre in px) app.style.setProperty(`--${nombre}`, `${px[nombre]}px`);
  app.style.setProperty('--columnas', hoja.paginas);
  app.style.setProperty('--letra', LETRAS[ajustes.letra][1]);
  app.classList.toggle('dos', hoja.dos);
  app.classList.toggle('con-franja', hoja.franja > 0 && !hoja.franjaIzquierda);
  app.classList.toggle('franja-izquierda', hoja.franjaIzquierda);

  const poner = (elemento, x, y, ancho, alto = 20) => {
    elemento.style.cssText = `left:${x}px;top:${y}px;width:${ancho}px;height:${alto}px`;
  };
  [cabezas, folios].forEach((par, abajo) => par.forEach((elemento, lado) => {
    elemento.hidden = lado >= hoja.paginas;
    poner(elemento, hoja.x + lado * hoja.paso, abajo ? hoja.y + hoja.altoTexto + 12 : hoja.encabezado - 10, hoja.columna);
  }));

  // Los velos salen de la pantalla para que el borde difuminado solo se note por dentro.
  const borde = hoja.botonesX - 36;
  poner($('velo'), borde, -40, hoja.ancho - borde + 40, hoja.botonesY + 2 * 60 + 36 + 40);
  const tapa = hoja.barra.y < hoja.y + hoja.altoTexto;
  poner($('velo-pie'), -40, hoja.barra.y - 14, hoja.ancho + 80, tapa ? hoja.alto : 0);
}


// ------------------------------------------------------------------ Texto

const [cabezas, folios] = ['.cabeza', '.folio'].map(clase => [...document.querySelectorAll(clase)]);

// Los espacios entre etiquetas no son texto del libro.
{
  const paseo = document.createTreeWalker($('texto'), NodeFilter.SHOW_TEXT), sobran = [];
  while (paseo.nextNode()) if (!paseo.currentNode.data.trim()) sobran.push(paseo.currentNode);
  for (const nodo of sobran) nodo.remove();
}
{
  const original = document.querySelector('.capa'), copia = original.cloneNode(true);
  copia.querySelector('.flujo').removeAttribute('id');
  original.after(copia);
}

/** Cada carácter del libro tiene un número. Con él se guardan el lugar, los marcadores y los subrayados,
    así que valen con cualquier letra y en cualquier pantalla. */
const capas = [...document.querySelectorAll('.capa')].map(capa => {
  const flujo = capa.querySelector('.flujo'), nodos = [];
  const paseo = document.createTreeWalker(flujo, NodeFilter.SHOW_TEXT);
  let inicio = 0;
  while (paseo.nextNode()) {
    const nodo = paseo.currentNode;
    nodos.push({ nodo, inicio, bloque: nodo.parentElement.closest('p, h2') });
    inicio += nodo.length;
  }
  return {
    capa, flujo, nodos, total: inicio,
    movil: capa.querySelector('.movil'), apuntes: capa.querySelector('.apuntes'),
    encabezados: [...capa.querySelectorAll('header')],
  };
});
const { nodos, total } = capas[0];

const capitulos = [...$('texto').querySelectorAll('section')].map(seccion => ({
  numero: seccion.querySelector('.numero').textContent,
  titulo: seccion.querySelector('h2').textContent,
  desde: nodos.find(({ nodo }) => seccion.contains(nodo)).inicio,
}));

const nodoDe = i => {
  let a = 0, b = nodos.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (nodos[m].inicio <= i) a = m; else b = m - 1;
  }
  return a;
};
const letraEn = i => { const n = nodos[nodoDe(i)]; return n.nodo.data[i - n.inicio]; };

const regla = document.createRange();

/** Dónde se ve un carácter. Los espacios que no se dibujan toman el sitio del que sigue. */
function lugarDe(capa, i) {
  for (let k = nodoDe(i); k < nodos.length; k++) {
    const { nodo, inicio } = capa.nodos[k];
    for (let j = Math.max(i - inicio, 0); j < nodo.length; j++) {
      regla.setStart(nodo, j);
      regla.setEnd(nodo, j + 1);
      const rectas = [...regla.getClientRects()];
      if (rectas.length) return rectas.reduce((a, b) => b.width > a.width ? b : a);
    }
  }
  return capa.flujo.getBoundingClientRect();
}

/** El texto entre dos caracteres, partido por nodos: [nodo, desde, hasta]. */
function tramos(capa, desde, hasta) {
  const lista = [];
  for (let k = nodoDe(desde); k < nodos.length && nodos[k].inicio < hasta; k++) {
    const { nodo, inicio, bloque } = capa.nodos[k];
    lista.push({ nodo, bloque, a: Math.max(desde - inicio, 0), b: Math.min(hasta - inicio, nodo.length) });
  }
  return lista;
}

function rango(capa, desde, hasta) {
  const partes = tramos(capa, desde, hasta), r = document.createRange();
  r.setStart(partes[0].nodo, partes[0].a);
  r.setEnd(partes.at(-1).nodo, partes.at(-1).b);
  return r;
}

function copiaDe(desde, hasta) {
  let texto = '', anterior;
  for (const { nodo, bloque, a, b } of tramos(capas[0], desde, hasta)) {
    if (anterior && anterior !== bloque) texto += '\n';
    texto += nodo.data.slice(a, b);
    anterior = bloque;
  }
  return texto;
}

/** El primer carácter de cada columna del libro. Una columna es una página. */
let inicios = [0];

function componer() {
  hoja = medir();
  colocarHoja();

  // Cada encabezado ocupa renglones enteros: así las dos páginas acaban a la misma altura.
  for (const { encabezados } of capas) for (const e of encabezados) e.style.height = '';
  const altos = capas[0].encabezados.map(e => {
    const alto = Math.ceil(e.getBoundingClientRect().height / hoja.renglon - 0.02) * hoja.renglon;
    return Math.min(alto, hoja.altoTexto);
  });
  for (const { encabezados } of capas) encabezados.forEach((e, k) => { e.style.height = `${altos[k]}px`; });

  const capa = capas[0], origen = capa.flujo.getBoundingClientRect().left - hoja.canal / 2;
  const columnaEn = i => Math.floor((lugarDe(capa, i).left - origen) / hoja.paso);
  const ultima = columnaEn(total - 1);
  inicios = [0];
  for (let c = 1; c <= ultima; c++) {
    let a = inicios[c - 1] + 1, b = total - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (columnaEn(m) >= c) b = m; else a = m + 1;
    }
    inicios.push(a);
  }

  terminarPaso();
  pliego = Math.floor(columnaDe(ancla) / hoja.paginas);
  mover(capas[activa], pliego);
  pintarResaltes();
  if (seleccion) dejarDeMarcar();
  pintar();
  colocarPanel();
}

const columnaDe = i => {
  let a = 0, b = inicios.length - 1;
  while (a < b) {
    const m = (a + b + 1) >> 1;
    if (inicios[m] <= i) a = m; else b = m - 1;
  }
  return a;
};


// ------------------------------------------------------------------ Pasar de página

let activa = 0, pliego = 0;
/** El primer carácter que se veía al llegar aquí. No cambia al girar o al cambiar la letra. */
let ancla = entre(almacen.leer('lugar', 0), 0, total - 1);
/** Adónde vuelve «Volver a la página», y cuántas páginas se han pasado desde el salto. */
let regreso = null, pasadas = 0;
let desdeCuando = performance.now();
let ritmo = almacen.leer('ritmo', []);

const primera = () => pliego * hoja.paginas;
const inicioDe = columna => inicios[columna] ?? total;
const seVe = i => i >= inicioDe(primera()) && i < inicioDe(primera() + hoja.paginas);
const mover = ({ movil }, destino) => {
  movil.style.transform = `translateX(${-destino * hoja.paginas * hoja.paso}px)`;
};

function terminarPaso() {
  for (const { capa } of capas) for (const a of capa.getAnimations()) a.finish();
}

function irA(destino, sentido = 0) {
  terminarPaso();
  const sale = capas[activa].capa, entra = capas[activa ^= 1].capa;
  pliego = destino;
  mover(capas[activa], destino);
  entra.classList.add('activa');
  sale.classList.remove('activa');
  entra.inert = false;
  sale.inert = true;

  const x = sinMovimiento.matches ? 0 : 14 * sentido, tiempo = { duration: 240, easing: 'ease-out' };
  sale.classList.add('saliendo');
  entra.animate([{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: 'none' }], tiempo);
  sale.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-x}px)` }], tiempo)
    .finished.then(() => { if (!sale.classList.contains('activa')) sale.classList.remove('saliendo'); }, () => {});
  entra.classList.remove('saliendo');

  ancla = inicioDe(primera());
  desdeCuando = performance.now();
  almacen.guardar('lugar', ancla);
}

function pasar(sentido) {
  dejarDeMarcar();
  avisar('');
  ponerControles(false);
  const destino = pliego + sentido;
  if (destino < 0 || destino * hoja.paginas >= inicios.length) return;
  if (sentido > 0) anotarRitmo(inicioDe(destino * hoja.paginas) - inicioDe(primera()));
  if (regreso !== null && ++pasadas > 10) regreso = null;
  resaltar('hallazgo', null);
  irA(destino, sentido);
  pintar();
}

/** Va a otra parte del libro y recuerda de dónde se salió. */
function saltar(posicion) {
  const destino = Math.floor(columnaDe(posicion) / hoja.paginas);
  if (destino !== pliego) {
    if (regreso === null || pasadas > 0) regreso = ancla;
    pasadas = 0;
    irA(destino);
    if (seVe(regreso)) regreso = null;
  }
  pintar();
}

function volver() {
  const lugar = regreso;
  regreso = null;
  estado.aviso = '';
  resaltar('hallazgo', null);
  irA(Math.floor(columnaDe(lugar) / hoja.paginas));
  pintar();
}

/** Cuenta una página leída. Las que se pasan de largo o se dejan abiertas no dicen nada. */
function anotarRitmo(caracteres) {
  const porMinuto = caracteres * 60000 / Math.max(performance.now() - desdeCuando, 1000);
  if (porMinuto < 200 || porMinuto > 6000) return;
  ritmo = [...ritmo, Math.round(porMinuto)].slice(-20);
  almacen.guardar('ritmo', ritmo);
}

function quedan(caracteres, de) {
  if (caracteres <= 0) return '';
  if (ritmo.length < 3) return 'Calculando tu ritmo…';
  // La mediana de las últimas páginas: así no cuentan aquellas en que uno se distrae.
  const porMinuto = [...ritmo].sort((a, b) => a - b)[ritmo.length >> 1];
  const minutos = Math.round(caracteres / porMinuto), h = Math.floor(minutos / 60), m = minutos % 60;
  if (!minutos) return `Queda menos de 1 min ${de}`;
  if (!h) return `${m === 1 ? 'Queda' : 'Quedan'} ${m} min ${de}`;
  return `${h === 1 && !m ? 'Queda' : 'Quedan'} ${h} h ${m ? `${m} min ` : ''}${de}`;
}


// ------------------------------------------------------------------ Lo que rodea al texto

const estado = { leyendo: false, controles: false, aviso: '' };
let marcadores = almacen.leer('marcadores', []);

const porcentaje = numero =>
  numero + hoja.paginas > inicios.length ? 100 : Math.floor(numero / inicios.length * 100);

function lectura(lado = 0) {
  const c = primera(), posicion = inicioDe(c);
  const k = capitulos.findLastIndex(({ desde }) => desde <= posicion);
  return {
    numero: Math.min(c + 1 + lado, inicios.length), total: inicios.length, porcentaje: porcentaje(c + 1),
    capitulo: capitulos[k], posicion, finDelCapitulo: capitulos[k + 1]?.desde ?? total,
  };
}

const conMarcador = () => marcadores.some(seVe);
const recienLlegado = () => regreso !== null && pasadas === 0;
const ponerTexto = (elemento, texto) => { if (elemento.textContent !== texto) elemento.textContent = texto; };

function pintar() {
  if (!hoja.paginas) return;
  const { controles, aviso } = estado, conBarra = controles && !panel;
  app.classList.toggle('leyendo', estado.leyendo);
  app.classList.toggle('con-controles', estado.leyendo && controles);

  ponerTexto(cabezas[0], hoja.dos ? LIBRO.autor : LIBRO.titulo);
  ponerTexto(cabezas[1], LIBRO.titulo);

  // Donde va la barra, o un aviso, no se escribe el dato del pie.
  const ocupado = controles || recienLlegado() || !!aviso;
  folios.forEach((folio, lado) => {
    const libre = lado === hoja.paginas - 1;
    folio.classList.toggle('oculto', libre && ocupado);
    if (libre && ocupado) return;
    ponerTexto(folio, PROGRESOS[lado ? ajustes.progresoDerecho : ajustes.progreso][1](lectura(lado)));
  });

  const puesto = conMarcador();
  $('marcador').querySelector('use').setAttribute('href', puesto ? '#i-marcador-puesto' : '#i-marcador');
  $('marcador').setAttribute('aria-label', puesto ? 'Quitar marcador' : 'Poner marcador');
  ponerTexto($('alternar'), controles ? 'Ocultar los controles' : 'Mostrar los controles');

  const conAviso = !!aviso || (recienLlegado() && !controles);
  $('aviso').classList.toggle('visible', estado.leyendo && conAviso);
  $('barra').classList.toggle('visible', estado.leyendo && conBarra && !aviso);
  if (conAviso) {
    ponerTexto($('aviso-texto'), aviso);
    $('volver').hidden = !recienLlegado();
  }
  if (regreso !== null) ponerTexto($('volver').lastElementChild, rotuloDeVolver());
  if (destino === null) pintarBarra(primera() + 1);
}

const rotuloDeVolver = () => `Volver a la página ${columnaDe(regreso) + 1}`;

function ponerControles(si) {
  if (estado.controles === si) return;
  estado.controles = si;
  pintar();
}

let finDelAviso = 0;
function avisar(texto) {
  clearTimeout(finDelAviso);
  estado.aviso = texto;
  if (texto) finDelAviso = setTimeout(avisar, (recienLlegado() ? 6 : Math.max(3, texto.length / 12)) * 1000, '');
  pintar();
}

function alternarMarcador() {
  marcadores = conMarcador() ? marcadores.filter(m => !seVe(m)) : [...marcadores, inicioDe(primera())];
  almacen.guardar('marcadores', marcadores);
  pintar();
}


// ------------------------------------------------------------------ Barra de avance

/** A qué página se lleva la barra mientras tiene el dedo encima. */
let destino = null;

function pintarBarra(numero) {
  const cuantas = Math.max(inicios.length, 2), linea = $('linea');
  linea.style.setProperty('--lugar', `calc(9px + ${(numero - 1) / (cuantas - 1)} * (100% - 18px))`);
  linea.setAttribute('aria-valuemax', inicios.length);
  linea.setAttribute('aria-valuenow', numero);
  linea.setAttribute('aria-valuetext', `Página ${numero} de ${inicios.length}`);
  ponerTexto($('cuenta'), `${numero} de ${inicios.length} · ${porcentaje(numero)} %`);
  ponerTexto($('cuenta-larga'), `${inicios.length} de ${inicios.length} · 100 %`);
}

{
  const linea = $('linea');
  let x0 = 0, desde = 0;
  linea.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button) return;
    linea.setPointerCapture(e.pointerId);
    linea.classList.add('con-dedo');
    x0 = e.clientX;
    destino = desde = primera() + 1;
  });
  linea.addEventListener('pointermove', e => {
    if (destino === null) return;
    // Se arrastra desde donde está, y los primeros puntos no cuentan: un toque suelto no lleva a otra parte.
    const x = e.clientX - x0, recorrido = Math.abs(x) < 4 ? 0 : x - 4 * Math.sign(x);
    destino = entre(desde + Math.round(recorrido / (linea.clientWidth - 18) * inicios.length), 1, inicios.length);
    pintarBarra(destino);
  });
  const soltar = llega => {
    if (destino === null) return;
    const numero = destino;
    destino = null;
    linea.classList.remove('con-dedo');
    if (llega && numero !== desde) saltar(inicioDe(numero - 1)); else pintar();
  };
  linea.addEventListener('pointerup', () => soltar(true));
  linea.addEventListener('pointercancel', () => soltar(false));
  linea.addEventListener('keydown', e => {
    const sentido = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!sentido) return;
    e.preventDefault();
    e.stopPropagation();
    const salto = Math.max(Math.round(inicios.length / 100), hoja.paginas);
    saltar(inicioDe(entre(primera() + sentido * salto, 0, inicios.length - 1)));
  });
}


// ------------------------------------------------------------------ Subrayados y notas

/** Cada uno es { desde, hasta, color, nota }. Una nota puede no tener color. */
let resaltes = almacen.leer('resaltes', []).filter(r => r.desde < r.hasta && r.hasta <= total);
/** El texto marcado ahora: { desde, hasta, resalte }. */
let seleccion = null;

function resaltar(nombre, lista, prioridad = 0) {
  if (!CSS.highlights) return;
  if (!lista?.length) return CSS.highlights.delete(nombre);
  const h = new Highlight(...lista.flatMap(({ desde, hasta }) => capas.map(capa => rango(capa, desde, hasta))));
  h.priority = prioridad;
  CSS.highlights.set(nombre, h);
}

function pintarResaltes() {
  for (const color in COLORES) resaltar(color, resaltes.filter(r => r.color === color));
  // Cada nota lleva su señal al final del texto.
  const origen = capas[activa].movil.getBoundingClientRect();
  const senales = resaltes.filter(r => r.nota).map(r => {
    const lugar = lugarDe(capas[activa], r.hasta - 1);
    return `<svg style="left:${lugar.right - origen.left - 3}px;top:${lugar.top - origen.top - 7}px"><use href="#i-apunte"/></svg>`;
  }).join('');
  for (const { apuntes } of capas) apuntes.innerHTML = senales;
}

function guardarResaltes() {
  resaltes.sort((a, b) => a.desde - b.desde);
  almacen.guardar('resaltes', resaltes);
  pintarResaltes();
}

const resalteEn = i => resaltes.find(r => r.color && r.desde <= i && i < r.hasta)
  ?? resaltes.find(r => r.desde <= i && i < r.hasta);

/** El carácter que hay en ese punto de la página, y a cuánto queda. */
function caracterEn(x, y) {
  const columna = primera() + (hoja.dos && x > hoja.doblez ? 1 : 0);
  if (columna >= inicios.length) return null;
  const capa = capas[activa];
  const caja = i => {
    const r = lugarDe(capa, i), aire = Math.max((hoja.renglon - r.height) / 2, 0);
    return { izquierda: r.left, derecha: r.right, arriba: r.top - aire, abajo: r.bottom + aire };
  };
  let a = inicios[columna], b = inicioDe(columna + 1) - 1;
  while (a < b) {
    const m = (a + b) >> 1, c = caja(m);
    if (c.abajo <= y || (c.arriba <= y && c.derecha <= x)) a = m + 1; else b = m;
  }
  const c = caja(a);
  return { i: a, lejos: Math.max(c.izquierda - x, x - c.derecha, c.arriba - y, y - c.abajo, 0) };
}

function palabraEn(i) {
  const n = nodos[nodoDe(i)], texto = n.nodo.data, esLetra = k => /[\p{L}\p{N}\p{M}]/u.test(texto[k] ?? '');
  let a = i - n.inicio;
  if (!esLetra(a)) a = esLetra(a - 1) ? a - 1 : esLetra(a + 1) ? a + 1 : a;
  let b = a;
  while (esLetra(a - 1)) a--;
  while (esLetra(b + 1)) b++;
  return [n.inicio + a, n.inicio + b + 1];
}

let origenDeMarca = null;

function empezarAMarcar(x, y) {
  const punto = caracterEn(x, y);
  if (!punto || punto.lejos > 20) return false;
  esconderMenuDeTexto();
  ponerControles(false);
  origenDeMarca = palabraEn(punto.i);
  marcar(...origenDeMarca);
  return true;
}

function marcarHasta(x, y) {
  const punto = caracterEn(x, entre(y, hoja.y + 1, hoja.y + hoja.altoTexto - 1));
  if (!punto) return;
  const [a, b] = palabraEn(punto.i);
  marcar(Math.min(a, origenDeMarca[0]), Math.max(b, origenDeMarca[1]));
}

function marcar(desde, hasta, resalte) {
  if (seleccion?.desde === desde && seleccion.hasta === hasta && seleccion.resalte === resalte) return;
  seleccion = { desde, hasta, resalte };
  resaltar('marca', [seleccion], 2);
}

function terminarDeMarcar() {
  if (!seleccion) return;
  // Lo marcado dentro de un subrayado es ese subrayado.
  const r = resalteEn(seleccion.desde);
  if (r && r.hasta >= seleccion.hasta) marcar(r.desde, r.hasta, r);
  mostrarMenuDeTexto();
}

function dejarDeMarcar() {
  if (!seleccion) return;
  seleccion = null;
  resaltar('marca', null);
  esconderMenuDeTexto();
}

const esconderMenuDeTexto = () => $('menu-de-texto').classList.remove('visible');

/** El rectángulo de lo que se ve de un texto. */
function zonaDe({ desde, hasta }) {
  const zona = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const { nodo, a, b } of tramos(capas[activa], desde, hasta)) {
    regla.setStart(nodo, a);
    regla.setEnd(nodo, b);
    for (const r of regla.getClientRects()) {
      if (r.right < hoja.x - 12 || r.left > hoja.x + hoja.anchoTexto + 12) continue;
      zona.x0 = Math.min(zona.x0, r.left);
      zona.y0 = Math.min(zona.y0, r.top);
      zona.x1 = Math.max(zona.x1, r.right);
      zona.y1 = Math.max(zona.y1, r.bottom);
    }
  }
  return zona;
}

function mostrarMenuDeTexto() {
  const puesto = seleccion.resalte?.color;
  const boton = (accion, nombre, icono) => `<button data-accion="${accion}" aria-label="${nombre}">${simbolo(icono)}</button>`;
  $('acciones-de-texto').innerHTML = Object.entries(COLORES).map(([color, [tono]]) =>
    `<button class="gota" data-color="${color}" aria-pressed="${color === puesto}" aria-label="Subrayar en ${color}"><i style="--color:${tono}"></i></button>`
  ).join('') + '<hr>' + boton('nota', 'Nota', 'nota') + boton('copiar', 'Copiar', 'copiar')
    + (puesto ? boton('quitar', 'Quitar subrayado', 'papelera') : '');

  // Encima de lo marcado; si no cabe, debajo. Nunca se sale de la página.
  const menu = $('menu-de-texto'), zona = zonaDe(seleccion), centro = (zona.x0 + zona.x1) / 2;
  const [w, h] = [menu.offsetWidth, menu.offsetHeight], aire = 12;
  const aLaDerecha = hoja.dos && centro > hoja.doblez;
  const minimo = aLaDerecha ? hoja.doblez + 20 + aire : aire;
  const maximo = (hoja.dos && !aLaDerecha ? hoja.doblez - 20 : hoja.ancho) - aire - w;
  const x = Math.max(Math.min(Math.max(centro - w / 2, minimo), maximo), 8);
  let y = zona.y0 - aire - h;
  if (y < hoja.y - 20 + aire) y = zona.y1 + aire;
  y = Math.min(y, hoja.alto - aire - h);
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;
  menu.classList.add('visible');
}

function colorear(color) {
  const { desde, hasta, resalte } = seleccion;
  if (resalte) {
    // El mismo color otra vez lo quita. Si tiene una nota, la nota se queda.
    resalte.color = resalte.color === color ? null : color;
    if (!resalte.color && !resalte.nota) resaltes = resaltes.filter(r => r !== resalte);
  } else {
    const nuevo = { desde, hasta, color, nota: '' };
    resaltes = resaltes.filter(r => {
      if (r.hasta <= desde || r.desde >= hasta || !r.color) return true;
      if (r.desde < desde) r.hasta = desde;
      else if (r.hasta > hasta) r.desde = hasta;
      else {
        nuevo.nota = [nuevo.nota, r.nota].filter(Boolean).join('\n');
        return false;
      }
      return true;
    });
    resaltes.push(nuevo);
  }
  guardarResaltes();
  dejarDeMarcar();
}

async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    // Sin conexión segura no hay portapapeles moderno; este sigue funcionando.
    const campo = document.createElement('textarea');
    campo.value = texto;
    campo.style.cssText = 'position:absolute;left:0;top:0;opacity:0;font-size:16px;-webkit-user-select:text;user-select:text';
    app.append(campo);
    campo.select();
    const bien = document.execCommand('copy');
    campo.remove();
    if (!bien) return avisar('No se pudo copiar');
  }
  avisar('Copiado');
}

$('acciones-de-texto').addEventListener('click', e => {
  const { color, accion } = e.target.closest('button')?.dataset ?? {};
  if (!seleccion) return;
  if (color) return colorear(color);
  if (accion === 'quitar') return colorear(seleccion.resalte.color);
  if (accion === 'nota') return abrirNota(seleccion);
  if (accion === 'copiar') {
    const texto = copiaDe(seleccion.desde, seleccion.hasta);
    dejarDeMarcar();
    copiar(texto);
  }
});


// ------------------------------------------------------------------ Gestos

/** Lo que hay en ese punto del texto. A los lados, sobre un subrayado también se pasa de página. */
function tocarTexto(x, y, alCentro) {
  for (const r of resaltes) {
    if (!r.nota || !seVe(r.hasta - 1)) continue;
    const lugar = lugarDe(capas[activa], r.hasta - 1);
    if (Math.abs(x - lugar.right - 5) < 18 && Math.abs(y - lugar.top - 1) < 18) {
      marcar(r.desde, r.hasta, r);
      abrirNota(seleccion);
      return true;
    }
  }
  if (!alCentro) return false;
  const punto = caracterEn(x, y), r = punto && punto.lejos < 9 && resalteEn(punto.i);
  if (!r) return false;
  ponerControles(false);
  marcar(r.desde, r.hasta, r);
  mostrarMenuDeTexto();
  return true;
}

function tocar(x, y) {
  if (seleccion) return dejarDeMarcar();
  const lugar = x / (hoja.dos ? hoja.ancho + hoja.franja : hoja.ancho), alCentro = lugar >= 0.28 && lugar < 0.72;
  if (tocarTexto(x, y, alCentro)) return;
  const pie = hoja.pies.findIndex(centro => Math.abs(x - centro) < 110);
  if (y > hoja.y + hoja.altoTexto && pie >= 0) {
    const cual = pie ? 'progresoDerecho' : 'progreso', todos = Object.keys(PROGRESOS);
    cambiar({ [cual]: todos[(todos.indexOf(ajustes[cual]) + 1) % todos.length] });
  } else if (alCentro) {
    ponerControles(!estado.controles);
  } else {
    pasar(lugar < 0.5 ? -1 : 1);
  }
}

{
  const gestos = $('gestos');
  let gesto = null;
  gestos.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button || e.target !== gestos) return;
    gestos.setPointerCapture(e.pointerId);
    const g = gesto = { x: e.clientX, y: e.clientY, movido: false, marcando: false };
    g.espera = setTimeout(() => { if (gesto === g && !g.movido) g.marcando = empezarAMarcar(g.x, g.y); }, 350);
  });
  gestos.addEventListener('pointermove', e => {
    if (!gesto || !e.isPrimary) return;
    if (gesto.marcando) return marcarHasta(e.clientX, e.clientY);
    if (Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) > 10) gesto.movido = true;
  });
  const soltar = (e, llega) => {
    if (!gesto || !e.isPrimary) return;
    const { x, y, movido, marcando, espera } = gesto, dx = e.clientX - x, dy = e.clientY - y;
    gesto = null;
    clearTimeout(espera);
    if (marcando) return terminarDeMarcar();
    if (!llega) return;
    if (!movido) return tocar(x, y);
    if (Math.abs(dx) >= 24 && Math.abs(dx) > Math.abs(dy) * 1.4) pasar(dx < 0 ? 1 : -1);
  };
  gestos.addEventListener('pointerup', e => soltar(e, true));
  gestos.addEventListener('pointercancel', e => soltar(e, false));
  gestos.addEventListener('contextmenu', e => e.preventDefault());

  gestos.addEventListener('click', e => {
    const { pasar: sentido } = e.target.dataset;
    if (sentido) pasar(Number(sentido));
    else if (e.target.id === 'alternar') ponerControles(!estado.controles);
  });

  // Con el panel táctil de una Mac, cada barrido pasa una sola página, por mucha inercia que traiga.
  let recorrido = 0, ultimo = 0, gastado = false;
  gestos.addEventListener('wheel', e => {
    if (e.timeStamp - ultimo > 180) [recorrido, gastado] = [0, false];
    ultimo = e.timeStamp;
    recorrido += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (gastado || Math.abs(recorrido) < 40) return;
    gastado = true;
    pasar(Math.sign(recorrido));
  }, { passive: true });
}

// El texto se marca con el gesto de Papel, no con la selección del sistema.
addEventListener('selectstart', e => {
  const donde = e.target.nodeType === 1 ? e.target : e.target.parentElement;
  if (!donde?.closest('input, textarea')) e.preventDefault();
});

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !estado.leyendo) return;
  if (e.key === 'Escape') {
    if (panel) cerrarPanel();
    else if (conMenu) cerrarMenu();
    else if (seleccion) dejarDeMarcar();
    else ponerControles(!estado.controles);
    return e.preventDefault();
  }
  if (panel || conMenu || e.target.closest?.('button') && e.key === ' ') return;
  const sentido = { ArrowRight: 1, PageDown: 1, ' ': e.shiftKey ? -1 : 1, ArrowLeft: -1, PageUp: -1 }[e.key];
  if (!sentido) return;
  e.preventDefault();
  pasar(sentido);
});


// ------------------------------------------------------------------ Menú «…»

let conMenu = false;

/** Mientras hay algo encima, lo de abajo no recibe toques ni teclas. */
function cubrir(si) {
  $('fuera').classList.toggle('visible', si);
  for (const id of ['libro', 'gestos', 'botones', 'al-pie']) $(id).inert = si;
}

function llenarMenu(filas, conOpciones) {
  const menu = $('menu');
  menu.classList.toggle('con-opciones', conOpciones);
  menu.replaceChildren(...filas.map(fila => {
    if (!fila) return document.createElement('hr');
    const { nombre, icono, accion, sigue, titulo, puesto } = fila, b = document.createElement('button');
    b.innerHTML = (icono ? simbolo(icono) : '') + '<span></span>' + (sigue ? simbolo(sigue, 'sigue') : '');
    b.querySelector('span').textContent = nombre;
    b.className = titulo ? 'titulo' : '';
    b.setAttribute('role', puesto === undefined ? 'menuitem' : 'menuitemradio');
    if (puesto !== undefined) b.setAttribute('aria-checked', puesto);
    b.addEventListener('click', accion);
    return b;
  }));
  // Que quepa aunque la pantalla sea baja.
  app.style.setProperty('--menu-y', `${Math.max(Math.min(hoja.botonesY + 96, hoja.alto - 12 - menu.offsetHeight), 12)}px`);
  menu.querySelector('button').focus({ preventScroll: true });
}

function menuPrincipal() {
  const abrir = nombre => () => { cerrarMenu(); abrirPanel(nombre); };
  llenarMenu([
    { nombre: 'Índice', icono: 'indice', accion: abrir('indice') },
    { nombre: 'Buscar', icono: 'buscar', accion: abrir('buscar') },
    { nombre: 'Temas y ajustes', icono: 'letras', accion: abrir('temas') },
    { nombre: 'Al pie de la página', icono: 'barras', sigue: 'sigue', accion: () => menuDelPie('progreso') },
    ...regreso === null ? [] : [null, {
      nombre: rotuloDeVolver(), icono: 'volver', accion() { cerrarMenu(); volver(); },
    }],
  ], false);
}

function menuDelPie(cual) {
  const izquierdo = cual === 'progreso';
  llenarMenu([
    {
      nombre: izquierdo ? 'Al pie de la página' : 'En la página derecha, al abrir', titulo: true, sigue: 'plegar',
      icono: izquierdo ? 'barras' : undefined, accion: izquierdo ? menuPrincipal : () => menuDelPie('progreso'),
    },
    null,
    ...Object.entries(PROGRESOS).map(([id, [nombre]]) => ({
      nombre, puesto: ajustes[cual] === id, icono: ajustes[cual] === id ? 'listo' : undefined,
      accion() { cerrarMenu(); cambiar({ [cual]: id }); },
    })),
    ...izquierdo ? [null, {
      nombre: 'En la página derecha, al abrir', sigue: 'sigue', accion: () => menuDelPie('progresoDerecho'),
    }] : [],
  ], true);
}

function abrirMenu() {
  conMenu = true;
  $('menu').classList.add('visible');
  $('mas').setAttribute('aria-expanded', 'true');
  cubrir(true);
  menuPrincipal();
}

function cerrarMenu() {
  conMenu = false;
  $('menu').classList.remove('visible');
  $('mas').setAttribute('aria-expanded', 'false');
  cubrir(false);
}

$('menu').addEventListener('keydown', e => {
  const sentido = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!sentido) return;
  e.preventDefault();
  const filas = [...e.currentTarget.querySelectorAll('button')];
  filas.at((filas.indexOf(document.activeElement) + sentido) % filas.length).focus();
});


// ------------------------------------------------------------------ Paneles

const VISTAS = {
  temas: { titulo: 'Temas y ajustes', alto: 590 },
  personalizar: { titulo: 'Personalizar', alto: 590, vuelve: 'temas' },
  indice: { titulo: 'Índice', alto: 600, sobrePapel: true },
  buscar: { titulo: 'Buscar', alto: 600, sobrePapel: true },
  nota: { titulo: 'Nota', alto: 360, sobrePapel: true },
};
/** El panel abierto, o null. */
let panel = null;
let grande = false;

const escribiendo = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)
  && /^(search|textarea)$/.test(document.activeElement.type);

function abrirPanel(nombre) {
  grande = false;
  mostrarVista(nombre);
  // Primero en su sitio y sin movimiento; después aparece.
  $('panel').style.transition = 'none';
  colocarPanel();
  $('panel').offsetWidth;
  $('panel').style.transition = '';
  $('panel').classList.add('visible');
  cubrir(true);
  if (nombre === 'buscar' && !$('palabra').value) $('palabra').focus({ preventScroll: true });
  else if (nombre === 'nota' && borrador.nueva) $('nota').focus({ preventScroll: true });
  else $('panel').querySelector('.cabecera button:not([hidden])').focus({ preventScroll: true });
  pintar();
}

function mostrarVista(nombre, sentido) {
  panel = nombre;
  const { titulo, sobrePapel, vuelve } = VISTAS[nombre], conSubtitulo = nombre === 'indice' || nombre === 'buscar';
  for (const v of document.querySelectorAll('.vista')) {
    v.classList.toggle('visible', v.dataset.vista === nombre);
    v.classList.remove('entra', 'vuelve');
    if (v.dataset.vista === nombre && sentido) v.classList.add(sentido);
  }
  $('panel').classList.toggle('sobre-papel', !!sobrePapel);
  $('cabecera').classList.toggle('con-vuelta', !!vuelve);
  ponerTexto($('titulo-panel'), nombre === 'nota' && borrador.nueva ? 'Nota nueva' : titulo);
  ponerTexto($('subtitulo-panel'), conSubtitulo ? LIBRO.titulo : '');
  if (nombre === 'indice') pintarIndice();
  if (nombre === 'buscar') buscar();
  pintarAjustes();
  const rollo = rolloVisible();
  if (rollo) rollo.scrollTop = 0;
  pintarLinea();
}

/** Los botones de arriba: en una hoja, la X va a la derecha; en un panel suelto, a la izquierda. */
function pintarCabecera(deAbajo) {
  const cerrar = ['cerrar', 'Cerrar', cerrarPanel];
  let izquierdo = null, derecho = null;
  if (VISTAS[panel].vuelve) izquierdo = ['atras', 'Volver', () => { mostrarVista(VISTAS[panel].vuelve, 'vuelve'); colocarPanel(); }];
  else if (panel === 'nota') {
    derecho = ['listo', 'Listo', cerrarPanel];
    if (!borrador.nueva) izquierdo = ['papelera', 'Borrar nota', () => { $('nota').value = ''; cerrarPanel(); }];
  } else if (deAbajo) derecho = cerrar;
  else izquierdo = cerrar;
  for (const [id, datos] of [['panel-izquierdo', izquierdo], ['panel-derecho', derecho]]) {
    const b = $(id);
    b.hidden = !datos;
    if (!datos) continue;
    const [icono, nombre, accion] = datos;
    b.innerHTML = simbolo(icono);
    b.setAttribute('aria-label', nombre);
    b.onclick = accion;
  }
}

function colocarPanel() {
  if (!panel) return;
  const caja = $('panel'), { ancho, alto, dos, doblez, arriba, botonesY } = hoja;
  const franja = hoja.franjaIzquierda ? 0 : hoja.franja;
  const deAbajo = !dos && ancho < 700;
  // Con el teclado a la vista queda menos sitio.
  const libre = escribiendo() && window.visualViewport ? Math.min(visualViewport.height, alto) : alto;
  const conTeclado = libre < alto - 100;
  let x, y, w, h;
  if (deAbajo) {
    const medio = Math.round(alto * 0.414), arribaDelTodo = panel === 'temas' || panel === 'personalizar'
      ? Math.max(alto - 533, arriba + 12) : arriba + 44;
    y = conTeclado ? arriba + 12 : grande ? Math.min(arribaDelTodo, medio) : medio;
    [x, w, h] = [8, ancho - 16, libre - 8 - y];
  } else if (panel === 'nota' && dos) {
    // La nota se escribe en la página de enfrente.
    const aLaDerecha = borrador.centro < doblez, lugar = aLaDerecha ? [doblez + 20, ancho - 8] : [12, doblez - 20];
    w = Math.min(390, lugar[1] - lugar[0]);
    x = aLaDerecha ? lugar[0] : lugar[1] - w;
    h = Math.min(VISTAS.nota.alto, libre - 24);
    y = entre(borrador.renglon - h / 2, 12, libre - 12 - h);
  } else {
    const borde = franja ? 8 : 21;
    w = Math.min(380, ancho - borde - (dos ? doblez + 8 : 16));
    x = ancho - borde - w;
    y = botonesY - 24;
    h = Math.min(VISTAS[panel].alto, libre - y - (conTeclado ? 8 : 21));
  }
  caja.classList.toggle('de-abajo', deAbajo);
  caja.classList.toggle('junto-al-lomo', deAbajo && franja > 0 && alto > ancho);
  caja.classList.toggle('junto-a-la-franja', franja > 0 && x + w > ancho - 12);
  pintarCabecera(deAbajo);
  const medidas = { x, y, ancho: w, alto: h };
  for (const nombre in medidas) caja.style.setProperty(`--panel-${nombre}`, `${medidas[nombre]}px`);
  // Safari a veces desplaza la página para enseñar el campo donde se escribe. Aquí ya se ve.
  if (scrollX || scrollY) scrollTo(0, 0);
}

function cerrarPanel() {
  if (!panel) return;
  if (panel === 'nota') {
    guardarNota();
    borrador = null;
    dejarDeMarcar();
  }
  document.activeElement?.blur();
  panel = null;
  $('panel').classList.remove('visible');
  cubrir(false);
  // Al cerrar un panel se vuelve a la lectura.
  estado.controles = false;
  pintar();
}

const rolloVisible = () => document.querySelector('.vista.visible.rollo, .vista.visible .rollo');
const pintarLinea = () => $('cabecera').classList.toggle('con-linea', (rolloVisible()?.scrollTop ?? 0) > 2);
for (const rollo of document.querySelectorAll('.rollo')) rollo.addEventListener('scroll', pintarLinea, { passive: true });

$('fuera').addEventListener('click', () => conMenu ? cerrarMenu() : cerrarPanel());

// La hoja se arrastra por arriba: hacia abajo se cierra y hacia arriba crece.
for (const id of ['asa', 'cabecera']) {
  let y0 = null, alturas;
  const caja = $('panel');
  $(id).addEventListener('pointerdown', e => {
    if (!e.isPrimary || !caja.classList.contains('de-abajo') || e.target.closest('button')) return;
    $(id).setPointerCapture(e.pointerId);
    y0 = e.clientY;
    alturas = ['y', 'alto'].map(n => parseFloat(caja.style.getPropertyValue(`--panel-${n}`)));
    caja.classList.add('con-dedo');
  });
  $(id).addEventListener('pointermove', e => {
    if (y0 === null) return;
    const dy = e.clientY - y0, sube = Math.min(dy, 0) * (grande ? 0.2 : 1);
    caja.style.setProperty('--arrastre', `${Math.max(dy, 0)}px`);
    caja.style.setProperty('--panel-y', `${alturas[0] + sube}px`);
    caja.style.setProperty('--panel-alto', `${alturas[1] - sube}px`);
  });
  const soltar = e => {
    if (y0 === null) return;
    const dy = e.clientY - y0;
    y0 = null;
    caja.classList.remove('con-dedo');
    caja.style.setProperty('--arrastre', '0px');
    if (dy > (grande ? 180 : 80)) return cerrarPanel();
    if (dy < -30) grande = true;
    else if (dy > 40) grande = false;
    colocarPanel();
  };
  $(id).addEventListener('pointerup', soltar);
  $(id).addEventListener('pointercancel', soltar);
}

for (const campo of [$('palabra'), $('nota')]) {
  campo.addEventListener('focus', () => { grande = true; colocarPanel(); });
  campo.addEventListener('blur', () => setTimeout(() => { colocarPanel(); recomponer(); }, 60));
}


// ------------------------------------------------------------------ Temas y ajustes

$('pasos').innerHTML = TAMANOS.map(() => '<i></i>').join('');
$('letras').innerHTML = Object.entries(LETRAS).map(([id, [nombre, pila]]) =>
  `<button data-letra="${id}" style='font-family:${pila}'>${nombre}</button>`).join('');
$('papeles').innerHTML = [...PAPELES, PROPIO].map(({ id, nombre }) =>
  `<button data-papel="${id}"><div class="papel-liso"></div><b aria-hidden="true">Aa</b><span>${nombre}</span></button>`).join('');
$('margenes').innerHTML = Object.entries(MARGENES).map(([id, [nombre]]) =>
  `<button data-margen="${id}">${nombre}</button>`).join('');
for (const id of ['pie-izquierdo', 'pie-derecho']) {
  $(id).innerHTML = Object.entries(PROGRESOS).map(([valor, [nombre]]) => `<option value="${valor}">${nombre}</option>`).join('');
}

function pintarAjustes() {
  if (panel !== 'temas' && panel !== 'personalizar') return;
  const pulsar = (contenedor, dato, valor) => {
    for (const b of $(contenedor).children) b.setAttribute('aria-pressed', b.dataset[dato] === valor);
  };
  $('menor').disabled = ajustes.tamano === 0;
  $('mayor').disabled = ajustes.tamano === TAMANOS.length - 1;
  [...$('pasos').children].forEach((punto, k) => punto.classList.toggle('elegido', k === ajustes.tamano));
  pulsar('letras', 'letra', ajustes.letra);
  pulsar('papeles', 'papel', elegido().id);
  papeles().forEach((papel, k) => vestir($('papeles').children[k], papel));

  pulsar('margenes', 'margen', ajustes.margen);
  $('margenes').style.setProperty('--elegida', Object.keys(MARGENES).indexOf(ajustes.margen));
  for (const id of ['calidez', 'textura']) {
    $(id).value = ajustes[id];
    $(id).style.setProperty('--valor', ajustes[id]);
  }
  const papel = elegido();
  $('color-pagina').value = papel.pagina;
  $('color-tinta').value = papel.tinta;
  $('poco-contraste').hidden = contraste(papel.pagina, papel.tinta) >= CONTRASTE_MINIMO;
  for (const [id, cual] of [['pie-izquierdo', 'progreso'], ['pie-derecho', 'progresoDerecho']]) {
    $(id).value = ajustes[cual];
    $(id).parentElement.querySelector('b').textContent = PROGRESOS[ajustes[cual]][0];
  }
}

/** Al tocar un color se parte del papel actual, y el resultado queda en «A mi gusto». */
function cambiarColor(parte, color) {
  const propio = { ...elegido(), id: PROPIO.id, nombre: PROPIO.nombre, [parte]: color };
  if (parte === 'pagina' && contraste(propio.pagina, propio.tinta) < CONTRASTE_MINIMO) {
    const oscura = '#2b2b29', clara = '#d8cebd';
    propio.tinta = contraste(color, oscura) >= contraste(color, clara) ? oscura : clara;
  }
  cambiar({ propio, papel: PROPIO.id });
}

$('menor').onclick = () => cambiar({ tamano: Math.max(ajustes.tamano - 1, 0) });
$('mayor').onclick = () => cambiar({ tamano: Math.min(ajustes.tamano + 1, TAMANOS.length - 1) });
$('letras').onclick = e => { const { letra } = e.target.dataset; if (letra) cambiar({ letra }); };
$('papeles').onclick = e => { const b = e.target.closest('button'); if (b) cambiar({ papel: b.dataset.papel }); };
$('margenes').onclick = e => { const { margen } = e.target.dataset; if (margen) cambiar({ margen }); };
$('calidez').oninput = e => cambiar({ calidez: Number(e.target.value) });
$('textura').oninput = e => cambiar({ textura: Number(e.target.value) });
$('color-pagina').oninput = e => cambiarColor('pagina', e.target.value);
$('color-tinta').oninput = e => cambiarColor('tinta', e.target.value);
$('pie-izquierdo').onchange = e => cambiar({ progreso: e.target.value });
$('pie-derecho').onchange = e => cambiar({ progresoDerecho: e.target.value });
$('restablecer').onclick = () => cambiar({ ...DE_SERIE });
$('personalizar').onclick = () => { mostrarVista('personalizar', 'entra'); colocarPanel(); };


// ------------------------------------------------------------------ Índice y buscar

function pintarIndice() {
  const l = lectura();
  $('indice').replaceChildren(...capitulos.map(capitulo => {
    const fila = document.createElement('li'), b = document.createElement('button'), actual = capitulo === l.capitulo;
    const nombre = document.createElement('span');
    nombre.textContent = `${capitulo.numero}. ${capitulo.titulo}`;
    b.append(nombre);
    if (actual) {
      nombre.className = 'actual';
      b.setAttribute('aria-current', 'true');
      const avance = document.createElement('span');
      avance.className = 'avance';
      avance.textContent = `${l.porcentaje} %`;
      b.append(avance);
    }
    b.onclick = () => { cerrarPanel(); saltar(capitulo.desde); };
    fila.append(b);
    return fila;
  }));
}

/** Sin acentos ni mayúsculas, y con el mismo número de letras. */
const llano = texto => texto.replace(/[^\x00-\x7f]/g, c => c.normalize('NFD')[0]).toLowerCase();
const llanos = nodos.map(({ nodo }) => llano(nodo.data));

let hallazgos = [], buscada = null, espera = 0;

function buscar() {
  const palabra = $('palabra').value.trim(), clave = palabra.length > 1 ? llano(palabra) : '';
  if (clave !== buscada) {
    buscada = clave;
    hallazgos = [];
    if (clave) llanos.forEach((texto, k) => {
      for (let i = texto.indexOf(clave); i >= 0; i = texto.indexOf(clave, i + clave.length)) hallazgos.push({ k, i });
    });
    $('lista-hallazgos').replaceChildren();
    $('hallazgos').scrollTop = 0;
  }
  ponerTexto($('cuantos'), !hallazgos.length ? '' : hallazgos.length === 1 ? '1 resultado' : `${hallazgos.length} resultados`);
  $('nada').hidden = !clave || hallazgos.length > 0;
  ponerTexto($('nada').firstElementChild, `Nada con «${palabra}»`);
  // El número de página depende de la letra y de la pantalla: se escribe cada vez.
  const filas = $('lista-hallazgos').children;
  for (let n = 0; n < filas.length; n++) ponerPagina(filas[n], hallazgos[n]);
  if (!filas.length) anadirHallazgos();
}

const ponerPagina = (fila, { k, i }) =>
  ponerTexto(fila.querySelector('small'), `Página ${columnaDe(nodos[k].inicio + i) + 1}`);

/** Las filas se hacen según se necesitan: «que» sale cientos de veces. */
function anadirHallazgos() {
  const lista = $('lista-hallazgos'), hechas = lista.children.length;
  lista.append(...hallazgos.slice(hechas, hechas + 40).map(hallazgo => {
    const { k, i } = hallazgo, texto = nodos[k].nodo.data, fin = i + buscada.length;
    let a = Math.max(i - 70, 0), b = Math.min(fin + 110, texto.length);
    if (a) a = texto.indexOf(' ', a) + 1;
    if (b < texto.length) b = texto.lastIndexOf(' ', b);
    const fila = document.createElement('li'), boton = document.createElement('button');
    const frase = document.createElement('span'), negrita = document.createElement('strong');
    negrita.textContent = texto.slice(i, fin);
    frase.append(`${a ? '…' : ''}${texto.slice(Math.min(a, i), i)}`, negrita, `${texto.slice(fin, Math.max(b, fin))}${b < texto.length ? '…' : ''}`);
    boton.append(document.createElement('small'), frase);
    boton.onclick = () => {
      const desde = nodos[k].inicio + i;
      cerrarPanel();
      saltar(desde);
      resaltar('hallazgo', [{ desde, hasta: desde + buscada.length }], 1);
    };
    fila.append(boton);
    ponerPagina(fila, hallazgo);
    return fila;
  }));
}

$('palabra').addEventListener('input', () => {
  clearTimeout(espera);
  espera = setTimeout(buscar, 400);
});
$('palabra').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  clearTimeout(espera);
  buscar();
  $('palabra').blur();
});
$('hallazgos').addEventListener('scroll', e => {
  const { scrollTop, clientHeight, scrollHeight } = e.target;
  if (scrollTop + clientHeight > scrollHeight - 600 && $('lista-hallazgos').children.length < hallazgos.length) anadirHallazgos();
}, { passive: true });
$('hallazgos').addEventListener('touchmove', () => $('palabra').blur(), { passive: true });


// ------------------------------------------------------------------ Nota

/** Lo que se está escribiendo: { desde, hasta, resalte, nueva, centro, renglon }. */
let borrador = null;

function abrirNota({ desde, hasta, resalte }) {
  const zona = zonaDe({ desde, hasta });
  borrador = {
    desde, hasta, resalte, nueva: !resalte?.nota,
    centro: (zona.x0 + zona.x1) / 2, renglon: (zona.y0 + zona.y1) / 2,
  };
  $('nota').value = resalte?.nota ?? '';
  esconderMenuDeTexto();
  ponerControles(false);
  abrirPanel('nota');
}

function guardarNota() {
  if (!borrador) return;
  const texto = $('nota').value.trim();
  let r = borrador.resalte;
  if (!r) {
    if (!texto) return;
    r = borrador.resalte = { desde: borrador.desde, hasta: borrador.hasta, color: null, nota: '' };
    resaltes.push(r);
  }
  r.nota = texto;
  if (!texto && !r.color) {
    resaltes = resaltes.filter(otro => otro !== r);
    borrador.resalte = undefined;
  }
  guardarResaltes();
}


// ------------------------------------------------------------------ Arranque

function abrirLibro(conControles) {
  estado.leyendo = true;
  estado.controles = conControles;
  desdeCuando = performance.now();
  almacen.guardar('leyendo', true);
  pintar();
}

function cerrarLibro() {
  dejarDeMarcar();
  estado.leyendo = estado.controles = false;
  estado.aviso = '';
  almacen.guardar('leyendo', false);
  ponerTexto($('abrir'), ancla > 0 ? 'Seguir leyendo' : 'Abrir el libro de muestra');
  pintar();
}

$('abrir').onclick = () => abrirLibro(true);
$('salir').onclick = cerrarLibro;
$('marcador').onclick = alternarMarcador;
$('mas').onclick = abrirMenu;
$('volver').onclick = volver;

// Al girar, abrir o cerrar el teléfono, las medidas buenas llegan un poco después del aviso.
let prevista = 0;
function recomponer() {
  cancelAnimationFrame(prevista);
  prevista = requestAnimationFrame(() => {
    if (escribiendo()) return colocarPanel();
    if (JSON.stringify(medir()) !== JSON.stringify(hoja)) componer();
  });
}
const repetir = () => [0, 120, 350, 900].forEach(ms => setTimeout(recomponer, ms));
addEventListener('resize', repetir);
addEventListener('orientationchange', repetir);
window.visualViewport?.addEventListener('resize', repetir);
window.visualViewport?.addEventListener('scroll', () => { if (panel) colocarPanel(); });

document.addEventListener('visibilitychange', () => {
  if (document.hidden) guardarNota();
  else {
    desdeCuando = performance.now();
    repetir();
  }
});

function arrancar(antes) {
  if (Number.isInteger(antes.ancla)) ancla = entre(antes.ancla, 0, total - 1);
  if (antes.palabra) $('palabra').value = antes.palabra;
  // En Safari del iPhone la barra de direcciones quita sitio: se explica cómo verla entera.
  $('instalar').hidden = window.top !== window || navigator.standalone !== false;
  vestirTodo();
  capas[1].capa.inert = true;
  capas[0].capa.classList.add('activa');
  componer();
  if (antes.leyendo ?? almacen.leer('leyendo', false)) abrirLibro(false);
  else cerrarLibro();
  if (antes.nota) {
    const { desde, hasta, texto } = antes.nota;
    abrirNota({ desde, hasta, resalte: resaltes.find(r => r.desde === desde && r.hasta === hasta) });
    $('nota').value = texto;
  }
}

// Si se publica una versión nueva con la página abierta, se sigue donde se estaba.
const vivo = window.claude?.hot;
vivo?.snapshot?.(() => ({
  ancla, leyendo: estado.leyendo, palabra: $('palabra').value,
  nota: borrador && { desde: borrador.desde, hasta: borrador.hasta, texto: $('nota').value },
}));
if (vivo?.ready) vivo.ready(arrancar); else arrancar(vivo?.data ?? {});

// Guarda la app en el aparato para abrirla sin conexión.
if (window.top === window && isSecureContext) navigator.serviceWorker?.register('sw.js').catch(() => {});
}
