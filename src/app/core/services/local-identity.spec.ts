import { TestBed } from '@angular/core/testing';
import { LocalIdentity } from './local-identity';

describe('LocalIdentity', () => {
  let identity: LocalIdentity;

  beforeEach(() => {
    localStorage.clear();
    identity = TestBed.inject(LocalIdentity);
  });

  it('guarda las claves de varias personas de la misma cuenta sin perder ninguna', () => {
    identity.rememberSecret('abc', 'ana', 'clave-ana');
    identity.rememberSecret('abc', 'beto', 'clave-beto');
    expect(identity.get('abc')?.participantSecrets).toEqual({
      ana: 'clave-ana',
      beto: 'clave-beto',
    });
  });

  it('deja la cuenta visitada más reciente primero', () => {
    identity.save('uno', { title: 'Uno' });
    identity.save('dos', { title: 'Dos' });
    identity.save('uno', { title: 'Uno' });
    expect(identity.list().map((a) => a.code)).toEqual(['uno', 'dos']);
  });

  it('conserva el token de administrador al actualizar otros datos', () => {
    identity.save('abc', { title: 'Cuenta', adminToken: 'tok' });
    identity.save('abc', { participantId: 'ana' });
    expect(identity.get('abc')?.adminToken).toBe('tok');
  });

  it('olvida una cuenta', () => {
    identity.save('abc', { title: 'Cuenta' });
    identity.forget('abc');
    expect(identity.get('abc')).toBeUndefined();
  });
});
