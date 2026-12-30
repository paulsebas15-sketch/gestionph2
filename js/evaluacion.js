// evaluacion.js — Nota por conjunto y mes según la plantilla real de evaluación
// GestiónPH v2.0
// Depende de: config.js, datos.js, ui.js, recurrentes.js
//
// Transcrito de las plantillas reales de v1.0 (confirmado por el usuario a partir de
// capturas de pantalla): dos plantillas fijas de puntaje, una por tipo de conjunto.
// Cada ítem tiene un "peso" fijo (los pesos SIEMPRE suman 32 en Definitivos y 35 en
// Provisional, incluyendo los dos ítems especiales al final). Los ítems "auto" se
// calculan del cumplimiento de la tarea recurrente homónima; los "manual" los ingresa
// gerencia directamente (0 al peso máximo).
//
// ⚠️ Transcripción hecha a partir de capturas de pantalla — revisar con el usuario que
// los pesos/ítems/auto-manual coincidan exactamente antes de usarlo para evaluaciones reales.

const PLANTILLA_EVAL = {
  'Definitivos': [
    { tarea: 'Envío movimientos, recaudos y extracto', peso: 1, manual: false },
    { tarea: 'Facturación a copropietarios', peso: 1, manual: false },
    { tarea: 'Pago retefuente', peso: 1, manual: false },
    { tarea: 'Envío movimientos y recaudos para gestión de cartera', peso: 1, manual: false },
    { tarea: 'Gestión de cartera', peso: 4, manual: true },
    { tarea: 'Envío paquete contable', peso: 2, manual: false },
    { tarea: 'Gestión de pagos a proveedores', peso: 1, manual: false },
    { tarea: 'Envío recibo servicios públicos', peso: 1, manual: false },
    { tarea: 'Revisión cronograma mantenimientos', peso: 2, manual: false },
    { tarea: 'Recorrido de inspección', peso: 1, manual: false },
    { tarea: 'Envío informe gestión + convocatoria consejo', peso: 3, manual: true },
    { tarea: 'Reunión de consejo de adm.', peso: 1, manual: false },
    { tarea: 'Envío acta de reunión de consejo', peso: 2, manual: true },
    { tarea: 'Ejecución de presupuesto y proyectos', peso: 1, manual: false },
    { tarea: 'Envío boletín informativo', peso: 3, manual: true },
    { tarea: 'Comunicación convivencia semanal', peso: 2, manual: false },
    { tarea: 'Envío de listado de propietarios en proceso jurídico a abogados actualizado', peso: 1, manual: false },
    { tarea: 'Envío de propietarios para procesos jurídicos nuevos', peso: 1, manual: false }
  ],
  'Provisional (A&V)': [
    { tarea: 'Envío movimientos, recaudos y extracto', peso: 1, manual: false },
    { tarea: 'Facturación a copropietarios', peso: 1, manual: false },
    { tarea: 'Pago retefuente', peso: 1, manual: false },
    { tarea: 'Envío movimientos y recaudos para gestión de cartera', peso: 1, manual: false },
    { tarea: 'Gestión de cartera', peso: 4, manual: true },
    { tarea: 'Envío paquete contable', peso: 2, manual: false },
    { tarea: 'Gestión de pagos a proveedores', peso: 1, manual: false },
    { tarea: 'Envío recibo servicios públicos', peso: 1, manual: false },
    { tarea: 'Revisión cronograma mantenimientos', peso: 1, manual: false },
    { tarea: 'Recorrido de inspección', peso: 1, manual: false },
    { tarea: 'Actualización base de datos y app', peso: 1, manual: false },
    { tarea: 'Radicación cuenta cobro constructora', peso: 4, manual: false },
    { tarea: 'Comunicado cobro % administración', peso: 1, manual: false },
    { tarea: 'Envío informe inicial o mensual a constructora', peso: 3, manual: true },
    { tarea: 'Envío boletín informativo', peso: 3, manual: true },
    { tarea: 'Comunicación convivencia semanal', peso: 2, manual: false },
    { tarea: 'Gestión de entrega', peso: 2, manual: false }
  ]
};

// Ítems especiales — no son tareas recurrentes, se calculan aparte y se suman al total
const PESO_GESTION_EVENTUALES = 3;
const PESO_ASISTENCIA = 2;
// Umbrales de "Gestión tareas eventuales" (según % logrado con el puntaje por tarea de abajo)
const UMBRALES_GESTION_EVENTUALES = [
  { min: 85, pts: 3 },
  { min: 68, pts: 2 },
  { min: 50, pts: 1 },
  { min: 0, pts: 0 }
];

// Estados que dan 1.0 pt (cerraron su ciclo este mes): Finalizado/Aprobado = se resolvió,
// Suspendido = ya no se va a realizar, también es un cierre de ciclo (regla del usuario).
// Pausado o cualquier otro avance (ej. Nuevo→En proceso) sin llegar a esos 3 estados = 0.5 pt.
// Sin ningún cambio de estado este mes = 0 pts.
const ESTADOS_GESTION_EVE_1_0 = ['Finalizado', 'Aprobado', 'Suspendido'];

function tipoConjunto(conjuntoNombre) {
  const c = conjuntoPorNombre(conjuntoNombre);
  if (!c) return 'Definitivos';
  return (DATA.conjuntos.def || []).includes(c) ? 'Definitivos' : 'Provisional (A&V)';
}

