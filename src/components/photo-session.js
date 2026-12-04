/**
 * Sesión de fotos: un muro de fotos (polaroids) hecho de los recuerdos que
 * tienen foto. Subir fotos crea recuerdos, y cada uno florece en el jardín.
 */
import { createDialog } from "./modal.js";
import { showToast } from "./toast.js";
import { PETAL_PALETTES } from "./daisy.js";
import { formatLong } from "../lib/dates.js";
import { hashString } from "../lib/seed.js";
import { photoDate, LEGACY_THUMB_W } from "../lib/photos.js";
import { flowerColorFor } from "../garden/growth.js";

const h = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const PAGE = 24;
const MAX_BATCH = 20;
let uid = 0;

/** Pone la URL de una ruta en un <img> cuando esté lista. */
export const fillPhoto = async (img, photos, path) => {
  const ready = photos.url(path);
  if (ready) {
    img.src = ready;
    return;
  }
  try {
    const url = await photos.urlFor(path);
    if (url) img.src = url;
    else img.closest("[data-photo-frame]")?.classList.add("is-missing");
  } catch {
    img.closest("[data-photo-frame]")?.classList.add("is-missing");
  }
};

/**
 * Miniatura nítida: la foto pequeña y la grande van en srcset y el navegador
 * elige según el tamaño en pantalla y la densidad (móviles con pantalla 3x).
 */
export const fillResponsive = async (img, photos, photo, sizes) => {
  const markMissing = () => img.closest("[data-photo-frame]")?.classList.add("is-missing");
  try {
    await photos.prefetch([photo.thumb, photo.path]);
    const thumb = photos.url(photo.thumb);
    const full = photos.url(photo.path);
    if (!thumb && !full) return markMissing();
    img.sizes = sizes;
    const set = [];
    if (thumb) set.push(`${thumb} ${photo.tw || LEGACY_THUMB_W}w`);
    if (full && photo.w) set.push(`${full} ${photo.w}w`);
    img.srcset = set.join(", ");
    img.src = thumb || full;
  } catch {
    markMissing();
  }
};

/* ───────── Ver una foto en grande ───────── */

