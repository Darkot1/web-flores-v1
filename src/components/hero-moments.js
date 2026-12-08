/**
 * Portada: la tarjeta "Hace un año, hoy" cuando hay algo vivido un día como hoy.
 */
import { formatShort } from "../lib/dates.js";
import { onThisDay, yearsAgoText } from "../lib/moments.js";
import { fillResponsive } from "./photo-session.js";

const h = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const mountHeroMoments = ({ root, store, viewer, onOpenDay, onOpenLetter }) => {
  const momentHost = root.querySelector("[data-hero-moment]");
  let momentKey = "";

  const renderMoment = () => {
    const found = onThisDay(store.memories(), store.letters(), store.today());
    const key = found ? `${store.today()}|${found.items.map((i) => i.ref.id + i.ref.title).join(",")}` : "";
    if (key === momentKey) return;
    momentKey = key;
    momentHost.replaceChildren();
    momentHost.hidden = !found;
    if (!found) return;
    const first = found.items[0];
    const btn = h("button", "moment-card");
    btn.type = "button";
    const thumb = h("span", "moment-card__thumb");
    thumb.dataset.photoFrame = "";
    if (first.ref.photo) {
      const img = h("img", "");
      img.alt = "";
      thumb.append(img);
      fillResponsive(img, store.photos, first.ref.photo, "64px");
    } else {
      thumb.classList.add(first.kind === "letter" ? "is-letter" : "is-memory");
      thumb.innerHTML =
        first.kind === "letter"
          ? '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 7l8.5 6.5L20.5 7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
          : '<svg class="icon" viewBox="-32 -32 64 64" aria-hidden="true"><g fill="currentColor">' +
            [0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<ellipse cx="0" cy="-15" rx="5.5" ry="13" transform="rotate(${a})"/>`).join("") +
            '</g><circle r="9" fill="#F2C14E"/></svg>';
    }
    const text = h("span", "moment-card__text");
    const more = found.items.length - 1;
    text.append(
      h("span", "moment-card__kicker", yearsAgoText(found.years)),
      h("span", "moment-card__title", first.ref.title),
      h("span", "moment-card__meta", more > 0 ? `y ${more === 1 ? "algo más" : `${more} cosas más`} ese día` : first.kind === "letter" ? "Una carta" : formatShort(first.date)),
    );
    const arrow = h("span", "moment-card__arrow");
    arrow.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    btn.append(thumb, text, arrow);
    btn.setAttribute("aria-label", `${yearsAgoText(found.years)}: ${first.ref.title}. Abrir`);
    btn.addEventListener("click", () => {
      if (first.kind === "letter") onOpenLetter(first.ref.id, btn);
      else if (first.ref.photo && found.items.length === 1) viewer.open(store.photoMemories(), first.ref.id, btn);
      else onOpenDay(first.date, btn);
    });
    momentHost.append(btn);
  };

  store.subscribe((event) => {
    if (["load", "memories", "letters"].includes(event.type)) renderMoment();
  });
  // Pasada la medianoche cambia el "hoy".
  setInterval(renderMoment, 60_000);
};
