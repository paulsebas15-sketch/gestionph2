// eventuales.js — CRUD tareas eventuales, estados, filtros, semáforo, multi-conjunto
// GestiónPH v2.0
// Depende de: config.js, datos.js, ui.js

const PAGINA_TAMANO = 50;
let PAGINA_ACTUAL_EVE = 1;

// Vigencias posibles según semáforo, para el chip de filtro "Vigencia"
const VIGENCIAS = [
  { key: 'vigente', label: 'Vigente', icono: '🟢' },
  { key: 'proxima', label: 'Próx. a vencer', icono: '🟠' },
  { key: 'vencida', label: 'Vencida', icono: '🔴' }
];
const ICONO_A_VIGENCIA = { '🟢': 'vigente', '🟠': 'proxima', '🔴': 'vencida' };

// El selector de conjunto del header también filtra Eventuales (igual que Recurrentes/
// Evaluación): si hay un conjunto específico elegido (no "Todos"), la tabla se limita a ese
// conjunto — esto es lo que arregla que un delegado con 2+ conjuntos no pudiera aislar uno
// solo, y que el selector "no hiciera nada" en Eventuales.
function eventualesVisiblesBase() {
  let lista = DATA.tareasEve.filter(t => esStaff() || puedeVerConjunto(t.conj));
  if (CONJUNTO_SELECCIONADO && CONJUNTO_SELECCIONADO !== 'Todos') {
    lista = lista.filter(t => t.conj === CONJUNTO_SELECCIONADO);
  }
  // Más nueva a más vieja, siempre (también con el filtro de conjunto aplicado) — por creadoEn;
  // si dos tareas no tienen ese timestamp (migradas de v1.0), se desempata por id (T-XXX mayor = más nueva)
  return [...lista].sort((a, b) => {
    const diff = (b.creadoEn || 0) - (a.creadoEn || 0);
    return diff !== 0 ? diff : (b.id || '').localeCompare(a.id || '');
  });
}

function eventualesFiltradas() {
  let lista = eventualesVisiblesBase();
  const f = FILTROS_EVENTUALES;
  if (f.estados && f.estados.length) lista = lista.filter(t => f.estados.includes(t.est));
  if (f.vigencias && f.vigencias.length) {
    lista = lista.filter(t => {
      const vig = ICONO_A_VIGENCIA[semaforoEve(t).icono];
      return f.vigencias.includes(vig);
    });
  }
  if (f.busqueda) {
    const q = f.busqueda.toLowerCase();
    lista = lista.filter(t => t.n.toLowerCase().includes(q) || t.id.toLowerCase().includes(q));
  }
  return lista;
}

// ─── SNAPSHOT DE LA LISTA VISIBLE ──────────────────────────────
// La lista NO se recalcula en vivo cada vez que cambia el estado de una tarea (para no hacer
// que una fila "desaparezca" de golpe mientras el usuario está revisando varias). Solo se
// vuelve a tomar la foto cuando el usuario cambia un filtro/búsqueda, o reabre la pestaña.
let SNAPSHOT_EVE_IDS = null;

function tomarSnapshotEventuales() {
  SNAPSHOT_EVE_IDS = eventualesFiltradas().map(t => t.id);
}

function listaVisibleEventuales() {
  if (SNAPSHOT_EVE_IDS === null) tomarSnapshotEventuales();
  return SNAPSHOT_EVE_IDS
    .map(id => DATA.tareasEve.find(t => t.id === id))
    .filter(Boolean); // tareas archivadas/eliminadas sí desaparecen (ya no existen)
}

