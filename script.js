/* ═══════════════════════════════════════════════════════════════
   CATÁLOGO DE PRECIOS — DISTRIBUIDORA CÁRNICA
   script.js
   ═══════════════════════════════════════════════════════════════ */

/* ══════════════════════════════════════════════
   ✏️  CONFIGURACIÓN PRINCIPAL
   Solo necesitas cambiar estas variables para
   conectar tu Google Sheet y personalizar la app.
   ══════════════════════════════════════════════ */
const CONFIG = {

  /**
   * ID de tu Google Sheet
   * Lo encuentras en la URL de tu hoja:
   * https://docs.google.com/spreadsheets/d/ → AQUÍ ESTÁ EL ID ← /edit
   *
   * ⚠️ IMPORTANTE: La hoja debe estar publicada como CSV
   * (Ver instrucciones al final de este archivo)
   */
  SHEET_ID: "TU_ID_AQUI",

  /**
   * Número de la pestaña (GID)
   * La primera pestaña siempre es 0.
   * Si usas otra pestaña, cámbalo aquí.
   */
  SHEET_GID: "0",

  /**
   * Nombre de tu empresa (aparece en el título del navegador)
   */
  EMPRESA: "Distribuidora Cárnica",

  /**
   * Número de WhatsApp para el botón flotante
   * Formato: código de país + número sin espacios ni +
   * Ejemplo Colombia: 573001234567
   */
  WHATSAPP_NUM: "573001234567",

  /**
   * Mensaje predefinido para WhatsApp
   */
  WHATSAPP_MSG: "Hola, quiero hacer un pedido",

  /**
   * ¿Cuántos minutos esperar antes de refrescar los datos?
   * 0 = no refrescar automáticamente
   */
  REFRESH_MINUTOS: 0,
};

/* ══════════════════════════════════════════════
   COLUMNAS DE LA GOOGLE SHEET
   Orden de las columnas (índice desde 0)
   Cambia los índices si reordenas las columnas.
   ══════════════════════════════════════════════ */
const COLS = {
  CODIGO:            0,
  PRODUCTO:          1,
  CATEGORIA:         2,
  PRESENTACION:      3,
  PRECIO:            4,
  UNIDAD:            5,
  DISPONIBLE:        6,
  PROMOCION:         7,
  OBSERVACION:       8,
  FECHA_ACTUALIZACION: 9,
};

/* ══════════════════════════════════════════════
   ESTADO DE LA APLICACIÓN
   ══════════════════════════════════════════════ */
let appState = {
  productos: [],        // Lista completa cargada
  categorias: [],       // Categorías únicas
  filtroActivo: "todos",
  textoBusqueda: "",
  cargando: false,
};

/* ══════════════════════════════════════════════
   REFERENCIAS AL DOM
   ══════════════════════════════════════════════ */
const DOM = {
  grilla:              () => document.getElementById("grilla"),
  filtrosCategorias:   () => document.getElementById("filtrosCategorias"),
  buscador:            () => document.getElementById("buscador"),
  limpiarBusqueda:     () => document.getElementById("limpiarBusqueda"),
  fechaActualizacion:  () => document.getElementById("fechaActualizacion"),
  contadorResultados:  () => document.getElementById("contadorResultados"),
  textoContador:       () => document.getElementById("textoContador"),
  estadoCargando:      () => document.getElementById("estadoCargando"),
  estadoError:         () => document.getElementById("estadoError"),
  estadoSinResultados: () => document.getElementById("estadoSinResultados"),
  estadoVacio:         () => document.getElementById("estadoVacio"),
  mensajeError:        () => document.getElementById("mensajeError"),
  btnReintentar:       () => document.getElementById("btnReintentar"),
  btnLimpiarFiltros:   () => document.getElementById("btnLimpiarFiltros"),
};

/* ══════════════════════════════════════════════
   PUNTO DE ENTRADA
   ══════════════════════════════════════════════ */
