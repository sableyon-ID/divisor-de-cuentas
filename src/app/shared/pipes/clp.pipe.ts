import { Pipe, PipeTransform } from '@angular/core';

const formatter = new Intl.NumberFormat('es-CL', {
  style: 'currency',
  currency: 'CLP',
  maximumFractionDigits: 0,
});

/** Formatea un número como pesos chilenos. Ej: 12500 -> "$12.500" */
@Pipe({ name: 'clp' })
export class ClpPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return formatter.format(Math.round(value ?? 0));
  }
}