function renderEventuales() {
  const cont = document.getElementById('content-eventuales');
  if (!cont) return;
  cargarFiltrosPersistentes();
  const todas = listaVisibleEventuales();
  const totalPaginas = Math.max(1, Math.ceil(todas.length / PAGINA_TAMANO));
  PAGINA_ACTUAL_EVE = Math.min(PAGINA_ACTUAL_EVE, totalPaginas);
  const inicio = (PAGINA_ACTUAL_EVE - 1) * PAGINA_TAMANO;
  const pagina = todas.slice(inicio, inicio + PAGINA_TAMANO);

  cont.innerHTML = `
    <div class="card" style="margin-bottom:10px">
      <div style="font-size:9px;color:var(--txs);font-weight:600;margin-bottom:6px">Estado:</div>
      <div class="chip-row">${ESTADOS_EVENTUAL.map(e => renderChip('estados', e, badgeEstadoDotColor(e))).join('')}</div>
      <div style="font-size:9px;color:var(--txs);font-weight:600;margin:10px 0 6px">Vigencia:</div>
      <div class="chip-row">${VIGENCIAS.map(v => renderChip('vigencias', v.key, null, `${v.icono} ${v.label}`)).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center">
        <input class="form-input" style="width:200px;font-size:10px;padding:5px 8px" placeholder="🔍 Buscar tarea…" value="${FILTROS_EVENTUALES.busqueda || ''}" oninput="setBusquedaEve(this.value)">
        ${(FILTROS_EVENTUALES.estados.length || FILTROS_EVENTUALES.vigencias.length || FILTROS_EVENTUALES.busqueda) ? '<button class="btn btn-g btn-sm" onclick="limpiarFiltrosEve()">✕ Limpiar filtros</button>' : ''}
        <button class="btn btn-v btn-sm" style="margin-left:auto" onclick="abrirNuevaEventual()">➕ Nueva tarea</button>
      </div>
    </div>
    <div class="card" style="padding:0;overflow:hidden">
      <table class="tbl">
        <thead><tr><th>ID</th><th>Nombre</th><th>Tipo</th><th>Conjunto</th><th>Encargado</th><th>Prioridad</th><th>Estado</th><th>Vence</th><th></th></tr></thead>
        <tbody>${pagina.map(renderFilaEventual).join('')}</tbody>
      </table>
      ${!pagina.length ? '<div style="text-align:center;padding:16px;font-size:11px;color:var(--txs)">Sin tareas que coincidan con los filtros</div>' : ''}
    </div>
    <div class="pag-wrap">
      <button class="pag-btn" ${PAGINA_ACTUAL_EVE <= 1 ? 'disabled' : ''} onclick="cambiarPaginaEve(-1)">← Anterior</button>
      <span>Mostrando ${pagina.length} de ${todas.length} tareas (pág. ${PAGINA_ACTUAL_EVE}/${totalPaginas})</span>
      <button class="pag-btn" ${PAGINA_ACTUAL_EVE >= totalPaginas ? 'disabled' : ''} onclick="cambiarPaginaEve(1)">Siguiente →</button>
    </div>
  `;
}

function badgeEstadoDotColor(estado) {
  const colores = {
    'Nuevo': '#1a6080', 'En proceso': '#856404', 'Pausado': '#721c24',
    'Pendiente aprobación': '#4a235a', 'Finalizado': '#155724',
    'Aprobado': '#0d5c2e', 'Suspendido': '#721c24'
  };
  return colores[estado] || 'var(--txs)';
}

function renderChip(grupo, valor, colorPunto, etiqueta) {
  const activo = FILTROS_EVENTUALES[grupo].includes(valor);
  return `
    <button class="chip ${activo ? 'chip-activo' : ''}" onclick="toggleFiltroEve('${grupo}','${valor}')">
      ${colorPunto ? `<span class="chip-dot" style="background:${colorPunto}"></span>` : ''}${etiqueta || valor}
    </button>
  `;
}

function toggleFiltroEve(grupo, valor) {
  const lista = FILTROS_EVENTUALES[grupo];
  const idx = lista.indexOf(valor);
  if (idx >= 0) lista.splice(idx, 1); else lista.push(valor);
  PAGINA_ACTUAL_EVE = 1;
  guardarFiltrosPersistentes();
  tomarSnapshotEventuales(); // cambiar filtro SÍ actualiza la lista visible
  renderEventuales();
}

