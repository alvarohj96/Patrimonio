import { Injectable } from '@angular/core';
import {
  Agregado,
  AhorroNeto,
  AnalisisAportaciones,
  DetalleMes,
  FilaCategoriaAnalisis,
  PeriodoAnalisis,
  PuntoAcumulado,
  ResumenVentana,
  TipoTramo,
  TramoPosicion,
  VentanaAnalisis
} from '../models/aportaciones-rentabilidad';
import { flujoDeEntrada } from '../shared/flujo-neto';
import { sumarMeses } from '../shared/formato';
import { RegistroMensual } from './patrimonio.service';

const MES_VALIDO = /^\d{4}-\d{2}$/;
const PERIODOS: readonly PeriodoAnalisis[] = ['mes', 'anio', '12m', 'inicio'];

interface Punto {
  mes: string;
  valor: number;
  deuda: number;
  flujo: number | null;
}

const finito = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
const indice = (mes: string): number => Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7));
const clave = (t: { categoria: string; subcategoria: string }) => `${t.categoria}\u0000${t.subcategoria}`;

/**
 * Separa, mes a mes, lo que es dinero que entra o sale (aportaciones, retiradas, traspasos),
 * la amortización de la deuda y el resultado de mercado. Cálculo puro: los datos llegan por parámetro.
 *
 * Por posición (subcategoría) y tramo entre dos registros consecutivos:
 *   variación    = neto final − neto inicial
 *   amortización = deuda inicial − deuda final
 *   resultado    = variación − flujo − amortización            (sin flujo → sin datos)
 *   rentabilidad = resultado / (neto inicial + flujo/2 + amortización/2)   (Modified Dietz)
 * Altas y bajas: el flujo pesa 0 en el denominador, la deuda no cuenta como amortización y el
 * tramo no entra en la rentabilidad (evita un 0 % ficticio). La rentabilidad acumulada encadena los
 * meses con dato (TWR aproximado) e indica cuántos meses cubre.
 */
@Injectable({ providedIn: 'root' })
export class AportacionesRentabilidadService {

  // ------------------------------------------------------
  // Tramos por posición
  // ------------------------------------------------------

  tramos(registros: readonly RegistroMensual[]): TramoPosicion[] {
    const porMes = new Map<string, RegistroMensual>();
    for (const r of registros) {
      if (MES_VALIDO.test(r.mes)) porMes.set(r.mes, r);
    }
    const meses = [...porMes.keys()].sort();
    if (!meses.length) return [];
    const mesBase = meses[0];

    const posiciones = new Map<string, { categoria: string; subcategoria: string; puntos: Punto[] }>();
    for (const mes of meses) {
      const valores = porMes.get(mes)!.valores ?? {};
      for (const categoria of Object.keys(valores)) {
        const subs = valores[categoria] ?? {};
        for (const subcategoria of Object.keys(subs)) {
          const k = clave({ categoria, subcategoria });
          if (!posiciones.has(k)) posiciones.set(k, { categoria, subcategoria, puntos: [] });
          posiciones.get(k)!.puntos.push(this.leerPunto(subs[subcategoria], mes));
        }
      }
    }

    const tramos: TramoPosicion[] = [];
    for (const { categoria, subcategoria, puntos } of posiciones.values()) {
      puntos.forEach((p, i) => {
        const previo = i > 0 ? puntos[i - 1] : null;
        const netoFinal = p.valor - p.deuda;
        const netoPrevio = previo ? previo.valor - previo.deuda : 0;
        const reentrada = !previo || netoPrevio <= 0;
        const tipo: TipoTramo = reentrada ? 'alta' : (p.valor === 0 && p.deuda === 0 ? 'baja' : 'normal');

        const netoInicial = reentrada ? 0 : netoPrevio;
        const deudaInicial = reentrada ? 0 : previo!.deuda;
        const amortizacion = tipo === 'normal' ? deudaInicial - p.deuda : 0;
        const variacion = netoFinal - netoInicial;
        const flujo = p.flujo;
        const resultado = flujo === null ? null : variacion - flujo - amortizacion;
        const denominador = tipo === 'alta' ? 0
          : tipo === 'baja' ? netoInicial
            : flujo === null ? null : netoInicial + flujo / 2 + amortizacion / 2;
        const rentabilidad = tipo === 'normal' && resultado !== null && denominador !== null && denominador > 0
          ? (resultado / denominador) * 100 : null;

        tramos.push({
          categoria,
          subcategoria,
          desde: previo ? previo.mes : p.mes,
          hasta: p.mes,
          mesesCubiertos: previo ? indice(p.mes) - indice(previo.mes) : 1,
          tipo,
          esBase: p.mes === mesBase,
          netoInicial,
          netoFinal,
          deudaInicial,
          deudaFinal: p.deuda,
          variacion,
          amortizacion,
          flujo,
          resultado,
          denominador,
          rentabilidad
        });
      });
    }
    return tramos;
  }