document.addEventListener("DOMContentLoaded", () => {
  actualizarBotonesWhatsApp();
  cargarDatos();
  configurarEventos();

  // Refresco automático si está configurado
  if (CONFIG.REFRESH_MINUTOS > 0) {
    setInterval(cargarDatos, CONFIG.REFRESH_MINUTOS * 60 * 1000);
  }
});

/* ══════════════════════════════════════════════
   CARGA DE DATOS DESDE GOOGLE SHEETS (CSV)
   ══════════════════════════════════════════════ */

/**
 * Construye la URL de exportación CSV desde Google Sheets.
 * No necesitas hacer nada especial: la URL es pública cuando
 * publicas la hoja con "Publicar en la web" > CSV.
 */
function buildSheetURL() {
  return (
    `https://docs.google.com/spreadsheets/d/${CONFIG.SHEET_ID}` +
    `/export?format=csv&gid=${CONFIG.SHEET_GID}`
  );
}

/**
 * Descarga los datos de la Sheet y los procesa.
 */
async function cargarDatos() {
  if (appState.cargando) return;

  // Validación básica del ID
  if (!CONFIG.SHEET_ID || CONFIG.SHEET_ID === "TU_ID_AQUI") {
    mostrarEstado("error");
    DOM.mensajeError().textContent =
      "⚙️ Falta configurar el ID de la Google Sheet. " +
      "Abre script.js y reemplaza TU_ID_AQUI con el ID de tu hoja.";
    return;
  }

  appState.cargando = true;
  mostrarEstado("cargando");

  try {
    const url = buildSheetURL();

    // Cache-bust para forzar datos frescos en cada carga
    const urlFresh = `${url}&t=${Date.now()}`;

    const respuesta = await fetch(urlFresh);

    if (!respuesta.ok) {
      throw new Error(`HTTP ${respuesta.status}: ${respuesta.statusText}`);
    }

    const texto = await respuesta.text();

    if (!texto || texto.trim().length === 0) {
      throw new Error("La hoja está vacía o no devolvió datos.");
    }

    const filas = parsearCSV(texto);

    // La primera fila son los encabezados → la saltamos (slice(1))
    const datos = filas.slice(1).filter(fila => fila.some(celda => celda.trim() !== ""));

    if (datos.length === 0) {
      mostrarEstado("vacio");
      return;
    }

    appState.productos = datos.map(parsearProducto);
    appState.categorias = extraerCategorias(appState.productos);

    renderizarFiltros();
    renderizarProductos();
    actualizarFechaDisplay();
    mostrarEstado("datos");

  } catch (error) {
    console.error("[CatálogoCárnico] Error al cargar datos:", error);
    mostrarEstado("error");
    DOM.mensajeError().textContent = mensajeErrorLegible(error);
  } finally {
    appState.cargando = false;
  }
}

/* ══════════════════════════════════════════════
   PARSEO DE CSV
   ══════════════════════════════════════════════ */

/**
 * Convierte texto CSV en array de arrays.
 * Maneja campos con comillas y comas dentro de valores.
 */
function parsearCSV(texto) {
  const filas = [];
  const lineas = texto.split(/\r?\n/);

  for (const linea of lineas) {
    if (linea.trim() === "") continue;
    filas.push(parsearLineaCSV(linea));
  }

  return filas;
}

function parsearLineaCSV(linea) {
  const celdas = [];
  let celda = "";
  let dentroComillas = false;

  for (let i = 0; i < linea.length; i++) {
    const char = linea[i];

    if (char === '"') {
      if (dentroComillas && linea[i + 1] === '"') {
        // Comilla escapada ""
        celda += '"';
        i++;
      } else {
        dentroComillas = !dentroComillas;
      }
    } else if (char === "," && !dentroComillas) {
      celdas.push(celda.trim());
      celda = "";
    } else {
      celda += char;
    }
  }

  celdas.push(celda.trim());
  return celdas;
}

/* ══════════════════════════════════════════════
   TRANSFORMACIÓN DE DATOS
   ══════════════════════════════════════════════ */

/**
 * Convierte una fila CSV en un objeto de producto tipado.
 * Maneja celdas vacías con valores por defecto seguros.
 */
