const API_BASE = "http://localhost:3000/api";

const state = {
    cache: {},
    currentSection: "dashboard"
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2800);
}

function formatNumber(value) {
    if (value === null || value === undefined || value === "") return "0";
    return Number(value).toLocaleString("es-AR");
}

function formatMoney(value) {
    if (value === null || value === undefined || value === "") return "$0";
    return Number(value).toLocaleString("es-AR", {
        style: "currency",
        currency: "ARS",
        maximumFractionDigits: 2
    });
}

function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value).substring(0, 10);
    return date.toLocaleDateString("es-AR");
}

async function apiFetch(path, options = {}) {
    const response = await fetch(API_BASE + path, {
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        },
        ...options
    });

    let data = null;
    const text = await response.text();

    try {
        data = text ? JSON.parse(text) : null;
    } catch {
        data = text;
    }

    if (!response.ok) {
        const message = data?.mensaje || data?.message || data?.error || `Error HTTP ${response.status}`;
        throw new Error(message);
    }

    return data;
}

function unwrap(data) {
    if (Array.isArray(data)) return data;
    if (!data || typeof data !== "object") return [];
    return data.data || data.resultado || data.result || data.productos || data.proveedores || data.entradas || data.lotes || data.alertas || [];
}

function setLoading(elementId) {
    const el = $("#" + elementId);
    if (el) el.innerHTML = `<div class="empty-state">Cargando información...</div>`;
}

function renderTable(elementId, columns, rows) {
    const container = $("#" + elementId);
    if (!container) return;

    if (!Array.isArray(rows) || rows.length === 0) {
        container.innerHTML = `<div class="empty-state">No hay datos para mostrar.</div>`;
        return;
    }

    const headers = columns.map(c => `<th>${c.label}</th>`).join("");
    const body = rows.map(row => {
        return `<tr>${columns.map(c => `<td>${c.render ? c.render(row) : escapeHtml(row[c.key])}</td>`).join("")}</tr>`;
    }).join("");

    container.innerHTML = `
        <table>
            <thead><tr>${headers}</tr></thead>
            <tbody>${body}</tbody>
        </table>
    `;
}

