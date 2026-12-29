// recurrentes.js — Checkboxes por conjunto/mes, % avance, comentarios, fotos
// GestiónPH v2.0
// Depende de: config.js, datos.js, ui.js

// Único cálculo de % de avance — reutilizado también por dashboard.js y evaluacion.js
// (evita el bug conocido "Dashboard % no coincide con Recurrentes", PRD sección 9)
// Cuenta cada repetición mensual (tarea.veces) como una unidad independiente.
function calcularAvanceRecurrente(conjuntoNombre, mes) {
  const tareas = tareasRecPara(conjuntoNombre, mes);
  if (!tareas.length) return { done: 0, total: 0, pct: 0 };
  let done = 0;
  let total = 0;
  tareas.forEach(t => {
    const veces = t.veces || 1;
    for (let s = 0; s < veces; s++) {
      const slot = ensureEstadoSlot(conjuntoNombre, mes, t._idx, s);
      total++;
      if (slot.done) done++;
    }
  });
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, pct };
}

function renderRecurrentes() {
  const cont = document.getElementById('content-recurrentes');
  if (!cont) return;
  const mes = getMes();
  if (esStaff() && CONJUNTO_SELECCIONADO === 'Todos') {
    cont.innerHTML = '<div class="card" style="text-align:center;padding:24px;color:var(--txs);font-size:12px">📌 Selecciona un conjunto específico arriba para ver sus tareas recurrentes.</div>';
    return;
  }
  const conjunto = conjuntoActivoParaVista();
  if (!conjunto) {
    cont.innerHTML = '<div class="card">No tienes conjuntos asignados.</div>';
    return;
  }
  const c = conjuntoPorNombre(conjunto);
  const tareas = tareasRecPara(conjunto, mes);
  const avance = calcularAvanceRecurrente(conjunto, mes);

  cont.innerHTML = `
    <div class="ibox">✅ <strong>${conjunto}</strong> · ${c && (DATA.conjuntos.def || []).includes(c) ? 'Definitivo' : 'Provisional'} · Delegado: ${c ? c.del : '–'} · ${mes} · Toca ℹ️ para descripción · 📷 requiere foto${tareas.some(t => soloAdminMarca(t, mes)) ? ' · 🔒 la marca un administrador' : ''}</div>
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <div class="card-title" style="margin:0">Avance ${mes} — ${avance.done} / ${avance.total} tareas</div>
        <span style="font-size:13px;font-weight:700;color:var(--vm)">${avance.pct}%</span>
      </div>
      <div class="prog-wrap"><div class="prog-fill" style="width:${avance.pct}%"></div></div>
      ${tareas.map(t => renderTareaRow(conjunto, mes, t)).join('')}
      ${!tareas.length ? '<div style="font-size:11px;color:var(--txs);text-align:center;padding:12px">Sin tareas recurrentes para este mes</div>' : ''}
    </div>
  `;
}

// Determina el conjunto activo en la vista: selección de header, o el único conjunto del delegado
function conjuntoActivoParaVista() {
  if (esStaff()) {
    if (CONJUNTO_SELECCIONADO && CONJUNTO_SELECCIONADO !== 'Todos') return CONJUNTO_SELECCIONADO;
    const primero = todosLosConjuntos()[0];
    return primero ? primero.n : null;
  }
  const usuario = usuarioActual();
  if (!usuario || !usuario.conjuntos || !usuario.conjuntos.length) return null;
  if (CONJUNTO_SELECCIONADO && CONJUNTO_SELECCIONADO !== 'Todos' && usuario.conjuntos.includes(CONJUNTO_SELECCIONADO)) {
    return CONJUNTO_SELECCIONADO;
  }
  return usuario.conjuntos[0];
}

// Tareas cuya fecha se calcula sola desde el evento "Reunión de consejo" de Calendario — se
// muestran de solo lectura en Recurrentes aunque tengan fechaIndividual:true, porque tocarlas
// a mano se perdería en cuanto alguien vuelva a editar la reunión (ver sincronizarFechaConsejo)
const TAREAS_FECHA_AUTO_CALENDARIO = [
  'Reunión de consejo de adm.',
  'Envío informe gestión + convocatoria consejo',
  'Envío acta de reunión de consejo'
];

