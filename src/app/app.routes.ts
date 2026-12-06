import { Routes } from '@angular/router';

/** Rutas de la app. Las páginas se cargan bajo demanda. */
export const routes: Routes = [
  {
    path: '',
    title: 'Divisor de Cuentas',
    loadComponent: () => import('./features/home/home-page').then((m) => m.HomePage),
  },
  {
    path: 'c/:code',
    title: 'Cuenta compartida · Divisor de Cuentas',
    loadComponent: () => import('./features/bill/bill-page').then((m) => m.BillPage),
  },
  { path: '**', redirectTo: '' },
];
