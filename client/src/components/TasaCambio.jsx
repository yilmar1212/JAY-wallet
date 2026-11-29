import { useDatos } from '../hooks/useApi';
import { pesos } from '../utils/formato';
import { localeActual, useT } from '../i18n';

// Widget de la API externa (requisito 21): cuántos pesos vale hoy 1 dólar y 1 euro.
// Si la API falla, la pantalla sigue funcionando y solo este bloque muestra el aviso.
function TasaCambio() {
  const { datos, cargando, error } = useDatos('/api/tasas');
  const t = useT();

  return (
    <section className="tasa-cambio resumen-tarjeta" aria-labelledby="titulo-tasa" aria-busy={cargando}>
      <h2 id="titulo-tasa" className="resumen-etiqueta">{t('tasa.titulo')}</h2>

      {cargando && <p className="resumen-pie">{t('tasa.consultando')}</p>}

      {error && <p className="resumen-pie" role="status">{t('tasa.error')}</p>}

      {datos && (
        <>
          <dl className="tasa-lista">
            <div><dt>1 USD</dt><dd>{pesos(datos.tasas.USD)}</dd></div>
            {datos.tasas.EUR && <div><dt>1 EUR</dt><dd>{pesos(datos.tasas.EUR)}</dd></div>}
          </dl>
          <p className="resumen-pie">
            {datos.desactualizado && t('tasa.ultimoDato')}
            {t('tasa.fuente')} <a href={datos.fuente_url} target="_blank" rel="noopener noreferrer">{datos.fuente}<span className="sr-only"> {t('comun.abreOtraPestana')}</span></a>
            {' · '}{new Date(datos.actualizado).toLocaleDateString(localeActual(), { day: 'numeric', month: 'short' })}
          </p>
        </>
      )}
    </section>
  );
}

export default TasaCambio;
