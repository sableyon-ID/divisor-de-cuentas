import { Component, inject } from '@angular/core';
import { SharedBillStore } from '../shared-bill-store';

/** Lista de personas que se unieron a la cuenta. */
@Component({
  selector: 'app-participants-panel',
  template: `
    @let bill = store.bill()!;
    <section class="card">
      <h2>Personas ({{ bill.participants.length }})</h2>
      @if (bill.participants.length) {
        <ul class="chips">
          @for (person of bill.participants; track person.id) {
            <li class="chip" [class.me]="person.id === store.me()?.id">
              <span class="chip-name">{{ person.name }}</span>
              @if (person.id === store.me()?.id) {
                <small>(tú)</small>
              }
              @if (person.paid && person.id !== bill.payerId) {
                <span class="chip-check" title="Ya pagó" aria-label="Ya pagó">✓</span>
              }
              @if (store.isAdmin()) {
                <button
                  type="button"
                  class="chip-remove"
                  [disabled]="store.allPaid()"
                  [attr.aria-label]="'Quitar a ' + person.name"
                  (click)="remove(person.id, person.name)"
                >
                  ×
                </button>
              }
            </li>
          }
        </ul>
      } @else {
        <p class="hint">Aún no se une nadie. Comparte el link.</p>
      }

      @if (store.me(); as me) {
        <button type="button" class="link-btn" (click)="store.setIdentity(null)">
          No soy {{ me.name }}
        </button>
      }
    </section>
  `,
})
export class ParticipantsPanel {
  protected readonly store = inject(SharedBillStore);

  protected remove(id: string, name: string): void {
    if (confirm(`¿Quitar a ${name}? Se borrará lo que marcó.`)) {
      void this.store.removeParticipant(id);
    }
  }
}