function guardarFechaIndividualRec(conjunto, mes, idx, iso) {
  setFechaLimiteRec(conjunto, mes, idx, isoAFechaCorta(iso));
  programarGuardadoFechaLimite(conjunto, mes, idx); // guardado individual: solo esta fecha, ninguna otra se toca
  renderRecurrentes();
}

// Una fila por tarea. Si veces > 1, se muestran N casillas compactas en línea
// (S1..SN si es semanal, 1..N si no) en vez de una fila completa por repetición.
function renderTareaRow(conjunto, mes, tarea) {
  const veces = tarea.veces || 1;
  const esSemanal = tarea.frec === 'semanal';
  const slots = [];
  for (let s = 0; s < veces; s++) slots.push(ensureEstadoSlot(conjunto, mes, tarea._idx, s));
  const doneCount = slots.filter(s => s.done).length;
  const comentarios = ensureRecComs(conjunto, tarea._idx);
  const numComentarios = comentarios.length;
  const fotosReq = fotosRequeridas(tarea, mes);
  const soloAdmin = soloAdminMarca(tarea, mes);
  const bloqueada = soloAdmin && !esStaff();
  const hayFoto = slots.some(s => s.hasFoto); // aunque ya no pida foto, las que se subieron se pueden ver

  // Fechas compartidas (fechaVariable) se fijan una sola vez en Admin para todos los conjuntos.
  // Fechas "auto-calculadas" (Reunión de consejo y las 2 que dependen de ella) se sincronizan
  // solas desde Calendario, de solo lectura aquí. El resto de tareas con fechaIndividual sí se
  // puede editar directamente aquí, por conjunto — para cualquier caso futuro que lo necesite.
  const fechaMostrada = obtenerFechaTareaRec(conjunto, mes, tarea);
  const esAutoCalculada = TAREAS_FECHA_AUTO_CALENDARIO.includes(tarea.n);
  const origenFecha = tarea.fechaVariable ? '' : (esAutoCalculada ? ' (desde Calendario)' : '');
  let subtitulo;
  if (tarea.fechaIndividual && !tarea.fechaVariable && !esAutoCalculada) {
    subtitulo = `<input type="date" class="form-input" style="padding:2px 4px;font-size:9px;width:118px" value="${valorInputFecha(fechaLimiteRecADate(fechaMostrada, mes))}" onchange="guardarFechaIndividualRec('${conjunto}','${mes}',${tarea._idx},this.value)">`;
  } else if (tarea.fechaVariable || fechaMostrada) {
    subtitulo = fechaMostrada ? `Vence: ${fechaMostrada}${origenFecha}` : 'Sin fecha fijada este mes (definir en Admin)';
  } else {
    subtitulo = tarea.limite
      ? `Límite: ${tarea.limite}`
      : (tarea.bimestral ? 'Bimestral · Aplica este mes' : (veces > 1 ? `${veces} veces al mes${esSemanal ? ' (semanal)' : ''}` : 'Pendiente'));
  }

  // Con varias fotos por casilla: cuántas van y cuál sigue (ej. "📷 1/2 · Falta: Soporte de pago")
  if (fotosReq > 1) {
    const pendiente = slots.find(s => fotosDeSlot(s) < fotosReq);
    const llevan = fotosDeSlot(pendiente || slots[0]);
    subtitulo += `<br>📷 ${Math.min(llevan, fotosReq)}/${fotosReq}${pendiente ? ` · Falta: ${escHtml(nombreFotoRequerida(tarea, llevan + 1) || `foto ${llevan + 1}`)}` : ''}`;
  }
  if (soloAdmin) subtitulo += '<br>🔒 La marca un administrador con el reporte del correo';

  const slotsHtml = slots.map((slot, s) => {
    const lbl = veces > 1 ? (esSemanal ? `S${s + 1}` : `${s + 1}`) : '';
    const fecha = slot.done && slot.ts ? slot.ts.split(' ')[0] : '';
    return `
      <div class="rec-slot-col">
        ${lbl ? `<div class="rec-slot-lbl">${lbl}</div>` : ''}
        <div class="rec-slot ${slot.done ? 'done' : ''}"${bloqueada ? ` style="cursor:not-allowed${slot.done ? '' : ';opacity:.5'}"` : ''} onclick="toggleRecurrente('${conjunto}','${mes}',${tarea._idx},${s})">${slot.done ? '✓' : ''}</div>
        ${fecha ? `<div class="rec-slot-date">${fecha}</div>` : ''}
      </div>`;
  }).join('');

  return `
    <div class="rec-row">
      <div class="rec-slots">${slotsHtml}</div>
      <div class="check-info">
        <div class="check-n">${tarea.n}${fotosReq ? ' 📷' : ''}${soloAdmin ? ' 🔒' : ''}</div>
        <div class="check-sub">${subtitulo}</div>
      </div>
      ${veces > 1 ? `<div class="rec-count">${doneCount}/${veces}</div>` : ''}
      ${fechaMostrada ? `<div style="flex-shrink:0">${semaforoHtml(fechaLimiteRecADate(fechaMostrada, mes), 'Media')}</div>` : ''}
      <div class="check-actions">
        <button class="icon-btn" title="${tarea.desc || ''}" onclick="alert('${(tarea.desc || 'Sin descripción').replace(/'/g, "\\'")}')">ℹ️</button>
        <button class="icon-btn" onclick="abrirComentariosRecurrente('${conjunto}',${tarea._idx})">💬${numComentarios ? ` <span style="font-size:8px;background:var(--rj);color:white;border-radius:8px;padding:0 3px">${numComentarios}</span>` : ''}</button>
        ${fotosReq ? `<button class="icon-btn" title="Adjuntar foto" onclick="adjuntarFotoRecurrente('${conjunto}','${mes}',${tarea._idx})">📷</button>` : ''}
        ${hayFoto ? `<button class="icon-btn" title="Ver foto" onclick="verFotoRecurrente('${conjunto}','${mes}',${tarea._idx})">👁️</button>` : ''}
      </div>
    </div>
  `;
}