function plantillaEvalPara(conjuntoNombre) {
  return PLANTILLA_EVAL[tipoConjunto(conjuntoNombre)] || [];
}

function clasificacionEval(nota) {
  return EVAL_RANGOS.find(r => nota >= r.min);
}

function ensureEvalManual(conjunto, mes) {
  EVAL_MANUAL[conjunto] = EVAL_MANUAL[conjunto] || {};
  EVAL_MANUAL[conjunto][mes] = EVAL_MANUAL[conjunto][mes] || { tareas: {}, cartera: '', asistencia: '' };
  EVAL_MANUAL[conjunto][mes].tareas = EVAL_MANUAL[conjunto][mes].tareas || {};
  return EVAL_MANUAL[conjunto][mes];
}

// Calcula el puntaje de un ítem de la plantilla (auto o manual) contra la tareasRec homónima.
// IMPORTANTE: la tarea recurrente base tiene entradas DUPLICADAS por tipo (una para
// Definitivos y otra para Provisional (A&V), con el mismo nombre pero distinto aplica/veces/
// evalPts) — hay que filtrar también por tipo, si no un conjunto Provisional podía leer por
// error los datos de la tarea "hermana" de Definitivos (mismo nombre, primera en el array).
function calcularItemEval(item, conjuntoNombre, mes) {
  const tipo = tipoConjunto(conjuntoNombre);
  const idx = DATA.tareasRec.findIndex(t => t.n === item.tarea && !t.deleted && (t.aplica === tipo || t.aplica === 'Todos'));
  const tareaRec = idx >= 0 ? DATA.tareasRec[idx] : null;
  const manualData = ensureEvalManual(conjuntoNombre, mes);

  if (item.manual) {
    let puntos = manualData.tareas[item.tarea];
    if (puntos === undefined) {
      // Retrocompatibilidad: si viene de datos migrados con 'cartera' (%) y este es el ítem de cartera
      if (item.tarea === 'Gestión de cartera' && manualData.cartera) {
        puntos = Math.round((parseFloat(manualData.cartera) / 100) * item.peso);
      } else {
        puntos = 0;
      }
    }
    return { ...item, ganado: Math.min(Math.max(puntos, 0), item.peso), notFound: !tareaRec, doneSlots: null, totalSlots: null };
  }

  if (!tareaRec) return { ...item, ganado: 0, notFound: true, doneSlots: 0, totalSlots: 0 };
  if (!tareaRecActiva(tareaRec, mes)) return { ...item, ganado: 0, notFound: false, excluida: true, doneSlots: 0, totalSlots: 0 };

  const veces = tareaRec.veces || 1;
  let doneSlots = 0;
  for (let s = 0; s < veces; s++) {
    const slot = ensureEstadoSlot(conjuntoNombre, mes, idx, s);
    if (slot.done) doneSlots++;
  }
  const ganado = item.peso * (doneSlots / veces);
  return { ...item, ganado, notFound: false, doneSlots, totalSlots: veces };
}

// "Gestión tareas eventuales" — mide la gestión REAL del mes evaluado, no el histórico acumulado.
// Pool del mes = tareas que seguían "en juego" al día 1 (se excluyen las que ya estaban
// Finalizadas/Aprobadas/Pausadas/Suspendidas ANTES de empezar el mes — eso ya no es gestión de
// este mes). Dentro del pool, cada tarea suma puntos según qué le pasó durante el mes:
// 1.0 si cerró su ciclo (Finalizado/Aprobado/Suspendido), 0.5 si avanzó sin cerrar o se pausó,
// 0 si no tuvo ningún cambio de estado este mes.
// Proyectos, asamblea/presupuesto y sugerencias no entran al pool: son de largo plazo (esTipoSinPlazo).
function calcularGestionEventuales(conjuntoNombre, mes) {
  const ESTADOS_YA_CERRADOS = ['Finalizado', 'Aprobado', 'Pausado', 'Suspendido'];
  const cambioEsteMes = t => t.estUpdAt && claveMesDeFecha(new Date(t.estUpdAt)) === mes;

  const tareasConj = DATA.tareasEve.filter(t => t.conj === conjuntoNombre && !esTipoSinPlazo(t.tipo));
  // Ya estaba cerrada/parada ANTES de este mes = está en un estado "cerrado" y ese cierre NO
  // ocurrió este mes → se excluye del pool porque no es gestión del mes evaluado
  const pool = tareasConj.filter(t => !(ESTADOS_YA_CERRADOS.includes(t.est) && !cambioEsteMes(t)));

  let puntos = 0;
  pool.forEach(t => {
    if (!cambioEsteMes(t)) return; // sin cambios este mes = 0 pts
    puntos += ESTADOS_GESTION_EVE_1_0.includes(t.est) ? 1.0 : 0.5;
  });

  const pct = pool.length > 0 ? Math.round((puntos / pool.length) * 100) : 0;
  const nivel = UMBRALES_GESTION_EVENTUALES.find(u => pct >= u.min);
  return { peso: PESO_GESTION_EVENTUALES, ganado: nivel.pts, pct, puntos: Math.round(puntos * 10) / 10, poolSize: pool.length };
}

