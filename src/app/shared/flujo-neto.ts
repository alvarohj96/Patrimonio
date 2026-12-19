import { EntradaSubcategoria, RegistroMensual } from '../services/patrimonio.service';

/** Cómo se rellena el flujo en el formulario de «Entrada mensual». */
export type ModoFlujo = 'sin-dato' | 'sin-flujo' | 'aportacion' | 'retirada';

export const OPCIONES_MODO_FLUJO: readonly { valor: ModoFlujo; etiqueta: string }[] = [
  { valor: 'sin-dato', etiqueta: 'Sin dato' },
  { valor: 'sin-flujo', etiqueta: 'Sin flujo (0 €)' },
  { valor: 'aportacion', etiqueta: 'Aportación (entra dinero)' },
  { valor: 'retirada', etiqueta: 'Retirada (sale dinero)' }
];

const redondear = (n: number) => Math.round(n * 100) / 100;

/** Flujo de una entrada: número finito, o `null` si no hay dato (clave ausente, `null` o inválida). */
export function flujoDeEntrada(entrada: EntradaSubcategoria | number | null | undefined): number | null {
  if (entrada === null || entrada === undefined || typeof entrada === 'number') return null;
  const f = entrada.flujoNeto;
  return typeof f === 'number' && Number.isFinite(f) ? f : null;
}

/** Flujo → modo e importe (siempre positivo) del formulario. `null` = sin dato. */
export function aModoFlujo(flujo: number | null): { modo: ModoFlujo; importe: number | null } {
  if (flujo === null || !Number.isFinite(flujo)) return { modo: 'sin-dato', importe: null };
  if (flujo === 0) return { modo: 'sin-flujo', importe: null };
  return { modo: flujo > 0 ? 'aportacion' : 'retirada', importe: Math.abs(flujo) };
}

/**
 * Modo + importe del formulario → flujo guardado. «Sin dato» → `null` (no se guarda nada);
 * «Sin flujo» → 0; aportación/retirada sin un importe válido mayor que 0 → `null`.
 */
export function desdeModoFlujo(modo: ModoFlujo, importe: number | null): number | null {
  if (modo === 'sin-flujo') return 0;
  if (modo === 'sin-dato') return null;
  if (typeof importe !== 'number' || !Number.isFinite(importe) || importe <= 0) return null;
  return modo === 'aportacion' ? importe : -importe;
}

/**
 * Sugerencia por unidades: Δcantidad × precio medio, donde el precio medio es la media del precio
 * unitario (neto / cantidad) inicial y final (no se guarda el precio de compra). Solo si hay
 * cantidad > 0 en los dos meses. Se redondea a céntimos; `null` si no hay sugerencia o es 0.
 */
export function sugerirFlujoPorCantidad(
  inicial: { neto: number; cantidad: number | null | undefined },
  final: { neto: number; cantidad: number | null | undefined }
): number | null {
  const c0 = inicial.cantidad;
  const c1 = final.cantidad;
  if (!(typeof c0 === 'number' && c0 > 0) || !(typeof c1 === 'number' && c1 > 0)) return null;
  const precioMedio = (inicial.neto / c0 + final.neto / c1) / 2;
  const flujo = redondear((c1 - c0) * precioMedio);
  return Number.isFinite(flujo) && flujo !== 0 ? flujo : null;
}

/** ¿Hay algún flujo registrado (aunque sea 0)? */
export function hayFlujos(registros: readonly RegistroMensual[]): boolean {
  return registros.some(r =>
    Object.values(r?.valores ?? {}).some(subs =>
      Object.values(subs ?? {}).some(e => flujoDeEntrada(e) !== null)));
}
