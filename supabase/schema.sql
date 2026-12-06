-- =====================================================================
-- Divisor de Cuentas - Esquema de base de datos (Supabase / PostgreSQL)
-- Pegar completo en: Supabase > SQL Editor > New query > Run
-- Se puede volver a ejecutar sin perder datos. También actualiza una
-- base creada con la versión anterior (agrega pagos y administrador).
-- Después de ejecutarlo, definir la contraseña de administrador con
-- supabase/set-admin-password.sql
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Tablas ----------

-- Cuenta compartida. "code" es el código corto que va en el link.
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null default 'Cuenta' check (char_length(title) between 1 and 80),
  prices_include_tax boolean not null default true,
  tax_rate numeric(5, 2) not null default 19 check (tax_rate between 0 and 100),
  tip_rate numeric(5, 2) not null default 10 check (tip_rate between 0 and 100),
  -- Cerrada: nadie puede unirse ni cambiar lo que marcó
  locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Pagos: la cuenta se da por pagada por todos y queda congelada
alter table public.bills add column if not exists all_paid boolean not null default false;
alter table public.bills add column if not exists paid_at timestamptz;
-- Cuántas personas participan en total (contando al creador). Hasta que todas
-- hayan marcado algún producto no se puede marcar nada como pagado. null = sin límite.
alter table public.bills add column if not exists expected_people integer
  check (expected_people is null or expected_people between 1 and 50);
-- Quien adelantó el pago en el local y los datos para transferirle
alter table public.bills add column if not exists payer_id uuid;
alter table public.bills add column if not exists payer_details text
  check (payer_details is null or char_length(payer_details) between 1 and 600);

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

-- "Ya pagué" de cada persona y su clave secreta (solo la conoce su navegador;
-- sirve para proteger los datos de transferencia de quien pagó)
alter table public.participants add column if not exists paid boolean not null default false;
alter table public.participants add column if not exists paid_at timestamptz;
alter table public.participants add column if not exists secret uuid not null default gen_random_uuid();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bills_payer_id_fkey') then
    alter table public.bills add constraint bills_payer_id_fkey
      foreign key (payer_id) references public.participants (id) on delete set null;
  end if;
end $$;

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

-- Administrador general (una sola contraseña, guardada con hash)
create table if not exists public.app_admin (
  id integer primary key default 1 check (id = 1),
  password_hash text not null
);

