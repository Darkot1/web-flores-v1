/**
 * Contadores con alma: discretos, tipográficos, sin aspecto de dashboard.
 */
import { formatLong, formatNumber, formatDuration } from "../lib/dates.js";
import { gardenAgeDays, nextMilestone } from "../garden/growth.js";
import { animate } from "motion";
import { prefersReducedMotion } from "../lib/motion.js";

// Los días cuentan hacia arriba una sola vez, al llegar; si la portada se
// repinta mientras cuentan, el número nuevo sigue la misma cuenta.
let counted = false;
let counting = null;
const countUp = (node, days) => {
  if (counting && counting.days === days) {
    counting.node = node;
    node.textContent = formatNumber(counting.value);
    return;
  }
  if (counted || prefersReducedMotion() || days < 2) {
    counted = true;
    return;
  }
  counted = true;
  const intro = document.querySelector(".is-intro");
  counting = { node, days, value: 0 };
  node.textContent = formatNumber(0);
  animate(0, days, {
    duration: 1.6,
    delay: intro ? 2.5 : 0.2,
    ease: [0.23, 1, 0.32, 1],
    onUpdate: (v) => {
      counting.value = Math.round(v);
      counting.node.textContent = formatNumber(counting.value);
    },
    onComplete: () => {
      counting.node.textContent = formatNumber(days);
      counting = null;
    },
  });
};

const plural = (n, one, many) => `${formatNumber(n)} ${n === 1 ? one : many}`;

export const renderHeroCounter = (node, store, { onChooseStart, notStartedText }) => {
  const { start } = store.settings();
  const today = store.today();
  node.replaceChildren();
  if (!start) {
    const text = document.createElement("span");
    text.textContent = notStartedText;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn--ghost hero__start-btn";
    btn.textContent = "Elegir el día en que empezó";
    btn.addEventListener("click", onChooseStart);
    node.append(text, btn);
    return;
  }
  const days = gardenAgeDays(start, today);
  if (start > today) {
    const text = document.createElement("span");
    text.textContent = `La semilla se planta el ${formatLong(start)}.`;
    node.append(text);
    return;
  }
  const number = document.createElement("strong");
  number.className = "hero__days";
  number.textContent = formatNumber(days);
  countUp(number, days);
  const label = document.createElement("span");
  label.textContent = days === 1 ? " día juntos" : " días juntos";
  const since = document.createElement("small");
  since.className = "hero__since";
  since.textContent = `Desde el ${formatLong(start)} · ${formatDuration(start, today)}`;
  node.append(number, label, since);
};

export const renderGardenCounters = (node, store) => {
  const { start } = store.settings();
  const today = store.today();
  const memories = store.memories().length;
  const letters = store.letters().length;
  // Los días juntos ya están en la portada: aquí solo lo plantado.
  const parts = [
    [memories, "recuerdo", "recuerdos"],
    [letters, "carta", "cartas"],
  ];

  const list = document.createElement("ul");
  list.className = "soul-counters__list";
  for (const [n, one, many] of parts) {
    const li = document.createElement("li");
    const strong = document.createElement("strong");
    strong.textContent = formatNumber(n);
    const span = document.createElement("span");
    span.textContent = ` ${n === 1 ? one : many}`;
    li.append(strong, span);
    list.append(li);
  }
  node.replaceChildren(list);
  const next = nextMilestone(start, today);
  if (next && start <= today) {
    const p = document.createElement("p");
    p.className = "soul-counters__next";
    p.textContent = `Faltan ${plural(next.inDays, "día", "días")} para ${next.text}.`;
    node.append(p);
  }
};
