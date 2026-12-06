import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { SUPABASE_NOT_CONFIGURED } from '../../core/config/supabase.config';
import { BillRepository } from '../../core/services/bill-repository';
import { LocalIdentity } from '../../core/services/local-identity';

/** Página inicial: crear una cuenta compartida y ver las recientes. */
@Component({
  selector: 'app-home-page',
  imports: [FormsModule, RouterLink, DatePipe],
  templateUrl: './home-page.html',
})
export class HomePage {
  private readonly repo = inject(BillRepository);
  private readonly identity = inject(LocalIdentity);
  private readonly router = inject(Router);

  protected readonly notConfigured = SUPABASE_NOT_CONFIGURED;
  protected readonly title = signal('');
  protected readonly creating = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly recent = signal(this.identity.list());

  protected async create(): Promise<void> {
    const title = this.title().trim() || 'Cuenta';
    this.creating.set(true);
    this.error.set(null);
    try {
      const bill = await this.repo.createBill(title);
      this.identity.save(bill.code, { title, adminToken: bill.adminToken });
      await this.router.navigate(['/c', bill.code]);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo crear la cuenta.');
    } finally {
      this.creating.set(false);
    }
  }

  protected forget(code: string): void {
    this.identity.forget(code);
    this.recent.set(this.identity.list());
  }
}
