import { Injectable } from '@angular/core';

/** Lo que este navegador recuerda de una cuenta. */
export interface BillAccess {
  code: string;
  title: string;
  /** Token de administrador, solo si este navegador creó la cuenta (o usó el link de admin). */
  adminToken?: string;
  /** ID de la persona con la que este navegador se unió a la cuenta. */
  participantId?: string;
  /**
   * Claves secretas de las personas con las que este navegador se unió (id -> clave).
   * Permiten registrar o cambiar los datos de transferencia de esa persona.
   */
  participantSecrets?: Record<string, string>;
  lastVisit: string;
}

const STORAGE_KEY = 'divisor-de-cuentas:accesos';
const MAX_RECENT = 20;

/**
 * Guarda en localStorage quién eres en cada cuenta (sin login):
 * si eres el administrador y con qué persona te uniste.
 */
@Injectable({ providedIn: 'root' })
export class LocalIdentity {
  /** Cuentas visitadas, de la más reciente a la más antigua. */
  list(): BillAccess[] {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  }

  get(code: string): BillAccess | undefined {
    return this.list().find((a) => a.code === code);
  }

  /** Crea o actualiza los datos de una cuenta y la deja como la más reciente. */
  save(code: string, changes: Partial<Omit<BillAccess, 'code' | 'lastVisit'>>): void {
    const current = this.get(code);
    const updated: BillAccess = {
      title: '',
      ...current,
      ...changes,
      code,
      lastVisit: new Date().toISOString(),
    };
    const others = this.list().filter((a) => a.code !== code);
    this.write([updated, ...others].slice(0, MAX_RECENT));
  }

  /** Guarda la clave secreta de una persona sin perder las de otras personas. */
  rememberSecret(code: string, participantId: string, secret: string): void {
    const secrets = { ...this.get(code)?.participantSecrets, [participantId]: secret };
    this.save(code, { participantSecrets: secrets });
  }

  forget(code: string): void {
    this.write(this.list().filter((a) => a.code !== code));
  }

  private write(list: BillAccess[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // localStorage lleno o bloqueado: se ignora
    }
  }
}
