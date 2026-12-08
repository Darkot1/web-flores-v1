/**
 * Adaptador compartido con Supabase. Se carga con import() dinámico solo si
 * existen VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.
 *
 * Seguridad: las tablas tienen RLS sin políticas (nadie las lee directo).
 * Todo pasa por funciones RPC que exigen el código privado del jardín
 * (ver supabase/schema.sql). La anon key sola no permite leer nada.
 *
 * Sin conexión: se mantiene una copia local y las escrituras pendientes se
 * reintentan al volver la conexión.
 */
import { createClient } from "@supabase/supabase-js";
import { todayKey } from "./dates.js";

const CACHE_KEY = "jardin:shared-cache";
const QUEUE_KEY = "jardin:shared-queue";

const toMemoryRow = (m) => ({ id: m.id, date: m.date, title: m.title, notes: m.notes ?? "", author: m.author, is_milestone: Boolean(m.isMilestone), spot: m.spot ?? null, photo: m.photo ?? null, likes: m.likes ?? [], created_at: m.createdAt });
const fromMemoryRow = (r) => ({ id: r.id, date: r.date, title: r.title, notes: r.notes ?? "", author: r.author, isMilestone: r.is_milestone, spot: r.spot ?? null, photo: r.photo ?? null, likes: r.likes ?? [], createdAt: r.created_at });
const toLetterRow = (l) => ({
  id: l.id, date: l.date, title: l.title, from_author: l.from, to_author: l.to, intro: l.intro ?? "",
  body: l.body, signature: l.signature, flower: l.flower, seal_color: l.sealColor, open_at: l.openAt ?? null, created_at: l.createdAt,
});
const fromLetterRow = (r) => ({
  id: r.id, date: r.date, title: r.title, from: r.from_author, to: r.to_author, intro: r.intro,
  body: r.body, signature: r.signature, flower: r.flower, sealColor: r.seal_color, createdAt: r.created_at,
  initial: Boolean(r.initial), followsStart: Boolean(r.follows_start),
  openAt: r.open_at ?? null, hidden: Boolean(r.hidden),
});

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin espacio: la nube sigue siendo la fuente de verdad */
  }
};

