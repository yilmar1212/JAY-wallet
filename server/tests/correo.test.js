// Envío de correos con Brevo. fetch se reemplaza por uno falso: las pruebas no salen a internet.
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { enviarCorreo } from '../utils/correo.js';

const fetchOriginal = global.fetch;
const CORREO = { para: 'ana@x.co', asunto: 'Asunto', texto: 'Hola', html: '<p>Hola</p>' };

beforeEach(() => {
  process.env.BREVO_API_KEY = 'clave-de-prueba';
  process.env.CORREO_REMITENTE = 'remitente@x.co';
});

afterEach(() => {
  global.fetch = fetchOriginal;
  delete process.env.BREVO_API_KEY;
  delete process.env.CORREO_REMITENTE;
});

describe('enviarCorreo con Brevo', () => {
  test('con BREVO_API_KEY envía por la API HTTPS de Brevo con remitente, destinatario y contenido', async () => {
    global.fetch = jest.fn(async () => ({ ok: true, status: 201, text: async () => '' }));
    await enviarCorreo(CORREO);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, opciones] = global.fetch.mock.calls[0];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(opciones.headers['api-key']).toBe('clave-de-prueba');
    const cuerpo = JSON.parse(opciones.body);
    expect(cuerpo.sender).toEqual({ name: 'JAY-wallet', email: 'remitente@x.co' });
    expect(cuerpo.to).toEqual([{ email: 'ana@x.co' }]);
    expect(cuerpo.subject).toBe('Asunto');
    expect(cuerpo.textContent).toBe('Hola');
    expect(cuerpo.htmlContent).toBe('<p>Hola</p>');
  });

  test('si Brevo responde con error, lanza el error para que el controlador responda 500', async () => {
    global.fetch = jest.fn(async () => ({ ok: false, status: 401, text: async () => 'Key not found' }));
    await expect(enviarCorreo(CORREO)).rejects.toThrow(/Brevo respondió 401/);
  });

  test('sin CORREO_REMITENTE no intenta enviar', async () => {
    delete process.env.CORREO_REMITENTE;
    global.fetch = jest.fn();
    await expect(enviarCorreo(CORREO)).rejects.toThrow(/CORREO_REMITENTE/);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
