// Rutas de cuotas: simular el plan y consultar las cuotas de un préstamo
import { describe, test, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

describe('POST /api/prestamos/simular-cuotas', () => {
  const simular = (datos) =>
    request(app).post('/api/prestamos/simular-cuotas').set('Authorization', tokenDePrueba()).send(datos);

  test('devuelve el plan y el resumen sin tocar la base de datos', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await simular({
      monto: 1000000, tasa_interes: 5, tipo_cuota: 'solo_interes', frecuencia: 'mensual',
      numero_cuotas: 3, fecha_inicio: '2026-12-01',
    });
    expect(res.status).toBe(200);
    expect(res.body.cuotas.map((c) => c.valor_cuota)).toEqual([50000, 50000, 1050000]);
    expect(res.body.resumen).toEqual({
      monto: 1000000, total_a_pagar: 1150000, total_interes: 150000, fecha_vencimiento: '2027-03-01',
    });
    expect(seEjecuto('')).toBe(false);
  });

  test('datos inválidos -> 400 con mensaje en español', async () => {
    const res = await simular({ monto: 1000, numero_cuotas: 3, frecuencia: 'anual' });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toMatch(/Frecuencia no válida/);
  });

  test('sin token -> 401', async () => {
    const res = await request(app).post('/api/prestamos/simular-cuotas').send({ monto: 1000 });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/prestamos/:id/cuotas', () => {
  const pedir = () => request(app).get('/api/prestamos/1/cuotas').set('Authorization', tokenDePrueba());

  test('responde 404 si el préstamo no es del usuario', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await pedir();
    expect(res.status).toBe(404);
    expect(seEjecuto('FROM cuotas')).toBe(false);
  });

  test('devuelve las cuotas con números y su estado calculado', async () => {
    reiniciarBd((sql) => {
      if (sql.includes('v_prestamos_saldo')) return { rows: [{ id: 1, estado: 'activo' }], rowCount: 1 };
      if (sql.includes('FROM cuotas')) {
        return {
          rows: [
            { id: 1, numero: 1, fecha_vencimiento: '2020-01-01', valor_cuota: '50000.00', interes: '0.00', capital: '50000.00', saldo_capital_despues: '100000.00', valor_pagado: '50000.00' },
            { id: 2, numero: 2, fecha_vencimiento: '2020-02-01', valor_cuota: '50000.00', interes: '0.00', capital: '50000.00', saldo_capital_despues: '50000.00', valor_pagado: '20000.00' },
            { id: 3, numero: 3, fecha_vencimiento: '2999-03-01', valor_cuota: '50000.00', interes: '0.00', capital: '50000.00', saldo_capital_despues: '0.00', valor_pagado: '0.00' },
          ],
          rowCount: 3,
        };
      }
      return { rows: [], rowCount: 0 };
    });
    const res = await pedir();
    expect(res.status).toBe(200);
    expect(res.body.cuotas.map((c) => c.estado)).toEqual(['pagada', 'vencida', 'pendiente']);
    expect(res.body.cuotas[1]).toMatchObject({ valor_cuota: 50000, valor_pagado: 20000, saldo: 30000 });
  });
});