export const createSupabaseStorage = async ({ url, anonKey, code: initialCode, onStatus = () => {} }) => {
  let code = initialCode;
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const cache = load(CACHE_KEY, { memories: [], letters: [], settings: {} });
  let queue = load(QUEUE_KEY, []);

  const rpc = async (fn, args = {}) => {
    const { data, error } = await client.rpc(fn, { p_code: code, ...args });
    if (error) {
      const err = new Error(error.message);
      const known = /invalid_code|code_too_short|code_taken/.exec(error.message);
      err.code = known ? known[0] : "network";
      throw err;
    }
    return data;
  };

  const flush = async () => {
    if (!queue.length) return;
    const pending = [...queue];
    for (const op of pending) {
      try {
        await rpc(op.fn, op.args);
        queue = queue.filter((q) => q !== op && q.key !== op.key);
      } catch (error) {
        if (error.code === "invalid_code") throw error;
        onStatus("offline");
        break;
      }
    }
    save(QUEUE_KEY, queue);
    if (!queue.length) onStatus("synced");
  };

  const write = async (key, fn, args) => {
    queue = queue.filter((q) => q.key !== key);
    queue.push({ key, fn, args });
    save(QUEUE_KEY, queue);
    try {
      await flush();
    } catch (error) {
      if (error.code === "invalid_code") throw error;
    }
  };

  const upsert = (list, item) => {
    const i = list.findIndex((x) => x.id === item.id);
    if (i >= 0) list[i] = item;
    else list.push(item);
  };

  // Comprueba el código al conectar. Sin conexión seguimos con la copia local.
  try {
    await rpc("garden_check");
  } catch (error) {
    if (error.code === "invalid_code") throw error;
    onStatus("offline");
  }
  window.addEventListener("online", () => flush().catch(() => {}));

  // Fotos: todo pasa por la función Edge "fotos", que comprueba el código.
  const fotos = async (body) => {
    const { data, error } = await client.functions.invoke("fotos", { body: { code, ...body } });
    if (error) {
      let message = error.message;
      try {
        message = (await error.context?.json())?.error ?? message;
      } catch {
        /* ignorar */
      }
      throw Object.assign(new Error(message === "invalid_code" ? "El código del jardín no es válido." : "No pude hablar con el jardín. Revisa la conexión."), { code: message });
    }
    return data;
  };
  // Avisos: la función Edge "avisos" guarda los dispositivos y envía las notificaciones.
  const avisos = async (body) => {
    const { data, error } = await client.functions.invoke("avisos", { body: { code, ...body } });
    if (error) throw new Error("No pude hablar con el jardín para los avisos.");
    return data;
  };
  let memoryBatch = null;
  const push = {
    key: async () => (await avisos({ action: "key" })).publicKey,
    subscribe: (subscription, who, tz) => avisos({ action: "subscribe", subscription, who, tz }),
    unsubscribe: (endpoint) => avisos({ action: "unsubscribe", endpoint }),
    /** Avisa al otro. Nunca bloquea ni falla: si no hay red, simplemente no llega. */
    notify(type, items, { from = null, except = null } = {}) {
      const go = (list) => avisos({ action: "notify", type, items: list, from, except }).catch(() => {});
      // Varias fotos seguidas: un solo aviso ("plantó 3 recuerdos").
      if (type === "memory") {
        if (!memoryBatch) {
          memoryBatch = { items: [], timer: 0 };
        }
        clearTimeout(memoryBatch.timer);
        memoryBatch.items.push(...items);
        memoryBatch.timer = setTimeout(() => {
          const list = memoryBatch.items;
          memoryBatch = null;
          go(list);
        }, 4000);
        return;
      }
      go(items);
    },
  };

  const photos = {
    async upload(blobs) {
      const ext = blobs[0]?.type === "image/webp" ? "webp" : "jpg";
      const slots = await fotos({ action: "upload", count: blobs.length, ext });
      await Promise.all(
        blobs.map(async (blob, i) => {
          const { error } = await client.storage.from("fotos").uploadToSignedUrl(slots[i].path, slots[i].token, blob, { contentType: blob.type || "image/jpeg", cacheControl: "31536000" });
          if (error) throw new Error("No se pudo subir la foto. Revisa la conexión.");
        }),
      );
      return slots.map((s) => s.path);
    },
    async sign(paths) {
      const out = {};
      for (let i = 0; i < paths.length; i += 250) {
        const { urls } = await fotos({ action: "sign", paths: paths.slice(i, i + 250) });
        Object.assign(out, urls);
      }
      return out;
    },
    async remove(paths) {
      await fotos({ action: "delete", paths });
    },
  };

  return {
    mode: "shared",
    photos,
    /** Cambia la llave del jardín. El otro dispositivo tendrá que escribir la nueva. */
    async changeCode(newCode) {
      await flush();
      await rpc("change_garden_code", { p_new_code: newCode });
      code = newCode;
    },
    async listMemories() {
      try {
        await flush();
        const rows = await rpc("list_memories");
        cache.memories = rows.map(fromMemoryRow);
        save(CACHE_KEY, cache);
        onStatus(queue.length ? "offline" : "synced");
      } catch (error) {
        if (error.code === "invalid_code") throw error;
        onStatus("offline");
      }
      return structuredClone(cache.memories);
    },
    async saveMemory(memory) {
      upsert(cache.memories, memory);
      save(CACHE_KEY, cache);
      await write(`m:${memory.id}`, "save_memory", { p_memory: toMemoryRow(memory) });
      return memory;
    },
    /** Corazón de uno de los dos (atómico en el servidor). */
    async setLike(id, who, liked) {
      const memory = cache.memories.find((m) => m.id === id);
      if (memory) {
        const likes = new Set(memory.likes ?? []);
        if (liked) likes.add(who);
        else likes.delete(who);
        memory.likes = [...likes].sort();
        save(CACHE_KEY, cache);
      }
      await write(`like:${id}:${who}`, "set_like", { p_id: id, p_who: who, p_liked: liked });
    },
    async deleteMemory(id) {
      cache.memories = cache.memories.filter((m) => m.id !== id);
      save(CACHE_KEY, cache);
      await write(`m:${id}`, "delete_memory", { p_id: id });
    },
    async listLetters() {
      try {
        // El servidor no envía el texto de las cartas selladas antes de su día.
        const rows = await rpc("list_letters", { p_today: todayKey() });
        cache.letters = rows.map(fromLetterRow);
        save(CACHE_KEY, cache);
      } catch (error) {
        if (error.code === "invalid_code") throw error;
      }
      return structuredClone(cache.letters);
    },
    async saveLetter(letter) {
      upsert(cache.letters, letter);
      save(CACHE_KEY, cache);
      await write(`l:${letter.id}`, "save_letter", { p_letter: toLetterRow(letter) });
      return letter;
    },
    async deleteLetter(id) {
      cache.letters = cache.letters.filter((l) => l.id !== id);
      save(CACHE_KEY, cache);
      await write(`l:${id}`, "delete_letter", { p_id: id });
    },
    async getSettings() {
      try {
        cache.settings = (await rpc("get_settings")) ?? {};
        save(CACHE_KEY, cache);
      } catch (error) {
        if (error.code === "invalid_code") throw error;
      }
      return { ...cache.settings };
    },
    async saveSettings(settings) {
      cache.settings = { ...cache.settings, ...settings };
      save(CACHE_KEY, cache);
      await write("settings", "save_settings", { p_settings: cache.settings });
      return { ...cache.settings };
    },
    push,
  };
};