function parsearProducto(fila) {
  const get = (idx) => (fila[idx] || "").toString().trim();

  return {
    codigo:            get(COLS.CODIGO),
    producto:          get(COLS.PRODUCTO)     || "Sin nombre",
    categoria:         get(COLS.CATEGORIA)    || "Otros",
    presentacion:      get(COLS.PRESENTACION),
    precio:            parsearPrecio(get(COLS.PRECIO)),
    unidad:            get(COLS.UNIDAD),
    disponible:        parsearBooleano(get(COLS.DISPONIBLE), true),
    promocion:         parsearBooleano(get(COLS.PROMOCION), false),
    observacion:       get(COLS.OBSERVACION),
    fechaActualizacion: get(COLS.FECHA_ACTUALIZACION),
  };
}

/**
 * Convierte texto a número de precio.
 * Acepta: "15000", "15.000", "15,000", "$15000", "15.000,00"
 * Retorna null si no es un número válido.
 */
function parsearPrecio(texto) {
  if (!texto) return null;

  // Quitar símbolo de moneda y espacios
  let limpio = texto.replace(/[$\s]/g, "");

  // Detectar si usa punto como separador de miles (ej: "15.000")
  // vs punto decimal (ej: "15.50")
  // Regla: si tiene punto y los dígitos después son exactamente 3 → separador de miles
  if (/\.\d{3}$/.test(limpio) || /\.\d{3},/.test(limpio)) {
    // Formato europeo/colombiano: 15.000 o 15.000,00
    limpio = limpio.replace(/\./g, "").replace(",", ".");
  } else {
    // Formato con coma como miles: 15,000
    limpio = limpio.replace(/,/g, "");
  }

  const num = parseFloat(limpio);
  return isNaN(num) ? null : num;
}

/**
 * Convierte texto a booleano.
 * Acepta: "SI", "SÍ", "YES", "TRUE", "1" → true
 * Todo lo demás → valorDefault
 */
function parsearBooleano(texto, valorDefault = false) {
  if (!texto) return valorDefault;
  return ["si", "sí", "yes", "true", "1"].includes(texto.toLowerCase());
}

/**
 * Extrae las categorías únicas ordenadas alfabéticamente.
 */
function extraerCategorias(productos) {
  const set = new Set(productos.map(p => p.categoria));
  return Array.from(set).sort((a, b) => a.localeCompare(b, "es"));
}

/* ══════════════════════════════════════════════
   FILTRADO Y BÚSQUEDA
   ══════════════════════════════════════════════ */

/**
 * Aplica los filtros activos y devuelve los productos visibles.
 */
function filtrarProductos() {
  let resultado = [...appState.productos];

  // Filtro por categoría
  if (appState.filtroActivo !== "todos") {
    resultado = resultado.filter(
      p => p.categoria.toLowerCase() === appState.filtroActivo.toLowerCase()
    );
  }

  // Filtro por texto de búsqueda
  if (appState.textoBusqueda) {
    const busqueda = normalizar(appState.textoBusqueda);
    resultado = resultado.filter(p =>
      normalizar(p.producto).includes(busqueda) ||
      normalizar(p.categoria).includes(busqueda) ||
      normalizar(p.presentacion).includes(busqueda) ||
      normalizar(p.codigo).includes(busqueda)
    );
  }

  return resultado;
}

/**
 * Normaliza texto para búsqueda: minúsculas, sin tildes.
 */
function normalizar(texto) {
  return (texto || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, ""); // quita tildes
}

/* ══════════════════════════════════════════════
   RENDERIZADO
   ══════════════════════════════════════════════ */

/**
 * Genera los botones de filtro por categoría.
 */
function renderizarFiltros() {
  const contenedor = DOM.filtrosCategorias();
  contenedor.innerHTML = "";

  // Botón "Todos"
  contenedor.appendChild(crearBotoFiltro("todos", "Todos"));

  // Botón por cada categoría
  appState.categorias.forEach(cat => {
    contenedor.appendChild(crearBotoFiltro(cat, cat));
  });

  // Marcar el activo
  actualizarBotonesActivos();
}

