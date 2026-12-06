import { Bill, BillSettings } from './bill.model';
import { Person } from './person.model';

/** Producto tal como se guarda en la base de datos (sin asignaciones). */
export interface SharedItem {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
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
  locked: boolean;
  settings: BillSettings;
  items: SharedItem[];
  participants: Person[];
  claims: Claim[];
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
