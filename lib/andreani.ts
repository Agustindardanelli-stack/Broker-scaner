/**
 * Excel de envío masivo de Andreani (paquetería).
 * Se abre la plantilla oficial (public/andreani/EnvioMasivoExcelPaquetes.xlsx) y se escriben
 * las filas desde la 3, sin tocar nada más: así se conservan validaciones y la hoja oculta "Configuracion".
 * Bigger se arma a mano en Andreani: acá no se exporta.
 */
import JSZip from 'jszip';

export const PLANTILLA_URL = '/andreani/EnvioMasivoExcelPaquetes.xlsx';
export const VALOR_DECLARADO = 35000;
const PRIMERA_FILA = 3;
const ULTIMA_FILA = 499; // hasta acá llegan las validaciones de la plantilla
export const MAX_FILAS = ULTIMA_FILA - PRIMERA_FILA + 1;

const HOJA = { domicilio: 'xl/worksheets/sheet1.xml', sucursal: 'xl/worksheets/sheet2.xml', config: 'xl/worksheets/sheet3.xml' };

export type TipoEnvio = 'domicilio' | 'sucursal' | 'bigger';
export type Origen = 'ML' | 'TN' | 'PRUEBA' | 'MANUAL';

export type FilaEnvio = {
  id: string;
  origen: Origen;
  pedido: string; // n° de pedido de ML / TN → va en "Numero Interno"
  tipo: TipoEnvio;
  paquete: string; // exacto de la lista de la plantilla
  bultos: number; // paquetería: una fila del Excel por bulto
  nombre: string;
  apellido: string;
  doc: string; // como vino (DNI o CUIT)
  email: string;
  tel: string; // como vino
  calle: string;
  numero: string;
  piso: string;
  depto: string;
  cp: string;
  localidad: string;
  provincia: string;
  destino: string; // "PROVINCIA / LOCALIDAD / CP" exacto (domicilio)
  sucursal: string; // exacto de la plantilla (sucursal)
  producto: string; // lo que compró, para revisar
  obs: string;
  exportar: boolean;
};

export type Aviso = { nivel: 'warn' | 'error'; texto: string };

/* ───────── Limpieza de datos ───────── */

export const sinTildes = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const comparable = (s: string) => sinTildes(s).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

/** Observaciones: solo letras, números y espacios */
export const limpiarObs = (s: string) =>
  sinTildes(s || '').replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);

/** DNI desde lo que venga (DNI o CUIT/CUIL) */
export function dniDesdeDoc(doc: string): { dni: string; aviso?: Aviso } {
  const d = String(doc || '').replace(/\D/g, '');
  if (!d) return { dni: '', aviso: { nivel: 'error', texto: 'Pedir DNI' } };
  if (d.length === 11) {
    if (/^3[034]/.test(d)) return { dni: '', aviso: { nivel: 'error', texto: 'CUIT de empresa: pedir DNI personal' } };
    return { dni: d.slice(2, 10).replace(/^0+/, ''), aviso: { nivel: 'warn', texto: 'DNI desde CUIT, puede rebotar' } };
  }
  if (d.length >= 7 && d.length <= 8) return { dni: d };
  return { dni: d, aviso: { nivel: 'error', texto: 'DNI raro, revisalo' } };
}

// Códigos de área de Argentina de 2 y 3 dígitos (el resto son de 4)
const AREA_3 = new Set(('220 221 223 230 236 237 249 260 261 263 264 266 280 291 294 297 298 299 ' +
  '336 341 342 343 345 348 351 353 358 362 364 370 376 379 380 381 383 385 387 388').split(' '));

