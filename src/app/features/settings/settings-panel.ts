import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BillStore } from '../../core/services/bill-store';

/** Panel de configuración de IVA y propina. */
@Component({
  selector: 'app-settings-panel',
  imports: [FormsModule],
  templateUrl: './settings-panel.html',
})
export class SettingsPanel {
  protected readonly store = inject(BillStore);
  /** Atajos de propina más comunes. */
  protected readonly tipPresets = [0, 10, 15];

  protected setRate(field: 'taxRate' | 'tipRate', value: number | null): void {
    if (value === null || value < 0) return;
    this.store.updateSettings({ [field]: value });
  }
}