-- Sesiones abiertas del administrador general
create table if not exists public.admin_sessions (
  token uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Intentos fallidos de contraseña (para bloquear fuerza bruta)
create table if not exists public.admin_login_failures (
  id bigint generated always as identity primary key,
  at timestamptz not null default now()
);

-- ---------- Seguridad ----------
-- Nadie puede leer ni escribir las tablas directamente desde la API pública.
-- Todo pasa por las funciones de más abajo, que validan permisos.
-- Una cuenta solo se puede abrir conociendo su código (no se puede listar).

alter table public.bills enable row level security;
alter table public.bill_admins enable row level security;
alter table public.items enable row level security;
alter table public.participants enable row level security;
alter table public.claims enable row level security;
alter table public.app_admin enable row level security;
alter table public.admin_sessions enable row level security;
alter table public.admin_login_failures enable row level security;

drop policy if exists "lectura publica" on public.bills;
drop policy if exists "lectura publica" on public.items;
drop policy if exists "lectura publica" on public.participants;
drop policy if exists "lectura publica" on public.claims;

grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon, authenticated;

-- ---------- Limpieza de versiones anteriores ----------
drop function if exists public._touch_bill(uuid, boolean);
drop function if exists public.join_bill(uuid, text);

-- ---------- Funciones internas (no expuestas) ----------

create or replace function public._is_super_admin(p_token uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_token is not null
    and exists (select 1 from admin_sessions where token = p_token and expires_at > now());
$$;

-- Es administrador de la cuenta quien tiene el token del creador o es administrador general
create or replace function public._is_bill_admin(p_bill_id uuid, p_token uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_token is not null and (
    exists (select 1 from bill_admins where bill_id = p_bill_id and admin_token = p_token)
    or _is_super_admin(p_token)
  );
$$;

create or replace function public._assert_admin(p_bill_id uuid, p_admin_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not _is_bill_admin(p_bill_id, p_admin_token) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
end $$;

-- Avisa en tiempo real a quienes tienen abierta la cuenta (canal "bill:<código>").
-- Si el aviso falla, el cambio igual se guarda: los clientes se actualizan al volver a la pestaña.
create or replace function public._broadcast(p_code text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform realtime.send(jsonb_build_object('at', clock_timestamp()), 'changed', 'bill:' || p_code, false);
exception when others then
  null;
end $$;

-- Valida que se pueda modificar la cuenta, la marca como modificada y avisa a los clientes.
-- Una cuenta pagada queda congelada para todos.
create or replace function public._touch_bill(p_bill_id uuid, p_require_unlocked boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_locked boolean;
  v_paid boolean;
  v_code text;
begin
  select locked, all_paid, code into v_locked, v_paid, v_code
  from bills where id = p_bill_id for update;
  if not found then
    raise exception 'La cuenta no existe' using errcode = 'P0002';
  end if;
  if v_paid then
    raise exception 'La cuenta ya está pagada' using errcode = 'P0001';
  end if;
  if p_require_unlocked and v_locked then
    raise exception 'La cuenta está cerrada' using errcode = 'P0001';
  end if;
  update bills set updated_at = now() where id = p_bill_id;
  perform _broadcast(v_code);
end $$;

-- ---------- Funciones públicas: lectura ----------

-- Cuenta completa por código (null si no existe)
create or replace function public.get_bill(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', b.id,
    'code', b.code,
    'title', b.title,
    'locked', b.locked,
    'all_paid', b.all_paid,
    'prices_include_tax', b.prices_include_tax,
    'tax_rate', b.tax_rate,
    'tip_rate', b.tip_rate,
    'payer_id', b.payer_id,
    'payer_details', b.payer_details,
    'expected_people', b.expected_people,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'unit_price', i.unit_price, 'quantity', i.quantity
      ) order by i.created_at, i.id)
      from items i where i.bill_id = b.id
    ), '[]'::jsonb),
    'participants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'paid', p.paid
      ) order by p.created_at, p.id)
      from participants p where p.bill_id = b.id
    ), '[]'::jsonb),
    'claims', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item_id', c.item_id, 'participant_id', c.participant_id
      ))
      from claims c where c.bill_id = b.id
    ), '[]'::jsonb)
  )
  from bills b where b.code = p_code;
$$;

-- Nombre y estado de varias cuentas (para la lista de cuentas recientes)
create or replace function public.bill_statuses(p_codes text[])
returns table (code text, title text, all_paid boolean)
language sql stable security definer set search_path = public as $$
  select b.code, b.title, b.all_paid from bills b where b.code = any (p_codes[1:50]);
$$;

-- ---------- Funciones públicas: cuentas ----------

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

