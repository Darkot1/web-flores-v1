import { test } from "node:test";
import assert from "node:assert/strict";
import { pickFeatured, onThisDay, yearsAgoText } from "../src/lib/moments.js";

const photo = { path: "a", thumb: "b" };

test("pickFeatured: gana la que tiene más corazones", () => {
  const m = [
    { id: "a", date: "2026-05-01", photo, likes: ["el"] },
    { id: "b", date: "2026-01-01", photo, likes: ["el", "ella"] },
    { id: "c", date: "2026-09-01", photo, likes: [] },
  ];
  assert.equal(pickFeatured(m).id, "b");
});

test("pickFeatured: si empatan, la más reciente; ignora recuerdos sin foto", () => {
  const m = [
    { id: "a", date: "2026-05-01", photo },
    { id: "b", date: "2026-07-01", photo },
    { id: "c", date: "2026-12-01" },
  ];
  assert.equal(pickFeatured(m).id, "b");
  assert.equal(pickFeatured([{ id: "x", date: "2026-01-01" }]), null);
});

test("onThisDay: el año más cercano con algo ese día", () => {
  const memories = [
    { id: "a", date: "2024-12-08", title: "A" },
    { id: "b", date: "2025-12-08", title: "B" },
    { id: "c", date: "2025-12-09", title: "C" },
    { id: "d", date: "2026-12-08", title: "Hoy mismo" },
  ];
  const letters = [{ id: "l", date: "2025-12-08", title: "Carta" }];
  const r = onThisDay(memories, letters, "2026-12-08");
  assert.equal(r.years, 1);
  assert.deepEqual(r.items.map((i) => i.ref.id), ["b", "l"]);
  assert.equal(onThisDay(memories, [], "2026-12-10"), null);
});

test("onThisDay: las fotos van primero y el 29 de febrero se recuerda el 28", () => {
  const memories = [
    { id: "a", date: "2025-03-01", title: "A" },
    { id: "b", date: "2025-03-01", title: "B", photo },
    { id: "f", date: "2024-02-29", title: "Bisiesto" },
  ];
  assert.equal(onThisDay(memories, [], "2026-03-01").items[0].ref.id, "b");
  assert.equal(onThisDay(memories, [], "2026-02-28").items[0].ref.id, "f");
  assert.equal(onThisDay(memories, [], "2028-02-28"), null);
});

test("yearsAgoText", () => {
  assert.equal(yearsAgoText(1), "Hace un año, hoy");
  assert.equal(yearsAgoText(3), "Hace 3 años, hoy");
});