function crearBotoFiltro(valor, etiqueta) {
  const btn = document.createElement("button");
  btn.className = "filter-btn";
  btn.dataset.categoria = valor;
  btn.textContent = etiqueta;
  btn.setAttribute("aria-pressed", valor === appState.filtroActivo ? "true" : "false");
  btn.addEventListener("click", () => {
    appState.filtroActivo = valor;
    actualizarBotonesActivos();
    renderizarProductos();
  });
  return btn;
}

function actualizarBotonesActivos() {
  const botones = DOM.filtrosCategorias().querySelectorAll(".filter-btn");
  botones.forEach(btn => {
    const esActivo = btn.dataset.categoria === appState.filtroActivo;
    btn.classList.toggle("active", esActivo);
    btn.setAttribute("aria-pressed", esActivo ? "true" : "false");
  });
}

/**
 * Renderiza las tarjetas de productos en la grilla.
 */
function renderizarProductos() {
  const grilla = DOM.grilla();
  const productos = filtrarProductos();

  // Limpiar grilla
  grilla.innerHTML = "";

  if (productos.length === 0) {
    mostrarEstado("sinResultados");
    return;
  }

  mostrarEstado("datos");

  // Primero los disponibles, luego los no disponibles
  const ordenados = [
    ...productos.filter(p => p.disponible),
    ...productos.filter(p => !p.disponible),
  ];

  // Crear el fragmento en memoria (más eficiente que insertar uno a uno)
  const fragmento = document.createDocumentFragment();
  ordenados.forEach(producto => {
    fragmento.appendChild(crearTarjeta(producto));
  });

  grilla.appendChild(fragmento);

  // Actualizar contador
  actualizarContador(productos.length);
}

/**
 * Construye la tarjeta DOM de un producto.
 */
function crearTarjeta(p) {
  const article = document.createElement("article");
  article.className = [
    "product-card",
    p.promocion    ? "en-promo"      : "",
    !p.disponible  ? "no-disponible" : "",
  ].filter(Boolean).join(" ");
  article.setAttribute("role", "listitem");

  article.innerHTML = `
    <!-- Fila superior: código y badges -->
    <div class="card-top">
      ${p.codigo ? `<span class="product-code">${escaparHTML(p.codigo)}</span>` : "<span></span>"}
      <div class="badges">
        ${p.promocion   ? '<span class="badge badge-promo">⭐ Promo</span>'          : ""}
        ${!p.disponible ? '<span class="badge badge-no-disponible">No disponible</span>' : ""}
      </div>
    </div>

    <!-- Nombre del producto -->
    <h2 class="product-name">${escaparHTML(p.producto)}</h2>

    <!-- Presentación -->
    ${p.presentacion ? `<p class="product-presentation">${escaparHTML(p.presentacion)}</p>` : ""}

    <hr class="card-divider" />

    <!-- Precio -->
    <div class="product-price-row">
      <span class="product-price">${formatearPrecio(p.precio)}</span>
      ${p.unidad ? `<span class="price-unit">/ ${escaparHTML(p.unidad)}</span>` : ""}
    </div>

    <!-- Categoría -->
    <span class="product-category">${escaparHTML(p.categoria)}</span>

    <!-- Observación (si existe) -->
    ${p.observacion ? `<p class="product-obs">${escaparHTML(p.observacion)}</p>` : ""}
  `;

  return article;
}

/* ══════════════════════════════════════════════
   UTILIDADES DE VISUALIZACIÓN
   ══════════════════════════════════════════════ */

/**
 * Formatea un número como precio en pesos colombianos.
 * Ejemplo: 15000 → "$15.000"
 */
