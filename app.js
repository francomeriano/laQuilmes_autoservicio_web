// ==========================================
// CONFIGURACIÓN DE LA TIENDA
// ==========================================
const CONFIG_TIENDA = {
  nombre: "LA QUILMES Autoservicio",
  direccionLocal: "Sarmiento 1151",
  whatsappNumero: "5493442419141",
  aliasTransferencia: "laquilmesvi",
  horariosTexto: "Lun a Vie de 8:00 a 13:00 y de 17:30 a 21:00 - Sábado y Domingo de 8:00 a 13:00",
  // Horarios diferenciados por día (0 = Domingo, 1 = Lunes ... 6 = Sábado)
  horariosPorDia: {
    1: [{ inicio: "08:00", fin: "13:00" }, { inicio: "17:30", fin: "21:00" }],
    2: [{ inicio: "08:00", fin: "13:00" }, { inicio: "17:30", fin: "21:00" }],
    3: [{ inicio: "08:00", fin: "13:00" }, { inicio: "17:30", fin: "21:00" }],
    4: [{ inicio: "08:00", fin: "13:00" }, { inicio: "17:30", fin: "21:00" }],
    5: [{ inicio: "08:00", fin: "13:00" }, { inicio: "17:30", fin: "21:00" }],
    6: [{ inicio: "08:30", fin: "13:00" }],
    0: [{ inicio: "08:30", fin: "13:00" }]
  }
};

// ==========================================
// CATÁLOGO DE PRODUCTOS (Google Sheets CSV)
// ==========================================
const GOOGLE_SHEET_CSV_URL =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vSEjzKr-y0lqQso8ndIIuLtGvpZsLBIBvpFzIPfnTWZrRevePb7MdcfLuT5kO5L9ldvM-vyujrKfEZi/pub?gid=0&single=true&output=csv";

const STORAGE_KEY_CARRITO = "la_quilmes_carrito_v1";

let PRODUCTOS = [];

// Convierte links compartidos de Google Drive a enlace directo de imagen
function normalizarUrlImagen(url) {
  const limpia = (url || "").trim();
  if (!limpia) return "";
  const matchDrive = limpia.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([a-zA-Z0-9_-]+)/);
  if (matchDrive && matchDrive[1]) {
    return `https://lh3.googleusercontent.com/d/${matchDrive[1]}`;
  }
  return limpia.replace(/\\/g, "/");
}

function guardarCarritoEnStorage() {
  try {
    localStorage.setItem(STORAGE_KEY_CARRITO, JSON.stringify(carrito));
  } catch (e) {
    console.warn("No se pudo guardar el carrito en localStorage:", e);
  }
}

function cargarCarritoDesdeStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CARRITO);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function cargarProductosDesdeSheet() {
  try {
    const respuesta = await fetch(GOOGLE_SHEET_CSV_URL);
    const textoCSV = await respuesta.text();

    // Separa por filas y omite el encabezado (fila 1)
    const filas = textoCSV.split(/\r?\n/).slice(1);

    PRODUCTOS = filas
      .filter((fila) => fila.trim() !== "")
      .map((fila, idx) => {
        // Divide columnas respetando comillas si alguna descripción tiene coma
        const cols = fila.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/).map((c) =>
          c.replace(/^"|"$/g, "").trim()
        );

        // Columnas: A(0)=ID, B(1)=NOMBRE, C(2)=CATEGORIA, D(3)=DESC, E(4)=PRECIO, F(5)=ESPECIALIDAD,
        // G(6)=UNIDAD, H(7)=DISPONIBLE, I(8)=IMAGEN, J(9)=GRUPO_BEBIDA, K(10)=SUBCATEGORIA
        const precioLimpio = Number(String(cols[4] || "0").replace(/[^0-9]/g, ""));
        const unidadCol = (cols[6] || "").toLowerCase();
        const esPorKilo = unidadCol === "kilo" || unidadCol === "kg" || unidadCol === "gramos";
        const disponibleCol = (cols[7] || "SI").toUpperCase();

        const grupoRaw = (cols[9] || "").toLowerCase().trim();
        let grupoBebida = "";
        if (grupoRaw.includes("sin")) {
          grupoBebida = "Sin alcohol";
        } else if (grupoRaw.includes("alcohol")) {
          grupoBebida = "Con alcohol";
        }

        return {
          id: Number(cols[0]),
          nombre: cols[1] || "",
          categoria: cols[2] || "",
          desc: cols[3] || "",
          precio: precioLimpio,
          especialidad: cols[5]?.toUpperCase() === "SI",
          esPorKilo: esPorKilo,
          disponible: disponibleCol !== "NO",
          orden: idx + 1,
          imagen: normalizarUrlImagen(cols[8]),
          grupoBebida,
          subcategoria: (cols[10] || "").trim()
        };
      })
      .filter((p) => p.id && p.nombre && p.disponible)
      .sort((a, b) => a.orden - b.orden);

    // Restaurar carrito guardado y descartar productos que ya no estén disponibles
    const carritoGuardado = cargarCarritoDesdeStorage();
    carrito = {};
    Object.keys(carritoGuardado).forEach((idStr) => {
      const idNum = Number(idStr);
      const cant = Number(carritoGuardado[idStr]);
      if (PRODUCTOS.some((p) => p.id === idNum) && cant > 0) {
        carrito[idNum] = cant;
      }
    });
    guardarCarritoEnStorage();

    renderizarProductos();
    actualizarCarritoUI();
  } catch (error) {
    console.error("Error cargando productos desde Google Sheets:", error);
    productsGrid.innerHTML = `<p style="color:#dc2626; text-align:center;">No se pudo cargar el catálogo. Intentá recargar la página.</p>`;
  }
}

// ==========================================
// ESTADO Y REFERENCIAS DEL DOM
// ==========================================
let carrito = cargarCarritoDesdeStorage();
let categoriaActiva = "Todos";
let textoBusqueda = "";
let ordenPrecio = "default";
let grupoBebidaActiva = "Todos";
let subcategoriaBebidaActiva = "Todos";

const productsGrid = document.getElementById("products-grid");
const specialtyBannerContainer = document.getElementById("specialty-banner-container");
const emptyState = document.getElementById("empty-state");
const searchInput = document.getElementById("search-input");
const sortSelect = document.getElementById("sort-select");
const categoriesBar = document.getElementById("categories-bar");
const statusBanner = document.getElementById("store-status-banner");

const drinksSubfilters = document.getElementById("drinks-subfilters");
const drinksGroupBar = document.getElementById("drinks-group-bar");
const drinksTypeBar = document.getElementById("drinks-type-bar");

const cartCount = document.getElementById("cart-count");
const mobileBar = document.getElementById("mobile-bar");
const mobileCount = document.getElementById("mobile-count");
const mobileTotal = document.getElementById("mobile-total");

const cartDrawer = document.getElementById("cart-drawer");
const cartOverlay = document.getElementById("cart-overlay");
const cartItemsContainer = document.getElementById("cart-items");
const cartTotalEl = document.getElementById("cart-total");
const sendWppBtn = document.getElementById("send-wpp-btn");
const clearCartBtn = document.getElementById("clear-cart-btn");

const deliveryRadios = document.querySelectorAll('input[name="delivery-type"]');
const addressGroup = document.getElementById("address-group");
const customerAddressInput = document.getElementById("customer-address");
const customerNameInput = document.getElementById("customer-name");
const paymentMethodSelect = document.getElementById("payment-method");
const cardOption = document.getElementById("card-option");
const transferAliasHelper = document.getElementById("transfer-alias-helper");
const orderNotesInput = document.getElementById("order-notes");