// "Asistencia y puntualidad" — score manual 0-100 convertido proporcionalmente a 0-peso pts.
// Desde diciembre 2026 con un decimal (80% de 2 = 1.6). Antes se redondeaba a punto entero
// (75 o más daba 2); los meses anteriores conservan ese cálculo para no mover notas ya cerradas.
function calcularAsistencia(conjuntoNombre, mes) {
  const manualData = ensureEvalManual(conjuntoNombre, mes);
  const score = parseFloat(manualData.asistencia);
  const scoreValido = isNaN(score) ? null : Math.min(Math.max(score, 0), 100);
  const decimales = (mes === 'Diciembre' || reglasNuevasActivas(mes)) ? 10 : 1;
  const ganado = scoreValido === null ? 0 : Math.round((scoreValido / 100) * PESO_ASISTENCIA * decimales) / decimales;
  return { peso: PESO_ASISTENCIA, ganado, score: scoreValido };
}

// Único cálculo de nota — reusado por dashboard.js
function calcularNotaEvaluacion(conjuntoNombre, mes) {
  const items = plantillaEvalPara(conjuntoNombre).map(item => calcularItemEval(item, conjuntoNombre, mes));
  const gestionEve = calcularGestionEventuales(conjuntoNombre, mes);
  const asistencia = calcularAsistencia(conjuntoNombre, mes);

  const pesoItems = items.reduce((s, i) => s + i.peso, 0);
  const ganadoItems = items.reduce((s, i) => s + i.ganado, 0);
  const pesoTotal = pesoItems + gestionEve.peso + asistencia.peso;
  const ganadoTotal = ganadoItems + gestionEve.ganado + asistencia.ganado;
  const nota = pesoTotal > 0 ? Math.round((ganadoTotal / pesoTotal) * 100) : 0;

  return { nota, items, gestionEve, asistencia, pesoTotal, ganadoTotal: Math.round(ganadoTotal * 10) / 10 };
}

// ─── CIERRE DEL MES (desde enero 2027) ───────────────────────
// Observación obligatoria en cada ítem que quede por debajo de su puntaje máximo, valor a
// cancelar escrito a mano al final, y descarga de la evaluación en PDF. Solo Staff.
const ITEM_EVENTUALES = 'Gestión tareas eventuales';
const ITEM_ASISTENCIA = 'Asistencia y puntualidad';
let EVAL_MARCAR_FALTANTES = null; // "conjunto|mes" tras intentar descargar con observaciones pendientes

function ensureEvalCierre(conjunto, mes) {
  EVAL_CIERRE[conjunto] = EVAL_CIERRE[conjunto] || {};
  const cierre = EVAL_CIERRE[conjunto][mes] = EVAL_CIERRE[conjunto][mes] || { obs: {}, valor: null };
  cierre.imgs = cierre.imgs || [];
  return cierre;
}

function filasEvaluacion(res) {
  return [
    ...res.items.map(i => ({ nombre: i.tarea, peso: i.peso, ganado: i.ganado, excluida: !!i.excluida })),
    { nombre: ITEM_EVENTUALES, peso: res.gestionEve.peso, ganado: res.gestionEve.ganado, excluida: false },
    { nombre: ITEM_ASISTENCIA, peso: res.asistencia.peso, ganado: res.asistencia.ganado, excluida: false }
  ];
}

function bajoLoEsperado(fila) {
  return !fila.excluida && fila.ganado < fila.peso - 0.001;
}

function filaObservacionEval(fila, conjunto, mes) {
  if (!formatoEvalNuevo(conjunto, mes)) return '';
  const imagenes = imagenesEvalHtml(conjunto, mes, fila.nombre);
  // Si el ítem ya llegó al máximo no pide observación, pero sus imágenes se siguen viendo
  if (!bajoLoEsperado(fila)) return imagenes ? `<tr><td colspan="4" style="padding-top:0">${imagenes}</td></tr>` : '';
  const texto = ensureEvalCierre(conjunto, mes).obs[fila.nombre] || '';
  const falta = EVAL_MARCAR_FALTANTES === `${conjunto}|${mes}` && !texto.trim();
  return `
    <tr>
      <td colspan="4" style="padding-top:0">
        <textarea class="form-input" rows="2" style="width:100%;font-size:10px;padding:5px 7px;resize:vertical${falta ? ';border-color:var(--rj)' : ''}" data-foco="obs-${escHtml(fila.nombre)}" data-item="${escHtml(fila.nombre)}" placeholder="Observación: por qué quedó por debajo de ${fila.peso} (obligatoria)" oninput="guardarObsEval('${conjunto}','${mes}',this)">${escHtml(texto)}</textarea>
        ${botonImagenEval(conjunto, mes, fila.nombre, 'Agregar imagen')}
        ${imagenes}
      </td>
    </tr>`;
}

function guardarObsEval(conjunto, mes, el) {
  ensureEvalCierre(conjunto, mes).obs[el.dataset.item] = el.value;
  if (el.value.trim()) el.style.borderColor = '';
  programarGuardadoEvalCierre(conjunto, mes); // guardado individual: solo este conjunto/mes
}

