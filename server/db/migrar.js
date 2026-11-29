// Ejecuta en orden los archivos de db/migraciones sobre la base de datos de DATABASE_URL.
// Uso:  npm run migrar
// Cada migración usa IF NOT EXISTS, así que se puede correr varias veces sin dañar nada.
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pool from './db.js';

const carpeta = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migraciones');

try {
  const archivos = (await readdir(carpeta)).filter((f) => f.endsWith('.sql')).sort();
  for (const archivo of archivos) {
    await pool.query(await readFile(path.join(carpeta, archivo), 'utf8'));
    console.log(`✅ ${archivo}`);
  }
} catch (error) {
  console.error('❌ Error en la migración:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
