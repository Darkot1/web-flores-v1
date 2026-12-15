/**
 * Arranque y orquestación del jardín vivo.
 */
import "@fontsource-variable/fraunces/soft.css";
import "@fontsource/figtree/400.css";
import "@fontsource/figtree/600.css";
import "@fontsource/caveat/500.css";

import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/hero.css";
import "./styles/calendar.css";
import "./styles/garden.css";
import "./styles/photos.css";
import "./styles/letters.css";
import "./styles/dialogs.css";

import { config } from "./config.js";
import { createStorage, isSharedConfigured, readGardenCode, rememberGardenCode } from "./lib/storage.js";
import { createStore } from "./lib/store.js";
import { createAmbientMusic } from "./lib/audio.js";
import { setupReveal } from "./lib/motion.js";
import { formatLong, formatMonth } from "./lib/dates.js";
import { ensureGardenSprite } from "./garden/symbols.js";
import { createGarden, phaseAt } from "./garden/renderer.js";
import { mountIntro, mountStemPath } from "./components/intro.js";
import { renderGardenCounters, renderHeroCounter } from "./components/counters.js";
import { createCalendar } from "./components/calendar.js";
import { createMemorySheet } from "./components/memory-sheet.js";
import { createTimeline } from "./components/timeline.js";
import { createLetters } from "./components/letters.js";
import { createLetterComposer } from "./components/letter-composer.js";
import { createSettings, askGardenCode } from "./components/settings.js";
import { showToast } from "./components/toast.js";
import { mountClosing } from "./components/closing.js";
import { createPhotoSession, createPhotoViewer } from "./components/photo-session.js";
import { createLocalStorage } from "./lib/storage-local.js";
import { mountHeroMoments } from "./components/hero-moments.js";
import { mountCelebration } from "./components/celebration.js";
import { mountNavIndicators } from "./components/nav-indicator.js";
import { watchFormFields } from "./lib/form-fields.js";

// Todo campo creado después tendrá name/id (consola sin "issues" de formularios).
watchFormFields();
// Los avisos push se quitaron: desinstala el service worker que quedó en los dispositivos que los activaron.
navigator.serviceWorker?.getRegistrations().then((list) => list.forEach((r) => r.unregister())).catch(() => {});

/**
 * Primera vez en el jardín compartido: si la nube está vacía y este
 * dispositivo tenía recuerdos o cartas guardados en local, los sube.
 */
const MOVED_KEY = "jardin:moved-to-shared";
const moveLocalToShared = async (store, storage) => {
  try {
    if (localStorage.getItem(MOVED_KEY)) return 0;
  } catch {
    return 0;
  }
  const local = createLocalStorage();
  const [memories, letters, settings] = await Promise.all([local.listMemories(), local.listLetters(), local.getSettings()]);
  const remoteEmpty = !store.memories().length && store.letters().every((l) => !l.createdAt);
  if (!remoteEmpty || (!memories.length && !letters.length)) {
    try {
      localStorage.setItem(MOVED_KEY, new Date().toISOString());
    } catch {
      /* ignorar */
    }
    return 0;
  }
  for (const memory of memories) {
    // Fotos guardadas solo en este navegador: se suben también.
    if (memory.photo?.path?.startsWith("local/") && local.photos) {
      try {
        const [full, thumb] = await Promise.all([local.photos.blob(memory.photo.path), local.photos.blob(memory.photo.thumb)]);
        const [path, thumbPath] = full && thumb ? await storage.photos.upload([full, thumb]) : [];
        memory.photo = path ? { ...memory.photo, path, thumb: thumbPath } : null;
      } catch {
        memory.photo = null;
      }
    }
    await storage.saveMemory(memory);
  }
  for (const letter of letters) await storage.saveLetter(letter);
  if (Object.keys(settings).length) await storage.saveSettings({ ...settings, ...(await storage.getSettings()) });
  try {
    localStorage.setItem(MOVED_KEY, new Date().toISOString());
  } catch {
    /* ignorar */
  }
  await store.load();
  return memories.length + letters.length;
};

const $ = (selector) => document.querySelector(selector);

const setupMusic = () => {
  const button = $("[data-music]");
  const label = $("[data-music-label]");
  const music = createAmbientMusic(config.music);
  button.addEventListener("click", async () => {
    const next = !music.playing;
    button.setAttribute("aria-pressed", String(next));
    button.classList.toggle("is-on", next);
    label.textContent = next ? "Pausar música" : "Música";
    try {
      if (next) await music.play();
      else await music.pause();
    } catch {
      button.setAttribute("aria-pressed", "false");
      button.classList.remove("is-on");
      label.textContent = "Música no disponible";
    }
  });
};

