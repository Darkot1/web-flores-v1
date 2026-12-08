import { test } from "node:test";
import assert from "node:assert/strict";
import { dayMilestones, nextMilestone, computeMilestones } from "../src/garden/growth.js";
import { isSealed, countdownText, sealSuggestions } from "../src/lib/sealed.js";

test("los días redondos florecen solos: 100, 200, 300, 500, 1000 y cada 500", () => {
  const ms = dayMilestones("2023-01-01", "2026-12-08");
  assert.deepEqual(ms.map((m) => m.days), [100, 200, 300, 500, 1000]);
  assert.equal(ms[0].date, "2023-04-11");
  assert.equal(ms[0].kind, "bloom");
  assert.deepEqual(dayMilestones("2020-01-01", "2026-12-08").map((m) => m.days).slice(-2), [2000, 2500]);
  assert.deepEqual(dayMilestones(null, "2026-12-08"), []);
});

test("un hito por fecha: si los 100 días caen en mesiversario no se duplica", () => {
  const ms = computeMilestones("2025-03-14", "2026-12-08");
  const dates = ms.map((m) => m.date);
  assert.equal(new Set(dates).size, dates.length);
  assert.ok(ms.some((m) => m.id === "days-500"));
});

test("el próximo hito puede ser un día redondo", () => {
  // 2025-03-14 + 700 días = 2027-02-11; pero antes llega el mesiversario del 14 de dic.
  assert.equal(nextMilestone("2025-03-14", "2026-12-08").date, "2026-12-14");
  // El día 99: lo próximo son los 100 días.
  const next = nextMilestone("2026-01-01", "2026-04-10");
  assert.equal(next.kind, "bloom");
  assert.equal(next.n, 100);
});

test("cartas selladas", () => {
  assert.equal(isSealed({ openAt: "2026-12-10" }, "2026-12-08"), true);
  assert.equal(isSealed({ openAt: "2026-12-08" }, "2026-12-08"), false);
  assert.equal(isSealed({}, "2026-12-08"), false);
  assert.equal(countdownText("2026-12-09", "2026-12-08"), "Se abre mañana");
  assert.equal(countdownText("2026-12-20", "2026-12-08"), "Se abre en 12 días");
  const s = sealSuggestions("2025-03-14", "2026-12-08");
  assert.ok(s.every((x) => x.date > "2026-12-08"));
  assert.ok(s.some((x) => x.id === "year" && x.date === "2027-03-14"));
});