/** "+54 9 358 15-412-3456" → { cod: '358', num: '4123456' } (sin 0 ni 15) */
export function separarCelular(tel: string): { cod: string; num: string } | null {
  let d = String(tel || '').replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('54') && d.length >= 12) d = d.slice(2);
  if (d.startsWith('9') && d.length >= 11) d = d.slice(1); // el 9 de celular (no hay códigos de área con 9)
  d = d.replace(/^0/, '');
  const largo = d.startsWith('11') ? 2 : AREA_3.has(d.slice(0, 3)) ? 3 : 4;
  const cod = d.slice(0, largo);
  let num = d.slice(largo);
  if (num.startsWith('15') && cod.length + num.length === 12) num = num.slice(2);
  if (cod.length + num.length !== 10) return null;
  return { cod, num };
}

/* ───────── Plantilla y hoja "Configuracion" ───────── */

export type Config = {
  productos: string[];
  sucursales: string[];
  destinos: string[];
  porCP: Map<string, string[]>;
};

const desescapar = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export async function cargarPlantilla(): Promise<{ buf: ArrayBuffer; config: Config }> {
  const r = await fetch(PLANTILLA_URL);
  if (!r.ok) throw new Error('No se encontró la plantilla de Andreani');
  const buf = await r.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file(HOJA.config)!.async('string');
  const col: Record<string, string[]> = { A: [], C: [], E: [] };
  for (const m of xml.matchAll(/<c r="([ACE])(\d+)"[^>]*>(?:<is>)?<t[^>]*>([^<]*)<\/t>/g)) {
    if (m[2] !== '1') col[m[1]].push(desescapar(m[3]));
  }
  const porCP = new Map<string, string[]>();
  for (const d of col.E) {
    const cp = d.split(' / ').pop()!.trim();
    const l = porCP.get(cp);
    if (l) l.push(d); else porCP.set(cp, [d]);
  }
  return { buf, config: { productos: col.C, sucursales: col.A, destinos: col.E, porCP } };
}

/** Opciones de "PROVINCIA / LOCALIDAD / CP" para el CP, la mejor primero */
export function opcionesDestino(cfg: Config, cp: string, localidad: string, provincia: string): string[] {
  const c = String(cp || '').replace(/\D/g, '');
  const loc = comparable(localidad);
  const prov = comparable(provincia);
  let lista = cfg.porCP.get(c) || [];
  if (!lista.length && loc) lista = cfg.destinos.filter((d) => comparable(d.split(' / ')[1] || '') === loc);
  const puntos = (d: string) => {
    const [p, l] = d.split(' / ').map(comparable);
    let s = 0;
    if (loc && l === loc) s += 4; else if (loc && (l.includes(loc) || loc.includes(l))) s += 2;
    if (prov && (p === prov || p.includes(prov) || prov.includes(p))) s += 1;
    return s;
  };
  return [...lista].sort((a, b) => puntos(b) - puntos(a));
}

/* ───────── Paquete guardado según lo que compró ───────── */

// [qué buscar en el producto, paquete guardado en Andreani]
const PAQUETES: [RegExp, string][] = [
  [/REVESTIK.*\b30\s*KG/, 'revestik x30kg'],
  [/REVESTIK.*\b15\s*KG/, 'revestik x 15 kg'],
  [/REVESTIK.*\b6\s*KG/, 'Revestik x 6kg'],
  [/MICRO.*\b24\s*KG/, 'micro x24kg'],
];

/** Propone el paquete guardado a partir del texto del producto (solo si existe en la plantilla) */
export function sugerirPaquete(producto: string, cfg: Config | null): string {
  const p = comparable(producto).replace(/\bX\s*(\d)/g, ' $1');
  const hit = PAQUETES.find(([re]) => re.test(p));
  return hit && (!cfg || cfg.productos.includes(hit[1])) ? hit[1] : '';
}

/* ───────── Revisión de cada fila ───────── */

