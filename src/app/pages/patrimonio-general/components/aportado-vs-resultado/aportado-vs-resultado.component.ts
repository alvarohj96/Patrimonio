import { Component, computed, inject, input } from '@angular/core';
import { BaseChartDirective } from 'ng2-charts';
import {
  CategoryScale, Chart, ChartData, ChartOptions, Legend, LinearScale, LineController, LineElement, PointElement, Tooltip
} from 'chart.js';

import { PuntoAcumulado } from '../../../../models/aportaciones-rentabilidad';
import { PrivacidadService } from '../../../../services/privacidad.service';
import { etiquetaMes, euros, eurosCompactos } from '../../../../shared/formato';
import { TOOLTIP_GRAFICO, coloresGrafico } from '../../../../shared/tema-graficos';

Chart.register(LineController, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Legend);

/** Capital aportado acumulado frente al resultado acumulado, desde el primer mes registrado. */
@Component({
  selector: 'app-aportado-vs-resultado',
  standalone: true,
  imports: [BaseChartDirective],
  templateUrl: './aportado-vs-resultado.component.html',
  styleUrl: './aportado-vs-resultado.component.scss'
})
export class AportadoVsResultadoComponent {
  readonly serie = input.required<readonly PuntoAcumulado[]>();

  private readonly privacidad = inject(PrivacidadService);
  private readonly colores = coloresGrafico();

  protected readonly hayDatos = computed(() => this.serie().length > 1);
  protected readonly haySinAtribuir = computed(() => this.serie().some(p => p.sinAtribuir !== 0));

  protected readonly datos = computed<ChartData<'line', number[], string>>(() => {
    const serie = this.serie();
    const linea = (label: string, data: number[], color: string, discontinua = false) => ({
      label,
      data,
      borderColor: color,
      backgroundColor: color,
      borderWidth: 2,
      borderDash: discontinua ? [6, 4] : [],
      tension: 0.25,
      pointRadius: 3,
      pointHoverRadius: 5
    });
    const datasets = [
      linea('Capital aportado (acum.)', serie.map(p => p.aportado), '#6366f1'),
      linea('Resultado (acum.)', serie.map(p => p.resultado), '#10b981')
    ];
    if (this.haySinAtribuir()) datasets.push(linea('Sin atribuir (acum.)', serie.map(p => p.sinAtribuir), '#94a3b8', true));
    return { labels: serie.map(p => etiquetaMes(p.mes)), datasets };
  });

  protected readonly opciones = computed<ChartOptions<'line'>>(() => {
    const { texto, rejilla } = this.colores();
    const oculto = this.privacidad.activo();
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: 'circle', color: texto, font: { size: 11, weight: 600 } }
        },
        tooltip: {
          ...TOOLTIP_GRAFICO,
          callbacks: {
            label: ctx => (oculto ? ` ${ctx.dataset.label}: ••••` : ` ${ctx.dataset.label}: ${euros(ctx.parsed.y ?? 0, { signo: true })}`)
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: texto, font: { size: 11 }, maxRotation: 45 } },
        y: {
          grid: { color: rejilla },
          border: { display: false },
          ticks: { color: texto, font: { size: 11 }, callback: v => (oculto ? '•••' : eurosCompactos(Number(v))) }
        }
      }
    };
  });
}