// ==========================================
// AVISO DE HORARIO DE ATENCIÓN
// ==========================================
function actualizarAvisoHorario() {
  if (!statusBanner || !CONFIG_TIENDA.horariosPorDia) return;
  const ahora = new Date();
  const dia = ahora.getDay();
  const minutosActuales = ahora.getHours() * 60 + ahora.getMinutes();

  const franjasHoy = CONFIG_TIENDA.horariosPorDia[dia] || [];
  const estaEnFranja = franjasHoy.some(({ inicio, fin }) => {
    const [h1, m1] = inicio.split(":").map(Number);
    const [h2, m2] = fin.split(":").map(Number);
    return minutosActuales >= h1 * 60 + m1 && minutosActuales <= h2 * 60 + m2;
  });

  if (estaEnFranja) {
    statusBanner.classList.add("hidden");
  } else {
    statusBanner.textContent = `🕒 Fuera de horario (${CONFIG_TIENDA.horariosTexto}). Podés armar tu pedido igual y lo coordinamos al abrir.`;
    statusBanner.classList.remove("hidden");
  }
}

// ==========================================
// HELPERS DE TEXTO, PRECIO Y PESO
// ==========================================
function normalizarTexto(txt) {
  return (txt || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

const formatoPrecio = (valor) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0
  }).format(valor);

function ordenarProductosPorPrecio(lista) {
  const copia = [...lista];
  if (ordenPrecio === "price-asc") {
    return copia.sort((a, b) => a.precio - b.precio || a.orden - b.orden);
  }
  if (ordenPrecio === "price-desc") {
    return copia.sort((a, b) => b.precio - a.precio || a.orden - b.orden);
  }
  return copia.sort((a, b) => a.orden - b.orden);
}

function obtenerPaso(prod) {
  return prod.esPorKilo ? 100 : 1;
}

function calcularSubtotal(prod, cantidad) {
  if (!prod.esPorKilo) return prod.precio * cantidad;
  return Math.round(prod.precio * (cantidad / 1000));
}

function formatearCantidad(prod, cantidad) {
  if (!prod.esPorKilo) return `${cantidad}`;
  return cantidad >= 1000
    ? `${(cantidad / 1000).toFixed(2).replace(/\.?0+$/, "")} kg`
    : `${cantidad} g`;
}

