/**
 * Cartas iniciales. Se muestran siempre (no se pueden borrar desde la app).
 * Las cartas nuevas que se escriban desde la web se guardan aparte (storage).
 *
 * Formato: { id, title, date, from, to, intro, body: [párrafos], signature,
 *            flower: { color, petals }, sealColor }
 * - from / to: "el" | "ella" (los nombres se toman de Ajustes).
 * - flower.color: "morada" | "lavanda" | "blanca" | "dorada" | "ciruela"
 * - flower.petals: 13 | 16 | 21
 * - date: "YYYY-MM-DD". Si la dejas en null se usa la fecha de inicio del jardín.
 */
export const initialLetters = [
  {
    id: "carta-margaritas-moradas",
    title: "Para ti",
    date: null,
    from: "el",
    to: "ella",
    intro: "Quería decirte algo...",
    body: [
      "[carta privada]",
      "[carta privada]",
    ],
    signature: "Con todo mi cariño",
    flower: { color: "morada", petals: 21 },
    sealColor: "ciruela",
    initial: true,
  },
];