function setBusquedaEve(valor) {
  FILTROS_EVENTUALES.busqueda = valor;
  PAGINA_ACTUAL_EVE = 1;
  guardarFiltrosPersistentes();
  tomarSnapshotEventuales();
  renderEventuales();
}

function limpiarFiltrosEve() {
  FILTROS_EVENTUALES.estados = [];
  FILTROS_EVENTUALES.vigencias = [];
  FILTROS_EVENTUALES.busqueda = '';
  PAGINA_ACTUAL_EVE = 1;
  guardarFiltrosPersistentes();
  tomarSnapshotEventuales();
  renderEventuales();
}

function cambiarPaginaEve(delta) {
  PAGINA_ACTUAL_EVE += delta;
  renderEventuales();
}

function renderFilaEventual(t) {
  return `
    <tr onclick="abrirDetalleEventual('${t.id}')" style="cursor:pointer">
      <td style="font-size:10px;color:var(--txs)">${t.id}</td>
      <td style="font-size:11px;font-weight:500">${t.n}</td>
      <td style="font-size:9px;color:var(--txs)">${t.tipo}</td>
      <td style="font-size:10px">${t.conj}</td>
      <td style="font-size:10px">${t.enc}</td>
      <td>${prioridadEveHtml(t)}</td>
      <td>${badgeEstadoHtml(t.est)}</td>
      <td style="font-size:10px">${venceEve(t)}</td>
      <td>${semaforoEveHtml(t)}</td>
    </tr>
  `;
}

// Oculta prioridad y vencimiento en el formulario (prefijo 'nueva-eve' o 'editar-eve') cuando el
// tipo elegido no tiene plazo
function actualizarCamposPlazo(prefijo) {
  const sinPlazo = esTipoSinPlazo(document.getElementById(`${prefijo}-tipo`).value);
  document.getElementById(`${prefijo}-prioridad-wrap`).classList.toggle('oculto', sinPlazo);
  document.getElementById(`${prefijo}-fecha-wrap`).classList.toggle('oculto', sinPlazo);
}

// ─── CREACIÓN (multi-conjunto) ────────────────────────────────
function abrirNuevaEventual() {
  const cont = document.getElementById('multi-conjunto-checks');
  const conjuntosDisponibles = esStaff() ? todosLosConjuntos().map(c => c.n) : conjuntosVisibles(usuarioActual());
  // BUG corregido: antes, para un delegado con 2+ conjuntos, TODOS quedaban marcados y
  // deshabilitados — no podía desmarcar el que no quería, así que cualquier tarea se creaba
  // en ambos conjuntos sin querer. Ahora quedan pre-marcados (comodidad) pero editables.
  // Si solo tiene un conjunto, ese sí se deja fijo (no tiene sentido desmarcar el único).
  const soloUno = conjuntosDisponibles.length === 1;
  // Si el header tiene un conjunto específico elegido, solo ese queda pre-marcado (evita crear
  // sin querer la misma tarea en conjuntos que no tocaba) — con "Todos" se deja el comportamiento
  // de siempre (todos marcados, editables)
  const filtroEspecifico = CONJUNTO_SELECCIONADO && CONJUNTO_SELECCIONADO !== 'Todos';
  if (cont) {
    cont.innerHTML = conjuntosDisponibles.map((n, i) => {
      const marcado = filtroEspecifico ? n === CONJUNTO_SELECCIONADO : true;
      return `
      <label style="font-size:10px;background:white;padding:4px 8px;border-radius:6px;border:1px solid var(--brd);cursor:pointer">
        <input type="checkbox" value="${n}" ${marcado ? 'checked' : ''} ${(!esStaff() && soloUno) ? 'disabled' : ''} onchange="actualizarEncargadosPorConjunto()"> ${n}
      </label>
    `;
    }).join('');
  }
  document.getElementById('nueva-eve-fecha').value = sugerirFechaVencimiento('Media');
  document.getElementById('nueva-eve-prioridad').onchange = (e) => {
    document.getElementById('nueva-eve-fecha').value = sugerirFechaVencimiento(e.target.value);
  };
  actualizarCamposPlazo('nueva-eve');
  actualizarEncargadosPorConjunto();
  openOv('modal-nueva-eve');
}

