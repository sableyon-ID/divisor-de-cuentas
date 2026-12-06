-- =====================================================================
-- Divisor de Cuentas - Esquema de base de datos (Supabase / PostgreSQL)
-- Pegar completo en: Supabase > SQL Editor > New query > Run
-- Se puede volver a ejecutar sin perder datos.
-- =====================================================================

-- ---------- Tablas ----------

-- Cuenta compartida. "code" es el código corto que va en el link.
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null default 'Cuenta' check (char_length(title) between 1 and 80),
  prices_include_tax boolean not null default true,
  tax_rate numeric(5, 2) not null default 19 check (tax_rate between 0 and 100),
  tip_rate numeric(5, 2) not null default 10 check (tip_rate between 0 and 100),
  -- Cuando está cerrada nadie puede unirse ni cambiar lo que marcó
  locked boolean not null default false,
  created_at timestamptz not null default now(),
  -- Se actualiza con cada cambio; los clientes escuchan esto en tiempo real
  updated_at timestamptz not null default now()
);

-- Token secreto del creador de la cuenta. Tabla aparte para que
-- nunca sea visible desde la API pública.
create table if not exists public.bill_admins (
  bill_id uuid primary key references public.bills (id) on delete cascade,
  admin_token uuid not null default gen_random_uuid()
);

-- Productos de la boleta
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now()
);
create index if not exists items_bill_id_idx on public.items (bill_id);

-- Personas que entraron al link
create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
create index if not exists participants_bill_id_idx on public.participants (bill_id);

