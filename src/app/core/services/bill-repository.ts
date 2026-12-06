import { Injectable } from '@angular/core';
import { createClient, RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config/supabase.config';
import { BillSettings, SharedBill } from '../models';

/** Datos que devuelve la creación de una cuenta. */
export interface CreatedBill {
  billId: string;
  code: string;
  adminToken: string;
}

// Forma de las filas que devuelve Supabase (nombres en snake_case)
interface BillRow {
  id: string;
  code: string;
  title: string;
  locked: boolean;
  prices_include_tax: boolean;
  tax_rate: number;
  tip_rate: number;
  items: { id: string; name: string; unit_price: number; quantity: number; created_at: string }[];
  participants: { id: string; name: string; created_at: string }[];
  claims: { item_id: string; participant_id: string }[];
}

const BILL_SELECT = `
  id, code, title, locked, prices_include_tax, tax_rate, tip_rate,
  items ( id, name, unit_price, quantity, created_at ),
  participants ( id, name, created_at ),
  claims ( item_id, participant_id )
`;

/**
 * Acceso a la base de datos (Supabase).
 * Es el único lugar de la app que conoce Supabase: si en el futuro
 * se cambia por un backend propio (ej: NestJS), solo cambia este archivo.
 */
@Injectable({ providedIn: 'root' })
export class BillRepository {
  private client?: SupabaseClient;

  /** El cliente se crea recién al usarlo por primera vez. */
  private get db(): SupabaseClient {
    this.client ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    return this.client;
  }

  async createBill(title: string): Promise<CreatedBill> {
    const { data, error } = await this.db.rpc('create_bill', { p_title: title }).single<{
      bill_id: string;
      code: string;
      admin_token: string;
    }>();
    if (error) throw toError(error);
    return { billId: data.bill_id, code: data.code, adminToken: data.admin_token };
  }

  /** Carga la cuenta completa por su código. Devuelve null si no existe. */
  async fetchBill(code: string): Promise<SharedBill | null> {
    const { data, error } = await this.db
      .from('bills')
      .select(BILL_SELECT)
      .eq('code', code)
      .maybeSingle<BillRow>();
    if (error) throw toError(error);
    return data ? mapBill(data) : null;
  }

  /**
   * Escucha cambios de la cuenta en tiempo real.
   * Devuelve una función para dejar de escuchar.
   */
  subscribe(billId: string, onChange: () => void): () => void {
    const channel: RealtimeChannel = this.db
      .channel(`bill-${billId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'bills', filter: `id=eq.${billId}` },
        () => onChange(),
      )
      .subscribe();
    return () => void this.db.removeChannel(channel);
  }

  verifyAdmin(billId: string, adminToken: string): Promise<boolean> {
    return this.call<boolean>('verify_admin', { p_bill_id: billId, p_admin_token: adminToken });
  }

  updateBill(
    billId: string,
    adminToken: string,
    changes: Partial<BillSettings> & { title?: string; locked?: boolean },
  ): Promise<void> {
    return this.call('update_bill', {
      p_bill_id: billId,
      p_admin_token: adminToken,
      p_title: changes.title ?? null,
      p_prices_include_tax: changes.pricesIncludeTax ?? null,
      p_tax_rate: changes.taxRate ?? null,
      p_tip_rate: changes.tipRate ?? null,
      p_locked: changes.locked ?? null,
    });
  }

  addItem(billId: string, adminToken: string, name: string, unitPrice: number, quantity: number) {
    return this.call<string>('add_item', {
      p_bill_id: billId,
      p_admin_token: adminToken,
      p_name: name,
      p_unit_price: unitPrice,
      p_quantity: quantity,
    });
  }

  updateItem(itemId: string, adminToken: string, name: string, unitPrice: number, quantity: number) {
    return this.call<void>('update_item', {
      p_item_id: itemId,
      p_admin_token: adminToken,
      p_name: name,
      p_unit_price: unitPrice,
      p_quantity: quantity,
    });
  }

  deleteItem(itemId: string, adminToken: string) {
    return this.call<void>('delete_item', { p_item_id: itemId, p_admin_token: adminToken });
  }

  joinBill(billId: string, name: string) {
    return this.call<string>('join_bill', { p_bill_id: billId, p_name: name });
  }

  removeParticipant(participantId: string, adminToken: string) {
    return this.call<void>('remove_participant', {
      p_participant_id: participantId,
      p_admin_token: adminToken,
    });
  }

  setClaim(itemId: string, participantId: string, claimed: boolean) {
    return this.call<void>('set_claim', {
      p_item_id: itemId,
      p_participant_id: participantId,
      p_claimed: claimed,
    });
  }

  /** Llama a una función de la base de datos y lanza error si falla. */
  private async call<T = void>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw toError(error);
    return data as T;
  }
}

/** Convierte una fila de la base de datos al modelo de la app. */
function mapBill(row: BillRow): SharedBill {
  const byCreation = (a: { created_at: string }, b: { created_at: string }) =>
    a.created_at.localeCompare(b.created_at);

  return {
    id: row.id,
    code: row.code,
    title: row.title,
    locked: row.locked,
    settings: {
      pricesIncludeTax: row.prices_include_tax,
      taxRate: Number(row.tax_rate),
      tipRate: Number(row.tip_rate),
    },
    items: [...row.items].sort(byCreation).map((i) => ({
      id: i.id,
      name: i.name,
      unitPrice: Number(i.unit_price),
      quantity: i.quantity,
    })),
    participants: [...row.participants].sort(byCreation).map((p) => ({ id: p.id, name: p.name })),
    claims: row.claims.map((c) => ({ itemId: c.item_id, participantId: c.participant_id })),
  };
}

/** Traduce errores de Supabase a mensajes entendibles. */
function toError(error: { message: string; code?: string }): Error {
  if (error.message.includes('cerrada')) return new Error('La cuenta está cerrada.');
  if (error.message.includes('No autorizado')) return new Error('No tienes permiso para hacer esto.');
  if (error.message.includes('Failed to fetch')) {
    return new Error('Sin conexión. Revisa tu internet e inténtalo de nuevo.');
  }
  return new Error(error.message);
}
