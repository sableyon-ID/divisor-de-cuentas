import { TestBed } from '@angular/core/testing';
import { AdminSession } from './admin-session';
import { BillRepository } from './bill-repository';

/** Repositorio de mentira: no hace llamadas de red. */
class FakeRepository {
  loginResult: string | null = 'token-nuevo';
  sessionValid = true;
  loggedOut: string[] = [];
  adminLogin = async () => this.loginResult;
  verifySuperAdmin = async () => this.sessionValid;
  adminLogout = async (token: string) => {
    this.loggedOut.push(token);
  };
}

describe('AdminSession', () => {
  let repo: FakeRepository;

  function create(): AdminSession {
    TestBed.configureTestingModule({ providers: [{ provide: BillRepository, useValue: repo }] });
    return TestBed.inject(AdminSession);
  }

  beforeEach(() => {
    localStorage.clear();
    repo = new FakeRepository();
  });

  it('inicia sesión y guarda el token', async () => {
    const session = create();
    await session.login('contraseña');
    expect(session.isAdmin()).toBe(true);
    expect(session.token()).toBe('token-nuevo');
    expect(localStorage.getItem('divisor-de-cuentas:admin')).toBe('token-nuevo');
  });

  it('rechaza una contraseña incorrecta', async () => {
    repo.loginResult = null;
    const session = create();
    await expect(session.login('mala')).rejects.toThrow('Contraseña incorrecta');
    expect(session.isAdmin()).toBe(false);
  });

  it('cierra la sesión en el navegador y en la base de datos', async () => {
    const session = create();
    await session.login('contraseña');
    await session.logout();
    expect(session.isAdmin()).toBe(false);
    expect(localStorage.getItem('divisor-de-cuentas:admin')).toBeNull();
    expect(repo.loggedOut).toEqual(['token-nuevo']);
  });

  it('descarta una sesión guardada que ya venció', async () => {
    localStorage.setItem('divisor-de-cuentas:admin', 'token-viejo');
    repo.sessionValid = false;
    const session = create();
    await session.ready;
    expect(session.isAdmin()).toBe(false);
    expect(localStorage.getItem('divisor-de-cuentas:admin')).toBeNull();
  });

  it('conserva una sesión guardada que sigue vigente', async () => {
    localStorage.setItem('divisor-de-cuentas:admin', 'token-vigente');
    const session = create();
    await session.ready;
    expect(session.token()).toBe('token-vigente');
  });
});
