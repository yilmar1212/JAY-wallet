// Recuperación de contraseña
import { describe, test, expect, beforeAll } from '@jest/globals';
import crypto from 'node:crypto';
import request from 'supertest';
import { cargarApp, reiniciarBd, seEjecuto, bd } from './ayudas.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

const TOKEN = 'a'.repeat(64);

describe('POST /api/auth/recuperar', () => {
  test('con un correo que no existe responde igual que con uno que existe (no revela quién tiene cuenta)', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await request(app).post('/api/auth/recuperar').send({ correo: 'nadie@x.co' });
    expect(res.status).toBe(200);
    expect(res.body.mensaje).toMatch(/Si el correo está registrado/);
    expect(seEjecuto('INSERT INTO recuperaciones_contrasena')).toBe(false);
  });

  test('con un correo registrado guarda el hash del token, nunca el token', async () => {
    reiniciarBd((sql) => (sql.includes('FROM usuarios')
      ? { rows: [{ id: 1, nombre: 'Ana Pérez', correo: 'ana@x.co' }], rowCount: 1 }
      : { rows: [], rowCount: 1 }));
    const res = await request(app).post('/api/auth/recuperar').send({ correo: 'ana@x.co' });
    expect(res.status).toBe(200);
    const insert = bd.consultas.find((c) => c.sql.includes('INSERT INTO recuperaciones_contrasena'));
    expect(insert.params[1]).toMatch(/^[a-f0-9]{64}$/);
    expect(seEjecuto('SET usado_en = now() WHERE usuario_id')).toBe(true); // anula enlaces anteriores
  });

  test('sin correo responde 400', async () => {
    const res = await request(app).post('/api/auth/recuperar').send({});
    expect(res.status).toBe(400);
  });
});

describe('POST /api/auth/restablecer', () => {
  test('rechaza una contraseña de menos de 8 caracteres (400)', async () => {
    const res = await request(app).post('/api/auth/restablecer').send({ token: TOKEN, contrasena: '123' });
    expect(res.status).toBe(400);
  });

  test('rechaza un token con formato inválido (400)', async () => {
    const res = await request(app).post('/api/auth/restablecer').send({ token: "x' OR 1=1", contrasena: 'nueva-clave-1' });
    expect(res.status).toBe(400);
  });

  test('rechaza un enlace vencido o ya usado (400) y no cambia la contraseña', async () => {
    reiniciarBd(() => ({ rows: [], rowCount: 0 }));
    const res = await request(app).post('/api/auth/restablecer').send({ token: TOKEN, contrasena: 'nueva-clave-1' });
    expect(res.status).toBe(400);
    expect(res.body.mensaje).toMatch(/venció o ya se usó/);
    expect(seEjecuto('UPDATE usuarios')).toBe(false);
  });

  test('con un enlace válido cambia la contraseña (cifrada) y marca el enlace como usado', async () => {
    const hash = crypto.createHash('sha256').update(TOKEN).digest('hex');
    reiniciarBd((sql, params) => (sql.includes('FROM recuperaciones_contrasena') && params[0] === hash
      ? { rows: [{ id: 5, usuario_id: 1 }], rowCount: 1 }
      : { rows: [], rowCount: 1 }));
    const res = await request(app).post('/api/auth/restablecer').send({ token: TOKEN, contrasena: 'nueva-clave-1' });
    expect(res.status).toBe(200);
    const update = bd.consultas.find((c) => c.sql.includes('UPDATE usuarios SET contrasena_hash'));
    expect(update.params[0]).toMatch(/^\$2[aby]\$/); // hash de bcrypt, no la contraseña en claro
    expect(update.params[0]).not.toBe('nueva-clave-1');
    expect(seEjecuto('SET usado_en = now() WHERE id')).toBe(true);
    expect(seEjecuto('COMMIT')).toBe(true);
  });
});
