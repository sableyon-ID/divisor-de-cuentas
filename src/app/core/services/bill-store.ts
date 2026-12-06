import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { generateId } from '../../shared/utils/id';
import { calculateSplit } from '../calculation/split-calculator';
import { Bill, BillSettings, createEmptyBill, Product } from '../models';
import { BillStorage } from './bill-storage';

/**
 * Estado central de la cuenta, basado en signals.
 * Los componentes leen de aquí y llaman a sus métodos para modificarlo;
 * cada cambio se guarda automáticamente en localStorage.
 */
@Injectable({ providedIn: 'root' })
export class BillStore {
  private readonly storage = inject(BillStorage);
  private readonly state = signal<Bill>(this.storage.load() ?? createEmptyBill());

  readonly people = computed(() => this.state().people);
  readonly products = computed(() => this.state().products);
  readonly settings = computed(() => this.state().settings);
  /** Resultado de la división, se recalcula solo cuando cambia el estado. */
  readonly result = computed(() => calculateSplit(this.state()));

  constructor() {
    // Persiste cada cambio del estado
    effect(() => this.storage.save(this.state()));
  }

  // --- Personas ---

  addPerson(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.state.update((bill) => ({
      ...bill,
      people: [...bill.people, { id: generateId(), name: trimmed }],
    }));
  }

  renamePerson(id: string, name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;
    this.state.update((bill) => ({
      ...bill,
      people: bill.people.map((p) => (p.id === id ? { ...p, name: trimmed } : p)),
    }));
  }

  /** Elimina a la persona y la quita de todos los productos asignados. */
  removePerson(id: string): void {
    this.state.update((bill) => ({
      ...bill,
      people: bill.people.filter((p) => p.id !== id),
      products: bill.products.map((prod) => ({
        ...prod,
        assignedTo: prod.assignedTo.filter((pid) => pid !== id),
      })),
    }));
  }

  // --- Productos ---

  addProduct(name: string, unitPrice: number, quantity = 1): void {
    const trimmed = name.trim();
    if (!trimmed || !(unitPrice >= 0) || !(quantity > 0)) return;
    const product: Product = {
      id: generateId(),
      name: trimmed,
      unitPrice,
      quantity,
      assignedTo: [],
    };
    this.state.update((bill) => ({ ...bill, products: [...bill.products, product] }));
  }

  updateProduct(id: string, changes: Partial<Omit<Product, 'id'>>): void {
    this.state.update((bill) => ({
      ...bill,
      products: bill.products.map((p) => (p.id === id ? { ...p, ...changes } : p)),
    }));
  }

  removeProduct(id: string): void {
    this.state.update((bill) => ({
      ...bill,
      products: bill.products.filter((p) => p.id !== id),
    }));
  }

  /** Marca o desmarca a una persona como consumidora del producto. */
  toggleAssignment(productId: string, personId: string): void {
    const product = this.products().find((p) => p.id === productId);
    if (!product) return;
    const assignedTo = product.assignedTo.includes(personId)
      ? product.assignedTo.filter((id) => id !== personId)
      : [...product.assignedTo, personId];
    this.updateProduct(productId, { assignedTo });
  }

  /** Asigna el producto a todos; si ya lo tienen todos, lo desasigna. */
  toggleAssignAll(productId: string): void {
    const product = this.products().find((p) => p.id === productId);
    if (!product) return;
    const allIds = this.people().map((p) => p.id);
    const everyoneAssigned = allIds.every((id) => product.assignedTo.includes(id));
    this.updateProduct(productId, { assignedTo: everyoneAssigned ? [] : allIds });
  }

  // --- Configuración ---

  updateSettings(changes: Partial<BillSettings>): void {
    this.state.update((bill) => ({ ...bill, settings: { ...bill.settings, ...changes } }));
  }

  /** Borra todo y empieza una cuenta nueva. */
  reset(): void {
    this.state.set(createEmptyBill());
  }
}
