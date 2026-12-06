import { Component, inject } from '@angular/core';
import { ClpPipe } from '../../../shared/pipes/clp.pipe';
import { SharedBillStore } from '../shared-bill-store';

/** Cuánto paga cada persona y los totales de la cuenta. */
@Component({
  selector: 'app-summary-panel',
  imports: [ClpPipe],
  templateUrl: './summary-panel.html',
})
export class SummaryPanel {
  protected readonly store = inject(SharedBillStore);
}
