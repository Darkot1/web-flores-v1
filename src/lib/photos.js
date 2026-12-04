/**
 * Fotos de los recuerdos.
 *
 * Cada foto se reduce en el navegador antes de subirla (una versión grande de
 * hasta 2048 px y una miniatura de 900 px, en WebP; JPEG si el navegador no
 * sabe generar WebP) y queda guardada en el recuerdo como { path, thumb, w, h, tw }.
 *
 * El "adaptador" lo da el almacenamiento:
 *   - modo compartido → bucket privado de Supabase con URLs firmadas
 *   - modo local      → IndexedDB de este navegador
 *   adapter.upload(blobs) → [path], adapter.sign(paths) → { path: url }, adapter.remove(paths)
 */

const FULL_MAX = 2048;
const THUMB_MAX = 900;
/** Miniaturas viejas (antes de guardar `tw`) eran de 520 px; contamos menos para que el muro prefiera la grande. */
export const LEGACY_THUMB_W = 400;

/* ───────── Fecha en que se tomó la foto (EXIF DateTimeOriginal) ───────── */

const readAscii = (view, offset, length) => {
  let out = "";
  for (let i = 0; i < length && offset + i < view.byteLength; i += 1) {
    const c = view.getUint8(offset + i);
    if (!c) break;
    out += String.fromCharCode(c);
  }
  return out;
};

/** Busca una etiqueta ASCII dentro de un IFD. Devuelve el texto o, con `pointer`, el número. */
const findTag = (view, tiff, ifd, little, tag, pointer = false) => {
  if (ifd + 2 > view.byteLength) return null;
  const entries = view.getUint16(ifd, little);
  for (let i = 0; i < entries; i += 1) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > view.byteLength) return null;
    if (view.getUint16(entry, little) !== tag) continue;
    if (pointer) return view.getUint32(entry + 8, little);
    const count = view.getUint32(entry + 4, little);
    const valueOffset = count > 4 ? tiff + view.getUint32(entry + 8, little) : entry + 8;
    return readAscii(view, valueOffset, count);
  }
  return null;
};

/** "2024:05:17 18:03:22" → "2024-05-17" (o null). */
const exifToKey = (text) => {
  const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(text ?? "");
  if (!m || m[1] === "0000") return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
};

/** Lee la fecha EXIF de un JPEG (ArrayBuffer). Pura: se prueba en Node. */
export const exifDateFromBuffer = (buffer) => {
  try {
    const view = new DataView(buffer);
    if (view.getUint16(0) !== 0xffd8) return null;
    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset);
      const size = view.getUint16(offset + 2);
      if (marker === 0xffe1 && readAscii(view, offset + 4, 4) === "Exif") {
        const tiff = offset + 10;
        const little = view.getUint16(tiff) === 0x4949;
        const ifd0 = tiff + view.getUint32(tiff + 4, little);
        const exifPointer = findTag(view, tiff, ifd0, little, 0x8769, true);
        const original = exifPointer != null ? findTag(view, tiff, tiff + exifPointer, little, 0x9003) : null;
        return exifToKey(original) ?? exifToKey(findTag(view, tiff, ifd0, little, 0x0132));
      }
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break;
      offset += 2 + size;
    }
  } catch {
    /* foto sin EXIF o recortada */
  }
  return null;
};

const localKey = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Fecha sugerida para una foto: la de la cámara, si no la del archivo. */
export const photoDate = async (file) => {
  try {
    const head = await file.slice(0, 256 * 1024).arrayBuffer();
    const exif = exifDateFromBuffer(head);
    if (exif) return exif;
  } catch {
    /* ignorar */
  }
  return file.lastModified ? localKey(file.lastModified) : null;
};

/* ───────── Reducir la imagen ───────── */

const loadImage = async (file) => {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* algunos navegadores no aceptan la opción: probamos con <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};

const encode = (canvas, quality) =>
  new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality)).then((blob) =>
    // Safari antiguo devuelve PNG al pedir WebP: entonces JPEG.
    blob && blob.type === "image/webp" ? blob : new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality + 0.04)),
  );

const toWebImage = async (source, width, height, max, quality) => {
  const scale = Math.min(1, max / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // PNG con transparencia → fondo blanco
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, w, h);
  const blob = await encode(canvas, quality);
  if (!blob) throw new Error("No se pudo preparar la foto.");
  return { blob, w, h };
};

export const prepareImage = async (file) => {
  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic|heif|gif)$/i.test(file.name)) {
    throw Object.assign(new Error("Ese archivo no es una foto."), { code: "not_image" });
  }
  let source;
  try {
    source = await loadImage(file);
  } catch {
    throw Object.assign(new Error("Este navegador no puede abrir esa foto. Prueba con JPG o PNG."), { code: "unsupported" });
  }
  const width = source.width || source.naturalWidth;
  const height = source.height || source.naturalHeight;
  const full = await toWebImage(source, width, height, FULL_MAX, 0.84);
  const thumb = await toWebImage(source, width, height, THUMB_MAX, 0.8);
  source.close?.();
  return { full: full.blob, thumb: thumb.blob, w: full.w, h: full.h, tw: thumb.w };
};

