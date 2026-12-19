import { Component, computed, inject, input } from '@angular/core';
import { BaseChartDirective } from 'ng2-charts';
import {
  BarController, BarElement, CategoryScale, Chart, ChartData, ChartOptions, Legend, LinearScale, Tooltip
} from 'chart.js';

import { ETIQUETAS_PERIODO, VentanaAnalisis } from '../../../../models/aportaciones-rentabilidad';
import { PrivacidadService } from '../../../../services/privacidad.service';
import { etiquetaMes, euros, eurosCompactos } from '../../../../shared/formato';
import { TOOLTIP_GRAFICO, coloresGrafico } from '../../../../shared/tema-graficos';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

interface Paso {
  etiqueta: string;
  valor: number;
  total: boolean;
}

/** Waterfall del periodo: patrimonio inicial → aportaciones → amortización → resultado → patrimonio final. */
@Component({
  selector: 'app-waterfall-variacion',
  standalone: true,
  imports: [BaseChartDirective],
  templateUrl: './waterfall-variacion.component.html',
  styleUrl: './waterfall-variacion.component.scss'
})
export class WaterfallVariacionComponent {
  readonly ventana = input.required<VentanaAnalisis>();

  private readonly privacidad = inject(PrivacidadService);
  private readonly colores = coloresGrafico();

  protected readonly subtitulo = computed(() => {
    const { periodo, desde, hasta } = this.ventana();
    return `${ETIQUETAS_PERIODO[periodo]} · ${etiquetaMes(desde)} → ${etiquetaMes(hasta)}`;
  });

  private readonly pasos = computed<Paso[]>(() => {
    const a = this.ventana().total.agregado;
    if (!a) return [];
    const pasos: Paso[] = [
      { etiqueta: 'Patrimonio inicial', valor: a.patrimonioInicial, total: true },
      { etiqueta: 'Aportaciones', valor: a.flujo, total: false },
      { etiqueta: 'Amortización', valor: a.amortizacion, total: false },
      { etiqueta: 'Resultado', valor: a.resultado, total: false }
    ];
    if (a.sinAtribuir !== 0) pasos.push({ etiqueta: 'Sin atribuir', valor: a.sinAtribuir, total: false });
    pasos.push({ etiqueta: 'Patrimonio final', valor: a.patrimonioFinal, total: true });
    return pasos;
  });

  protected readonly hayDatos = computed(() => this.pasos().length > 0);

  /** Tramos [desde, hasta] de cada barra y niveles acumulados (para ajustar el eje). */
  private readonly tramos = computed(() => {
    let nivel = 0;
    const niveles: number[] = [];
    const barras = this.pasos().map(p => {
      if (p.total) {
        nivel = p.valor;
        niveles.push(nivel);
        return [0, p.valor] as [number, number];
      }
      const desde = nivel;
      nivel += p.valor;
      niveles.push(nivel);
      return [Math.min(desde, nivel), Math.max(desde, nivel)] as [number, number];
    });
    return { barras, niveles };
  });

  protected readonly datos = computed<ChartData<'bar', [number, number][], string>>(() => {
    const pasos = this.pasos();
    return {
      labels: pasos.map(p => p.etiqueta),
      datasets: [{
        data: this.tramos().barras,
        backgroundColor: pasos.map(p =>
          p.total ? '#6366f1' : p.etiqueta === 'Sin atribuir' ? '#94a3b8' : p.valor >= 0 ? '#10b981' : '#ef4444'),
        borderRadius: 6,
        borderSkipped: false
      }]
    };
  });

  protected readonly opciones = computed<ChartOptions<'bar'>>(() => {
    const { texto, rejilla } = this.colores();
    const oculto = this.privacidad.activo();
    const pasos = this.pasos();
    const niveles = this.tramos().niveles;
    const minimo = Math.min(...niveles);
    const maximo = Math.max(...niveles);
    const margen = (maximo - minimo) * 0.5 || Math.abs(maximo) * 0.05;

    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...TOOLTIP_GRAFICO,
          callbacks: {
            label: ctx => {
              const p = pasos[ctx.dataIndex];
              return oculto ? ` ${p.etiqueta}: ••••` : ` ${p.etiqueta}: ${euros(p.valor, { signo: !p.total })}`;
            }
          }
        }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: texto, font: { size: 11 } } },
        y: {
          min: Math.max(0, minimo - margen),
          grid: { color: rejilla },
          border: { display: false },
          ticks: { color: texto, font: { size: 11 }, callback: v => (oculto ? '•••' : eurosCompactos(Number(v))) }
        }
      }
    };
  });
}
