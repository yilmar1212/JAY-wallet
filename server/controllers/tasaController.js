// Integración con una API externa: tasas de cambio (ExchangeRate-API, plan gratuito sin clave).
// https://www.exchangerate-api.com/docs/free
// Da contexto al prestamista: cuánto vale en pesos colombianos 1 dólar y 1 euro hoy.

const URL_API = 'https://open.er-api.com/v6/latest/USD';
const DURACION_CACHE_MS = 60 * 60 * 1000; // la fuente se actualiza una vez al día; consultamos máximo cada hora
const TIEMPO_MAXIMO_MS = 5000;

let cache = null; // { datos, guardadoEn }

// Convierte la respuesta de la API (base USD) a pesos por cada moneda
export function convertirTasas(respuesta) {
  if (respuesta?.result !== 'success' || !respuesta.rates?.COP) {
    throw new Error('Respuesta inesperada de la API de tasas');
  }
  const { COP, EUR } = respuesta.rates;
  return {
    base: 'COP',
    tasas: {
      USD: Math.round(COP * 100) / 100,
      EUR: EUR ? Math.round((COP / EUR) * 100) / 100 : null,
    },
    actualizado: new Date(respuesta.time_last_update_unix * 1000).toISOString(),
    fuente: 'ExchangeRate-API',
    fuente_url: 'https://www.exchangerate-api.com',
  };
}

// GET /api/tasas
export const obtenerTasas = async (req, res) => {
  if (cache && Date.now() - cache.guardadoEn < DURACION_CACHE_MS) {
    return res.json({ ok: true, ...cache.datos, desde_cache: true });
  }

  try {
    const respuesta = await fetch(URL_API, { signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS) });
    if (!respuesta.ok) throw new Error(`La API de tasas respondió ${respuesta.status}`);
    const datos = convertirTasas(await respuesta.json());
    cache = { datos, guardadoEn: Date.now() };
    res.json({ ok: true, ...datos, desde_cache: false });
  } catch (error) {
    console.error('Tasas de cambio:', error.message);
    // Tolerancia a fallos: si la API externa no responde, usamos el último dato que tengamos
    if (cache) return res.json({ ok: true, ...cache.datos, desde_cache: true, desactualizado: true });
    res.status(503).json({ ok: false, mensaje: 'No pudimos consultar la tasa de cambio en este momento.' });
  }
};

// Solo para las pruebas automatizadas
export const limpiarCacheTasas = () => { cache = null; };