/* ───────── Servicio de fotos ───────── */

const URL_CACHE = "jardin:photo-urls";
const URL_TTL = 6 * 24 * 60 * 60 * 1000; // las URLs firmadas duran 7 días

export const createPhotoService = (adapter, { persistUrls = false } = {}) => {
  const urls = new Map();
  if (persistUrls) {
    try {
      const saved = JSON.parse(localStorage.getItem(URL_CACHE)) ?? {};
      const now = Date.now();
      for (const [path, entry] of Object.entries(saved)) if (entry.exp > now) urls.set(path, entry);
    } catch {
      /* ignorar */
    }
  }
  const persist = () => {
    if (!persistUrls) return;
    try {
      // Las URLs blob: solo valen en esta pestaña: no se guardan.
      const keep = [...urls].filter(([, entry]) => !entry.local);
      localStorage.setItem(URL_CACHE, JSON.stringify(Object.fromEntries(keep)));
    } catch {
      /* sin espacio: se vuelven a firmar */
    }
  };

  let pending = new Set();
  let waiters = [];
  let timer = 0;
  const flush = async () => {
    timer = 0;
    const batch = [...pending];
    const done = waiters;
    pending = new Set();
    waiters = [];
    try {
      const signed = batch.length ? await adapter.sign(batch) : {};
      const exp = Date.now() + URL_TTL;
      for (const [path, url] of Object.entries(signed)) urls.set(path, { url, exp });
      persist();
      done.forEach(({ resolve }) => resolve());
    } catch (error) {
      done.forEach(({ reject }) => reject(error));
    }
  };

  /** Pide URLs para varias rutas (agrupa las peticiones cercanas en una sola). */
  const resolveUrls = (paths) => {
    const now = Date.now();
    const missing = paths.filter((p) => p && !(urls.get(p)?.exp > now));
    if (!missing.length) return Promise.resolve();
    missing.forEach((p) => pending.add(p));
    const promise = new Promise((resolve, reject) => waiters.push({ resolve, reject }));
    if (!timer) timer = setTimeout(flush, 30);
    return promise;
  };

  return {
    available: Boolean(adapter),
    /** Prepara y sube una foto. Devuelve lo que se guarda en el recuerdo. */
    async add(file) {
      if (!adapter) throw new Error("Las fotos no están disponibles aquí.");
      const image = await prepareImage(file);
      const [path, thumb] = await adapter.upload([image.full, image.thumb]);
      const exp = Date.now() + URL_TTL;
      // Ya tenemos los bytes: los mostramos al momento sin pedir URL.
      urls.set(path, { url: URL.createObjectURL(image.full), exp, local: true });
      urls.set(thumb, { url: URL.createObjectURL(image.thumb), exp, local: true });
      return { path, thumb, w: image.w, h: image.h, tw: image.tw };
    },
    /** URL de una ruta (o null si aún no está firmada). */
    url(path) {
      const entry = urls.get(path);
      return entry && entry.exp > Date.now() ? entry.url : null;
    },
    async urlFor(path) {
      if (!path) return null;
      await resolveUrls([path]);
      return this.url(path);
    },
    prefetch(paths) {
      return resolveUrls(paths).catch(() => {});
    },
    async remove(photo) {
      if (!adapter || !photo) return;
      const paths = [photo.path, photo.thumb].filter(Boolean);
      paths.forEach((p) => urls.delete(p));
      persist();
      await adapter.remove(paths).catch(() => {});
    },
  };
};

/* ───────── Adaptador local (IndexedDB) ───────── */

const DB_NAME = "jardin-fotos";
const STORE = "fotos";

const openDb = () =>
  new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const tx = async (mode, fn) => {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    const result = fn(store);
    t.oncomplete = () => resolve(result?.result ?? result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error("No hay espacio para guardar la foto."));
  });
};

export const createLocalPhotoAdapter = () => {
  if (typeof indexedDB === "undefined") return null;
  const objectUrls = new Map();
  return {
    async upload(blobs) {
      const paths = blobs.map((b) => `local/${crypto.randomUUID()}.${b.type === "image/webp" ? "webp" : "jpg"}`);
      await tx("readwrite", (store) => blobs.forEach((blob, i) => store.put(blob, paths[i])));
      return paths;
    },
    async sign(paths) {
      const out = {};
      const blobs = await tx("readonly", (store) => paths.map((p) => store.get(p)));
      blobs.forEach((req, i) => {
        const blob = req.result;
        if (!blob) return;
        if (!objectUrls.has(paths[i])) objectUrls.set(paths[i], URL.createObjectURL(blob));
        out[paths[i]] = objectUrls.get(paths[i]);
      });
      return out;
    },
    async blob(path) {
      return (await tx("readonly", (store) => store.get(path))) ?? null;
    },
    async remove(paths) {
      await tx("readwrite", (store) => paths.forEach((p) => store.delete(p)));
    },
  };
};