// ─── IMÁGENES DE LA EVALUACIÓN ───────────────────────────────
// cierre.imgs = [{ ruta, item, desc, bytes }] — item '' = imagen general de la evaluación
const CARPETA_FOTOS_EVAL = '_evaluaciones'; // no es un conjunto: por RLS solo Staff la ve
const EVAL_IMG_URLS = {}; // ruta -> { url, hasta } (URLs firmadas ya pedidas)

function botonImagenEval(conjunto, mes, item, texto) {
  return `<button class="btn btn-g btn-sm" style="margin-top:4px;font-size:9px" data-item="${escHtml(item)}" onclick="agregarImagenesEval('${conjunto}','${mes}',this.dataset.item)">📷 ${texto}</button>`;
}

function imagenesEvalHtml(conjunto, mes, item) {
  const propias = ensureEvalCierre(conjunto, mes).imgs.filter(i => i.item === item);
  if (!propias.length) return '';
  return `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">${propias.map(i => `
    <div style="width:170px;border:1px solid var(--brd);border-radius:8px;padding:6px">
      <img data-ruta="${escHtml(i.ruta)}" alt="Cargando imagen…" style="width:100%;height:100px;object-fit:contain;border-radius:5px;background:var(--b);font-size:9px">
      <textarea class="form-input" rows="2" style="width:100%;font-size:9px;padding:4px 6px;margin-top:4px;resize:vertical" data-foco="img-${escHtml(i.ruta)}" data-ruta-desc="${escHtml(i.ruta)}" placeholder="Descripción de la imagen" oninput="guardarDescImagenEval('${conjunto}','${mes}',this)">${escHtml(i.desc)}</textarea>
      <button class="btn btn-sm" style="font-size:9px;padding:2px 6px;background:#fce8e6;color:var(--rj)" data-ruta-quitar="${escHtml(i.ruta)}" onclick="quitarImagenEval('${conjunto}','${mes}',this.dataset.rutaQuitar)">🗑 Quitar</button>
    </div>`).join('')}</div>`;
}

async function urlImagenEval(ruta) {
  const guardada = EVAL_IMG_URLS[ruta];
  if (guardada && guardada.hasta > Date.now()) return guardada.url;
  const { data, error } = await SB.storage.from(SUPABASE_FOTOS_BUCKET).createSignedUrl(ruta, 3600);
  if (error || !data) { console.error('No se pudo abrir la imagen de la evaluación:', error && error.message); return null; }
  EVAL_IMG_URLS[ruta] = { url: data.signedUrl, hasta: Date.now() + 50 * 60 * 1000 };
  return data.signedUrl;
}

function pintarImagenesEval() {
  document.querySelectorAll('#content-evaluacion img[data-ruta]').forEach(async img => {
    const url = await urlImagenEval(img.dataset.ruta);
    if (url) img.src = url; else img.alt = 'No se pudo cargar la imagen';
  });
}

function agregarImagenesEval(conjunto, mes, item) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.multiple = true;
  input.onchange = async () => {
    const archivos = [...input.files];
    if (!archivos.length) return;
    toast(archivos.length > 1 ? `⏳ Subiendo ${archivos.length} imágenes…` : '⏳ Subiendo imagen…');
    let subidas = 0;
    for (const archivo of archivos) {
      const blob = await comprimirImagen(archivo);
      const unico = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const ruta = `${CARPETA_FOTOS_EVAL}/${carpetaFotosConjunto(conjunto)}/${mes}/${unico}.jpg`;
      const { error } = await SB.storage.from(SUPABASE_FOTOS_BUCKET).upload(ruta, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
      if (error) {
        console.error('Error subiendo imagen de evaluación:', error.message);
        toast(`⚠️ Una imagen NO se subió (${error.message || 'error desconocido'}). Intenta de nuevo.`, 8000);
        continue;
      }
      // Solo se registra cuando Supabase confirma la subida
      ensureEvalCierre(conjunto, mes).imgs.push({ ruta, item, desc: '', bytes: blob.size });
      programarGuardadoEvalCierre(conjunto, mes);
      SB.rpc('ajustar_contador', { p_clave: 'fotos_bytes', p_delta: blob.size }).then(cargarContadorFotos);
      subidas++;
    }
    if (!subidas) return;
    toast(subidas > 1 ? `📷 ${subidas} imágenes agregadas. Escribe su descripción.` : '📷 Imagen agregada. Escribe su descripción.', 4000);
    refrescarEvaluacion();
  };
  input.click();
}

function guardarDescImagenEval(conjunto, mes, el) {
  const img = ensureEvalCierre(conjunto, mes).imgs.find(i => i.ruta === el.dataset.rutaDesc);
  if (!img) return;
  img.desc = el.value;
  programarGuardadoEvalCierre(conjunto, mes);
}

async function quitarImagenEval(conjunto, mes, ruta) {
  if (!confirm('¿Quitar esta imagen de la evaluación? Se borra definitivamente.')) return;
  const cierre = ensureEvalCierre(conjunto, mes);
  const img = cierre.imgs.find(i => i.ruta === ruta);
  const { error } = await SB.storage.from(SUPABASE_FOTOS_BUCKET).remove([ruta]);
  if (error) { toast('⚠️ No se pudo quitar la imagen. Intenta de nuevo.', 5000); return; }
  cierre.imgs = cierre.imgs.filter(i => i.ruta !== ruta);
  programarGuardadoEvalCierre(conjunto, mes);
  if (img && img.bytes) SB.rpc('ajustar_contador', { p_clave: 'fotos_bytes', p_delta: -img.bytes }).then(cargarContadorFotos);
  refrescarEvaluacion();
}

