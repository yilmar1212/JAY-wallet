import Icono from './Icono';
import { cambiarTema, useTema } from '../tema';
import { useT } from '../i18n';

// Interruptor de modo oscuro. aria-pressed le dice al lector de pantalla si está activado.
function BotonTema({ className = '' }) {
  const tema = useTema();
  const oscuro = tema === 'oscuro';
  const t = useT();
  return (
    <button
      type="button"
      className={`boton-tema ${className}`}
      aria-pressed={oscuro}
      onClick={() => cambiarTema(oscuro ? 'claro' : 'oscuro')}
      title={oscuro ? t('tema.aDia') : t('tema.aOscuro')}
    >
      <Icono nombre={oscuro ? 'sol' : 'luna'} />
      <span className="sr-only">{t('tema.oscuro')}</span>
    </button>
  );
}

export default BotonTema;