// Un selector de encargado independiente por cada conjunto marcado: por defecto el delegado de
// ESE conjunto, así que al crear en varios conjuntos con delegados distintos, cada copia queda
// con su encargado correcto sin elegirlo uno por uno. Solo Staff ve el selector, y solo puede
// cambiarlo al usuario que inició sesión (no al resto del equipo) — un delegado nunca ve este
// bloque, su tarea siempre queda a su propio nombre.
function actualizarEncargadosPorConjunto() {
  const wrap = document.getElementById('encargado-por-conjunto');
  if (!wrap) return;
  const usuario = usuarioActual();
  if (!esStaff()) {
    wrap.innerHTML = `<div style="font-size:10px;color:var(--txs)">${usuario ? usuario.n : ''} (tú)</div>`;
    return;
  }
  const marcados = [...document.querySelectorAll('#multi-conjunto-checks input:checked')].map(i => i.value);
  if (!marcados.length) { wrap.innerHTML = '<div style="font-size:10px;color:var(--txs)">Selecciona al menos un conjunto</div>'; return; }
  wrap.innerHTML = marcados.map(n => {
    const c = conjuntoPorNombre(n);
    const delegado = c && c.del && c.del !== '—' ? c.del : null;
    const opciones = [...new Set([delegado, usuario ? usuario.n : null].filter(Boolean))];
    return `
      <div style="display:flex;align-items:center;gap:6px">
        <span style="min-width:120px;font-size:10px;color:var(--txs)">${n}:</span>
        <select class="form-input" style="padding:4px 6px;font-size:10px" data-conjunto-encargado="${n}">
          ${opciones.map(o => `<option>${o}</option>`).join('')}
        </select>
      </div>`;
  }).join('');
}

let _creandoEventual = false; // evita doble clic mientras se piden las referencias al servidor

async function crearTareaEventual() {
  if (_creandoEventual) return;
  const conjuntosSeleccionados = [...document.querySelectorAll('#multi-conjunto-checks input:checked')].map(i => i.value);
  const nombre = document.getElementById('nueva-eve-nombre').value.trim();
  const desc = document.getElementById('nueva-eve-desc').value.trim();
  const tipo = document.getElementById('nueva-eve-tipo').value;
  const prioridad = document.getElementById('nueva-eve-prioridad').value;
  const fechaIso = document.getElementById('nueva-eve-fecha').value;

  if (!conjuntosSeleccionados.length) { toast('Selecciona al menos un conjunto'); return; }
  if (!nombre) { toast('El nombre de la tarea es obligatorio'); return; }
  if (!desc) { toast('La descripción es obligatoria'); return; }

  const sinPlazo = esTipoSinPlazo(tipo);
  const vence = sinPlazo ? null : isoAFechaConAnio(fechaIso);
  const reg = fechaCortaCol();
  const usuario = usuarioActual();

  // La referencia (MOK-001…) la entrega la base de datos, una por conjunto. Si falla para alguno
  // (sin conexión, conjunto sin código), ese conjunto no se crea y se avisa el motivo real.
  _creandoEventual = true;
  toast('⏳ Creando tarea…');
  const idsCreados = [];
  const fallidos = [];
  for (const conj of conjuntosSeleccionados) {
    const pedido = await pedirIdEventual(conj);
    if (pedido.error) { fallidos.push(`${conj}: ${pedido.error}`); continue; }
    const id = pedido.id;
    let encargado;
    if (esStaff()) {
      const sel = document.querySelector(`#encargado-por-conjunto select[data-conjunto-encargado="${conj}"]`);
      const c = conjuntoPorNombre(conj);
      encargado = sel ? sel.value : ((c && c.del && c.del !== '—') ? c.del : (usuario ? usuario.n : ''));
    } else {
      encargado = usuario ? usuario.n : '';
    }
    DATA.tareasEve.push({
      id, n: nombre, obs: desc, tipo, conj,
      enc: encargado, ra: (usuario ? usuario.n : '').toLowerCase(),
      apr: usuario ? usuario.n : '',
      pri: sinPlazo ? null : prioridad, est: 'Nuevo', estUpdAt: Date.now(), creadoEn: Date.now(),
      reg, vence, coms: []
    });
    idsCreados.push(id);
  }

  // Guardado individual: solo estas tareas nuevas, ninguna otra se toca. Si alguna no queda
  // guardada en el servidor, se saca de la lista local para no mostrar algo que no existe.
  const resultados = await Promise.all(idsCreados.map(id => crearTareaEventualEnSupabase(id)));
  const guardados = idsCreados.filter((id, i) => resultados[i]);
  idsCreados.filter((id, i) => !resultados[i]).forEach(id => {
    const t = DATA.tareasEve.find(x => x.id === id);
    fallidos.push(`${t ? t.conj : id}: no se guardó en el servidor`);
    DATA.tareasEve = DATA.tareasEve.filter(x => x.id !== id);
  });
  _creandoEventual = false;

  guardarLocal();
  if (guardados.length) {
    clearForm('form-nueva-eve');
    closeOv('modal-nueva-eve');
  }
  tomarSnapshotEventuales(); // tarea nueva sí debe aparecer de inmediato
  renderEventuales();
  updBadge();
  if (fallidos.length) {
    // El formulario queda abierto (si nada se creó) para reintentar sin volver a escribir todo
    toast(`${guardados.length ? `✓ Creada: ${guardados.join(', ')}. ` : ''}⚠️ No se creó en: ${fallidos.join(' · ')}`, 9000);
  } else {
    toast(`✓ Tarea creada: ${guardados.join(', ')}`);
  }
}

