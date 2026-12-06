/**
 * Datos de conexión a Supabase.
 * Están en: Supabase > Project Settings > API (o "Connect").
 * Ambos son públicos por diseño: la seguridad la dan las reglas de la base de datos.
 */
export const SUPABASE_URL = 'https://auoryxgnazvzvcsguapm.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_V8EG_sYmuCjJjqsaaRnjpw_O2JgElM2';

/** true cuando aún no se reemplazaron los valores de arriba. */
export const SUPABASE_NOT_CONFIGURED = SUPABASE_PUBLISHABLE_KEY.startsWith('TU-');
