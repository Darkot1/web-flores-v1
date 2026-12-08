/**
 * Acto 3 · Cartas. Los sobres cuelgan de una pérgola, cada uno con su lacre
 * de margarita. Al abrir uno: el sobre se abre, la carta se despliega en papel
 * crema con una flor prensada distinta y caen unos pétalos.
 * Todo el texto se inserta con textContent.
 */
import { createDialog } from "./modal.js";
import { createDaisy, el, PETAL_PALETTES } from "./daisy.js";
import { showToast } from "./toast.js";
import { formatLong, formatShort } from "../lib/dates.js";
import { createRng } from "../lib/seed.js";
import { prefersReducedMotion } from "../lib/motion.js";
import { countdownText, isSealed, sealedLabel } from "../lib/sealed.js";

export const SEAL_COLORS = {
  ciruela: { fill: "#5B2E7E", light: "#C9B6F2", label: "Ciruela" },
  morado: { fill: "#7B4FBF", light: "#E8DDF7", label: "Morado" },
  rosa: { fill: "#B23F6E", light: "#F6D9E4", label: "Rosa" },
  dorado: { fill: "#C99227", light: "#FBEFC9", label: "Dorado" },
  salvia: { fill: "#5F8259", light: "#E3ECDF", label: "Salvia" },
};