function toggleRecurrente(conjunto, mes, tareaIdx, slotIdx = 0) {
  const slot = ensureEstadoSlot(conjunto, mes, tareaIdx, slotIdx);
  const tarea = DATA.tareasRec[tareaIdx];
  if (soloAdminMarca(tarea, mes) && !esStaff()) {
    toast('🔒 Esta tarea la marca un administrador cuando revisa el correo con el reporte', 5000);
    return;
  }
  const fotosReq = fotosRequeridas(tarea, mes);
  if (!slot.done && fotosDeSlot(slot) < fotosReq) {
    const falta = nombreFotoRequerida(tarea, fotosDeSlot(slot) + 1);
    toast(fotosReq > 1
      ? `Esta tarea requiere ${fotosReq} fotos antes de marcarla. Falta: ${falta || `foto ${fotosDeSlot(slot) + 1}`}`
      : 'Esta tarea requiere una foto antes de marcarla', fotosReq > 1 ? 5000 : 3000);
    return;
  }
  if (slot.done) {
    // Confirmación explícita para evitar desmarcar por error un toque accidental
    if (!confirm('¿Seguro que quieres desmarcar esta tarea como pendiente?')) return;
    // Desmarcado intencional — nunca se re-marca automáticamente por merge Firebase (regla 6.1)
    slot.done = false;
    slot.ts = null;
    slot.undoneAt = Date.now();
  } else {
    slot.done = true;
    slot.ts = tsCol();
    slot.tsManual = null;
    delete slot.undoneAt;
  }
  programarGuardadoEstadoSlot(conjunto, mes, tareaIdx, slotIdx); // guardado individual: solo esta casilla, ninguna otra se toca
  renderRecurrentes();
  if (typeof updBadge === 'function') updBadge();
}

// ─── FOTOS (Supabase Storage) ────────────────────────────────────
// Las fotos viven en un bucket privado de Supabase Storage, con RLS por conjunto (mismo
// criterio que el resto de los datos). No hay "escuchar en tiempo real" como tenía Firebase —
// se trae la lista fresca de fotos cada vez que se abre el visor (recarga simple, decisión del
// usuario: más simple y menos piezas que puedan fallar que mantener un listener).
const FOTOS_LOCAL_KEY = 'gestionph_fotos_local';
let FOTOS_LOCAL = {}; // vista previa optimista mientras sube (localStorage, clave = claveFoto())
// Suma de bytes de todas las fotos en Storage — se trae de la tabla `contadores` de Supabase,
// usado para la barra de uso en Admin
let CONTADOR_FOTOS_BYTES = 0;

