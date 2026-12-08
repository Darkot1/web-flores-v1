/**
 * Los días especiales se celebran solos: al entrar el día de un hito
 * (mesiversario, aniversario, 100 días…) o el día en que se abre una carta
 * sellada, aparece una tarjeta con pétalos dorados. Una vez por día y dispositivo.
 */
import { createDialog } from "./modal.js";
import { createSeal, petalRain } from "./letters.js";
import { computeMilestones, dayMilestones } from "../garden/growth.js";
import { formatLong } from "../lib/dates.js";
import { prefersReducedMotion } from "../lib/motion.js";

const SEEN_KEY = "jardin:celebrado";

const h = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const seen = () => {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY)) ?? [];
  } catch {
    return [];
  }
};
const markSeen = (key) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen(), key].slice(-40)));
  } catch {
    /* ignorar */
  }
};

/** Qué se celebra hoy. Pura: se puede probar sin DOM. */
export const celebrationFor = ({ start, today, letters }) => {
  const opening = letters.filter((l) => l.openAt === today);
  const milestone = start ? computeMilestones(start, today).find((m) => m.date === today) : null;
  // Un día redondo que coincide con un mesiversario se menciona igualmente.
  const roundDay = start ? dayMilestones(start, today).find((d) => d.date === today) : null;
  if (!milestone && !opening.length) return null;

  let big = "";
  let unit = "";
  let title = "";
  let grew = "";
  if (milestone?.kind === "tree") {
    big = "1";
    unit = "día";
    title = "Hoy empieza nuestro jardín";
    grew = "La semilla ya está en la tierra.";
  } else if (milestone?.kind === "bloom") {
    big = milestone.days.toLocaleString("es");
    unit = "días";
    title = `Hoy cumplimos ${milestone.days.toLocaleString("es")} días juntos`;
    grew = "Un árbol dorado acaba de florecer junto al camino.";
  } else if (milestone) {
    const years = milestone.n / 12;
    if (milestone.anniversary) {
      big = String(years);
      unit = years === 1 ? "año" : "años";
      title = `Hoy cumplimos ${years} ${unit} juntos`;
      grew = "El gran arco dorado ya está sobre el camino.";
    } else {
      big = String(milestone.n);
      unit = "meses";
      title = `Hoy: ${milestone.label}`;
      grew = milestone.kind === "grand" ? "Un gran arco de flores creció sobre el camino." : "Se encendió un farolillo nuevo en la guirnalda.";
    }
    if (roundDay) grew += ` Y además: ¡${roundDay.days.toLocaleString("es")} días!`;
  } else {
    title = opening.length === 1 ? "Hoy se abre una carta" : `Hoy se abren ${opening.length} cartas`;
    grew = "Estaba sellada esperando este día.";
  }
  return { key: `${today}|${milestone?.id ?? ""}|${opening.map((l) => l.id).join(",")}`, big, unit, title, grew, milestone, opening };
};

export const mountCelebration = ({ store, onOpenLetter, onShowGarden }) => {
  const dialog = createDialog({ className: "celebration", labelledBy: "celebration-title" });
  const rain = h("div", "petal-rain");
  rain.setAttribute("aria-hidden", "true");
  dialog.panel.append(rain);

  const show = (c) => {
    const { authors } = store.settings();
    const card = h("div", "celebration__card");
    if (c.big) {
      const num = h("p", "celebration__big");
      num.append(h("strong", "", c.big), h("span", "", c.unit));
      card.append(num);
    } else {
      const seal = createSeal(c.opening[0]?.sealColor ?? "ciruela", 64);
      seal.classList.add("celebration__seal");
      card.append(seal);
    }
    const title = h("h2", "celebration__title", c.title);
    title.id = "celebration-title";
    card.append(title, h("p", "celebration__text", c.grew));

    const actions = h("div", "celebration__actions");
    for (const letter of c.opening) {
      const who = authors[letter.from] ?? "Alguien";
      const note = h("p", "celebration__letter", `“${letter.title}”, de ${who}${letter.createdAt ? `, sellada el ${formatLong(letter.createdAt.slice(0, 10))}` : ""}.`);
      card.append(note);
      const open = Object.assign(h("button", "btn btn--primary", c.opening.length > 1 ? `Abrir “${letter.title}”` : "Abrir la carta"), { type: "button" });
      open.addEventListener("click", () => {
        dialog.close();
        setTimeout(() => onOpenLetter(letter.id), 200);
      });
      actions.append(open);
    }
    if (c.milestone) {
      const see = Object.assign(h("button", c.opening.length ? "btn btn--ghost" : "btn btn--primary", "Verlo en el jardín"), { type: "button" });
      see.addEventListener("click", () => {
        dialog.close();
        setTimeout(() => onShowGarden(c.milestone.id), 200);
      });
      actions.append(see);
    }
    const later = Object.assign(h("button", "btn btn--quiet", "Gracias ✿"), { type: "button" });
    later.addEventListener("click", () => dialog.close());
    actions.append(later);
    card.append(actions);

    dialog.body.replaceChildren(card);
    dialog.open();
    markSeen(c.key);
    if (!prefersReducedMotion()) petalRain(rain, c.key, "dorados", { delay: 250 });
  };

  let pending = null;
  const check = () => {
    const c = celebrationFor({ start: store.settings().start, today: store.today(), letters: store.letters() });
    if (!c || seen().includes(c.key) || dialog.dialog.open) return;
    // Que termine primero la semilla de la portada y no haya otro diálogo abierto.
    clearTimeout(pending);
    const wait = () => {
      if (document.querySelector(".is-intro") || document.querySelector("dialog[open]")) {
        pending = setTimeout(wait, 600);
        return;
      }
      pending = setTimeout(() => show(c), 500);
    };
    wait();
  };

  let loaded = false;
  store.subscribe((event) => {
    if (event.type === "load") loaded = true;
    if (loaded && ["load", "letters", "settings"].includes(event.type)) check();
  });
  // Pasada la medianoche puede empezar un día especial.
  setInterval(() => loaded && check(), 60_000);
};