function escapeHtml(value) {
    if (value === null || value === undefined) return "—";
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

function getField(obj, names, fallback = null) {
    for (const name of names) {
        if (obj && obj[name] !== undefined && obj[name] !== null) return obj[name];
    }
    return fallback;
}

/* ---------------- NAVEGACIÓN ---------------- */

const sectionTitles = {
    dashboard: "Dashboard",
    productos: "Productos",
    proveedores: "Proveedores",
    entradas: "Entradas",
    stock: "Stock",
    lotes: "Lotes",
    alertas: "Alertas",
    historial: "Historial"
};

function goToSection(section) {
    if (!sectionTitles[section]) return;

    state.currentSection = section;

    $$(".nav-item").forEach(btn => {
        btn.classList.toggle("active", btn.dataset.section === section);
    });

    $$(".page-section").forEach(page => {
        page.classList.toggle("active", page.id === `section-${section}`);
    });

    $("#pageTitle").textContent = sectionTitles[section];

    if (window.innerWidth <= 800) $("#sidebar").classList.remove("open");

    loadSection(section);
}

$$(".nav-item").forEach(btn => {
    btn.addEventListener("click", () => goToSection(btn.dataset.section));
});

$$("[data-section-link]").forEach(btn => {
    btn.addEventListener("click", () => goToSection(btn.dataset.sectionLink));
});

$("#mobileMenu").addEventListener("click", () => {
    $("#sidebar").classList.toggle("open");
});

$("#refreshBtn").addEventListener("click", () => loadSection(state.currentSection));
$("#dashboardRefresh").addEventListener("click", () => loadDashboard());

/* ---------------- DASHBOARD ---------------- */

async function loadDashboard() {
    try {
        $("#statProductos").textContent = "…";
        $("#statStock").textContent = "…";
        $("#statStockBajo").textContent = "…";
        $("#statValor").textContent = "…";
        $("#statEntradas").textContent = "…";
        $("#statAlertas").textContent = "…";

        setLoading("dashboardEntradas");
        setLoading("dashboardStockBajo");
        setLoading("dashboardVencimientos");

        const data = await apiFetch("/dashboard");
        state.cache.dashboard = data;

        const root = data?.data || data?.resultado || data || {};

        $("#statProductos").textContent = formatNumber(root.productos);
        $("#statStock").textContent = formatNumber(root.stock_total);
        $("#statStockBajo").textContent = formatNumber(root.stock_bajo);
        $("#statValor").textContent = formatMoney(root.valor_inventario);
        $("#statEntradas").textContent = formatNumber(root.entradas);
        $("#statAlertas").textContent = formatNumber(root.alertas_vencimiento);

        const ultimasEntradas = getField(root, ["ultimas_entradas", "ultimasEntradas"], []);
        const stockBajo = getField(root, ["productos_stock_bajo", "stock_bajo_productos", "productosStockBajo"], []);
        const vencimientos = getField(root, ["proximos_vencimientos", "proximosVencimientos"], []);

        renderDashboardEntries(ultimasEntradas);
        renderDashboardStock(stockBajo);
        renderDashboardExpiry(vencimientos);

        showToast("Dashboard actualizado");
    } catch (error) {
        console.error(error);
        $("#dashboardEntradas").innerHTML = errorBox(error);
        $("#dashboardStockBajo").innerHTML = errorBox(error);
        $("#dashboardVencimientos").innerHTML = errorBox(error);
        showToast("No se pudo actualizar el dashboard");
    }
}

function renderDashboardEntries(rows) {
    if (!rows?.length) {
        $("#dashboardEntradas").innerHTML = `<div class="empty-state">No hay entradas recientes.</div>`;
        return;
    }

    const html = rows.slice(0, 6).map(row => {
        const proveedor = getField(row, ["proveedor", "proveedor_nombre", "nombre_proveedor"], "Sin proveedor");
        const fecha = getField(row, ["fecha", "fecha_entrada", "created_at"], null);
        const id = getField(row, ["id", "entrada_id"], "—");
        return `<div class="mini-row">
            <div><strong>Entrada #${escapeHtml(id)}</strong><span>${escapeHtml(proveedor)}</span></div>
            <span>${formatDate(fecha)}</span>
        </div>`;
    }).join("");

    $("#dashboardEntradas").innerHTML = `<div class="mini-list">${html}</div>`;
}

function renderDashboardStock(rows) {
    if (!rows?.length) {
        $("#dashboardStockBajo").innerHTML = `<div class="empty-state">No hay productos con stock bajo.</div>`;
        return;
    }

    const html = rows.slice(0, 6).map(row => {
        const nombre = getField(row, ["nombre", "producto", "producto_nombre"], "Producto");
        const stock = getField(row, ["stock", "stock_actual"], 0);
        const minimo = getField(row, ["stock_minimo", "minimo"], 0);
        return `<div class="mini-row">
            <div><strong>${escapeHtml(nombre)}</strong><span>Mínimo: ${formatNumber(minimo)}</span></div>
            <span class="badge danger">${formatNumber(stock)} u.</span>
        </div>`;
    }).join("");

    $("#dashboardStockBajo").innerHTML = `<div class="mini-list">${html}</div>`;
}

function renderDashboardExpiry(rows) {
    if (!rows?.length) {
        $("#dashboardVencimientos").innerHTML = `<div class="empty-state">No hay vencimientos próximos.</div>`;
        return;
    }

    const html = rows.slice(0, 6).map(row => {
        const nombre = getField(row, ["nombre", "producto", "producto_nombre"], "Producto");
        const fecha = getField(row, ["fecha_vencimiento", "vencimiento"], null);
        const dias = getField(row, ["dias_restantes", "dias"], null);
        const badgeClass = Number(dias) <= 0 ? "danger" : Number(dias) <= 7 ? "warning" : "info";
        return `<div class="mini-row">
            <div><strong>${escapeHtml(nombre)}</strong><span>Vence: ${formatDate(fecha)}</span></div>
            <span class="badge ${badgeClass}">${dias === null ? "Revisar" : `${dias} días`}</span>
        </div>`;
    }).join("");

    $("#dashboardVencimientos").innerHTML = `<div class="mini-list">${html}</div>`;
}

/* ---------------- PRODUCTOS ---------------- */

async function loadProductos() {
    setLoading("productosTable");
    try {
        const data = await apiFetch("/productos");
        const rows = unwrap(data);
        state.cache.productos = rows;

        renderTable("productosTable", [
            { label: "Producto", key: "nombre", render: r => `<span class="table-name">${escapeHtml(getField(r, ["nombre"], "Sin nombre"))}</span>` },
            { label: "Categoría", key: "categoria" },
            { label: "Costo", key: "costo_actual", render: r => formatMoney(getField(r, ["costo_actual", "costo"], 0)) },
            { label: "Precio venta", key: "precio_venta", render: r => formatMoney(getField(r, ["precio_venta", "precio"], 0)) },
            { label: "Stock", key: "stock", render: r => formatNumber(getField(r, ["stock"], 0)) },
            { label: "Mínimo", key: "stock_minimo", render: r => formatNumber(getField(r, ["stock_minimo"], 0)) },
            { label: "Estado", key: "estado", render: r => {
                const stock = Number(getField(r, ["stock"], 0));
                const min = Number(getField(r, ["stock_minimo"], 0));
                return `<span class="badge ${stock <= min ? "danger" : "success"}">${stock <= min ? "Stock bajo" : "Disponible"}</span>`;
            }}
        ], rows);
    } catch (error) {
        $("#productosTable").innerHTML = errorBox(error);
    }
}

function filterRows(inputId, tableId, originalRows, columns) {
    const input = $("#" + inputId);
    if (!input) return;
    input.addEventListener("input", () => {
        const q = input.value.toLowerCase();
        const rows = originalRows.filter(row => JSON.stringify(row).toLowerCase().includes(q));
        renderTable(tableId, columns, rows);
    });
}

/* ---------------- PROVEEDORES ---------------- */

async function loadProveedores() {
    setLoading("proveedoresTable");
    try {
        const data = await apiFetch("/proveedores");
        const rows = unwrap(data);
        state.cache.proveedores = rows;

        renderTable("proveedoresTable", [
            { label: "Nombre", key: "nombre", render: r => `<span class="table-name">${escapeHtml(getField(r, ["nombre"], "Sin nombre"))}</span>` },
            { label: "Teléfono", key: "telefono" },
            { label: "Email", key: "email" },
            { label: "Dirección", key: "direccion" },
            { label: "ID", key: "id" }
        ], rows);
    } catch (error) {
        $("#proveedoresTable").innerHTML = errorBox(error);
    }
}

/* ---------------- ENTRADAS ---------------- */

async function loadEntradas() {
    setLoading("entradasTable");
    try {
        const data = await apiFetch("/entradas");
        const rows = unwrap(data);
        state.cache.entradas = rows;

        renderTable("entradasTable", [
            { label: "ID", key: "id", render: r => `#${escapeHtml(getField(r, ["id", "entrada_id"], "—"))}` },
            { label: "Proveedor", key: "proveedor", render: r => escapeHtml(getField(r, ["proveedor", "proveedor_nombre", "nombre_proveedor"], "—")) },
            { label: "Fecha", key: "fecha", render: r => formatDate(getField(r, ["fecha", "fecha_entrada", "created_at"], null)) },
            { label: "Observaciones", key: "observaciones", render: r => escapeHtml(getField(r, ["observaciones"], "—")) }
        ], rows);
    } catch (error) {
        $("#entradasTable").innerHTML = errorBox(error);
    }
}

/* ---------------- STOCK ---------------- */

async function loadStock() {
    setLoading("stockTable");
    try {
        let data;
        try {
            data = await apiFetch("/stock");
        } catch {
            data = await apiFetch("/productos");
        }

        const rows = unwrap(data);
        state.cache.stock = rows;

        const total = rows.reduce((sum, r) => sum + Number(getField(r, ["stock", "stock_actual", "cantidad"], 0)), 0);
        const low = rows.filter(r => Number(getField(r, ["stock", "stock_actual"], 0)) <= Number(getField(r, ["stock_minimo", "minimo"], 0))).length;

        $("#stockPageTotal").textContent = formatNumber(total);
        $("#stockPageBajo").textContent = formatNumber(low);

        renderTable("stockTable", [
            { label: "Producto", key: "nombre", render: r => `<span class="table-name">${escapeHtml(getField(r, ["nombre", "producto", "producto_nombre"], "—"))}</span>` },
            { label: "Stock actual", key: "stock", render: r => formatNumber(getField(r, ["stock", "stock_actual", "cantidad"], 0)) },
            { label: "Stock mínimo", key: "stock_minimo", render: r => formatNumber(getField(r, ["stock_minimo", "minimo"], 0)) },
            { label: "Estado", key: "estado", render: r => {
                const stock = Number(getField(r, ["stock", "stock_actual"], 0));
                const min = Number(getField(r, ["stock_minimo", "minimo"], 0));
                return `<span class="badge ${stock <= min ? "danger" : "success"}">${stock <= min ? "Reponer" : "Normal"}</span>`;
            }}
        ], rows);
    } catch (error) {
        $("#stockTable").innerHTML = errorBox(error);
    }
}

/* ---------------- LOTES ---------------- */

async function loadLotes() {
    setLoading("lotesTable");
    try {
        const data = await apiFetch("/lotes");
        const rows = unwrap(data);
        state.cache.lotes = rows;

        renderTable("lotesTable", [
            { label: "Lote", key: "numero_lote", render: r => `<span class="table-name">${escapeHtml(getField(r, ["numero_lote", "lote"], "—"))}</span>` },
            { label: "Producto", key: "producto", render: r => escapeHtml(getField(r, ["producto", "producto_nombre", "nombre"], "—")) },
            { label: "Cantidad", key: "cantidad", render: r => formatNumber(getField(r, ["cantidad", "stock"], 0)) },
            { label: "Vencimiento", key: "fecha_vencimiento", render: r => formatDate(getField(r, ["fecha_vencimiento", "vencimiento"], null)) },
            { label: "Estado", key: "estado", render: r => expirationBadge(r) }
        ], rows);
    } catch (error) {
        $("#lotesTable").innerHTML = errorBox(error);
    }
}

/* ---------------- ALERTAS ---------------- */

async function loadAlertas() {
    setLoading("alertasTable");
    try {
        const data = await apiFetch("/alertas");
        const rows = unwrap(data);
        state.cache.alertas = rows;

        renderTable("alertasTable", [
            { label: "Producto", key: "producto", render: r => `<span class="table-name">${escapeHtml(getField(r, ["producto", "producto_nombre", "nombre"], "—"))}</span>` },
            { label: "Lote", key: "lote", render: r => escapeHtml(getField(r, ["lote", "numero_lote"], "—")) },
            { label: "Vencimiento", key: "fecha_vencimiento", render: r => formatDate(getField(r, ["fecha_vencimiento", "vencimiento"], null)) },
            { label: "Días restantes", key: "dias_restantes", render: r => {
                const days = Number(getField(r, ["dias_restantes", "dias"], 0));
                return `<span class="badge ${days <= 0 ? "danger" : days <= 7 ? "warning" : "info"}">${days}</span>`;
            }},
            { label: "Estado", key: "estado", render: r => expirationBadge(r) }
        ], rows);
    } catch (error) {
        $("#alertasTable").innerHTML = errorBox(error);
    }
}

function expirationBadge(row) {
    const estado = getField(row, ["estado"], null);
    if (estado) {
        const value = String(estado).toUpperCase();
        if (value.includes("VENC")) return `<span class="badge danger">${escapeHtml(estado)}</span>`;
        if (value.includes("URG")) return `<span class="badge danger">${escapeHtml(estado)}</span>`;
        if (value.includes("PRÓ") || value.includes("PROX")) return `<span class="badge warning">${escapeHtml(estado)}</span>`;
        return `<span class="badge info">${escapeHtml(estado)}</span>`;
    }

    const days = Number(getField(row, ["dias_restantes", "dias"], 999));
    if (days <= 0) return `<span class="badge danger">Vencido</span>`;
    if (days <= 7) return `<span class="badge danger">Urgente</span>`;
    if (days <= 30) return `<span class="badge warning">Próximo</span>`;
    return `<span class="badge success">Normal</span>`;
}

/* ---------------- HISTORIAL ---------------- */

async function loadHistorial() {
    setLoading("historialTable");
    try {
        const params = new URLSearchParams();

        const desde = $("#filtroDesde").value;
        const hasta = $("#filtroHasta").value;
        const proveedor = $("#filtroProveedor").value;
        const producto = $("#filtroProducto").value;

        if (desde) params.set("desde", desde);
        if (hasta) params.set("hasta", hasta);
        if (proveedor) params.set("proveedor", proveedor);
        if (producto) params.set("producto", producto);

        const query = params.toString();
        const data = await apiFetch(`/historial/entradas${query ? "?" + query : ""}`);
        const rows = unwrap(data);

        renderTable("historialTable", [
            { label: "ID entrada", key: "id", render: r => `#${escapeHtml(getField(r, ["id", "entrada_id"], "—"))}` },
            { label: "Fecha", key: "fecha", render: r => formatDate(getField(r, ["fecha", "fecha_entrada", "created_at"], null)) },
            { label: "Proveedor", key: "proveedor", render: r => escapeHtml(getField(r, ["proveedor", "proveedor_nombre", "nombre_proveedor"], "—")) },
            { label: "Producto", key: "producto", render: r => escapeHtml(getField(r, ["producto", "producto_nombre", "nombre"], "—")) },
            { label: "Cantidad", key: "cantidad", render: r => formatNumber(getField(r, ["cantidad"], 0)) },
            { label: "Lote", key: "lote", render: r => escapeHtml(getField(r, ["lote", "numero_lote"], "—")) }
        ], rows);
    } catch (error) {
        $("#historialTable").innerHTML = errorBox(error);
    }
}

/* ---------------- POST ---------------- */

async function crearProducto(event) {
    event.preventDefault();

    const form = event.target;
    const data = Object.fromEntries(new FormData(form).entries());

    if (data.costo_actual !== "") data.costo_actual = Number(data.costo_actual);
    if (data.precio_venta !== "") data.precio_venta = Number(data.precio_venta);
    if (data.stock_minimo !== "") data.stock_minimo = Number(data.stock_minimo);

    try {
        await apiFetch("/productos", {
            method: "POST",
            body: JSON.stringify(data)
        });

        form.reset();
        closeAllModals();
        showToast("Producto creado correctamente");
        loadProductos();
        loadDashboard();
    } catch (error) {
        showToast("Error: " + error.message);
    }
}

async function crearProveedor(event) {
    event.preventDefault();

    const form = event.target;
    const data = Object.fromEntries(new FormData(form).entries());

    try {
        await apiFetch("/proveedores", {
            method: "POST",
            body: JSON.stringify(data)
        });

        form.reset();
        closeAllModals();
        showToast("Proveedor creado correctamente");
        loadProveedores();
    } catch (error) {
        showToast("Error: " + error.message);
    }
}

async function crearEntrada(event) {
    event.preventDefault();

    const form = event.target;
    const proveedorId = Number(form.proveedor_id.value);
    const observaciones = form.observaciones.value;

    const filas = [...document.querySelectorAll("#entradaItems .entry-row")];

    const detalles = filas.map(row => {
        const inputs = row.querySelectorAll("input");
        return {
            producto_id: Number(inputs[0].value),
            cantidad: Number(inputs[1].value),
            costo_unitario: inputs[2].value === "" ? null : Number(inputs[2].value),
            numero_lote: inputs[3].value,
            fecha_vencimiento: inputs[4].value || null
        };
    });

    const payload = {
        proveedor_id: proveedorId,
        observaciones,
        detalles
    };

    try {
        await apiFetch("/entradas/completa", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        form.reset();
        $("#entradaItems").innerHTML = defaultEntryRow();
        closeAllModals();
        showToast("Entrada registrada correctamente");
        loadDashboard();
        loadEntradas();
        loadStock();
        loadLotes();
    } catch (error) {
        showToast("Error: " + error.message);
        console.error("Payload enviado:", payload);
    }
}

/* ---------------- MODALES ---------------- */

function openModal(id) {
    $("#" + id).classList.add("open");
}

function closeAllModals() {
    $$(".modal").forEach(modal => modal.classList.remove("open"));
}

$$("[data-open-modal]").forEach(btn => {
    btn.addEventListener("click", () => openModal(btn.dataset.openModal));
});

$$(".close-modal").forEach(btn => {
    btn.addEventListener("click", closeAllModals);
});

$$(".modal").forEach(modal => {
    modal.addEventListener("click", event => {
        if (event.target === modal) modal.classList.remove("open");
    });
});

function defaultEntryRow() {
    return `<div class="entry-row">
        <input type="number" name="producto_id" placeholder="Producto ID" required>
        <input type="number" name="cantidad" placeholder="Cantidad" min="1" required>
        <input type="number" name="costo_unitario" placeholder="Costo" step="0.01" min="0">
        <input name="numero_lote" placeholder="Lote">
        <input type="date" name="fecha_vencimiento">
    </div>`;
}

$("#addEntryItem").addEventListener("click", () => {
    $("#entradaItems").insertAdjacentHTML("beforeend", defaultEntryRow());
});

$("#productoForm").addEventListener("submit", crearProducto);
$("#proveedorForm").addEventListener("submit", crearProveedor);
$("#entradaForm").addEventListener("submit", crearEntrada);

/* ---------------- CARGA ---------------- */

async function loadSection(section) {
    switch (section) {
        case "dashboard": return loadDashboard();
        case "productos": return loadProductos();
        case "proveedores": return loadProveedores();
        case "entradas": return loadEntradas();
        case "stock": return loadStock();
        case "lotes": return loadLotes();
        case "alertas": return loadAlertas();
        case "historial": return loadHistorial();
    }
}

$("#reloadProductos").addEventListener("click", loadProductos);
$("#reloadProveedores").addEventListener("click", loadProveedores);
$("#reloadStock").addEventListener("click", loadStock);
$("#reloadLotes").addEventListener("click", loadLotes);
$("#reloadAlertas").addEventListener("click", loadAlertas);
$("#reloadHistorial").addEventListener("click", loadHistorial);
$("#aplicarFiltros").addEventListener("click", loadHistorial);

$("#buscarProductos").addEventListener("input", event => {
    const rows = state.cache.productos || [];
    const q = event.target.value.toLowerCase();
    const filtered = rows.filter(row => JSON.stringify(row).toLowerCase().includes(q));

    renderTable("productosTable", [
        { label: "Producto", key: "nombre", render: r => `<span class="table-name">${escapeHtml(getField(r, ["nombre"], "Sin nombre"))}</span>` },
        { label: "Categoría", key: "categoria" },
        { label: "Costo", key: "costo_actual", render: r => formatMoney(getField(r, ["costo_actual", "costo"], 0)) },
        { label: "Precio venta", key: "precio_venta", render: r => formatMoney(getField(r, ["precio_venta", "precio"], 0)) },
        { label: "Stock", key: "stock", render: r => formatNumber(getField(r, ["stock"], 0)) },
        { label: "Mínimo", key: "stock_minimo", render: r => formatNumber(getField(r, ["stock_minimo"], 0)) }
    ], filtered);
});

$("#buscarProveedores").addEventListener("input", event => {
    const rows = state.cache.proveedores || [];
    const q = event.target.value.toLowerCase();
    const filtered = rows.filter(row => JSON.stringify(row).toLowerCase().includes(q));

    renderTable("proveedoresTable", [
        { label: "Nombre", key: "nombre", render: r => `<span class="table-name">${escapeHtml(getField(r, ["nombre"], "Sin nombre"))}</span>` },
        { label: "Teléfono", key: "telefono" },
        { label: "Email", key: "email" },
        { label: "Dirección", key: "direccion" },
        { label: "ID", key: "id" }
    ], filtered);
});

function errorBox(error) {
    return `<div class="error-state">No se pudo cargar la información.<br><small>${escapeHtml(error.message)}</small></div>`;
}

loadDashboard();