function cargarFotosLocal() {
  try {
    FOTOS_LOCAL = JSON.parse(localStorage.getItem(FOTOS_LOCAL_KEY) || '{}');
  } catch (e) {
    FOTOS_LOCAL = {};
  }
}

function guardarFotosLocal() {
  try {
    localStorage.setItem(FOTOS_LOCAL_KEY, JSON.stringify(FOTOS_LOCAL));
  } catch (e) {
    console.error('Error guardando fotos localmente (¿localStorage lleno?)', e);
    toast('⚠️ No se pudo guardar la foto localmente (espacio lleno)');
  }
}

function claveFoto(conjunto, mes, tareaIdx, slotIdx) {
  return `${conjunto}|${mes}|${tareaIdx}|${slotIdx}`;
}

function adjuntarFotoRecurrente(conjunto, mes, tareaIdx) {
  const tarea = DATA.tareasRec[tareaIdx];
  const veces = tarea.veces || 1;
  const fotosReq = fotosRequeridas(tarea, mes) || 1;
  // Elige el primer slot al que le falten fotos; si todos están completos, usa el último (permite agregar evidencia)
  let slotIdx = 0;
  for (let s = 0; s < veces; s++) {
    const slot = ensureEstadoSlot(conjunto, mes, tareaIdx, s);
    if (fotosDeSlot(slot) < fotosReq) { slotIdx = s; break; }
    slotIdx = s;
  }
  const queFoto = nombreFotoRequerida(tarea, fotosDeSlot(ensureEstadoSlot(conjunto, mes, tareaIdx, slotIdx)) + 1);
  if (queFoto) toast(`📷 Elige la foto: ${queFoto}`, 5000);
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = () => {
    const file = input.files[0];
    if (!file) return;
    toast('⏳ Subiendo foto…');
    comprimirImagen(file).then(async blob => {
      const slot = ensureEstadoSlot(conjunto, mes, tareaIdx, slotIdx);
      // La casilla se marca con foto SOLO cuando Supabase confirma la subida. Antes se marcaba
      // de inmediato (vista previa optimista): si la subida fallaba, la casilla quedaba con 📷
      // pero sin imagen real, y nadie más que quien la subió podía verla.
      const fotoCount = await subirFotoASupabase(conjunto, mes, tareaIdx, slotIdx, (slot.fotoCount || 0) + 1, blob);
      if (!fotoCount) return;
      slot.hasFoto = true;
      slot.fotoCount = fotoCount;
      const siguiente = fotosDeSlot(slot) < fotosReq ? (nombreFotoRequerida(tarea, fotosDeSlot(slot) + 1) || 'otra foto') : '';
      toast(siguiente ? `📷 Foto subida. Falta: ${siguiente}` : '📷 Foto subida', siguiente ? 5000 : 3000);
      programarGuardadoEstadoSlot(conjunto, mes, tareaIdx, slotIdx); // guardado individual: solo esta casilla, ninguna otra se toca
      renderRecurrentes();
    });
  };
  input.click();
}

// Redimensiona y comprime una foto ANTES de subirla — reduce el consumo de Storage hasta ~85%
// sin pérdida visible para evidencia fotográfica (regla del usuario, ver análisis de capacidad).
// Si algo falla (formato raro, navegador viejo), se sube el archivo original sin comprimir.
function comprimirImagen(file, maxAncho = FOTO_MAX_ANCHO, calidad = FOTO_CALIDAD) {
  return new Promise(resolve => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let w = img.width, h = img.height;
      if (w > maxAncho) { h = Math.round(h * maxAncho / w); w = maxAncho; }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      canvas.toBlob(blob => {
        URL.revokeObjectURL(url);
        resolve(blob || file);
      }, 'image/jpeg', calidad);
    };
    img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}

