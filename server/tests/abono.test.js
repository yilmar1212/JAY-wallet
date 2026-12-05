// Regla de negocio 1: no permitir abonos mayores al saldo pendiente.
// Ejemplo de PROPUESTA.md: préstamo de $100.000 con $30.000 abonados -> saldo $70.000.
import { describe, test, expect, beforeAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

function prestamoConSaldo(saldo, estado = 'activo') {
  reiniciarBd((sql, params) => {
    if (sql.includes('FOR UPDATE')) return { rows: [{ id: 1, estado, fecha_inicio: '2026-11-01' }], rowCount: 1 };
    if (sql.includes('v_prestamos_saldo')) return { rows: [{ saldo_pendiente: String(saldo) }], rowCount: 1 };
    if (sql.includes('INSERT INTO abonos')) return { rows: [{ id: 9, prestamo_id: params[0], monto: params[1] }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
}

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
