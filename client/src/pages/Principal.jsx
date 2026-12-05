import { Link } from 'react-router-dom';
import Icono from '../components/Icono';
import FilaDeudor from '../components/FilaDeudor';
import TasaCambio from '../components/TasaCambio';
import AvisosVencimiento from '../components/AvisosVencimiento';
import { Encabezado, ErrorCarga, Esqueleto, Mensaje } from '../components/Comunes';
import { useDatos } from '../hooks/useApi';
import { obtenerUsuario } from '../api';
import { pesos } from '../utils/formato';
import { useT } from '../i18n';

// Pantalla 2 · Principal
function Principal() {
  // Dos consultas en paralelo: el resumen (estadísticas) y la lista de deudores
  const est = useDatos('/api/estadisticas');
  const deu = useDatos('/api/deudores');
  const usuario = obtenerUsuario();
  const t = useT();
  // Solo el primer nombre para el saludo
  const nombre = usuario?.nombre?.split(' ')[0];

  // Próximos cobros: primero los vencidos, luego los que vencen antes
  const proximos = (deu.datos?.deudores ?? [])
    .filter((d) => d.estado === 'en_mora' || d.estado === 'por_vencer')
    .sort((a, b) => a.proximo_vencimiento.localeCompare(b.proximo_vencimiento))
    .slice(0, 4);

  // Atajo para las cifras del resumen
  const e = est.datos?.estadisticas;

  return (
    <>
      <Encabezado titulo={nombre ? t('principal.holaNombre', { nombre }) : t('principal.hola')} />

      <div className="contenido">
        {/* Resumen: me deben, disponible y préstamos en mora */}
        <section aria-label={t('principal.resumen')}>
          {est.cargando && <Esqueleto filas={1} alto={120} />}
          {est.error && <ErrorCarga error={est.error} onReintentar={est.recargar} />}
          {e && (
            <div className="resumen">
              <div className="resumen-principal">
                <p className="resumen-etiqueta">{t('principal.meDeben')}</p>
                <p className="resumen-cifra">{pesos(e.me_deben)}</p>
                <p className="resumen-pie">
                  {t(e.prestamos.activos === 1 ? 'principal.prestamoActivo' : 'principal.prestamosActivos', { n: e.prestamos.activos })}
                </p>
              </div>
              <div className="resumen-tarjeta">
                <p className="resumen-etiqueta">{t('principal.disponible')}</p>
                {e.capital > 0 ? (
                  <>
                    <p className="resumen-cifra">{pesos(e.disponible)}</p>
                    <p className="resumen-pie">{t('principal.porcentajeCapital', { n: Math.round((e.disponible / e.capital) * 100) })}</p>
                  </>
                ) : (
                  <p className="resumen-pie"><Link to="/proveedor">{t('principal.registraCapital')}</Link> {t('principal.paraCalcular')}</p>
                )}
              </div>
              <div className="resumen-tarjeta">
                <p className="resumen-etiqueta">{t('principal.enMora')}</p>
                <p className="resumen-cifra">{e.prestamos.en_mora}</p>
                {e.prestamos.en_mora > 0
                  ? <p className="resumen-pie alerta-texto"><Icono nombre="alerta" /> {t('principal.requierenCobro')}</p>
                  : <p className="resumen-pie">{t('principal.todoAlDia')}</p>}
              </div>
            </div>
          )}
        </section>

        {/* API externa: tasa de cambio del día */}
        <TasaCambio />

        {/* Tarjeta para activar las notificaciones de vencimiento */}
        <AvisosVencimiento deudores={deu.datos?.deudores} />

        {/* Accesos rápidos (en celular se ocultan los que ya están en la barra inferior) */}
        <section aria-labelledby="titulo-accesos">
          <h2 id="titulo-accesos" className="seccion-h">{t('principal.accesos')}</h2>
          <ul className="accesos">
            <li className="solo-movil"><Link to="/recaudo" className="acceso"><span className="acceso-icono" aria-hidden="true"><Icono nombre="recaudo" /></span><span><span className="acceso-titulo">{t('nav.recaudo')}</span><span className="acceso-desc">{t('principal.recaudoDesc')}</span></span></Link></li>
            <li className="solo-movil"><Link to="/perfil" className="acceso"><span className="acceso-icono" aria-hidden="true"><Icono nombre="perfil" /></span><span><span className="acceso-titulo">{t('nav.perfil')}</span><span className="acceso-desc">{t('principal.perfilDesc')}</span></span></Link></li>
            <li><Link to="/deudores/nuevo" className="acceso"><span className="acceso-icono" aria-hidden="true"><Icono nombre="crear-deudor" /></span><span><span className="acceso-titulo">{t('nav.crearDeudor')}</span><span className="acceso-desc">{t('principal.crearDeudorDesc')}</span></span></Link></li>
            <li><Link to="/proveedor" className="acceso"><span className="acceso-icono" aria-hidden="true"><Icono nombre="proveedor" /></span><span><span className="acceso-titulo">{t('nav.proveedor')}</span><span className="acceso-desc">{t('principal.proveedorDesc')}</span></span></Link></li>
            <li className="solo-escritorio"><Link to="/deudores" className="acceso"><span className="acceso-icono" aria-hidden="true"><Icono nombre="deudores" /></span><span><span className="acceso-titulo">{t('nav.deudores')}</span><span className="acceso-desc">{t('principal.deudoresDesc')}</span></span></Link></li>
            <li className="solo-escritorio"><Link to="/historial" className="acceso"><span className="acceso-icono" aria-hidden="true"><Icono nombre="historial" /></span><span><span className="acceso-titulo">{t('nav.historial')}</span><span className="acceso-desc">{t('principal.historialDesc')}</span></span></Link></li>
          </ul>
        </section>

        {/* Los 4 cobros más urgentes: primero los vencidos */}
        <section aria-labelledby="titulo-cobros">
          <div className="seccion-titulo">
            <h2 id="titulo-cobros" className="seccion-h">{t('principal.proximosCobros')}</h2>
            <Link to="/deudores" className="enlace-ver">{t('principal.verTodos')}<span className="sr-only">{t('principal.losDeudores')}</span></Link>
          </div>
          {deu.cargando && <Esqueleto filas={2} />}
          {deu.error && <ErrorCarga error={deu.error} onReintentar={deu.recargar} />}
          {deu.datos && proximos.length === 0 && (
            <Mensaje icono="check" titulo={t('principal.sinCobros')}>
              <p>{t('principal.sinCobrosDesc')}</p>
            </Mensaje>
          )}
          {proximos.length > 0 && (
            <ul className="lista-deudores compacta">
              {proximos.map((d) => <FilaDeudor key={d.id} deudor={d} conTelefono={false} />)}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

export default Principal;