export const createPhotoViewer = ({ store, onRevealFlower, onEdit }) => {
  const titleId = `photo-view-title-${++uid}`;
  const view = createDialog({ className: "photo-view", labelledBy: titleId });
  view.panel.classList.add("on-dark");
  const frame = h("figure", "photo-view__figure");
  frame.dataset.photoFrame = "";
  const img = h("img", "photo-view__img");
  img.decoding = "async";
  const caption = h("figcaption", "photo-view__caption");
  const title = h("h2", "photo-view__title");
  title.id = titleId;
  const date = h("p", "photo-view__date");
  const notes = h("p", "photo-view__notes");
  const count = h("p", "photo-view__count");
  count.setAttribute("aria-live", "polite");
  caption.append(title, date, notes, count);
  frame.append(img, caption);

  const nav = h("div", "photo-view__nav");
  const prev = h("button", "btn btn--ghost btn--icon", "");
  prev.type = "button";
  prev.setAttribute("aria-label", "Foto anterior");
  prev.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const next = h("button", "btn btn--ghost btn--icon", "");
  next.type = "button";
  next.setAttribute("aria-label", "Foto siguiente");
  next.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const flower = h("button", "btn btn--ghost", "Ver su flor");
  flower.type = "button";
  const edit = h("button", "btn btn--primary", "Editar");
  edit.type = "button";
  const del = h("button", "btn btn--quiet photo-view__delete", "Borrar");
  del.type = "button";
  nav.append(prev, next, flower, del, edit);
  const confirm = h("div", "inline-confirm photo-view__confirm");
  confirm.setAttribute("role", "group");
  confirm.setAttribute("aria-label", "Confirmar borrado");
  const confirmText = h("p", "", "¿Borrar esta foto y su recuerdo? Su flor también se irá del jardín.");
  const confirmNo = Object.assign(h("button", "btn btn--ghost", "No, dejarla"), { type: "button" });
  const confirmYes = Object.assign(h("button", "btn btn--danger", "Sí, borrar"), { type: "button" });
  confirm.append(confirmText, confirmNo, confirmYes);
  confirm.hidden = true;
  view.body.append(frame, nav, confirm);

  let list = [];
  let index = 0;

  const show = (i) => {
    index = (i + list.length) % list.length;
    const memory = list[index];
    const { authors } = store.settings();
    title.textContent = memory.title;
    date.textContent = [formatLong(memory.date), memory.author ? authors[memory.author] : ""].filter(Boolean).join(" · ");
    notes.textContent = memory.notes;
    notes.hidden = !memory.notes;
    img.alt = memory.title;
    frame.classList.remove("is-missing");
    frame.style.setProperty("--ratio", memory.photo.w && memory.photo.h ? `${memory.photo.w} / ${memory.photo.h}` : "4 / 3");
    // Primero la miniatura (ya está en caché), luego la grande.
    img.src = store.photos.url(memory.photo.thumb) ?? "";
    fillPhoto(img, store.photos, memory.photo.path);
    count.textContent = list.length > 1 ? `${index + 1} de ${list.length}` : "";
    del.setAttribute("aria-label", `Borrar la foto y el recuerdo “${memory.title}”`);
    hideConfirm();
    prev.hidden = next.hidden = list.length < 2;
    if (view.isOpen) fit();
  };

  /** El marco toma el tamaño exacto de la foto: sin franjas vacías. */
  const fit = () => {
    const photo = list[index]?.photo;
    if (!photo) return;
    const mobile = window.innerWidth <= 640;
    const w = photo.w || 1600;
    const ph = photo.h || 1200;
    const pad = mobile ? 24 : 40;
    const maxW = Math.min(window.innerWidth - (mobile ? 24 : 96), 1500);
    for (let pass = 0; pass < 2; pass += 1) {
      const reserved = caption.offsetHeight + nav.offsetHeight + (mobile ? 56 : 88);
      const maxH = Math.max(200, window.innerHeight - reserved);
      const scale = Math.min(maxW / w, maxH / ph, mobile ? Infinity : 1.25);
      const dw = Math.round(w * scale);
      img.style.width = `${dw}px`;
      img.style.height = `${Math.round(ph * scale)}px`;
      view.panel.style.width = mobile ? "" : `${Math.max(dw + pad, 440)}px`;
    }
  };
  window.addEventListener("resize", () => view.isOpen && fit());

  function hideConfirm() {
    confirm.hidden = true;
    nav.hidden = false;
    confirmText.textContent = "¿Borrar esta foto y su recuerdo? Su flor también se irá del jardín.";
  }
  del.addEventListener("click", () => {
    nav.hidden = true;
    confirm.hidden = false;
    confirmNo.focus();
  });
  confirmNo.addEventListener("click", () => {
    hideConfirm();
    del.focus();
  });
  confirmYes.addEventListener("click", async () => {
    const memory = list[index];
    try {
      const undo = await store.deleteMemory(memory.id);
      list = list.filter((m) => m.id !== memory.id);
      showToast(`Foto borrada: “${memory.title}”`, {
        action: { label: "Deshacer", onClick: () => undo() },
      });
      if (!list.length) view.close();
      else {
        show(Math.min(index, list.length - 1));
        (list.length > 1 ? next : edit).focus();
      }
    } catch (e) {
      confirmText.textContent = `No se pudo borrar. ${e.message}`;
    }
  });
  prev.addEventListener("click", () => show(index - 1));
  next.addEventListener("click", () => show(index + 1));
  view.dialog.addEventListener("keydown", (event) => {
    if (event.target.closest("input, textarea")) return;
    if (event.key === "ArrowLeft") show(index - 1);
    if (event.key === "ArrowRight") show(index + 1);
  });
  // Deslizar en el móvil
  let touchX = null;
  frame.addEventListener("touchstart", (e) => (touchX = e.touches[0].clientX), { passive: true });
  frame.addEventListener("touchend", (e) => {
    if (touchX == null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) show(index + (dx < 0 ? 1 : -1));
  });
  flower.addEventListener("click", () => {
    const memory = list[index];
    view.close();
    setTimeout(() => onRevealFlower?.(memory), 220);
  });
  edit.addEventListener("click", () => {
    const memory = list[index];
    view.close();
    setTimeout(() => onEdit?.(memory), 220);
  });

  return {
    open(memories, memoryId, opener) {
      list = memories.filter((m) => m.photo);
      if (!list.length) return;
      show(Math.max(0, list.findIndex((m) => m.id === memoryId)));
      view.open(opener);
      fit();
      setTimeout(() => (list.length > 1 ? next : edit).focus(), 30);
    },
  };
};

