// Regla de negocio 2: la fecha de vencimiento debe ser estrictamente posterior a la fecha de inicio.
import { describe, test, expect, beforeAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

// El deudor 7 existe y pertenece al usuario; el INSERT devuelve el préstamo creado
beforeEach(() => {
  reiniciarBd((sql, params) => {
    if (sql.includes('FROM deudores')) return { rows: [{}], rowCount: 1 };
    if (sql.includes('INSERT INTO prestamos')) {
      return { rows: [{ id: 1, deudor_id: params[1], monto: params[3], fecha_inicio: params[5], fecha_vencimiento: params[6] }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
});

const crear = (datos) =>
  request(app).post('/api/prestamos').set('Authorization', tokenDePrueba()).send({ deudor_id: 7, monto: 100000, ...datos });

describe('Regla 2 · fechas del préstamo', () => {
  test('rechaza un vencimiento anterior a la fecha de inicio (400)', async () => {
    const res = await crear({ fecha_inicio: '2026-11-12', fecha_vencimiento: '2026-11-10' });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe('La fecha de vencimiento no puede ser anterior a la fecha de inicio');
    expect(seEjecuto('INSERT INTO prestamos')).toBe(false);
  });

  test('caso límite: rechaza inicio y vencimiento el mismo día (400)', async () => {
    const res = await crear({ fecha_inicio: '2026-11-12', fecha_vencimiento: '2026-11-12' });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe('La fecha de vencimiento debe ser posterior a la fecha de inicio, no pueden ser el mismo día');
    expect(seEjecuto('INSERT INTO prestamos')).toBe(false);
  });

  test('acepta un vencimiento posterior a la fecha de inicio (201)', async () => {
    const res = await crear({ fecha_inicio: '2026-11-12', fecha_vencimiento: '2026-12-12' });
    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(seEjecuto('INSERT INTO prestamos')).toBe(true);
  });

  test('rechaza una fecha que no existe en el calendario (400)', async () => {
    const res = await crear({ fecha_inicio: '2026-11-12', fecha_vencimiento: '2026-02-30' });
    expect(res.status).toBe(400);
  });
});

describe('Validaciones y seguridad al crear un préstamo', () => {
  test('rechaza un monto de 0 o negativo (400)', async () => {
    const res = await crear({ monto: -5, fecha_inicio: '2026-11-12', fecha_vencimiento: '2026-12-12' });
    expect(res.status).toBe(400);
  });

  test('sin token responde 401 y no consulta la base de datos', async () => {
    const res = await request(app).post('/api/prestamos').send({ deudor_id: 7, monto: 1000 });
    expect(res.status).toBe(401);
    expect(seEjecuto('prestamos')).toBe(false);
  });

  test('con un token falsificado responde 401', async () => {
    const res = await request(app).post('/api/prestamos').set('Authorization', 'Bearer token.falso.123').send({});
    expect(res.status).toBe(401);
  });
});
