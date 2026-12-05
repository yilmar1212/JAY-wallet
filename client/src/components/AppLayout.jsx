import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Icono from './Icono';
import Logo from './Logo';
import { cerrarSesion, obtenerToken } from '../api';
import { useT } from '../i18n';
import './AppLayout.css';
import '../styles/pantallas.css';
import '../styles/cuotas.css';

// Menú lateral (escritorio) y barra inferior (celular), como en los wireframes
const lateral = [
  { ruta: '/', texto: 'nav.inicio', icono: 'inicio' },
  { ruta: '/deudores/nuevo', texto: 'nav.crearDeudor', icono: 'crear-deudor' },
  { ruta: '/deudores', texto: 'nav.deudores', icono: 'deudores' },
  { ruta: '/recaudo', texto: 'nav.recaudo', textoCorto: 'nav.recaudoCorto', icono: 'recaudo' },
  { ruta: '/historial', texto: 'nav.historial', icono: 'historial' },
  { ruta: '/estadistica', texto: 'nav.estadistica', icono: 'estadistica' },
  { ruta: '/proveedor', texto: 'nav.proveedor', icono: 'proveedor' },
  { ruta: '/perfil', texto: 'nav.perfil', icono: 'perfil' },
];
// En celular la barra inferior tiene 4 secciones + "Más"; el resto va en la hoja inferior de "Más".
// "Crear deudor" no va en ninguna: en celular es el botón flotante (+) de Deudores.
const porRuta = (r) => lateral.find((s) => s.ruta === r);
const inferior = ['/', '/deudores', '/recaudo', '/estadistica'].map(porRuta);
const enMas = ['/historial', '/proveedor', '/perfil'].map(porRuta);

// ¿La sección está activa? /deudores/5 pertenece a "Deudores", pero /deudores/nuevo a "Crear deudor"
function esActiva(ruta, actual) {
  if (ruta === '/' || ruta === '/deudores/nuevo') return actual === ruta;
  if (ruta === '/deudores') return actual.startsWith('/deudores') && actual !== '/deudores/nuevo';
  return actual.startsWith(ruta);
}

// Lista de enlaces del menú. corto: usa el texto corto si lo hay (barra inferior). alElegir: al tocar un enlace.
function Enlaces({ secciones, corto = false, alElegir, children }) {
  const { pathname } = useLocation();
  const t = useT();
  return (
    <ul>
      {secciones.map((s) => (
        <li key={s.ruta}>
          {/* aria-current="page" anuncia en qué sección está la persona */}
          <Link to={s.ruta} className="nav-item" aria-current={esActiva(s.ruta, pathname) ? 'page' : undefined} onClick={alElegir}>
            <Icono nombre={s.icono} />
            <span>{t(corto && s.textoCorto ? s.textoCorto : s.texto)}</span>
          </Link>
        </li>
      ))}
      {children}
    </ul>
  );
}

