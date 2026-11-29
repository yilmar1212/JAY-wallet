import { cambiarIdioma, useIdioma, useT } from '../i18n';

// Cambia entre español e inglés. Muestra el idioma al que se va a cambiar (ES / EN).
function BotonIdioma({ className = '' }) {
  const idioma = useIdioma();
  const t = useT();
  // Idioma al que se cambia al tocar el botón
  const siguiente = idioma === 'es' ? 'en' : 'es';
  return (
    <button
      type="button"
      className={`boton-tema boton-idioma ${className}`}
      onClick={() => cambiarIdioma(siguiente)}
      title={t('idioma.cambiar')}
      lang={siguiente}
    >
      <span aria-hidden="true">{siguiente.toUpperCase()}</span>
      <span className="sr-only">{t('idioma.cambiar')}</span>
    </button>
  );
}

export default BotonIdioma;
