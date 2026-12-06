import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

/** Componente raíz: encabezado y la página actual. */
@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink],
  template: `
    <header class="app-header">
      <a routerLink="/"><h1>Divisor de Cuentas</h1></a>
      <a routerLink="/" class="header-link">+ Nueva cuenta</a>
    </header>
    <router-outlet />
  `,
})
export class App {}