  // ------------------------------------------------------
  // Agregación
  // ------------------------------------------------------

  /** Suma de tramos (subcategoría, categoría o total). `null` si no hay ninguno. */
  agregar(tramos: readonly TramoPosicion[]): Agregado | null {
    if (!tramos.length) return null;

    const porPosicion = new Map<string, TramoPosicion[]>();
    for (const t of tramos) {
      const k = clave(t);
      if (!porPosicion.has(k)) porPosicion.set(k, []);
      porPosicion.get(k)!.push(t);
    }
    let patrimonioInicial = 0;
    let patrimonioFinal = 0;
    for (const lista of porPosicion.values()) {
      lista.sort((a, b) => a.hasta.localeCompare(b.hasta));
      patrimonioInicial += lista[0].netoInicial;
      patrimonioFinal += lista[lista.length - 1].netoFinal;
    }

    let variacion = 0, flujo = 0, amortizacion = 0, resultado = 0, sinAtribuir = 0;
    let numerador = 0, denominador = 0, pesoTotal = 0, pesoCubierto = 0, hayHueco = false;
    let desde = tramos[0].desde;
    let hasta = tramos[0].hasta;

    for (const t of tramos) {
      variacion += t.variacion;
      amortizacion += t.amortizacion;
      if (t.flujo !== null && t.resultado !== null) {
        flujo += t.flujo;
        resultado += t.resultado;
      } else {
        sinAtribuir += t.variacion - t.amortizacion;
      }
      const peso = Math.max(0, t.netoInicial);
      pesoTotal += peso;
      if (t.rentabilidad !== null && t.resultado !== null && t.denominador !== null) {
        numerador += t.resultado;
        denominador += t.denominador;
        pesoCubierto += peso;
      }
      if (t.mesesCubiertos > 1) hayHueco = true;
      if (t.desde < desde) desde = t.desde;
      if (t.hasta > hasta) hasta = t.hasta;
    }

    return {
      desde,
      hasta,
      patrimonioInicial,
      patrimonioFinal,
      variacion,
      flujo,
      amortizacion,
      resultado,
      sinAtribuir,
      rentabilidad: denominador > 0 && tramos.some(t => t.rentabilidad !== null)
        ? (numerador / denominador) * 100 : null,
      cobertura: pesoTotal > 0 ? pesoCubierto / pesoTotal : 0,
      hayHueco
    };
  }

  /** Descomposición de un mes concreto, con detalle por categoría y posición. `null` si no hay movimiento. */
  resumenMes(registros: readonly RegistroMensual[], mes: string): DetalleMes | null {
    const delMes = this.tramos(registros).filter(t => t.hasta === mes && !t.esBase);
    const total = this.agregar(delMes);
    if (!total) return null;

    const nombres = [...new Set(delMes.map(t => t.categoria))];
    const categorias = nombres.map(categoria => {
      const posiciones = delMes.filter(t => t.categoria === categoria);
      return { categoria, agregado: this.agregar(posiciones)!, posiciones };
    });
    return { total, categorias };
  }

  // ------------------------------------------------------
  // Periodos, rentabilidad acumulada y series
  // ------------------------------------------------------

  /** Ventanas (mes, año en curso, 12 meses, desde inicio) y series acumuladas. `null` con menos de dos meses. */
  analizar(registros: readonly RegistroMensual[]): AnalisisAportaciones | null {
    const meses = [...new Set(registros.filter(r => MES_VALIDO.test(r.mes)).map(r => r.mes))].sort();
    if (meses.length < 2) return null;

    const ultimo = meses[meses.length - 1];
    const anioUltimo = Number(ultimo.slice(0, 4));
    const ultimoAnterior = (limite: string) => [...meses].reverse().find(m => m <= limite) ?? meses[0];

    const bases: Record<PeriodoAnalisis, string> = {
      mes: meses[meses.length - 2],
      anio: ultimoAnterior(`${anioUltimo - 1}-12`),
      '12m': ultimoAnterior(sumarMeses(ultimo, -12)),
      inicio: meses[0]
    };

    const tramos = this.tramos(registros).filter(t => !t.esBase);
    const categorias = [...new Set(tramos.map(t => t.categoria))];

    const ventanas = {} as Record<PeriodoAnalisis, VentanaAnalisis>;
    for (const periodo of PERIODOS) {
      const desde = bases[periodo];
      const filas: FilaCategoriaAnalisis[] = categorias.map(categoria => ({
        categoria,
        resumen: this.resumirVentana(tramos.filter(t => t.categoria === categoria), desde, ultimo)
      }));
      ventanas[periodo] = { periodo, desde, hasta: ultimo, total: this.resumirVentana(tramos, desde, ultimo), categorias: filas };
    }

    return { ventanas, serie: this.serieAcumulada(registros, meses, tramos) };
  }