function pesosCol(valor) {
  return valor === null || valor === undefined ? '' : '$ ' + Number(valor).toLocaleString('es-CO', { maximumFractionDigits: 0 });
}

function guardarValorEval(conjunto, mes, el) {
  const digitos = el.value.replace(/\D/g, '');
  ensureEvalCierre(conjunto, mes).valor = digitos ? Number(digitos) : null;
  if (digitos) el.style.borderColor = '';
  programarGuardadoEvalCierre(conjunto, mes);
}

function renderCierreEval(conjunto, mes) {
  if (!formatoEvalNuevo(conjunto, mes)) return '';
  const { valor } = ensureEvalCierre(conjunto, mes);
  const falta = EVAL_MARCAR_FALTANTES === `${conjunto}|${mes}` && valor === null;
  return `
    <div style="margin-top:10px">
      ${botonImagenEval(conjunto, mes, '', 'Agregar imagen general')}
      ${imagenesEvalHtml(conjunto, mes, '')}
    </div>
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap">
      <label style="font-size:11px;font-weight:700;display:flex;align-items:center;gap:8px">Valor a cancelar
        <input class="form-input" inputmode="numeric" style="width:140px;padding:5px 8px;font-size:12px;text-align:right${falta ? ';border-color:var(--rj)' : ''}" data-foco="valor" placeholder="$ 0" value="${pesosCol(valor)}" oninput="guardarValorEval('${conjunto}','${mes}',this)" onblur="this.value=pesosCol(ensureEvalCierre('${conjunto}','${mes}').valor)">
      </label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-g" onclick="descargarEvaluacionPDF('${conjunto}','${mes}',true)">👁️ Ver borrador</button>
        <button class="btn btn-v" onclick="descargarEvaluacionPDF('${conjunto}','${mes}')">📥 Descargar evaluación</button>
      </div>
    </div>`;
}

// Vuelve a pintar tras cambiar un puntaje sin sacar a la persona del campo al que ya pasó. La
// espera corta deja terminar el clic en curso (ej. sobre el botón de descargar).
function refrescarEvaluacion() {
  setTimeout(() => {
    const cont = document.getElementById('content-evaluacion');
    if (!cont) return;
    const activo = cont.contains(document.activeElement) ? document.activeElement : null;
    const foco = activo && activo.dataset.foco;
    const previo = foco ? { valor: activo.value, ini: activo.selectionStart, fin: activo.selectionEnd } : null;
    renderEvaluacion();
    if (!foco) return;
    const nuevo = [...cont.querySelectorAll('[data-foco]')].find(e => e.dataset.foco === foco);
    if (!nuevo) return;
    nuevo.value = previo.valor;
    nuevo.focus({ preventScroll: true });
    nuevo.setSelectionRange(previo.ini, previo.fin);
  }, 200);
}

// Las fuentes estándar de jsPDF no tienen emojis ni comillas tipográficas
function textoPDF(texto) {
  return String(texto || '').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...')
    .replace(/[^\n\x20-\x7E\u00A0-\u00FF]/g, '').trim();
}

// Imágenes al final del PDF, en dos columnas, con su ítem y su descripción. Retorna { fallas, y }.
async function agregarImagenesEvalPDF(doc, y, filas, imgs) {
  const orden = [...filas.map(f => f.nombre), ''];
  const lista = [...imgs].sort((a, b) => orden.indexOf(a.item) - orden.indexOf(b.item));
  const datos = await Promise.all(lista.map(async i => {
    const url = await urlImagenEval(i.ruta);
    return url ? urlADataURL(url) : null;
  }));
  const ANCHO = 87, ALTO = 65, abajo = doc.internal.pageSize.height - 18;
  let fallas = 0;
  let titulo = true;
  for (let n = 0; n < lista.length; n += 2) {
    const par = [n, n + 1].filter(k => k < lista.length).map(k => {
      let w = 0, h = 8;
      let tipo = null;
      if (datos[k]) {
        try {
          const p = doc.getImageProperties(datos[k]);
          const escala = Math.min(ANCHO / p.width, ALTO / p.height);
          w = p.width * escala; h = p.height * escala; tipo = p.fileType;
        } catch (e) { console.error('Imagen no compatible con el PDF', e); }
      }
      if (!tipo) fallas++;
      doc.setFontSize(9);
      doc.setFont(undefined, 'bold');
      const rotulo = doc.splitTextToSize(textoPDF(lista[k].item) || 'General', ANCHO);
      doc.setFont(undefined, 'normal');
      const desc = lista[k].desc.trim() ? doc.splitTextToSize(textoPDF(lista[k].desc), ANCHO) : [];
      return { dato: datos[k], tipo, w, h, rotulo, desc };
    });
    const altoImg = Math.max(...par.map(p => p.h));
    const altoFila = altoImg + 5 + Math.max(...par.map(p => (p.rotulo.length + p.desc.length) * 4)) + 6;
    if (y + (titulo ? 8 : 0) + altoFila > abajo) { doc.addPage(); y = 20; }
    if (titulo) {
      doc.setFontSize(12);
      doc.setTextColor(26, 58, 42);
      doc.text('Imágenes de soporte', 14, y);
      y += 6;
      titulo = false;
    }
    par.forEach((p, col) => {
      const x = 14 + col * (ANCHO + 8);
      if (p.tipo) doc.addImage(p.dato, p.tipo, x, y, p.w, p.h);
      doc.setFontSize(9);
      doc.setTextColor(80, 80, 80);
      if (!p.tipo) doc.text('(imagen no disponible)', x, y + 5);
      const yt = y + altoImg + 5;
      doc.setFont(undefined, 'bold');
      doc.text(p.rotulo, x, yt);
      doc.setFont(undefined, 'normal');
      if (p.desc.length) doc.text(p.desc, x, yt + p.rotulo.length * 4);
    });
    y += altoFila;
  }
  return { fallas, y };
}

