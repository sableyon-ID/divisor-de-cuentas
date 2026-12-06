import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminSession } from '../../core/services/admin-session';

/** Botón del encabezado para entrar o salir como administrador (con contraseña). */
@Component({
  selector: 'app-admin-menu',
  imports: [FormsModule],
  template: `
    @if (admin.isAdmin()) {
      <span class="admin-badge">Administrador</span>
      <button type="button" class="header-btn" (click)="admin.logout()">Salir</button>
    } @else {
      <button type="button" class="header-btn" [attr.aria-expanded]="open()" (click)="open.set(!open())">
        Administrador
      </button>
      @if (open()) {
        <form class="admin-popover" (ngSubmit)="login()" (keydown.escape)="close()">
          <label>
            Contraseña de administrador
            <input
              type="password"
              name="adminPassword"
              autocomplete="current-password"
              [(ngModel)]="password"
            />
          </label>
          @if (error()) {
            <p class="error-text" role="alert">{{ error() }}</p>
          }
          <div class="row">
            <button type="submit" [disabled]="busy()">{{ busy() ? 'Entrando...' : 'Entrar' }}</button>
            <button type="button" class="ghost" (click)="close()">Cancelar</button>
          </div>
        </form>
      }
    }
  `,
})
export class AdminMenu {
  protected readonly admin = inject(AdminSession);
  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected password = '';

  protected async login(): Promise<void> {
    if (!this.password) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      await this.admin.login(this.password);
      this.close();
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'No se pudo iniciar sesión.');
    } finally {
      this.busy.set(false);
    }
  }

  protected close(): void {
    this.password = '';
    this.error.set(null);
    this.open.set(false);
  }
}
