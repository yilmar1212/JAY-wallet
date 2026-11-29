// Utilidades compartidas por las pruebas.
// La base de datos se reemplaza por una falsa: las pruebas no necesitan Neon ni tocan datos reales.
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';

process.env.JWT_SECRET = 'secreto-de-pruebas';

// Base de datos falsa: cada prueba define qué responde según el texto de la consulta SQL
export const bd = {
  responder: () => ({ rows: [], rowCount: 0 }),
  consultas: [],
};

async function query(sql, params) {
  bd.consultas.push({ sql, params });
  return bd.responder(sql, params);
}

export const poolFalso = {
  query: jest.fn(query),
  connect: jest.fn(async () => ({ query: jest.fn(query), release: jest.fn() })),
};

jest.unstable_mockModule('../db/db.js', () => ({
  default: poolFalso,
  probarConexion: jest.fn(),
}));

// Carga la app después de reemplazar la base de datos
export async function cargarApp() {
  const { default: app } = await import('../server.js');
  return app;
}

export const tokenDePrueba = (usuario = { id: 1, correo: 'prueba@jaywallet.co' }) =>
  `Bearer ${jwt.sign(usuario, process.env.JWT_SECRET, { expiresIn: '1h' })}`;

export function reiniciarBd(responder) {
  bd.consultas = [];
  bd.responder = responder;
}

// ¿Se ejecutó alguna consulta que contenga este texto?
export const seEjecuto = (texto) => bd.consultas.some((c) => c.sql.includes(texto));
