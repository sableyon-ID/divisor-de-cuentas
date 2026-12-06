import { Injectable } from '@angular/core';
import { Bill, DEFAULT_SETTINGS } from '../models';

const STORAGE_KEY = 'divisor-de-cuentas:bill';

/**
 * Guarda y recupera la cuenta desde localStorage.
 * Aislado en su propio servicio para poder cambiarlo por
 * una API o base de datos más adelante sin tocar el resto.
 */
@Injectable({ providedIn: 'root' })
export class BillStorage {
  load(): Bill | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw) as Partial<Bill>;
      if (!Array.isArray(data.people) || !Array.isArray(data.products)) return null;
      // Completa la configuración por si se agregan campos nuevos en el futuro
      return {
        people: data.people,
        products: data.products,
        settings: { ...DEFAULT_SETTINGS, ...data.settings },
      };
    } catch {
      // Datos corruptos o localStorage no disponible: se parte de cero
      return null;
    }
  }

  save(bill: Bill): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bill));
    } catch {
      // Sin espacio o modo privado: se ignora, la app sigue funcionando en memoria
    }
  }

  clear(): void {
    localStorage.removeItem(STORAGE_KEY);
  }
}
