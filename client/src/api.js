import { traducir } from './i18n';

// Cliente mínimo para hablar con el backend.
// La URL se puede cambiar con VITE_API_URL (por ejemplo al desplegar en Render).
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000';

const CLAVE_TOKEN = 'token_jaywallet';
const CLAVE_USUARIO = 'usuario_jaywallet';

// La sesión se guarda en localStorage: el token JWT y los datos básicos del usuario
export const obtenerToken = () => localStorage.getItem(CLAVE_TOKEN);

export const obtenerUsuario = () => {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_USUARIO));
  } catch {
    return null;
  }
};

// Cerrar sesión = borrar el token y el usuario del navegador
export const cerrarSesion = () => {
  localStorage.removeItem(CLAVE_TOKEN);
  localStorage.removeItem(CLAVE_USUARIO);
};

// Error con el código HTTP, para que la pantalla sepa si fue 401 (sesión vencida)
export class ErrorApi extends Error {
  constructor(mensaje, status) {
    super(mensaje);
    this.status = status;
  }
}

// fetch con el token en el encabezado Authorization y manejo de errores uniforme
export async function pedir(ruta, { method = 'GET', body } = {}) {
  let respuesta;
  try {
    respuesta = await fetch(`${API_URL}${ruta}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${obtenerToken()}`,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ErrorApi(traducir('comun.sinConexion'), 0);
  }

  // Si la respuesta no es JSON (por ejemplo, un error del servidor), se usa un objeto vacío
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok || datos.ok === false) {
    throw new ErrorApi(datos.mensaje || 'Ocurrió un error inesperado.', respuesta.status);
  }
  return datos;
}
