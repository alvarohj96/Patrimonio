import { Component, computed, input } from '@angular/core';

import { ETIQUETAS_PERIODO, VentanaAnalisis } from '../../../../models/aportaciones-rentabilidad';
import { etiquetaMes, euros, porcentaje } from '../../../../shared/formato';

/** Variación del periodo separada en aportaciones, amortización, resultado de mercado y «sin atribuir». */
@Component({
  selector: 'app-kpi-variacion-descompuesta',
  standalone: true,
  templateUrl: './kpi-variacion-descompuesta.component.html',
  styleUrl: './kpi-variacion-descompuesta.component.scss'
})
export class KpiVariacionDescompuestaComponent {
  readonly ventana = input.required<VentanaAnalisis>();

  protected readonly agregado = computed(() => this.ventana().total.agregado);
  protected readonly acumulada = computed(() => this.ventana().total.acumulada);
  protected readonly nombrePeriodo = computed(() => ETIQUETAS_PERIODO[this.ventana().periodo]);
  protected readonly periodoReal = computed(() => {
    const { desde, hasta } = this.ventana();
    return `${etiquetaMes(desde)} → ${etiquetaMes(hasta)}`;
  });

  protected readonly euros = euros;
  protected readonly porcentaje = porcentaje;

  protected signo(valor: number): string {
    return valor > 0 ? 'positivo' : valor < 0 ? 'negativo' : '';
  }
}
