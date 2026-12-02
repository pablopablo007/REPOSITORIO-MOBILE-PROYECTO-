import { describe, expect, it } from '@jest/globals';
import { describirVencimiento, diasHastaVencimiento } from '../vencimiento';
import { opcionesDePeriodo, periodoActual } from '../periodos';

// Fecha fija para que los resultados no dependan del día en que se ejecuten.
const HOY = new Date(2026, 11, 2, 10, 30); // 2 de diciembre de 2026, 10:30

describe('vencimiento de actividades', () => {
  it('cuenta días de calendario, sin importar la hora', () => {
    expect(diasHastaVencimiento(new Date(2026, 11, 2, 23, 59).toISOString(), HOY)).toBe(0);
    expect(diasHastaVencimiento(new Date(2026, 11, 3, 0, 1).toISOString(), HOY)).toBe(1);
  });

  it('una actividad vencida dice "Vencida hace N días", nunca días negativos', () => {
    const v = describirVencimiento(new Date(2026, 7, 10).toISOString(), HOY);
    expect(v.nivel).toBe('vencida');
    expect(v.texto).toBe('Vencida hace 114 días');
    expect(v.texto).not.toContain('-');
  });

  it('usa singular con un día de atraso', () => {
    expect(describirVencimiento(new Date(2026, 11, 1).toISOString(), HOY).texto).toBe('Vencida hace 1 día');
  });

  it('distingue hoy, mañana, urgente, próxima y holgada', () => {
    const en = (dias: number) => describirVencimiento(new Date(2026, 11, 2 + dias).toISOString(), HOY);
    expect(en(0).texto).toBe('Vence hoy');
    expect(en(1).texto).toBe('Vence mañana');
    expect(en(3).nivel).toBe('urgente');
    expect(en(5).nivel).toBe('proxima');
    expect(en(10)).toMatchObject({ nivel: 'holgada', texto: 'Vence en 10 días' });
  });
});

describe('períodos académicos', () => {
  it('en diciembre el período actual es el Ciclo 2 del año en curso', () => {
    expect(periodoActual(HOY)).toBe('Ciclo 2 · 2026');
    expect(periodoActual(new Date(2026, 2, 15))).toBe('Ciclo 1 · 2026');
  });

  it('ofrece el año en curso y los dos anteriores, sin ciclos futuros', () => {
    const enMarzo = opcionesDePeriodo(new Date(2026, 2, 15)).map(o => o.value);
    expect(enMarzo[0]).toBe('Ciclo 1 · 2026');
    expect(enMarzo).not.toContain('Ciclo 2 · 2026');
    expect(enMarzo[enMarzo.length - 1]).toBe('Ciclo 1 · 2024');

    const enDiciembre = opcionesDePeriodo(HOY).map(o => o.value);
    expect(enDiciembre.slice(0, 2)).toEqual(['Ciclo 2 · 2026', 'Ciclo 1 · 2026']);
    expect(enDiciembre).toHaveLength(6);
  });
});