// Recibido del delegado, al final del documento: firma, nombre, conjunto y fecha se llenan a mano
function agregarFirmaEvalPDF(doc, y, conjunto, delegado, periodo) {
  const ALTO_BLOQUE = 52;
  if (y + ALTO_BLOQUE > doc.internal.pageSize.height - 18) { doc.addPage(); y = 20; }
  doc.setFontSize(10);
  doc.setTextColor(80, 80, 80);
  doc.text(textoPDF(`Certifico que recibí la evaluación de gestión de ${conjunto}, mes de ${periodo}.`), 14, y);
  const yl = y + 28;
  doc.setDrawColor(80, 80, 80);
  doc.line(14, yl, 94, yl);
  doc.line(120, yl, 180, yl);
  doc.setTextColor(26, 58, 42);
  doc.setFont(undefined, 'bold');
  const nombre = doc.splitTextToSize(textoPDF(delegado) || 'Nombre:', 80);
  doc.text(nombre, 14, yl + 5);
  doc.setFont(undefined, 'normal');
  doc.setTextColor(80, 80, 80);
  doc.text(doc.splitTextToSize(textoPDF(`Delegado(a) de ${conjunto}`), 80), 14, yl + 5 + nombre.length * 5);
  doc.text('Fecha de recibido', 120, yl + 5);
}

// borrador = true: descarga tal como va, sin exigir observaciones ni valor, y lo dice en el PDF
async function descargarEvaluacionPDF(conjunto, mes, borrador = false) {
  if (typeof window.jspdf === 'undefined') { toast('Librería jsPDF no cargada'); return; }
  const res = calcularNotaEvaluacion(conjunto, mes);
  const filas = filasEvaluacion(res);
  const cierre = ensureEvalCierre(conjunto, mes);
  const sinObs = filas.filter(f => bajoLoEsperado(f) && !(cierre.obs[f.nombre] || '').trim());
  if (!borrador && (sinObs.length || cierre.valor === null)) {
    EVAL_MARCAR_FALTANTES = `${conjunto}|${mes}`;
    renderEvaluacion();
    const faltan = [];
    if (sinObs.length) faltan.push(`${sinObs.length} observación(es), marcadas en rojo`);
    if (cierre.valor === null) faltan.push('el valor a cancelar');
    toast(`Para descargar falta: ${faltan.join(' y ')}`, 6000);
    return;
  }
  if (!borrador) EVAL_MARCAR_FALTANTES = null;
  if (cierre.imgs.length) toast('⏳ Preparando el PDF con las imágenes…');

  const c = conjuntoPorNombre(conjunto);
  const usuario = usuarioActual();
  const periodo = `${nombreMes(mes)} ${anioDeMes(mes)}`;
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  if (LOGO_BASE64) {
    try { doc.addImage(LOGO_BASE64, 'PNG', 150, 10, 45, 27); } catch (e) { console.error('Error insertando logo en PDF', e); }
  }
  doc.setFontSize(16);
  doc.setTextColor(26, 58, 42);
  doc.text('Evaluación de gestión', 14, 20);
  doc.setFontSize(10);
  doc.setTextColor(80, 80, 80);
  doc.text(textoPDF(`Conjunto: ${conjunto} (${etiquetaTipo(tipoConjunto(conjunto))})`), 14, 27);
  doc.text(textoPDF(`Delegado: ${c ? c.del : ''}`), 14, 32);
  doc.text(`Mes: ${periodo}`, 14, 37);
  if (borrador) {
    doc.setFontSize(12);
    doc.setTextColor(192, 57, 43);
    doc.text('BORRADOR', 85, 20);
  }

  doc.autoTable({
    startY: 43,
    head: [['Ítem', 'Esperado', 'Obtenido', 'Observación']],
    body: filas.map(f => [
      textoPDF(f.nombre), f.peso, f.excluida ? 'No aplica' : Math.round(f.ganado * 10) / 10,
      bajoLoEsperado(f) ? (textoPDF(cierre.obs[f.nombre]) || (borrador ? '(pendiente)' : '')) : ''
    ]),
    styles: { fontSize: 8, valign: 'middle' },
    headStyles: { fillColor: [45, 90, 61] },
    columnStyles: { 0: { cellWidth: 65 }, 1: { halign: 'center', cellWidth: 18 }, 2: { halign: 'center', cellWidth: 18 } },
    margin: { left: 14, right: 14, bottom: 18 }
  });

  let y = doc.lastAutoTable.finalY + 10;
  if (y > doc.internal.pageSize.height - 30) { doc.addPage(); y = 20; }
  doc.setFontSize(11);
  doc.setTextColor(26, 58, 42);
  doc.text(`Resultado: ${res.ganadoTotal} de ${res.pesoTotal} puntos = ${res.nota}% (${clasificacionEval(res.nota).label})`, 14, y);
  doc.setFontSize(13);
  doc.text(`Valor a cancelar: ${pesosCol(cierre.valor) || '(pendiente)'}`, 14, y + 8);
  const { fallas, y: yFin } = cierre.imgs.length
    ? await agregarImagenesEvalPDF(doc, y + 20, filas, cierre.imgs)
    : { fallas: 0, y: y + 20 };
  agregarFirmaEvalPDF(doc, yFin + 4, conjunto, c && c.del !== '—' ? c.del : '', periodo);

  const paginas = doc.internal.getNumberOfPages();
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150, 150, 150);
    doc.text(textoPDF(`Descargada por ${usuario ? usuario.n : ''} · ${tsCol()}`), 14, doc.internal.pageSize.height - 10);
  }
  doc.save(`${borrador ? 'BORRADOR_' : ''}Evaluacion_${carpetaFotosConjunto(conjunto).replace(/\s+/g, '_')}_${periodo.replace(' ', '_')}.pdf`);
  renderEvaluacion();
  toast(fallas ? `⚠️ PDF descargado, pero ${fallas} imagen(es) no se pudieron incluir` : (borrador ? '👁️ Borrador descargado' : '📥 Evaluación descargada'), fallas ? 7000 : 3000);
}

