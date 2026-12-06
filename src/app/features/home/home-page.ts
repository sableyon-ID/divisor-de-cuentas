import { DatePipe } from '@angular/common';
import { Component, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SUPABASE_NOT_CONFIGURED } from '../../core/config/supabase.config';
import { AdminSession } from '../../core/services/admin-session';
import { AdminBillSummary, BillRepository } from '../../core/services/bill-repository';
import { LocalIdentity } from '../../core/services/local-identity';

/** Cuenta de la lista de recientes de este navegador, con su estado de pago. */
interface RecentBill {
  code: string;
  title: string;
  lastVisit: string;
  isCreator: boolean;
  allPaid: boolean;
}

/** Página inicial: crear una cuenta y ver las cuentas (las propias o, si eres administrador, todas). */
@Component({
  selector: 'app-home-page',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './home-page.html',
})
export class HomePage {
  private readonly repo = inject(BillRepository);
  private readonly identity = inject(LocalIdentity);
  private readonly router = inject(Router);
  protected readonly admin = inject(AdminSession);

  protected readonly notConfigured = SUPABASE_NOT_CONFIGURED;
  protected readonly title = signal('');
  protected readonly creating = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly recent = signal<RecentBill[]>([]);
  /** Todas las cuentas: solo se cargan para el administrador. */
  protected readonly allBills = signal<AdminBillSummary[]>([]);

  constructor() {
    // Se recarga la lista al entrar o salir como administrador
    effect(() => {
      if (this.admin.isAdmin()) void this.loadAllBills();
      else void this.loadRecent();
    });
  }

  protected async create(): Promise<void> {
    const title = this.title().trim() || 'Cuenta';
    this.creating.set(true);
    this.error.set(null);
    try {
      const bill = await this.repo.createBill(title);
      this.identity.save(bill.code, { title, adminToken: bill.adminToken });
      await this.router.navigate(['/c', bill.code]);
    } catch (e) {
      this.error.set(messageOf(e, 'No se pudo crear la cuenta.'));
    } finally {
      this.creating.set(false);
    }
  }

  /** Quita la cuenta de la lista de este navegador (no la elimina). */
  protected forget(code: string): void {
    this.identity.forget(code);
    this.recent.update((list) => list.filter((b) => b.code !== code));
  }

  /** Solo administrador: elimina la cuenta de verdad, para todos. */
  protected async deleteBill(bill: AdminBillSummary): Promise<void> {
    const token = this.admin.token();
    if (!token) return;
    const ok = confirm(
      `¿Eliminar "${bill.title}" definitivamente? Se borrarán sus productos, personas y pagos. No se puede deshacer.`,
    );
    if (!ok) return;
    this.error.set(null);
    try {
      await this.repo.deleteBill(bill.id, token);
      this.identity.forget(bill.code);
      this.allBills.update((list) => list.filter((b) => b.id !== bill.id));
    } catch (e) {
      this.error.set(messageOf(e, 'No se pudo eliminar la cuenta.'));
    }
  }

  private async loadRecent(): Promise<void> {
    const saved = this.identity.list();
    this.recent.set(saved.map((a) => toRecent(a, false)));
    try {
      const statuses = await this.repo.billStatuses(saved.map((a) => a.code));
      const byCode = new Map(statuses.map((s) => [s.code, s]));
      // Las cuentas que ya no existen (las eliminó el administrador) se quitan de la lista
      for (const a of saved) if (!byCode.has(a.code)) this.identity.forget(a.code);
      this.recent.set(
        this.identity.list().map((a) => ({
          ...toRecent(a, byCode.get(a.code)?.allPaid ?? false),
          title: byCode.get(a.code)?.title ?? a.title,
        })),
      );
    } catch {
      // Sin conexión: se muestra lo que hay guardado, sin estado de pago
    }
  }

  private async loadAllBills(): Promise<void> {
    await this.admin.ready;
    const token = this.admin.token();
    if (!token) return;
    try {
      this.allBills.set(await this.repo.listAllBills(token));
    } catch (e) {
      this.error.set(messageOf(e, 'No se pudo cargar la lista de cuentas.'));
    }
  }
}

function toRecent(
  access: { code: string; title: string; lastVisit: string; adminToken?: string },
  allPaid: boolean,
): RecentBill {
  return {
    code: access.code,
    title: access.title || access.code,
    lastVisit: access.lastVisit,
    isCreator: !!access.adminToken,
    allPaid,
  };
}

function messageOf(e: unknown, fallback: string): string {
  return e instanceof Error ? e.message : fallback;
}