// ─── DETALLE / CAMBIO DE ESTADO ───────────────────────────────
function abrirDetalleEventual(id) {
  const t = DATA.tareasEve.find(t => t.id === id);
  if (!t) return;
  const modal = document.getElementById('modal-detalle-eve');
  modal.dataset.id = id;
  document.getElementById('detalle-eve-nombre').textContent = t.n;
  document.getElementById('detalle-eve-meta').textContent = `${t.id} · ${t.conj} · ${t.enc}`;
  document.getElementById('detalle-eve-prioridad').outerHTML = prioridadEveHtml(t).replace('<span', '<span id="detalle-eve-prioridad"');
  document.getElementById('detalle-eve-estado').outerHTML = badgeEstadoHtml(t.est).replace('<span', '<span id="detalle-eve-estado"');
  document.getElementById('detalle-eve-tipo').textContent = t.tipo;
  document.getElementById('detalle-eve-sem').innerHTML = esTipoSinPlazo(t.tipo) ? 'No vence' : semaforoEveHtml(t) + ` Vence ${venceEve(t)}`;
  document.getElementById('detalle-eve-obs').textContent = t.obs;
  document.getElementById('detalle-eve-fechas').textContent = `Creada: ${t.reg} · Vence: ${venceEve(t)} · Aprobador: ${t.apr || '–'}`;
  document.getElementById('detalle-eve-coms').innerHTML = (t.coms || []).length
    ? t.coms.map(c => `<div style="font-size:10px;padding:5px 0;border-bottom:.5px solid var(--brd)">${c}</div>`).join('')
    : '<div style="font-size:10px;color:var(--txs)">Sin comentarios</div>';
  document.getElementById('detalle-eve-com-input').value = '';
  renderBotonesEstadoDetalle(t);
  // Staff edita siempre; un delegado (que solo ve tareas de su conjunto) puede editar
  // título/descripción mientras la tarea no llegó a un estado final (Aprobado/Suspendido)
  const puedeEditar = esStaff() || !ESTADOS_FINALES.includes(t.est);
  document.getElementById('detalle-eve-btn-editar').classList.toggle('oculto', !puedeEditar);
  openOv('modal-detalle-eve');
}