const setupTheme = () => {
  const button = $("[data-theme-toggle]");
  const label = $("[data-theme-label]");
  const meta = document.querySelector('meta[name="theme-color"]');
  const apply = (theme, { save = false } = {}) => {
    document.documentElement.dataset.theme = theme;
    const dark = theme === "dark";
    button.setAttribute("aria-pressed", String(dark));
    button.setAttribute("aria-label", dark ? "Modo oscuro activado. Cambiar a modo claro" : "Cambiar a modo oscuro");
    label.textContent = dark ? "Día" : "Noche";
    meta?.setAttribute("content", dark ? "#1d0f28" : "#fbf6ec");
    if (save) {
      try {
        localStorage.setItem("jardin:theme", theme);
      } catch {
        /* ignorar */
      }
    }
    document.dispatchEvent(new CustomEvent("themechange", { detail: { theme } }));
  };
  apply(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  button.addEventListener("click", () => apply(document.documentElement.dataset.theme === "dark" ? "light" : "dark", { save: true }));
};

const setupNav = () => {
  const topbar = document.querySelector(".topbar");
  const onScroll = () => topbar.classList.toggle("is-scrolled", window.scrollY > 40);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
  const links = [...document.querySelectorAll("[data-nav]")];
  const sections = links.map((a) => document.getElementById(a.dataset.nav));
  if (!("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const link = links.find((a) => a.dataset.nav === entry.target.id);
        links.forEach((a) => a.removeAttribute("aria-current"));
        link.setAttribute("aria-current", "location");
        link.classList.add("is-visited");
        document.body.dataset.act = entry.target.id;
      }
    },
    { rootMargin: "-45% 0px -50% 0px" },
  );
  sections.forEach((s) => s && observer.observe(s));
};

const fillCopy = () => {
  document.title = config.title;
  document.querySelector(".brand__text").textContent = config.title;
  document.querySelector(".brand").setAttribute("aria-label", `${config.title}, ir al inicio`);
  $("[data-soil-title]").textContent = config.memories.title;
  $("[data-soil-body]").textContent = config.memories.body;
  $("[data-letters-title]").textContent = config.letters.title;
  $("[data-letters-body]").textContent = config.letters.body;
  $("[data-closing-phrase]").textContent = config.closing.phrase;
  $("[data-closing-body]").textContent = config.closing.body;
};

const BAD_KEY = "jardin:bad-code";

/** Conecta con el jardín compartido. Devuelve "invalid" si la llave ya no vale, "offline" si no se pudo. */
const connectStorage = async (statusNode, code) => {
  const onStatus = (status) => {
    statusNode.dataset.status = status;
    statusNode.closest(".settings-btn")?.setAttribute("data-status", status);
    statusNode.textContent =
      status === "offline" ? "Sin conexión: lo guardado espera aquí y se sincroniza al volver." : "Jardín compartido · sincronizado";
  };
  if (!isSharedConfigured()) return createStorage();
  try {
    return await createStorage({ code, onStatus });
  } catch (error) {
    return error.code === "invalid_code" ? "invalid" : "offline";
  }
};

/**
 * Jardín cerrado: quien entra sin la llave solo ve una margarita creciendo.
 * No se pinta ni se pide nada privado.
 */
const showLocked = () => {
  document.body.classList.add("is-locked");
  document.title = "Un jardín";
  let badKey = false;
  try {
    badKey = Boolean(sessionStorage.getItem(BAD_KEY));
    sessionStorage.removeItem(BAD_KEY);
  } catch {
    /* ignorar */
  }
  mountIntro({
    root: $("#inicio"),
    config: {
      name: "Está creciendo",
      intro: {
        eyebrow: "Un jardín secreto",
        phrase: "Aquí crece algo bonito.",
        body: badKey ? "Esa llave ya no abre este jardín." : "Solo dos personas tienen la llave.",
      },
    },
  });
  const counter = $("[data-hero-counter]");
  const open = Object.assign(document.createElement("button"), { type: "button", className: "btn btn--ghost hero__key", textContent: "Tengo la llave" });
  counter.replaceChildren(open);
  open.addEventListener("click", async () => {
    let invalid = false;
    for (;;) {
      const code = await askGardenCode({ invalid });
      if (!code) return;
      try {
        await createStorage({ code });
        rememberGardenCode(code);
        window.location.reload();
        return;
      } catch (error) {
        if (error.code !== "invalid_code") {
          showToast("No pude conectar. Revisa la conexión.", { tone: "error" });
          return;
        }
        invalid = true;
      }
    }
  });
  setupTheme();
  setupMusic();
};

