/** Ítem de la boleta. */
export interface Product {
  id: string;
  name: string;
  /** Precio unitario tal como aparece en la boleta. */
  unitPrice: number;
  quantity: number;
  /**
   * IDs de las personas que consumieron este producto.
   * El monto se divide en partes iguales entre ellas.
   * Si está vacío, el producto queda "sin asignar".
   */
  assignedTo: string[];
}
