import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { calculateSplit } from '../../core/calculation/split-calculator';
import { BillSettings, SharedBill, SharedItem, toBill } from '../../core/models';
import { BillRepository } from '../../core/services/bill-repository';
import { LocalIdentity } from '../../core/services/local-identity';

export type LoadStatus = 'loading' | 'ready' | 'not-found' | 'error';

/**
 * Estado de UNA cuenta compartida mientras está abierta.
 * Se provee en la página de la cuenta (no es global): al salir de la página
 * se destruye y deja de escuchar cambios en tiempo real.
 */
@Injectable()
export class SharedBillStore {
  private readonly repo = inject(BillRepository);
  private readonly identity = inject(LocalIdentity);

  readonly bill = signal<SharedBill | null>(null);
  readonly status = signal<LoadStatus>('loading');
  /** Último error de una acción, para mostrar al usuario. */
  readonly error = signal<string | null>(null);
  readonly adminToken = signal<string | null>(null);
  private readonly participantId = signal<string | null>(null);

  readonly isAdmin = computed(() => this.adminToken() !== null);
  readonly locked = computed(() => this.bill()?.locked ?? false);
  /** La persona con la que este navegador se unió (null si aún no elige). */
  readonly me = computed(() => {
    const id = this.participantId();
    return this.bill()?.participants.find((p) => p.id === id) ?? null;
  });
  /** Resultado de la división, usando la misma calculadora de la fase 1. */
  readonly result = computed(() => {
    const bill = this.bill();
    return bill ? calculateSplit(toBill(bill)) : null;
  });

  private code = '';
  private unsubscribe?: () => void;
  private refreshing = false;
  private refreshQueued = false;

  constructor() {
    // Al volver a la pestaña se recarga por si se perdió algún cambio
    const onVisible = () => document.visibilityState === 'visible' && this.refresh();
    document.addEventListener('visibilitychange', onVisible);
    inject(DestroyRef).onDestroy(() => {
      this.unsubscribe?.();
      document.removeEventListener('visibilitychange', onVisible);
    });
  }

  /** Carga la cuenta y comienza a escuchar cambios. */
  async load(code: string, adminTokenFromLink?: string | null): Promise<void> {
    this.code = code;
    this.status.set('loading');
    try {
      const bill = await this.repo.fetchBill(code);
      if (!bill) {
        this.status.set('not-found');
        return;
      }

      const access = this.identity.get(code);
      let token = access?.adminToken ?? null;
      // Link de administrador: se valida antes de aceptarlo
      if (adminTokenFromLink && adminTokenFromLink !== token) {
        if (await this.repo.verifyAdmin(bill.id, adminTokenFromLink)) token = adminTokenFromLink;
      }

      this.adminToken.set(token);
      this.participantId.set(access?.participantId ?? null);
      this.bill.set(bill);
      this.identity.save(code, { title: bill.title, adminToken: token ?? undefined });
      this.status.set('ready');

      this.unsubscribe?.();
      this.unsubscribe = this.repo.subscribe(bill.id, () => this.refresh());
    } catch (e) {
      this.error.set(messageOf(e));
      this.status.set('error');
    }
  }

  /** Vuelve a leer la cuenta. Si llegan varios avisos juntos, se agrupan. */
  async refresh(): Promise<void> {
    if (!this.code || this.status() !== 'ready') return;
    if (this.refreshing) {
      this.refreshQueued = true;
      return;
    }
    this.refreshing = true;
    try {
      const bill = await this.repo.fetchBill(this.code);
      if (bill) {
        this.bill.set(bill);
        this.identity.save(this.code, { title: bill.title });
      }
    } catch {
      // Error temporal de red: se reintentará con el próximo aviso
    } finally {
      this.refreshing = false;
      if (this.refreshQueued) {
        this.refreshQueued = false;
        void this.refresh();
      }
    }
  }

  // --- Identidad ---

  async join(name: string): Promise<void> {
    const trimmed = name.trim();
    const bill = this.bill();
    if (!trimmed || !bill) return;
    await this.run(async () => {
      const id = await this.repo.joinBill(bill.id, trimmed);
      this.setIdentity(id);
    });
  }

  /** "Soy esta persona": para quien ya se había unido desde otro dispositivo. */
  setIdentity(participantId: string | null): void {
    this.participantId.set(participantId);
    this.identity.save(this.code, { participantId: participantId ?? undefined });
  }

  // --- Marcar productos ---

  isClaimedBy(itemId: string, participantId: string): boolean {
    return (
      this.bill()?.claims.some((c) => c.itemId === itemId && c.participantId === participantId) ??
      false
    );
  }

  /** Marca o desmarca un producto. Se refleja al instante y luego se guarda. */
  async toggleClaim(itemId: string, participantId: string): Promise<void> {
    const claimed = !this.isClaimedBy(itemId, participantId);
    // Actualización optimista: la pantalla cambia sin esperar al servidor
    this.bill.update((b) =>
      b
        ? {
            ...b,
            claims: claimed
              ? [...b.claims, { itemId, participantId }]
              : b.claims.filter((c) => !(c.itemId === itemId && c.participantId === participantId)),
          }
        : b,
    );
    await this.run(() => this.repo.setClaim(itemId, participantId, claimed));
  }

  // --- Acciones del administrador ---

  addItem(name: string, unitPrice: number, quantity: number): Promise<void> {
    return this.adminRun((bill, token) =>
      this.repo.addItem(bill.id, token, name.trim(), unitPrice, quantity),
    );
  }

  updateItem(item: SharedItem, changes: Partial<Omit<SharedItem, 'id'>>): Promise<void> {
    const next = { ...item, ...changes };
    if (!next.name.trim() || !(next.unitPrice >= 0) || !(next.quantity > 0)) {
      return Promise.resolve();
    }
    return this.adminRun((_, token) =>
      this.repo.updateItem(item.id, token, next.name.trim(), next.unitPrice, next.quantity),
    );
  }

  deleteItem(itemId: string): Promise<void> {
    return this.adminRun((_, token) => this.repo.deleteItem(itemId, token));
  }

  removeParticipant(participantId: string): Promise<void> {
    return this.adminRun((_, token) => this.repo.removeParticipant(participantId, token));
  }

  updateSettings(changes: Partial<BillSettings> & { title?: string; locked?: boolean }) {
    return this.adminRun((bill, token) => this.repo.updateBill(bill.id, token, changes));
  }

  // --- Utilidades ---

  /** Ejecuta una acción, muestra el error si falla y recarga la cuenta. */
  private async run(action: () => Promise<unknown>): Promise<void> {
    this.error.set(null);
    try {
      await action();
    } catch (e) {
      this.error.set(messageOf(e));
    }
    await this.refresh();
  }

  private adminRun(action: (bill: SharedBill, token: string) => Promise<unknown>): Promise<void> {
    const bill = this.bill();
    const token = this.adminToken();
    if (!bill || !token) return Promise.resolve();
    return this.run(() => action(bill, token));
  }
}

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : 'Ocurrió un error inesperado.';
}