const h = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const createSeal = (color = "ciruela", size = 40) => {
  const c = SEAL_COLORS[color] ?? SEAL_COLORS.ciruela;
  const svg = el("svg", { class: "seal", viewBox: "-20 -20 40 40", width: size, height: size, "aria-hidden": "true", focusable: "false" });
  const blob = [];
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    const r = 17 + (i % 2 ? 1.4 : -0.6);
    blob.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`);
  }
  svg.append(el("polygon", { points: blob.join(" "), fill: c.fill }));
  svg.append(el("circle", { r: 12.5, fill: "none", stroke: c.light, "stroke-opacity": 0.45, "stroke-width": 0.8 }));
  for (let i = 0; i < 10; i += 1) {
    svg.append(el("ellipse", { cx: 0, cy: -6, rx: 1.8, ry: 4.6, transform: `rotate(${i * 36})`, fill: c.light, opacity: 0.75 }));
  }
  svg.append(el("circle", { r: 2.6, fill: c.light, opacity: 0.9 }));
  svg.append(el("ellipse", { cx: -6, cy: -8, rx: 4, ry: 2, fill: "#fff", opacity: 0.18, transform: "rotate(-30)" }));
  return svg;
};

/** Papel de una carta (también se usa como vista previa del compositor). */
export const buildLetterPaper = (letter, authors, { preview = false } = {}) => {
  const paper = h("article", "letter-paper");
  const pressed = createDaisy({
    size: 92,
    stage: "full",
    color: letter.flower?.color ?? "morada",
    petals: letter.flower?.petals ?? 21,
    seed: letter.id ?? "preview",
    className: "letter-paper__flower",
  });
  const headingId = preview ? undefined : `letter-title-${letter.id}`;
  const title = h(preview ? "p" : "h2", "letter-paper__title", letter.title || "Sin título");
  if (headingId) title.id = headingId;
  const meta = h("p", "letter-paper__meta", `De ${authors[letter.from] ?? "—"} para ${authors[letter.to] ?? "—"} · ${letter.date ? formatLong(letter.date) : ""}`);
  paper.append(pressed, title, meta);
  if (letter.intro) paper.append(h("p", "letter-paper__intro", letter.intro));
  const body = h("div", "letter-paper__body");
  for (const para of letter.body ?? []) body.append(h("p", "", para));
  paper.append(body);
  const signature = h("p", "letter-paper__signature");
  const from = authors[letter.from] ?? "";
  const sign = (letter.signature || "").trim();
  signature.append(h("span", "letter-paper__sign", sign));
  // Si la firma ya es (o contiene) el nombre, no se repite debajo.
  if (from && !sign.toLocaleLowerCase("es").includes(from.toLocaleLowerCase("es"))) signature.append(h("span", "letter-paper__from", from));
  paper.append(signature);
  return { paper, headingId };
};

/** Pétalos que caen al abrir una carta: se eligen al escribirla. */
export const RAIN_STYLES = {
  morados: { label: "Morados", colors: ["#7B4FBF", "#9A73D8", "#5B2E7E"] },
  lavanda: { label: "Lavanda", colors: ["#C9B6F2", "#B79CEB", "#E8DDF7"] },
  dorados: { label: "Dorados", colors: ["#F2C14E", "#F8D987", "#E8A25C"] },
  blancos: { label: "Blancos", colors: ["#FFFFFF", "#FAF6FC", "#F3ECFF"] },
  mezcla: { label: "Mezcla", colors: ["#7B4FBF", "#C9B6F2", "#F2C14E", "#FAF6FC", "#F4C6D8"] },
  ninguno: { label: "Sin pétalos", colors: [] },
};

export const petalRain = (host, seed, style = "mezcla", { delay = 900 } = {}) => {
  if (prefersReducedMotion()) return;
  const colors = (RAIN_STYLES[style] ?? RAIN_STYLES.mezcla).colors;
  if (!colors.length) return;
  const rng = createRng(seed);
  for (let i = 0; i < 16; i += 1) {
    const petal = h("span", "falling-petal");
    petal.style.left = `${rng.range(4, 96)}%`;
    petal.style.background = rng.pick(colors);
    host.append(petal);
    const drift = rng.range(-60, 60);
    const spin = rng.range(-260, 260);
    const anim = petal.animate(
      [
        { transform: `translate(0, -10vh) rotate(0deg)`, opacity: 0 },
        { opacity: 1, offset: 0.1 },
        { transform: `translate(${drift}px, 95vh) rotate(${spin}deg)`, opacity: 0 },
      ],
      { duration: rng.range(3200, 5200), delay: delay + rng.range(0, 1400), easing: "cubic-bezier(.3,.1,.6,1)", fill: "both" },
    );
    anim.finished.then(() => petal.remove()).catch(() => {});
  }
};

export const createLetters = (root, { store, onCompose }) => {
  const shelf = root.querySelector("[data-letters-list]");
  const composeBtn = root.querySelector("[data-letters-compose]");
  const filterBar = root.querySelector("[data-letters-filter]");
  const status = root.querySelector("[data-letters-status]");
  const prevBtn = root.querySelector("[data-letters-prev]");
  const nextBtn = root.querySelector("[data-letters-next]");
  const reader = createDialog({ className: "letter-dialog on-dark" });
  let filter = "all";

  const sealed = (l) => isSealed(l, store.today());
  const FILTERS = (authors) => [
    { id: "all", label: "Todas", test: () => true },
    { id: "unread", label: "Sin leer", test: (l) => !store.isRead(l.id) && !sealed(l) },
    { id: "sealed", label: "Selladas", test: sealed, optional: true },
    { id: "el", label: `De ${authors.el}`, test: (l) => l.from === "el" },
    { id: "ella", label: `De ${authors.ella}`, test: (l) => l.from === "ella" },
  ];

  const updateNav = () => {
    const max = shelf.scrollWidth - shelf.clientWidth;
    prevBtn.disabled = shelf.scrollLeft <= 4;
    nextBtn.disabled = shelf.scrollLeft >= max - 4;
    root.querySelector(".pergola").classList.toggle("is-scrollable", max > 4);
  };

  const scrollByPage = (dir) => {
    shelf.scrollBy({ left: dir * shelf.clientWidth * 0.8, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  const render = () => {
    const { authors } = store.settings();
    const filters = FILTERS(authors);
    const all = store.letters();
    // Filtros (con contador)
    filterBar.replaceChildren(
      ...filters.filter((f) => !f.optional || all.some(f.test) || filter === f.id).map((f) => {
        const count = all.filter(f.test).length;
        const b = h("button", "letters-filter__btn");
        b.type = "button";
        b.setAttribute("aria-pressed", String(filter === f.id));
        b.append(h("span", "", f.label), h("span", "letters-filter__count", String(count)));
        b.addEventListener("click", () => {
          filter = f.id;
          render();
          shelf.scrollTo({ left: 0 });
        });
        return b;
      }),
    );
    const active = filters.find((f) => f.id === filter) ?? filters[0];
    // Las más nuevas primero.
    const letters = all.filter(active.test).sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
    shelf.replaceChildren();
    letters.forEach((letter, index) => {
      const li = h("li", "pergola__item");
      const rng = createRng(letter.id);
      li.style.setProperty("--swing", `${rng.range(-3, 3).toFixed(1)}deg`);
      li.style.setProperty("--string", `${Math.round(rng.range(26, 34))}px`);
      const locked = sealed(letter);
      const unread = !locked && !store.isRead(letter.id);
      const btn = h("button", `envelope${unread ? " is-unread" : ""}${locked ? " is-sealed" : ""}`);
      btn.type = "button";
      btn.dataset.letterId = letter.id;
      btn.setAttribute(
        "aria-label",
        locked
          ? `${letter.title}, ${authors[letter.from] ?? ""}. Carta sellada: ${sealedLabel(letter.openAt).toLowerCase()} (${countdownText(letter.openAt, store.today()).toLowerCase()})`
          : `${letter.title}, ${authors[letter.from] ?? ""} · ${formatShort(letter.date)}${unread ? ", sin leer" : ", leída"} (carta)`,
      );
      // Flor + papel + sobre en un mismo envoltorio con capas fijas: al pasar el
      // ratón se mueve el envoltorio entero y la flor sigue detrás del sobre.
      const art = h("span", "envelope__art");
      const body = h("span", "envelope__body");
      // La flor de la carta asoma detrás del sobre: es la misma que crece en el jardín.
      const flower = createDaisy({ size: 40, stage: locked ? "bud" : "full", color: letter.flower?.color ?? "morada", petals: letter.flower?.petals ?? 21, seed: letter.id, className: "envelope__flower" });
      body.append(h("span", "envelope__flap"), createSeal(letter.sealColor, 34));
      body.querySelector(".seal").classList.add("envelope__seal");
      art.append(flower, h("span", "envelope__paper"), body);
      const label = h("span", "envelope__label");
      const titleEl = h("span", "envelope__title", letter.title);
      titleEl.title = letter.title;
      label.append(titleEl, h("span", "envelope__meta", locked ? `${authors[letter.from] ?? ""} · abre el ${formatShort(letter.openAt)}` : `${authors[letter.from] ?? ""} · ${formatShort(letter.date)}`));
      if (unread) label.append(h("span", "envelope__unread", "Sin leer"));
      if (locked) {
        art.append(h("span", "envelope__lock", ""));
        label.append(h("span", "envelope__countdown", countdownText(letter.openAt, store.today())));
      }
      btn.append(h("span", "envelope__string", ""), art, label);
      btn.addEventListener("click", () => openAny(letter, btn));
      li.append(btn);
      li.style.setProperty("--i", index);
      shelf.append(li);
    });
    if (!letters.length) {
      const li = h("li", "pergola__empty", filter === "unread" ? "Ya leíste todas las cartas ✿" : filter === "sealed" ? "No hay cartas esperando su día." : "Aún no hay cartas aquí.");
      shelf.append(li);
    }
    status.textContent = `${letters.length} ${letters.length === 1 ? "carta" : "cartas"}${filter === "all" ? "" : ` · ${filter === "unread" ? "sin leer" : active.label.toLowerCase()}`}`;
    requestAnimationFrame(updateNav);
  };

  // Si la carta abierta ya no está en la lista (p. ej. filtro "Sin leer"), el foco vuelve al estante.
  reader.onClose(() =>
    setTimeout(() => {
      if (document.activeElement === document.body) (shelf.querySelector(".envelope") ?? filterBar.querySelector("button"))?.focus({ preventScroll: true });
    }, 30),
  );

  prevBtn.addEventListener("click", () => scrollByPage(-1));
  nextBtn.addEventListener("click", () => scrollByPage(1));
  shelf.addEventListener("scroll", updateNav, { passive: true });
  window.addEventListener("resize", updateNav);
  // Rueda vertical → desplazamiento horizontal sobre el estante (en escritorio).
  shelf.addEventListener(
    "wheel",
    (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || shelf.scrollWidth <= shelf.clientWidth) return;
      const max = shelf.scrollWidth - shelf.clientWidth;
      if ((e.deltaY < 0 && shelf.scrollLeft <= 0) || (e.deltaY > 0 && shelf.scrollLeft >= max)) return;
      e.preventDefault();
      shelf.scrollLeft += e.deltaY;
    },
    { passive: false },
  );

  const openLetter = (letter, opener) => {
    const { authors } = store.settings();
    const stage = h("div", "letter-open");
    const envelope = h("div", "letter-envelope");
    envelope.setAttribute("aria-hidden", "true");
    const flap = h("span", "letter-envelope__flap");
    const seal = createSeal(letter.sealColor, 52);
    seal.classList.add("letter-envelope__seal");
    envelope.append(h("span", "letter-envelope__back"), flap, seal);

    const { paper, headingId } = buildLetterPaper(letter, authors);
    reader.dialog.setAttribute("aria-labelledby", headingId);
    const actions = h("div", "letter-paper__actions");
    const closeBtn = h("button", "btn btn--ghost", "Guardar en el sobre");
    closeBtn.type = "button";
    closeBtn.addEventListener("click", () => reader.close());
    actions.append(closeBtn);
    if (!letter.initial) {
      const del = h("button", "btn btn--quiet", "Borrar carta");
      del.type = "button";
      del.addEventListener("click", async () => {
        if (del.dataset.confirm !== "1") {
          del.dataset.confirm = "1";
          del.textContent = "¿Seguro? Toca otra vez para borrar";
          return;
        }
        const undo = await store.deleteLetter(letter.id);
        reader.close();
        showToast(`Carta borrada: “${letter.title}”`, undo ? { action: { label: "Deshacer", onClick: undo } } : {});
      });
      actions.append(del);
    }
    paper.append(actions);
    const rain = h("div", "petal-rain");
    rain.setAttribute("aria-hidden", "true");
    stage.append(envelope, paper, rain);
    reader.body.replaceChildren(stage);
    reader.open(opener);
    store.markRead(letter.id);

    if (prefersReducedMotion()) {
      envelope.remove();
      paper.focus?.();
      return;
    }
    // Coreografía: el lacre salta, la solapa se abre, el sobre se va hacia
    // abajo y desaparece; solo entonces sube la carta. Nunca se ven los dos.
    const OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
    seal.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(1.3)", opacity: 0 }], { duration: 240, delay: 80, fill: "forwards", easing: OUT });
    flap.animate([{ transform: "rotateX(0deg)" }, { transform: "rotateX(180deg)" }], { duration: 480, delay: 160, fill: "forwards", easing: "cubic-bezier(0.77, 0, 0.175, 1)" });
    envelope.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(48px) scale(.94)", opacity: 0 }], { duration: 300, delay: 620, fill: "forwards", easing: OUT });
    paper.animate(
      [
        { transform: "translateY(36px) scale(.96)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 520, delay: 900, fill: "backwards", easing: OUT },
    );
    petalRain(rain, letter.id, letter.flower?.rain ?? "mezcla");
    setTimeout(() => envelope.remove(), 940);
  };

  /** Carta que aún espera su día: se muestra el sobre cerrado y la cuenta atrás. */
  const openSealed = (letter, opener) => {
    const { authors } = store.settings();
    const today = store.today();
    const stage = h("div", "sealed-view");
    const envelope = h("div", "sealed-view__envelope");
    envelope.setAttribute("aria-hidden", "true");
    const sealNode = createSeal(letter.sealColor, 56);
    envelope.append(h("span", "sealed-view__flap"), sealNode, h("span", "sealed-view__lock"));
    const heading = h("h2", "sealed-view__title", letter.title);
    heading.id = `sealed-${letter.id}`;
    reader.dialog.setAttribute("aria-labelledby", heading.id);
    const days = Math.max(0, Math.round((Date.parse(letter.openAt) - Date.parse(today)) / 864e5));
    const count = h("p", "sealed-view__count");
    count.append(h("strong", "", String(days)), h("span", "", days === 1 ? " día" : " días"));
    const text = h("p", "sealed-view__text", `${authors[letter.from] ?? "Alguien"} la selló para ${authors[letter.to] ?? "ti"}. ${sealedLabel(letter.openAt)}.`);
    const hint = h("p", "sealed-view__hint", "Hasta entonces, su flor espera en botón en el jardín.");
    const actions = h("div", "letter-paper__actions");
    const ok = Object.assign(h("button", "btn btn--primary", "Esperaré ✿"), { type: "button" });
    ok.addEventListener("click", () => reader.close());
    actions.append(ok);
    // Solo quien la escribió (en su dispositivo) puede arrepentirse y borrarla.
    if (!letter.initial && store.me() && store.me() === letter.from) {
      const del = Object.assign(h("button", "btn btn--quiet", "Borrar carta"), { type: "button" });
      del.addEventListener("click", async () => {
        if (del.dataset.confirm !== "1") {
          del.dataset.confirm = "1";
          del.textContent = "¿Seguro? No se podrá recuperar";
          return;
        }
        await store.deleteLetter(letter.id);
        reader.close();
        showToast(`Carta sellada borrada: “${letter.title}”`);
      });
      actions.append(del);
    }
    stage.append(envelope, heading, count, text, hint, actions);
    reader.body.replaceChildren(stage);
    reader.open(opener);
    if (!prefersReducedMotion()) {
      // El sobre tiembla un poco: está cerrado de verdad.
      envelope.animate(
        [{ transform: "rotate(0)" }, { transform: "rotate(-4deg)" }, { transform: "rotate(3deg)" }, { transform: "rotate(-1.5deg)" }, { transform: "rotate(0)" }],
        { duration: 520, delay: 260, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    }
  };

  /** Llega su día pero aún tenemos la copia sin texto: se pide la carta completa. */
  const openAny = async (letter, opener) => {
    if (sealed(letter)) return openSealed(letter, opener);
    if (letter.hidden) {
      await store.refresh?.().catch(() => {});
      letter = store.letters().find((l) => l.id === letter.id) ?? letter;
      if (letter.hidden) {
        showToast("La carta está despertando… vuelve a intentarlo en un momento.");
        return;
      }
    }
    openLetter(letter, opener);
  };

  composeBtn?.addEventListener("click", () => onCompose(composeBtn));

  store.subscribe((event) => {
    if (["load", "letters", "settings"].includes(event.type)) render();
  });
  render();

  return {
    open(id, opener) {
      const letter = store.letters().find((l) => l.id === id);
      if (letter) openAny(letter, opener);
    },
  };
};
