/**
 * Función Edge "fotos": puerta del bucket privado "fotos".
 *
 * El navegador nunca toca el bucket con permisos propios: manda el código del
 * jardín y esta función (con la service role, que solo vive aquí) comprueba el
 * código y firma URLs solo dentro de la carpeta de ese jardín.
 *
 *   { code, action: "upload", count, ext } → [{ path, token }]  (subidas firmadas; ext "webp" | "jpg")
 *   { code, action: "sign", paths }    → { urls: { path: url } } (lectura, 7 días)
 *   { code, action: "delete", paths }  → { ok: true }
 */
import { createClient } from "npm:@supabase/supabase-js@2";

const BUCKET = "fotos";
const SIGN_SECONDS = 60 * 60 * 24 * 7;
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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let input: { code?: unknown; action?: unknown; paths?: unknown; count?: unknown; ext?: unknown };
  try {
    input = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const code = typeof input.code === "string" ? input.code : "";
  if (!code || code.length > 200) return json({ error: "invalid_code" }, 401);

  const { data: garden } = await admin.from("gardens").select("id").eq("code_hash", await sha256(code)).maybeSingle();
  if (!garden) {
    await new Promise((r) => setTimeout(r, 400)); // frena intentos de adivinar
    return json({ error: "invalid_code" }, 401);
  }
  const prefix = `${garden.id}/`;
  const ownPaths = (Array.isArray(input.paths) ? input.paths : [])
    .filter((p): p is string => typeof p === "string" && p.startsWith(prefix) && !p.includes("..") && p.length < 200)
    .slice(0, 300);
  const bucket = admin.storage.from(BUCKET);

  if (input.action === "upload") {
    const count = Math.min(Math.max(Number(input.count) || 1, 1), 40);
    const ext = input.ext === "webp" ? "webp" : "jpg";
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const path = `${prefix}${crypto.randomUUID()}.${ext}`;
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error) return json({ error: error.message }, 500);
      out.push({ path, token: data.token });
    }
    return json(out);
  }

  if (input.action === "sign") {
    if (!ownPaths.length) return json({ urls: {} });
    const { data, error } = await bucket.createSignedUrls(ownPaths, SIGN_SECONDS);
    if (error) return json({ error: error.message }, 500);
    const urls: Record<string, string> = {};
    for (const item of data ?? []) if (item.path && item.signedUrl) urls[item.path] = item.signedUrl;
    return json({ urls, expiresIn: SIGN_SECONDS });
  }

  if (input.action === "delete") {
    if (ownPaths.length) await bucket.remove(ownPaths);
    return json({ ok: true });
  }

  return json({ error: "unknown_action" }, 400);
});
