/** Avisos discretos con acción opcional (p. ej. "Deshacer"). */
let region = null;

const ensureRegion = () => {
  if (region) return region;
  region = document.createElement("div");
  region.className = "toast-region";
  region.setAttribute("role", "status");
  region.setAttribute("aria-live", "polite");
  document.body.append(region);
  return region;
};

const MAX_TOASTS = 3;
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export const showToast = (message, { action, duration = 6000, tone = "info" } = {}) => {
  const host = ensureRegion();
  // El mismo aviso dos veces seguidas no se apila: se renueva el que ya está.
  const twin = [...host.children].find((t) => !t.classList.contains("is-leaving") && t.dataset.message === message);
  if (twin?.rearm) {
    twin.rearm();
    return twin.dismiss;
  }
  const toast = document.createElement("div");
  toast.dataset.message = message;
  toast.className = `toast toast--${tone}`;
  const text = document.createElement("p");
  text.textContent = message;
  toast.append(text);

  let timer = 0;
  const dismiss = () => {
    if (toast.classList.contains("is-leaving")) return;
    clearTimeout(timer);
    toast.classList.add("is-leaving");
    if (reduced()) {
      toast.remove();
      return;
    }
    // Se desvanece y luego cierra su hueco, así los demás bajan sin saltar.
    const out = toast.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(6px) scale(0.97)" }], { duration: 150, easing: EASE_OUT, fill: "forwards" });
    out.finished
      .then(() => {
        const h = toast.offsetHeight;
        return toast.animate([{ height: `${h}px`, marginBottom: "0px" }, { height: "0px", marginBottom: `calc(-1 * var(--space-2))`, paddingBlock: "0px" }], { duration: 180, easing: EASE_OUT, fill: "forwards" }).finished;
      })
      .catch(() => {})
      .finally(() => toast.remove());
  };
  const arm = () => {
    clearTimeout(timer);
    timer = setTimeout(dismiss, duration);
  };

  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn btn--quiet toast__action";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      dismiss();
      action.onClick();
    });
    toast.append(button);
  }
  toast.addEventListener("pointerenter", () => clearTimeout(timer));
  toast.addEventListener("pointerleave", arm);
  toast.addEventListener("focusin", () => clearTimeout(timer));
  toast.addEventListener("focusout", arm);

  toast.rearm = arm;
  toast.dismiss = dismiss;
  host.append(toast);
  arm();
  const live = [...host.children].filter((t) => !t.classList.contains("is-leaving"));
  live.slice(0, Math.max(0, live.length - MAX_TOASTS)).forEach((t) => t.dismiss?.());
  return dismiss;
};

/** Anuncio solo para lectores de pantalla. */
let announcer = null;
export const announce = (message) => {
  if (!announcer) {
    announcer = document.createElement("div");
    announcer.className = "visually-hidden";
    announcer.setAttribute("aria-live", "polite");
    document.body.append(announcer);
  }
  announcer.textContent = "";
  setTimeout(() => {
    announcer.textContent = message;
  }, 60);
};
