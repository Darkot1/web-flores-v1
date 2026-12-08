/**
 * Cartas selladas: se escriben hoy y no se pueden abrir hasta su día.
 * El servidor no envía su texto antes de tiempo; aquí solo se decide qué mostrar.
 */
import { addDays, addMonthsClamped, daysBetween, formatLong } from "./dates.js";

export const isSealed = (letter, today) => Boolean(letter?.openAt && letter.openAt > today);

/** "Se abre mañana", "Se abre en 12 días"… */
export const countdownText = (openAt, today) => {
  const n = daysBetween(today, openAt);
  if (n <= 0) return "Ya se puede abrir";
  if (n === 1) return "Se abre mañana";
  return `Se abre en ${n} días`;
};

/** Fechas sugeridas para sellar una carta, a partir del día en que empezó todo. */
export const sealSuggestions = (start, today) => {
  const out = [];
  if (start && start <= today) {
    const anchor = Number(start.slice(8, 10));
    // Próximo aniversario y próximo mesiversario.
    for (let n = 1; n < 1200; n += 1) {
      const date = addMonthsClamped(start, n, anchor);
      if (date <= today) continue;
      if (!out.some((s) => s.id === "month")) out.push({ id: "month", label: "Próximo mesiversario", date });
      if (n % 12 === 0) {
        out.push({ id: "year", label: `Nuestro aniversario (${n / 12} ${n / 12 === 1 ? "año" : "años"})`, date });
        break;
      }
    }
  }
  out.push({ id: "week", label: "En una semana", date: addDays(today, 7) });
  out.push({ id: "year-later", label: "En un año", date: addMonthsClamped(today, 12, Number(today.slice(8, 10))) });
  // Sin duplicados de fecha, ordenadas.
  const seen = new Set();
  return out.filter((s) => !seen.has(s.date) && seen.add(s.date)).sort((a, b) => a.date.localeCompare(b.date));
};

export const sealedLabel = (openAt) => `Se abre el ${formatLong(openAt)}`;