// ─── EDICIÓN ───────────────────────────────────────────────────
// Staff: todos los campos, en cualquier momento. Delegado: solo título/descripción, y solo
// mientras la tarea no esté Aprobada/Suspendida (regla ya aplicada al mostrar el botón).
function abrirEditarEventual() {
  const id = document.getElementById('modal-detalle-eve').dataset.id;
  const t = DATA.tareasEve.find(t => t.id === id);
  if (!t) return;
  document.getElementById('editar-eve-id').value = t.id;
  document.getElementById('editar-eve-nombre').value = t.n;
  document.getElementById('editar-eve-desc').value = t.obs;
  document.getElementById('editar-eve-avanzado').classList.toggle('oculto', !esStaff());
  if (esStaff()) {
    // Si la tarea trae un tipo viejo que no está en la lista (ej. "Proyecto Asamblea"), se agrega
    // como opción: antes el select caía en "Mantenimiento" y al guardar le cambiaba el tipo.
    const tipos = !t.tipo || TIPOS_EVENTUAL.includes(t.tipo) ? TIPOS_EVENTUAL : [t.tipo, ...TIPOS_EVENTUAL];
    document.getElementById('editar-eve-tipo').innerHTML = tipos.map(tp => `<option ${tp === t.tipo ? 'selected' : ''}>${tp}</option>`).join('');
    document.getElementById('editar-eve-prioridad').innerHTML = PRIORIDADES.map(p => `<option ${p === (t.pri || 'Media') ? 'selected' : ''}>${p}</option>`).join('');
    document.getElementById('editar-eve-conjunto').innerHTML = todosLosConjuntos().map(c => `<option ${c.n === t.conj ? 'selected' : ''}>${c.n}</option>`).join('');
    document.getElementById('editar-eve-encargado').innerHTML = DATA.usuarios.filter(u => usuarioEstaActivo(u) || u.n === t.enc).map(u => `<option ${u.n === t.enc ? 'selected' : ''}>${u.n}</option>`).join('');
    // Una tarea sin plazo no trae fecha: se sugiere una por si la pasan a un tipo que sí vence
    document.getElementById('editar-eve-fecha').value = (esTipoSinPlazo(t.tipo) && !t.vence) ? sugerirFechaVencimiento('Media') : valorInputFecha(fechaVenceTarea(t));
    actualizarCamposPlazo('editar-eve');
  }
  closeOv('modal-detalle-eve');
  openOv('modal-editar-eve');
}

function guardarEdicionEventual() {
  const id = document.getElementById('editar-eve-id').value;
  const t = DATA.tareasEve.find(t => t.id === id);
  if (!t) return;
  const nombre = document.getElementById('editar-eve-nombre').value.trim();
  const desc = document.getElementById('editar-eve-desc').value.trim();
  if (!nombre) { toast('El nombre de la tarea es obligatorio'); return; }
  if (!desc) { toast('La descripción es obligatoria'); return; }
  if (!esStaff() && ESTADOS_FINALES.includes(t.est)) { toast('Esta tarea ya no se puede editar'); return; }

  t.n = nombre;
  t.obs = desc;
  if (esStaff()) {
    t.tipo = document.getElementById('editar-eve-tipo').value;
    t.conj = document.getElementById('editar-eve-conjunto').value;
    t.enc = document.getElementById('editar-eve-encargado').value;
    if (!esTipoSinPlazo(t.tipo)) {
      t.pri = document.getElementById('editar-eve-prioridad').value;
      t.vence = isoAFechaConAnio(document.getElementById('editar-eve-fecha').value);
    }
  }

  guardarLocal();
  programarGuardadoEventual(id); // guardado individual: solo esta tarea, ninguna otra se toca
  closeOv('modal-editar-eve');
  tomarSnapshotEventuales();
  renderEventuales();
  toast('✓ Tarea actualizada');
}

