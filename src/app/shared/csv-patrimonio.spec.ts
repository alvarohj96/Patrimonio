import { RegistroMensual } from '../services/patrimonio.service';
import {
  CABECERA_CSV_PATRIMONIO, nombresProblematicosCsv, parsearCsvRegistros, serializarRegistrosCsv
} from './csv-patrimonio';

/** Formato anterior (sin «Flujo neto (€)»): copia literal del código que había en `exportarCSV()` antes de centralizarlo (referencia de compatibilidad). */
function serializadorOriginal(registros: RegistroMensual[]): string {
  const lineas: string[] = [];
  lineas.push('Mes;Categoría;Subcategoría;Valor (€);Deuda (€);Cantidad');
  registros.forEach(reg => {
    const mes = reg.mes;
    Object.keys(reg.valores).forEach(cat => {
      const subs = reg.valores[cat];
      Object.keys(subs).forEach(sub => {
        const dato: any = subs[sub];
        if (typeof dato === 'number') {
          lineas.push(`${mes};${cat};${sub};${dato};0;`);
        } else {
          const cantidad = (dato.cantidad != null && dato.cantidad > 0) ? dato.cantidad : '';
          lineas.push(`${mes};${cat};${sub};${dato.valor};${dato.deuda || 0};${cantidad}`);
        }
      });
    });
  });
  return lineas.join('\n');
}

/** Lo que debe producir el serializador actual para datos sin flujo: el formato anterior + una columna vacía. */
function conColumnaFlujoVacia(csvAntiguo: string): string {
  return csvAntiguo.split('\n').map((l, i) => (i === 0 ? CABECERA_CSV_PATRIMONIO : `${l};`)).join('\n');
}

const REGISTROS: RegistroMensual[] = [
  {
    mes: '2026-10',
    valores: {
      Fondos: { 'Fondo ñandú': { valor: 1234.56 } },
      Inmuebles: { Piso: { valor: 300000, deuda: 100000, porcentaje: 50 } },
      Cripto: { BTC: { valor: 5000.5, cantidad: 0.0825 }, ETH: { valor: 10, cantidad: 0 } }
    }
  },
  { mes: '2026-11', valores: { Liquidez: { 'Cuenta Ç': { valor: 0.1 + 0.2 } } } }
];

describe('serializarRegistrosCsv', () => {
  it('genera exactamente el formato conocido (cabecera, «;», «\\n» sin salto final, sin comillas)', () => {
    expect(serializarRegistrosCsv(REGISTROS)).toBe([
      'Mes;Categoría;Subcategoría;Valor (€);Deuda (€);Cantidad;Flujo neto (€)',
      '2026-10;Fondos;Fondo ñandú;1234.56;0;;',
      '2026-10;Inmuebles;Piso;300000;100000;;',
      '2026-10;Cripto;BTC;5000.5;0;0.0825;',
      '2026-10;Cripto;ETH;10;0;;',
      '2026-11;Liquidez;Cuenta Ç;0.30000000000000004;0;;'
    ].join('\n'));
  });

  it('sin flujos produce el formato anterior más una columna «Flujo neto (€)» vacía (nunca 0)', () => {
    expect(serializarRegistrosCsv(REGISTROS)).toBe(conColumnaFlujoVacia(serializadorOriginal(REGISTROS)));
    expect(serializarRegistrosCsv([])).toBe(CABECERA_CSV_PATRIMONIO);
    const antiguo: RegistroMensual[] = [{ mes: '2020-01', valores: { A: { B: 42 as any } } }];
    expect(serializarRegistrosCsv(antiguo)).toBe(conColumnaFlujoVacia(serializadorOriginal(antiguo)));
  });

  it('escribe el flujo con signo; 0 se exporta como 0 y «sin dato» como celda vacía', () => {
    const csv = serializarRegistrosCsv([{
      mes: '2026-11',
      valores: { Fondos: { A: { valor: 10, flujoNeto: 1000 }, B: { valor: 5, flujoNeto: -250.5 }, C: { valor: 3, flujoNeto: 0 }, D: { valor: 1 } } }
    }]).split('\n');
    expect(csv.slice(1)).toEqual([
      '2026-11;Fondos;A;10;0;;1000',
      '2026-11;Fondos;B;5;0;;-250.5',
      '2026-11;Fondos;C;3;0;;0',
      '2026-11;Fondos;D;1;0;;'
    ]);
  });

  it('no añade BOM ni retornos de carro y conserva tildes y eñes en UTF-8', () => {
    const csv = serializarRegistrosCsv(REGISTROS);
    expect(csv.charCodeAt(0)).not.toBe(0xfeff);
    expect(csv.startsWith(CABECERA_CSV_PATRIMONIO)).toBe(true);
    expect(csv).not.toContain('\r');
    expect(new TextDecoder().decode(new TextEncoder().encode(csv))).toBe(csv);
  });

  it('detecta nombres con «;» o saltos de línea, que el formato heredado no escapa', () => {
    const malos: RegistroMensual[] = [{ mes: '2026-11', valores: { 'A;B': { 'x\ny': { valor: 1 }, ok: { valor: 2 } } } }];
    expect(nombresProblematicosCsv(malos)).toEqual(['A;B', 'x\ny']);
    expect(nombresProblematicosCsv(REGISTROS)).toEqual([]);
  });
});