/** Enlaces viejos (#semilla, #tierra) siguen funcionando. */
const redirectLegacyHash = () => {
  const legacy = { "#semilla": "#inicio", "#tierra": "#recuerdos" };
  const target = legacy[window.location.hash];
  if (!target) return;
  history.replaceState(null, "", target);
  requestAnimationFrame(() => document.querySelector(target)?.scrollIntoView());
};

const boot = async () => {
  redirectLegacyHash();
  const code = isSharedConfigured() ? readGardenCode() : null;
  if (isSharedConfigured() && !code) {
    showLocked();
    return;
  }
  fillCopy();
  ensureGardenSprite();
  mountIntro({ root: $("#inicio"), config });
  mountStemPath($("[data-stem-path]"));
  setupTheme();
  setupMusic();
  setupNav();
  setupReveal();
  mountNavIndicators();

  const statusNode = $("[data-save-status]");
  const storage = await connectStorage(statusNode, code);
  if (storage === "offline") {
    // Sin conexión y sin copia: no mostramos nada privado, solo reintentar.
    document.body.classList.add("is-locked");
    $("[data-hero-body]").textContent = "No hay conexión. Vuelve a intentarlo en un momento.";
    const retry = Object.assign(document.createElement("button"), { type: "button", className: "btn btn--ghost hero__key", textContent: "Reintentar" });
    retry.addEventListener("click", () => window.location.reload());
    $("[data-hero-counter]").replaceChildren(retry);
    return;
  }
  if (storage === "invalid") {
    // La llave guardada ya no vale (p. ej. la cambió el otro): se cierra el jardín.
    rememberGardenCode(null);
    try {
      sessionStorage.setItem(BAD_KEY, "1");
      localStorage.removeItem("jardin:shared-cache");
    } catch {
      /* ignorar */
    }
    window.location.reload();
    return;
  }
  const store = createStore(storage);
  if (store.mode === "local") statusNode.textContent = "Guardado en este dispositivo.";

  const settings = createSettings({ store });
  const openSettings = (opener) => settings.open(opener ?? document.activeElement);

  let garden = null;
  let sheet = null;
  const revealFlower = (memory) => {
    showView("garden");
    document.getElementById("recuerdos").scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => garden.reveal(memory.id), 500);
  };
  const viewer = createPhotoViewer({
    store,
    onRevealFlower: revealFlower,
    onEdit: (memory) => {
      calendar.showDate(memory.date);
      sheet.open(memory.date, document.activeElement, { editId: memory.id });
    },
  });
  sheet = createMemorySheet({
    store,
    onOpenPhoto: (memory, opener) => viewer.open(store.memoriesOn(memory.date), memory.id, opener),
    onClosed: () => garden?.clearPendingPlant(),
    onPlanted: (memory) => {
      showToast("Tu margarita ya está en el jardín.", {
        action: {
          label: "Verla",
          onClick: () => {
            showView("garden");
            garden.reveal(memory.id);
          },
        },
      });
    },
  });

  const calendar = createCalendar($("[data-calendar]"), { store, onSelectDay: (date, button) => sheet.open(date, button) });

  let letters = null;
  const openFromGarden = (item) => {
    const opener = document.activeElement;
    if (item.kind === "memory") {
      calendar.showDate(item.ref.date);
      sheet.open(item.ref.date, opener);
    } else if (item.kind === "letter") letters.open(item.id, opener);
    else if (item.kind === "cluster") sheet.openList(`${item.members.length} recuerdos · ${formatMonth(item.date)}`, item.members.map((m) => m.ref), opener);
  };

  const gardenLabel = (model) =>
    `Jardín con ${model.counts.memories} ${model.counts.memories === 1 ? "recuerdo" : "recuerdos"} y ${model.counts.letters} ${model.counts.letters === 1 ? "carta" : "cartas"}. Usa las flechas para recorrer las flores en orden.`;

  garden = createGarden($("[data-garden-day]"), {
    store,
    label: gardenLabel,
    onOpen: openFromGarden,
    onPlantFirst: () => {
      const today = store.today();
      calendar.showDate(today);
      sheet.open(today, document.activeElement);
    },
    onChooseStart: () => openSettings(),
    // Tocar la tierra del jardín → sembrar ahí un recuerdo (con fecha de hoy, editable).
    onPlantAt: (spot, opener) => sheet.open(store.today(), opener, { spot }),
  });

  mountClosing({ scene: $("[data-closing-scene]"), tally: $("[data-closing-tally]"), store });

  // El jardín sigue la hora real: lo decimos en voz baja bajo el jardín.
  const clockNode = $("[data-garden-clock]");
  const renderClock = () => {
    clockNode.textContent =
      phaseAt(new Date(), config.gardenClock) === "night" ? "Es de noche." : "Es de día.";
  };
  renderClock();
  setInterval(renderClock, 60_000);

  const timeline = createTimeline($("[data-timeline]"), {
    store,
    onOpenMemory: (memory, button) => sheet.open(memory.date, button),
    onOpenLetter: (letter, button) => letters.open(letter.id, button),
  });

  const composer = createLetterComposer({
    store,
    onSent: (letter) => {
      composer.reset();
      showToast(letter.openAt ? `Carta sellada: se podrá abrir el ${formatLong(letter.openAt)}. Su flor espera en botón.` : "Tu carta ya cuelga de la pérgola y su flor está brotando.", {
        action: {
          label: "Ver su flor",
          onClick: () => {
            showView("garden");
            garden.reveal(letter.id);
          },
        },
      });
    },
  });
  createPhotoSession($("#fotos"), { store, viewer, onRevealFlower: revealFlower });
  mountHeroMoments({
    root: $("#inicio"),
    store,
    viewer,
    onOpenDay: (date, opener) => {
      calendar.showDate(date);
      sheet.open(date, opener);
    },
    onOpenLetter: (id, opener) => letters.open(id, opener),
  });
  letters = createLetters($("#cartas"), { store, onCompose: (button) => composer.open(button) });

  // Vista Jardín | Camino
  const viewButtons = document.querySelectorAll("[data-view]");
  const showView = (view) => {
    viewButtons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
    $("[data-garden-day]").hidden = view !== "garden";
    $("[data-timeline]").hidden = view !== "path";
    if (view === "path") timeline.show();
  };
  viewButtons.forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));

  // Días especiales: se celebran solos al entrar.
  mountCelebration({
    store,
    onOpenLetter: (id) => letters.open(id),
    onShowGarden: (id) => {
      showView("garden");
      document.getElementById("recuerdos")?.scrollIntoView({ behavior: "smooth" });
      setTimeout(() => garden.reveal(id), 600);
    },
  });

  // Contadores
  const heroCounter = $("[data-hero-counter]");
  const soulCounters = $("[data-soul-counters]");
  const heroName = $("[data-hero-name]");
  const renderCounters = () => {
    heroName.textContent = store.settings().name || config.title;
    renderHeroCounter(heroCounter, store, { onChooseStart: (e) => openSettings(e?.currentTarget), notStartedText: config.intro.notStarted });
    renderGardenCounters(soulCounters, store);
  };
  store.subscribe((event) => {
    if (["load", "memories", "letters", "settings"].includes(event.type)) renderCounters();
  });
  $("[data-open-settings]").addEventListener("click", (e) => openSettings(e.currentTarget));

  await store.load().catch(() => {
    showToast("No pude leer el jardín. Lo intento de nuevo en un momento.", { tone: "error" });
  });

  // En modo compartido, traer lo que plantó el otro.
  if (store.mode === "shared") {
    moveLocalToShared(store, storage)
      .then((moved) => moved && showToast("Subí al jardín compartido lo que tenías guardado en este dispositivo."))
      .catch(() => {});
    const refresh = async () => {
      if (document.visibilityState !== "visible" || document.documentElement.classList.contains("has-modal")) return;
      const changed = await store.refresh();
      if (!changed) return;
      if (changed.planted) showToast("El jardín creció: hay algo nuevo plantado.");
      else if (changed.liked.length) {
        const name = store.settings().authors[changed.other];
        const m = changed.liked[changed.liked.length - 1];
        showToast(changed.liked.length === 1 ? `A ${name} le encantó “${m.title}” ♥` : `A ${name} le encantaron ${changed.liked.length} fotos ♥`);
      }
    };
    document.addEventListener("visibilitychange", refresh);
    setInterval(refresh, 30_000);
  }

  // Si pasa la medianoche con la página abierta, el jardín madura.
  let lastDay = store.today();
  setInterval(() => {
    if (store.today() !== lastDay) {
      lastDay = store.today();
      store.load();
    }
  }, 60_000);
};

boot();
