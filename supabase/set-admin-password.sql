-- =====================================================================
-- Define (o cambia) la contraseña del administrador general.
--
-- IMPORTANTE:
--  1. Pega esto en Supabase > SQL Editor, cambia el texto entre comillas
--     por tu contraseña (mínimo 12 caracteres) y presiona Run.
--  2. NO guardes tu contraseña real en este archivo ni lo subas a GitHub.
--  3. Supabase guarda el historial de consultas: borra esa consulta del
--     panel izquierdo del SQL Editor cuando termines.
-- Se guarda solo un hash: ni la base de datos ni yo podemos ver la contraseña.
-- =====================================================================

insert into public.app_admin (id, password_hash)
values (1, extensions.crypt('CAMBIA-ESTA-CONTRASENA', extensions.gen_salt('bf')))
on conflict (id) do update set password_hash = excluded.password_hash;

-- Cierra las sesiones de administrador que hubiera abiertas
delete from public.admin_sessions where true;
