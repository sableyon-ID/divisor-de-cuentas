import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Person } from '../../../core/models';
import { ClpPipe } from '../../../shared/pipes/clp.pipe';
import { SharedBillStore } from '../shared-bill-store';

/**
 * Productos de la boleta.
 * - Administrador: agrega, edita, elimina y puede marcar por cualquier persona.
 * - Invitado: marca "Es mío" en lo que consumió.
 * Si varias personas marcan el mismo producto, se divide entre ellas.
 * Con la cuenta pagada todo queda deshabilitado, también para el creador.
 */
@Component({
  selector: 'app-items-panel',
  imports: [FormsModule, ClpPipe],
  templateUrl: './items-panel.html',
})
export class ItemsPanel {
  protected readonly store = inject(SharedBillStore);

  // Formulario de nuevo producto (solo administrador)
  protected readonly name = signal('');
  protected readonly price = signal<number | null>(null);
  protected readonly quantity = signal(1);
  protected readonly adding = signal(false);

  protected async add(): Promise<void> {
    const price = this.price();
    if (!this.name().trim() || price === null || price < 0) return;
    this.adding.set(true);
    const ok = await this.store.addItem(this.name(), price, this.quantity() || 1);
    this.adding.set(false);
    if (ok) {
      this.name.set('');
      this.price.set(null);
      this.quantity.set(1);
    }
  }

  /** Personas que marcaron el producto. */
  protected claimersOf(itemId: string): Person[] {
    const bill = this.store.bill();
    if (!bill) return [];
    const ids = new Set(bill.claims.filter((c) => c.itemId === itemId).map((c) => c.participantId));
    return bill.participants.filter((p) => ids.has(p.id));
  }

  protected namesOf(people: Person[]): string {
    return people.map((p) => p.name).join(', ');
  }

  protected confirmDelete(itemId: string, name: string): void {
    if (confirm(`¿Eliminar "${name}"?`)) void this.store.deleteItem(itemId);
  }

  /** Lee el valor de un input como número (para los eventos change). */
  protected numberOf(event: Event): number {
    return Number((event.target as HTMLInputElement).value);
  }

  protected textOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}