/* ───────── Subir fotos ───────── */

const openUploadDialog = ({ store, files, onDone }) => {
  const titleId = `photo-upload-title-${++uid}`;
  const dialog = createDialog({ className: "settings photo-upload", labelledBy: titleId });
  const chosen = files.slice(0, MAX_BATCH);
  const title = h("h2", "settings__title", chosen.length === 1 ? "Una foto nueva" : `${chosen.length} fotos nuevas`);
  title.id = titleId;
  const intro = h("p", "photo-upload__intro", "Cada foto será un recuerdo y una flor en el jardín.");
  if (files.length > MAX_BATCH) intro.textContent += ` Subo las primeras ${MAX_BATCH}; las demás, en otra tanda.`;

  const form = h("form", "photo-upload__form");
  form.noValidate = true;
  const list = h("ul", "photo-upload__list");
  list.setAttribute("role", "list");
  const urls = [];
  const rows = chosen.map((file, i) => {
    const li = h("li", "photo-upload__item");
    const preview = h("img", "photo-upload__preview");
    const url = URL.createObjectURL(file);
    urls.push(url);
    preview.src = url;
    preview.alt = "";
    const fields = h("div", "photo-upload__fields");
    const titleLabel = h("label", "field");
    titleLabel.append(h("span", "field__label", chosen.length > 1 ? `Título de la foto ${i + 1}` : "Título"));
    const titleInput = Object.assign(h("input", "field__input"), { type: "text", maxLength: 120, placeholder: "Ej. Atardecer en la playa", autocomplete: "off" });
    titleLabel.append(titleInput);
    const dateLabel = h("label", "field");
    dateLabel.append(h("span", "field__label", "Fecha"));
    const dateInput = Object.assign(h("input", "field__input"), { type: "date", required: true, value: store.today() });
    dateLabel.append(dateInput);
    const status = h("p", "photo-upload__status");
    fields.append(titleLabel, dateLabel, status);
    li.append(preview, fields);
    list.append(li);
    // La fecha de la cámara, si la tiene.
    photoDate(file).then((key) => {
      if (key && key <= store.today() && !dateInput.dataset.touched) dateInput.value = key;
    });
    dateInput.addEventListener("input", () => (dateInput.dataset.touched = "1"));
    return { file, li, titleInput, dateInput, status, done: false };
  });

  const n = ++uid;
  const authorSet = h("fieldset", "choice-row");
  authorSet.append(h("legend", "", "¿Quién las sube?"));
  const { authors } = store.settings();
  const authorInputs = {};
  for (const [value, text] of [["el", authors.el], ["ella", authors.ella], ["", "Los dos"]]) {
    const label = h("label", "choice");
    const input = Object.assign(document.createElement("input"), { type: "radio", name: `photo-author-${n}`, value, checked: value === "" });
    authorInputs[value] = input;
    label.append(input, h("span", "", text));
    authorSet.append(label);
  }

  const progress = h("p", "photo-upload__progress");
  progress.setAttribute("aria-live", "polite");
  const actions = h("div", "sheet__actions");
  const cancel = Object.assign(h("button", "btn btn--ghost", "Cancelar"), { type: "button" });
  const submit = Object.assign(h("button", "btn btn--primary", chosen.length === 1 ? "Plantar la foto" : `Plantar ${chosen.length} fotos`), { type: "submit" });
  actions.append(cancel, submit);
  form.append(list, authorSet, progress, actions);
  dialog.body.append(title, intro, form);

  let busy = false;
  dialog.setBeforeClose(() => !busy);
  cancel.addEventListener("click", () => dialog.requestClose());

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    busy = true;
    submit.disabled = cancel.disabled = true;
    const author = Object.entries(authorInputs).find(([, input]) => input.checked)?.[0] || null;
    const planted = [];
    const pending = rows.filter((r) => !r.done);
    let failed = 0;
    for (const [i, row] of pending.entries()) {
      progress.textContent = pending.length > 1 ? `Subiendo ${i + 1} de ${pending.length}…` : "Subiendo la foto…";
      row.li.classList.add("is-uploading");
      row.status.textContent = "";
      try {
        const photo = await store.photos.add(row.file);
        const date = /^\d{4}-\d{2}-\d{2}$/.test(row.dateInput.value) ? row.dateInput.value : store.today();
        const memory = await store.saveMemory({ date, title: row.titleInput.value.trim() || "Una foto", notes: "", author, photo });
        row.done = true;
        row.li.classList.add("is-done");
        planted.push(memory);
      } catch (error) {
        failed += 1;
        row.li.classList.add("is-error");
        row.status.textContent = error.message || "No se pudo subir.";
      } finally {
        row.li.classList.remove("is-uploading");
      }
    }
    busy = false;
    submit.disabled = cancel.disabled = false;
    if (!failed) {
      dialog.close();
      onDone(planted);
      return;
    }
    progress.textContent = planted.length
      ? `${planted.length} ya están en el jardín. ${failed === 1 ? "Una no se pudo subir" : `${failed} no se pudieron subir`}: inténtalo otra vez.`
      : "No se pudo subir. Revisa la conexión e inténtalo otra vez.";
    rows.filter((r) => r.done).forEach((r) => r.li.remove());
    submit.textContent = "Reintentar";
    if (planted.length) onDone(planted, { quiet: true });
  });

  dialog.onClose(() =>
    setTimeout(() => {
      urls.forEach((u) => URL.revokeObjectURL(u));
      dialog.dialog.remove();
    }, 300),
  );
  dialog.open(document.activeElement);
  setTimeout(() => rows[0]?.titleInput.focus(), 30);
};

