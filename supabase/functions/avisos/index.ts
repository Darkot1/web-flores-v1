/**
 * Función Edge "avisos": notificaciones push del jardín.
 *
 * Todo lo que llega del navegador trae el código del jardín y se comprueba aquí
 * (service role solo en esta función). Las claves VAPID se generan la primera
 * vez y se guardan en public.push_config.
 *
 *   { code, action: "key" }                                  → { publicKey }
 *   { code, action: "subscribe", who, tz, subscription }     → { ok }
 *   { code, action: "unsubscribe", endpoint }                → { ok }
 *   { code, action: "notify", from, type, items, except }    → { sent }
 *       type "letter" (items: [{ title, openAt? }]) | "memory" (items: [{ title }]) | "like" (items: [{ title }])
 *   { action: "daily", secret }   (pg_cron, cada hora)       → { sent }
 *       a las 9 de la mañana de cada dispositivo: hitos del día y cartas selladas que se abren.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const sha256 = async (text: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

type Sub = { endpoint: string; garden_id: string; who: string | null; p256dh: string; auth: string; tz: string; last_daily: string | null };
type Message = { title: string; body: string; url: string; tag: string };

let vapidReady = false;
const keys = async () => {
  const { data } = await admin.from("push_config").select("public_key, private_key, cron_secret").eq("id", 1).single();
  let publicKey = data?.public_key as string | null;
  let privateKey = data?.private_key as string | null;
  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    await admin.from("push_config").update({ public_key: publicKey, private_key: privateKey }).eq("id", 1);
  }
  if (!vapidReady) {
    webpush.setVapidDetails("mailto:avisos@jardin.example", publicKey, privateKey);
    vapidReady = true;
  }
  return { publicKey, cronSecret: data?.cron_secret as string };
};

const send = async (subs: Sub[], message: Message) => {
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message), { TTL: 60 * 60 * 24 });
        sent += 1;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        // El dispositivo ya no acepta avisos (desinstalada, permiso retirado…).
        if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      }
    }),
  );
  return sent;
};

// ───────── Fechas (mismas reglas que la web) ─────────
const parse = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return { y, m, d };
};
const toUTC = (key: string) => {
  const { y, m, d } = parse(key);
  return Date.UTC(y, m - 1, d);
};
const daysBetween = (a: string, b: string) => Math.round((toUTC(b) - toUTC(a)) / 864e5);
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const localToday = (tz: string) => {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
  } catch {
    return localToday("America/Bogota");
  }
};
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const monthLabel = (n: number) => {
  const years = Math.floor(n / 12);
  const months = n % 12;
  return [years ? plural(years, "año", "años") : "", months ? plural(months, "mes", "meses") : ""].filter(Boolean).join(" y ");
};
const isDayMark = (d: number) => [100, 200, 300, 500, 1000].includes(d) || (d > 1000 && d % 500 === 0);
const longDate = (key: string) =>
  new Intl.DateTimeFormat("es", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(toUTC(key)));

/** El hito de hoy, si lo hay (mismo criterio que la celebración de la web). */
const milestoneOn = (start: string | undefined, today: string): Message | null => {
  if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  const d = daysBetween(start, today);
  if (d < 0) return null;
  if (d === 0) return { title: "🌱 Hoy empieza nuestro jardín", body: "La semilla ya está en la tierra.", url: "/#inicio", tag: `hito-${today}` };
  const s = parse(start);
  const t = parse(today);
  const n = (t.y - s.y) * 12 + (t.m - s.m);
  const monthDay = Math.min(s.d, daysInMonth(t.y, t.m));
  const round = isDayMark(d) ? ` ¡Y ${d.toLocaleString("es")} días!` : "";
  if (n >= 1 && t.d === monthDay) {
    if (n % 12 === 0) return { title: `🎉 Hoy cumplimos ${plural(n / 12, "año", "años")} juntos`, body: `El gran arco dorado ya está sobre el camino.${round}`, url: "/#recuerdos", tag: `hito-${today}` };
    return { title: `✿ Hoy: ${monthLabel(n)} juntos`, body: `${n % 3 === 0 ? "Un gran arco de flores creció sobre el camino." : "Se encendió un farolillo nuevo en la guirnalda."}${round}`, url: "/#recuerdos", tag: `hito-${today}` };
  }
  if (isDayMark(d)) return { title: `🌳 Hoy cumplimos ${d.toLocaleString("es")} días juntos`, body: "Un árbol dorado acaba de florecer junto al camino.", url: "/#recuerdos", tag: `hito-${today}` };
  return null;
};