// ==========================================
// SUBFILTROS DE BEBIDAS
// ==========================================
function renderizarSubfiltrosBebidas() {
  if (!drinksSubfilters || !drinksGroupBar || !drinksTypeBar) return;

  if (normalizarTexto(categoriaActiva) !== "bebidas") {
    drinksSubfilters.classList.add("hidden");
    return;
  }

  drinksSubfilters.classList.remove("hidden");

  drinksGroupBar.querySelectorAll(".subcat-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.group === grupoBebidaActiva);
  });

  const bebidasBase = PRODUCTOS.filter((p) => {
    if (normalizarTexto(p.categoria) !== "bebidas") return false;
    if (grupoBebidaActiva === "Todos") return true;
    return p.grupoBebida === grupoBebidaActiva;
  });

  const subcategorias = [
    ...new Set(bebidasBase.map((p) => p.subcategoria).filter(Boolean))
  ];

  if (subcategorias.length === 0) {
    drinksTypeBar.classList.add("hidden");
    drinksTypeBar.innerHTML = "";
    subcategoriaBebidaActiva = "Todos";
    return;
  }

  if (
    subcategoriaBebidaActiva !== "Todos" &&
    !subcategorias.some((s) => normalizarTexto(s) === normalizarTexto(subcategoriaBebidaActiva))
  ) {
    subcategoriaBebidaActiva = "Todos";
  }

  drinksTypeBar.classList.remove("hidden");
  drinksTypeBar.innerHTML = `
    <button type="button" class="subcat-btn ${
      subcategoriaBebidaActiva === "Todos" ? "active" : ""
    }" data-subcat="Todos">Todo tipo</button>
    ${subcategorias
      .map(
        (sub) =>
          `<button type="button" class="subcat-btn ${
            normalizarTexto(subcategoriaBebidaActiva) === normalizarTexto(sub) ? "active" : ""
          }" data-subcat="${sub}">${sub}</button>`
      )
      .join("")}
  `;
}

drinksGroupBar?.addEventListener("click", (e) => {
  const btn = e.target.closest(".subcat-btn");
  if (!btn) return;
  grupoBebidaActiva = btn.dataset.group;
  subcategoriaBebidaActiva = "Todos";
  renderizarProductos();
});

drinksTypeBar?.addEventListener("click", (e) => {
  const btn = e.target.closest(".subcat-btn");
  if (!btn) return;
  subcategoriaBebidaActiva = btn.dataset.subcat;
  renderizarProductos();
});

// ==========================================
// RENDERIZADO DE PRODUCTOS
// ==========================================
function crearAtajosPeso(prod, cantidad) {
  if (!prod.esPorKilo) return "";
  const atajos = [
    { gramos: 250, label: "250g" },
    { gramos: 500, label: "500g" },
    { gramos: 1000, label: "1kg" }
  ];
  return `
    <div class="weight-presets">
      ${atajos
        .map(
          (a) =>
            `<button type="button" class="preset-btn ${
              cantidad === a.gramos ? "active" : ""
            }" data-grams="${a.gramos}" onclick="establecerCantidad(${prod.id}, ${a.gramos})">${a.label}</button>`
        )
        .join("")}
    </div>
  `;
}

function crearControlesTarjeta(prod, cantidad) {
  const paso = obtenerPaso(prod);
  if (cantidad === 0) {
    return `<button class="add-btn" onclick="cambiarCantidad(${prod.id}, ${paso})">+ Agregar</button>`;
  }
  return `
    <div class="qty-controls">
      <button class="qty-btn" onclick="cambiarCantidad(${prod.id}, -${paso})">-</button>
      <span class="qty-value">${formatearCantidad(prod, cantidad)}</span>
      <button class="qty-btn" onclick="cambiarCantidad(${prod.id}, ${paso})">+</button>
    </div>
  `;
}

function crearTarjetaHTML(prod, cantidad, esEspecialidad = false) {
  const etiquetaPrecio = prod.esPorKilo
    ? `${formatoPrecio(prod.precio)} <small style="font-size:0.78rem; color:#64748b;">/ kg</small>`
    : formatoPrecio(prod.precio);

  const imagenHTML = prod.imagen
    ? `<div class="product-img-wrap">
         <img src="${prod.imagen}" alt="${prod.nombre}" loading="lazy" onerror="this.parentElement.style.display='none'" />
       </div>`
    : "";

  const etiquetaCat = esEspecialidad
    ? "⭐ Especialidad"
    : prod.subcategoria
      ? `${prod.categoria} • ${prod.subcategoria}`
      : prod.categoria;

  return `
    <article class="product-card" data-product-id="${prod.id}">
      <div>
        ${imagenHTML}
        <span class="product-cat">${etiquetaCat}</span>
        <h3 class="product-title">${prod.nombre}</h3>
        <p class="product-desc">${prod.desc}</p>
      </div>
      <div>
        ${crearAtajosPeso(prod, cantidad)}
        <div class="product-footer">
          <span class="product-price">${etiquetaPrecio}</span>
          <div class="card-controls-slot">${crearControlesTarjeta(prod, cantidad)}</div>
        </div>
      </div>
    </article>
  `;
}

function actualizarControlesProductoEnCatalogo(id) {
  const prod = PRODUCTOS.find((p) => p.id === Number(id));
  if (!prod) return;
  const cantidad = carrito[prod.id] || 0;

  document
    .querySelectorAll(`.product-card[data-product-id="${prod.id}"]`)
    .forEach((card) => {
      const slot = card.querySelector(".card-controls-slot");
      if (slot) {
        slot.innerHTML = crearControlesTarjeta(prod, cantidad);
      }
      if (prod.esPorKilo) {
        card.querySelectorAll(".preset-btn").forEach((btn) => {
          btn.classList.toggle("active", cantidad === Number(btn.dataset.grams));
        });
      }
    });
}

function crearSeccionBebidasHTML(titulo, etiquetaGrupo, productosLista) {
  const cardsHTML = productosLista
    .map((prod) => crearTarjetaHTML(prod, carrito[prod.id] || 0, false))
    .join("");

  return `
    <section class="drink-group-section">
      <div class="drink-group-heading">
        <h3>${titulo}</h3>
        ${etiquetaGrupo ? `<span class="drink-group-pill">${etiquetaGrupo}</span>` : ""}
      </div>
      <div class="products-grid">${cardsHTML}</div>
    </section>
  `;
}

function renderizarEspecialidades() {
  if (!specialtyBannerContainer) return;

  if (categoriaActiva !== "Todos" || textoBusqueda !== "") {
    specialtyBannerContainer.innerHTML = "";
    return;
  }

  const especiales = ordenarProductosPorPrecio(PRODUCTOS.filter((p) => p.especialidad));
  if (especiales.length === 0) {
    specialtyBannerContainer.innerHTML = "";
    return;
  }

  const cardsHTML = especiales
    .map((prod) => crearTarjetaHTML(prod, carrito[prod.id] || 0, true))
    .join("");

  specialtyBannerContainer.innerHTML = `
    <section class="specialty-banner">
      <div class="specialty-header">
        <span class="specialty-badge">Especialidad de la casa</span>
        <h2>Milanesas y destacados del día</h2>
        <p>Elaboradas en el día en Sarmiento 1151 • Elegí de a 100 g o con los atajos rápidos</p>
      </div>
      <div id="specialty-grid" class="specialty-grid">${cardsHTML}</div>
    </section>
  `;
}

function renderizarProductos() {
  renderizarEspecialidades();
  renderizarSubfiltrosBebidas();

  const esBebidas = normalizarTexto(categoriaActiva) === "bebidas";

  const filtrados = ordenarProductosPorPrecio(
    PRODUCTOS.filter((prod) => {
      const coincideCat =
        categoriaActiva === "Todos" ||
        normalizarTexto(prod.categoria) === normalizarTexto(categoriaActiva);

      const coincideGrupo =
        !esBebidas ||
        grupoBebidaActiva === "Todos" ||
        prod.grupoBebida === grupoBebidaActiva;

      const coincideSubcat =
        !esBebidas ||
        subcategoriaBebidaActiva === "Todos" ||
        normalizarTexto(prod.subcategoria) === normalizarTexto(subcategoriaBebidaActiva);

      const coincideTexto =
        prod.nombre.toLowerCase().includes(textoBusqueda) ||
        prod.desc.toLowerCase().includes(textoBusqueda);

      return coincideCat && coincideGrupo && coincideSubcat && coincideTexto;
    })
  );

  productsGrid.innerHTML = "";

  if (filtrados.length === 0) {
    productsGrid.className = "products-grid";
    emptyState.classList.remove("hidden");
    return;
  }

  emptyState.classList.add("hidden");

  // Si estamos en Bebidas viendo "Todo tipo", agrupamos con subtítulos por tipo y grupo
  if (esBebidas && subcategoriaBebidaActiva === "Todos") {
    productsGrid.className = "drinks-sections";

    const gruposOrdenados = [
      { key: "Con alcohol", icono: "🍺" },
      { key: "Sin alcohol", icono: "🥤" },
      { key: "", icono: "🧃" }
    ];

    let htmlSecciones = "";

    gruposOrdenados.forEach(({ key, icono }) => {
      const itemsDelGrupo = filtrados.filter((p) => (p.grupoBebida || "") === key);
      if (itemsDelGrupo.length === 0) return;

      const tipos = [
        ...new Set(itemsDelGrupo.map((p) => p.subcategoria || "Otras bebidas"))
      ];

      tipos.forEach((tipo) => {
        const itemsDelTipo = ordenarProductosPorPrecio(
          itemsDelGrupo.filter((p) => (p.subcategoria || "Otras bebidas") === tipo)
        );
        const etiqueta = key ? `${icono} ${key}` : "";
        htmlSecciones += crearSeccionBebidasHTML(tipo, etiqueta, itemsDelTipo);
      });
    });

    productsGrid.innerHTML = htmlSecciones;
    return;
  }

  productsGrid.className = "products-grid";
  filtrados.forEach((prod) => {
    const cardWrapper = document.createElement("div");
    cardWrapper.innerHTML = crearTarjetaHTML(prod, carrito[prod.id] || 0, false);
    productsGrid.appendChild(cardWrapper.firstElementChild);
  });
}

// ==========================================
// LÓGICA DEL CARRITO
// ==========================================
function cambiarCantidad(id, delta) {
  const actual = carrito[id] || 0;
  const nuevo = actual + delta;

  if (nuevo <= 0) {
    delete carrito[id];
  } else {
    carrito[id] = nuevo;
  }

  guardarCarritoEnStorage();
  actualizarControlesProductoEnCatalogo(id);
  actualizarCarritoUI();
}

function establecerCantidad(id, gramos) {
  if (carrito[id] === gramos) {
    delete carrito[id];
  } else {
    carrito[id] = gramos;
  }

  guardarCarritoEnStorage();
  actualizarControlesProductoEnCatalogo(id);
  actualizarCarritoUI();
}

function eliminarProductoDelCarrito(id) {
  const idNum = Number(id);
  if (!Object.prototype.hasOwnProperty.call(carrito, idNum)) return;

  delete carrito[idNum];
  guardarCarritoEnStorage();
  actualizarControlesProductoEnCatalogo(idNum);
  actualizarCarritoUI();
}

function vaciarCarrito() {
  const idsPrevios = Object.keys(carrito);
  if (idsPrevios.length === 0) return;

  carrito = {};
  try {
    localStorage.removeItem(STORAGE_KEY_CARRITO);
  } catch {}
  idsPrevios.forEach((idStr) => actualizarControlesProductoEnCatalogo(Number(idStr)));
  actualizarCarritoUI();
}

function actualizarCarritoUI() {
  const ids = Object.keys(carrito);
  let totalItemsBadge = 0;
  let totalDinero = 0;

  if (clearCartBtn) {
    clearCartBtn.classList.toggle("hidden", ids.length === 0);
  }

  cartItemsContainer.innerHTML = "";

  if (ids.length === 0) {
    cartItemsContainer.innerHTML = `<p style="color:#64748b; text-align:center; margin-top:30px;">Tu carrito está vacío.</p>`;
  } else {
    ids.forEach((idStr) => {
      const id = Number(idStr);
      const prod = PRODUCTOS.find((p) => p.id === id);
      if (!prod) return;

      const cant = carrito[id];
      const paso = obtenerPaso(prod);
      const subtotal = calcularSubtotal(prod, cant);
      const textoUnidad = prod.esPorKilo
        ? `${formatoPrecio(prod.precio)}/kg`
        : `${formatoPrecio(prod.precio)} c/u`;

      totalItemsBadge += prod.esPorKilo ? 1 : cant;
      totalDinero += subtotal;

      const itemEl = document.createElement("div");
      itemEl.className = "cart-item";
      itemEl.innerHTML = `
        <div class="cart-item-info">
          <h4>${prod.nombre}</h4>
          <span>${textoUnidad} • Subtotal: <strong>${formatoPrecio(subtotal)}</strong></span>
        </div>
        <div class="cart-item-actions">
          <div class="qty-controls">
            <button class="qty-btn" onclick="cambiarCantidad(${prod.id}, -${paso})">-</button>
            <span class="qty-value">${formatearCantidad(prod, cant)}</span>
            <button class="qty-btn" onclick="cambiarCantidad(${prod.id}, ${paso})">+</button>
          </div>
          <button type="button" class="remove-item-btn" onclick="eliminarProductoDelCarrito(${prod.id})" aria-label="Eliminar ${prod.nombre}" title="Eliminar producto">&times;</button>
        </div>
      `;
      cartItemsContainer.appendChild(itemEl);
    });
  }

  cartCount.textContent = totalItemsBadge;
  mobileCount.textContent = totalItemsBadge;
  mobileTotal.textContent = formatoPrecio(totalDinero);
  cartTotalEl.textContent = formatoPrecio(totalDinero);

  if (totalItemsBadge > 0) {
    mobileBar.classList.remove("hidden");
  } else {
    mobileBar.classList.add("hidden");
  }

  validarFormulario();
}

function validarFormulario() {
  const tieneItems = Object.keys(carrito).length > 0;
  const nombreOk = customerNameInput.value.trim().length > 0;
  const esEnvio = document.querySelector('input[name="delivery-type"]:checked').value === "envio";
  const direccionOk = !esEnvio || customerAddressInput.value.trim().length > 0;

  sendWppBtn.disabled = !(tieneItems && nombreOk && direccionOk);
}

// ==========================================
// ENVÍO A WHATSAPP
// ==========================================
function enviarPedidoWhatsApp() {
  const nombre = customerNameInput.value.trim();
  const modalidad = document.querySelector('input[name="delivery-type"]:checked').value;
  const direccion = customerAddressInput.value.trim();
  const pago = paymentMethodSelect.value;
  const notas = orderNotesInput ? orderNotesInput.value.trim() : "";

  let total = 0;
  let lineasProductos = "";

  Object.keys(carrito).forEach((idStr) => {
    const prod = PRODUCTOS.find((p) => p.id === Number(idStr));
    if (!prod) return;

    const cant = carrito[prod.id];
    const sub = calcularSubtotal(prod, cant);
    total += sub;

    const prefijoCant = prod.esPorKilo ? formatearCantidad(prod, cant) : `${cant}x`;
    lineasProductos += `• ${prefijoCant} ${prod.nombre} (${formatoPrecio(sub)})\n`;
  });

  const textoEntrega =
    modalidad === "retiro"
      ? `🏪 *Retiro en local:* ${CONFIG_TIENDA.direccionLocal}`
      : `🛵 *Envío a domicilio:* ${direccion}`;

  const lineaNotas = notas ? `📝 *Notas:* ${notas}\n` : "";

  const mensaje =
    `¡Hola *${CONFIG_TIENDA.nombre}*! Quiero hacer el siguiente pedido:\n\n` +
    `*Detalle del pedido:*\n${lineasProductos}\n` +
    `*Total estimado:* ${formatoPrecio(total)}\n` +
    `----------------------------------\n` +
    `👤 *Cliente:* ${nombre}\n` +
    `${textoEntrega}\n` +
    `💳 *Forma de pago:* ${pago}\n` +
    lineaNotas;

  const url = `https://wa.me/${CONFIG_TIENDA.whatsappNumero}?text=${encodeURIComponent(mensaje)}`;
  window.open(url, "_blank");

  // Vaciar carrito y limpiar la vista después de disparar WhatsApp
  const idsPrevios = Object.keys(carrito);
  carrito = {};
  try {
    localStorage.removeItem(STORAGE_KEY_CARRITO);
  } catch {}
  if (orderNotesInput) orderNotesInput.value = "";
  idsPrevios.forEach((idStr) => actualizarControlesProductoEnCatalogo(Number(idStr)));
  actualizarCarritoUI();
  cerrarCarrito();
}

