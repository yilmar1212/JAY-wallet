import Logo from './Logo';
import BotonTema from './BotonTema';
import BotonIdioma from './BotonIdioma';
import { useT } from '../i18n';
import './AppLayout.css';
import '../styles/pantallas.css';

// Login y registro: panel de marca a la izquierda en escritorio, logo arriba en celular
function AuthLayout({ children }) {
  const t = useT();
  return (
    <div className="auth">
      {/* Botones de idioma y modo oscuro, fijos en la esquina */}
      <div className="esquina-botones">
        <BotonIdioma />
        <BotonTema />
      </div>
      {/* Panel de marca: logo, nombre y lema */}
      <div className="auth-marca">
        <Logo tamano={88} />
        <p className="auth-nombre">Jay-wallet</p>
        <p className="auth-lema">{t('app.lema')}</p>
      </div>
      {/* Aquí va el formulario de cada pantalla (children) */}
      <main className="auth-panel">
        <div className="auth-caja">{children}</div>
      </main>
    </div>
  );
}

export default AuthLayout;
