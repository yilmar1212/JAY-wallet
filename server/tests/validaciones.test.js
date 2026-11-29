// Pruebas unitarias de las validaciones compartidas
import { describe, test, expect } from '@jest/globals';
import { dineroValido, tasaValida, fechaValida, idValido, limpiar } from '../utils/validaciones.js';

describe('validaciones', () => {
  test('dineroValido acepta positivos y redondea a 2 decimales', () => {
    expect(dineroValido('250000')).toBe(250000);
    expect(dineroValido(10.456)).toBe(10.46);
    expect(dineroValido(0)).toBeNull();
    expect(dineroValido(-1)).toBeNull();
    expect(dineroValido('abc')).toBeNull();
  });

  test('tasaValida: vacío es 0 %, fuera de 0-100 es inválido', () => {
    expect(tasaValida('')).toBe(0);
    expect(tasaValida('5')).toBe(5);
    expect(tasaValida(101)).toBeNull();
    expect(tasaValida(-1)).toBeNull();
  });

  test('fechaValida rechaza fechas que no existen', () => {
    expect(fechaValida('2026-11-28')).toBe(true);
    expect(fechaValida('2026-02-30')).toBe(false);
    expect(fechaValida('28/11/2026')).toBe(false);
    expect(fechaValida(undefined)).toBe(false);
  });

  test('idValido solo acepta enteros positivos', () => {
    expect(idValido('3')).toBe(3);
    expect(idValido('3.5')).toBeNull();
    expect(idValido('1 OR 1=1')).toBeNull();
  });

  test('limpiar convierte textos vacíos en null', () => {
    expect(limpiar('  ')).toBeNull();
    expect(limpiar('  Ana ')).toBe('Ana');
  });
});
