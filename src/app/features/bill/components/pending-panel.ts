import { Component, inject } from '@angular/core';
import { ClpPipe } from '../../../shared/pipes/clp.pipe';
import { SharedBillStore } from '../shared-bill-store';

/** Solo para el creador: quiénes entraron pero aún no han pagado. */
@Component({
  selector: 'app-pending-panel',
  imports: [ClpPipe],
  template: `
    @let pending = store.pending();
    <section class="card">
      <h2>Faltan por pagar ({{ pending.length }})</h2>

      @for (person of pending; track person.id) {
        <div class="pending-row">
          <span>{{ person.name }}</span>
          <strong>{{ totalOf(person.id) | clp }}</strong>
          <button
            type="button"
            class="ghost"
            [disabled]="store.paymentBlocked()"
            (click)="store.setPaid(person.id, true)"
          >
            Marcar pagado
          </button>
        </div>
      } @empty {
        <p class="hint">
          {{ store.bill()!.participants.length ? 'Todos los que entraron ya pagaron.' : 'Aún no entra nadie.' }}
        </p>
      }

      @if (store.payer(); as payer) {
        <p class="hint">{{ payer.name }} pagó la cuenta, por eso no aparece en la lista.</p>
      }
    </section>
  `,
})
export class PendingPanel {
  protected readonly store = inject(SharedBillStore);

  protected totalOf(personId: string): number {
    return this.store.result()?.people.find((p) => p.person.id === personId)?.total ?? 0;
  }
}
