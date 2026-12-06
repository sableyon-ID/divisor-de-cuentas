import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { AdminMenu } from './features/admin/admin-menu';

/** Componente raíz: encabezado y la página actual. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, AdminMenu],
  template: `
    <header class="app-header">
      <a routerLink="/"><h1>Divisor de Cuentas</h1></a>
      <div class="header-actions">
        <a routerLink="/" class="header-btn">+ Nueva cuenta</a>
        <app-admin-menu />
      </div>
    </header>
    <router-outlet />
  `,
})
export class App {}
