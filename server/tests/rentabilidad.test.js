// Rentabilidad en la pantalla Estadística: porcentajes y ganancia (interés cobrado) por mes
import { describe, test, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, bd } from './ayudas.js';
import {
  porcentaje, ultimosMeses, interesCobradoPorMes, gananciaPorMes, calcularRentabilidad,
} from '../utils/rentabilidad.js';
import { fechaColombia } from '../utils/validaciones.js';

describe('porcentajes de rentabilidad', () => {
  test('ganancia esperada y cobrada sobre el capital colocado; cobrada sobre el capital total', () => {
    expect(calcularRentabilidad({
      capitalColocado: '1000000.00', gananciaEsperada: '150000.00', gananciaCobrada: '45000.00',
      capitalPrestado: 700000, disponible: 800000,
    })).toEqual({
      capital_colocado: 1000000,
      capital_total: 1500000,
      rentabilidad_esperada_pct: 15,
      rentabilidad_cobrada_pct: 4.5,
      rentabilidad_capital_total_pct: 3,
    });
  });

  test('capital colocado 0 -> porcentajes en 0 (sin dividir por cero)', () => {
    const r = calcularRentabilidad({ capitalColocado: 0, gananciaEsperada: 0, gananciaCobrada: 0, capitalPrestado: 0, disponible: 0 });
    expect(r.rentabilidad_esperada_pct).toBe(0);
    expect(r.rentabilidad_cobrada_pct).toBe(0);
    expect(r.rentabilidad_capital_total_pct).toBe(0);
    expect(porcentaje(10, 0)).toBe(0);
  });

  test('sin proveedores el disponible negativo no resta: el capital total es al menos lo prestado', () => {
    const r = calcularRentabilidad({ capitalColocado: 500000, gananciaEsperada: 0, gananciaCobrada: 25000, capitalPrestado: 500000, disponible: -500000 });
    expect(r.capital_total).toBe(500000);
    expect(r.rentabilidad_capital_total_pct).toBe(5);
  });

  test('redondea a 2 decimales', () => {
    expect(porcentaje(1, 3)).toBe(33.33);
  });
});

