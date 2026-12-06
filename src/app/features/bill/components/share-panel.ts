import { Component, computed, inject, signal } from '@angular/core';
import { SharedBillStore } from '../shared-bill-store';

/** Título de la cuenta y botones para compartir el link. */
@Component({
  selector: 'app-share-panel',
  template: `
    @let bill = store.bill()!;
    <section class="card">
      <div class="share-header">
        <h2>{{ bill.title }}</h2>
        @if (bill.allPaid) {
          <span class="badge ok">✓ Pagada</span>
        } @else if (bill.locked) {
          <span class="badge">Cerrada</span>
        }
      </div>
      <p class="hint">Comparte este link para que cada uno marque lo que consumió:</p>
      <div class="row">
        <input readonly aria-label="Link para compartir" [value]="guestLink()" (focus)="$any($event.target).select()" />
        @if (canShare) {
          <button type="button" (click)="share()">Compartir</button>
        }
        <button type="button" (click)="copy(guestLink(), 'guest')">
          {{ copied() === 'guest' ? '¡Copiado!' : 'Copiar' }}
        </button>
      </div>

      @if (adminLink(); as link) {
        <details class="admin-link">
          <summary>Link de administrador</summary>
          <p class="hint">
            Permite editar la cuenta desde otro dispositivo. <strong>No lo compartas.</strong>
          </p>
          <button type="button" class="ghost" (click)="copy(link, 'admin')">
            {{ copied() === 'admin' ? '¡Copiado!' : 'Copiar link de administrador' }}
          </button>
        </details>
      }
    </section>
  `,
})
export class SharePanel {
  protected readonly store = inject(SharedBillStore);
  protected readonly copied = signal<'guest' | 'admin' | null>(null);
  protected readonly canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  // La app usa rutas con "#", así funciona en GitHub Pages sin configuración extra
  protected readonly guestLink = computed(
    () => `${location.origin}${location.pathname}#/c/${this.store.bill()!.code}`,
  );
  /**
   * Solo existe si este navegador tiene el token propio de la cuenta.
   * Nunca se usa el token del administrador general: no debe quedar en un link.
   */
  protected readonly adminLink = computed(() => {
    const token = this.store.billAdminToken();
    return token ? `${this.guestLink()}?admin=${token}` : null;
  });

  protected async copy(text: string, kind: 'guest' | 'admin'): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(kind);
      setTimeout(() => this.copied.set(null), 2000);
    } catch {
      // Navegadores sin acceso al portapapeles: se muestra para copiar a mano
      prompt('Copia este link:', text);
    }
  }

  protected async share(): Promise<void> {
    try {
      await navigator.share({
        title: this.store.bill()!.title,
        text: 'Marca lo que consumiste para dividir la cuenta',
        url: this.guestLink(),
      });
    } catch {
      // El usuario canceló el diálogo de compartir
    }
  }
}
