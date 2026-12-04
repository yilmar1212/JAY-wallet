// Pedidos del profesor: recaudo del día y ganancia de los préstamos
import { describe, test, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto, bd } from './ayudas.js';
import { resumirRecaudo } from '../utils/recaudo.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

// Filas como las devuelve pg (NUMERIC llega como texto)
const POR_COBRAR = [
  { cuota_id: 1, numero: 2, fecha_vencimiento: '2026-12-01', valor_cuota: '50000.00', valor_pagado: '20000.00', pendiente: '30000.00', prestamo_id: 1, deudor_id: 7, nombre: 'Ana', telefono: '3001234567' },
  { cuota_id: 2, numero: 1, fecha_vencimiento: '2026-12-04', valor_cuota: '94560.00', valor_pagado: '0.00', pendiente: '94560.00', prestamo_id: 2, deudor_id: 8, nombre: 'Luis', telefono: null },
  { cuota_id: 3, numero: 3, fecha_vencimiento: '2026-12-04', valor_cuota: '50000.00', valor_pagado: '0.00', pendiente: '50000.00', prestamo_id: 1, deudor_id: 7, nombre: 'Ana', telefono: '3001234567' },
];
const COBRADO = [
  { id: 5, monto: '40000.50', fecha: '2026-12-04', prestamo_id: 3, deudor_id: 9, nombre: 'Rosa' },
  { id: 6, monto: '10000.00', fecha: '2026-12-04', prestamo_id: 1, deudor_id: 7, nombre: 'Ana' },
];
const PROGRAMADO = { cuotas: 3, total: '184560.00' };

describe('resumirRecaudo', () => {
  const r = resumirRecaudo({ porCobrar: POR_COBRAR, cobrado: COBRADO, programado: PROGRAMADO }, '2026-12-04');

  test('separa las cuotas del día de las atrasadas y suma lo que falta de cada una', () => {
    expect(r.resumen).toMatchObject({
      cuotas_del_dia: 2, total_del_dia: 144560,
      cuotas_atrasadas: 1, total_atrasado: 30000,
      total_por_cobrar: 174560, deudores_por_cobrar: 2,
    });
    expect(r.por_cobrar.map((c) => c.atrasada)).toEqual([true, false, false]);
    expect(r.por_cobrar[0].pendiente).toBe(30000);
  });

  test('suma lo cobrado en el día (con centavos exactos) y lo programado', () => {
    expect(r.resumen.abonos_recibidos).toBe(2);
    expect(r.resumen.total_cobrado).toBe(50000.5);
    expect(r.resumen.programado_del_dia).toEqual({ cuotas: 3, total: 184560 });
  });

  test('un día sin cobros da todo en 0', () => {
    expect(resumirRecaudo({}, '2026-12-04').resumen).toEqual({
      programado_del_dia: { cuotas: 0, total: 0 },
      cuotas_del_dia: 0, total_del_dia: 0, cuotas_atrasadas: 0, total_atrasado: 0,
      total_por_cobrar: 0, deudores_por_cobrar: 0, abonos_recibidos: 0, total_cobrado: 0,
    });
  });
});

describe('GET /api/recaudo', () => {
  const pedir = (query = '') => request(app).get(`/api/recaudo${query}`).set('Authorization', tokenDePrueba());

  const conDatos = () => reiniciarBd((sql) => {
    if (sql.includes('FROM abonos')) return { rows: COBRADO, rowCount: COBRADO.length };
    if (sql.includes('COUNT(*)')) return { rows: [PROGRAMADO], rowCount: 1 };
    if (sql.includes('FROM cuotas')) return { rows: POR_COBRAR, rowCount: POR_COBRAR.length };
    return { rows: [], rowCount: 0 };
  });

  test('devuelve el recaudo de la fecha pedida, solo del usuario autenticado', async () => {
    conDatos();
    const res = await pedir('?fecha=2026-12-04');
    expect(res.status).toBe(200);
    expect(res.body.fecha).toBe('2026-12-04');
    expect(res.body.resumen.total_por_cobrar).toBe(174560);
    expect(res.body.por_cobrar[0].telefono).toBe('3001234567');
    // las tres consultas filtran por el usuario del token y la fecha
    expect(bd.consultas).toHaveLength(3);
    expect(bd.consultas.every((c) => c.params[0] === 1 && c.params[1] === '2026-12-04')).toBe(true);
  });

  test('sin fecha usa la de hoy', async () => {
    conDatos();
    const res = await pedir();
    expect(res.status).toBe(200);
    expect(res.body.fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test('fecha inválida -> 400 y no consulta la base de datos', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await pedir('?fecha=2026-02-30');
    expect(res.status).toBe(400);
    expect(seEjecuto('')).toBe(false);
  });

  test('sin token -> 401', async () => {
    const res = await request(app).get('/api/recaudo');
    expect(res.status).toBe(401);
  });
});

describe('Ganancia en /api/estadisticas', () => {
  test('devuelve la ganancia esperada, cobrada y por cobrar', async () => {
    reiniciarBd((sql) => {
      if (sql.includes('v_prestamos_saldo')) {
        return {
          rows: [{
            me_deben: '500000', capital_prestado: '400000', activos: 2, por_vencer: 1, en_mora: 1, pagados: 0,
            deudores_activos: 2, total_recuperado: '120000', ganancia_esperada: '134720.00', ganancia_cobrada: '20000.50',
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM proveedores')) return { rows: [{ capital: '1000000', proveedores: 1 }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const res = await request(app).get('/api/estadisticas').set('Authorization', tokenDePrueba());
    expect(res.status).toBe(200);
    expect(res.body.estadisticas.ganancia).toEqual({ esperada: 134720, cobrada: 20000.5, por_cobrar: 114719.5 });
    expect(res.body.estadisticas.disponible).toBe(600000);
  });
});
