// API externa de tasas de cambio: respuesta correcta y tolerancia a fallos.
// fetch se reemplaza por uno falso para no depender de internet en las pruebas.
import { describe, test, expect, beforeAll, beforeEach, afterAll, jest } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba } from './ayudas.js';
import { limpiarCacheTasas, convertirTasas } from '../controllers/tasaController.js';

const respuestaApi = {
  result: 'success',
  time_last_update_unix: 1795824151,
  rates: { USD: 1, COP: 4000, EUR: 0.8 },
};

let app;
const fetchOriginal = global.fetch;
beforeAll(async () => { app = await cargarApp(); });
beforeEach(() => { limpiarCacheTasas(); });
afterAll(() => { global.fetch = fetchOriginal; });

const pedirTasas = () => request(app).get('/api/tasas').set('Authorization', tokenDePrueba());

describe('GET /api/tasas', () => {
  test('devuelve cuántos pesos vale 1 USD y 1 EUR', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => respuestaApi }));
    const res = await pedirTasas();
    expect(res.status).toBe(200);
    expect(res.body.tasas).toEqual({ USD: 4000, EUR: 5000 });
    expect(res.body.fuente).toBe('ExchangeRate-API');
  });

  test('si la API externa falla y no hay datos guardados, responde 503 con un mensaje claro', async () => {
    global.fetch = jest.fn(async () => { throw new Error('sin conexión'); });
    const res = await pedirTasas();
    expect(res.status).toBe(503);
    expect(res.body.ok).toBe(false);
    expect(res.body.mensaje).toMatch(/tasa de cambio/);
  });

  test('si la API externa falla pero hay un dato anterior, lo devuelve marcado como desactualizado', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => respuestaApi }));
    await pedirTasas(); // guarda en caché

    // Simulamos que pasó más de una hora y la API se cayó
    const ahora = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(ahora + 2 * 60 * 60 * 1000);
    global.fetch = jest.fn(async () => ({ ok: false, status: 500 }));
    const res = await pedirTasas();
    Date.now.mockRestore();

    expect(res.status).toBe(200);
    expect(res.body.desactualizado).toBe(true);
    expect(res.body.tasas.USD).toBe(4000);
  });

  test('pide iniciar sesión (401 sin token)', async () => {
    const res = await request(app).get('/api/tasas');
    expect(res.status).toBe(401);
  });
});

describe('convertirTasas', () => {
  test('lanza error si la respuesta no trae COP', () => {
    expect(() => convertirTasas({ result: 'success', rates: { USD: 1 } })).toThrow();
  });
});
