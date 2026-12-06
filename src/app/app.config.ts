import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding, withHashLocation } from '@angular/router';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // withHashLocation: URLs con "#" (ej: /#/c/abc123), funcionan en GitHub Pages sin configuración
    // withComponentInputBinding: los parámetros de la URL llegan como input() a las páginas
    provideRouter(routes, withHashLocation(), withComponentInputBinding()),
  ],
};
