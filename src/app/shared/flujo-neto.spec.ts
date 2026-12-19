import { RegistroMensual } from '../services/patrimonio.service';
import { aModoFlujo, desdeModoFlujo, flujoDeEntrada, hayFlujos, sugerirFlujoPorCantidad } from './flujo-neto';

describe('flujo-neto', () => {
  describe('flujoDeEntrada', () => {
    it('distingue «sin dato» (null) de «sin flujo» (0)', () => {
      expect(flujoDeEntrada({ valor: 10 })).toBeNull();
      expect(flujoDeEntrada({ valor: 10, flujoNeto: null })).toBeNull();
      expect(flujoDeEntrada({ valor: 10, flujoNeto: 0 })).toBe(0);
      expect(flujoDeEntrada({ valor: 10, flujoNeto: -300 })).toBe(-300);
      expect(flujoDeEntrada(250 as any)).toBeNull();
      expect(flujoDeEntrada(undefined)).toBeNull();
      expect(flujoDeEntrada({ valor: 10, flujoNeto: NaN })).toBeNull();
    });
  });

  describe('modo ↔ flujo', () => {
    it('convierte el flujo guardado en modo e importe (positivo)', () => {
      expect(aModoFlujo(null)).toEqual({ modo: 'sin-dato', importe: null });
      expect(aModoFlujo(0)).toEqual({ modo: 'sin-flujo', importe: null });
      expect(aModoFlujo(1000)).toEqual({ modo: 'aportacion', importe: 1000 });
      expect(aModoFlujo(-2000)).toEqual({ modo: 'retirada', importe: 2000 });
    });

    it('«Sin dato» no guarda nada, «Sin flujo» guarda 0 y retirada guarda el importe en negativo', () => {
      expect(desdeModoFlujo('sin-dato', 500)).toBeNull();
      expect(desdeModoFlujo('sin-flujo', null)).toBe(0);
      expect(desdeModoFlujo('aportacion', 1000)).toBe(1000);
      expect(desdeModoFlujo('retirada', 2000)).toBe(-2000);
    });

    it('aportación o retirada sin importe válido no se convierten en 0', () => {
      expect(desdeModoFlujo('aportacion', null)).toBeNull();
      expect(desdeModoFlujo('retirada', 0)).toBeNull();
      expect(desdeModoFlujo('retirada', -5)).toBeNull();
    });
  });

  describe('sugerirFlujoPorCantidad', () => {
    it('Δcantidad × media del precio unitario inicial y final', () => {
      // 10 uds a 100 € → 12 uds a 130 € (precio medio 115 €): +2 × 115
      expect(sugerirFlujoPorCantidad({ neto: 1000, cantidad: 10 }, { neto: 1560, cantidad: 12 })).toBe(230);
      expect(sugerirFlujoPorCantidad({ neto: 1000, cantidad: 10 }, { neto: 750, cantidad: 5 })).toBe(-625);
    });

    it('sin cantidad en alguno de los dos meses o sin cambio no hay sugerencia', () => {
      expect(sugerirFlujoPorCantidad({ neto: 1000, cantidad: null }, { neto: 1200, cantidad: 12 })).toBeNull();
      expect(sugerirFlujoPorCantidad({ neto: 1000, cantidad: 10 }, { neto: 1200, cantidad: undefined })).toBeNull();
      expect(sugerirFlujoPorCantidad({ neto: 1000, cantidad: 10 }, { neto: 1200, cantidad: 10 })).toBeNull();
    });
  });

  it('hayFlujos detecta cualquier flujo registrado, incluido 0', () => {
    const sin: RegistroMensual[] = [{ mes: '2026-10', valores: { Fondos: { A: { valor: 1 } } } }];
    const con: RegistroMensual[] = [{ mes: '2026-10', valores: { Fondos: { A: { valor: 1, flujoNeto: 0 } } } }];
    expect(hayFlujos(sin)).toBe(false);
    expect(hayFlujos(con)).toBe(true);
  });
});