-- Quién marcó qué producto. Si varias personas marcan el mismo,
-- el monto se divide entre ellas (lo calcula la app).
create table if not exists public.claims (
  item_id uuid not null references public.items (id) on delete cascade,
  participant_id uuid not null references public.participants (id) on delete cascade,
  bill_id uuid not null references public.bills (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (item_id, participant_id)
);
create index if not exists claims_bill_id_idx on public.claims (bill_id);

-- ---------- Seguridad ----------
-- Lectura: pública (quien tenga el link ve la cuenta).
-- Escritura: solo a través de las funciones de abajo, que validan permisos.

alter table public.bills enable row level security;
alter table public.bill_admins enable row level security;
alter table public.items enable row level security;
alter table public.participants enable row level security;
alter table public.claims enable row level security;

-- Necesario si el proyecto se creó sin "Grant API access to new tables automatically"
grant usage on schema public to anon, authenticated;

revoke all on public.bills, public.bill_admins, public.items, public.participants, public.claims
  from anon, authenticated;
grant select on public.bills, public.items, public.participants, public.claims
  to anon, authenticated;

drop policy if exists "lectura publica" on public.bills;
create policy "lectura publica" on public.bills for select using (true);
drop policy if exists "lectura publica" on public.items;
create policy "lectura publica" on public.items for select using (true);
drop policy if exists "lectura publica" on public.participants;
create policy "lectura publica" on public.participants for select using (true);
drop policy if exists "lectura publica" on public.claims;
create policy "lectura publica" on public.claims for select using (true);
-- bill_admins no tiene políticas: nadie la puede leer desde la API.

-- ---------- Funciones internas ----------

-- Lanza error si el token no corresponde al creador de la cuenta
create or replace function public._assert_admin(p_bill_id uuid, p_admin_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from bill_admins where bill_id = p_bill_id and admin_token = p_admin_token
  ) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
end $$;

-- Lanza error si la cuenta está cerrada; si no, marca la cuenta como modificada
create or replace function public._touch_bill(p_bill_id uuid, p_require_unlocked boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_locked boolean;
begin
  select locked into v_locked from bills where id = p_bill_id for update;
  if not found then
    raise exception 'La cuenta no existe' using errcode = 'P0002';
  end if;
  if p_require_unlocked and v_locked then
    raise exception 'La cuenta está cerrada' using errcode = 'P0001';
  end if;
  update bills set updated_at = now() where id = p_bill_id;
end $$;

-- ---------- Funciones públicas (API) ----------

-- Crea una cuenta y devuelve su código y el token de administrador
create or replace function public.create_bill(p_title text)
returns table (bill_id uuid, code text, admin_token uuid)
language plpgsql security definer set search_path = public as $$
declare
  v_bill_id uuid;
  v_code text;
  v_token uuid;
begin
  loop
    -- Código de 10 caracteres hexadecimales, difícil de adivinar
    v_code := substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
    begin
      insert into bills (code, title) values (v_code, coalesce(nullif(trim(p_title), ''), 'Cuenta'))
      returning id into v_bill_id;
      exit;
    exception when unique_violation then
      -- Código repetido (muy improbable): se intenta otro
    end;
  end loop;

  insert into bill_admins (bill_id) values (v_bill_id) returning bill_admins.admin_token into v_token;
  return query select v_bill_id, v_code, v_token;
end $$;

-- Verifica si un token de administrador es válido (link de administrador)
create or replace function public.verify_admin(p_bill_id uuid, p_admin_token uuid)
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from bill_admins where bill_id = p_bill_id and admin_token = p_admin_token);
$$;

-- Cambia nombre, IVA, propina o estado cerrado (null = no cambiar)
create or replace function public.update_bill(
  p_bill_id uuid,
  p_admin_token uuid,
  p_title text default null,
  p_prices_include_tax boolean default null,
  p_tax_rate numeric default null,
  p_tip_rate numeric default null,
  p_locked boolean default null
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_bill_id, p_admin_token);
  update bills set
    title = coalesce(nullif(trim(p_title), ''), title),
    prices_include_tax = coalesce(p_prices_include_tax, prices_include_tax),
    tax_rate = coalesce(p_tax_rate, tax_rate),
    tip_rate = coalesce(p_tip_rate, tip_rate),
    locked = coalesce(p_locked, locked),
    updated_at = now()
  where id = p_bill_id;
end $$;

create or replace function public.add_item(
  p_bill_id uuid, p_admin_token uuid, p_name text, p_unit_price numeric, p_quantity integer
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform _assert_admin(p_bill_id, p_admin_token);
  perform _touch_bill(p_bill_id, false);
  insert into items (bill_id, name, unit_price, quantity)
  values (p_bill_id, trim(p_name), p_unit_price, p_quantity)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.update_item(
  p_item_id uuid, p_admin_token uuid, p_name text, p_unit_price numeric, p_quantity integer
) returns void language plpgsql security definer set search_path = public as $$
declare v_bill_id uuid;
begin
  select bill_id into v_bill_id from items where id = p_item_id;
  perform _assert_admin(v_bill_id, p_admin_token);
  perform _touch_bill(v_bill_id, false);
  update items set name = trim(p_name), unit_price = p_unit_price, quantity = p_quantity
  where id = p_item_id;
end $$;

create or replace function public.delete_item(p_item_id uuid, p_admin_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_bill_id uuid;
begin
  select bill_id into v_bill_id from items where id = p_item_id;
  perform _assert_admin(v_bill_id, p_admin_token);
  perform _touch_bill(v_bill_id, false);
  delete from items where id = p_item_id;
end $$;

-- Una persona entra a la cuenta con su nombre; devuelve su ID
create or replace function public.join_bill(p_bill_id uuid, p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform _touch_bill(p_bill_id, true);
  insert into participants (bill_id, name) values (p_bill_id, trim(p_name))
  returning id into v_id;
  return v_id;
end $$;

-- El administrador quita a una persona (y lo que había marcado)
create or replace function public.remove_participant(p_participant_id uuid, p_admin_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_bill_id uuid;
begin
  select bill_id into v_bill_id from participants where id = p_participant_id;
  perform _assert_admin(v_bill_id, p_admin_token);
  perform _touch_bill(v_bill_id, false);
  delete from participants where id = p_participant_id;
end $$;

-- Marca (p_claimed = true) o desmarca un producto para una persona
create or replace function public.set_claim(p_item_id uuid, p_participant_id uuid, p_claimed boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_bill_id uuid;
begin
  select i.bill_id into v_bill_id
  from items i join participants p on p.bill_id = i.bill_id
  where i.id = p_item_id and p.id = p_participant_id;
  if v_bill_id is null then
    raise exception 'Producto o persona inválidos' using errcode = 'P0002';
  end if;

  perform _touch_bill(v_bill_id, true);
  if p_claimed then
    insert into claims (item_id, participant_id, bill_id)
    values (p_item_id, p_participant_id, v_bill_id)
    on conflict do nothing;
  else
    delete from claims where item_id = p_item_id and participant_id = p_participant_id;
  end if;
end $$;

-- Permisos de ejecución: las internas no se exponen
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.create_bill(text),
  public.verify_admin(uuid, uuid),
  public.update_bill(uuid, uuid, text, boolean, numeric, numeric, boolean),
  public.add_item(uuid, uuid, text, numeric, integer),
  public.update_item(uuid, uuid, text, numeric, integer),
  public.delete_item(uuid, uuid),
  public.join_bill(uuid, text),
  public.remove_participant(uuid, uuid),
  public.set_claim(uuid, uuid, boolean)
to anon, authenticated;

-- ---------- Tiempo real ----------
-- Los clientes escuchan los cambios de "bills" (updated_at) y recargan la cuenta.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bills'
  ) then
    alter publication supabase_realtime add table public.bills;
  end if;
end $$;