// ==========================================
// EVENTOS DE CATÁLOGO Y CARRITO
// ==========================================
searchInput.addEventListener("input", (e) => {
  textoBusqueda = e.target.value.toLowerCase().trim();
  renderizarProductos();
});

sortSelect?.addEventListener("change", (e) => {
  ordenPrecio = e.target.value;
  renderizarProductos();
});

categoriesBar.addEventListener("click", (e) => {
  if (!e.target.classList.contains("cat-btn")) return;
  document.querySelectorAll(".cat-btn").forEach((btn) => btn.classList.remove("active"));
  e.target.classList.add("active");
  categoriaActiva = e.target.dataset.category;
  grupoBebidaActiva = "Todos";
  subcategoriaBebidaActiva = "Todos";
  renderizarProductos();
});

function abrirCarrito() {
  cartDrawer.classList.add("open");
  cartOverlay.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function cerrarCarrito() {
  cartDrawer.classList.remove("open");
  cartOverlay.classList.add("hidden");
  document.body.style.overflow = "";
}

document.getElementById("open-cart-btn").addEventListener("click", abrirCarrito);
document.getElementById("mobile-open-cart").addEventListener("click", abrirCarrito);
document.getElementById("close-cart-btn").addEventListener("click", cerrarCarrito);
clearCartBtn?.addEventListener("click", vaciarCarrito);
cartOverlay.addEventListener("click", cerrarCarrito);

deliveryRadios.forEach((radio) => {
  radio.addEventListener("change", (e) => {
    if (e.target.value === "envio") {
      addressGroup.classList.remove("hidden");
      cardOption.hidden = true;
      cardOption.disabled = true;
      if (paymentMethodSelect.value === "Débito / Crédito") {
        paymentMethodSelect.value = "Efectivo";
      }
    } else {
      addressGroup.classList.add("hidden");
      cardOption.hidden = false;
      cardOption.disabled = false;
    }
    validarFormulario();
  });
});

function actualizarAyudaPago() {
  if (!transferAliasHelper) return;
  if (paymentMethodSelect.value === "Transferencia / Mercado Pago") {
    transferAliasHelper.classList.remove("hidden");
  } else {
    transferAliasHelper.classList.add("hidden");
  }
}

paymentMethodSelect.addEventListener("change", actualizarAyudaPago);
customerNameInput.addEventListener("input", validarFormulario);
customerAddressInput.addEventListener("input", validarFormulario);
sendWppBtn.addEventListener("click", enviarPedidoWhatsApp);

// Copiar alias
async function copiarAlias(boton) {
  const alias = CONFIG_TIENDA.aliasTransferencia;
  try {
    await navigator.clipboard.writeText(alias);
    const original = boton.textContent;
    boton.textContent = "¡Copiado!";
    setTimeout(() => {
      boton.textContent = original;
    }, 1600);
  } catch {
    prompt("Copiá el alias:", alias);
  }
}

document.getElementById("copy-alias-btn")?.addEventListener("click", (e) => copiarAlias(e.currentTarget));
document.getElementById("copy-alias-cart-btn")?.addEventListener("click", (e) => copiarAlias(e.currentTarget));

// ==========================================
// MODAL INFO DEL LOCAL (CUADRANTES)
// ==========================================
const infoModal = document.getElementById("info-modal");
const openInfoBtn = document.getElementById("open-info-btn");
const closeInfoBtn = document.getElementById("close-info-btn");
const quadrantBtns = document.querySelectorAll(".quadrant-btn");
const infoPanels = document.querySelectorAll(".info-panel");
const infoWppLink = document.getElementById("info-wpp-link");
const infoHorariosText = document.getElementById("info-horarios-text");
const infoAliasText = document.getElementById("info-alias-text");
const cartAliasText = document.getElementById("cart-alias-text");

if (infoWppLink && CONFIG_TIENDA?.whatsappNumero) {
  infoWppLink.href = `https://wa.me/${CONFIG_TIENDA.whatsappNumero}`;
}
if (infoHorariosText && CONFIG_TIENDA?.horariosTexto) {
  infoHorariosText.textContent = CONFIG_TIENDA.horariosTexto;
}
if (infoAliasText && CONFIG_TIENDA?.aliasTransferencia) {
  infoAliasText.textContent = CONFIG_TIENDA.aliasTransferencia;
}
if (cartAliasText && CONFIG_TIENDA?.aliasTransferencia) {
  cartAliasText.textContent = CONFIG_TIENDA.aliasTransferencia;
}

function activarCuadrante(tabName) {
  quadrantBtns.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabName);
  });

  infoPanels.forEach((panel) => {
    const coincide = panel.dataset.panel === tabName;
    panel.classList.toggle("hidden", !coincide);
    panel.classList.toggle("active", coincide);
  });
}

quadrantBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    activarCuadrante(btn.dataset.tab);
  });
});

if (openInfoBtn && infoModal && closeInfoBtn) {
  openInfoBtn.addEventListener("click", () => {
    activarCuadrante("ubicacion");
    infoModal.classList.remove("hidden");
  });

  closeInfoBtn.addEventListener("click", () => {
    infoModal.classList.add("hidden");
  });

  infoModal.addEventListener("click", (e) => {
    if (e.target === infoModal) {
      infoModal.classList.add("hidden");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !infoModal.classList.contains("hidden")) {
      infoModal.classList.add("hidden");
    }
  });
}

// Inicializar
actualizarAvisoHorario();
actualizarAyudaPago();
cargarProductosDesdeSheet();