function renderEvaluacion() {
  const cont = document.getElementById('content-evaluacion');
  if (!cont) return;
  const mes = getMes();
  // El selector de conjunto del header también filtra el resumen (igual que Calendario/
  // Recurrentes/Eventuales/Aprobaciones/Validaciones): con "Todos" se ve el panorama completo,
  // con un conjunto específico el resumen se limita a ese único conjunto.
  const conjuntos = (CONJUNTO_SELECCIONADO && CONJUNTO_SELECCIONADO !== 'Todos')
    ? todosLosConjuntos().filter(c => c.n === CONJUNTO_SELECCIONADO)
    : todosLosConjuntos();
  const conjuntoDetalle = (esStaff() && CONJUNTO_SELECCIONADO !== 'Todos') ? CONJUNTO_SELECCIONADO
    : (!esStaff() ? CONJUNTO_SELECCIONADO : null);

  cont.innerHTML = `
    <div class="card">
      <div class="card-title">Resumen evaluaciones — ${mes}</div>
      ${conjuntos.map(c => renderFilaEval(c, mes)).join('')}
    </div>
    ${conjuntoDetalle
      ? renderDetalleEval(conjuntoDetalle, mes)
      : '<div class="card" style="text-align:center;padding:24px;color:var(--txs);font-size:12px">📌 Selecciona un conjunto específico arriba para ver el detalle de ítems de evaluación.</div>'}
  `;
  pintarImagenesEval();
}

function renderFilaEval(c, mes) {
  if (c.deleted) return '';
  const res = calcularNotaEvaluacion(c.n, mes);
  const clasif = clasificacionEval(res.nota);
  const color = res.nota >= 90 ? '#27ae60' : res.nota >= 75 ? '#2980b9' : res.nota >= 60 ? 'var(--nr)' : 'var(--rj)';
  return `
    <div class="eval-row" style="cursor:pointer" onclick="setConjuntoSeleccionado('${c.n}')">
      <div class="eval-n"><strong>${c.n}</strong><span style="font-size:9px;color:var(--txs);margin-left:6px">${c.del} · ${res.ganadoTotal}/${res.pesoTotal} pts</span></div>
      <div class="eval-bar-wrap"><div class="eval-bar" style="width:${res.nota}%;background:${color}"></div></div>
      <div class="eval-pct" style="color:${color}">${res.nota}%</div>
      <span class="nota-chip ${clasif.clase}">${clasif.label}</span>
    </div>
  `;
}