-- Verifica si un token sirve como administrador de la cuenta
create or replace function public.verify_admin(p_bill_id uuid, p_admin_token uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _is_bill_admin(p_bill_id, p_admin_token);
$$;

-- Cuántas personas faltan por marcar algún producto (0 si no hay número esperado)
create or replace function public._missing_people(p_bill_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(greatest(
    b.expected_people - (
      select count(distinct c.participant_id)::integer from claims c where c.bill_id = b.id
    ), 0), 0)
  from bills b where b.id = p_bill_id;
$$;

-- El creador define cuántas personas participan (null = quitar el límite)
create or replace function public.set_expected_people(
  p_bill_id uuid, p_admin_token uuid, p_expected integer
) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_bill_id, p_admin_token);
  perform _touch_bill(p_bill_id, false);
  if p_expected is not null and p_expected not between 1 and 50 then
    raise exception 'El número de personas debe estar entre 1 y 50' using errcode = 'P0001';
  end if;
  update bills set expected_people = p_expected where id = p_bill_id;
end $$;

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
  perform _touch_bill(p_bill_id, false);
  update bills set
    title = coalesce(nullif(trim(p_title), ''), title),
    prices_include_tax = coalesce(p_prices_include_tax, prices_include_tax),
    tax_rate = coalesce(p_tax_rate, tax_rate),
    tip_rate = coalesce(p_tip_rate, tip_rate),
    locked = coalesce(p_locked, locked)
  where id = p_bill_id;
end $$;

-- El creador da la cuenta por pagada por todos: queda congelada para todos
create or replace function public.mark_all_paid(p_bill_id uuid, p_admin_token uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform _assert_admin(p_bill_id, p_admin_token);
  perform _touch_bill(p_bill_id, false);
  if _missing_people(p_bill_id) > 0 then
    raise exception 'Aún faltan personas por marcar sus productos' using errcode = 'P0001';
  end if;
  update participants set paid = true, paid_at = coalesce(paid_at, now()) where bill_id = p_bill_id;
  update bills set all_paid = true, paid_at = now() where id = p_bill_id;
end $$;

-- Solo el administrador general puede reabrir una cuenta pagada
create or replace function public.reopen_bill(p_bill_id uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not _is_super_admin(p_token) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  update bills set all_paid = false, paid_at = null, updated_at = now()
  where id = p_bill_id returning code into v_code;
  if v_code is null then
    raise exception 'La cuenta no existe' using errcode = 'P0002';
  end if;
  perform _broadcast(v_code);
end $$;

-- Solo el administrador general puede eliminar una cuenta
create or replace function public.delete_bill(p_bill_id uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if not _is_super_admin(p_token) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select code into v_code from bills where id = p_bill_id;
  if v_code is not null then
    -- Avisa a quienes la tienen abierta; al recargar verán que ya no existe
    perform _broadcast(v_code);
    delete from bills where id = p_bill_id;
  end if;
end $$;

-- ---------- Funciones públicas: productos ----------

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

-- ---------- Funciones públicas: personas ----------

-- Una persona entra a la cuenta con su nombre; devuelve su ID y su clave secreta
create or replace function public.join_bill(p_bill_id uuid, p_name text)
returns table (participant_id uuid, participant_secret uuid)
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_secret uuid;
begin
  perform _touch_bill(p_bill_id, true);
  insert into participants (bill_id, name) values (p_bill_id, trim(p_name))
  returning participants.id, participants.secret into v_id, v_secret;
  return query select v_id, v_secret;
end $$;

-- El administrador quita a una persona (y lo que había marcado)
create or replace function public.remove_participant(p_participant_id uuid, p_admin_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_bill_id uuid;
begin
  select bill_id into v_bill_id from participants where id = p_participant_id;
  perform _assert_admin(v_bill_id, p_admin_token);
  perform _touch_bill(v_bill_id, false);
  -- Si era quien pagó, también se borran los datos de transferencia
  update bills set payer_id = null, payer_details = null
  where id = v_bill_id and payer_id = p_participant_id;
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

-- ---------- Funciones públicas: pagos ----------

-- "Ya pagué" / "Aún no pago" de una persona
create or replace function public.set_paid(p_participant_id uuid, p_paid boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_bill_id uuid;
begin
  select bill_id into v_bill_id from participants where id = p_participant_id;
  if v_bill_id is null then
    raise exception 'Persona inválida' using errcode = 'P0002';
  end if;
  perform _touch_bill(v_bill_id, false);
  if p_paid and _missing_people(v_bill_id) > 0 then
    raise exception 'Aún faltan personas por marcar sus productos' using errcode = 'P0001';
  end if;
  update participants
  set paid = p_paid, paid_at = case when p_paid then now() else null end
  where id = p_participant_id;
end $$;

-- Registra a quien pagó la cuenta y sus datos de transferencia.
-- p_token: la clave secreta de esa persona, o un token de administrador.
create or replace function public.set_payer(
  p_bill_id uuid, p_participant_id uuid, p_details text, p_token uuid
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_secret uuid;
  v_payer uuid;
  v_details text := nullif(trim(p_details), '');
begin
  if v_details is null then
    raise exception 'Escribe los datos de transferencia' using errcode = 'P0001';
  end if;
  if char_length(v_details) > 600 then
    raise exception 'Los datos son demasiado largos' using errcode = 'P0001';
  end if;

  select secret into v_secret from participants
  where id = p_participant_id and bill_id = p_bill_id;
  if not found then
    raise exception 'Persona inválida' using errcode = 'P0002';
  end if;

  if not (p_token = v_secret or _is_bill_admin(p_bill_id, p_token)) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select payer_id into v_payer from bills where id = p_bill_id;
  if v_payer is not null and v_payer <> p_participant_id and not _is_bill_admin(p_bill_id, p_token) then
    raise exception 'Ya hay otra persona registrada como quien pagó' using errcode = 'P0001';
  end if;

  perform _touch_bill(p_bill_id, false);
  update bills set payer_id = p_participant_id, payer_details = v_details where id = p_bill_id;
end $$;

-- Quita a quien pagó y sus datos (lo puede hacer esa persona o un administrador)
create or replace function public.clear_payer(p_bill_id uuid, p_token uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_payer uuid;
  v_secret uuid;
begin
  select payer_id into v_payer from bills where id = p_bill_id;
  if v_payer is null then
    return;
  end if;
  select secret into v_secret from participants where id = v_payer;
  if not (p_token = v_secret or _is_bill_admin(p_bill_id, p_token)) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  perform _touch_bill(p_bill_id, false);
  update bills set payer_id = null, payer_details = null where id = p_bill_id;
end $$;

-- ---------- Funciones públicas: administrador general ----------

-- Inicia sesión como administrador. Devuelve el token de sesión, o null si la contraseña es incorrecta.
-- Tras 5 intentos fallidos se bloquea por 15 minutos.
create or replace function public.admin_login(p_password text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare
  v_hash text;
  v_token uuid;
begin
  delete from admin_login_failures where at < now() - interval '1 day';
  if (select count(*) from admin_login_failures where at > now() - interval '15 minutes') >= 5 then
    raise exception 'Demasiados intentos. Espera unos minutos.' using errcode = 'P0001';
  end if;

  select password_hash into v_hash from app_admin where id = 1;
  if v_hash is null then
    raise exception 'El administrador aún no está configurado.' using errcode = 'P0001';
  end if;

  if crypt(coalesce(p_password, ''), v_hash) <> v_hash then
    -- No se lanza error: un error deshace el registro del intento fallido
    insert into admin_login_failures default values;
    perform pg_sleep(1);
    return null;
  end if;

  -- Supabase exige WHERE en todo DELETE hecho desde la API, aunque se borre todo
  delete from admin_login_failures where true;
  delete from admin_sessions where expires_at < now();
  insert into admin_sessions (expires_at) values (now() + interval '30 days')
  returning token into v_token;
  return v_token;
end $$;

create or replace function public.admin_logout(p_token uuid)
returns void language sql security definer set search_path = public as $$
  delete from admin_sessions where token = p_token;
$$;

create or replace function public.verify_super_admin(p_token uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select _is_super_admin(p_token);
$$;

-- Todas las cuentas (solo administrador general)
create or replace function public.admin_list_bills(p_token uuid)
returns table (
  id uuid, code text, title text, created_at timestamptz, all_paid boolean,
  participants_count integer, items_count integer
) language plpgsql stable security definer set search_path = public as $$
begin
  if not _is_super_admin(p_token) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return query
    select b.id, b.code, b.title, b.created_at, b.all_paid,
           (select count(*)::integer from participants p where p.bill_id = b.id),
           (select count(*)::integer from items i where i.bill_id = b.id)
    from bills b
    order by b.created_at desc
    limit 200;
end $$;

-- ---------- Permisos de ejecución ----------
-- Las funciones internas (que empiezan con _) no se exponen.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.get_bill(text),
  public.bill_statuses(text[]),
  public.create_bill(text),
  public.verify_admin(uuid, uuid),
  public.update_bill(uuid, uuid, text, boolean, numeric, numeric, boolean),
  public.set_expected_people(uuid, uuid, integer),
  public.mark_all_paid(uuid, uuid),
  public.reopen_bill(uuid, uuid),
  public.delete_bill(uuid, uuid),
  public.add_item(uuid, uuid, text, numeric, integer),
  public.update_item(uuid, uuid, text, numeric, integer),
  public.delete_item(uuid, uuid),
  public.join_bill(uuid, text),
  public.remove_participant(uuid, uuid),
  public.set_claim(uuid, uuid, boolean),
  public.set_paid(uuid, boolean),
  public.set_payer(uuid, uuid, text, uuid),
  public.clear_payer(uuid, uuid),
  public.admin_login(text),
  public.admin_logout(uuid),
  public.verify_super_admin(uuid),
  public.admin_list_bills(uuid)
to anon, authenticated;

-- ---------- Tiempo real ----------
-- Los avisos van por un canal por cuenta ("bill:<código>"), enviados desde
-- _broadcast. La tabla ya no se publica porque no es de lectura pública.
do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'bills'
  ) then
    alter publication supabase_realtime drop table public.bills;
  end if;
end $$;