function renderBotonesEstadoDetalle(t) {
  const cont = document.getElementById('detalle-eve-acciones');
  const puedeAdmin = esStaff();
  const esCreador = t.ra === (usuarioActual() ? usuarioActual().n.toLowerCase() : '');
  const opciones = puedeAdmin
    ? ['Nuevo', 'En proceso', 'Pausado', 'Finalizado', 'Aprobado', 'Suspendido']
    : ['Nuevo', 'En proceso', 'Pausado', 'Finalizado'];
  cont.innerHTML = opciones.map(e => `
    <button class="btn btn-sm ${e === t.est ? '' : ''}" style="background:${estiloBotonEstado(e, t.est)}" onclick="cambiarEstadoEventual('${t.id}','${e}')">${e === t.est ? '● ' : ''}${e}</button>
  `).join('');
}

function estiloBotonEstado(estado, actual) {
  const colores = {
    'Nuevo': '#e8f4f8;color:#1a6080',
    'En proceso': '#fef3cd;color:#856404',
    'Pausado': '#f8d7da;color:#721c24',
    'Finalizado': '#d4edda;color:#155724',
    'Aprobado': '#cce5d4;color:#0d5c2e',
    'Suspendido': '#f8d7da;color:#721c24'
  };
  return colores[estado] || '';
}

// El estado cambia, pero la lista visible de Eventuales NO se recalcula aquí a propósito:
// renderEventuales() usa el snapshot ya tomado, así la fila no desaparece de golpe mientras
// se sigue trabajando. Solo se re-toma la foto al cambiar un filtro o reabrir la pestaña.
// Cambiar estado exige un comentario explicando el cambio (regla del usuario) — sin comentario
// no se aplica el cambio. Se usa prompt() nativo del navegador como ventana emergente simple.
function cambiarEstadoEventual(id, nuevoEstado) {
  const t = DATA.tareasEve.find(t => t.id === id);
  if (!t) return;
  const comentario = prompt(`Comentario obligatorio para cambiar "${t.n}" a "${nuevoEstado}":`);
  if (comentario === null || !comentario.trim()) {
    toast('Cambio de estado cancelado: se requiere un comentario');
    return;
  }
  t.est = nuevoEstado;
  t.estUpdAt = Date.now();
  // Estas fechas se capturan una sola vez (la primera vez que la tarea llega a ese estado) y
  // nunca se sobreescriben, a diferencia de estUpdAt — permiten medir tiempos de gestión
  if (nuevoEstado === 'En proceso' && !t.enProcesoEn) t.enProcesoEn = Date.now();
  if (nuevoEstado === 'Finalizado' && !t.finalizadoEn) t.finalizadoEn = Date.now();
  if (nuevoEstado === 'Aprobado' && !t.aprobadoEn) t.aprobadoEn = Date.now();

  const usuario = usuarioActual();
  t.coms = t.coms || [];
  t.coms.push(`${comentario.trim()} - ${usuario ? usuario.n : '—'} ${fechaCortaCol()}`);

  programarGuardadoEventual(id); // guardado individual: solo esta tarea, ninguna otra se toca
  abrirDetalleEventual(id);
  renderEventuales();
  updBadge();
  toast(`Estado actualizado: ${nuevoEstado}`);
}

function enviarComentarioEventual() {
  const modal = document.getElementById('modal-detalle-eve');
  const id = modal.dataset.id;
  const t = DATA.tareasEve.find(t => t.id === id);
  const texto = document.getElementById('detalle-eve-com-input').value.trim();
  if (!t || !texto) return;
  const usuario = usuarioActual();
  t.coms = t.coms || [];
  t.coms.push(`${texto} - ${usuario ? usuario.n : '—'} ${fechaCortaCol()}`);
  programarGuardadoEventual(id); // guardado individual: solo esta tarea, ninguna otra se toca
  abrirDetalleEventual(id);
}

// Eliminar tarea (solo admin) — se borra de verdad en Supabase (antes solo desaparecía
// localmente para quien la borraba, ver hallazgo de sincronización: eliminarEventual no tenía
// ningún botón conectado en la interfaz todavía, no afectaba a nadie en producción)
function eliminarEventual(id) {
  DATA.tareasEve = DATA.tareasEve.filter(t => t.id !== id);
  guardarLocal();
  eliminarEventualEnSupabase(id);
  tomarSnapshotEventuales();
  renderEventuales();
  updBadge();
}
