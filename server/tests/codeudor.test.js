// Datos obligatorios del deudor y codeudor obligatorio en todo préstamo nuevo
import { describe, test, expect, beforeAll, beforeEach } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto, bd } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

const DEUDOR = {
  nombre: 'Ana Pérez', telefono: '300 555 1234', documento: '1010', direccion: 'Calle 10 # 5-20', correo: 'ana@correo.co',
};
const CODEUDOR_NUEVO = { nombre: 'Luis Gómez', telefono: '3015550000', direccion: 'Carrera 4 # 2-10', documento: '2020' };
const PRESTAMO = { monto: 100000, fecha_inicio: '2026-11-12', fecha_vencimiento: '2026-12-12' };

// Base falsa: deudor 7 del usuario; codeudor 8 completo; codeudor 9 sin dirección; el INSERT de deudores devuelve id 50
beforeEach(() => {
  reiniciarBd((sql, params) => {
    if (sql.includes('SELECT id, telefono, direccion FROM deudores')) {
      const codeudores = {
        8: { id: 8, telefono: '3005551234', direccion: 'Calle 1' },
        9: { id: 9, telefono: '3005551234', direccion: null },
      };
      const c = codeudores[params[0]];
      return { rows: c ? [c] : [], rowCount: c ? 1 : 0 };
    }
    if (sql.includes('INSERT INTO deudores')) return { rows: [{ id: 50, ...params }], rowCount: 1 };
    if (sql.includes('FROM deudores')) return { rows: [{}], rowCount: 1 };
    if (sql.includes('INSERT INTO prestamos')) return { rows: [{ id: 1, codeudor_id: params[2] }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
});

const consulta = (texto) => bd.consultas.find((c) => c.sql.includes(texto));
const crearDeudor = (datos) => request(app).post('/api/deudores').set('Authorization', tokenDePrueba()).send(datos);
const crearPrestamo = (datos) =>
  request(app).post('/api/prestamos').set('Authorization', tokenDePrueba()).send({ deudor_id: 7, ...PRESTAMO, ...datos });

describe('Datos obligatorios del deudor', () => {
  test('deudor sin teléfono -> 400 y no se guarda', async () => {
    const res = await crearDeudor({ ...DEUDOR, telefono: '' });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe('El teléfono del deudor es obligatorio');
    expect(seEjecuto('INSERT INTO deudores')).toBe(false);
  });

  test.each([
    ['documento', { documento: '  ' }, 'El documento del deudor es obligatorio'],
    ['dirección', { direccion: undefined }, 'La dirección del deudor es obligatoria'],
    ['correo', { correo: '' }, 'El correo del deudor es obligatorio'],
    ['correo inválido', { correo: 'ana@correo' }, 'El correo del deudor no es válido (ejemplo: nombre@dominio.com)'],
    ['teléfono con letras', { telefono: '300-ABC-1234' }, 'El teléfono del deudor debe tener solo números, de 7 a 15 dígitos'],
    ['teléfono corto', { telefono: '12345' }, 'El teléfono del deudor debe tener solo números, de 7 a 15 dígitos'],
    ['teléfono largo', { telefono: '1234567890123456' }, 'El teléfono del deudor debe tener solo números, de 7 a 15 dígitos'],
  ])('sin %s -> 400', async (_, cambio, mensaje) => {
    const res = await crearDeudor({ ...DEUDOR, ...cambio });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe(mensaje);
  });

  test('con todos los datos se crea (201)', async () => {
    const res = await crearDeudor(DEUDOR);
    expect(res.status).toBe(201);
  });

  test('al editar también los pide (deudores antiguos sin teléfono deben completarlo)', async () => {
    const res = await request(app).put('/api/deudores/7').set('Authorization', tokenDePrueba()).send({ ...DEUDOR, telefono: null });
    expect(res.status).toBe(400);
    expect(seEjecuto('UPDATE deudores')).toBe(false);
  });
});

describe('Codeudor obligatorio en el préstamo', () => {
  test('préstamo sin codeudor -> 400 y no se guarda nada', async () => {
    const res = await crearPrestamo({});
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe('El préstamo necesita un codeudor');
    expect(seEjecuto('INSERT INTO prestamos')).toBe(false);
    expect(seEjecuto('ROLLBACK')).toBe(true);
  });

  test('codeudor existente sin dirección -> 400', async () => {
    const res = await crearPrestamo({ codeudor_id: 9 });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe('Este codeudor no tiene teléfono o dirección. Complétalos o registra uno nuevo.');
    expect(seEjecuto('INSERT INTO prestamos')).toBe(false);
  });

  test('codeudor existente válido -> 201 con su id', async () => {
    const res = await crearPrestamo({ codeudor_id: 8 });
    expect(res.status).toBe(201);
    expect(consulta('INSERT INTO prestamos').params[2]).toBe(8);
    expect(seEjecuto('INSERT INTO deudores')).toBe(false);
  });

  test('codeudor_nuevo -> 201: se crea el codeudor en la misma transacción y el préstamo usa su id', async () => {
    const res = await crearPrestamo({ codeudor_nuevo: CODEUDOR_NUEVO });
    expect(res.status).toBe(201);
    // Se creó la persona con el usuario del token y sus datos
    expect(consulta('INSERT INTO deudores').params).toEqual([1, 'Luis Gómez', '2020', '3015550000', 'Carrera 4 # 2-10']);
    expect(consulta('INSERT INTO prestamos').params[2]).toBe(50);
    // Orden dentro de la transacción: BEGIN -> codeudor -> préstamo -> COMMIT
    const orden = ['BEGIN', 'INSERT INTO deudores', 'INSERT INTO prestamos', 'COMMIT']
      .map((t) => bd.consultas.findIndex((c) => c.sql.includes(t)));
    expect(orden).toEqual([...orden].sort((a, b) => a - b));
    expect(orden.every((i) => i >= 0)).toBe(true);
  });

  test('codeudor_nuevo sin teléfono -> 400 y no se crea', async () => {
    const res = await crearPrestamo({ codeudor_nuevo: { ...CODEUDOR_NUEVO, telefono: '' } });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe('El teléfono del codeudor es obligatorio');
    expect(seEjecuto('INSERT INTO deudores')).toBe(false);
  });

  test('codeudor igual al deudor -> 400', async () => {
    const res = await crearPrestamo({ codeudor_id: 7 });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe('El codeudor debe ser una persona distinta al deudor');
  });

  test('codeudor_id y codeudor_nuevo a la vez -> 400', async () => {
    const res = await crearPrestamo({ codeudor_id: 8, codeudor_nuevo: CODEUDOR_NUEVO });
    expect(res.status).toBe(400);
  });

  test('codeudor que no es del usuario -> 404', async () => {
    const res = await crearPrestamo({ codeudor_id: 99 });
    expect(res.status).toBe(404);
  });

  test('documento del codeudor nuevo ya registrado -> 409 con mensaje claro', async () => {
    reiniciarBd((sql) => {
      if (sql.includes('INSERT INTO deudores')) throw Object.assign(new Error('duplicate key'), { code: '23505' });
      if (sql.includes('FROM deudores')) return { rows: [{}], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });
    const res = await crearPrestamo({ codeudor_nuevo: CODEUDOR_NUEVO });
    expect(res.status).toBe(409);
    expect(res.body.mensaje).toMatch(/Elegir uno registrado/);
  });

  test('crear deudor con préstamo también exige codeudor', async () => {
    const res = await crearDeudor({ ...DEUDOR, prestamo: PRESTAMO });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toBe('El préstamo necesita un codeudor');
    expect(seEjecuto('ROLLBACK')).toBe(true);
  });

  test('crear deudor con préstamo y codeudor nuevo -> 201', async () => {
    const res = await crearDeudor({ ...DEUDOR, prestamo: { ...PRESTAMO, codeudor_nuevo: CODEUDOR_NUEVO } });
    expect(res.status).toBe(201);
    // Dos INSERT en deudores: el deudor y su codeudor, en la misma transacción
    expect(bd.consultas.filter((c) => c.sql.includes('INSERT INTO deudores'))).toHaveLength(2);
    expect(seEjecuto('COMMIT')).toBe(true);
  });
});
