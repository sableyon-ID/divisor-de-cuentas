import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BillStore } from '../../core/services/bill-store';

/** Panel para agregar y quitar las personas que participan. */
@Component({
  selector: 'app-people-panel',
  imports: [FormsModule],
  templateUrl: './people-panel.html',
})
export class PeoplePanel {
  protected readonly store = inject(BillStore);
  protected readonly newName = signal('');

  protected add(): void {
    this.store.addPerson(this.newName());
    this.newName.set('');
  }
}