// Ruta del archivo en el bucket privado de Supabase Storage. El primer segmento (conjunto) es
// lo que las políticas RLS de storage.objects usan para decidir quién puede ver/subir/borrar.
// Supabase Storage rechaza tildes y ñ en las rutas ("Invalid key"), así que la carpeta usa el
// nombre del conjunto sin ellas (Casas del Alférez → Casas del Alferez). Debe coincidir EXACTO
// con carpeta_conjunto() en supabase_fotos_fix.sql, que es lo que usa la política RLS.
const _SIN_TILDES = { 'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u', 'Á': 'A', 'É': 'E', 'Í': 'I', 'Ó': 'O', 'Ú': 'U', 'ñ': 'n', 'Ñ': 'N', 'ü': 'u', 'Ü': 'U' };
function carpetaFotosConjunto(conjunto) {
  return String(conjunto).replace(/[áéíóúÁÉÍÓÚñÑüÜ]/g, ch => _SIN_TILDES[ch]);
}

function rutaFotoSupabase(conjunto, mes, tareaIdx, slotIdx, fotoCount) {
  return `${carpetaFotosConjunto(conjunto)}/${mes}/${tareaIdx}_${slotIdx}_${fotoCount}.jpg`;
}

// Sube SIN upsert: upsert exige además permiso de UPDATE en el bucket, que la política original
// no tenía — la subida fallaba. Si el nombre ya existe (fotoCount desfasado), prueba el
// siguiente número. Retorna el fotoCount con que quedó guardada, o null si falló.
async function subirFotoASupabase(conjunto, mes, tareaIdx, slotIdx, fotoCount, blob) {
  let error = null;
  for (let intento = 0; intento < 10; intento++, fotoCount++) {
    const ruta = rutaFotoSupabase(conjunto, mes, tareaIdx, slotIdx, fotoCount);
    ({ error } = await SB.storage.from(SUPABASE_FOTOS_BUCKET).upload(ruta, blob, { contentType: 'image/jpeg', upsert: false }));
    if (!error) break;
    const yaExiste = /exists|duplicate/i.test(error.message || '') || String(error.statusCode) === '409';
    if (!yaExiste) break;
  }
  if (error) {
    console.error('Error subiendo foto a Supabase Storage', error.message);
    toast(`⚠️ La foto NO se subió (${error.message || 'error desconocido'}). Intenta de nuevo; si sigue, avisa a Staff.`, 8000);
    return null;
  }
  await SB.rpc('ajustar_contador', { p_clave: 'fotos_bytes', p_delta: blob.size });
  await cargarContadorFotos();
  return fotoCount;
}

// Trae la lista de fotos de UNA casilla puntual (conjunto+mes+tarea+repetición) desde Supabase,
// con una URL firmada válida por 1 hora (el bucket es privado, no hay links directos permanentes).
async function listarFotosSupabase(conjunto, mes, tareaIdx, slotIdx) {
  const carpeta = `${carpetaFotosConjunto(conjunto)}/${mes}`;
  const prefijoArchivo = `${tareaIdx}_${slotIdx}_`;
  const { data, error } = await SB.storage.from(SUPABASE_FOTOS_BUCKET).list(carpeta, { search: prefijoArchivo });
  if (error || !data) {
    if (error) console.error('Error listando fotos en Supabase Storage', error.message);
    return [];
  }
  const propias = data.filter(f => f.name.startsWith(prefijoArchivo));
  const conUrl = await Promise.all(propias.map(async f => {
    const { data: firmada } = await SB.storage.from(SUPABASE_FOTOS_BUCKET).createSignedUrl(`${carpeta}/${f.name}`, 3600);
    return { nombre: f.name, ts: f.created_at ? new Date(f.created_at).toLocaleString('es-CO') : '', src: firmada ? firmada.signedUrl : null };
  }));
  return conUrl.filter(f => f.src);
}

