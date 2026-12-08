/**
 * Momentos de la portada, sin DOM (se prueban en tests/moments.test.js).
 */

/**
 * La foto de la portada: la que tiene más corazones; si empatan, la más
 * reciente. Devuelve null si no hay fotos.
 */
export const pickFeatured = (memories) => {
  let best = null;
  for (const m of memories) {
    if (!m.photo) continue;
    const score = (m.likes ?? []).length;
    const bestScore = best ? (best.likes ?? []).length : -1;
    if (
      !best ||
      score > bestScore ||
      (score === bestScore && (m.date > best.date || (m.date === best.date && String(m.createdAt ?? "") > String(best.createdAt ?? ""))))
    ) {
      best = m;
    }
  }
  return best;
};

/**
 * "Hace un año, hoy": lo que se vivió un día como hoy en años anteriores.
 * Devuelve { years, items } con el año más cercano que tenga algo, o null.
 * El 29 de febrero se recuerda el 28 en los años que no son bisiestos.
 */
export const onThisDay = (memories, letters, today) => {
  const [y, m, d] = today.split("-").map(Number);
  const leap = (yr) => (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0;
  const matches = (key) => {
    const [ky, km, kd] = key.split("-").map(Number);
    if (ky >= y || km !== m) return false;
    if (kd === d) return true;
    return m === 2 && d === 28 && kd === 29 && !leap(y);
  };
  const items = [
    ...memories.filter((x) => matches(x.date)).map((x) => ({ kind: "memory", ref: x, date: x.date })),
    ...letters.filter((x) => x.date && matches(x.date)).map((x) => ({ kind: "letter", ref: x, date: x.date })),
  ];
  if (!items.length) return null;
  const year = Math.max(...items.map((i) => Number(i.date.slice(0, 4))));
  const sameYear = items
    .filter((i) => Number(i.date.slice(0, 4)) === year)
    // Primero las que tienen foto, luego los recuerdos, luego las cartas.
    .sort((a, b) => Number(Boolean(b.ref.photo)) - Number(Boolean(a.ref.photo)) || (a.kind === b.kind ? 0 : a.kind === "memory" ? -1 : 1));
  return { years: y - year, items: sameYear };
};

export const yearsAgoText = (years) => (years === 1 ? "Hace un año, hoy" : `Hace ${years} años, hoy`);
