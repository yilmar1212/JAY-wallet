import { useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icono from '../components/Icono';
import FilaDeudor from '../components/FilaDeudor';
import { Encabezado, Mensaje, ErrorCarga, Esqueleto, AvisoExito } from '../components/Comunes';
import { useDatos } from '../hooks/useApi';
import { normalizar } from '../utils/formato';
import { useT } from '../i18n';

// Filtros por estado (el texto es una clave de traducción)
const FILTROS = [
  { id: 'todos', texto: 'deudores.todos' },
  { id: 'por_vencer', texto: 'estado.por_vencer' },
  { id: 'en_mora', texto: 'estado.en_mora' },
  { id: 'pagado', texto: 'estado.pagado' },
];

// Pantalla 3 · Deudores
function Deudores() {
  const { datos, cargando, error, recargar } = useDatos('/api/deudores');
  const location = useLocation();
  const t = useT();
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [aviso, setAviso] = useState(location.state?.aviso || '');
  const deudores = useMemo(() => datos?.deudores ?? [], [datos]);

  // Cuántos deudores hay en cada estado (el número que aparece en cada filtro)
  const conteo = useMemo(() => {
    const c = { todos: deudores.length };
    for (const d of deudores) c[d.estado] = (c[d.estado] || 0) + 1;
    return c;
  }, [deudores]);

  // Deudores que cumplen el filtro y la búsqueda (por nombre sin tildes, documento o teléfono)
  const visibles = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return deudores.filter((d) =>
      (filtro === 'todos' || d.estado === filtro) &&
      (!q || normalizar(d.nombre).includes(q) || (d.documento || '').includes(q) || (d.telefono || '').includes(q))
    );
  }, [deudores, busqueda, filtro]);

  // Mensaje para lectores de pantalla cuando cambia la lista
  const resumen = cargando
    ? t('deudores.cargando')
    : t(deudores.length === 1 ? 'deudores.mostrando1' : 'deudores.mostrandoN', { n: visibles.length, total: deudores.length });

  return (
    <>
      <Encabezado titulo={t('nav.deudores')}>
        <Link to="/deudores/nuevo" className="btn btn-primario solo-escritorio">
          <Icono nombre="mas" /> {t('deudores.nuevo')}
        </Link>
      </Encabezado>

      <div className="contenido con-fab">
        {/* Buscador y filtros */}
        <div className="herramientas">
          <div className="campo">
            <label htmlFor="buscar-deudor">{t('deudores.buscar')}</label>
            <div className="control con-prefijo">
              <span className="prefijo" aria-hidden="true"><Icono nombre="buscar" /></span>
              <input
                id="buscar-deudor"
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder={t('deudores.buscarPh')}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="filtros" role="group" aria-label={t('deudores.filtrar')}>
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                className="chip"
                aria-pressed={filtro === f.id}
                onClick={() => setFiltro(f.id)}
              >
                {t(f.texto)} <span className="chip-conteo">{conteo[f.id] || 0}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Anuncia al lector de pantalla cuántos resultados hay, o el aviso de éxito */}
        <p className="sr-only" role="status">{aviso || resumen}</p>
        <AvisoExito texto={aviso} onCerrar={() => setAviso('')} />

        {/* Estados posibles: cargando, error, sin deudores, sin resultados o la lista */}
        {cargando && <Esqueleto />}
        {!cargando && error && <ErrorCarga error={error} onReintentar={recargar} titulo={t('deudores.errorCarga')} />}

        {!cargando && !error && deudores.length === 0 && (
          <Mensaje icono="deudores" titulo={t('deudores.vacio')}>
            <p>{t('deudores.vacioDesc')}</p>
            <Link to="/deudores/nuevo" className="btn btn-primario">{t('deudores.agregar')}</Link>
          </Mensaje>
        )}

        {!cargando && !error && deudores.length > 0 && visibles.length === 0 && (
          <Mensaje icono="buscar" titulo={t('deudores.sinResultados')}>
            <p>{t('deudores.sinResultadosDesc')}</p>
            <button type="button" className="btn btn-secundario" onClick={() => { setBusqueda(''); setFiltro('todos'); }}>
              {t('deudores.verTodos')}
            </button>
          </Mensaje>
        )}

        {!cargando && !error && visibles.length > 0 && (
          <ul className="lista-deudores" aria-label={t('deudores.lista')}>
            {visibles.map((d) => <FilaDeudor key={d.id} deudor={d} />)}
          </ul>
        )}
      </div>

      {/* Botón flotante para crear deudor (solo en celular) */}
      <Link to="/deudores/nuevo" className="fab">
        <Icono nombre="mas" />
        <span className="sr-only">{t('deudores.nuevo')}</span>
      </Link>
    </>
  );
}

export default Deudores;