describe('parsearCsvRegistros', () => {
  it('importa un CSV antiguo (sin la columna de flujo): todo queda «sin dato» y no se pierde nada', () => {
    const csv = [
      'Mes;Categoría;Subcategoría;Valor (€);Deuda (€);Cantidad',
      '2026-10;Fondos;Indexado;1234.56;0;',
      '2026-10;Inmuebles;Piso;150000;100000;',
      '2026-10;Cripto;BTC;5000.5;0;0.0825'
    ].join('\n');

    const r = parsearCsvRegistros(csv)!;
    expect(r.incluyeFlujos).toBe(false);
    expect(r.registros).toEqual([{
      mes: '2026-10',
      valores: {
        Fondos: { Indexado: { valor: 1234.56, deuda: 0 } },
        Inmuebles: { Piso: { valor: 150000, deuda: 100000 } },
        Cripto: { BTC: { valor: 5000.5, deuda: 0, cantidad: 0.0825 } }
      }
    }]);
    expect('flujoNeto' in r.registros[0].valores['Fondos']['Indexado']).toBe(false);
  });

  it('importa un CSV nuevo: celda vacía = sin dato, 0 = sin flujo, con signo = flujo', () => {
    const csv = [
      CABECERA_CSV_PATRIMONIO,
      '2026-11;Fondos;A;10;0;;1000',
      '2026-11;Fondos;B;5;0;;-250.5',
      '2026-11;Fondos;C;3;0;;0',
      '2026-11;Fondos;D;1;0;;'
    ].join('\r\n');

    const r = parsearCsvRegistros(csv)!;
    expect(r.incluyeFlujos).toBe(true);
    const fondos = r.registros[0].valores['Fondos'];
    expect(fondos['A'].flujoNeto).toBe(1000);
    expect(fondos['B'].flujoNeto).toBe(-250.5);
    expect(fondos['C'].flujoNeto).toBe(0);
    expect('flujoNeto' in fondos['D']).toBe(false);
  });

  it('exportar e importar conserva los flujos (ida y vuelta)', () => {
    const original: RegistroMensual[] = [{
      mes: '2026-11',
      valores: { Fondos: { A: { valor: 10, deuda: 0, flujoNeto: 1000 }, B: { valor: 5, deuda: 0 } } }
    }];
    expect(parsearCsvRegistros(serializarRegistrosCsv(original))!.registros).toEqual(original);
  });

  it('devuelve null si el archivo está vacío o solo tiene cabecera, e ignora filas inválidas', () => {
    expect(parsearCsvRegistros('')).toBeNull();
    expect(parsearCsvRegistros(CABECERA_CSV_PATRIMONIO)).toBeNull();
    const r = parsearCsvRegistros([CABECERA_CSV_PATRIMONIO, '2026-11;Fondos;A;abc;0;;', '2026-11;Fondos;B;7;0;;x'].join('\n'))!;
    expect(r.registros[0].valores['Fondos']).toEqual({ B: { valor: 7, deuda: 0 } });
  });
});
