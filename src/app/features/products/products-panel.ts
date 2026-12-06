import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Product } from '../../core/models';
import { BillStore } from '../../core/services/bill-store';
import { ClpPipe } from '../../shared/pipes/clp.pipe';

/** Panel para ingresar los productos de la boleta y asignarlos a personas. */
@Component({
  selector: 'app-products-panel',
  imports: [FormsModule, ClpPipe],
  templateUrl: './products-panel.html',
})
export class ProductsPanel {
  protected readonly store = inject(BillStore);

  // Campos del formulario de nuevo producto
  protected readonly name = signal('');
  protected readonly price = signal<number | null>(null);
  protected readonly quantity = signal(1);

  protected add(): void {
    const price = this.price();
    if (price === null) return;
    this.store.addProduct(this.name(), price, this.quantity() || 1);
    this.name.set('');
    this.price.set(null);
    this.quantity.set(1);
  }

  protected isAssigned(product: Product, personId: string): boolean {
    return product.assignedTo.includes(personId);
  }

  protected isAssignedToAll(product: Product): boolean {
    const people = this.store.people();
    return people.length > 0 && people.every((p) => product.assignedTo.includes(p.id));
  }

  /** Actualiza un campo numérico solo si el valor es válido. */
  protected updateNumber(
    product: Product,
    field: 'unitPrice' | 'quantity',
    value: number | null,
  ): void {
    if (value === null || value < 0 || (field === 'quantity' && value === 0)) return;
    this.store.updateProduct(product.id, { [field]: value });
  }
}
