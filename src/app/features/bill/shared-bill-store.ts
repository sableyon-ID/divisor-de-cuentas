import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { calculateSplit } from '../../core/calculation/split-calculator';
import {
  BillSettings,
  pendingParticipants,
  readiness,
  SharedBill,
  SharedItem,
  toBill,
} from '../../core/models';
import { AdminSession } from '../../core/services/admin-session';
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
  private readonly adminSession = inject(AdminSession);

  readonly bill = signal<SharedBill | null>(null);
  readonly status = signal<LoadStatus>('loading');
  /** Último error de una acción, para mostrar al usuario. */
  readonly error = signal<string | null>(null);

  /** Token del creador de ESTA cuenta (solo si este navegador la creó o usó su link de admin). */
  readonly billAdminToken = signal<string | null>(null);
  private readonly participantId = signal<string | null>(null);
  private readonly participantSecrets = signal<Record<string, string>>({});

  /** Token para las acciones de administrador. El de administrador general tiene prioridad. */
  readonly adminToken = computed(() => this.adminSession.token() ?? this.billAdminToken());
  /** Creador de la cuenta o administrador general: ve y usa los controles de edición. */
  readonly isAdmin = computed(() => this.adminToken() !== null);
  readonly isSuperAdmin = computed(() => this.adminSession.isAdmin());

  readonly locked = computed(() => this.bill()?.locked ?? false);
  /** Cuenta pagada por todos: nadie la puede editar (ni el creador). */
  readonly allPaid = computed(() => this.bill()?.allPaid ?? false);

  /** La persona con la que este navegador se unió (null si aún no elige). */
  readonly me = computed(() => {
    const id = this.participantId();
    return this.bill()?.participants.find((p) => p.id === id) ?? null;
  });
  /** Clave secreta de esa persona (solo existe en el navegador donde se unió). */
  private readonly meSecret = computed(() => {
    const id = this.participantId();
    return id ? (this.participantSecrets()[id] ?? null) : null;
  });

  /** Quien adelantó el pago en el local (null si nadie lo registró). */
  readonly payer = computed(() => {
    const bill = this.bill();
    return bill?.participants.find((p) => p.id === bill.payerId) ?? null;
  });
  /** Personas que entraron pero aún no pagan. */
  readonly pending = computed(() => {
    const bill = this.bill();
    return bill ? pendingParticipants(bill) : [];
  });

  /** Cuántas personas faltan por marcar productos antes de poder pagar. */
  readonly readiness = computed(() => {
    const bill = this.bill();
    return bill ? readiness(bill) : { expected: null, ready: 0, missing: 0 };
  });
  /** Mientras falten personas por marcar productos no se puede marcar nada como pagado. */
  readonly paymentBlocked = computed(() => this.readiness().missing > 0);

  /** Resultado de la división, usando la misma calculadora de la fase 1. */
  readonly result = computed(() => {
    const bill = this.bill();
    return bill ? calculateSplit(toBill(bill)) : null;
  });

  /** ¿Puede esta persona registrarse como quien pagó? Necesita su clave o ser administrador. */
  readonly canBecomePayer = computed(() => this.me() !== null && this.payerToken(this.me()!.id) !== null);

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
      // Primero se confirma si la sesión de administrador guardada sigue vigente
      await this.adminSession.ready;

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

      this.billAdminToken.set(token);
      this.participantSecrets.set(access?.participantSecrets ?? {});
      this.participantId.set(access?.participantId ?? null);
      this.bill.set(bill);
      this.identity.save(code, { title: bill.title, adminToken: token ?? undefined });
      this.status.set('ready');

      this.unsubscribe?.();
      this.unsubscribe = this.repo.subscribe(bill.code, () => this.refresh());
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
      } else {
        // La cuenta fue eliminada por el administrador
        this.unsubscribe?.();
        this.identity.forget(this.code);
        this.status.set('not-found');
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
      const joined = await this.repo.joinBill(bill.id, trimmed);
      // La clave secreta solo se guarda en este navegador
      this.identity.rememberSecret(this.code, joined.id, joined.secret);
      this.participantSecrets.update((s) => ({ ...s, [joined.id]: joined.secret }));
      this.setIdentity(joined.id);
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

  // --- Pagos ---

  /** "Ya pagué" / "Aún no pago". El administrador puede marcarlo por otra persona. */
  async setPaid(participantId: string, paid: boolean): Promise<void> {
    this.bill.update((b) =>
      b
        ? { ...b, participants: b.participants.map((p) => (p.id === participantId ? { ...p, paid } : p)) }
        : b,
    );
    await this.run(() => this.repo.setPaid(participantId, paid));
  }

  /** Registra a esta persona como quien pagó la cuenta (o cambia sus datos de transferencia). */
  savePayer(participantId: string, details: string): Promise<boolean> {
    const bill = this.bill();
    const token = this.payerToken(participantId);
    if (!bill || !token) return this.deny();
    return this.run(() => this.repo.setPayer(bill.id, participantId, details, token));
  }

  /** Quita a quien pagó y borra sus datos de transferencia. */
  clearPayer(): Promise<boolean> {
    const bill = this.bill();
    const payerId = bill?.payerId;
    const token = payerId ? this.payerToken(payerId) : null;
    if (!bill || !token) return this.deny();
    return this.run(() => this.repo.clearPayer(bill.id, token));
  }

  /** El creador define cuántas personas participan (null = sin límite). */
  setExpectedPeople(expected: number | null): Promise<boolean> {
    return this.adminRun((bill, token) => this.repo.setExpectedPeople(bill.id, token, expected));
  }

  /** El creador da la cuenta por pagada por todos: queda congelada. */
  markAllPaid(): Promise<boolean> {
    return this.adminRun((bill, token) => this.repo.markAllPaid(bill.id, token));
  }

  /** Solo administrador general: vuelve a abrir una cuenta pagada. */
  reopen(): Promise<boolean> {
    const bill = this.bill();
    const token = this.adminSession.token();
    if (!bill || !token) return this.deny();
    return this.run(() => this.repo.reopenBill(bill.id, token));
  }

  // --- Acciones del administrador ---

  addItem(name: string, unitPrice: number, quantity: number): Promise<boolean> {
    return this.adminRun((bill, token) =>
      this.repo.addItem(bill.id, token, name.trim(), unitPrice, quantity),
    );
  }

  updateItem(item: SharedItem, changes: Partial<Omit<SharedItem, 'id'>>): Promise<boolean> {
    const next = { ...item, ...changes };
    if (!next.name.trim() || !(next.unitPrice >= 0) || !(next.quantity > 0)) {
      return Promise.resolve(false);
    }
    return this.adminRun((_, token) =>
      this.repo.updateItem(item.id, token, next.name.trim(), next.unitPrice, next.quantity),
    );
  }

  deleteItem(itemId: string): Promise<boolean> {
    return this.adminRun((_, token) => this.repo.deleteItem(itemId, token));
  }

  removeParticipant(participantId: string): Promise<boolean> {
    return this.adminRun((_, token) => this.repo.removeParticipant(participantId, token));
  }

  updateSettings(changes: Partial<BillSettings> & { title?: string; locked?: boolean }) {
    return this.adminRun((bill, token) => this.repo.updateBill(bill.id, token, changes));
  }

  // --- Utilidades ---

  /**
   * Clave para cambiar los datos de quien pagó: la clave secreta de esa persona
   * (si este navegador es donde se unió) o la de administrador.
   */
  private payerToken(participantId: string): string | null {
    const own = participantId === this.participantId() ? this.meSecret() : null;
    return own ?? this.adminToken();
  }

  /** Ejecuta una acción, muestra el error si falla y recarga la cuenta. Devuelve si salió bien. */
  private async run(action: () => Promise<unknown>): Promise<boolean> {
    this.error.set(null);
    let ok = true;
    try {
      await action();
    } catch (e) {
      ok = false;
      this.error.set(messageOf(e));
    }
    await this.refresh();
    return ok;
  }

  private adminRun(action: (bill: SharedBill, token: string) => Promise<unknown>): Promise<boolean> {
    const bill = this.bill();
    const token = this.adminToken();
    if (!bill || !token) return this.deny();
    return this.run(() => action(bill, token));
  }

  private deny(): Promise<boolean> {
    this.error.set('No tienes permiso para hacer esto desde este dispositivo.');
    return Promise.resolve(false);
  }
}

function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : 'Ocurrió un error inesperado.';
}
