import { Person } from './person.model';
import { Product } from './product.model';

/** Configuración de impuestos y propina de la cuenta. */
export interface BillSettings {
  /** true: los precios de la boleta ya incluyen IVA (lo normal en Chile). */
  pricesIncludeTax: boolean;
  /** Tasa de IVA en porcentaje (ej: 19). */
  taxRate: number;
  /** Propina en porcentaje (ej: 10). 0 = sin propina. */
  tipRate: number;
}

/** Estado completo de una cuenta a dividir. */
export interface Bill {
  people: Person[];
  products: Product[];
  settings: BillSettings;
}

export const DEFAULT_SETTINGS: BillSettings = {
  pricesIncludeTax: true,
  taxRate: 19,
  tipRate: 10,
};

/** Crea una cuenta vacía con la configuración por defecto. */
export function createEmptyBill(): Bill {
  return { people: [], products: [], settings: { ...DEFAULT_SETTINGS } };
}
