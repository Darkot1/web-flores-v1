-- Jardín compartido · esquema para Supabase.
-- Ejecuta este archivo en el SQL Editor de tu proyecto.
--
-- Modelo de acceso: no hay cuentas. Cada jardín tiene un código privado
-- (guárdalo como una contraseña; usa algo largo, p. ej. 4 palabras).
-- Las tablas tienen RLS activado y SIN políticas, así que la anon key no puede
-- leerlas ni escribirlas directamente. Solo las funciones de abajo, que
-- comprueban el código, pueden hacerlo.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.gardens (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.memories (
  id text primary key,
  garden_id uuid not null references public.gardens(id) on delete cascade,
  date date not null,
  title text not null check (char_length(title) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 2000),
  author text check (author in ('el', 'ella')),
  is_milestone boolean not null default false,
  spot jsonb, -- sitio elegido a mano en el jardín ({x, y} en fracciones), opcional
  photo jsonb, -- foto del recuerdo ({path, thumb, w, h}) en el bucket privado "fotos", opcional
  likes text[] not null default '{}' check (likes <@ array['el', 'ella']::text[]), -- corazones: quién de los dos
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Si ya tenías la tabla creada de una versión anterior:
alter table public.memories add column if not exists spot jsonb;
alter table public.memories add column if not exists photo jsonb;
alter table public.memories add column if not exists likes text[] not null default '{}';

create table if not exists public.letters (
  id text primary key,
  garden_id uuid not null references public.gardens(id) on delete cascade,
  date date not null,
  title text not null check (char_length(title) between 1 and 120),
  from_author text check (from_author in ('el', 'ella')),
  to_author text check (to_author in ('el', 'ella')),
  intro text not null default '',
  body jsonb not null default '[]'::jsonb,
  signature text not null default '',
  flower jsonb not null default '{}'::jsonb,
  seal_color text,
  initial boolean not null default false,       -- carta inicial: no se borra desde la web
  follows_start boolean not null default false, -- su fecha es la fecha de inicio del jardín
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.letters add column if not exists initial boolean not null default false;
alter table public.letters add column if not exists follows_start boolean not null default false;
-- Carta sellada: no se puede leer hasta este día (el texto ni siquiera sale del servidor).
alter table public.letters add column if not exists open_at date;

create index if not exists memories_garden_date on public.memories (garden_id, date);
create index if not exists letters_garden_date on public.letters (garden_id, date);

alter table public.gardens enable row level security;
alter table public.memories enable row level security;
alter table public.letters enable row level security;
revoke all on public.gardens, public.memories, public.letters from anon, authenticated;

-- Resuelve el código → id del jardín (o error).
create or replace function public._garden_id(p_code text)
returns uuid language plpgsql stable security definer set search_path = public, extensions as $$
declare gid uuid;
begin
  select id into gid from public.gardens
  where code_hash = encode(extensions.digest(p_code, 'sha256'), 'hex');
  if gid is null then
    perform pg_sleep(0.4); -- frena intentos de adivinar
    raise exception 'invalid_code';
  end if;
  return gid;
end $$;

create or replace function public.garden_check(p_code text)
returns boolean language plpgsql security definer set search_path = public as $$
begin perform public._garden_id(p_code); return true; end $$;

create or replace function public.list_memories(p_code text)
returns setof public.memories language sql security definer set search_path = public as $$
  select * from public.memories where garden_id = public._garden_id(p_code) order by date, created_at;
$$;

-- Los corazones se cambian solo con set_like (atómico: los dos pueden darlos a la vez).
-- save_memory los conserva al editar y los restaura al deshacer un borrado.
create or replace function public.save_memory(p_code text, p_memory jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare gid uuid := public._garden_id(p_code);
begin
  insert into public.memories (id, garden_id, date, title, notes, author, is_milestone, spot, photo, likes, created_at)
  values (
    p_memory->>'id', gid, (p_memory->>'date')::date, p_memory->>'title',
    coalesce(p_memory->>'notes', ''), nullif(p_memory->>'author', ''),
    coalesce((p_memory->>'is_milestone')::boolean, false),
    case when jsonb_typeof(p_memory->'spot') = 'object' then p_memory->'spot' else null end,
    case when jsonb_typeof(p_memory->'photo') = 'object'
          and p_memory->'photo'->>'path' like gid::text || '/%' then p_memory->'photo' else null end,
    coalesce((select array_agg(distinct v) from jsonb_array_elements_text(
      case when jsonb_typeof(p_memory->'likes') = 'array' then p_memory->'likes' else '[]'::jsonb end) v
      where v in ('el', 'ella')), '{}'),
    coalesce((p_memory->>'created_at')::timestamptz, now())
  )
  on conflict (id) do update set
    date = excluded.date, title = excluded.title, notes = excluded.notes,
    author = excluded.author, is_milestone = excluded.is_milestone, spot = excluded.spot,
    photo = excluded.photo, updated_at = now()
  where public.memories.garden_id = gid;
end $$;

create or replace function public.set_like(p_code text, p_id text, p_who text, p_liked boolean)
returns text[] language plpgsql security definer set search_path = public as $$
declare gid uuid := public._garden_id(p_code);
declare result text[];
begin
  if p_who not in ('el', 'ella') then raise exception 'invalid_who'; end if;
  update public.memories
     set likes = case when p_liked
                      then (select array_agg(distinct v order by v) from unnest(array_append(likes, p_who)) v)
                      else array_remove(likes, p_who) end
   where id = p_id and garden_id = gid
  returning likes into result;
  return coalesce(result, '{}');
end $$;

create or replace function public.delete_memory(p_code text, p_id text)
returns void language sql security definer set search_path = public as $$
  delete from public.memories where id = p_id and garden_id = public._garden_id(p_code);
$$;

-- p_today: el "hoy" del navegador (zonas horarias), acotado a ±1 día del servidor
-- para que adelantar el reloj no abra una carta sellada.
drop function if exists public.list_letters(text);
create or replace function public.list_letters(p_code text, p_today date default null)
returns setof jsonb language sql security definer set search_path = public as $$
  with d as (
    select least(greatest(coalesce(p_today, current_date), current_date - 1), current_date + 1) as today
  )
  select case
      when l.open_at is not null and l.open_at > d.today
        then to_jsonb(l) - 'garden_id' || jsonb_build_object('body', '[]'::jsonb, 'intro', '', 'hidden', true)
      else to_jsonb(l) - 'garden_id'
    end
  from public.letters l, d
  where l.garden_id = public._garden_id(p_code)
  order by l.date, l.created_at;
$$;

create or replace function public.save_letter(p_code text, p_letter jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare gid uuid := public._garden_id(p_code);
begin
  insert into public.letters (id, garden_id, date, title, from_author, to_author, intro, body, signature, flower, seal_color, open_at, created_at)
  values (
    p_letter->>'id', gid, (p_letter->>'date')::date, p_letter->>'title',
    nullif(p_letter->>'from_author', ''), nullif(p_letter->>'to_author', ''),
    coalesce(p_letter->>'intro', ''), coalesce(p_letter->'body', '[]'::jsonb),
    coalesce(p_letter->>'signature', ''), coalesce(p_letter->'flower', '{}'::jsonb),
    p_letter->>'seal_color', nullif(p_letter->>'open_at', '')::date,
    coalesce((p_letter->>'created_at')::timestamptz, now())
  )
  on conflict (id) do update set
    date = excluded.date, title = excluded.title, from_author = excluded.from_author,
    to_author = excluded.to_author,
    -- Una copia sellada (sin texto) nunca borra el texto guardado.
    intro = case when excluded.body = '[]'::jsonb then public.letters.intro else excluded.intro end,
    body = case when excluded.body = '[]'::jsonb then public.letters.body else excluded.body end,
    signature = excluded.signature, flower = excluded.flower, seal_color = excluded.seal_color,
    open_at = excluded.open_at,
    updated_at = now()
  where public.letters.garden_id = gid and not public.letters.initial;
end $$;

create or replace function public.delete_letter(p_code text, p_id text)
returns void language sql security definer set search_path = public as $$
  delete from public.letters where id = p_id and garden_id = public._garden_id(p_code) and not initial;
$$;

create or replace function public.get_settings(p_code text)
returns jsonb language sql security definer set search_path = public as $$
  select settings from public.gardens where id = public._garden_id(p_code);
$$;

create or replace function public.save_settings(p_code text, p_settings jsonb)
returns void language sql security definer set search_path = public as $$
  update public.gardens set settings = p_settings where id = public._garden_id(p_code);
$$;

-- Cambiar la llave (el código) del jardín. Exige la llave actual.
create or replace function public.change_garden_code(p_code text, p_new_code text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
declare gid uuid := public._garden_id(p_code);
begin
  if char_length(coalesce(trim(p_new_code), '')) < 8 or char_length(p_new_code) > 200 then
    raise exception 'code_too_short';
  end if;
  update public.gardens set code_hash = encode(extensions.digest(p_new_code, 'sha256'), 'hex') where id = gid;
  return true;
exception when unique_violation then
  raise exception 'code_taken';
end $$;

revoke execute on function public._garden_id(text) from public, anon, authenticated;
revoke execute on function
  public.garden_check(text), public.list_memories(text), public.save_memory(text, jsonb),
  public.delete_memory(text, text), public.list_letters(text, date), public.save_letter(text, jsonb),
  public.delete_letter(text, text), public.get_settings(text), public.save_settings(text, jsonb),
  public.change_garden_code(text, text), public.set_like(text, text, text, boolean)
from public, authenticated;
grant execute on function
  public.garden_check(text), public.list_memories(text), public.save_memory(text, jsonb),
  public.delete_memory(text, text), public.list_letters(text, date), public.save_letter(text, jsonb),
  public.delete_letter(text, text), public.get_settings(text), public.save_settings(text, jsonb),
  public.change_garden_code(text, text), public.set_like(text, text, text, boolean)
to anon;

-- Fotos: bucket privado. Nadie lo lee ni escribe con la anon key; la función
-- Edge "fotos" (supabase/functions/fotos) comprueba el código y firma las URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', false, 6291456, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Cartas iniciales privadas y nombre de la portada (no van en el código de la web):
-- insert into public.letters (id, garden_id, date, title, from_author, to_author, intro, body,
--   signature, flower, seal_color, initial, follows_start, created_at)
-- values ('carta-1', 'ID-DEL-JARDIN', current_date, 'Para ti', 'el', 'ella', 'Intro…',
--   '["Párrafo 1", "Párrafo 2"]', 'Firma', '{"color":"morada","petals":21,"rain":"morados"}',
--   'ciruela', true, true, '2000-01-01');
-- update public.gardens set settings = settings || '{"name": "Su nombre"}' where id = 'ID-DEL-JARDIN';

-- Crea vuestro jardín (cambia el código por uno largo y privado):
-- insert into public.gardens (code_hash)
-- values (encode(extensions.digest('margaritas-moradas-para-siempre', 'sha256'), 'hex'));

-- ───────── Avisos (notificaciones push) ─────────
-- Un dispositivo suscrito por fila. Solo la función Edge "avisos" (service role) las lee.
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  garden_id uuid not null references public.gardens(id) on delete cascade,
  who text check (who in ('el', 'ella')),
  p256dh text not null,
  auth text not null,
  tz text not null default 'America/Bogota',
  last_daily date,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_garden on public.push_subscriptions (garden_id);
alter table public.push_subscriptions enable row level security;

-- Claves VAPID (las genera la función la primera vez) y el secreto del aviso diario.
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1),
  public_key text,
  private_key text,
  cron_secret text not null default encode(gen_random_bytes(24), 'hex')
);
insert into public.push_config (id) values (1) on conflict (id) do nothing;
alter table public.push_config enable row level security;
revoke all on public.push_subscriptions, public.push_config from anon, authenticated;

-- Cada hora la función revisa qué dispositivos están a las 9 de la mañana en un día especial.
-- (Requiere las extensiones pg_cron y pg_net; URL del proyecto propia.)
-- select cron.schedule('avisos-diarios', '7 * * * *', $$
--   select net.http_post(
--     url := 'https://TU-PROYECTO.supabase.co/functions/v1/avisos',
--     headers := '{"Content-Type": "application/json"}'::jsonb,
--     body := jsonb_build_object('action', 'daily', 'secret', (select cron_secret from public.push_config))
--   );
-- $$);
