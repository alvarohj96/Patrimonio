/**
 * Modelos de «Aportaciones vs rentabilidad».
 *
 * Son estructuras derivadas de los registros mensuales (no se persisten). Importes en euros;
 * las rentabilidades, en porcentaje (1,98 = 1,98 %). Ninguna cifra que dependa de un flujo no
 * registrado se rellena con 0: se devuelve `null` («sin datos»).
 */

export type PeriodoAnalisis = 'mes' | 'anio' | '12m' | 'inicio';

/** `alta`: la posición aparece (o reaparece tras quedar a 0). `baja`: queda a 0. */
export type TipoTramo = 'normal' | 'alta' | 'baja';

/**
 * Tramo de una subcategoría entre su registro anterior y el de `hasta`. Si hay huecos en el
 * histórico, el tramo cubre todo el periodo real (`desde` → `hasta`).
 */
export interface TramoPosicion {
  categoria: string;
  subcategoria: string;
  /** Mes (`YYYY-MM`) del registro anterior; en un alta sin anterior, el propio mes. */
  desde: string;
  hasta: string;
  /** Meses naturales que cubre el tramo (≥ 1). */
  mesesCubiertos: number;
  tipo: TipoTramo;
  /** Primer mes del histórico: solo fija el punto de partida, no es un movimiento. */
  esBase: boolean;
  netoInicial: number;
  netoFinal: number;
  deudaInicial: number;
  deudaFinal: number;
  /** Neto final − neto inicial. */
  variacion: number;
  /** Deuda inicial − deuda final (0 en altas y bajas). */
  amortizacion: number;
  /** `null` = sin dato. */
  flujo: number | null;
  /** variación − flujo − amortización; `null` si no hay flujo. */
  resultado: number | null;
  /** Base de la rentabilidad (Modified Dietz); `null` si no hay flujo. */
  denominador: number | null;
  /** Modified Dietz del tramo (%); `null` = sin datos, en altas y bajas, o con denominador ≤ 0. */
  rentabilidad: number | null;
}

/** Suma de tramos: variación = flujo + amortización + resultado + sin atribuir. */
export interface Agregado {
  desde: string;
  hasta: string;
  patrimonioInicial: number;
  patrimonioFinal: number;
  variacion: number;
  /** Solo de las posiciones con flujo registrado. */
  flujo: number;
  amortizacion: number;
  resultado: number;
  /** Variación (sin amortización) de las posiciones sin flujo registrado. */
  sinAtribuir: number;
  /** %; `null` = sin datos. */
  rentabilidad: number | null;
  /** Peso (0-1) del patrimonio inicial que entra en la rentabilidad. */
  cobertura: number;
  /** Algún tramo cubre más de un mes (hueco en el histórico). */
  hayHueco: boolean;
}

export interface RentabilidadAcumulada {
  /** %; `null` = ningún mes con dato. */
  rentabilidad: number | null;
  mesesConDato: number;
  mesesTotales: number;
}

export interface ResumenVentana {
  agregado: Agregado | null;
  acumulada: RentabilidadAcumulada;
}

export interface FilaCategoriaAnalisis {
  categoria: string;
  resumen: ResumenVentana;
}

export interface VentanaAnalisis {
  periodo: PeriodoAnalisis;
  /** Mes de partida y mes final reales (`YYYY-MM`). */
  desde: string;
  hasta: string;
  total: ResumenVentana;
  categorias: readonly FilaCategoriaAnalisis[];
}

export interface PuntoAcumulado {
  mes: string;
  /** Patrimonio neto registrado ese mes. */
  patrimonio: number;
  /** Capital aportado acumulado desde el primer mes: flujos + amortización. */
  aportado: number;
  resultado: number;
  sinAtribuir: number;
}

export interface AnalisisAportaciones {
  ventanas: Readonly<Record<PeriodoAnalisis, VentanaAnalisis>>;
  serie: readonly PuntoAcumulado[];
}

export interface DetalleCategoriaMes {
  categoria: string;
  agregado: Agregado;
  posiciones: readonly TramoPosicion[];
}

export interface DetalleMes {
  total: Agregado;
  categorias: readonly DetalleCategoriaMes[];
}

export interface AhorroNeto {
  /** Euros al mes (flujos + amortización, de los meses con todos los flujos registrados). */
  importe: number;
  meses: number;
}

export const ETIQUETAS_PERIODO: Readonly<Record<PeriodoAnalisis, string>> = {
  mes: 'Mes',
  anio: 'Año en curso',
  '12m': '12 meses',
  inicio: 'Desde inicio'
};
