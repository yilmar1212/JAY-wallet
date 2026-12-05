// Eliminar deudor (Delete del CRUD): solo si no tiene préstamos y no respalda un préstamo activo
import { describe, test, expect, beforeAll } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto, bd } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

// situacion: { existe, tienePrestamos, codeudorActivo }
function baseCon({ existe = true, tienePrestamos = false, codeudorActivo = false } = {}) {
  reiniciarBd((sql) => {
    const filas = (si) => ({ rows: si ? [{}] : [], rowCount: si ? 1 : 0 });
    if (sql.includes('SELECT 1 FROM deudores')) return filas(existe);
    if (sql.includes('codeudor_id = $1')) return filas(codeudorActivo);
    if (sql.includes('deudor_id = $1')) return filas(tienePrestamos);
    if (sql.includes('DELETE FROM deudores')) return { rows: [{ id: 7 }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
}

const eliminar = (id = 7) => request(app).delete(`/api/deudores/${id}`).set('Authorization', tokenDePrueba());

describe('DELETE /api/deudores/:id', () => {
  test('sin préstamos -> 200 y se borra', async () => {
    baseCon();
    const res = await eliminar();
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(seEjecuto('DELETE FROM deudores')).toBe(true);
  });

  test('con préstamos como deudor -> 409 y no se borra', async () => {
    baseCon({ tienePrestamos: true });
    const res = await eliminar();
    expect(res.status).toBe(409);
    expect(res.body.mensaje).toBe('No se puede eliminar: este deudor tiene préstamos registrados');
    expect(seEjecuto('DELETE FROM deudores')).toBe(false);
  });

  test('codeudor de un préstamo activo -> 409 y no se borra', async () => {
    baseCon({ codeudorActivo: true });
    const res = await eliminar();
    expect(res.status).toBe(409);
    expect(res.body.mensaje).toBe('No se puede eliminar: es codeudor de un préstamo activo');
    expect(seEjecuto('DELETE FROM deudores')).toBe(false);
    // Solo cuentan los préstamos activos (en pagados o anulados el codeudor queda en blanco)
    expect(bd.consultas.find((c) => c.sql.includes('codeudor_id = $1')).sql).toMatch(/estado = 'activo'/);
  });

  test('deudor de otro usuario -> 404 y no se borra', async () => {
    baseCon({ existe: false });
    const res = await eliminar();
    expect(res.status).toBe(404);
    expect(seEjecuto('DELETE FROM deudores')).toBe(false);
    // La búsqueda filtra por el usuario del token
    expect(bd.consultas[0].params).toEqual([7, 1]);
  });

  test('si la base lo impide por un préstamo creado justo antes (23503) -> 409', async () => {
    reiniciarBd((sql) => {
      if (sql.includes('DELETE FROM deudores')) throw Object.assign(new Error('fk'), { code: '23503' });
      if (sql.includes('SELECT 1 FROM deudores')) return { rows: [{}], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const res = await eliminar();
    expect(res.status).toBe(409);
  });

  test('id inválido -> 400', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await eliminar('abc');
    expect(res.status).toBe(400);
  });

  test('sin token -> 401', async () => {
    const res = await request(app).delete('/api/deudores/7');
    expect(res.status).toBe(401);
  });
});
