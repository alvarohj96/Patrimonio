// src/app/services/patrimonio.service.ts
import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { CategoriaPatrimonio } from '../models/objetivos-inversion';

/** Valor guardado para una subcategoría en un mes. */
export interface EntradaSubcategoria {
  valor: number;
  deuda?: number;
  porcentaje?: number;
  cantidad?: number;   // unidades de activo (BTC, ETH, acciones, etc.)
  /**
   * Dinero que entró (+) o salió (−) de la posición desde el registro anterior de esta
   * subcategoría: aportación, retirada, traspaso, compra/venta, reforma… En Inmuebles es «tu parte»
   * (sin aplicar el % de propiedad). Ausente (o `null`) = «sin dato»; `0` = «sin flujo».
   * La amortización de la hipoteca NO va aquí: se deriva del cambio de deuda.
   */
  flujoNeto?: number | null;
}

/**
 * Interfaz centralizada: exporta el tipo para que componentes lo importen
 */
export interface RegistroMensual {
  mes: string;
  valores: {
    [categoria: string]: {
      [subcategoria: string]: EntradaSubcategoria;
    };
  };
}

@Injectable({
  providedIn: 'root'
})
export class PatrimonioService {

  private LS_KEY = 'patrimonioMensual';
  private LS_SUBS = 'patrimonioSubcategorias';

  // BehaviorSubject con los registros migrados/alineados
  private registrosSubject = new BehaviorSubject<RegistroMensual[]>([]);
  registros$ = this.registrosSubject.asObservable();

  private categorias: string[] = [];
  private categoriasKey = 'categorias_patrimonio';

  categoriaSubject = new BehaviorSubject<string[]>(this.categorias);
  categorias$ = this.categoriaSubject.asObservable();

  // Identificadores estables de categoría (nombre -> id). Los registros mensuales
  // siguen indexados por nombre; el id permite asociar datos (p. ej. objetivos de
  // inversión) a la categoría sin depender de su nombre.
  private categoriaIdsKey = 'categorias_patrimonio_ids';

  // Si el catálogo de subcategorías ya estaba guardado, es la fuente de verdad: no se
  // reconstruye desde el histórico (si no, una subcategoría eliminada reaparecería al recargar).
  private catalogoSubsPersistido = false;
  private categoriaIds: { [nombre: string]: string } = {};


  // Mapa de subcategorías por categoría
  private subcategoriasMap: { [categoria: string]: string[] } = {
    Acciones: [],
    Fondos: [],
    Inmuebles: [],
    Liquidez: [],
    Cripto: []
  };

