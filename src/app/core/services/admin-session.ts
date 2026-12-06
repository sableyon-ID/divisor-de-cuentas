import { computed, inject, Injectable, signal } from '@angular/core';
import { BillRepository } from './bill-repository';

const STORAGE_KEY = 'divisor-de-cuentas:admin';

/**
 * Sesión del administrador general.
 * La contraseña se valida en la base de datos, que entrega un token de sesión;
 * ese token se guarda en este navegador y permite administrar cualquier cuenta.
 */
@Injectable({ providedIn: 'root' })
export class AdminSession {
  private readonly repo = inject(BillRepository);

  /** Token de sesión (null si no se ha iniciado sesión como administrador). */
  readonly token = signal<string | null>(readStoredToken());
  readonly isAdmin = computed(() => this.token() !== null);

  /** Se resuelve cuando se comprobó que la sesión guardada sigue vigente. */
  readonly ready: Promise<void> = this.validate();

  /** Inicia sesión. Lanza un error si la contraseña es incorrecta. */
  async login(password: string): Promise<void> {
    const token = await this.repo.adminLogin(password);
    if (!token) throw new Error('Contraseña incorrecta.');
    this.store(token);
  }

  async logout(): Promise<void> {
    const token = this.token();
    this.store(null);
    if (token) {
      try {
        await this.repo.adminLogout(token);
      } catch {
        // Sin conexión: la sesión igual quedó cerrada en este navegador
      }
    }
  }

  /** Si la sesión guardada venció o fue cerrada, se descarta. */
  private async validate(): Promise<void> {
    const token = this.token();
    if (!token) return;
    try {
      if (!(await this.repo.verifySuperAdmin(token))) this.store(null);
    } catch {
      // Sin conexión: se conserva y se reintenta en la próxima visita
    }
  }

  private store(token: string | null): void {
    this.token.set(token);
    try {
      if (token) localStorage.setItem(STORAGE_KEY, token);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // localStorage bloqueado: la sesión dura mientras la pestaña esté abierta
    }
  }
}

function readStoredToken(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}
