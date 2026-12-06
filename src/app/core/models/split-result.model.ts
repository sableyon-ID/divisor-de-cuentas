import { Person } from './person.model';
import { Product } from './product.model';

/** Parte de un producto que le corresponde a una persona. */
export interface PersonItemShare {
  productId: string;
  productName: string;
  /** Monto que le toca pagar de este producto (antes de IVA agregado/propina). */
  amount: number;
  /** Cantidad de personas entre las que se dividió el producto. */
  sharedWith: number;
}

/** Desglose de lo que paga una persona. */
export interface PersonSplit {
  person: Person;
  items: PersonItemShare[];
  /** Suma de sus productos según los precios de la boleta. */
  consumption: number;
  /** Monto neto (sin IVA). */
  net: number;
  tax: number;
  tip: number;
  /** Total final a pagar, redondeado a pesos enteros. */
  total: number;
}

/** Resultado completo de la división. */
export interface SplitResult {
  people: PersonSplit[];
  consumption: number;
  net: number;
  tax: number;
  tip: number;
  /** Suma de los totales por persona (cuadra exactamente). */
  total: number;
  /** Monto de productos que nadie tiene asignado. */
  unassignedAmount: number;
  unassignedProducts: Product[];
}
