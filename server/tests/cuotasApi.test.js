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

  test('solo_capital: el interés acumulado va en la última cuota y se refleja en el total y la ganancia', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await simular({
      monto: 900000, tasa_interes: 5, tipo_cuota: 'solo_capital', frecuencia: 'mensual',
      numero_cuotas: 3, fecha_inicio: '2026-12-01',
    });
    expect(res.status).toBe(200);
    expect(res.body.cuotas.map((c) => c.valor_cuota)).toEqual([300000, 300000, 390000]);
    expect(res.body.cuotas.map((c) => c.interes)).toEqual([0, 0, 90000]);
    expect(res.body.resumen).toEqual({
      monto: 900000, total_a_pagar: 990000, total_interes: 90000, fecha_vencimiento: '2027-03-01',
    });
  });

  test('solo_capital al crear el préstamo: las cuotas guardadas llevan el interés en la última', async () => {
    reiniciarBd((sql, params) => {
      if (sql.includes('SELECT id, telefono, direccion FROM deudores')) {
        return { rows: [{ id: 8, telefono: '3005551234', direccion: 'Calle 1' }], rowCount: 1 };
      }
      if (sql.includes('FROM deudores')) return { rows: [{}], rowCount: 1 };
      if (sql.includes('INSERT INTO prestamos')) return { rows: [{ id: 1, monto: params[3] }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const res = await request(app).post('/api/prestamos').set('Authorization', tokenDePrueba()).send({
      deudor_id: 7, codeudor_id: 8, monto: 800000, tasa_interes: 10, tipo_cuota: 'solo_capital',
      frecuencia: 'mensual', numero_cuotas: 1, fecha_inicio: '2026-12-01',
    });
    expect(res.status).toBe(201);
    expect(res.body.prestamo.cuotas).toEqual([expect.objectContaining({ valor_cuota: 880000, interes: 80000, capital: 800000 })]);
  });

  test('pago único: simula una cuota con el interés de los días y lo refleja en el total y la ganancia', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await simular({ monto: 800000, tasa_interes: 10, fecha_inicio: '2026-12-03', fecha_vencimiento: '2027-01-02' });
    expect(res.status).toBe(200);
    expect(res.body.cuotas).toEqual([{
      numero: 1, fecha_vencimiento: '2027-01-02', valor_cuota: 880000, interes: 80000, capital: 800000, saldo_capital_despues: 0,
    }]);
    expect(res.body.resumen).toEqual({
      monto: 800000, total_a_pagar: 880000, total_interes: 80000, fecha_vencimiento: '2027-01-02', dias: 30,
    });
    expect(seEjecuto('')).toBe(false);
  });

  test('pago único con tasa 0: el total es solo el monto', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await simular({ monto: 800000, tasa_interes: 0, fecha_inicio: '2026-12-03', fecha_vencimiento: '2027-01-02' });
    expect(res.body.resumen.total_a_pagar).toBe(800000);
    expect(res.body.resumen.total_interes).toBe(0);
  });

  test('pago único con vencimiento el mismo día -> 400', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await simular({ monto: 800000, tasa_interes: 10, fecha_inicio: '2026-12-03', fecha_vencimiento: '2026-12-03' });
    expect(res.status).toBe(400);
  });

  test('interes_adicional se suma a la primera cuota (interés vencido de "Cambiar plan")', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await simular({
      monto: 300000, tasa_interes: 0, tipo_cuota: 'solo_capital', frecuencia: 'mensual',
      numero_cuotas: 3, fecha_inicio: '2026-12-01', interes_adicional: 6000,
    });
    expect(res.status).toBe(200);
    expect(res.body.cuotas.map((c) => c.valor_cuota)).toEqual([106000, 100000, 100000]);
    expect(res.body.cuotas[0].interes).toBe(6000);
    expect(res.body.resumen.total_a_pagar).toBe(306000);
    expect(res.body.resumen.total_interes).toBe(6000);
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
