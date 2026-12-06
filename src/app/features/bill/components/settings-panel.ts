import { Component, inject } from '@angular/core';
import { SharedBillStore } from '../shared-bill-store';

/** Configuración de la cuenta (solo administrador): nombre, IVA, propina y cierre. */
@Component({
  selector: 'app-settings-panel',
  template: `
    @let bill = store.bill()!;
    <section class="card">
      <h2>Configuración</h2>

      <!-- Con la cuenta pagada nada se puede cambiar -->
      <fieldset class="plain" [disabled]="store.allPaid()">
        <label class="field">
          Nombre de la cuenta
          <input maxlength="80" [value]="bill.title" (change)="store.updateSettings({ title: textOf($event) })" />
        </label>

        <label class="switch">
          <input
            type="checkbox"
            [checked]="bill.settings.pricesIncludeTax"
            (change)="store.updateSettings({ pricesIncludeTax: checkedOf($event) })"
          />
          Los precios de la boleta ya incluyen IVA
        </label>

        <div class="settings-grid">
          <label>
            IVA (%)
            <input type="number" min="0" max="100" [value]="bill.settings.taxRate" (change)="setRate('taxRate', $event)" />
          </label>
          <label>
            Propina (%)
            <input type="number" min="0" max="100" [value]="bill.settings.tipRate" (change)="setRate('tipRate', $event)" />
          </label>
        </div>

        <div class="assign">
          @for (preset of tipPresets; track preset) {
            <button
              type="button"
              class="toggle"
              [class.active]="bill.settings.tipRate === preset"
              (click)="store.updateSettings({ tipRate: preset })"
            >
              {{ preset === 0 ? 'Sin propina' : preset + '%' }}
            </button>
          }
        </div>

        <hr />
        <label class="switch">
          <input type="checkbox" [checked]="bill.locked" (change)="store.updateSettings({ locked: checkedOf($event) })" />
          Cerrar cuenta (nadie más puede unirse ni cambiar lo marcado)
        </label>
      </fieldset>
    </section>
  `,
})
export class SettingsPanel {
  protected readonly store = inject(SharedBillStore);
  protected readonly tipPresets = [0, 10, 15];

  protected setRate(field: 'taxRate' | 'tipRate', event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value) && value >= 0 && value <= 100) {
      void this.store.updateSettings({ [field]: value });
    }
  }

  protected textOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected checkedOf(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }
}