/* ───────── El muro de fotos ───────── */

export const createPhotoSession = (root, { store, viewer, onRevealFlower }) => {
  const wall = root.querySelector("[data-photos-list]");
  const empty = root.querySelector("[data-photos-empty]");
  const countNode = root.querySelector("[data-photos-count]");
  const hint = root.querySelector("[data-photos-hint]");
  const hintText = root.querySelector("[data-photos-hint-text]");
  const shelf = root.querySelector("[data-photos-shelf]");
  const prevBtn = root.querySelector("[data-photos-prev]");
  const nextBtn = root.querySelector("[data-photos-next]");
  const input = root.querySelector("[data-photos-input]");
  const uploadBtn = root.querySelector("[data-photos-upload]");
  let shown = PAGE;
  let memoriesNow = [];

  if (!store.photos.available) {
    uploadBtn.disabled = true;
    uploadBtn.title = "Este navegador no puede guardar fotos.";
  }

  const tile = (memory) => {
    const li = h("li", "photo-wall__item");
    const tilt = ((hashString(memory.id) % 70) - 35) / 10; // −3.5° … 3.5°
    li.style.setProperty("--tilt", `${tilt}deg`);
    const btn = h("button", "polaroid");
    btn.type = "button";
    btn.dataset.id = memory.id;
    btn.setAttribute("aria-label", `${memory.title}, ${formatLong(memory.date)}. Ver en grande`);
    const frame = h("span", "polaroid__frame");
    frame.dataset.photoFrame = "";
    const { w, h: ph } = memory.photo;
    frame.style.setProperty("--ratio", w && ph ? `${w} / ${ph}` : "4 / 3");
    const img = h("img", "polaroid__img");
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.addEventListener("load", () => frame.classList.add("is-loaded"), { once: true });
    frame.append(img);
    // Cinta washi del color de su flor
    const pin = h("span", "polaroid__tape");
    pin.style.setProperty("--tape", (PETAL_PALETTES[flowerColorFor(memory.id)] ?? PETAL_PALETTES.morada).petal);
    const caption = h("span", "polaroid__caption");
    caption.append(h("span", "polaroid__title", memory.title), h("span", "polaroid__date", formatLong(memory.date)));
    btn.append(frame, pin, caption);
    btn.addEventListener("click", () => viewer.open(store.photoMemories(), memory.id, btn));
    li.append(btn);
    fillResponsive(img, store.photos, memory.photo, "(max-width: 699px) 44vw, 300px");
    return li;
  };

  /** Columnas: 3 (2 en el móvil), o menos si hay pocas fotos, para que queden centradas. */
  const columns = () => (window.innerWidth < 700 ? 2 : 3);

  /** 2 filas × cols columnas a la vista; el resto sigue a la derecha. */
  const sizeWall = () => {
    const n = memoriesNow.length;
    const cols = Math.min(columns(), Math.max(1, n));
    wall.style.setProperty("--cols", String(cols));
    wall.style.setProperty("--rows", n > cols ? "2" : "1");
    const more = n - cols * 2;
    shelf.classList.toggle("is-scrollable", more > 0);
    hint.hidden = more <= 0;
    hintText.textContent = more === 1 ? "Desliza para ver 1 foto más" : `Desliza para ver ${more} fotos más`;
    updateEnd();
  };
  const updateEnd = () => {
    const max = wall.scrollWidth - wall.clientWidth;
    shelf.classList.toggle("at-start", wall.scrollLeft <= 4);
    shelf.classList.toggle("at-end", wall.scrollLeft >= max - 4);
    hint.classList.toggle("is-end", wall.scrollLeft >= max - 4);
  };
  const scrollByPage = (dir) => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    wall.scrollBy({ left: dir * wall.clientWidth * 0.9, behavior: reduce ? "auto" : "smooth" });
  };
  prevBtn.addEventListener("click", () => scrollByPage(-1));
  nextBtn.addEventListener("click", () => scrollByPage(1));

  /** Añade fotos de PAGE en PAGE al acercarse al final del scroll. */
  const appendMore = () => {
    if (shown >= memoriesNow.length) return;
    const next = memoriesNow.slice(shown, shown + PAGE);
    shown += next.length;
    store.photos.prefetch(next.flatMap((m) => [m.photo.thumb, m.photo.path]));
    wall.append(...next.map(tile));
  };

  const render = () => {
    memoriesNow = store.photoMemories();
    shown = Math.min(Math.max(shown, PAGE), memoriesNow.length);
    const visible = memoriesNow.slice(0, shown);
    store.photos.prefetch(visible.flatMap((m) => [m.photo.thumb, m.photo.path]));
    const scroll = wall.scrollLeft;
    wall.replaceChildren(...visible.map(tile));
    wall.hidden = !memoriesNow.length;
    empty.hidden = memoriesNow.length > 0;
    countNode.textContent = memoriesNow.length ? `${memoriesNow.length} ${memoriesNow.length === 1 ? "foto" : "fotos"}` : "";
    requestAnimationFrame(() => {
      sizeWall();
      wall.scrollLeft = scroll;
    });
  };

  wall.addEventListener(
    "scroll",
    () => {
      updateEnd();
      if (wall.scrollLeft + wall.clientWidth > wall.scrollWidth - wall.clientWidth) appendMore();
    },
    { passive: true },
  );
  window.addEventListener("resize", sizeWall);

  uploadBtn.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    if (!files.length) return;
    openUploadDialog({
      store,
      files,
      onDone: (planted, { quiet = false } = {}) => {
        wall.scrollLeft = 0; // las nuevas salen al principio
        if (quiet || !planted.length) return;
        const last = planted[planted.length - 1];
        showToast(planted.length === 1 ? "Tu foto ya florece en el jardín." : `Tus ${planted.length} fotos ya florecen en el jardín.`, {
          action: { label: "Ver su flor", onClick: () => onRevealFlower?.(last) },
        });
      },
    });
  });

  store.subscribe((event) => {
    if (event.type === "load" || event.type === "memories" || event.type === "settings") render();
  });
  render();
  return { render };
};
