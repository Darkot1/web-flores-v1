/**
 * Indicador que se desliza entre opciones (barra de secciones y el selector
 * Jardín | Camino) en vez de saltar de una a otra. Sigue el atributo que ya
 * marca la opción activa (aria-current / aria-pressed), así que no cambia la
 * lógica de nadie.
 */
const track = (container, selector, attr) => {
  if (!container) return;
  const indicator = document.createElement("span");
  indicator.className = "nav-indicator";
  indicator.setAttribute("aria-hidden", "true");
  container.classList.add("has-indicator");
  container.prepend(indicator);
  let placed = false;

  const place = () => {
    const active = container.querySelector(selector);
    if (!active || !active.offsetWidth) {
      indicator.style.opacity = "0";
      return;
    }
    const box = container.getBoundingClientRect();
    const r = active.getBoundingClientRect();
    if (!placed) indicator.style.transition = "none";
    indicator.style.opacity = "1";
    indicator.style.width = `${r.width}px`;
    indicator.style.height = `${r.height}px`;
    indicator.style.transform = `translate(${r.left - box.left - container.clientLeft}px, ${r.top - box.top - container.clientTop}px)`;
    if (!placed) {
      indicator.getBoundingClientRect();
      indicator.style.transition = "";
      placed = true;
    }
  };

  new MutationObserver(place).observe(container, { subtree: true, attributes: true, attributeFilter: [attr] });
  if ("ResizeObserver" in window) new ResizeObserver(place).observe(container);
  window.addEventListener("resize", place);
  document.fonts?.ready.then(place);
  place();
};

export const mountNavIndicators = () => {
  track(document.querySelector(".site-nav ol"), "a[aria-current]", "aria-current");
  track(document.querySelector(".segmented"), "[aria-pressed='true']", "aria-pressed");
};
