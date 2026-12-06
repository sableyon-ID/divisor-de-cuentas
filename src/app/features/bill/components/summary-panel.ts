import { Component, inject } from '@angular/core';
import { ClpPipe } from '../../../shared/pipes/clp.pipe';
import { SharedBillStore } from '../shared-bill-store';

/** Cuánto paga cada persona, los totales y el cierre de la cuenta como pagada. */
@Component({
  selector: 'app-summary-panel',
  imports: [ClpPipe],
  templateUrl: './summary-panel.html',
})
export class SummaryPanel {
  protected readonly store = inject(SharedBillStore);

  protected isPaid(personId: string): boolean {
    return this.store.bill()?.participants.find((p) => p.id === personId)?.paid ?? false;
  }

  /** El creador da la cuenta por pagada por todos. Después nadie puede editarla. */
  protected markAllPaid(): void {
    const missing = this.store.pending().length;
    const message = missing
      ? `Aún faltan ${missing} persona(s) por pagar. ¿Dar la cuenta por pagada de todas formas? Nadie podrá editarla después.`
      : '¿Dar la cuenta por pagada? Nadie podrá editarla después.';
    if (confirm(message)) void this.store.markAllPaid();
  }

  protected reopen(): void {
    if (confirm('¿Reabrir la cuenta? Volverá a poder editarse.')) void this.store.reopen();
  }
}