function formatearPrecio(valor) {
  if (valor === null || valor === undefined || isNaN(valor)) {
    return "Consultar";
  }

  return valor.toLocaleString("es-CO", {
    style: "currency",
    currency: "COP",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
}

/**
 * Actualiza el badge de fecha en el header.
 * Usa la fecha más reciente encontrada en los datos.
 */
function actualizarFechaDisplay() {
  const fechas = appState.productos
    .map(p => p.fechaActualizacion)
    .filter(Boolean);

  const badge = DOM.fechaActualizacion();

  if (fechas.length > 0) {
    // Tomamos la última fecha encontrada en la hoja
    const ultimaFecha = fechas[fechas.length - 1];
    badge.innerHTML = `
      <svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.3"/>
        <path d="M8 5v3.5l2 1.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
      </svg>
      Actualizado: ${escaparHTML(ultimaFecha)}
    `;
  } else {
    badge.innerHTML = `
      <svg viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.3"/>
        <path d="M8 5v3.5l2 1.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
      </svg>
      Precios vigentes
    `;
  }
}

/**
 * Actualiza el texto del contador de resultados.
 */
function actualizarContador(total) {
  const contenedor = DOM.contadorResultados();
  const texto = DOM.textoContador();

  if (total === 0) {
    contenedor.hidden = true;
    return;
  }

  const totalGeneral = appState.productos.length;
  const hayFiltro = appState.filtroActivo !== "todos" || appState.textoBusqueda;

  if (hayFiltro && total < totalGeneral) {
    texto.textContent = `Mostrando ${total} de ${totalGeneral} productos`;
  } else {
    texto.textContent = `${total} producto${total !== 1 ? "s" : ""}`;
  }

  contenedor.hidden = false;
}

/* ══════════════════════════════════════════════
   GESTIÓN DE ESTADOS DE LA UI
   ══════════════════════════════════════════════ */

/**
 * Controla qué panel se muestra: cargando / error / datos / etc.
 */
function mostrarEstado(estado) {
  // Ocultar todos los paneles de estado
  DOM.estadoCargando().hidden      = estado !== "cargando";
  DOM.estadoError().hidden         = estado !== "error";
  DOM.estadoSinResultados().hidden = estado !== "sinResultados";
  DOM.estadoVacio().hidden         = estado !== "vacio";

  // Mostrar u ocultar la grilla
  const grilla = DOM.grilla();
  grilla.hidden = !["datos"].includes(estado);

  // El contador se gestiona en actualizarContador()
  if (estado !== "datos") {
    DOM.contadorResultados().hidden = true;
  }
}

/**
 * Genera un mensaje de error amigable según el tipo de falla.
 */
function mensajeErrorLegible(error) {
  const msg = (error.message || "").toLowerCase();

  if (msg.includes("failed to fetch") || msg.includes("network")) {
    return "Sin conexión a internet. Verifica tu red e intenta de nuevo.";
  }
  if (msg.includes("404")) {
    return "No se encontró la hoja. Verifica que el ID sea correcto y que esté publicada.";
  }
  if (msg.includes("403") || msg.includes("401")) {
    return "La hoja no está publicada públicamente. Debe estar en 'Publicar en la web'.";
  }
  if (msg.includes("cors")) {
    return "Error de acceso. Asegúrate de publicar la hoja como CSV (no como enlace de edición).";
  }
  return `Error al conectar: ${error.message}`;
}

/* ══════════════════════════════════════════════
   EVENTOS DE USUARIO
   ══════════════════════════════════════════════ */
function configurarEventos() {

  // ── Búsqueda con debounce ──
  let timeoutBusqueda;
  DOM.buscador().addEventListener("input", (e) => {
    clearTimeout(timeoutBusqueda);
    const valor = e.target.value.trim();
    DOM.limpiarBusqueda().hidden = valor.length === 0;

    timeoutBusqueda = setTimeout(() => {
      appState.textoBusqueda = valor;
      if (appState.productos.length > 0) renderizarProductos();
    }, 250); // Esperar 250ms después de que el usuario deje de escribir
  });

  // ── Limpiar búsqueda ──
  DOM.limpiarBusqueda().addEventListener("click", () => {
    DOM.buscador().value = "";
    DOM.limpiarBusqueda().hidden = true;
    appState.textoBusqueda = "";
    if (appState.productos.length > 0) renderizarProductos();
    DOM.buscador().focus();
  });

  // ── Reintentar carga ──
  DOM.btnReintentar().addEventListener("click", cargarDatos);

  // ── Limpiar filtros ──
  DOM.btnLimpiarFiltros().addEventListener("click", () => {
    appState.filtroActivo = "todos";
    appState.textoBusqueda = "";
    DOM.buscador().value = "";
    DOM.limpiarBusqueda().hidden = true;
    actualizarBotonesActivos();
    renderizarProductos();
  });
}

/* ══════════════════════════════════════════════
   WHATSAPP
   ══════════════════════════════════════════════ */

/**
 * Actualiza el enlace del botón flotante con los datos de CONFIG.
 */
function actualizarBotonesWhatsApp() {
  const numero = CONFIG.WHATSAPP_NUM.replace(/\D/g, ""); // solo dígitos
  const mensaje = encodeURIComponent(CONFIG.WHATSAPP_MSG);
  const url = `https://wa.me/${numero}?text=${mensaje}`;

  document.querySelectorAll(".whatsapp-fab").forEach(el => {
    el.href = url;
  });
}

/* ══════════════════════════════════════════════
   SEGURIDAD: escapar HTML
   ══════════════════════════════════════════════ */

/**
 * Escapa caracteres HTML para evitar inyección de código.
 */
function escaparHTML(texto) {
  if (!texto) return "";
  return String(texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/* ══════════════════════════════════════════════════════════════════
   📋  INSTRUCCIONES PARA CONECTAR CON GOOGLE SHEETS
   ══════════════════════════════════════════════════════════════════

   PASO 1: CREAR LA HOJA DE CÁLCULO
   ─────────────────────────────────
   Crea una Google Sheet con estas columnas EN ESE ORDEN:
   A: codigo      B: producto     C: categoria    D: presentacion
   E: precio      F: unidad       G: disponible   H: promocion
   I: observacion J: fecha_actualizacion

   Ejemplo de fila de datos:
   | COD-001 | Lomo de res | Res | Bandeja x 1kg | 32000 | kg | SI | NO | Corte especial | 15/07/2025 |

   Para el campo "disponible": escribe SI o NO
   Para el campo "promocion":  escribe SI o NO
   Deja la celda vacía si no aplica (se interpreta como NO)

   PASO 2: PUBLICAR LA HOJA
   ─────────────────────────
   1. Abre tu Google Sheet
   2. Menú: Archivo → Compartir → Publicar en la web
   3. En "Enlace", selecciona la pestaña correcta
   4. En el formato, selecciona: "Valores separados por comas (.csv)"
   5. Haz clic en "Publicar" y confirma
   6. Cierra ese diálogo

   PASO 3: COPIAR EL ID DE LA HOJA
   ─────────────────────────────────
   Mira la URL de tu hoja. Luce así:
   https://docs.google.com/spreadsheets/d/  1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms  /edit
                                            ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
                                            Ese es tu SHEET_ID

   PASO 4: PEGAR EL ID EN EL CÓDIGO
   ──────────────────────────────────
   En este archivo (script.js), busca:
       SHEET_ID: "TU_ID_AQUI",
   Y reemplázalo con tu ID real:
       SHEET_ID: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms",

   PASO 5: SUBIR A GITHUB PAGES
   ──────────────────────────────
   1. Crea una cuenta en github.com si no tienes
   2. Crea un repositorio nuevo (ej: "precios-carnes")
   3. Sube los 3 archivos: index.html, styles.css, script.js
      (arrastra los archivos al repositorio desde el navegador)
   4. Ve a Settings → Pages
   5. En "Source" selecciona: Deploy from a branch → main → / (root)
   6. Haz clic en Save
   7. En unos minutos tu sitio estará en:
      https://TU_USUARIO.github.io/precios-carnes

   PASO 6: ACTUALIZAR LOS PRECIOS
   ─────────────────────────────────
   Simplemente edita tu Google Sheet y guarda.
   Los cambios se reflejan en la web en pocos minutos.
   No necesitas tocar el código.

   ══════════════════════════════════════════════════════════════════ */