  constructor() {
    const stored = localStorage.getItem(this.categoriasKey);
    this.categorias = stored ? JSON.parse(stored) : ['Acciones', 'Fondos', 'Inmuebles', 'Liquidez', 'Cripto'];
    this.categoriaSubject.next([...this.categorias]);
    this.cargarCategoriaIds();
    // cargar subcategorías guardadas (si existen)
    const guardadasSubs = localStorage.getItem(this.LS_SUBS);
    if (guardadasSubs) {
      try {
        this.subcategoriasMap = JSON.parse(guardadasSubs);
      } catch (e) { /* noop */ }
    }

    // Cargar registros y migrarlos si vienen en formato antiguo
    this.catalogoSubsPersistido = guardadasSubs !== null;
    const raw = localStorage.getItem(this.LS_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        const mig = this.migrarRegistrosSiNecesario(parsed);
        this.registrosSubject.next(mig);
      } catch (e) {
        console.error('Error parseando localStorage patrimonio:', e);
        this.registrosSubject.next([]);
      }
    } else {
      this.registrosSubject.next([]);
    }
  }

  // Devuelve copia (para seguridad)
  getRegistros(): RegistroMensual[] {
    return JSON.parse(JSON.stringify(this.registrosSubject.value));
  }

  // Actualiza (guarda en LS y emite)
  actualizarRegistros(registros: RegistroMensual[]) {
    try {
      localStorage.setItem(this.LS_KEY, JSON.stringify(registros));
    } catch (e) {
      console.error('No se pudo guardar localStorage', e);
    }
    // Asegurarnos de emitir una copia
    this.registrosSubject.next(JSON.parse(JSON.stringify(registros)));
  }

  getCategorias(): string[] {
    return [...this.categorias];
  }

  /** Categorías con su identificador estable, en el orden actual. */
  getCategoriasConId(): CategoriaPatrimonio[] {
    return this.categorias.map(nombre => ({ id: this.categoriaIds[nombre], nombre }));
  }

  /**
   * Valor neto (valor − deuda) por categoría del último mes registrado, indexado por
   * nombre de categoría. Admite el formato antiguo (valores numéricos).
   */
  valorNetoPorCategoria(registros: RegistroMensual[]): { [categoria: string]: number } {
    if (!registros || !registros.length) return {};

    const ultimo = registros.reduce((a, b) => (b.mes.localeCompare(a.mes) >= 0 ? b : a));
    const resultado: { [categoria: string]: number } = {};

    Object.keys(ultimo.valores || {}).forEach(cat => {
      const subs = ultimo.valores[cat] || {};
      resultado[cat] = Object.values(subs).reduce((suma: number, item: any) => {
        if (typeof item === 'number') return suma + item; // formato antiguo
        return suma + ((item?.valor ?? 0) - (item?.deuda ?? 0));
      }, 0);
    });

    return resultado;
  }

  /**
   * Valor bruto y deuda por categoría del último mes registrado, indexados por nombre de
   * categoría. Admite el formato antiguo (valores numéricos, sin deuda). Hace falta cuando
   * importa la deuda por separado (p. ej. para vender un inmueble: valor − costes − deuda).
   */
  desgloseValorPorCategoria(registros: RegistroMensual[]): { [categoria: string]: { valor: number; deuda: number } } {
    if (!registros || !registros.length) return {};

    const ultimo = registros.reduce((a, b) => (b.mes.localeCompare(a.mes) >= 0 ? b : a));
    const finito = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? n : 0);
    const resultado: { [categoria: string]: { valor: number; deuda: number } } = {};

    Object.keys(ultimo.valores || {}).forEach(cat => {
      const subs = ultimo.valores[cat] || {};
      resultado[cat] = Object.values(subs).reduce(
        (suma: { valor: number; deuda: number }, item: any) => {
          if (typeof item === 'number') return { valor: suma.valor + finito(item), deuda: suma.deuda }; // formato antiguo
          return { valor: suma.valor + finito(item?.valor), deuda: suma.deuda + finito(item?.deuda) };
        },
        { valor: 0, deuda: 0 }
      );
    });

    return resultado;
  }

  addCategoria(cat: string) {
    if (!this.categorias.includes(cat)) {
      this.categorias.push(cat);
      localStorage.setItem(this.categoriasKey, JSON.stringify(this.categorias));
      this.categoriaIds[cat] = this.generarIdCategoria();
      this.guardarCategoriaIds();
      this.categoriaSubject.next([...this.categorias]);

      // Crear categoría vacía en todos los registros
      const registros = this.getRegistros();
      registros.forEach(r => {
        if (!r.valores[cat]) r.valores[cat] = {};
      });
      this.actualizarRegistros(registros);
    }
  }


  removeCategoria(cat: string) {
    this.categorias = this.categorias.filter(c => c !== cat);
    localStorage.setItem(this.categoriasKey, JSON.stringify(this.categorias));
    delete this.categoriaIds[cat];
    this.guardarCategoriaIds();
    this.categoriaSubject.next([...this.categorias]);

    // Los registros mensuales ya almacenados NO se modifican: la categoría solo deja de
    // ofrecerse para nuevas entradas y su histórico se conserva. Si se vuelve a crear una
    // categoría con el mismo nombre, recupera sus datos.
  }

  // -------------------------
  // Subcategorías API pública
  // -------------------------
  getMapaSubcategorias(): { [categoria: string]: string[] } {
    return JSON.parse(JSON.stringify(this.subcategoriasMap));
  }

  getSubcategorias(categoria: string): string[] {
    return (this.subcategoriasMap[categoria] || []).slice();
  }

  addSubcategoria(categoria: string, subcat: string) {
    if (!categoria || !subcat) return;
    if (!this.subcategoriasMap[categoria]) this.subcategoriasMap[categoria] = [];
    if (!this.subcategoriasMap[categoria].includes(subcat)) {
      this.subcategoriasMap[categoria].push(subcat);
      this.saveSubcategorias();
    }
  }

  removeSubcategoria(categoria: string, subcat: string) {
    if (!this.subcategoriasMap[categoria]) return;
    this.subcategoriasMap[categoria] = this.subcategoriasMap[categoria].filter(s => s !== subcat);
    this.saveSubcategorias();
  }

  /** Reordena las subcategorías de una categoría (no añade ni elimina ninguna). */
  ordenarSubcategorias(categoria: string, subs: string[]) {
    const actuales = this.subcategoriasMap[categoria];
    if (!actuales) return;
    const ordenadas = subs.filter(s => actuales.includes(s));
    const resto = actuales.filter(s => !ordenadas.includes(s));
    this.subcategoriasMap[categoria] = [...ordenadas, ...resto];
    this.saveSubcategorias();
  }

  /** Nº de meses con dato registrado para cada subcategoría de una categoría. */
  contarMesesPorSubcategoria(categoria: string): { [subcategoria: string]: number } {
    const cuenta: { [subcategoria: string]: number } = {};
    for (const r of this.getRegistros()) {
      for (const sub of Object.keys(r.valores?.[categoria] || {})) {
        cuenta[sub] = (cuenta[sub] || 0) + 1;
      }
    }
    return cuenta;
  }

  ordenarCategorias(cats: string[]) {
    this.categorias = [...cats];
    localStorage.setItem(this.categoriasKey, JSON.stringify(this.categorias));
    this.categoriaSubject.next([...this.categorias]);
  }

  private cargarCategoriaIds() {
    try {
      const raw = localStorage.getItem(this.categoriaIdsKey);
      const parsed = raw ? JSON.parse(raw) : {};
      this.categoriaIds = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      this.categoriaIds = {};
    }

    // Sincronizar: id para cada categoría existente y limpieza de ids huérfanos
    const sincronizados: { [nombre: string]: string } = {};
    const usados = new Set<string>();
    this.categorias.forEach(nombre => {
      let id = this.categoriaIds[nombre];
      if (typeof id !== 'string' || !id || usados.has(id)) id = this.generarIdCategoria();
      usados.add(id);
      sincronizados[nombre] = id;
    });

    const cambio = JSON.stringify(sincronizados) !== JSON.stringify(this.categoriaIds);
    this.categoriaIds = sincronizados;
    if (cambio) this.guardarCategoriaIds();
  }

  private guardarCategoriaIds() {
    try {
      localStorage.setItem(this.categoriaIdsKey, JSON.stringify(this.categoriaIds));
    } catch (e) { console.error('No se pudieron guardar los ids de categoría', e); }
  }

  private generarIdCategoria(): string {
    const c: Crypto | undefined = (globalThis as any).crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    return 'cat-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  private saveSubcategorias() {
    try {
      localStorage.setItem(this.LS_SUBS, JSON.stringify(this.subcategoriasMap));
    } catch (e) { console.error('No se pudo guardar subcategorias', e); }
  }

  // -------------------------
  // Migración automática
  // -------------------------
  /**
   * Convierte registros antiguos (valores: {categoria: number}) al nuevo formato:
   * valores: { categoria: { 'General': number } }
   */
  private migrarRegistrosSiNecesario(raw: any[]): RegistroMensual[] {
    if (!Array.isArray(raw)) return [];

    const converted: RegistroMensual[] = raw.map(r => {
      // si el registro ya tiene la estructura nueva, se conserva
      if (r && r.valores && typeof r.valores === 'object') {
        // Detectar si es viejo: valores[categoria] es number
        const anyVals = Object.values(r.valores);
        const primer = anyVals.length ? anyVals[0] : undefined;
        if (typeof primer === 'number') {
          // formato antiguo -> convertir
          const nuevoVals: any = {};
          Object.keys(r.valores).forEach((cat: string) => {
            nuevoVals[cat] = { 'General': r.valores[cat] };
            // añadir subcategoría 'General' al mapa (si no existe)
            if (!this.subcategoriasMap[cat]) this.subcategoriasMap[cat] = [];
            if (!this.subcategoriasMap[cat].includes('General')) this.subcategoriasMap[cat].push('General');
          });
          return { mes: r.mes, valores: nuevoVals };
        } else {
          // ya parece el formato nuevo
          // solo si no había catálogo guardado se recogen las subcategorías del histórico
          if (!this.catalogoSubsPersistido) Object.keys(r.valores).forEach(cat => {
            const subs = Object.keys(r.valores[cat] || {});
            if (!this.subcategoriasMap[cat]) this.subcategoriasMap[cat] = [];
            subs.forEach(s => {
              if (!this.subcategoriasMap[cat].includes(s)) this.subcategoriasMap[cat].push(s);
            });
          });
          return r as RegistroMensual;
        }
      } else {
        return { mes: r?.mes || '', valores: {} };
      }
    }).map(r => this.sanearFlujos(r));

    // Guardar mapa actualizado (por si añadimos 'General' u otras)
    this.saveSubcategorias();

    // opcional: sobrescribir localStorage con el formato migrado
    try {
      localStorage.setItem(this.LS_KEY, JSON.stringify(converted));
    } catch (e) { /* noop */ }

    return converted;
  }
  /**
   * `flujoNeto` solo puede ser un número finito: cualquier otra cosa (`null`, texto, NaN…) se
   * interpreta como «sin dato» y se quita la clave. Nunca se inventa un 0.
   */
  private sanearFlujos(r: RegistroMensual): RegistroMensual {
    Object.values(r?.valores ?? {}).forEach(subs =>
      Object.values(subs ?? {}).forEach((e: any) => {
        if (e && typeof e === 'object' && 'flujoNeto' in e
          && !(typeof e.flujoNeto === 'number' && Number.isFinite(e.flujoNeto))) {
          delete e.flujoNeto;
        }
      }));
    return r;
  }

  // --------------------------------------------------------------------
  // RESET TOTAL DEL SISTEMA 
  // --------------------------------------------------------------------
  resetearTodo() {

    // 1. Vaciar localStorage
    localStorage.removeItem(this.LS_KEY);
    localStorage.removeItem(this.LS_SUBS);
    localStorage.removeItem(this.categoriasKey);
    localStorage.removeItem(this.categoriaIdsKey);
    this.categoriaIds = {};

    // 2. Restaurar categorías por defecto
    this.categorias = [];
    this.categoriaSubject.next([...this.categorias]);

    // 3. Restaurar mapa de subcategorías por defecto
    this.subcategoriasMap = {
      Acciones: [],
      Fondos: [],
      Inmuebles: [],
      Liquidez: [],
      Cripto: []
    };

    // Guardar subcategorías base
    this.saveSubcategorias();

    // 4. Emitir lista de registros vacía
    this.registrosSubject.next([]);

    console.warn("⚠️ TODO EL SISTEMA HA SIDO RESETEADO");
  }

}
