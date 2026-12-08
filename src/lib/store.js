/**
 * Store mínimo: única fuente de verdad para calendario, jardín, camino,
 * cartas y contadores. Emite eventos con { type, freshId } para que las
 * vistas puedan animar lo recién plantado.
 */
import { config } from "../config.js";
import { initialLetters } from "../data/letters.js";
import { createId } from "./seed.js";
import { isDateKey, todayKey } from "./dates.js";
import { currentEndpoint } from "./push.js";
import { createPhotoService } from "./photos.js";

/** Una foto válida guardada en un recuerdo. */
const cleanPhoto = (photo) =>
  photo && typeof photo.path === "string" && typeof photo.thumb === "string"
    ? { path: photo.path, thumb: photo.thumb, w: Number(photo.w) || 0, h: Number(photo.h) || 0, ...(photo.tw ? { tw: Number(photo.tw) } : {}) }
    : null;

/** Al borrar, la foto espera un poco por si se pulsa "Deshacer". */
const PHOTO_GRACE_MS = 15_000;

const READ_KEY = "jardin:read-letters";

const loadRead = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(READ_KEY)) ?? []);
  } catch {
    return new Set();
  }
};

export const createStore = (storage) => {
  const listeners = new Set();
  const state = {
    mode: storage.mode,
    status: "ready",
    memories: [],
    userLetters: [],
    settings: {},
    read: loadRead(),
  };

  const photos = createPhotoService(storage.photos ?? null, { persistUrls: storage.mode === "shared" });
  const photoTimers = new Map();

  const emit = (event) => listeners.forEach((fn) => fn(event, api));

  // Avisar al otro (solo en el jardín compartido). Nunca bloquea ni lanza.
  const notifyOther = (type, items) => {
    if (!storage.push) return;
    currentEndpoint()
      .then((except) => storage.push.notify(type, items, { from: api.me(), except }))
      .catch(() => {});
  };

  const settings = () => {
    const s = state.settings;
    return {
      start: isDateKey(s.start) ? s.start : config.relationshipStart,
      // El nombre vive en los ajustes del jardín (en Supabase), no en el código.
      name: (typeof s.name === "string" && s.name.trim()) || config.name || "",
      authors: {
        el: s.authors?.el?.trim() || config.authors.el,
        ella: s.authors?.ella?.trim() || config.authors.ella,
      },
    };
  };

  const letters = () => {
    const start = settings().start;
    const base = initialLetters.map((l) => ({ ...l, date: l.date ?? start ?? todayKey() }));
    // Cartas iniciales guardadas en el jardín: su fecha sigue a la fecha de inicio.
    const saved = state.userLetters.map((l) => (l.followsStart && start ? { ...l, date: start } : l));
    return [...base, ...saved].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  };

  const guard = async (fn) => {
    try {
      return await fn();
    } catch (error) {
      emit({ type: "error", error });
      throw error;
    }
  };

  const api = {
    get mode() {
      return state.mode;
    },
    get status() {
      return state.status;
    },
    setStatus(status) {
      if (state.status === status) return;
      state.status = status;
      emit({ type: "status" });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    photos,
    today: () => todayKey(),
    /** Recuerdos con foto, del más reciente al más antiguo. */
    photoMemories: () =>
      state.memories
        .filter((m) => m.photo)
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    settings,
    memories: () => [...state.memories].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)),
    memoriesOn: (date) => api.memories().filter((m) => m.date === date),
    letters,
    isRead: (id) => state.read.has(id),
    markRead(id) {
      if (state.read.has(id)) return;
      state.read.add(id);
      try {
        localStorage.setItem(READ_KEY, JSON.stringify([...state.read]));
      } catch {
        /* ignorar */
      }
      emit({ type: "letters", read: id });
    },

    async load() {
      const [memories, userLetters, savedSettings] = await Promise.all([storage.listMemories(), storage.listLetters(), storage.getSettings()]);
      state.memories = memories;
      state.userLetters = userLetters;
      state.settings = savedSettings;
      emit({ type: "load" });
    },

    /**
     * Trae lo que cambió el otro. Devuelve false si nada cambió, o
     * { planted, liked: [recuerdos que el otro acaba de marcar con corazón] }.
     */
    async refresh() {
      const withoutLikes = () => JSON.stringify([state.memories.map(({ likes, ...m }) => m), state.userLetters, state.settings]);
      const before = withoutLikes();
      const likesBefore = new Map(state.memories.map((m) => [m.id, m.likes ?? []]));
      const all = JSON.stringify([state.memories, state.userLetters, state.settings]);
      await api.load().catch(() => {});
      if (all === JSON.stringify([state.memories, state.userLetters, state.settings])) return false;
      const other = api.me() === "el" ? "ella" : api.me() === "ella" ? "el" : null;
      const liked = other ? state.memories.filter((m) => m.likes?.includes(other) && !likesBefore.get(m.id)?.includes(other)) : [];
      return { planted: before !== withoutLikes(), liked, other };
    },

    /** Quién usa este dispositivo ("el" | "ella" | null): para los corazones. */
    me() {
      try {
        const who = localStorage.getItem("jardin:yo");
        return who === "el" || who === "ella" ? who : null;
      } catch {
        return null;
      }
    },
    setMe(who) {
      try {
        if (who === "el" || who === "ella") localStorage.setItem("jardin:yo", who);
        else localStorage.removeItem("jardin:yo");
      } catch {
        /* ignorar */
      }
      emit({ type: "likes" });
    },

    /** Da o quita el corazón de quien usa este dispositivo. Devuelve si quedó marcado. */
    async toggleLike(id, force) {
      const who = api.me();
      const memory = state.memories.find((m) => m.id === id);
      if (!who || !memory) return false;
      const liked = force ?? !(memory.likes ?? []).includes(who);
      const likes = new Set(memory.likes ?? []);
      if (liked) likes.add(who);
      else likes.delete(who);
      memory.likes = [...likes].sort();
      emit({ type: "likes", id });
      await guard(() => storage.setLike(id, who, liked));
      if (liked) notifyOther("like", [{ title: memory.title }]);
      return liked;
    },

    async saveMemory(input) {
      const existing = input.id ? state.memories.find((m) => m.id === input.id) : null;
      const memory = {
        id: existing?.id ?? createId("m"),
        date: input.date,
        title: input.title.trim().slice(0, 120) || "Un recuerdo",
        notes: (input.notes ?? "").trim().slice(0, 2000),
        author: input.author === "el" || input.author === "ella" ? input.author : null,
        isMilestone: Boolean(input.isMilestone),
        spot: input.spot ?? existing?.spot ?? null,
        photo: cleanPhoto(input.photo !== undefined ? input.photo : existing?.photo),
        likes: existing?.likes ?? [],
        createdAt: existing?.createdAt ?? new Date().toISOString(),
      };
      await guard(() => storage.saveMemory(memory));
      state.memories = [...state.memories.filter((m) => m.id !== memory.id), memory];
      // Foto cambiada o quitada: la vieja ya no hace falta.
      if (existing?.photo && existing.photo.path !== memory.photo?.path) photos.remove(existing.photo);
      emit({ type: "memories", freshId: existing ? null : memory.id, changedId: memory.id });
      if (!existing) notifyOther("memory", [{ title: memory.title }]);
      return memory;
    },

    /** Borra y devuelve una función para deshacer. */
    async deleteMemory(id) {
      const memory = state.memories.find((m) => m.id === id);
      if (!memory) return () => {};
      await guard(() => storage.deleteMemory(id));
      state.memories = state.memories.filter((m) => m.id !== id);
      if (memory.photo) photoTimers.set(id, setTimeout(() => photos.remove(memory.photo), PHOTO_GRACE_MS));
      emit({ type: "memories", removedId: id });
      return async () => {
        clearTimeout(photoTimers.get(id));
        photoTimers.delete(id);
        await guard(() => storage.saveMemory(memory));
        state.memories = [...state.memories, memory];
        emit({ type: "memories", freshId: memory.id });
      };
    },

    async saveLetter(input) {
      const letter = {
        id: createId("l"),
        date: input.date ?? todayKey(),
        title: input.title.trim().slice(0, 120) || "Una carta",
        from: input.from,
        to: input.from === "el" ? "ella" : "el",
        intro: (input.intro ?? "").trim(),
        body: input.body,
        signature: input.signature.trim(),
        flower: input.flower,
        sealColor: input.sealColor,
        openAt: input.openAt && input.openAt > todayKey() ? input.openAt : null,
        createdAt: new Date().toISOString(),
      };
      await guard(() => storage.saveLetter(letter));
      state.userLetters = [...state.userLetters, letter];
      state.read.add(letter.id);
      emit({ type: "letters", freshId: letter.id });
      notifyOther("letter", [{ title: letter.title, openAt: letter.openAt }]);
      return letter;
    },

    async deleteLetter(id) {
      const letter = state.userLetters.find((l) => l.id === id);
      if (!letter || letter.initial) return () => {};
      await guard(() => storage.deleteLetter(id));
      state.userLetters = state.userLetters.filter((l) => l.id !== id);
      emit({ type: "letters", removedId: id });
      // Una carta sellada llega sin texto: no se puede rehacer sin perderlo.
      if (letter.hidden) return null;
      return async () => {
        await guard(() => storage.saveLetter(letter));
        state.userLetters = [...state.userLetters, letter];
        emit({ type: "letters", freshId: letter.id });
      };
    },

    async saveSettings(patch) {
      const next = { ...state.settings, ...patch };
      await guard(() => storage.saveSettings(next));
      state.settings = next;
      emit({ type: "settings" });
    },

    /** Avisos push (solo jardín compartido). */
    push: storage.push ?? null,
    exportData: storage.exportData?.bind(storage),
    changeCode: storage.changeCode?.bind(storage),
    importData: storage.importData
      ? async (json) => {
          storage.importData(json);
          await api.load();
        }
      : null,
  };

  return api;
};
