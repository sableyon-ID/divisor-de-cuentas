import { Component, inject } from '@angular/core';
import { BillStore } from './core/services/bill-store';
import { PeoplePanel } from './features/people/people-panel';
import { ProductsPanel } from './features/products/products-panel';
import { SettingsPanel } from './features/settings/settings-panel';
import { SummaryPanel } from './features/summary/summary-panel';

/** Componente raíz: organiza los paneles de la aplicación. */
@Component({
  selector: 'app-root',
  imports: [PeoplePanel, ProductsPanel, SettingsPanel, SummaryPanel],
  templateUrl: './app.html',
})
export class App {
  private readonly store = inject(BillStore);

  protected newBill(): void {
    if (confirm('¿Borrar todo y empezar una cuenta nueva?')) {
      this.store.reset();
    }
  }
}