describe('ultimosMeses', () => {
  test('6 meses hasta el actual, cruzando el año', () => {
    expect(ultimosMeses('2027-02-15', 6)).toEqual(['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
  });
});

describe('interés cobrado por mes', () => {
  // Préstamo 1: dos cuotas de 110.000 (10.000 de interés y 100.000 de capital cada una)
  const cuotas = [
    { prestamo_id: 1, numero: 1, valor_cuota: '110000.00', interes: '10000.00' },
    { prestamo_id: 1, numero: 2, valor_cuota: '110000.00', interes: '10000.00' },
  ];

  test('cada abono cubre primero el interés de su cuota; se suma al mes del abono', () => {
    const abonos = [
      { id: 1, prestamo_id: 1, fecha: '2026-10-05', monto: '4000' },   // 4.000 de interés de la cuota 1
      { id: 2, prestamo_id: 1, fecha: '2026-11-03', monto: '106000' }, // 6.000 interés + 100.000 capital (cuota 1 pagada)
      { id: 3, prestamo_id: 1, fecha: '2026-11-20', monto: '15000' },  // 10.000 interés + 5.000 capital de la cuota 2
    ];
    expect(interesCobradoPorMes(cuotas, abonos)).toEqual({ '2026-10': 4000, '2026-11': 16000 });
  });

  test('el orden es por fecha (y por id el mismo día), aunque lleguen desordenados', () => {
    const abonos = [
      { id: 9, prestamo_id: 1, fecha: '2026-12-01', monto: '10000' },
      { id: 4, prestamo_id: 1, fecha: '2026-11-01', monto: '110000' },
    ];
    // Noviembre paga la cuota 1 completa (10.000 de interés); diciembre cubre el interés de la cuota 2
    expect(interesCobradoPorMes(cuotas, abonos)).toEqual({ '2026-11': 10000, '2026-12': 10000 });
  });

  test('varios préstamos y abonos con centavos', () => {
    const otras = [...cuotas, { prestamo_id: 2, numero: 1, valor_cuota: '50500.50', interes: '500.50' }];
    const abonos = [
      { id: 1, prestamo_id: 2, fecha: '2026-12-02', monto: '300.25' },
      { id: 2, prestamo_id: 1, fecha: '2026-12-03', monto: '5000' },
    ];
    expect(interesCobradoPorMes(otras, abonos)).toEqual({ '2026-12': 5300.25 });
  });

  test('meses sin cobro quedan en 0', () => {
    expect(gananciaPorMes({ '2026-11': 16000 }, ['2026-10', '2026-11', '2026-12'])).toEqual([
      { mes: '2026-10', ganancia: 0 }, { mes: '2026-11', ganancia: 16000 }, { mes: '2026-12', ganancia: 0 },
    ]);
  });
});

describe('GET /api/estadisticas · rentabilidad', () => {
  let app;
  beforeAll(async () => { app = await cargarApp(); });

  test('devuelve los porcentajes y los últimos 6 meses (con 0 en los meses sin cobro)', async () => {
    const meses = ultimosMeses(fechaColombia(), 6);
    reiniciarBd((sql) => {
      if (sql.includes('v_prestamos_saldo')) {
        return {
          rows: [{
            me_deben: '0', capital_prestado: '200000', activos: 1, por_vencer: 1, en_mora: 0, pagados: 1,
            deudores_activos: 1, total_recuperado: '0', ganancia_esperada: '40000', ganancia_cobrada: '10000',
            capital_colocado: '400000',
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM proveedores')) return { rows: [{ capital: '1000000', proveedores: 1 }], rowCount: 1 };
      if (sql.includes('FROM cuotas cu')) {
        return { rows: [{ prestamo_id: 1, numero: 1, valor_cuota: '110000', interes: '10000' }], rowCount: 1 };
      }
      if (sql.includes('FROM abonos a')) {
        return { rows: [{ id: 1, prestamo_id: 1, fecha: `${meses[5]}-02`, monto: '10000' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
    const res = await request(app).get('/api/estadisticas').set('Authorization', tokenDePrueba());
    expect(res.status).toBe(200);
    const r = res.body.estadisticas.rentabilidad;
    expect(r).toMatchObject({
      capital_colocado: 400000, capital_total: 1000000,
      rentabilidad_esperada_pct: 10, rentabilidad_cobrada_pct: 2.5, rentabilidad_capital_total_pct: 1,
    });
    expect(r.ganancia_por_mes.map((m) => m.mes)).toEqual(meses);
    expect(r.ganancia_por_mes.map((m) => m.ganancia)).toEqual([0, 0, 0, 0, 0, 10000]);
    // Las consultas filtran por el usuario del token y por el primer día del mes más antiguo
    expect(bd.consultas.find((c) => c.sql.includes('FROM abonos a')).params).toEqual([1, `${meses[0]}-01`]);
  });

  test('sin préstamos: todo en 0', async () => {
    reiniciarBd((sql) => {
      if (sql.includes('v_prestamos_saldo')) {
        return {
          rows: [{
            me_deben: '0', capital_prestado: '0', activos: 0, por_vencer: 0, en_mora: 0, pagados: 0,
            deudores_activos: 0, total_recuperado: '0', ganancia_esperada: '0', ganancia_cobrada: '0', capital_colocado: '0',
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM proveedores')) return { rows: [{ capital: '0', proveedores: 0 }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const res = await request(app).get('/api/estadisticas').set('Authorization', tokenDePrueba());
    expect(res.status).toBe(200);
    const r = res.body.estadisticas.rentabilidad;
    expect([r.rentabilidad_esperada_pct, r.rentabilidad_cobrada_pct, r.rentabilidad_capital_total_pct]).toEqual([0, 0, 0]);
    expect(r.ganancia_por_mes).toHaveLength(6);
    expect(r.ganancia_por_mes.every((m) => m.ganancia === 0)).toBe(true);
  });
});
