import { Component, Inject, OnInit, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { Chart, ArcElement, Tooltip, Legend } from 'chart.js';
import { BaseChartDirective } from 'ng2-charts';
import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';

import { DetalleMes } from '../../models/aportaciones-rentabilidad';
import { AportacionesRentabilidadService } from '../../services/aportaciones-rentabilidad.service';
import { PatrimonioService } from '../../services/patrimonio.service';
import { etiquetaMes, euros, porcentaje } from '../formato';

Chart.register(ArcElement, Tooltip, Legend);

@Component({
  selector: 'app-detalle-mensual-dialog',
  standalone: true,
  imports: [CommonModule, BaseChartDirective, MatButtonModule],
  templateUrl: './detalle-mensual-dialog.component.html',
  styleUrls: ['./detalle-mensual-dialog.component.scss']
})
export class DetalleMensualDialogComponent implements OnInit {

  categorias: string[] = [];
  totalesPorCategoria: { [cat: string]: number } = {};

  donutLabels: string[] = [];
  donutData: number[] = [];
  donutColors = [{
    backgroundColor: [
      '#1e88e5',
      '#43a047',
      '#fb8c00',
      '#8e24aa',
      '#e53935',
      '#00acc1',
      '#f06292'
    ]
  }];

  totalMes = 0;

  /** Descomposición de la variación del mes (aportaciones, amortización, resultado); `null` si no aplica. */
  detalleFlujos: DetalleMes | null = null;
  readonly euros = euros;
  readonly porcentaje = porcentaje;
  readonly etiquetaMes = etiquetaMes;

  private readonly patrimonio = inject(PatrimonioService);
  private readonly calculo = inject(AportacionesRentabilidadService);

  /** Ya no se usa para expandir/colapsar — se mantiene por si se reutiliza */
  categoriasAbiertas: { [cat: string]: boolean } = {};

  constructor(
    @Inject(MAT_DIALOG_DATA) public data: any,
    public dialogRef: MatDialogRef<DetalleMensualDialogComponent>
  ) { }

  ngOnInit(): void {
    this.categorias = Object.keys(this.data.valores);

    // Todas abiertas por defecto (ya no se pliegan)
    this.categorias.forEach(cat => {
      this.categoriasAbiertas[cat] = true;
    });

    this.calcularTotales();
    this.prepararDonut();

    if (this.data?.mesIso) {
      this.detalleFlujos = this.calculo.resumenMes(this.patrimonio.getRegistros(), this.data.mesIso);
    }
  }

  /** Texto de un importe opcional: «sin dato» cuando no se conoce. */
  importeOSinDato(valor: number | null, signo = true): string {
    return valor === null ? 'sin dato' : euros(valor, { decimales: 2, signo });
  }

  /** Periodo real del tramo («ene 2026 → abr 2026» si hay huecos). */
  periodo(desde: string, hasta: string): string {
    return desde === hasta ? etiquetaMes(hasta) : `${etiquetaMes(desde)} → ${etiquetaMes(hasta)}`;
  }

  public donutOptions: any = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: { enabled: true }
    }
  };

  // ===============================
  // Cálculo de totales (NETO)
  // ===============================
  calcularTotales() {
    this.totalMes = 0;
    this.totalesPorCategoria = {};

    this.categorias.forEach(cat => {
      const totalCat = Object.values(this.data.valores[cat] || {})
        .reduce((sum: number, item: any) =>
          sum + (item?.valor ?? 0) - (item?.deuda ?? 0)
          , 0);

      this.totalesPorCategoria[cat] = totalCat;
      this.totalMes += totalCat;
    });
  }

  // ===============================
  // Porcentajes por categoría
  // ===============================
  getPorcentajeCategoria(cat: string): number {
    if (!this.totalMes) return 0;
    return (this.totalesPorCategoria[cat] / this.totalMes) * 100;
  }

  // ===============================
  // Subcategorías
  // ===============================
  getSubcategorias(cat: string): string[] {
    return Object.keys(this.data.valores[cat] || {});
  }

  // ===============================
  // Valor NETO por subcategoría
  // ===============================
  getValorSubcategoria(cat: string, sub: string): number {
    const item = this.data.valores[cat]?.[sub];
    return (item?.valor ?? 0) - (item?.deuda ?? 0);
  }

  // ===============================
  // % de subcategoría dentro de categoría
  // ===============================
  getPorcentajeSubcategoria(cat: string, sub: string): number {
    const totalCat = this.totalesPorCategoria[cat] || 0;
    if (!totalCat) return 0;
    return (this.getValorSubcategoria(cat, sub) / totalCat) * 100;
  }

  // ===============================
  // Donut
  // ===============================
  prepararDonut() {
    this.donutLabels = this.categorias;
    this.donutData = this.categorias.map(c => this.totalesPorCategoria[c]);
  }

  esInmuebles(cat: string): boolean {
    return cat.toLowerCase().includes('inmueble');
  }

  // -------------------------------------------------------
  // Cantidad de unidades almacenada (BTC, participaciones…)
  // -------------------------------------------------------
  getCantidad(cat: string, sub: string): number | null {
    const item = this.data.valores[cat]?.[sub];
    return item?.cantidad ?? null;
  }

  getUnidadLabel(cat: string, sub: string): string {
    const CRIPTO_CONOCIDOS = ['BTC', 'ETH', 'SOL', 'USDT', 'XRP', 'ADA', 'DOT', 'AVAX', 'MATIC', 'LINK'];
    const upper = sub.toUpperCase();
    if (CRIPTO_CONOCIDOS.some(c => upper.includes(c))) {
      const match = sub.match(/\(([^)]+)\)/);
      return match ? match[1] : sub;
    }
    return 'participaciones';
  }

  getPrecioUnitario(cat: string, sub: string): number | null {
    const qty = this.getCantidad(cat, sub);
    if (!qty || qty === 0) return null;
    return this.getValorSubcategoria(cat, sub) / qty;
  }
}
