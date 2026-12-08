/**
 * Portada viva: la foto favorita (la de más corazones) junto a la margarita,
 * y la tarjeta "Hace un año, hoy" cuando hay algo vivido un día como hoy.
 */
import { animate } from "motion";
import { formatShort } from "../lib/dates.js";
import { prefersReducedMotion } from "../lib/motion.js";
import { pickFeatured, onThisDay, yearsAgoText } from "../lib/moments.js";
import { fillResponsive } from "./photo-session.js";

const h = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const HEART = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 20.3s-7.4-4.5-9.2-9C1.5 8 3.5 4.6 7 4.6c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.5 0 5.5 3.4 4.2 6.7-1.8 4.5-9.2 9-9.2 9z" fill="currentColor" /></svg>';

export const mountHeroMoments = ({ root, store, viewer, onOpenDay, onOpenLetter }) => {
  const art = root.querySelector("[data-hero-art]");
  const momentHost = root.querySelector("[data-hero-moment]");
  let featuredId = null;
  let photoNode = null;
  let momentKey = "";

  const renderPhoto = () => {
    const featured = pickFeatured(store.memories());
    const id = featured?.id ?? null;
    if (id === featuredId) {
      if (featured && photoNode) paintHearts(featured);
      return;
    }
    featuredId = id;
    const old = photoNode;
    photoNode = null;
    if (old) {
      if (prefersReducedMotion()) old.remove();
      else animate(old, { opacity: 0, scale: 0.96 }, { duration: 0.18, ease: [0.23, 1, 0.32, 1] }).then(() => old.remove());
    }
    art.classList.toggle("has-photo", Boolean(featured));
    if (!featured) return;

    const btn = h("button", "hero-photo");
    btn.type = "button";
    btn.dataset.id = featured.id;
    btn.setAttribute("aria-label", `${featured.title}, ${formatShort(featured.date)}. Ver en grande`);
    const frame = h("span", "hero-photo__frame");
    frame.dataset.photoFrame = "";
    const img = h("img", "hero-photo__img");
    img.alt = "";
    img.decoding = "async";
    img.fetchPriority = "high";
    frame.append(img);
    const caption = h("span", "hero-photo__caption");
    const hearts = h("span", "hero-photo__hearts");
    caption.append(h("span", "hero-photo__title", featured.title), hearts);
    btn.append(frame, caption);
    btn.addEventListener("click", () => viewer.open(store.photoMemories(), featured.id, btn));
    art.prepend(btn);
    photoNode = btn;
    paintHearts(featured);

    const show = () => {
      if (prefersReducedMotion()) return;
      // Llega como una foto que alguien deja sobre la mesa: un resorte suave.
      animate(btn, { opacity: [0, 1], scale: [0.92, 1], rotate: [-6, 3] }, { type: "spring", duration: 0.7, bounce: 0.22 });
    };
    if (img.complete && img.naturalWidth) show();
    else img.addEventListener("load", show, { once: true });
    fillResponsive(img, store.photos, featured.photo, "(max-width: 899px) 62vw, 420px");
  };

  const paintHearts = (memory) => {
    const hearts = photoNode?.querySelector(".hero-photo__hearts");
    if (!hearts) return;
    const n = (memory.likes ?? []).length;
    hearts.innerHTML = n ? HEART.repeat(n) : "";
    hearts.hidden = !n;
  };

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
    if (["load", "memories", "likes"].includes(event.type)) renderPhoto();
    if (["load", "memories", "letters"].includes(event.type)) renderMoment();
  });
  // Pasada la medianoche cambia el "hoy".
  setInterval(renderMoment, 60_000);
};
