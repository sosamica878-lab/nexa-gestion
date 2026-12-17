/* ============================================================
   NEXA Gestión — Lógica de la aplicación
   Datos persistidos en localStorage (sin servidor).
   ============================================================ */

(function () {
  "use strict";

  const STORAGE_KEY = "nexa-gestion-v1";

  /* ---------------------- Estado ---------------------- */
  const DEFAULT_RATES = {
    retirement: 11,
    health: 3,
    solidary: 2,
    taxBrackets: [
      { from: 0,        to: 2200000,  rate: 0 },
      { from: 2200000,  to: 3300000,  rate: 5 },
      { from: 3300000,  to: 4400000,  rate: 9 },
      { from: 4400000,  to: 6600000,  rate: 12 },
      { from: 6600000,  to: 8800000,  rate: 15 },
      { from: 8800000,  to: 11000000, rate: 19 },
      { from: 11000000, to: 13200000, rate: 23 },
      { from: 13200000, to: 15400000, rate: 27 },
      { from: 15400000, to: null,     rate: 30, fixed: 3350000 }
    ]
  };

  const defaultState = {
    products: [],
    events: [],
    employees: [],
    rates: structuredClone(DEFAULT_RATES)
  };

  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(defaultState);
      const parsed = JSON.parse(raw);
      return {
        products: Array.isArray(parsed.products) ? parsed.products : [],
        events: Array.isArray(parsed.events) ? parsed.events : [],
        employees: Array.isArray(parsed.employees) ? parsed.employees : [],
        rates: {
          retirement: num(parsed.rates?.retirement ?? DEFAULT_RATES.retirement),
          health: num(parsed.rates?.health ?? DEFAULT_RATES.health),
          solidary: num(parsed.rates?.solidary ?? DEFAULT_RATES.solidary),
          taxBrackets: Array.isArray(parsed.rates?.taxBrackets) && parsed.rates.taxBrackets.length
            ? parsed.rates.taxBrackets
            : structuredClone(DEFAULT_RATES.taxBrackets)
        }
      };
    } catch (err) {
      console.warn("No se pudo leer el almacenamiento local:", err);
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("No se pudo guardar en el almacenamiento local:", err);
    }
  }

  /* ---------------------- Utilidades ---------------------- */
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const money = (value) =>
    new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 0
    }).format(Number(value) || 0);

  const num = (value) => Number(value) || 0;

  const uid = () =>
    Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  const esc = (str) =>
    String(str == null ? "" : str).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));

  const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

  function dateParts(dateStr) {
    if (!dateStr) return { day: "—", month: "—", full: "Sin fecha" };
    const d = new Date(dateStr + "T12:00:00");
    if (isNaN(d.getTime())) return { day: "—", month: "—", full: dateStr };
    return {
      day: String(d.getDate()).padStart(2, "0"),
      month: MONTHS[d.getMonth()],
      full: new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "long", year: "numeric" }).format(d)
    };
  }

  let toastTimer;
  function toast(message) {
    const el = $("#toast");
    $("#toastText").textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  /* ---------------------- Navegación ---------------------- */
  const VIEW_TITLES = {
    inicio: { title: "Panel general", greeting: "Tu resumen" },
    stock: { title: "Stock y presupuesto", greeting: "Control de inventario" },
    eventos: { title: "Organización de eventos", greeting: "Tu agenda" },
    haberes: { title: "Cálculo de haberes", greeting: "Nómina" }
  };

  function goTo(view) {
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + view));
    $("#topbarTitle").textContent = VIEW_TITLES[view].title;
    $("#topbarGreeting").textContent = VIEW_TITLES[view].greeting;
    $("#sidebar").classList.remove("open");
    $("#menuToggle").setAttribute("aria-expanded", "false");
    window.scrollTo({ top: 0, behavior: "smooth" });
    renderAll();
  }

  /* ---------------------- Modal genérico ---------------------- */
  let modalConfig = null;

  function openModal(config) {
    modalConfig = config;
    $("#modalEyebrow").textContent = config.eyebrow || "Registro";
    $("#modalTitle").textContent = config.title;
    $("#modalSubmit").textContent = config.submitText || "Guardar";
    $("#modalFields").innerHTML = config.fields.map(fieldHTML).join("");
    $("#modalBackdrop").classList.add("open");
    document.body.style.overflow = "hidden";
    setTimeout(() => {
      const first = $("#modalFields input, #modalFields select, #modalFields textarea");
      if (first) first.focus();
    }, 60);
  }

  function closeModal() {
    $("#modalBackdrop").classList.remove("open");
    document.body.style.overflow = "";
    modalConfig = null;
  }

  function fieldHTML(f) {
    const id = `f-${f.name}`;
    const val = f.value == null ? "" : f.value;
    let control;

    if (f.type === "select") {
      control = `<select class="input" id="${id}" name="${f.name}">
        ${f.options.map((o) => `<option value="${esc(o)}" ${String(o) === String(val) ? "selected" : ""}>${esc(o)}</option>`).join("")}
      </select>`;
    } else if (f.type === "textarea") {
      control = `<textarea class="input" id="${id}" name="${f.name}" rows="3" placeholder="${esc(f.placeholder || "")}">${esc(val)}</textarea>`;
    } else {
      const min = f.min != null ? ` min="${f.min}"` : "";
      const step = f.step != null ? ` step="${f.step}"` : "";
      control = `<input class="input" type="${f.type || "text"}" id="${id}" name="${f.name}" value="${esc(val)}" placeholder="${esc(f.placeholder || "")}"${min}${step}>`;
    }

    return `<div class="field" data-field="${f.name}">
      <label for="${id}">${esc(f.label)}${f.required ? " *" : ""}</label>
      ${control}
      ${f.note ? `<p class="field-note">${esc(f.note)}</p>` : ""}
      <p class="field-error">Este campo es obligatorio.</p>
    </div>`;
  }

  function readForm() {
    const data = {};
    $$("#modalFields [name]").forEach((el) => { data[el.name] = el.value.trim(); });
    return data;
  }

  function validateForm(data, fields) {
    let ok = true;
    fields.forEach((f) => {
      const wrap = $(`#modalFields .field[data-field="${f.name}"]`);
      const empty = f.required && !data[f.name];
      wrap.classList.toggle("invalid", !!empty);
      if (empty) ok = false;
    });
    return ok;
  }

  /* ---------------------- Productos ---------------------- */
  const PRODUCT_CATEGORIES = ["Insumos", "Mercadería", "Equipamiento", "Oficina", "Otros"];

  function productForm(product) {
    const p = product || {};
    return {
      eyebrow: product ? "Editar registro" : "Nuevo registro",
      title: product ? "Editar producto" : "Agregar producto",
      submitText: product ? "Guardar cambios" : "Agregar producto",
      fields: [
        { name: "name", label: "Nombre del producto", value: p.name, placeholder: "Ej.: Harina 000", required: true },
        { name: "category", label: "Categoría", type: "select", options: PRODUCT_CATEGORIES, value: p.category || "Insumos" },
        { name: "qty", label: "Cantidad disponible", type: "number", min: 0, step: "1", value: p.qty != null ? p.qty : 0, required: true },
        { name: "min", label: "Stock mínimo", type: "number", min: 0, step: "1", value: p.min != null ? p.min : 0, required: true, note: "Cuando la cantidad sea menor o igual, verás una alerta." },
        { name: "cost", label: "Costo unitario ($)", type: "number", min: 0, step: "0.01", value: p.cost != null ? p.cost : 0, required: true }
      ],
      onSubmit(data) {
        const payload = {
          name: data.name,
          category: data.category,
          qty: Math.max(0, num(data.qty)),
          min: Math.max(0, num(data.min)),
          cost: Math.max(0, num(data.cost))
        };
        if (product) {
          const idx = state.products.findIndex((x) => x.id === product.id);
          if (idx !== -1) state.products[idx] = { ...state.products[idx], ...payload };
          toast("Producto actualizado");
        } else {
          state.products.unshift({ id: uid(), ...payload });
          toast("Producto agregado al inventario");
        }
        saveState();
        renderAll();
      }
    };
  }

  function openProductForm(product) { openModal(productForm(product)); }

  function deleteProduct(id) {
    const item = state.products.find((p) => p.id === id);
    if (!item) return;
    if (!confirm(`¿Eliminar "${item.name}" del inventario?`)) return;
    state.products = state.products.filter((p) => p.id !== id);
    saveState();
    renderAll();
    toast("Producto eliminado");
  }

  function renderProducts() {
    const search = $("#stockSearch").value.toLowerCase().trim();
    const filter = $("#stockFilter").value;

    const list = state.products.filter((p) => {
      const matchText = p.name.toLowerCase().includes(search) || p.category.toLowerCase().includes(search);
      const matchCat = filter === "all" || p.category === filter;
      return matchText && matchCat;
    });

    const body = $("#stockBody");
    body.innerHTML = list.map((p) => {
      const low = num(p.qty) <= num(p.min);
      const badge = num(p.qty) === 0
        ? `<span class="badge badge-danger">Sin stock</span>`
        : low
          ? `<span class="badge badge-warn">Stock bajo</span>`
          : `<span class="badge badge-ok">OK</span>`;
      return `<tr>
        <td><div class="cell-main">${esc(p.name)}</div><div class="cell-sub">ID ${esc(p.id.slice(-5).toUpperCase())}</div></td>
        <td>${esc(p.category)}</td>
        <td class="cell-num"><strong>${num(p.qty)}</strong></td>
        <td class="cell-num">${num(p.min)}</td>
        <td class="cell-num">${money(p.cost)}</td>
        <td class="cell-num cell-net">${money(num(p.qty) * num(p.cost))}</td>
        <td>${badge}</td>
        <td class="td-actions">
          <button class="icon-btn" data-action="edit-product" data-id="${p.id}" title="Editar" aria-label="Editar ${esc(p.name)}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>
          </button>
          <button class="icon-btn danger" data-action="delete-product" data-id="${p.id}" title="Eliminar" aria-label="Eliminar ${esc(p.name)}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>
          </button>
        </td>
      </tr>`;
    }).join("");

    $("#stockEmpty").classList.toggle("show", state.products.length === 0);
    $("#stockTable").style.display = state.products.length === 0 ? "none" : "";

    const totalValue = state.products.reduce((acc, p) => acc + num(p.qty) * num(p.cost), 0);
    const units = state.products.reduce((acc, p) => acc + num(p.qty), 0);
    $("#stockCount").textContent = state.products.length;
    $("#stockTotalValue").textContent = money(totalValue);
    $("#stockUnits").textContent = new Intl.NumberFormat("es-AR").format(units);
  }

  /* ---------------------- Eventos ---------------------- */
  const EVENT_STATUSES = ["Planificado", "En curso", "Completado", "Cancelado"];

  function eventBadge(status) {
    const map = {
      "Planificado": "badge-sand",
      "En curso": "badge-coral",
      "Completado": "badge-ok",
      "Cancelado": "badge-neutral"
    };
    return `<span class="badge ${map[status] || "badge-neutral"}">${esc(status)}</span>`;
  }

  function eventForm(event) {
    const e = event || {};
    return {
      eyebrow: event ? "Editar evento" : "Nuevo evento",
      title: event ? "Editar evento" : "Crear evento",
      submitText: event ? "Guardar cambios" : "Crear evento",
      fields: [
        { name: "name", label: "Nombre del evento", value: e.name, placeholder: "Ej.: Feria de primavera", required: true },
        { name: "date", label: "Fecha", type: "date", value: e.date, required: true },
        { name: "place", label: "Lugar", value: e.place, placeholder: "Ej.: Salón principal" },
        { name: "budget", label: "Presupuesto ($)", type: "number", min: 0, step: "0.01", value: e.budget != null ? e.budget : 0, required: true },
        { name: "status", label: "Estado", type: "select", options: EVENT_STATUSES, value: e.status || "Planificado" },
        { name: "notes", label: "Notas / detalles", type: "textarea", value: e.notes, placeholder: "Actividades, responsables, observaciones..." }
      ],
      onSubmit(data) {
        const payload = {
          name: data.name,
          date: data.date,
          place: data.place,
          budget: Math.max(0, num(data.budget)),
          status: data.status,
          notes: data.notes
        };
        if (event) {
          const idx = state.events.findIndex((x) => x.id === event.id);
          if (idx !== -1) state.events[idx] = { ...state.events[idx], ...payload };
          toast("Evento actualizado");
        } else {
          state.events.push({ id: uid(), ...payload });
          toast("Evento agregado a la agenda");
        }
        saveState();
        renderAll();
      }
    };
  }

  function openEventForm(event) { openModal(eventForm(event)); }

  function deleteEvent(id) {
    const item = state.events.find((e) => e.id === id);
    if (!item) return;
    if (!confirm(`¿Eliminar el evento "${item.name}"?`)) return;
    state.events = state.events.filter((e) => e.id !== id);
    saveState();
    renderAll();
    toast("Evento eliminado");
  }

  function changeEventStatus(id, status) {
    const item = state.events.find((e) => e.id === id);
    if (!item) return;
    item.status = status;
    saveState();
    renderAll();
    toast("Estado del evento actualizado");
  }

  function renderEvents() {
    const search = $("#eventSearch").value.toLowerCase().trim();
    const filter = $("#eventFilter").value;

    const list = state.events
      .filter((e) => {
        const matchText = e.name.toLowerCase().includes(search) || (e.place || "").toLowerCase().includes(search);
        const matchStatus = filter === "all" || e.status === filter;
        return matchText && matchStatus;
      })
      .slice()
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));

    $("#eventsList").innerHTML = list.map((e) => {
      const d = dateParts(e.date);
      const statusSelect = `<select class="input input-select" data-action="status-event" data-id="${e.id}" aria-label="Cambiar estado de ${esc(e.name)}" style="min-width:130px;padding:5px 8px;font-size:11px">
        ${EVENT_STATUSES.map((s) => `<option value="${s}" ${s === e.status ? "selected" : ""}>${s}</option>`).join("")}
      </select>`;
      return `<div class="event-card">
        <div class="event-date">
          <span class="event-date-day">${d.day}</span>
          <span class="event-date-month">${d.month}</span>
        </div>
        <div class="event-info">
          <div class="event-name">${esc(e.name)} ${eventBadge(e.status)}</div>
          <div class="event-meta">
            <span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>${esc(d.full)}</span>
            ${e.place ? `<span><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1116 0z"/><circle cx="12" cy="10" r="2.5"/></svg>${esc(e.place)}</span>` : ""}
          </div>
          ${e.notes ? `<p class="event-desc">${esc(e.notes)}</p>` : ""}
        </div>
        <div class="event-side">
          <div style="text-align:right">
            <div class="event-budget">${money(e.budget)}</div>
            <div class="event-budget-label">Presupuesto</div>
          </div>
          <div>
            ${statusSelect}
            <button class="icon-btn" data-action="edit-event" data-id="${e.id}" title="Editar" aria-label="Editar ${esc(e.name)}">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>
            </button>
            <button class="icon-btn danger" data-action="delete-event" data-id="${e.id}" title="Eliminar" aria-label="Eliminar ${esc(e.name)}">
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>
            </button>
          </div>
        </div>
      </div>`;
    }).join("");

    $("#eventsEmpty").classList.toggle("show", state.events.length === 0);
    $("#eventsList").style.display = state.events.length === 0 ? "none" : "";

    const active = state.events.filter((e) => e.status === "Planificado" || e.status === "En curso").length;
    const budget = state.events.reduce((acc, e) => acc + num(e.budget), 0);
    const upcoming = state.events
      .filter((e) => e.date && e.status !== "Completado" && e.status !== "Cancelado")
      .sort((a, b) => a.date.localeCompare(b.date))[0];

    $("#eventsActive").textContent = active;
    $("#eventsBudget").textContent = money(budget);
    $("#eventsNext").textContent = upcoming ? `${dateParts(upcoming.date).day}/${dateParts(upcoming.date).month}` : "—";
  }

  /* ---------------------- Haberes ---------------------- */
  function payrollBreakdown(e) {
    const remuneration = num(e.gross) + num(e.extras);
    const rates = state.rates;
    const retirement = remuneration * num(rates.retirement) / 100;
    const health = remuneration * num(rates.health) / 100;
    const solidary = remuneration * num(rates.solidary) / 100;
    const contributions = retirement + health + solidary;
    const taxable = Math.max(0, remuneration - contributions);
    let tax = 0;

    for (const band of rates.taxBrackets) {
      if (taxable <= num(band.from)) break;
      const upper = band.to == null ? taxable : Math.min(taxable, num(band.to));
      const slice = Math.max(0, upper - num(band.from));
      if (slice > 0) tax += slice * num(band.rate) / 100;
      if (band.to == null && num(band.fixed) > 0) tax += num(band.fixed);
    }

    tax = Math.min(Math.max(0, tax), taxable);
    const discounts = Math.max(0, num(e.discounts));
    const net = remuneration - contributions - tax - discounts;

    return { remuneration, retirement, health, solidary, contributions, taxable, tax, discounts, net };
  }

  const netPay = (e) => payrollBreakdown(e).net;

  function employeeForm(employee) {
    const p = employee || {};
    return {
      eyebrow: employee ? "Editar persona" : "Nueva persona",
      title: employee ? "Editar datos del empleado" : "Agregar persona a la nómina",
      submitText: employee ? "Guardar cambios" : "Agregar persona",
      fields: [
        { name: "name", label: "Nombre y apellido", value: p.name, placeholder: "Ej.: María González", required: true },
        { name: "role", label: "Puesto / rol", value: p.role, placeholder: "Ej.: Administración" },
        { name: "gross", label: "Haberes brutos ($)", type: "number", min: 0, step: "0.01", value: p.gross != null ? p.gross : 0, required: true },
        { name: "extras", label: "Horas extras / bonos ($)", type: "number", min: 0, step: "0.01", value: p.extras != null ? p.extras : 0, note: "Se suman al bruto." },
        { name: "discounts", label: "Descuentos ($)", type: "number", min: 0, step: "0.01", value: p.discounts != null ? p.discounts : 0, note: "Se restan del total." }
      ],
      onSubmit(data) {
        const payload = {
          name: data.name,
          role: data.role,
          gross: Math.max(0, num(data.gross)),
          extras: Math.max(0, num(data.extras)),
          discounts: Math.max(0, num(data.discounts))
        };
        if (employee) {
          const idx = state.employees.findIndex((x) => x.id === employee.id);
          if (idx !== -1) state.employees[idx] = { ...state.employees[idx], ...payload };
          toast("Haberes actualizados");
        } else {
          state.employees.unshift({ id: uid(), ...payload });
          toast("Persona agregada a la nómina");
        }
        saveState();
        renderAll();
      }
    };
  }

  function openEmployeeForm(employee) { openModal(employeeForm(employee)); }

  function ratesForm() {
    const r = state.rates;
    const fields = [
      { name: "retirement", label: "Jubilación (%)", type: "number", min: 0, max: 100, step: "0.01", value: r.retirement, required: true, note: "Aporte previsional sobre la remuneración bruta." },
      { name: "health", label: "Obra social (%)", type: "number", min: 0, max: 100, step: "0.01", value: r.health, required: true },
      { name: "solidary", label: "Fondo solidario (%)", type: "number", min: 0, max: 100, step: "0.01", value: r.solidary, required: true }
    ];

    r.taxBrackets.forEach((band, i) => {
      const label = band.to == null ? "Último tramo" : `Tramo ${i + 1}`;
      fields.push({
        name: `rate_${i}`,
        label: `${label} — alícuota (%)`,
        type: "number",
        min: 0,
        max: 100,
        step: "0.01",
        value: band.rate,
        required: true,
        note: band.to == null
          ? `Desde ${money(band.from)} · suma fija de ${money(band.fixed || 0)}`
          : `Desde ${money(band.from)} hasta ${money(band.to)}`
      });
    });

    return {
      eyebrow: "Parámetros globales",
      title: "Configurar aportes y retenciones",
      submitText: "Guardar configuración",
      fields,
      onSubmit(data) {
        const clamp = (v) => Math.min(100, Math.max(0, num(v)));
        state.rates.retirement = clamp(data.retirement);
        state.rates.health = clamp(data.health);
        state.rates.solidary = clamp(data.solidary);
        state.rates.taxBrackets.forEach((band, i) => {
          band.rate = clamp(data[`rate_${i}`]);
        });
        saveState();
        renderAll();
        toast("Aportes y retenciones actualizados");
      }
    };
  }

  function openRatesForm() { openModal(ratesForm()); }

  function deleteEmployee(id) {
    const item = state.employees.find((e) => e.id === id);
    if (!item) return;
    if (!confirm(`¿Eliminar a "${item.name}" de la nómina?`)) return;
    state.employees = state.employees.filter((e) => e.id !== id);
    saveState();
    renderAll();
    toast("Registro eliminado");
  }

  function renderPayroll() {
    const search = $("#employeeSearch").value.toLowerCase().trim();
    const list = state.employees.filter((e) =>
      e.name.toLowerCase().includes(search) || (e.role || "").toLowerCase().includes(search)
    );

    $("#payrollBody").innerHTML = list.map((e) => {
      const b = payrollBreakdown(e);
      return `<tr>
        <td><div class="cell-main">${esc(e.name)}</div><div class="cell-sub">Legajo ${esc(e.id.slice(-5).toUpperCase())}</div></td>
        <td>${esc(e.role || "—")}</td>
        <td class="cell-num">${money(e.gross)}</td>
        <td class="cell-num">${money(e.extras)}</td>
        <td class="cell-num" title="Jubilación ${money(b.retirement)} · Obra social ${money(b.health)} · Fondo solidario ${money(b.solidary)}">${money(b.contributions)}</td>
        <td class="cell-num">${money(b.tax)}</td>
        <td class="cell-num">${money(b.discounts)}</td>
        <td class="cell-num cell-net">${money(b.net)}</td>
        <td class="td-actions">
          <button class="icon-btn" data-action="edit-employee" data-id="${e.id}" title="Editar" aria-label="Editar ${esc(e.name)}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>
          </button>
          <button class="icon-btn danger" data-action="delete-employee" data-id="${e.id}" title="Eliminar" aria-label="Eliminar ${esc(e.name)}">
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>
          </button>
        </td>
      </tr>`;
    }).join("");

    $("#payrollEmpty").classList.toggle("show", state.employees.length === 0);
    $("#payrollTable").style.display = state.employees.length === 0 ? "none" : "";

    const totals = state.employees.reduce((acc, e) => {
      const b = payrollBreakdown(e);
      acc.gross += num(e.gross);
      acc.extras += num(e.extras);
      acc.contributions += b.contributions;
      acc.tax += b.tax;
      acc.discounts += b.discounts;
      acc.net += b.net;
      return acc;
    }, { gross: 0, extras: 0, contributions: 0, tax: 0, discounts: 0, net: 0 });

    $("#payrollPeople").textContent = state.employees.length;
    $("#payrollGross").textContent = money(totals.gross);
    $("#payrollDiscounts").textContent = money(totals.contributions + totals.tax + totals.discounts);
    $("#payrollNet").textContent = money(totals.net);
    $("#payrollFootGross").textContent = money(totals.gross);
    $("#payrollFootExtras").textContent = money(totals.extras);
    $("#payrollFootContributions").textContent = money(totals.contributions);
    $("#payrollFootTax").textContent = money(totals.tax);
    $("#payrollFootDiscounts").textContent = money(totals.discounts);
    $("#payrollFootNet").textContent = money(totals.net);
  }

  function exportPayroll() {
    if (!state.employees.length) {
      toast("No hay datos para exportar");
      return;
    }
    const rows = [
      ["Nombre", "Puesto", "Bruto", "Extras", "Aportes", "Ganancias", "Descuentos", "Neto"],
      ...state.employees.map((e) => {
        const b = payrollBreakdown(e);
        return [e.name, e.role || "", num(e.gross), num(e.extras), b.contributions, b.tax, b.discounts, b.net];
      })
    ];
    const csv = "\uFEFF" + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nexa-haberes.csv";
    a.click();
    URL.revokeObjectURL(url);
    toast("Nómina exportada en CSV");
  }

  /* ---------------------- Inicio ---------------------- */
  function renderHome() {
    const stockValue = state.products.reduce((acc, p) => acc + num(p.qty) * num(p.cost), 0);
    const low = state.products.filter((p) => num(p.qty) <= num(p.min));
    const upcoming = state.events
      .filter((e) => e.date && e.status !== "Completado" && e.status !== "Cancelado")
      .sort((a, b) => a.date.localeCompare(b.date));
    const totalNet = state.employees.reduce((acc, e) => acc + netPay(e), 0);

    $("#statStockValue").textContent = money(stockValue);
    $("#statStockMeta").textContent = `${state.products.length} ${state.products.length === 1 ? "producto cargado" : "productos cargados"}`;
    $("#statStockAlerts").textContent = low.length;
    $("#statStockAlertsMeta").textContent = low.length === 1 ? "Producto con stock bajo" : "Productos con stock bajo";
    $("#statEvents").textContent = upcoming.length;
    $("#statEventsMeta").textContent = upcoming.length === 1 ? "Evento en agenda" : "Eventos en agenda";
    $("#statPayroll").textContent = money(totalNet);
    $("#statPayrollMeta").textContent = `${state.employees.length} ${state.employees.length === 1 ? "persona en nómina" : "personas en nómina"}`;

    const pill = $("#topbarPill");
    const hasAlerts = low.length > 0;
    pill.classList.toggle("alert", hasAlerts);
    $("#pillText").textContent = hasAlerts ? `${low.length} alerta${low.length > 1 ? "s" : ""} de stock` : "Todo en orden";

    $("#homeLowStock").innerHTML = low.length
      ? `<div class="mini-list">${low.slice(0, 5).map((p) => {
          return `<div class="mini-item">
            <div class="mini-badge alert">!</div>
            <div class="mini-main">
              <div class="mini-name">${esc(p.name)}</div>
              <div class="mini-desc">Quedan ${num(p.qty)} unidades · mínimo ${num(p.min)}</div>
            </div>
            <div class="mini-value">${money(num(p.qty) * num(p.cost))}</div>
          </div>`;
        }).join("")}</div>`
      : `<p class="empty-hint">No hay productos con stock bajo. ¡Buen trabajo!</p>`;

    $("#homeEvents").innerHTML = upcoming.length
      ? `<div class="mini-list">${upcoming.slice(0, 5).map((e) => {
          const d = dateParts(e.date);
          return `<div class="mini-item">
            <div class="mini-badge event">${d.day}</div>
            <div class="mini-main">
              <div class="mini-name">${esc(e.name)}</div>
              <div class="mini-desc">${d.month}${e.place ? " · " + esc(e.place) : ""}</div>
            </div>
            <div class="mini-value">${money(e.budget)}</div>
          </div>`;
        }).join("")}</div>`
      : `<p class="empty-hint">Todavía no hay eventos próximos. Creá el primero desde el módulo de eventos.</p>`;
  }

  function renderAll() {
    renderHome();
    renderProducts();
    renderEvents();
    renderPayroll();
  }

  /* ---------------------- Eventos de la UI ---------------------- */
  function initEvents() {
    $$(".nav-item").forEach((btn) => btn.addEventListener("click", () => goTo(btn.dataset.view)));
    $$("[data-goto]").forEach((btn) => btn.addEventListener("click", () => goTo(btn.dataset.goto)));

    $("#menuToggle").addEventListener("click", () => {
      const open = $("#sidebar").classList.toggle("open");
      $("#menuToggle").setAttribute("aria-expanded", String(open));
    });

    $("#themeToggle").addEventListener("click", toggleTheme);

    $("#btnAddProduct").addEventListener("click", () => openProductForm(null));
    $("#btnAddProductEmpty").addEventListener("click", () => openProductForm(null));
    $("#btnAddEvent").addEventListener("click", () => openEventForm(null));
    $("#btnAddEventEmpty").addEventListener("click", () => openEventForm(null));
    $("#btnAddEmployee").addEventListener("click", () => openEmployeeForm(null));
    $("#btnAddEmployeeEmpty").addEventListener("click", () => openEmployeeForm(null));
    $("#btnPayrollSettings").addEventListener("click", openRatesForm);
    $("#btnExportPayroll").addEventListener("click", exportPayroll);

    ["stockSearch", "stockFilter", "eventSearch", "eventFilter", "employeeSearch"].forEach((id) => {
      $("#" + id).addEventListener("input", renderAll);
      $("#" + id).addEventListener("change", renderAll);
    });

    document.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-action]");
      if (!btn) return;
      const { action, id } = btn.dataset;

      if (action === "edit-product") openProductForm(state.products.find((p) => p.id === id));
      if (action === "delete-product") deleteProduct(id);
      if (action === "edit-event") openEventForm(state.events.find((e) => e.id === id));
      if (action === "delete-event") deleteEvent(id);
      if (action === "edit-employee") openEmployeeForm(state.employees.find((e) => e.id === id));
      if (action === "delete-employee") deleteEmployee(id);
    });

    document.addEventListener("change", (ev) => {
      const sel = ev.target.closest('[data-action="status-event"]');
      if (sel) changeEventStatus(sel.dataset.id, sel.value);
    });

    $("#modalClose").addEventListener("click", closeModal);
    $("#modalCancel").addEventListener("click", closeModal);
    $("#modalBackdrop").addEventListener("mousedown", (ev) => {
      if (ev.target === $("#modalBackdrop")) closeModal();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && $("#modalBackdrop").classList.contains("open")) closeModal();
    });

    $("#modalForm").addEventListener("submit", (ev) => {
      ev.preventDefault();
      if (!modalConfig) return;
      const data = readForm();
      if (!validateForm(data, modalConfig.fields)) return;
      const onSubmit = modalConfig.onSubmit;
      closeModal();
      onSubmit(data);
    });
  }

  function initTheme() {
    let saved = null;
    try { saved = localStorage.getItem("nexa-theme"); } catch (err) { /* sin almacenamiento */ }
    const dark = saved === "dark" || (!saved && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.body.classList.toggle("dark", dark);
  }

  function toggleTheme() {
    const dark = document.body.classList.toggle("dark");
    try { localStorage.setItem("nexa-theme", dark ? "dark" : "light"); } catch (err) { /* sin almacenamiento */ }
  }

  function initDate() {
    const now = new Date();
    const formatted = new Intl.DateTimeFormat("es-AR", {
      weekday: "long", day: "numeric", month: "long", year: "numeric"
    }).format(now);
    $("#sidebarDate").textContent = formatted;
  }

  /* ---------------------- Arranque ---------------------- */
  initTheme();
  initEvents();
  initDate();
  renderAll();
})();
