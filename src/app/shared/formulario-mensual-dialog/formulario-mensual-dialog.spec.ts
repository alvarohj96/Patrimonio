import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { FormularioMensualDialogComponent } from './formulario-mensual-dialog';
import { PatrimonioService } from '../../services/patrimonio.service';

describe('FormularioMensualDialogComponent', () => {
  function crear(preparar: (s: PatrimonioService) => void = () => {}) {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [FormularioMensualDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: { close: () => {} } },
        { provide: MAT_DIALOG_DATA, useValue: {} }
      ]
    });
    const serv = TestBed.inject(PatrimonioService);
    preparar(serv);
    const fixture = TestBed.createComponent(FormularioMensualDialogComponent);
    return { fixture, component: fixture.componentInstance, serv };
  }

  const mesActual = () => {
    const h = new Date();
    return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}`;
  };

  it('should create y arranca en el mes en curso', () => {
    const { component } = crear();
    expect(component).toBeTruthy();
    expect(component.mes).toBe(mesActual());
  });

  it('empieza en la primera categoría con subcategorías pendientes', () => {
    const { component } = crear(s => {
      s.addSubcategoria('Fondos', 'Indexado');
      s.addSubcategoria('Fondos', 'Renta fija');
    });
    expect(component.categoria).toBe('Fondos');
    expect(component.subcategoria).toBe('');
  });

  it('preselecciona la subcategoría si solo queda una pendiente', () => {
    const { component } = crear(s => s.addSubcategoria('Liquidez', 'Cuenta'));
    expect(component.categoria).toBe('Liquidez');
    expect(component.subcategoria).toBe('Cuenta');
  });

  it('cambiarMes mueve el mes seleccionado, también entre años', () => {
    const { component } = crear();
    component.mesSeleccionado = new Date(2026, 0, 1);
    component.cambiarMes(-1);
    expect(component.mes).toBe('2025-12');
    component.cambiarMes(1);
    expect(component.mes).toBe('2026-01');
  });

  describe('importe', () => {
    it('vacío no se puede guardar, pero 0 € sí', () => {
      const { component } = crear(s => s.addSubcategoria('Liquidez', 'Cuenta'));
      expect(component.valor).toBeNull();
      expect(component.puedeGuardar()).toBe(false);

      component.valor = 0;
      expect(component.puedeGuardar()).toBe(true);
    });

    it('no admite importes negativos', () => {
      const { component } = crear(s => s.addSubcategoria('Liquidez', 'Cuenta'));
      component.valor = -5;
      expect(component.puedeGuardar()).toBe(false);
    });

    it('guarda un 0 € y la subcategoría queda marcada como introducida', () => {
      const { component, serv } = crear(s => s.addSubcategoria('Liquidez', 'Cuenta'));
      component.valor = 0;

      component.guardarYAnadirOtro();

      const reg = serv.getRegistros().find(r => r.mes === component.mes)!;
      expect(reg.valores['Liquidez']['Cuenta'].valor).toBe(0);
      expect(component.tieneValor('Liquidez', 'Cuenta')).toBe(true);
    });
  });

  it('calcula la parte neta de un inmueble según el % de propiedad', () => {
    const { component } = crear();
    component.valor = 200000;
    component.deuda = 100000;
    component.porcentajePropiedad = 50;
    expect(component.netoInmueble()).toBe(50000);
  });

  describe('flujo neto', () => {
    const e = (c: ReturnType<typeof crear>, mes: string, cat: string, sub: string) =>
      c.serv.getRegistros().find(r => r.mes === mes)!.valores[cat][sub];

    it('por defecto es «Sin dato» y no guarda ninguna clave de flujo', () => {
      const c = crear(s => s.addSubcategoria('Fondos', 'Indexado'));
      c.component.seleccionarSubcategoria('Indexado');
      expect(c.component.modoFlujo).toBe('sin-dato');

      c.component.valor = 1000;
      c.component.guardarYAnadirOtro();
      expect('flujoNeto' in e(c, c.component.mes, 'Fondos', 'Indexado')).toBe(false);
    });

    it('guarda aportación (+), retirada (−) y «Sin flujo» (0)', () => {
      const c = crear(s => ['A', 'B', 'C'].forEach(n => s.addSubcategoria('Fondos', n)));
      const guardar = (sub: string, modo: any, importe: number | null) => {
        c.component.seleccionarSubcategoria(sub);
        c.component.valor = 100;
        c.component.modoFlujo = modo;
        c.component.importeFlujo = importe;
        c.component.guardarYAnadirOtro();
      };
      guardar('A', 'aportacion', 250);
      guardar('B', 'retirada', 80);
      guardar('C', 'sin-flujo', null);

      expect(e(c, c.component.mes, 'Fondos', 'A').flujoNeto).toBe(250);
      expect(e(c, c.component.mes, 'Fondos', 'B').flujoNeto).toBe(-80);
      expect(e(c, c.component.mes, 'Fondos', 'C').flujoNeto).toBe(0);
    });

    it('aportación o retirada sin importe no se pueden guardar', () => {
      const c = crear(s => s.addSubcategoria('Fondos', 'A'));
      c.component.seleccionarSubcategoria('A');
      c.component.valor = 100;
      c.component.modoFlujo = 'aportacion';
      expect(c.component.puedeGuardar()).toBe(false);
      c.component.importeFlujo = 10;
      expect(c.component.puedeGuardar()).toBe(true);
    });

    it('al editar una entrada con flujo, el formulario lo carga y se conserva al guardar', () => {
      const c = crear(s => {
        s.addSubcategoria('Fondos', 'A');
        s.actualizarRegistros([{ mes: mesActual(), valores: { Fondos: { A: { valor: 100, flujoNeto: -40 } } } }]);
      });
      c.component.seleccionarCategoria('Fondos');
      c.component.seleccionarSubcategoria('A');
      expect(c.component.modoFlujo).toBe('retirada');
      expect(c.component.importeFlujo).toBe(40);

      c.component.valor = 120;
      c.component.guardarYAnadirOtro();
      expect(e(c, mesActual(), 'Fondos', 'A')).toMatchObject({ valor: 120, flujoNeto: -40 });
    });

    it('«Copiar mes anterior» copia los valores pero nunca el flujo', () => {
      const c = crear(s => {
        s.addSubcategoria('Fondos', 'A');
        s.actualizarRegistros([{ mes: '2026-10', valores: { Fondos: { A: { valor: 100, flujoNeto: 500 } } } }]);
      });
      c.component.mesSeleccionado = new Date(2026, 9, 1);
      c.component.cambiarMes(1);
      expect(c.component.mes).toBe('2026-11');
      c.component.alternarCopia();
      c.component.copiarSeleccionados();

      const copiada = e(c, '2026-11', 'Fondos', 'A');
      expect(copiada.valor).toBe(100);
      expect('flujoNeto' in copiada).toBe(false);
      // El mes origen conserva su flujo
      expect(e(c, '2026-10', 'Fondos', 'A').flujoNeto).toBe(500);
    });

    it('sugiere flujo en un alta y en Liquidez, pero solo lo aplica si se acepta', () => {
      const c = crear(s => {
        s.addSubcategoria('Fondos', 'Nuevo');
        s.addSubcategoria('Liquidez', 'Cuenta');
        s.actualizarRegistros([{ mes: '2026-10', valores: { Liquidez: { Cuenta: { valor: 1000 } } } }]);
      });
      c.component.mesSeleccionado = new Date(2026, 10, 1);

      c.component.seleccionarCategoria('Fondos');
      c.component.seleccionarSubcategoria('Nuevo');
      c.component.valor = 3000;
      expect(c.component.sugerenciaPendiente()?.importe).toBe(3000);
      expect(c.component.modoFlujo).toBe('sin-dato');
      c.component.aplicarSugerencia();
      expect(c.component.modoFlujo).toBe('aportacion');
      expect(c.component.importeFlujo).toBe(3000);
      expect(c.component.sugerenciaPendiente()).toBeNull();

      c.component.seleccionarCategoria('Liquidez');
      c.component.seleccionarSubcategoria('Cuenta');
      c.component.valor = 700;
      expect(c.component.sugerenciaPendiente()?.importe).toBe(-300);
      c.component.aplicarSugerencia();
      expect(c.component.modoFlujo).toBe('retirada');
      expect(c.component.importeFlujo).toBe(300);
    });

    it('en un alta de inmueble sugiere el neto (tu parte) como flujo', () => {
      const c = crear(s => s.addSubcategoria('Inmuebles', 'Piso'));
      c.component.seleccionarCategoria('Inmuebles');
      c.component.seleccionarSubcategoria('Piso');
      c.component.valor = 200000;
      c.component.deuda = 160000;
      c.component.porcentajePropiedad = 100;
      expect(c.component.sugerenciaFlujo()?.importe).toBe(40000);
    });
  });
});
