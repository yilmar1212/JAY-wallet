// SMS diario al prestamista: envío con Twilio, teléfono, texto del SMS, ruta del cron y perfil.
// fetch se reemplaza por uno falso: las pruebas no salen a internet.
import { describe, test, expect, beforeAll, beforeEach, afterEach, jest } from '@jest/globals';
import request from 'supertest';
import { cargarApp, tokenDePrueba, reiniciarBd, seEjecuto, bd } from './ayudas.js';
import { enviarSMS, normalizarTelefono } from '../utils/sms.js';
import { resumirRecaudo, textoSMSRecaudo } from '../utils/recaudo.js';
import { fechaColombia } from '../utils/validaciones.js';

let app;
beforeAll(async () => { app = await cargarApp(); });

const fetchOriginal = global.fetch;
const VARIABLES = ['SMS_PROVEEDOR', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM', 'CRON_SECRET'];
const configurarTwilio = () => Object.assign(process.env, {
  SMS_PROVEEDOR: 'twilio', TWILIO_ACCOUNT_SID: 'AC123', TWILIO_AUTH_TOKEN: 'token-secreto', TWILIO_FROM: '+15005550006',
});
const twilioResponde = (ok = true) =>
  jest.fn(async () => (ok
    ? { ok: true, status: 201, json: async () => ({ sid: 'SM999' }), text: async () => '' }
    : { ok: false, status: 400, json: async () => ({}), text: async () => 'The number is unverified' }));

afterEach(() => {
  global.fetch = fetchOriginal;
  for (const v of VARIABLES) delete process.env[v];
  process.env.NODE_ENV = 'test';
});

describe('normalizarTelefono', () => {
  test.each([
    ['3001234567', '+573001234567'],
    ['300 123 4567', '+573001234567'],
    ['(300) 123-4567', '+573001234567'],
    ['573001234567', '+573001234567'],
    ['+573001234567', '+573001234567'],
    ['+15005550006', '+15005550006'],
  ])('%s -> %s', (entrada, salida) => {
    expect(normalizarTelefono(entrada)).toBe(salida);
  });

  test.each(['12345', '6012345678', 'abc', '', '+0123456789'])('rechaza %s', (entrada) => {
    expect(normalizarTelefono(entrada)).toBeNull();
  });
});

describe('enviarSMS', () => {
  test('con Twilio configurado envía por su API con autenticación básica', async () => {
    configurarTwilio();
    global.fetch = twilioResponde();
    const resultado = await enviarSMS({ para: '+573001234567', texto: 'Hola' });

    expect(resultado).toEqual({ enviado: true, id: 'SM999' });
    const [url, opciones] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json');
    expect(opciones.headers.authorization).toBe(`Basic ${Buffer.from('AC123:token-secreto').toString('base64')}`);
    const cuerpo = new URLSearchParams(opciones.body);
    expect(Object.fromEntries(cuerpo)).toEqual({ To: '+573001234567', From: '+15005550006', Body: 'Hola' });
  });

  test('si Twilio responde con error, lanza el error', async () => {
    configurarTwilio();
    global.fetch = twilioResponde(false);
    await expect(enviarSMS({ para: '+573001234567', texto: 'Hola' })).rejects.toThrow(/Twilio respondió 400/);
  });

  test('sin credenciales (en local) no llama a Twilio: solo simula el envío', async () => {
    process.env.SMS_PROVEEDOR = 'twilio'; // proveedor elegido, pero faltan las credenciales
    global.fetch = jest.fn();
    expect(await enviarSMS({ para: '+573001234567', texto: 'Hola' })).toEqual({ enviado: false, simulado: true });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('en producción sin configurar lanza error (no se pierden SMS en silencio)', async () => {
    process.env.NODE_ENV = 'production';
    await expect(enviarSMS({ para: '+573001234567', texto: 'Hola' })).rejects.toThrow(/SMS no configurado/);
  });

  test('un proveedor desconocido lanza error', async () => {
    process.env.SMS_PROVEEDOR = 'otro';
    await expect(enviarSMS({ para: '+573001234567', texto: 'Hola' })).rejects.toThrow(/no soportado/);
  });
});

// Filas como las devuelve pg
const cuota = (nombre, fecha, pendiente, deudor_id) => ({
  nombre, fecha_vencimiento: fecha, valor_cuota: pendiente, valor_pagado: '0.00', pendiente, deudor_id,
});

describe('textoSMSRecaudo', () => {
  const texto = (porCobrar, opciones) => textoSMSRecaudo(resumirRecaudo({ porCobrar }, '2026-12-04'), opciones);

  test('resume cuotas, total, atrasadas y nombres (sin tildes)', () => {
    expect(texto([
      cuota('María Peña', '2026-12-01', '30000.00', 7),
      cuota('Luis', '2026-12-04', '94560.00', 8),
      cuota('María Peña', '2026-12-04', '50000.00', 7),
    ])).toBe('JAY-wallet 04/12: cobrar 3 cuotas por $174.560 (1 atrasada). Maria Pena y Luis.');
  });

  test('una sola cuota, sin atrasos', () => {
    expect(texto([cuota('Ana', '2026-12-04', '1000000.00', 1)])).toBe('JAY-wallet 04/12: cobrar 1 cuota por $1.000.000. Ana.');
  });

  test('con muchos deudores nombra los primeros y cuenta el resto', () => {
    const cuotas = ['Ana', 'Luis', 'Rosa', 'Juan', 'Paula'].map((n, i) => cuota(n, '2026-12-04', '1000.00', i));
    expect(texto(cuotas)).toBe('JAY-wallet 04/12: cobrar 5 cuotas por $5.000. Ana, Luis, Rosa y 2 mas.');
  });

  test('nunca pasa de 160 caracteres', () => {
    const largo = 'Nombre Muy Largo '.repeat(6);
    const cuotas = [1, 2, 3].map((i) => cuota(`${largo}${i}`, '2026-12-04', '1000.00', i));
    const sms = texto(cuotas);
    expect(sms.length).toBe(160);
    expect(sms.endsWith('...')).toBe(true);
  });

  test('sin nada por cobrar devuelve null (no se envía SMS)', () => {
    expect(texto([])).toBeNull();
  });
});

describe('fechaColombia', () => {
  test('usa la hora de Colombia (UTC-5), no la del servidor', () => {
    expect(fechaColombia(new Date('2026-12-05T03:00:00Z'))).toBe('2026-12-04'); // 10 p. m. del 4 en Colombia
    expect(fechaColombia(new Date('2026-12-04T12:00:00Z'))).toBe('2026-12-04'); // hora del cron
  });
});

describe('POST /api/cron/recordatorios', () => {
  const SECRETO = 'secreto-del-cron-de-pruebas';
  const llamar = (secreto) => {
    const peticion = request(app).post('/api/cron/recordatorios');
    return secreto === undefined ? peticion : peticion.set('x-cron-secret', secreto);
  };

  // Usuario 1 tiene una cuota por cobrar hoy; usuario 2 no tiene nada
  beforeEach(() => {
    process.env.CRON_SECRET = SECRETO;
    reiniciarBd((sql, params) => {
      if (sql.includes('FROM usuarios')) {
        return { rows: [{ id: 1, telefono: '+573001234567' }, { id: 2, telefono: '+573009999999' }], rowCount: 2 };
      }
      if (sql.includes('COUNT(*)')) return { rows: [{ cuotas: 0, total: '0' }], rowCount: 1 };
      if (sql.includes('FROM cuotas') && params[0] === 1) {
        return { rows: [cuota('Ana', fechaColombia(), '50000.00', 7)], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });
  });

  test.each([
    ['sin header', undefined],
    ['con un secreto equivocado', 'otro-secreto'],
  ])('%s responde 401 y no consulta la base de datos', async (_, secreto) => {
    const res = await llamar(secreto);
    expect(res.status).toBe(401);
    expect(seEjecuto('')).toBe(false);
  });

  test('si CRON_SECRET no está configurado, la ruta queda cerrada', async () => {
    delete process.env.CRON_SECRET;
    const res = await llamar('');
    expect(res.status).toBe(401);
  });

  test('envía un SMS solo a quien tiene cobros, con el texto del recaudo', async () => {
    configurarTwilio();
    global.fetch = twilioResponde();
    const res = await llamar(SECRETO);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, usuarios: 2, enviados: 1, sin_cobros: 1, errores: 0 });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const cuerpo = new URLSearchParams(global.fetch.mock.calls[0][1].body);
    expect(cuerpo.get('To')).toBe('+573001234567');
    expect(cuerpo.get('Body')).toMatch(/cobrar 1 cuota por \$50\.000\. Ana\./);
    // el recaudo se consulta con la fecha de Colombia
    expect(bd.consultas.find((c) => c.sql.includes('FROM abonos')).params[1]).toBe(fechaColombia());
  });

  test('si falla el SMS de un prestamista responde 502 (el workflow queda en rojo)', async () => {
    configurarTwilio();
    global.fetch = twilioResponde(false);
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await llamar(SECRETO);
    expect(res.status).toBe(502);
    expect(res.body).toMatchObject({ ok: false, enviados: 0, errores: 1 });
    console.error.mockRestore();
  });

  test('sin Twilio configurado (en local) cuenta el SMS como simulado', async () => {
    const res = await llamar(SECRETO);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ enviados: 0, simulados: 1 });
  });
});

describe('/api/perfil (teléfono del prestamista)', () => {
  const guardar = (telefono) => request(app).put('/api/perfil').set('Authorization', tokenDePrueba()).send({ telefono });

  beforeEach(() => reiniciarBd((sql, params) => {
    if (sql.includes('UPDATE usuarios')) return { rows: [{ id: params[1], telefono: params[0] }], rowCount: 1 };
    if (sql.includes('FROM usuarios')) return { rows: [{ id: 1, nombre: 'Prestamista', correo: 'p@x.co', telefono: null }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  }));

  test('GET devuelve los datos sin la contraseña', async () => {
    const res = await request(app).get('/api/perfil').set('Authorization', tokenDePrueba());
    expect(res.status).toBe(200);
    expect(res.body.usuario).toEqual({ id: 1, nombre: 'Prestamista', correo: 'p@x.co', telefono: null });
    expect(bd.consultas[0].sql).not.toMatch(/contrasena/);
  });

  test('guarda el teléfono en formato internacional, solo del usuario del token', async () => {
    const res = await guardar('300 123 4567');
    expect(res.status).toBe(200);
    expect(bd.consultas[0].params).toEqual(['+573001234567', 1]);
  });

  test('vacío quita el teléfono (deja de recibir SMS)', async () => {
    const res = await guardar('');
    expect(res.status).toBe(200);
    expect(bd.consultas[0].params).toEqual([null, 1]);
  });

  test('teléfono inválido -> 400 y no actualiza', async () => {
    const res = await guardar('12345');
    expect(res.status).toBe(400);
    expect(seEjecuto('UPDATE usuarios')).toBe(false);
  });

  test('sin token -> 401', async () => {
    const res = await request(app).put('/api/perfil').send({ telefono: '3001234567' });
    expect(res.status).toBe(401);
  });
});
