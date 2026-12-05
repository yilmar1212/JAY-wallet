// Regla de negocio 1: no permitir abonos mayores al saldo pendiente.
// Ejemplo de PROPUESTA.md: préstamo de $100.000 con $30.000 abonados -> saldo $70.000.
import { describe, test, expect, beforeAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto, bd } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

// cuotas: filas de la tabla cuotas como las devuelve pg (NUMERIC llega como texto)
function prestamoConCuotas(cuotas, estado = 'activo') {
  reiniciarBd((sql, params) => {
    if (sql.includes('FOR UPDATE')) return { rows: [{ id: 1, estado, fecha_inicio: '2026-11-01' }], rowCount: 1 };
    if (sql.includes('FROM cuotas')) return { rows: cuotas, rowCount: cuotas.length };
    if (sql.includes('INSERT INTO abonos')) return { rows: [{ id: 9, prestamo_id: params[0], monto: params[1] }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
}

// Préstamo de $100.000 en una sola cuota, con lo que falta por pagar = saldo
const prestamoConSaldo = (saldo, estado) =>
  prestamoConCuotas([{ id: 11, numero: 1, valor_cuota: '100000.00', valor_pagado: String(100000 - saldo) }], estado);

const consulta = (texto) => bd.consultas.find((c) => c.sql.includes(texto));

const abonar = (monto, fecha = '2026-11-20') =>
  request(app).post('/api/prestamos/1/abonos').set('Authorization', tokenDePrueba()).send({ monto, fecha });

describe('Regla 1 · abonos', () => {
  beforeEach(() => prestamoConSaldo(70000));

  test('rechaza un abono de $80.000 cuando el saldo es $70.000 (400)', async () => {
    const res = await abonar(80000);
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toMatch(/El abono excede el saldo pendiente actual/);
    expect(seEjecuto('INSERT INTO abonos')).toBe(false);
    expect(seEjecuto('ROLLBACK')).toBe(true);
  });

  test('acepta un abono de $70.000 y el préstamo pasa a "pagado" (201)', async () => {
    const res = await abonar(70000);
    expect(res.status).toBe(201);
    expect(res.body.prestamo_pagado).toBe(true);
    expect(seEjecuto("SET estado = 'pagado'")).toBe(true);
    expect(seEjecuto('COMMIT')).toBe(true);
  });

  test('acepta un abono parcial y el préstamo sigue activo (201)', async () => {
    const res = await abonar(20000);
    expect(res.status).toBe(201);
    expect(res.body.prestamo_pagado).toBe(false);
    expect(seEjecuto("SET estado = 'pagado'")).toBe(false);
  });

  test('rechaza un abono de $0 (400)', async () => {
    const res = await abonar(0);
    expect(res.status).toBe(400);
  });

  test('rechaza abonos a un préstamo que ya está pagado (400)', async () => {
    prestamoConSaldo(0, 'pagado');
    const res = await abonar(1000);
    expect(res.status).toBe(400);
    expect(seEjecuto('INSERT INTO abonos')).toBe(false);
  });

  test('rechaza un abono con fecha anterior al préstamo (400)', async () => {
    const res = await abonar(1000, '2026-10-01');
    expect(res.status).toBe(400);
  });
});

describe('Abonos repartidos entre cuotas', () => {
  // 3 cuotas de $50.000: la 1 pagada, la 2 con $10.000 abonados, la 3 sin pagar -> saldo $90.000
  beforeEach(() => prestamoConCuotas([
    { id: 11, numero: 1, valor_cuota: '50000.00', valor_pagado: '50000.00' },
    { id: 12, numero: 2, valor_cuota: '50000.00', valor_pagado: '10000.00' },
    { id: 13, numero: 3, valor_cuota: '50000.00', valor_pagado: '0.00' },
  ]));

  test('un abono de $60.000 completa la cuota 2 y abona $20.000 a la 3', async () => {
    const res = await abonar(60000);
    expect(res.status).toBe(201);
    expect(res.body.cuotas_abonadas).toEqual([{ numero: 2, aplicado: 40000 }, { numero: 3, aplicado: 20000 }]);
    expect(consulta('UPDATE cuotas').params).toEqual([[12, 13], [40000, 20000]]);
    expect(res.body.prestamo_pagado).toBe(false);
  });

  test('el saldo incluye todas las cuotas: $90.000 deja el préstamo pagado', async () => {
    const res = await abonar(90000);
    expect(res.status).toBe(201);
    expect(res.body.prestamo_pagado).toBe(true);
  });

  test('rechaza $90.001 (supera lo que falta de las cuotas)', async () => {
    const res = await abonar(90001);
    expect(res.status).toBe(400);
    expect(seEjecuto('UPDATE cuotas')).toBe(false);
  });
});
