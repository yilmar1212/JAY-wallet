// Pruebas unitarias del cálculo del plan de cuotas (utils/cuotas.js)
import { describe, test, expect } from '@jest/globals';
import { generarCuotas, tasaPorPeriodo, repartirAbono, saldoCuotas, estadoCuota } from '../utils/cuotas.js';

const base = {
  monto: 1000000, tasaMensual: 2, tipoCuota: 'interes_capital',
  frecuencia: 'mensual', numeroCuotas: 12, fechaInicio: '2026-01-15',
};
const sumaCapital = (cuotas) => cuotas.reduce((s, c) => s + c.capital, 0);

describe('generarCuotas · tipos de cuota', () => {
  test('interes_capital mensual: 1.000.000 al 2 % en 12 cuotas (sistema francés)', () => {
    const cuotas = generarCuotas(base);
    expect(cuotas).toHaveLength(12);
    expect(cuotas[0]).toEqual({
      numero: 1, fecha_vencimiento: '2026-02-15', valor_cuota: 94560,
      interes: 20000, capital: 74560, saldo_capital_despues: 925440,
    });
    expect(cuotas[11].valor_cuota).toBe(94555);
    expect(cuotas[11].saldo_capital_despues).toBe(0);
    expect(sumaCapital(cuotas)).toBe(1000000);
  });

  test('solo_interes mensual: 1.000.000 al 5 % en 3 cuotas -> 50.000, 50.000 y 1.050.000', () => {
    const cuotas = generarCuotas({ ...base, tasaMensual: 5, tipoCuota: 'solo_interes', numeroCuotas: 3 });
    expect(cuotas.map((c) => c.valor_cuota)).toEqual([50000, 50000, 1050000]);
    expect(cuotas.map((c) => c.capital)).toEqual([0, 0, 1000000]);
    expect(cuotas[2].saldo_capital_despues).toBe(0);
  });

  test('solo_capital: 800.000 al 10 % mensual en 1 cuota -> 880.000 (capital 800.000 + interés 80.000)', () => {
    const cuotas = generarCuotas({ ...base, monto: 800000, tasaMensual: 10, tipoCuota: 'solo_capital', numeroCuotas: 1 });
    expect(cuotas).toEqual([{
      numero: 1, fecha_vencimiento: '2026-02-15', valor_cuota: 880000,
      interes: 80000, capital: 800000, saldo_capital_despues: 0,
    }]);
  });

  test('solo_capital: 900.000 al 5 % en 3 cuotas -> 300.000, 300.000 y 390.000 (interés al final)', () => {
    const cuotas = generarCuotas({ ...base, monto: 900000, tasaMensual: 5, tipoCuota: 'solo_capital', numeroCuotas: 3 });
    expect(cuotas.map((c) => c.valor_cuota)).toEqual([300000, 300000, 390000]);
    expect(cuotas.map((c) => c.capital)).toEqual([300000, 300000, 300000]);
    // Interés sobre el saldo al inicio de cada periodo (45.000 + 30.000 + 15.000), todo en la última cuota
    expect(cuotas.map((c) => c.interes)).toEqual([0, 0, 90000]);
    expect(cuotas.map((c) => c.saldo_capital_despues)).toEqual([600000, 300000, 0]);
  });

  test('solo_capital con tasa 0: 900.000 en 3 cuotas -> 300.000 cada una, sin interés', () => {
    const cuotas = generarCuotas({ ...base, monto: 900000, tasaMensual: 0, tipoCuota: 'solo_capital', numeroCuotas: 3 });
    expect(cuotas.map((c) => c.valor_cuota)).toEqual([300000, 300000, 300000]);
    expect(cuotas.every((c) => c.interes === 0)).toBe(true);
  });

  test('solo_capital: redondeo a pesos con ajuste del capital en la última y tasa por periodo', () => {
    // 1.000.000 al 3 % mensual, quincenal (1,5 % por periodo), 3 cuotas: capital 333.333 + 333.333 + 333.334
    const cuotas = generarCuotas({
      ...base, monto: 1000000, tasaMensual: 3, tipoCuota: 'solo_capital', frecuencia: 'quincenal', numeroCuotas: 3,
    });
    expect(cuotas.map((c) => c.capital)).toEqual([333333, 333333, 333334]);
    // 15.000 + 10.000,005 + 5.000,01 = 30.000,015 -> 30.000
    expect(cuotas.map((c) => c.interes)).toEqual([0, 0, 30000]);
    expect(cuotas[2].valor_cuota).toBe(363334);
    expect(sumaCapital(cuotas)).toBe(1000000);
  });

  test('tasa 0 con interes_capital: 300.000 en 3 cuotas de 100.000', () => {
    const cuotas = generarCuotas({ ...base, monto: 300000, tasaMensual: 0, numeroCuotas: 3 });
    expect(cuotas.map((c) => c.valor_cuota)).toEqual([100000, 100000, 100000]);
    expect(cuotas.every((c) => c.interes === 0)).toBe(true);
  });
});

