import { Component, inject } from '@angular/core';
import { BillStore } from '../../core/services/bill-store';
import { ClpPipe } from '../../shared/pipes/clp.pipe';

/** Muestra cuánto paga cada persona y los totales de la cuenta. */
@Component({
  selector: 'app-summary-panel',
  imports: [ClpPipe],
  templateUrl: './summary-panel.html',
})
export class SummaryPanel {
  protected readonly store = inject(BillStore);
}