  /** Agregado de la ventana (`desde`, `hasta`] y rentabilidad encadenada mes a mes. */
  private resumirVentana(tramos: readonly TramoPosicion[], desde: string, hasta: string): ResumenVentana {
    const enVentana = tramos.filter(t => t.hasta > desde && t.hasta <= hasta);
    const mesesTotales = Math.max(1, indice(hasta) - indice(desde));

    const porMes = new Map<string, TramoPosicion[]>();
    for (const t of enVentana) {
      if (!porMes.has(t.hasta)) porMes.set(t.hasta, []);
      porMes.get(t.hasta)!.push(t);
    }

    let factor = 1;
    let mesesConDato = 0;
    let hayDato = false;
    for (const mes of [...porMes.keys()].sort()) {
      const grupo = porMes.get(mes)!;
      const a = this.agregar(grupo);
      if (a && a.rentabilidad !== null) {
        factor *= 1 + a.rentabilidad / 100;
        hayDato = true;
        mesesConDato += Math.max(...grupo.filter(t => t.rentabilidad !== null).map(t => t.mesesCubiertos));
      }
    }

    const acumulada = {
      rentabilidad: hayDato ? (factor - 1) * 100 : null,
      mesesConDato: Math.min(mesesConDato, mesesTotales),
      mesesTotales
    };
    const base = this.agregar(enVentana);
    return { agregado: base ? { ...base, desde, hasta, rentabilidad: acumulada.rentabilidad } : null, acumulada };
  }

  private serieAcumulada(
    registros: readonly RegistroMensual[], meses: readonly string[], tramos: readonly TramoPosicion[]
  ): PuntoAcumulado[] {
    const porMes = new Map(registros.map(r => [r.mes, r]));
    const patrimonioDe = (mes: string) => {
      let total = 0;
      for (const subs of Object.values(porMes.get(mes)?.valores ?? {})) {
        for (const e of Object.values(subs ?? {})) {
          const p = this.leerPunto(e, mes);
          total += p.valor - p.deuda;
        }
      }
      return total;
    };

    let aportado = 0, resultado = 0, sinAtribuir = 0;
    return meses.map((mes, i) => {
      if (i > 0) {
        const a = this.agregar(tramos.filter(t => t.hasta === mes));
        if (a) {
          aportado += a.flujo + a.amortizacion;
          resultado += a.resultado;
          sinAtribuir += a.sinAtribuir;
        }
      }
      return { mes, patrimonio: patrimonioDe(mes), aportado, resultado, sinAtribuir };
    });
  }

  // ------------------------------------------------------
  // Ahorro neto real
  // ------------------------------------------------------

  /**
   * Ahorro mensual medio real (flujos + amortización) de los últimos `maxMeses` meses. Solo cuentan
   * los meses en los que TODAS las posiciones tienen flujo registrado (si falta una, el total no
   * se conoce). `null` si ningún mes está completo. `categorias` limita el cálculo a esas categorías.
   */
  ahorroNetoMedio(
    registros: readonly RegistroMensual[], categorias?: readonly string[], maxMeses = 12
  ): AhorroNeto | null {
    const tramos = this.tramos(registros)
      .filter(t => !t.esBase && (!categorias || categorias.includes(t.categoria)));
    if (!tramos.length) return null;

    const ultimo = tramos.reduce((m, t) => (t.hasta > m ? t.hasta : m), tramos[0].hasta);
    const porMes = new Map<string, TramoPosicion[]>();
    for (const t of tramos) {
      if (indice(ultimo) - indice(t.hasta) >= maxMeses) continue;
      if (!porMes.has(t.hasta)) porMes.set(t.hasta, []);
      porMes.get(t.hasta)!.push(t);
    }

    let ahorro = 0;
    let meses = 0;
    for (const grupo of porMes.values()) {
      if (!grupo.every(t => t.flujo !== null)) continue;
      ahorro += grupo.reduce((s, t) => s + (t.flujo ?? 0) + t.amortizacion, 0);
      meses += Math.max(...grupo.map(t => t.mesesCubiertos));
    }
    return meses > 0 ? { importe: ahorro / meses, meses } : null;
  }

  // ------------------------------------------------------

  private leerPunto(dato: RegistroMensual['valores'][string][string] | number, mes: string): Punto {
    if (typeof dato === 'number') return { mes, valor: finito(dato), deuda: 0, flujo: null };
    return { mes, valor: finito(dato?.valor), deuda: finito(dato?.deuda), flujo: flujoDeEntrada(dato) };
  }
}
