import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { SharedBillStore } from '../shared-bill-store';

/** "¿Quién eres?": unirse con un nombre nuevo o elegir uno existente. */
@Component({
  selector: 'app-join-panel',
  imports: [FormsModule],
  template: `
    @let bill = store.bill()!;
    <section class="card highlight">
      <h2>¿Quién eres?</h2>

      @if (bill.participants.length) {
        <p class="hint">Si ya te uniste desde otro dispositivo, elige tu nombre:</p>
        <div class="assign">
          @for (person of bill.participants; track person.id) {
            <button type="button" class="toggle" (click)="store.setIdentity(person.id)">
              Soy {{ person.name }}
            </button>
          }
        </div>
      }

      @if (bill.allPaid) {
        <p class="hint">La cuenta ya está pagada: no se pueden unir personas nuevas.</p>
      } @else if (bill.locked) {
        <p class="hint">La cuenta está cerrada: ya no se pueden unir personas nuevas.</p>
      } @else {
        <form class="row join-form" (ngSubmit)="join()">
          <input
            name="participantName"
            placeholder="Tu nombre"
            autocomplete="given-name"
            maxlength="40"
            [(ngModel)]="name"
          />
          <button type="submit" [disabled]="joining()">Unirme</button>
        </form>
      }

      @if (store.isAdmin()) {
        <p class="hint">Como administrador puedes editar los productos sin unirte.</p>
      }
    </section>
  `,
})
export class JoinPanel {
  protected readonly store = inject(SharedBillStore);
  protected readonly name = signal('');
  protected readonly joining = signal(false);

  protected async join(): Promise<void> {
    this.joining.set(true);
    await this.store.join(this.name());
    this.joining.set(false);
    this.name.set('');
  }
}
