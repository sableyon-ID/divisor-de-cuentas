import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config/supabase.config';
import { BillSettings, SharedBill } from '../models';

/** Datos que devuelve la creación de una cuenta. */
export interface CreatedBill {
  billId: string;
  code: string;
  adminToken: string;
}

/** Persona que acaba de unirse: su ID y su clave secreta. */
export interface JoinedParticipant {
  id: string;
  secret: string;
}

/** Resumen de una cuenta para las listas. */
export interface BillSummary {
  code: string;
  title: string;
  allPaid: boolean;
}

/** Resumen con datos extra, solo para el administrador general. */
export interface AdminBillSummary extends BillSummary {
  id: string;
  createdAt: string;
  participantsCount: number;
  itemsCount: number;
}

// Forma de la cuenta tal como la entrega la función get_bill (snake_case)
interface BillJson {
  id: string;
  code: string;
  title: string;
  locked: boolean;
  all_paid: boolean;
  prices_include_tax: boolean;
  tax_rate: number;
  tip_rate: number;
  payer_id: string | null;
  payer_details: string | null;
  expected_people: number | null;
  items: { id: string; name: string; unit_price: number; quantity: number }[];
  participants: { id: string; name: string; paid: boolean }[];
  claims: { item_id: string; participant_id: string }[];
}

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

  // --- Cuentas ---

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
    const data = await this.call<BillJson | null>('get_bill', { p_code: code });
    return data ? mapBill(data) : null;
  }

  /** Nombre y estado de varias cuentas. Las que ya no existen no vienen en la respuesta. */
  async billStatuses(codes: string[]): Promise<BillSummary[]> {
    if (!codes.length) return [];
    const rows = await this.call<{ code: string; title: string; all_paid: boolean }[]>(
      'bill_statuses',
      { p_codes: codes },
    );
    return rows.map((r) => ({ code: r.code, title: r.title, allPaid: r.all_paid }));
  }

  /**
   * Escucha avisos de cambios de la cuenta en tiempo real (canal "bill:<código>").
   * Devuelve una función para dejar de escuchar.
   */
  subscribe(code: string, onChange: () => void): () => void {
    const channel = this.db
      .channel(`bill:${code}`)
      .on('broadcast', { event: 'changed' }, () => onChange())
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

  /** Define cuántas personas participan (null = sin límite). */
  setExpectedPeople(billId: string, adminToken: string, expected: number | null): Promise<void> {
    return this.call('set_expected_people', {
      p_bill_id: billId,
      p_admin_token: adminToken,
      p_expected: expected,
    });
  }

  /** Da la cuenta por pagada por todos: queda congelada. */
  markAllPaid(billId: string, adminToken: string): Promise<void> {
    return this.call('mark_all_paid', { p_bill_id: billId, p_admin_token: adminToken });
  }

  // --- Productos ---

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

  // --- Personas, marcas y pagos ---

  async joinBill(billId: string, name: string): Promise<JoinedParticipant> {
    const { data, error } = await this.db
      .rpc('join_bill', { p_bill_id: billId, p_name: name })
      .single<{ participant_id: string; participant_secret: string }>();
    if (error) throw toError(error);
    return { id: data.participant_id, secret: data.participant_secret };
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

  /** "Ya pagué" / "Aún no pago" de una persona. */
  setPaid(participantId: string, paid: boolean) {
    return this.call<void>('set_paid', { p_participant_id: participantId, p_paid: paid });
  }

  /** Registra quién pagó la cuenta y sus datos de transferencia. */
  setPayer(billId: string, participantId: string, details: string, token: string) {
    return this.call<void>('set_payer', {
      p_bill_id: billId,
      p_participant_id: participantId,
      p_details: details,
      p_token: token,
    });
  }

  clearPayer(billId: string, token: string) {
    return this.call<void>('clear_payer', { p_bill_id: billId, p_token: token });
  }

  // --- Administrador general ---

  /** Devuelve el token de sesión, o null si la contraseña es incorrecta. */
  adminLogin(password: string): Promise<string | null> {
    return this.call<string | null>('admin_login', { p_password: password });
  }

  adminLogout(token: string): Promise<void> {
    return this.call<void>('admin_logout', { p_token: token });
  }

  verifySuperAdmin(token: string): Promise<boolean> {
    return this.call<boolean>('verify_super_admin', { p_token: token });
  }

  async listAllBills(token: string): Promise<AdminBillSummary[]> {
    const rows = await this.call<
      {
        id: string;
        code: string;
        title: string;
        created_at: string;
        all_paid: boolean;
        participants_count: number;
        items_count: number;
      }[]
    >('admin_list_bills', { p_token: token });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      allPaid: r.all_paid,
      createdAt: r.created_at,
      participantsCount: r.participants_count,
      itemsCount: r.items_count,
    }));
  }

  deleteBill(billId: string, token: string) {
    return this.call<void>('delete_bill', { p_bill_id: billId, p_token: token });
  }

  reopenBill(billId: string, token: string) {
    return this.call<void>('reopen_bill', { p_bill_id: billId, p_token: token });
  }

  /** Llama a una función de la base de datos y lanza error si falla. */
  private async call<T = void>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.db.rpc(fn, args);
    if (error) throw toError(error);
    return data as T;
  }
}

/** Convierte la cuenta que entrega la base de datos al modelo de la app. */
function mapBill(row: BillJson): SharedBill {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    locked: row.locked,
    allPaid: row.all_paid,
    settings: {
      pricesIncludeTax: row.prices_include_tax,
      taxRate: Number(row.tax_rate),
      tipRate: Number(row.tip_rate),
    },
    items: row.items.map((i) => ({
      id: i.id,
      name: i.name,
      unitPrice: Number(i.unit_price),
      quantity: i.quantity,
    })),
    participants: row.participants.map((p) => ({ id: p.id, name: p.name, paid: p.paid })),
    claims: row.claims.map((c) => ({ itemId: c.item_id, participantId: c.participant_id })),
    payerId: row.payer_id,
    payerDetails: row.payer_details,
    expectedPeople: row.expected_people,
  };
}

/** Traduce errores de Supabase a mensajes entendibles. */
function toError(error: { message: string; code?: string }): Error {
  const message = error.message;
  if (message.includes('ya está pagada')) {
    return new Error('La cuenta ya está pagada y no se puede editar.');
  }
  if (message.includes('cerrada')) return new Error('La cuenta está cerrada.');
  if (message.includes('No autorizado')) return new Error('No tienes permiso para hacer esto.');
  if (message.includes('Failed to fetch')) {
    return new Error('Sin conexión. Revisa tu internet e inténtalo de nuevo.');
  }
  return new Error(message);
}
