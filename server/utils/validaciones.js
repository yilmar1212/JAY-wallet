// Validaciones compartidas por los controladores.

// '' o solo espacios -> null (evita guardar textos vacíos)
export const limpiar = (valor) => {
  if (typeof valor !== 'string') return valor ?? null;
  const texto = valor.trim();
  return texto === '' ? null : texto;
};

// Número positivo con máximo 2 decimales (dinero). Devuelve el número o null si no es válido.
export const dineroValido = (valor) => {
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0 || n > 999999999999) return null;
  return Math.round(n * 100) / 100;
};

// Porcentaje >= 0 (tasa de interés mensual)
export const tasaValida = (valor) => {
  if (valor === undefined || valor === null || valor === '') return 0;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return n;
};

// Fecha 'YYYY-MM-DD' que exista en el calendario
export const fechaValida = (valor) => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [a, m, d] = valor.split('-').map(Number);
  const f = new Date(Date.UTC(a, m - 1, d));
  return f.getUTCFullYear() === a && f.getUTCMonth() === m - 1 && f.getUTCDate() === d;
};

// Teléfono: solo números, de 7 a 15 dígitos. Se permiten espacios, guiones, paréntesis, puntos y un + inicial
// como separadores (300 555 1234, (602) 555-1234, +57 300 555 1234).
export const telefonoValido = (valor) => {
  if (typeof valor !== 'string' && typeof valor !== 'number') return false;
  const texto = String(valor).trim();
  if (!/^\+?[\d\s().-]+$/.test(texto)) return false;
  const digitos = texto.replace(/\D/g, '');
  return digitos.length >= 7 && digitos.length <= 15;
};

// Correo con la forma nombre@dominio.ext
export const correoValido = (valor) => typeof valor === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor.trim());

// id entero positivo (de la URL o del cuerpo)
export const idValido = (valor) => {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : null;
};

// Fecha de hoy en Colombia ('AAAA-MM-DD'), sin importar la zona horaria del servidor (Render corre en UTC)
export const fechaColombia = (ahora = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(ahora);

export const hoyISO = () => {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
};