export function revisar(f: FilaEnvio, cfg: Config | null): Aviso[] {
  const av: Aviso[] = [];
  if (f.tipo === 'bigger') return [{ nivel: 'warn', texto: 'Bigger: cargar manual en Andreani' }];
  const doc = dniDesdeDoc(f.doc);
  if (doc.aviso) av.push(doc.aviso);
  if (!f.nombre.trim() || !f.apellido.trim()) av.push({ nivel: 'error', texto: 'Falta nombre o apellido' });
  if (!f.paquete) av.push({ nivel: 'error', texto: 'Elegí el paquete' });
  else if (cfg && !cfg.productos.includes(f.paquete)) av.push({ nivel: 'error', texto: 'El paquete no está en la plantilla' });
  if (!f.tel.trim()) av.push({ nivel: 'warn', texto: 'Sin celular: va el de la empresa' });
  else if (!separarCelular(f.tel)) av.push({ nivel: 'error', texto: 'Celular raro, revisalo' });
  if (!f.email.trim()) av.push({ nivel: 'warn', texto: 'Sin mail: va el de la empresa' });
  if (f.tipo === 'domicilio') {
    if (!f.calle.trim() || !f.numero.trim()) av.push({ nivel: 'error', texto: 'Falta calle o número' });
    if (!f.destino) av.push({ nivel: 'error', texto: 'Elegí provincia / localidad / CP' });
    else if (cfg && !cfg.destinos.includes(f.destino)) av.push({ nivel: 'error', texto: 'Localidad no está en la plantilla' });
  } else {
    if (!f.sucursal) av.push({ nivel: 'error', texto: 'Elegí la sucursal' });
    else if (cfg && !cfg.sucursales.includes(f.sucursal)) av.push({ nivel: 'error', texto: 'Sucursal no está en la plantilla' });
  }
  return av;
}
export const estadoDe = (av: Aviso[]) => (av.some((a) => a.nivel === 'error') ? 'error' : av.length ? 'warn' : 'ok');

/* ───────── Generar el Excel ───────── */

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const txt = (ref: string, v: string) => (v ? `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>` : '');
const num = (ref: string, v: number) => `<c r="${ref}"><v>${v}</v></c>`;

export type Empresa = { mail: string; cel: string };

/** Celdas de una fila (columna → valor), igual en domicilio y sucursal hasta la M */
function celdas(f: FilaEnvio, emp: Empresa): [string, string | number][] {
  const cel = separarCelular(f.tel) || separarCelular(emp.cel) || { cod: '', num: '' };
  const base: [string, string | number][] = [
    ['A', f.paquete], ['F', VALOR_DECLARADO], ['G', f.pedido.slice(0, 30)],
    ['H', f.nombre.trim()], ['I', f.apellido.trim()], ['J', dniDesdeDoc(f.doc).dni],
    ['K', (f.email.trim() || emp.mail).toLowerCase()], ['L', cel.cod], ['M', cel.num],
  ];
  if (f.tipo === 'sucursal') return [...base, ['N', f.sucursal]];
  return [...base,
    ['N', f.calle.trim()], ['O', f.numero.trim()], ['P', f.piso.trim()], ['Q', f.depto.trim()],
    ['R', f.destino], ['S', limpiarObs(f.obs)],
  ];
}

function filasXml(filas: FilaEnvio[], emp: Empresa): { xml: string; ultima: number } {
  let r = PRIMERA_FILA - 1;
  const out: string[] = [];
  for (const f of filas) {
    for (let b = 0; b < Math.max(1, f.bultos || 1); b++) {
      r++;
      const cs = celdas(f, emp).map(([c, v]) => (typeof v === 'number' ? num(c + r, v) : txt(c + r, v))).join('');
      out.push(`<row r="${r}">${cs}</row>`);
    }
  }
  return { xml: out.join(''), ultima: r };
}

/** Cuántas filas de Excel ocupa (una por bulto) */
export const filasExcel = (filas: FilaEnvio[]) => filas.reduce((s, f) => s + Math.max(1, f.bultos || 1), 0);

