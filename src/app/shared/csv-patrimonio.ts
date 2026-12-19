import { RegistroMensual } from '../services/patrimonio.service';
import { flujoDeEntrada } from './flujo-neto';

/** Cabecera del CSV de «Entrada mensual» (exportación, importación y copias en Drive). */
export const CABECERA_CSV_PATRIMONIO = 'Mes;Categoría;Subcategoría;Valor (€);Deuda (€);Cantidad;Flujo neto (€)';

/** Cabecera anterior (sin flujo). Los CSV con ella se siguen importando: todo queda «sin dato». */
export const CABECERA_CSV_PATRIMONIO_ANTIGUA = 'Mes;Categoría;Subcategoría;Valor (€);Deuda (€);Cantidad';

/** Tipo MIME con el que se descarga y se sube el CSV. */
export const MIME_CSV = 'text/csv';

/**
 * Serializa los registros mensuales al CSV de la aplicación. Es la única implementación: la usan
 * «Exportar CSV» y las copias de seguridad en Drive, de modo que ambos archivos son idénticos.
 *
 * Formato (heredado, no cambiar sin migrar la importación): separador `;`, saltos de línea `\n` sin salto
 * final, UTF-8 sin BOM, sin comillas ni escapado, números tal cual (punto decimal), la columna
 * «Cantidad» vacía cuando no hay cantidad y «Flujo neto (€)» vacía cuando no hay dato (distinto de 0).
 */
export function serializarRegistrosCsv(registros: readonly RegistroMensual[]): string {
  const lineas: string[] = [CABECERA_CSV_PATRIMONIO];

  registros.forEach(reg => {
    const mes = reg.mes;

    Object.keys(reg.valores).forEach(cat => {
      const subs = reg.valores[cat];

      Object.keys(subs).forEach(sub => {
        const dato = subs[sub];
        if (typeof dato === 'number') {
          lineas.push(`${mes};${cat};${sub};${dato};0;;`);
        } else {
          const cantidad = (dato.cantidad != null && dato.cantidad > 0) ? dato.cantidad : '';
          const flujo = flujoDeEntrada(dato);
          lineas.push(`${mes};${cat};${sub};${dato.valor};${dato.deuda || 0};${cantidad};${flujo ?? ''}`);
        }
      });
    });
  });

  return lineas.join('\n');
}

/**
 * Nombres de categoría/subcategoría que contienen `;` o saltos de línea. El formato CSV heredado no los
 * escapa, así que esas filas no se podrían volver a importar correctamente. Se avisa, pero no se altera el CSV.
 */
export function nombresProblematicosCsv(registros: readonly RegistroMensual[]): string[] {
  const problematicos = new Set<string>();
  const malo = (t: string) => /[;\r\n]/.test(t);

  registros.forEach(reg => {
    Object.keys(reg.valores).forEach(cat => {
      if (malo(cat)) problematicos.add(cat);
      Object.keys(reg.valores[cat]).forEach(sub => {
        if (malo(sub)) problematicos.add(sub);
      });
    });
  });

  return [...problematicos];
}

export interface ResultadoImportacionCsv {
  registros: RegistroMensual[];
  /** El CSV trae la columna «Flujo neto (€)». */
  incluyeFlujos: boolean;
}

/**
 * Interpreta un CSV de la aplicación (formato actual o anterior sin «Flujo neto (€)»). Devuelve `null`
 * si está vacío o solo tiene cabecera. Las filas inválidas se ignoran. Una celda de flujo vacía o no
 * numérica es «sin dato» (nunca 0).
 */
export function parsearCsvRegistros(texto: string): ResultadoImportacionCsv | null {
  const lineas = texto.split(/\r?\n/).filter(l => l.trim() !== '');
  if (lineas.length <= 1) return null;

  // Se salta la cabecera
  const cabecera = lineas.shift()!;
  const incluyeFlujos = cabecera.split(';').length >= 7;

  const registrosMap: { [mes: string]: RegistroMensual } = {};

  lineas.forEach(linea => {
    const [mes, categoria, subcategoria, valorStr, deudaStr, cantidadStr, flujoStr] = linea.split(';');

    if (!mes || !categoria || !subcategoria || !valorStr) return;

    const valor = Number(valorStr);
    if (isNaN(valor)) return;

    if (!registrosMap[mes]) registrosMap[mes] = { mes, valores: {} };
    if (!registrosMap[mes].valores[categoria]) registrosMap[mes].valores[categoria] = {};

    const deuda = deudaStr ? Number(deudaStr) : 0;
    const cantidad = cantidadStr && cantidadStr.trim() !== '' ? Number(cantidadStr) : undefined;
    const flujo = flujoStr && flujoStr.trim() !== '' ? Number(flujoStr) : undefined;

    registrosMap[mes].valores[categoria][subcategoria] = {
      valor,
      deuda: categoria === 'Inmuebles' ? deuda : 0,
      ...(cantidad != null && !isNaN(cantidad) && cantidad > 0 ? { cantidad } : {}),
      ...(flujo !== undefined && Number.isFinite(flujo) ? { flujoNeto: flujo } : {})
    };
  });

  return { registros: Object.values(registrosMap), incluyeFlujos };
}
