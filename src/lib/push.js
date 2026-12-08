/**
 * Avisos en este dispositivo (Web Push). La web instalada en la pantalla de
 * inicio recibe notificaciones sin ser una app de tienda:
 *   - Android (Chrome): funciona en el navegador y instalada.
 *   - iPhone/iPad (iOS 16.4+): solo si se añadió a la pantalla de inicio.
 */
const ON_KEY = "jardin:avisos";

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

let registration = null;
/** Registra el service worker (solo avisos, sin caché). */
export const registerServiceWorker = () => {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker
    .register("/sw.js")
    .then((r) => (registration = r))
    .catch(() => {});
  // Tocar un aviso con la web abierta: ir a su sección.
  navigator.serviceWorker.addEventListener("message", (event) => {
    if (event.data?.type !== "jardin:navigate") return;
    const url = new URL(event.data.url, location.href);
    if (url.hash) document.querySelector(url.hash)?.scrollIntoView({ behavior: "smooth" });
  });
};

const ready = async () => registration ?? (await navigator.serviceWorker.ready);

const toKey = (base64) => {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/**
 * "unsupported" | "install-first" (iPhone sin instalar) | "denied" | "on" | "off"
 */
export const pushStatus = async () => {
  if (!supported()) return isIOS() && !isStandalone() ? "install-first" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const sub = await (await ready()).pushManager.getSubscription();
    return sub && localStorage.getItem(ON_KEY) ? "on" : "off";
  } catch {
    return "off";
  }
};

export const currentEndpoint = async () => {
  try {
    if (!supported() || !localStorage.getItem(ON_KEY)) return null;
    return (await (await ready()).pushManager.getSubscription())?.endpoint ?? null;
  } catch {
    return null;
  }
};

/** Pide permiso y suscribe este dispositivo. Devuelve el nuevo estado. */
export const enablePush = async (pushApi, who) => {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = await ready();
  let sub = await reg.pushManager.getSubscription();
  const key = await pushApi.key();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
    } catch {
      throw new Error("El navegador no dejó registrar los avisos. Revisa que las notificaciones estén permitidas para el jardín y vuelve a intentarlo.");
    }
  }
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Bogota";
  await pushApi.subscribe(sub.toJSON(), who, tz);
  localStorage.setItem(ON_KEY, "1");
  return "on";
};

/** Si "En este dispositivo soy" cambia, el aviso sigue llegando a la persona correcta. */
export const refreshPushOwner = async (pushApi, who) => {
  try {
    if (!supported() || !localStorage.getItem(ON_KEY)) return;
    const sub = await (await ready()).pushManager.getSubscription();
    if (sub) await pushApi.subscribe(sub.toJSON(), who, Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    /* ignorar */
  }
};

export const disablePush = async (pushApi) => {
  localStorage.removeItem(ON_KEY);
  const sub = await (await ready()).pushManager.getSubscription();
  if (!sub) return "off";
  await pushApi.unsubscribe(sub.endpoint).catch(() => {});
  await sub.unsubscribe().catch(() => {});
  return "off";
};