export async function generarExcel(plantilla: ArrayBuffer, filas: FilaEnvio[], emp: Empresa): Promise<Blob> {
  const zip = await JSZip.loadAsync(plantilla);
  const grupos: [keyof typeof HOJA, FilaEnvio[], string][] = [
    ['domicilio', filas.filter((f) => f.tipo === 'domicilio'), 'S'],
    ['sucursal', filas.filter((f) => f.tipo === 'sucursal'), 'N'],
  ];
  for (const [hoja, fs, colFin] of grupos) {
    if (filasExcel(fs) > MAX_FILAS) throw new Error(`Hay más de ${MAX_FILAS} filas en "A ${hoja}". Dividilo en dos archivos.`);
    const path = HOJA[hoja];
    let x = await zip.file(path)!.async('string');
    x = x.replace(/<row [^>]*r="([3-9]|\d{2,})"[^>]*>[\s\S]*?<\/row>/g, ''); // por si la plantilla trae datos
    const { xml, ultima } = filasXml(fs, emp);
    x = x.replace('</sheetData>', xml + '</sheetData>');
    x = x.replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:${colFin}${Math.max(2, ultima)}"/>`);
    zip.file(path, x);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export const nombreArchivo = (d = new Date()) =>
  `Paquetes_EnvioMasivo_${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}.xlsx`;

/* ───────── Datos de prueba ───────── */

export function filasDePrueba(): FilaEnvio[] {
  const base = { pedido: '', piso: '', depto: '', destino: '', sucursal: '', obs: '', exportar: true, bultos: 1 };
  return [
    { ...base, id: 'p1', origen: 'PRUEBA', pedido: 'TN-1001', tipo: 'domicilio', paquete: 'revestik x 15 kg', nombre: 'Juana', apellido: 'Prueba',
      doc: '30.123.456', email: 'juana@ejemplo.com', tel: '+54 9 358 15-412-3456', calle: 'Av. Siempreviva', numero: '742', cp: '5800',
      localidad: 'Río Cuarto', provincia: 'Córdoba', producto: '1 KIT REVESTIK PISOS X 15KG – CAFÉ IRLANDÉS', obs: 'Tocar timbre, #2 (fondo)' },
    { ...base, id: 'p2', origen: 'PRUEBA', pedido: 'ML-2000000001', tipo: 'domicilio', paquete: 'revestik x30kg', bultos: 3, nombre: 'Pedro', apellido: 'Ejemplo',
      doc: '20-28765432-7', email: '', tel: '011 15 5555-4444', calle: 'Corrientes', numero: '1234', piso: '5', depto: 'B', cp: '1043',
      localidad: 'CABA', provincia: 'Capital Federal', producto: '3 KIT REVESTIK X 30KG – GRIS' },
    { ...base, id: 'p3', origen: 'PRUEBA', pedido: 'ML-2000000002', tipo: 'domicilio', paquete: 'Revestik x 6kg', nombre: 'Empresa', apellido: 'SA',
      doc: '30-71234567-1', email: 'compras@empresa.com', tel: '3514445566', calle: 'Colón', numero: '500', cp: '5000',
      localidad: 'Córdoba', provincia: 'Córdoba', producto: '1 REVESTIK X 6KG' },
    { ...base, id: 'p4', origen: 'PRUEBA', pedido: 'TN-1002', tipo: 'sucursal', paquete: 'revestik x 15 kg', nombre: 'Ana', apellido: 'Sucursal',
      doc: '25111222', email: 'ana@ejemplo.com', tel: '0358 4641234', calle: '', numero: '', cp: '5800', localidad: 'Río Cuarto', provincia: 'Córdoba',
      producto: '1 KIT REVESTIK X 15KG' },
    { ...base, id: 'p5', origen: 'PRUEBA', pedido: 'TN-1003', tipo: 'bigger', paquete: '', bultos: 4, nombre: 'Carlos', apellido: 'Bigger',
      doc: '22333444', email: 'carlos@ejemplo.com', tel: '3584000000', calle: 'Sobremonte', numero: '1000', cp: '5800', localidad: 'Río Cuarto',
      provincia: 'Córdoba', producto: '4 KIT MICROCEMENTO X 24KG' },
  ];
}
