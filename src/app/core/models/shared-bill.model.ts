import { Bill, BillSettings } from './bill.model';
import { Person } from './person.model';

/** Producto tal como se guarda en la base de datos (sin asignaciones). */
export interface SharedItem {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
}

/** Persona de una cuenta compartida, con su estado de pago. */
export interface SharedParticipant extends Person {
  /** true cuando ya pagó su parte. */
  paid: boolean;
}

/** Relación "esta persona marcó este producto". */
export interface Claim {
  itemId: string;
  participantId: string;
}

/** Cuenta compartida completa, tal como llega desde Supabase. */
export interface SharedBill {
  id: string;
  code: string;
  title: string;
  /** Cerrada: nadie puede unirse ni cambiar lo que marcó. */
  locked: boolean;
  /** El creador la dio por pagada por todos: queda congelada para todos. */
  allPaid: boolean;
  settings: BillSettings;
  items: SharedItem[];
  participants: SharedParticipant[];
  claims: Claim[];
  /** Persona que adelantó el pago en el local (null si nadie lo registró). */
  payerId: string | null;
  /** Datos de transferencia de quien pagó (nombre, RUT, banco, cuenta...). */
  payerDetails: string | null;
}

/**
 * Convierte la cuenta compartida al formato que usa la calculadora.
 * Cada producto queda asignado a todas las personas que lo marcaron.
 */
export function toBill(shared: SharedBill): Bill {
  return {
    people: shared.participants,
    settings: shared.settings,
    products: shared.items.map((item) => ({
      ...item,
      assignedTo: shared.claims
        .filter((c) => c.itemId === item.id)
        .map((c) => c.participantId),
    })),
  };
}

/**
 * Personas que entraron pero aún no pagan.
 * Quien adelantó el pago no le debe nada a nadie, así que no cuenta.
 */
export function pendingParticipants(shared: SharedBill): SharedParticipant[] {
  return shared.participants.filter((p) => !p.paid && p.id !== shared.payerId);
}
