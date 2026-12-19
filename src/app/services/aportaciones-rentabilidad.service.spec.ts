import { TestBed } from '@angular/core/testing';

import { AportacionesRentabilidadService } from './aportaciones-rentabilidad.service';
import { EntradaSubcategoria, RegistroMensual } from './patrimonio.service';

type Valores = Record<string, Record<string, EntradaSubcategoria>>;
const reg = (mes: string, valores: Valores): RegistroMensual => ({ mes, valores });

describe('AportacionesRentabilidadService', () => {
  let svc: AportacionesRentabilidadService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    svc = TestBed.inject(AportacionesRentabilidadService);
  });

  /** Tramo de una posición en un mes (el primer mes del histórico es solo la base). */
  const tramo = (registros: RegistroMensual[], cat: string, sub: string, mes: string) =>
    svc.tramos(registros).find(t => t.categoria === cat && t.subcategoria === sub && t.hasta === mes)!;

  describe('Fondos', () => {
    it('50.000 € → flujo +1.000 € → 52.000 €: resultado +1.000 € y rentabilidad ≈ +1,98 %', () => {
      const t = tramo([
        reg('2026-10', { Fondos: { A: { valor: 50000 } } }),
        reg('2026-11', { Fondos: { A: { valor: 52000, flujoNeto: 1000 } } })
      ], 'Fondos', 'A', '2026-11');

      expect(t.variacion).toBe(2000);
      expect(t.resultado).toBe(1000);
      expect(t.rentabilidad!).toBeCloseTo(1.98, 2); // 1.000 / (50.000 + 500)
    });

    it('50.000 € → flujo −2.000 € → 47.000 €: resultado −1.000 €', () => {
      const t = tramo([
        reg('2026-10', { Fondos: { A: { valor: 50000 } } }),
        reg('2026-11', { Fondos: { A: { valor: 47000, flujoNeto: -2000 } } })
      ], 'Fondos', 'A', '2026-11');

      expect(t.variacion).toBe(-3000);
      expect(t.resultado).toBe(-1000);
      expect(t.rentabilidad!).toBeCloseTo(-1000 / (50000 - 1000) * 100, 6);
    });
  });

  describe('Inmuebles: la amortización se deriva del cambio de deuda', () => {
    it('valor 200.000 → 202.000 €, deuda 120.000 → 119.500 €, flujo 0: variación 2.500 = amortización 500 + resultado 2.000', () => {
      // Nota: la variación del neto (80.000 → 82.500) es +2.500. Si 500 son amortización, el resto es 2.000
      // (los +2.000 de valor); un resultado de 1.500 no sumaría 2.500.
      const t = tramo([
        reg('2026-10', { Inmuebles: { Piso: { valor: 200000, deuda: 120000 } } }),
        reg('2026-11', { Inmuebles: { Piso: { valor: 202000, deuda: 119500, flujoNeto: 0 } } })
      ], 'Inmuebles', 'Piso', '2026-11');

      expect(t.variacion).toBe(2500);
      expect(t.amortizacion).toBe(500);
      expect(t.resultado).toBe(2000);
      expect(t.amortizacion + (t.resultado as number)).toBe(t.variacion);
      expect(t.rentabilidad!).toBeCloseTo(2000 / (80000 + 250) * 100, 6);
    });

    it('alta: valor 200.000 €, deuda 160.000 €, neto 40.000 €: flujo +40.000 € y resultado 0 €', () => {
      const registros = [
        reg('2026-10', { Fondos: { A: { valor: 1000 } } }),
        reg('2026-11', {
          Fondos: { A: { valor: 1000, flujoNeto: 0 } },
          Inmuebles: { Piso: { valor: 200000, deuda: 160000, flujoNeto: 40000 } }
        })
      ];
      const t = tramo(registros, 'Inmuebles', 'Piso', '2026-11');

      expect(t.tipo).toBe('alta');
      expect(t.netoFinal).toBe(40000);
      expect(t.flujo).toBe(40000);
      expect(t.resultado).toBe(0);
      expect(t.amortizacion).toBe(0); // la deuda inicial de la compra no es una amortización negativa
      expect(t.rentabilidad).toBeNull(); // un alta no aporta rentabilidad (nunca un 0 % ficticio)
    });

    it('ampliar la hipoteca sin otro cambio no genera resultado ficticio', () => {
      const t = tramo([
        reg('2026-10', { Inmuebles: { Piso: { valor: 200000, deuda: 100000 } } }),
        reg('2026-11', { Inmuebles: { Piso: { valor: 200000, deuda: 120000, flujoNeto: 0 } } })
      ], 'Inmuebles', 'Piso', '2026-11');

      expect(t.variacion).toBe(-20000);
      expect(t.amortizacion).toBe(-20000);
      expect(t.resultado).toBe(0);
    });
  });

  describe('Traspasos internos', () => {
    it('un traspaso de 1.000 € entre subcategorías suma 0 € de flujo en el total del mes', () => {
      const registros = [
        reg('2026-10', { Fondos: { A: { valor: 10000 }, B: { valor: 5000 } } }),
        reg('2026-11', { Fondos: { A: { valor: 9000, flujoNeto: -1000 }, B: { valor: 6000, flujoNeto: 1000 } } })
      ];
      const detalle = svc.resumenMes(registros, '2026-11')!;

      expect(detalle.total.flujo).toBe(0);
      expect(detalle.total.resultado).toBe(0);
      expect(detalle.total.variacion).toBe(0);
    });
  });

  describe('«Sin datos» nunca es 0', () => {
    it('un mes histórico sin flujo registrado no tiene resultado ni rentabilidad', () => {
      const registros = [
        reg('2026-10', { Fondos: { A: { valor: 50000 } } }),
        reg('2026-11', { Fondos: { A: { valor: 52000 } } })
      ];
      const t = tramo(registros, 'Fondos', 'A', '2026-11');
      expect(t.flujo).toBeNull();
      expect(t.resultado).toBeNull();
      expect(t.rentabilidad).toBeNull();

      const a = svc.resumenMes(registros, '2026-11')!.total;
      expect(a.resultado).toBe(0);          // nada se atribuye al mercado…
      expect(a.sinAtribuir).toBe(2000);     // …la variación queda sin atribuir
      expect(a.rentabilidad).toBeNull();

      const an = svc.analizar(registros)!;
      expect(an.ventanas.mes.total.acumulada.rentabilidad).toBeNull();
      expect(an.ventanas.mes.total.acumulada.mesesConDato).toBe(0);
    });

    it('con denominador ≤ 0 tampoco hay rentabilidad', () => {
      const t = tramo([
        reg('2026-10', { Fondos: { A: { valor: 100 } } }),
        reg('2026-11', { Fondos: { A: { valor: 10, flujoNeto: -300 } } })
      ], 'Fondos', 'A', '2026-11');
      expect(t.resultado).toBe(210);
      expect(t.denominador).toBe(-50); // 100 − 300/2
      expect(t.rentabilidad).toBeNull();
    });
  });

  describe('bajas, huecos y agregados', () => {
    it('baja completa: flujo = −neto inicial → resultado 0 y fuera de la rentabilidad', () => {
      const t = tramo([
        reg('2026-10', { Fondos: { A: { valor: 5000 } } }),
        reg('2026-11', { Fondos: { A: { valor: 0, flujoNeto: -5000 } } })
      ], 'Fondos', 'A', '2026-11');
      expect(t.tipo).toBe('baja');
      expect(t.resultado).toBe(0);
      expect(t.rentabilidad).toBeNull();
    });

    it('un hueco en el histórico se etiqueta con el periodo real', () => {
      const registros = [
        reg('2026-01', { Fondos: { A: { valor: 1000 } } }),
        reg('2026-04', { Fondos: { A: { valor: 1100, flujoNeto: 0 } } })
      ];
      const t = tramo(registros, 'Fondos', 'A', '2026-04');
      expect(t.desde).toBe('2026-01');
      expect(t.mesesCubiertos).toBe(3);

      const a = svc.resumenMes(registros, '2026-04')!.total;
      expect(a.hayHueco).toBe(true);
      expect(a.desde).toBe('2026-01');
      expect(svc.analizar(registros)!.ventanas.inicio.total.acumulada).toEqual({
        rentabilidad: expect.closeTo(10, 6), mesesConDato: 3, mesesTotales: 3
      });
    });

    it('variación = flujo + amortización + resultado + sin atribuir, con posiciones con y sin dato', () => {
      const registros = [
        reg('2026-10', { Fondos: { A: { valor: 1000 }, B: { valor: 2000 } }, Inmuebles: { P: { valor: 100000, deuda: 60000 } } }),
        reg('2026-11', {
          Fondos: { A: { valor: 1100, flujoNeto: 50 }, B: { valor: 2100 } },
          Inmuebles: { P: { valor: 100500, deuda: 59800, flujoNeto: 0 } }
        })
      ];
      const a = svc.resumenMes(registros, '2026-11')!.total;
      expect(a.flujo + a.amortizacion + a.resultado + a.sinAtribuir).toBeCloseTo(a.variacion, 6);
      expect(a.sinAtribuir).toBe(100);
      expect(a.cobertura).toBeGreaterThan(0.9);
      expect(a.cobertura).toBeLessThan(1);
    });

    it('encadena los meses con dato (TWR aproximado) e indica la cobertura', () => {
      const registros = [
        reg('2026-09', { Fondos: { A: { valor: 1000 } } }),
        reg('2026-10', { Fondos: { A: { valor: 1100, flujoNeto: 0 } } }),   // +10 %
        reg('2026-11', { Fondos: { A: { valor: 1210 } } }),                  // sin flujo
        reg('2026-12', { Fondos: { A: { valor: 1331, flujoNeto: 0 } } })    // +10 %
      ];
      const inicio = svc.analizar(registros)!.ventanas.inicio.total.acumulada;
      // El tramo de dic. cubre solo un mes y el de nov. no tiene dato: 1,1 × 1,1 − 1
      expect(inicio.rentabilidad!).toBeCloseTo(21, 6);
      expect(inicio.mesesConDato).toBe(2);
      expect(inicio.mesesTotales).toBe(3);
    });
  });

  describe('ahorro neto real', () => {
    it('usa flujos + amortización de los meses con todos los flujos conocidos', () => {
      const registros = [
        reg('2026-09', { Fondos: { A: { valor: 1000 } }, Liquidez: { C: { valor: 5000 } } }),
        reg('2026-10', { Fondos: { A: { valor: 1600, flujoNeto: 500 } }, Liquidez: { C: { valor: 5300, flujoNeto: 300 } } }),
        reg('2026-11', { Fondos: { A: { valor: 1700 } }, Liquidez: { C: { valor: 5400, flujoNeto: 100 } } })   // falta un flujo
      ];
      expect(svc.ahorroNetoMedio(registros)).toEqual({ importe: 800, meses: 1 });
    });

    it('sin ningún mes completo devuelve null (no se inventa un ahorro)', () => {
      const registros = [
        reg('2026-10', { Fondos: { A: { valor: 1000 } } }),
        reg('2026-11', { Fondos: { A: { valor: 1100 } } })
      ];
      expect(svc.ahorroNetoMedio(registros)).toBeNull();
    });
  });

  it('con menos de dos meses no hay análisis', () => {
    expect(svc.analizar([])).toBeNull();
    expect(svc.analizar([reg('2026-10', { Fondos: { A: { valor: 1 } } })])).toBeNull();
  });
});
