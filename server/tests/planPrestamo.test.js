// Cambiar el plan de pago (PUT /api/prestamos/:id/plan) y editar un préstamo sin abonos (PUT /api/prestamos/:id)
import { describe, test, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto, bd } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

const PRESTAMO = {
  id: 5, deudor_id: 7, codeudor_id: 8, monto: '300000.00', tasa_interes: '2.00', fecha_inicio: '2026-11-01',
  fecha_vencimiento: '2027-02-01', estado: 'activo', tipo_cuota: 'interes_capital', frecuencia: 'mensual',
  numero_cuotas: 3, notas: null,
};
// Por defecto las cuotas vencen en el futuro (2030), así las pruebas no dependen de la fecha de hoy.
// Para una cuota ya vencida se pasa una fecha pasada.
const cuota = (numero, valor, interes, capital, pagado = 0, fecha = `2030-${String(numero).padStart(2, '0')}-01`) => ({
  id: 100 + numero, numero, fecha_vencimiento: fecha,
  valor_cuota: String(valor), interes: String(interes), capital: String(capital), valor_pagado: String(pagado),
});
const PASADA = '2026-01-01';

// Base falsa con el préstamo (o ninguno), sus cuotas y si tiene abonos
function baseCon({ prestamo = PRESTAMO, cuotas = [], abonos = false } = {}) {
  reiniciarBd((sql, params) => {
    if (sql.includes('FROM prestamos WHERE id = $1 AND usuario_id = $2 FOR UPDATE')) {
      return prestamo ? { rows: [prestamo], rowCount: 1 } : { rows: [], rowCount: 0 };
    }
    if (sql.includes('SELECT id, numero')) return { rows: cuotas, rowCount: cuotas.length };
    if (sql.includes('FROM abonos')) return { rows: abonos ? [{}] : [], rowCount: abonos ? 1 : 0 };
    if (sql.includes('SELECT id, telefono, direccion FROM deudores')) {
      return { rows: [{ id: params[0], telefono: '3005551234', direccion: 'Calle 1' }], rowCount: 1 };
    }
    if (sql.includes('UPDATE prestamos')) return { rows: [{ id: params[0] }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
}

const consulta = (texto) => bd.consultas.find((c) => c.sql.includes(texto));
const cambiarPlan = (datos, id = 5) =>
  request(app).put(`/api/prestamos/${id}/plan`).set('Authorization', tokenDePrueba()).send(datos);
const editar = (datos, id = 5) => request(app).put(`/api/prestamos/${id}`).set('Authorization', tokenDePrueba()).send(datos);
const suma = (arr) => arr.reduce((s, x) => s + Number(x), 0);

describe('PUT /api/prestamos/:id/plan', () => {
  test('de mensual a semanal sin abonos: regenera todas las cuotas y anota el cambio', async () => {
    baseCon({ cuotas: [cuota(1, 104013, 6000, 98013), cuota(2, 104013, 4040, 99973), cuota(3, 104014, 2040, 101974)] });
    const res = await cambiarPlan({ tipo_cuota: 'interes_capital', frecuencia: 'semanal', numero_cuotas: 4, fecha_inicio: '2026-12-01' });
    expect(res.status).toBe(200);
    expect(res.body.capital_pendiente).toBe(300000);
    expect(res.body.cuotas_conservadas).toBe(0);

    expect(consulta('DELETE FROM cuotas').params).toEqual([5]);
    const [, numeros, fechas, , , capitales, saldos] = consulta('INSERT INTO cuotas').params;
    expect(numeros).toEqual([1, 2, 3, 4]);
    expect(fechas).toEqual(['2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);
    expect(suma(capitales)).toBe(300000);
    expect(saldos[3]).toBe(0);

    const [, tipo, frecuencia, n, vence, tasa, notas] = consulta('UPDATE prestamos').params;
    expect([tipo, frecuencia, n, vence, tasa]).toEqual(['interes_capital', 'semanal', 4, '2026-12-29', 2]);
    expect(notas).toMatch(/^Plan cambiado el \d{2}\/\d{2}\/\d{4}: 3 cuotas mensuales, interés \+ capital, 2 % mensual -> 4 cuotas semanales, interés \+ capital, 2 % mensual$/);
    // Todo en una transacción
    expect(seEjecuto('BEGIN')).toBe(true);
    expect(seEjecuto('COMMIT')).toBe(true);
  });

  test('con una cuota pagada: se conserva intacta y el resto se recalcula a continuación', async () => {
    baseCon({
      prestamo: { ...PRESTAMO, tasa_interes: '0', notas: 'Pactado en la tienda' },
      cuotas: [cuota(1, 100000, 0, 100000, 100000), cuota(2, 100000, 0, 100000), cuota(3, 100000, 0, 100000)],
    });
    const res = await cambiarPlan({ tipo_cuota: 'solo_capital', frecuencia: 'quincenal', numero_cuotas: 4, fecha_inicio: '2026-12-02' });
    expect(res.status).toBe(200);
    expect(res.body.capital_pendiente).toBe(200000);
    expect(res.body.cuotas_conservadas).toBe(1);
    // La pagada no se toca: no hay UPDATE de cuotas y el DELETE solo borra las que no tienen pagos
    expect(seEjecuto('UPDATE cuotas')).toBe(false);
    expect(consulta('DELETE FROM cuotas').sql).toMatch(/valor_pagado = 0/);
    const [, numeros, , valores] = consulta('INSERT INTO cuotas').params;
    expect(numeros).toEqual([2, 3, 4, 5]);
    expect(valores).toEqual([50000, 50000, 50000, 50000]);
    const actualizacion = consulta('UPDATE prestamos').params;
    expect(actualizacion[3]).toBe(5); // numero_cuotas = 1 conservada + 4 nuevas
    expect(actualizacion[6]).toMatch(/^Pactado en la tienda\nPlan cambiado el /); // la nota se agrega al final
  });

  test('con una cuota pagada a medias: lo abonado cubre primero su interés y el resto baja capital', async () => {
    // 900.000: cuota 1 pagada; cuota 2 (interés 30.000) con 100.000 abonados -> 30.000 interés + 70.000 capital
    baseCon({
      prestamo: { ...PRESTAMO, monto: '900000.00', tasa_interes: '5' },
      cuotas: [cuota(1, 345000, 45000, 300000, 345000), cuota(2, 330000, 30000, 300000, 100000), cuota(3, 315000, 15000, 300000)],
    });
    const res = await cambiarPlan({ tipo_cuota: 'solo_capital', frecuencia: 'mensual', numero_cuotas: 2, fecha_inicio: '2027-01-01', tasa_interes: 0 });
    expect(res.status).toBe(200);
    expect(res.body.capital_pendiente).toBe(530000); // 900.000 - 300.000 - 70.000
    expect(res.body.cuotas_conservadas).toBe(2);
    expect(res.body.cuotas_cerradas).toEqual([{ numero: 2, valor_cuota: 100000, interes: 30000, capital: 70000 }]);

    // La cuota a medias queda cerrada por lo pagado (valor_cuota = valor_pagado)
    const [ids, valor, interes, capital, saldo] = consulta('UPDATE cuotas').params;
    expect({ ids, valor, interes, capital, saldo }).toEqual({ ids: [102], valor: [100000], interes: [30000], capital: [70000], saldo: [530000] });
    const [, numeros, , valores] = consulta('INSERT INTO cuotas').params;
    expect(numeros).toEqual([3, 4]);
    expect(valores).toEqual([265000, 265000]);
    expect(consulta('UPDATE prestamos').params[5]).toBe(0); // la tasa nueva queda en el préstamo
  });

  test('cuota vencida sin pagar: su interés pasa a la primera cuota nueva y la nota lo dice', async () => {
    // 300.000 al 0 % nuevo; la cuota 1 venció sin pagar con 6.000 de interés
    baseCon({ cuotas: [cuota(1, 106000, 6000, 100000, 0, PASADA), cuota(2, 104000, 4000, 100000), cuota(3, 102000, 2000, 100000)] });
    const res = await cambiarPlan({ tipo_cuota: 'solo_capital', frecuencia: 'mensual', numero_cuotas: 3, fecha_inicio: '2026-12-01', tasa_interes: 0 });
    expect(res.status).toBe(200);
    expect(res.body.interes_vencido).toBe(6000);
    const [, , , valores, intereses, capitales] = consulta('INSERT INTO cuotas').params;
    expect(intereses).toEqual([6000, 0, 0]);      // solo el de la cuota vencida, en la primera nueva
    expect(valores).toEqual([106000, 100000, 100000]);
    expect(suma(capitales)).toBe(300000);
    expect(consulta('UPDATE prestamos').params[6]).toMatch(/ \(incluye \$6\.000 de interés vencido\)$/);
  });

  test('cuota futura sin pagar: su interés no se arrastra', async () => {
    baseCon({ cuotas: [cuota(1, 106000, 6000, 100000), cuota(2, 104000, 4000, 100000), cuota(3, 102000, 2000, 100000)] });
    const res = await cambiarPlan({ tipo_cuota: 'solo_capital', frecuencia: 'mensual', numero_cuotas: 3, fecha_inicio: '2026-12-01', tasa_interes: 0 });
    expect(res.status).toBe(200);
    expect(res.body.interes_vencido).toBe(0);
    expect(consulta('INSERT INTO cuotas').params[4]).toEqual([0, 0, 0]);
    expect(consulta('UPDATE prestamos').params[6]).not.toMatch(/interés vencido/);
  });

  test('cuota a medias ya vencida: pasa la parte del interés que no se alcanzó a pagar', async () => {
    // Cuota 1 vencida: interés 30.000, pagado 10.000 -> pasan 20.000 (y no baja capital)
    baseCon({
      prestamo: { ...PRESTAMO, monto: '200000.00' },
      cuotas: [cuota(1, 130000, 30000, 100000, 10000, PASADA), cuota(2, 120000, 20000, 100000)],
    });
    const res = await cambiarPlan({ tipo_cuota: 'solo_capital', frecuencia: 'mensual', numero_cuotas: 2, fecha_inicio: '2026-12-01', tasa_interes: 0 });
    expect(res.status).toBe(200);
    expect(res.body.capital_pendiente).toBe(200000);
    expect(res.body.interes_vencido).toBe(20000);
    expect(res.body.cuotas_cerradas).toEqual([{ numero: 1, valor_cuota: 10000, interes: 10000, capital: 0 }]);
    const [, numeros, , valores, intereses] = consulta('INSERT INTO cuotas').params;
    expect(numeros).toEqual([2, 3]);
    expect(intereses).toEqual([20000, 0]);
    expect(valores).toEqual([120000, 100000]);
  });

  test('préstamo pagado -> 409 y no cambia nada', async () => {
    baseCon({ prestamo: { ...PRESTAMO, estado: 'pagado' } });
    const res = await cambiarPlan({ frecuencia: 'semanal', numero_cuotas: 4 });
    expect(res.status).toBe(409);
    expect(res.body.mensaje).toMatch(/pagado/);
    expect(seEjecuto('DELETE FROM cuotas')).toBe(false);
    expect(seEjecuto('ROLLBACK')).toBe(true);
  });

  test('préstamo de otro usuario -> 404', async () => {
    baseCon({ prestamo: null });
    const res = await cambiarPlan({ frecuencia: 'semanal', numero_cuotas: 4 });
    expect(res.status).toBe(404);
    expect(consulta('FOR UPDATE').params).toEqual([5, 1]); // busca con el usuario del token
    expect(seEjecuto('DELETE FROM cuotas')).toBe(false);
  });

  test('plan que empieza antes del préstamo o número de cuotas inválido -> 400', async () => {
    baseCon({ cuotas: [cuota(1, 300000, 0, 300000)] });
    expect((await cambiarPlan({ numero_cuotas: 2, fecha_inicio: '2026-10-01' })).status).toBe(400);
    baseCon({ cuotas: [cuota(1, 300000, 0, 300000)] });
    expect((await cambiarPlan({ numero_cuotas: 0, fecha_inicio: '2026-12-01' })).status).toBe(400);
    expect(seEjecuto('DELETE FROM cuotas')).toBe(false);
  });
});

describe('PUT /api/prestamos/:id (editar préstamo sin abonos)', () => {
  test('edición completa sin abonos: cambia monto, tasa, fecha, codeudor y plan y regenera las cuotas', async () => {
    baseCon({ cuotas: [cuota(1, 300000, 0, 300000)] });
    const res = await editar({
      monto: 500000, tasa_interes: 3, fecha_inicio: '2026-11-15', codeudor_id: 9,
      tipo_cuota: 'interes_capital', frecuencia: 'quincenal', numero_cuotas: 2,
    });
    expect(res.status).toBe(200);
    expect(consulta('DELETE FROM cuotas').sql).not.toMatch(/valor_pagado/); // borra todas
    const [, numeros, fechas, , , capitales] = consulta('INSERT INTO cuotas').params;
    expect(numeros).toEqual([1, 2]);
    expect(fechas).toEqual(['2026-11-30', '2026-12-15']);
    expect(suma(capitales)).toBe(500000);
    const [, codeudor, monto, tasa, inicio, vence, tipo, frecuencia, n] = consulta('UPDATE prestamos').params;
    expect([codeudor, monto, tasa, inicio, vence, tipo, frecuencia, n])
      .toEqual([9, 500000, 3, '2026-11-15', '2026-12-15', 'interes_capital', 'quincenal', 2]);
  });

  test('sin codeudor en el cuerpo se conserva el actual; pago único también se puede elegir', async () => {
    baseCon({ cuotas: [cuota(1, 300000, 0, 300000)] });
    const res = await editar({ fecha_vencimiento: '2026-12-01' });
    expect(res.status).toBe(200);
    const params = consulta('UPDATE prestamos').params;
    expect(params[1]).toBe(8);            // codeudor actual
    expect(params[2]).toBe(300000);       // monto actual
    expect(params[5]).toBe('2026-12-01'); // vencimiento del pago único
  });

  test('editar el monto con abonos -> 409 con mensaje claro y no cambia nada', async () => {
    baseCon({ abonos: true });
    const res = await editar({ monto: 500000, frecuencia: 'mensual', numero_cuotas: 3 });
    expect(res.status).toBe(409);
    expect(res.body.mensaje).toMatch(/ya tiene abonos/);
    expect(res.body.mensaje).toMatch(/Cambiar plan/);
    expect(seEjecuto('DELETE FROM cuotas')).toBe(false);
    expect(seEjecuto('UPDATE prestamos')).toBe(false);
  });

  test('sin plan de pago -> 400', async () => {
    baseCon();
    const res = await editar({ monto: 500000 });
    expect(res.status).toBe(400);
  });

  test('préstamo anulado -> 409; de otro usuario -> 404', async () => {
    baseCon({ prestamo: { ...PRESTAMO, estado: 'anulado' } });
    expect((await editar({ numero_cuotas: 2 })).status).toBe(409);
    baseCon({ prestamo: null });
    expect((await editar({ numero_cuotas: 2 })).status).toBe(404);
  });
});
