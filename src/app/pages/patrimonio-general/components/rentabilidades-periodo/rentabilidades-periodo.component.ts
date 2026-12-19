import { Component, computed, input } from '@angular/core';

import {
  ETIQUETAS_PERIODO, PeriodoAnalisis, RentabilidadAcumulada, VentanaAnalisis
} from '../../../../models/aportaciones-rentabilidad';
import { etiquetaMes, porcentaje } from '../../../../shared/formato';

interface FilaRentabilidad {
  nombre: string;
  periodo: string;
  acumulada: RentabilidadAcumulada;
}

/** Rentabilidad encadenada (TWR aproximado) de mes, año en curso, 12 meses y desde inicio, con su cobertura. */
@Component({
  selector: 'app-rentabilidades-periodo',
  standalone: true,
  templateUrl: './rentabilidades-periodo.component.html',
  styleUrl: './rentabilidades-periodo.component.scss'
})
export class RentabilidadesPeriodoComponent {
  readonly ventanas = input.required<Readonly<Record<PeriodoAnalisis, VentanaAnalisis>>>();
  readonly periodo = input.required<PeriodoAnalisis>();

  protected readonly porcentaje = porcentaje;

  protected readonly filas = computed<FilaRentabilidad[]>(() =>
    (['mes', 'anio', '12m', 'inicio'] as const).map(p => {
      const v = this.ventanas()[p];
      return {
        nombre: ETIQUETAS_PERIODO[p],
        periodo: `${etiquetaMes(v.desde)} → ${etiquetaMes(v.hasta)}`,
        acumulada: v.total.acumulada
      };
    }));

  protected readonly nombrePeriodo = computed(() => ETIQUETAS_PERIODO[this.periodo()]);
  protected readonly categorias = computed(() => this.ventanas()[this.periodo()].categorias);

  protected signo(valor: number | null): string {
    return valor === null ? '' : valor > 0 ? 'positivo' : valor < 0 ? 'negativo' : '';
  }
}
