import { Link } from 'react-router-dom';
import { Encabezado, ErrorCarga, Esqueleto, Estado, Mensaje } from '../components/Comunes';
import { useDatos } from '../hooks/useApi';
import { pesos } from '../utils/formato';
import { useT } from '../i18n';

// Pantalla 7 · Estadística
function Estadistica() {
  const { datos, cargando, error, recargar } = useDatos('/api/estadisticas');
  const e = datos?.estadisticas;
  const t = useT();

  return (
    <>
      <Encabezado titulo={t('nav.estadistica')} />
      <div className="contenido">
        {cargando && <Esqueleto filas={3} alto={110} />}
        {error && <ErrorCarga error={error} onReintentar={recargar} />}
        {e && <Contenido e={e} />}
      </div>
    </>
  );
}

// Cifras principales, gráfico de dona y tabla de estados
function Contenido({ e }) {
  const t = useT();
  const conCapital = e.capital > 0;
  // Porcentaje del capital que está prestado (si no hay capital, no se puede calcular)
  const prestado = conCapital ? Math.min(100, Math.round((e.me_deben / e.capital) * 100)) : 0;
  const disponible = conCapital ? Math.max(0, 100 - prestado) : 0;
  // Si no hay préstamos, la tabla de estados se reemplaza por un mensaje
  const totalPrestamos = e.prestamos.pagados + e.prestamos.por_vencer + e.prestamos.en_mora;

  return (
    <>
      {/* Tres cifras principales */}
      <div className="cifras">
        <div className="tarjeta-caja cifra">
          <p className="cifra-etiqueta">{t('principal.disponible')}</p>
          <p className="cifra-valor">{conCapital ? pesos(e.disponible) : '—'}</p>
          <p className="cifra-pie">{conCapital ? t('est.pctTotal', { n: disponible }) : t('est.sinCapital')}</p>
        </div>
        <div className="tarjeta-caja cifra">
          <p className="cifra-etiqueta">{t('est.meDeben')}</p>
          <p className="cifra-valor">{pesos(e.me_deben)}</p>
          <p className="cifra-pie">{conCapital ? t('est.pctTotal', { n: prestado }) : t(e.deudores_activos === 1 ? 'est.deudorConSaldo' : 'est.deudoresConSaldo', { n: e.deudores_activos })}</p>
        </div>
        <div className="tarjeta-caja cifra">
          <p className="cifra-etiqueta">{t('est.activos')}</p>
          <p className="cifra-valor">{e.prestamos.activos}</p>
          <p className="cifra-pie">{t('est.recuperados', { monto: pesos(e.total_recuperado) })}</p>
        </div>
      </div>

      <div className="dos-columnas">
        {/* Dona: qué parte del capital está prestada (necesita capital registrado en Proveedor) */}
        <section className="tarjeta-caja" aria-labelledby="titulo-dinero">
          <h2 id="titulo-dinero" className="centro">{t('est.dondeDinero')}</h2>
          {conCapital ? (
            <div className="grafico-dona">
              {/* La dona es una imagen: su contenido se describe en texto (WCAG 1.1.1) */}
              <div className="dona" role="img" aria-label={t('est.dona', { p: prestado, d: disponible })}
                style={{ '--prestado': `${prestado}%` }}>
                <span className="dona-centro" aria-hidden="true"><strong>{prestado} %</strong><small>{t('est.prestadoMin')}</small></span>
              </div>
              <ul className="leyenda">
                <li><span className="muestra prestado" aria-hidden="true" /> {t('est.prestado')} <span className="monto">{pesos(e.me_deben)}</span></li>
                <li><span className="muestra disponible" aria-hidden="true" /> {t('principal.disponible')} <span className="monto">{pesos(Math.max(0, e.disponible))}</span></li>
              </ul>
            </div>
          ) : (
            <Mensaje icono="proveedor" titulo={t('est.registraCapital')}>
              <p>{t('est.registraCapitalDesc')}</p>
              <Link to="/proveedor" className="btn btn-primario">{t('est.irProveedor')}</Link>
            </Mensaje>
          )}
        </section>

        <section className="tarjeta-caja relleno" aria-labelledby="titulo-estados">
          <h2 id="titulo-estados">{t('est.estados')}</h2>
          {totalPrestamos === 0 ? (
            <p className="texto-debil">{t('est.sinPrestamos')}</p>
          ) : (
            <table className="tabla-estados">
              <caption className="sr-only">{t('est.tabla')}</caption>
              <tbody>
                <tr><th scope="row"><Estado estado="pagado" /></th><td>{e.prestamos.pagados}</td></tr>
                <tr><th scope="row"><Estado estado="por_vencer" /></th><td>{e.prestamos.por_vencer}</td></tr>
                <tr><th scope="row"><Estado estado="en_mora" /></th><td>{e.prestamos.en_mora}</td></tr>
              </tbody>
            </table>
          )}
        </section>
      </div>

      {/* Ganancia (pedido del profesor): intereses de las cuotas, esperados y ya cobrados */}
      <Ganancia g={e.ganancia} />
    </>
  );
}

function Ganancia({ g }) {
  const t = useT();
  if (!g) return null;
  // Porcentaje de la ganancia esperada que ya se cobró
  const pct = g.esperada > 0 ? Math.min(100, Math.round((g.cobrada / g.esperada) * 100)) : 0;
  return (
    <section className="tarjeta-caja relleno ganancia" aria-labelledby="titulo-ganancia">
      <h2 id="titulo-ganancia">{t('est.ganancia')}</h2>
      <p className="texto-debil">{t('est.gananciaDesc')}</p>
      {g.esperada === 0 ? (
        <p className="texto-debil">{t('est.sinGanancia')}</p>
      ) : (
        <>
          <dl className="ganancia-cifras">
            <div><dt>{t('est.gananciaEsperada')}</dt><dd className="monto">{pesos(g.esperada)}</dd></div>
            <div><dt>{t('est.gananciaCobrada')}</dt><dd className="monto positivo">{pesos(g.cobrada)}</dd></div>
            <div><dt>{t('est.gananciaPorCobrar')}</dt><dd className="monto">{pesos(g.por_cobrar)}</dd></div>
          </dl>
          <div className="progreso">
            <span className="progreso-texto">{t('est.gananciaPct', { n: pct })}</span>
            <div className="progreso-barra" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('est.gananciaCobrada')}>
              <span style={{ width: `${pct}%` }} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}

export default Estadistica;