// Cualquiera que vea la tarea puede abrir y revisar la(s) foto(s) adjuntas. Sin "tiempo real":
// se trae la lista fresca de Supabase cada vez que se abre el visor (recarga simple).
async function verFotoRecurrente(conjunto, mes, tareaIdx) {
  const tarea = DATA.tareasRec[tareaIdx];
  const veces = tarea.veces || 1;
  document.getElementById('ver-foto-titulo').textContent = tarea.n;
  document.getElementById('ver-foto-lista').innerHTML = '<div style="font-size:11px;color:var(--txs);text-align:center;padding:16px">Cargando fotos…</div>';
  openOv('modal-ver-foto');

  let fotos = [];
  for (let s = 0; s < veces; s++) {
    const key = claveFoto(conjunto, mes, tareaIdx, s);
    const remotas = (await listarFotosSupabase(conjunto, mes, tareaIdx, s)).map(f => ({ ...f, slot: s + 1 }));
    // Locales de este navegador que aún no confirman subida — se deduplica por nombre+ts para
    // no mostrar la misma foto 2 veces apenas termina de subir.
    const locales = (FOTOS_LOCAL[key] || [])
      .filter(f => !remotas.some(r => r.ts && f.ts && r.ts === f.ts))
      .map(f => ({ ...f, slot: s + 1, src: f.data }));
    fotos.push(...remotas, ...locales);
  }
  fotos.sort((a, b) => (a.ts < b.ts ? 1 : -1));
  const tieneMarcaFoto = [...Array(veces).keys()].some(s => ensureEstadoSlot(conjunto, mes, tareaIdx, s).hasFoto);

  document.getElementById('ver-foto-lista').innerHTML = fotos.length
    ? fotos.map(f => `
        <div style="margin-bottom:12px">
          <img src="${f.src}" style="width:100%;border-radius:8px;border:1px solid var(--brd)">
          <div style="font-size:9px;color:var(--txs);margin-top:4px">${rotuloFoto(tarea, mes, f.nombre)} · ${f.ts}${(tarea.veces || 1) > 1 ? ` · Repetición ${f.slot}` : ''}${f.data ? ' · ⏳ subiendo…' : ''}</div>
        </div>`).join('')
    : `<div style="font-size:11px;color:var(--txs);text-align:center;padding:16px">Sin fotos para esta tarea.${tieneMarcaFoto ? '<br><br>⚠️ La casilla figura con foto, pero la imagen no está en el servidor — la subida no se completó. Hay que volver a adjuntarla con 📷.' : ''}</div>`;
}

// "Soporte de pago" en vez del nombre del archivo, cuando la tarea pide fotos con nombre
function rotuloFoto(tarea, mes, archivo) {
  const m = /_(\d+)\.jpg$/.exec(archivo || '');
  const nombre = m && reglasNuevasActivas(mes) ? nombreFotoRequerida(tarea, parseInt(m[1], 10)) : '';
  return nombre ? `<strong>${escHtml(nombre)}</strong>` : archivo;
}

function abrirComentariosRecurrente(conjunto, tareaIdx) {
  const tarea = DATA.tareasRec[tareaIdx];
  const comentarios = ensureRecComs(conjunto, tareaIdx);
  const modal = document.getElementById('modal-com-recurrente');
  if (!modal) return;
  modal.dataset.conjunto = conjunto;
  modal.dataset.tareaIdx = tareaIdx;
  document.getElementById('com-rec-titulo').textContent = tarea.n;
  document.getElementById('com-rec-lista').innerHTML = comentarios.length
    ? comentarios.map(c => `<div style="font-size:10px;padding:5px 0;border-bottom:.5px solid var(--brd)">${c}</div>`).join('')
    : '<div style="font-size:10px;color:var(--txs)">Sin comentarios aún</div>';
  document.getElementById('com-rec-input').value = '';
  openOv('modal-com-recurrente');
}

function enviarComentarioRecurrente() {
  const modal = document.getElementById('modal-com-recurrente');
  const conjunto = modal.dataset.conjunto;
  const tareaIdx = parseInt(modal.dataset.tareaIdx, 10);
  const texto = document.getElementById('com-rec-input').value.trim();
  if (!texto) return;
  const usuario = usuarioActual();
  const comentarios = ensureRecComs(conjunto, tareaIdx);
  comentarios.push(`${texto} - ${usuario ? usuario.n : '—'} ${fechaCortaCol()}`);
  programarGuardadoComentariosRecurrente(conjunto, tareaIdx); // guardado individual: solo esta tarea, ninguna otra se toca
  abrirComentariosRecurrente(conjunto, tareaIdx);
  renderRecurrentes();
}