describe('generarCuotas · fechas', () => {
  test('mensual desde el 31 de enero: usa el último día de los meses cortos', () => {
    const cuotas = generarCuotas({ ...base, numeroCuotas: 3, fechaInicio: '2026-01-31' });
    expect(cuotas.map((c) => c.fecha_vencimiento)).toEqual(['2026-02-28', '2026-03-31', '2026-04-30']);
  });

  test.each([
    ['semanal', '2026-12-08'],
    ['quincenal', '2026-12-16'],
    ['diaria', '2026-12-02'],
  ])('%s desde 2026-12-01 -> primera cuota %s', (frecuencia, primera) => {
    const cuotas = generarCuotas({ ...base, frecuencia, numeroCuotas: 2, fechaInicio: '2026-12-01' });
    expect(cuotas[0].fecha_vencimiento).toBe(primera);
  });
});

describe('tasaPorPeriodo', () => {
  test('convierte la tasa mensual a la del periodo', () => {
    expect(tasaPorPeriodo(2, 'quincenal')).toBe(1);
    expect(tasaPorPeriodo(3, 'diaria')).toBe(0.1);
    expect(tasaPorPeriodo(2, 'mensual')).toBe(2);
  });
});

describe('generarCuotas · entradas inválidas', () => {
  test.each([
    ['monto 0', { monto: 0 }],
    ['0 cuotas', { numeroCuotas: 0 }],
    ["frecuencia 'anual'", { frecuencia: 'anual' }],
    ['tipo de cuota desconocido', { tipoCuota: 'otro' }],
  ])('%s lanza error', (_, cambio) => {
    expect(() => generarCuotas({ ...base, ...cambio })).toThrow(Error);
  });
});

describe('repartirAbono y saldoCuotas', () => {
  const cuotas = [
    { id: 3, numero: 3, valor_cuota: '100.00', valor_pagado: '0.00' },
    { id: 1, numero: 1, valor_cuota: '100.00', valor_pagado: '100.00' },
    { id: 2, numero: 2, valor_cuota: '100.00', valor_pagado: '40.50' },
  ];

  test('saldoCuotas suma lo que falta (con centavos exactos)', () => {
    expect(saldoCuotas(cuotas)).toBe(159.5);
  });

  test('reparte de la cuota más antigua a la más nueva, saltando las pagadas', () => {
    expect(repartirAbono(cuotas, 80)).toEqual([
      { id: 2, numero: 2, aplicado: 59.5 },
      { id: 3, numero: 3, aplicado: 20.5 },
    ]);
  });

  test('lanza error si el abono supera el saldo', () => {
    expect(() => repartirAbono(cuotas, 159.51)).toThrow(/excede/);
  });
});

describe('estadoCuota', () => {
  const hoy = '2026-12-04';
  const cuota = (valor_pagado, fecha_vencimiento) => ({ valor_cuota: '1000.00', valor_pagado, fecha_vencimiento });

  test.each([
    ['pagada', cuota('1000.00', '2026-01-01')],
    ['vencida', cuota('0.00', '2026-12-03')],
    ['vencida', cuota('500.00', '2026-12-03')],
    ['parcial', cuota('500.00', '2026-12-04')],
    ['pendiente', cuota('0.00', '2026-12-04')],
  ])('%s', (estado, c) => {
    expect(estadoCuota(c, hoy)).toBe(estado);
  });
});
