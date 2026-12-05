// Regla de negocio 2: la fecha de vencimiento debe ser estrictamente posterior a la fecha de inicio.
import { describe, test, expect, beforeAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto, bd } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

// El deudor 7 existe y pertenece al usuario; el codeudor 8 tiene teléfono y dirección;
// el INSERT devuelve el préstamo creado
beforeEach(() => {
  reiniciarBd((sql, params) => {
    if (sql.includes('SELECT id, telefono, direccion FROM deudores')) {
      return { rows: [{ id: params[0], telefono: '300 555 1234', direccion: 'Calle 10 # 5-20' }], rowCount: 1 };
    }
    if (sql.includes('FROM deudores')) return { rows: [{}], rowCount: 1 };
    if (sql.includes('INSERT INTO prestamos')) {
      return { rows: [{ id: 1, deudor_id: params[1], monto: params[3], fecha_inicio: params[5], fecha_vencimiento: params[6] }], rowCount: 1 };
    }
    return { rows: [], rowCount: 0 };
  });
});

const crear = (datos) =>
  request(app).post('/api/prestamos').set('Authorization', tokenDePrueba()).send({ deudor_id: 7, codeudor_id: 8, monto: 100000, ...datos });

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

const consulta = (texto) => bd.consultas.find((c) => c.sql.includes(texto));

describe('Préstamo con plan de cuotas', () => {
  test('pago único: 800.000 al 10 % mensual por 30 días -> una cuota de 880.000 (interés 80.000)', async () => {
    const res = await crear({ monto: 800000, tasa_interes: 10, fecha_inicio: '2026-12-03', fecha_vencimiento: '2027-01-02' });
    expect(res.status).toBe(201);
    const [, numeros, fechas, valores, intereses, capitales, saldos] = consulta('INSERT INTO cuotas').params;
    expect(numeros).toEqual([1]);
    expect(fechas).toEqual(['2027-01-02']);
    expect(valores).toEqual([880000]);
    expect(intereses).toEqual([80000]);
    expect(capitales).toEqual([800000]);
    expect(saldos).toEqual([0]);
  });

  test('pago único: el interés es proporcional a los días (15 días al 10 % -> 40.000) y se redondea a pesos', async () => {
    let res = await crear({ monto: 800000, tasa_interes: 10, fecha_inicio: '2026-12-03', fecha_vencimiento: '2026-12-18' });
    expect(consulta('INSERT INTO cuotas').params[4]).toEqual([40000]);
    // 100.000 al 2 % por 7 días = 466,67 -> 467
    reiniciarBd((sql, params) => {
      if (sql.includes('SELECT id, telefono, direccion FROM deudores')) {
        return { rows: [{ id: 8, telefono: '3005551234', direccion: 'Calle 1' }], rowCount: 1 };
      }
      if (sql.includes('FROM deudores')) return { rows: [{}], rowCount: 1 };
      if (sql.includes('INSERT INTO prestamos')) return { rows: [{ id: 1, monto: params[3] }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    res = await crear({ tasa_interes: 2, fecha_inicio: '2026-12-01', fecha_vencimiento: '2026-12-08' });
    expect(res.status).toBe(201);
    expect(consulta('INSERT INTO cuotas').params[3]).toEqual([100467]);
  });

  test('API sin tipo_cuota pero con plan -> usa interes_capital por defecto', async () => {
    const res = await crear({ tasa_interes: 2, fecha_inicio: '2026-01-15', numero_cuotas: 3 });
    expect(res.status).toBe(201);
    expect(consulta('INSERT INTO prestamos').params[8]).toBe('interes_capital');
  });

  test('pago único con tasa 0: guarda una cuota por el monto en la fecha de vencimiento', async () => {
    const res = await crear({ fecha_inicio: '2026-11-12', fecha_vencimiento: '2026-12-12' });
    expect(res.status).toBe(201);
    const [, numeros, fechas, valores] = consulta('INSERT INTO cuotas').params;
    expect(numeros).toEqual([1]);
    expect(fechas).toEqual(['2026-12-12']);
    expect(valores).toEqual([100000]);
    expect(seEjecuto('COMMIT')).toBe(true);
  });

  test('interes_capital mensual: 12 cuotas y el vencimiento es la fecha de la última', async () => {
    const res = await crear({
      monto: 1000000, tasa_interes: 2, fecha_inicio: '2026-01-15',
      tipo_cuota: 'interes_capital', frecuencia: 'mensual', numero_cuotas: '12',
    });
    expect(res.status).toBe(201);
    const insert = consulta('INSERT INTO prestamos').params;
    expect(insert[6]).toBe('2027-01-15');                    // fecha_vencimiento
    expect(insert.slice(8)).toEqual(['interes_capital', 'mensual', 12]);
    const [, numeros, , valores] = consulta('INSERT INTO cuotas').params;
    expect(numeros).toHaveLength(12);
    expect(valores[0]).toBe(94560);
    expect(res.body.prestamo.cuotas).toHaveLength(12);
  });

  test('con plan, ignora la regla de fechas del pago único (no necesita fecha_vencimiento)', async () => {
    const res = await crear({ fecha_inicio: '2026-11-12', numero_cuotas: 2 });
    expect(res.status).toBe(201);
  });

  test.each([
    ['frecuencia no válida', { frecuencia: 'anual' }],
    ['0 cuotas', { numero_cuotas: 0 }],
    ['más de 360 cuotas', { numero_cuotas: 361 }],
    ['tipo de cuota desconocido', { tipo_cuota: 'otro' }],
    ['monto con centavos', { monto: 1000.5, numero_cuotas: 2 }],
  ])('%s -> 400 y no guarda nada', async (_, plan) => {
    const res = await crear({ fecha_inicio: '2026-11-12', numero_cuotas: 3, ...plan });
    expect(res.status).toBe(400);
    expect(seEjecuto('INSERT INTO prestamos')).toBe(false);
    expect(seEjecuto('INSERT INTO cuotas')).toBe(false);
  });
});