const clean = (text: unknown, max = 80) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const daily = async () => {
  const { data: subs } = await admin.from("push_subscriptions").select("*");
  if (!subs?.length) return 0;
  const gardens = new Map<string, { start?: string; authors: Record<string, string> }>();
  let sent = 0;
  for (const s of subs as Sub[]) {
    const { date, hour } = localToday(s.tz);
    if (hour < 9 || s.last_daily === date) continue;
    await admin.from("push_subscriptions").update({ last_daily: date }).eq("endpoint", s.endpoint);
    if (!gardens.has(s.garden_id)) {
      const { data: g } = await admin.from("gardens").select("settings").eq("id", s.garden_id).single();
      gardens.set(s.garden_id, { start: g?.settings?.start, authors: g?.settings?.authors ?? {} });
    }
    const garden = gardens.get(s.garden_id)!;
    const milestone = milestoneOn(garden.start, date);
    if (milestone) sent += await send([s], milestone);
    // Cartas selladas que se abren hoy: solo para quien las recibe.
    const { data: letters } = await admin.from("letters").select("title, from_author, to_author").eq("garden_id", s.garden_id).eq("open_at", date);
    for (const l of letters ?? []) {
      if (s.who && l.to_author && l.to_author !== s.who) continue;
      const from = garden.authors[l.from_author] ?? "Alguien";
      sent += await send([s], { title: "💌 Hoy se abre una carta sellada", body: `“${clean(l.title)}”, de ${from}. Ya puedes leerla.`, url: "/#cartas", tag: `abre-${date}` });
    }
  }
  return sent;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  if (input.action === "daily") {
    const { cronSecret } = await keys();
    if (!cronSecret || input.secret !== cronSecret) return json({ error: "forbidden" }, 403);
    return json({ sent: await daily() });
  }

  const code = typeof input.code === "string" ? input.code : "";
  if (!code || code.length > 200) return json({ error: "invalid_code" }, 401);
  const { data: garden } = await admin.from("gardens").select("id, settings").eq("code_hash", await sha256(code)).maybeSingle();
  if (!garden) {
    await new Promise((r) => setTimeout(r, 400)); // frena intentos de adivinar
    return json({ error: "invalid_code" }, 401);
  }

  if (input.action === "key") {
    const { publicKey } = await keys();
    return json({ publicKey });
  }

  if (input.action === "subscribe") {
    const sub = input.subscription as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | undefined;
    if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth || !/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 1000) return json({ error: "bad_subscription" }, 400);
    const who = input.who === "el" || input.who === "ella" ? input.who : null;
    const tz = typeof input.tz === "string" && input.tz.length < 60 ? input.tz : "America/Bogota";
    const { error } = await admin.from("push_subscriptions").upsert({ endpoint: sub.endpoint, garden_id: garden.id, who, p256dh: sub.keys.p256dh, auth: sub.keys.auth, tz });
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true });
  }

  if (input.action === "unsubscribe") {
    if (typeof input.endpoint === "string") await admin.from("push_subscriptions").delete().eq("endpoint", input.endpoint).eq("garden_id", garden.id);
    return json({ ok: true });
  }

  if (input.action === "notify") {
    await keys();
    const from = input.from === "el" || input.from === "ella" ? input.from : null;
    const authors = (garden.settings?.authors ?? {}) as Record<string, string>;
    const name = (from && authors[from]) || "Alguien";
    const items = (Array.isArray(input.items) ? input.items : []).slice(0, 40) as { title?: string; openAt?: string }[];
    if (!items.length) return json({ sent: 0 });
    const first = clean(items[0].title);
    let message: Message | null = null;
    if (input.type === "letter") {
      const openAt = typeof items[0].openAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(items[0].openAt) ? items[0].openAt : null;
      message = openAt
        ? { title: `🔒 ${name} selló una carta para ti`, body: `“${first}”. Se podrá abrir el ${longDate(openAt)}.`, url: "/#cartas", tag: "carta" }
        : { title: `💌 ${name} te escribió una carta`, body: `“${first}”`, url: "/#cartas", tag: "carta" };
    } else if (input.type === "memory") {
      message = items.length === 1
        ? { title: `🌱 ${name} plantó un recuerdo`, body: first, url: "/#recuerdos", tag: "recuerdo" }
        : { title: `🌱 ${name} plantó ${items.length} recuerdos`, body: items.slice(0, 3).map((i) => clean(i.title, 40)).join(" · "), url: "/#fotos", tag: "recuerdo" };
    } else if (input.type === "like") {
      message = { title: `❤️ A ${name} le encantó un recuerdo`, body: first, url: "/#fotos", tag: "corazon" };
    }
    if (!message) return json({ error: "unknown_type" }, 400);
    // A los dispositivos del otro (o a todos menos este si no se sabe quién es).
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("garden_id", garden.id);
    const targets = ((subs ?? []) as Sub[]).filter((s) => s.endpoint !== input.except && (!from || s.who !== from));
    return json({ sent: await send(targets, message) });
  }

  return json({ error: "unknown_action" }, 400);
});