// Barra inferior del celular con el botón "Más", que abre una hoja inferior (bottom sheet) con las demás secciones.
// La hoja es un <dialog> modal nativo: atrapa el foco y deja inerte el resto de la página.
// Se cierra con Escape, al tocar fuera, con la X o al elegir una opción.
function BarraInferior({ onSalir }) {
  const { pathname } = useLocation();
  const t = useT();
  const botonRef = useRef(null);
  const hojaRef = useRef(null);
  // Se guarda en qué ruta se abrió: si la ruta cambia (por ejemplo con "atrás"), la hoja queda cerrada sola
  const [abiertaEn, setAbiertaEn] = useState(null);
  const abierta = abiertaEn === pathname;
  const masActivo = enMas.some((s) => esActiva(s.ruta, pathname));

  // devolverFoco: al cerrar con Escape, fuera o la X el foco vuelve a "Más".
  // Al elegir una sección no: AppLayout lleva el foco al contenido de la pantalla nueva.
  const cerrar = useCallback((devolverFoco = true) => {
    setAbiertaEn(null);
    if (devolverFoco) requestAnimationFrame(() => botonRef.current?.focus());
  }, []);

  // Abre o cierra el <dialog> según el estado
  useEffect(() => {
    const hoja = hojaRef.current;
    if (abierta && !hoja.open) hoja.showModal();
    if (!abierta && hoja.open) hoja.close();
  }, [abierta]);

  // Si la ventana pasa a tamaño escritorio con la hoja abierta, se cierra (allí la barra inferior no existe)
  useEffect(() => {
    if (!abierta) return undefined;
    const escritorio = window.matchMedia('(min-width: 900px)');
    const alCambiar = (e) => { if (e.matches) cerrar(false); };
    escritorio.addEventListener('change', alCambiar);
    return () => escritorio.removeEventListener('change', alCambiar);
  }, [abierta, cerrar]);

  return (
    <>
      <nav className="inferior" aria-label={t('nav.principalCelular')}>
        <Enlaces secciones={inferior} corto>
          <li>
            <button ref={botonRef} type="button" className={`nav-item ${masActivo ? 'activo' : ''}`}
              aria-haspopup="dialog" aria-expanded={abierta} aria-controls="hoja-mas" onClick={() => setAbiertaEn(pathname)}>
              <Icono nombre="menu" />
              <span>{t('nav.mas')}</span>
              {masActivo && <span className="sr-only">{t('nav.seccionActual')}</span>}
            </button>
          </li>
        </Enlaces>
      </nav>

      <dialog
        id="hoja-mas"
        ref={hojaRef}
        className="hoja-mas"
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-hoja-mas"
        onCancel={(e) => { e.preventDefault(); cerrar(); }}
        // Tocar fuera: el clic cae sobre el propio <dialog> (su fondo), no sobre el contenido
        onClick={(e) => { if (e.target === e.currentTarget) cerrar(); }}
        onClose={() => abiertaEn !== null && setAbiertaEn(null)}
      >
        <div className="hoja-contenido">
          <span className="hoja-agarre" aria-hidden="true" />
          <div className="hoja-cabecera">
            <h2 id="titulo-hoja-mas">{t('nav.masTitulo')}</h2>
            <button type="button" className="icono-btn" onClick={() => cerrar()} aria-label={t('comun.cerrar')}>
              <Icono nombre="cerrar" />
            </button>
          </div>
          <nav aria-label={t('nav.masTitulo')}>
            <Enlaces secciones={enMas} alElegir={() => cerrar(false)} />
          </nav>
          <button type="button" className="nav-item salir-hoja" onClick={() => { cerrar(false); onSalir(); }}>
            <Icono nombre="salir" />
            <span>{t('nav.salir')}</span>
          </button>
        </div>
      </dialog>
    </>
  );
}

// Estructura común de las pantallas privadas
function AppLayout() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const t = useT();

  // Al cambiar de pantalla, el foco va al contenido para que el lector de pantalla
  // no se quede en el menú (las apps de una sola página no recargan la página)
  useEffect(() => {
    document.getElementById('contenido')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [pathname]);

  // La protección real está en el backend; esto solo evita mostrar la pantalla sin sesión
  if (!obtenerToken()) return <Navigate to="/login" replace />;

  // Cerrar sesión: borra el token y vuelve al login
  const salir = () => {
    cerrarSesion();
    navigate('/login');
  };

  return (
    <div className="app">
      <a className="saltar" href="#contenido">{t('nav.saltar')}</a>

      {/* Menú lateral: visible solo en escritorio (ver AppLayout.css) */}
      <aside className="lateral">
        <p className="lateral-marca"><Logo tamano={36} /> Jay-wallet</p>
        <nav aria-label={t('nav.principal')}>
          <Enlaces secciones={lateral} />
        </nav>
        <button type="button" className="nav-item salir" onClick={salir}>
          <Icono nombre="salir" />
          <span>{t('nav.salir')}</span>
        </button>
      </aside>

      {/* Contenido de la pantalla actual (Outlet) */}
      <main id="contenido" className="principal" tabIndex={-1}>
        <Outlet />
      </main>

      {/* Barra inferior con "Más": visible solo en celular */}
      <BarraInferior onSalir={salir} />
    </div>
  );
}

export default AppLayout;
