import { useEffect } from 'react';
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
  { ruta: '/recaudo', texto: 'nav.recaudo', icono: 'recaudo' },
  { ruta: '/historial', texto: 'nav.historial', icono: 'historial' },
  { ruta: '/estadistica', texto: 'nav.estadistica', icono: 'estadistica' },
  { ruta: '/proveedor', texto: 'nav.proveedor', icono: 'proveedor' },
  { ruta: '/perfil', texto: 'nav.perfil', icono: 'perfil' },
];
// En celular solo caben 4 secciones en la barra inferior
const inferior = ['/', '/deudores', '/historial', '/estadistica'].map((r) => lateral.find((s) => s.ruta === r));

// ¿La sección está activa? /deudores/5 pertenece a "Deudores", pero /deudores/nuevo a "Crear deudor"
function esActiva(ruta, actual) {
  if (ruta === '/' || ruta === '/deudores/nuevo') return actual === ruta;
  if (ruta === '/deudores') return actual.startsWith('/deudores') && actual !== '/deudores/nuevo';
  return actual.startsWith(ruta);
}

function Enlaces({ secciones }) {
  const { pathname } = useLocation();
  const t = useT();
  return (
    <ul>
      {secciones.map((s) => (
        <li key={s.ruta}>
          {/* aria-current="page" anuncia en qué sección está la persona */}
          <Link to={s.ruta} className="nav-item" aria-current={esActiva(s.ruta, pathname) ? 'page' : undefined}>
            <Icono nombre={s.icono} />
            <span>{t(s.texto)}</span>
          </Link>
        </li>
      ))}
    </ul>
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

      {/* Barra inferior: visible solo en celular */}
      <nav className="inferior" aria-label={t('nav.principalCelular')}>
        <Enlaces secciones={inferior} />
      </nav>
    </div>
  );
}

export default AppLayout;
