import { Component, inject, input, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ItemsPanel } from './components/items-panel';
import { JoinPanel } from './components/join-panel';
import { ParticipantsPanel } from './components/participants-panel';
import { PaymentPanel } from './components/payment-panel';
import { PendingPanel } from './components/pending-panel';
import { SettingsPanel } from './components/settings-panel';
import { SharePanel } from './components/share-panel';
import { SummaryPanel } from './components/summary-panel';
import { SharedBillStore } from './shared-bill-store';

/** Página de una cuenta compartida: /c/:code */
@Component({
  selector: 'app-bill-page',
  imports: [
    RouterLink,
    SharePanel,
    JoinPanel,
    PaymentPanel,
    PendingPanel,
    ItemsPanel,
    ParticipantsPanel,
    SettingsPanel,
    SummaryPanel,
  ],
  providers: [SharedBillStore],
  templateUrl: './bill-page.html',
})
export class BillPage implements OnInit {
  /** Código de la cuenta (viene de la URL). */
  readonly code = input.required<string>();
  /** Token de administrador opcional (?admin=...), para abrir como creador en otro dispositivo. */
  readonly admin = input<string>();

  protected readonly store = inject(SharedBillStore);
  private readonly router = inject(Router);

  async ngOnInit(): Promise<void> {
    await this.store.load(this.code(), this.admin());
    // Se quita el token de la barra de direcciones para no compartirlo por error
    if (this.admin()) {
      await this.router.navigate([], { queryParams: {}, replaceUrl: true });
    }
  }
}