function renderDetalleEval(conjuntoNombre, mes) {
  const res = calcularNotaEvaluacion(conjuntoNombre, mes);
  const clasif = clasificacionEval(res.nota);

  const obs = fila => filaObservacionEval(fila, conjuntoNombre, mes);
  const filasCierre = filasEvaluacion(res);
  const filasItems = res.items.map((item, i) => renderFilaItemEval(item, conjuntoNombre, mes) + obs(filasCierre[i])).join('');
  const filaGestionEve = `
    <tr>
      <td><strong>⭐ Gestión tareas eventuales</strong><div style="font-size:8px;color:var(--txs)">Auto: ${res.gestionEve.puntos}/${res.gestionEve.poolSize} pool del mes (${res.gestionEve.pct}%) · ≥85%→3pts · 68-84%→2pts · 50-67%→1pt · No cuenta proyectos, asamblea ni sugerencias</div></td>
      <td style="text-align:center">${res.gestionEve.peso}/${plantillaEvalPara(conjuntoNombre).reduce((s, i) => s + i.peso, 0) + PESO_GESTION_EVENTUALES + PESO_ASISTENCIA}</td>
      <td style="text-align:center"><span style="font-size:9px;color:var(--az)">auto</span></td>
      <td style="text-align:center;font-weight:700">${res.gestionEve.ganado}/${res.gestionEve.peso}</td>
    </tr>`;
  const filaAsistencia = `
    <tr>
      <td><strong>📋 Asistencia y puntualidad</strong><div style="font-size:8px;color:var(--txs)">Manual gerencia · Score 0-100 → convertido a 0-${PESO_ASISTENCIA}pts</div></td>
      <td style="text-align:center">${PESO_ASISTENCIA}</td>
      <td style="text-align:center"><span style="font-size:9px;color:var(--nr)">manual</span></td>
      <td style="text-align:center">
        <input class="form-input" style="width:60px;padding:3px 5px;font-size:10px;text-align:center" id="eval-asistencia-score" data-foco="asistencia" value="${res.asistencia.score ?? ''}" placeholder="0-100" onblur="guardarAsistenciaEval('${conjuntoNombre}','${mes}',this.value)">
        <div style="font-weight:700;margin-top:3px">${res.asistencia.ganado}/${PESO_ASISTENCIA}</div>
      </td>
    </tr>`;

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
        <div class="card-title" style="margin:0">Ítems de evaluación — ${conjuntoNombre} · ${mes} <span style="font-size:9px;color:var(--txs);text-transform:none">(${etiquetaTipo(tipoConjunto(conjuntoNombre))})</span></div>
        <span class="nota-chip ${clasif.clase}">${res.nota}% · ${clasif.label}</span>
      </div>
      <div style="font-size:9px;color:var(--txs);margin-bottom:8px">🔵 Auto = calculado por el sistema · 🟠 Manual = ingresado por gerencia</div>
      <table class="tbl">
        <thead><tr><th>Ítem</th><th style="text-align:center">Peso</th><th style="text-align:center">Tipo</th><th style="text-align:center">Puntaje</th></tr></thead>
        <tbody>${filasItems}${filaGestionEve}${obs(filasCierre[res.items.length])}${filaAsistencia}${obs(filasCierre[res.items.length + 1])}</tbody>
      </table>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:8px;border-top:1px solid var(--brd)">
        <strong style="font-size:11px">TOTAL ${mes}</strong>
        <strong style="font-size:12px;color:var(--rj)">${res.ganadoTotal}/${res.pesoTotal} pts = ${res.nota}%</strong>
      </div>
      ${renderCierreEval(conjuntoNombre, mes)}
      <div style="font-size:8px;color:var(--txs);margin-top:6px">${formatoEvalNuevo(conjuntoNombre, mes) ? 'Puntajes, observaciones, imágenes y valor se guardan solos.' : 'Los puntajes manuales se guardan solos al salir del campo.'}</div>
    </div>
  `;
}

function renderFilaItemEval(item, conjuntoNombre, mes) {
  const subtitulo = item.notFound
    ? '<span style="color:var(--rj)">⚠ Tarea no encontrada en Recurrentes</span>'
    : (item.excluida ? 'No aplica este mes (bimestral)' : (item.totalSlots > 1 ? `${item.doneSlots}/${item.totalSlots} repeticiones` : ''));

  const puntajeHtml = item.manual
    ? `<input class="form-input eval-item-manual" style="width:50px;padding:3px 5px;font-size:10px;text-align:center" data-tarea="${item.tarea}" data-foco="item-${item.tarea}" value="${item.ganado}" min="0" max="${item.peso}" onblur="guardarItemManualEval('${conjuntoNombre}','${mes}',this)">`
    : `<span style="font-weight:700">${Math.round(item.ganado * 10) / 10}/${item.peso}</span>`;

  return `
    <tr>
      <td>${item.tarea}${subtitulo ? `<div style="font-size:8px;color:var(--txs)">${subtitulo}</div>` : ''}</td>
      <td style="text-align:center">${item.peso}</td>
      <td style="text-align:center"><span style="font-size:9px;color:${item.manual ? 'var(--nr)' : 'var(--az)'}">${item.manual ? 'manual' : 'auto'}</span></td>
      <td style="text-align:center">${puntajeHtml}</td>
    </tr>
  `;
}

// Autoguardado por campo (onblur) — antes había que llenar todo y darle clic a un botón
// aparte; si alguien cambiaba de pestaña sin hacerlo, el puntaje escrito se perdía sin aviso
function guardarItemManualEval(conjunto, mes, inputEl) {
  const tarea = inputEl.dataset.tarea;
  const peso = parseFloat(inputEl.max) || 999;
  const valor = Math.min(Math.max(parseFloat(inputEl.value) || 0, 0), peso);
  const manualData = ensureEvalManual(conjunto, mes);
  inputEl.value = valor;
  if (manualData.tareas[tarea] === valor) return;
  manualData.tareas[tarea] = valor;
  programarGuardadoEvalManual(conjunto, mes); // guardado individual: solo este conjunto/mes, ninguna otra evaluación se toca
  refrescarEvaluacion();
}

function guardarAsistenciaEval(conjunto, mes, valor) {
  const manualData = ensureEvalManual(conjunto, mes);
  if ((manualData.asistencia || '') === valor.trim()) return;
  manualData.asistencia = valor.trim();
  programarGuardadoEvalManual(conjunto, mes); // guardado individual: solo este conjunto/mes, ninguna otra evaluación se toca
  refrescarEvaluacion();
}
