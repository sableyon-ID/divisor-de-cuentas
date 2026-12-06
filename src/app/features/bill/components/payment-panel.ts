import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClpPipe } from '../../../shared/pipes/clp.pipe';
import { SharedBillStore } from '../shared-bill-store';

/**
 * Pago de la cuenta:
 * - Quien pagó en el local registra sus datos de transferencia para que el resto los vea.
 * - Cada persona ve cuánto le toca y marca "Ya pagué".
 */
@Component({
  selector: 'app-payment-panel',
  imports: [FormsModule, ClpPipe],
  template: `
    @let bill = store.bill()!;
    @let me = store.me();
    @let payer = store.payer();
    @let frozen = store.allPaid();

    <section class="card payment">
      <h2>Pago de la cuenta</h2>

      @if (payer) {
        <p class="hint">
          Pagó <strong>{{ payer.name }}</strong
          >. Transfiérele tu parte a estos datos:
        </p>
        <pre class="bank-details">{{ bill.payerDetails }}</pre>
        <div class="row">
          <button type="button" (click)="copy()">
            {{ copied() ? '¡Copiado!' : 'Copiar datos' }}
          </button>
          @if (canEditPayer()) {
            <button type="button" class="ghost" [disabled]="frozen" (click)="startEdit(bill.payerDetails ?? '')">
              Editar
            </button>
            <button type="button" class="ghost danger" [disabled]="frozen" (click)="clear()">
              Quitar
            </button>
          }
        </div>
      } @else if (me) {
        @if (store.canBecomePayer()) {
          <p class="hint">
            Si tú pagaste la cuenta en el local, registra tus datos para que el resto te transfiera.
          </p>
          @if (!editing()) {
            <button type="button" [disabled]="frozen" (click)="startEdit('')">Yo pagué la cuenta</button>
          }
        } @else {
          <p class="hint">
            Para registrar tus datos entra desde el dispositivo donde te uniste, o pídeselo al creador.
          </p>
        }
      } @else {
        <p class="hint">Aquí aparecerán los datos para transferir cuando alguien registre que pagó.</p>
      }

      @if (editing()) {
        <form class="payer-form" (ngSubmit)="save()">
          <label>
            Datos para transferir
            <textarea
              name="payerDetails"
              rows="6"
              maxlength="600"
              placeholder="Nombre&#10;RUT&#10;Banco&#10;Tipo de cuenta&#10;Número de cuenta"
              [(ngModel)]="draft"
            ></textarea>
          </label>
          <div class="row">
            <button type="submit" [disabled]="saving()">Guardar</button>
            <button type="button" class="ghost" (click)="editing.set(false)">Cancelar</button>
          </div>
        </form>
      }

      @if (me) {
        <div class="my-share">
          @if (me.id === payer?.id) {
            <span>Tú pagaste la cuenta: los demás te transferirán su parte.</span>
          } @else {
            <span>
              Tu parte: <strong>{{ myTotal() | clp }}</strong>
            </span>
            <button
              type="button"
              class="toggle"
              [class.active]="me.paid"
              [disabled]="frozen || (store.paymentBlocked() && !me.paid)"
              (click)="store.setPaid(me.id, !me.paid)"
            >
              {{ me.paid ? '✓ Ya pagué' : 'Ya pagué' }}
            </button>
          }
        </div>
      }
    </section>
  `,
})
export class PaymentPanel {
  protected readonly store = inject(SharedBillStore);

  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly copied = signal(false);
  protected draft = '';

  /** Lo que le toca pagar a esta persona. */
  protected readonly myTotal = computed(() => {
    const id = this.store.me()?.id;
    return this.store.result()?.people.find((p) => p.person.id === id)?.total ?? 0;
  });

  /** Puede editar o quitar los datos: quien pagó (desde su dispositivo) o un administrador. */
  protected readonly canEditPayer = computed(() => {
    const payer = this.store.payer();
    if (!payer) return false;
    return this.store.isAdmin() || (this.store.me()?.id === payer.id && this.store.canBecomePayer());
  });

  protected startEdit(initial: string): void {
    this.draft = initial;
    this.editing.set(true);
  }

  protected async save(): Promise<void> {
    // Si ya hay alguien que pagó se editan sus datos; si no, la persona actual pasa a serlo
    const target = this.store.payer()?.id ?? this.store.me()?.id;
    if (!target) return;
    this.saving.set(true);
    const ok = await this.store.savePayer(target, this.draft);
    this.saving.set(false);
    if (ok) this.editing.set(false);
  }

  protected clear(): void {
    const name = this.store.payer()?.name;
    if (confirm(`¿Quitar a ${name} como quien pagó? Se borrarán los datos de transferencia.`)) {
      void this.store.clearPayer();
    }
  }

  protected async copy(): Promise<void> {
    const text = this.store.bill()?.payerDetails ?? '';
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    } catch {
      prompt('Copia estos datos:', text);
    }
  }
}
