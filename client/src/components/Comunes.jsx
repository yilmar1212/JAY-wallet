import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import Icono from './Icono';
import BotonTema from './BotonTema';
import BotonIdioma from './BotonIdioma';
import { useT } from '../i18n';
import { ESTADOS } from '../utils/formato';

// Encabezado de cada pantalla: barra verde en celular, blanca en escritorio
export function Encabezado({ titulo, volver, children }) {
  const t = useT();
  // Título de la pestaña distinto en cada pantalla (WCAG 2.4.2)
  useEffect(() => { document.title = `${titulo} · JAY-wallet`; }, [titulo]);
  return (
    <header className="encabezado">
      {volver && (
        <Link to={volver} className="encabezado-volver">
          <Icono nombre="atras" />
          <span className="sr-only">{t('comun.volver')}</span>
        </Link>
      )}
      <h1>{titulo}</h1>
      {children && <div className="encabezado-acciones">{children}</div>}
      <BotonIdioma />
      <BotonTema />
    </header>
  );
}

// Estado con ícono + palabra + color
export function Estado({ estado }) {
  const t = useT();
  const clave = ESTADOS[estado] ? estado : 'sin_prestamo';
  const e = ESTADOS[clave];
  return (
    <span className={`estado ${e.clase}`}>
      <Icono nombre={e.icono} /> {t(`estado.${clave}`)}
    </span>
  );
}

// Mensaje para estados vacíos, errores o avisos dentro de una pantalla
export function Mensaje({ icono = 'alerta', titulo, tono, children, rol }) {
  return (
    <div className={`mensaje-estado ${tono || ''}`} role={rol}>
      <Icono nombre={icono} />
      <div>
        {titulo && <p className="mensaje-titulo">{titulo}</p>}
        {children}
      </div>
    </div>
  );
}

// Error al cargar datos, con botón para reintentar
export function ErrorCarga({ error, onReintentar, titulo }) {
  const t = useT();
  return (
    <Mensaje tono="error" titulo={titulo ?? t('comun.errorCarga')} rol="alert">
      <p>{error}</p>
      <button type="button" className="btn btn-secundario" onClick={onReintentar}>{t('comun.reintentar')}</button>
    </Mensaje>
  );
}

// Bloques grises mientras cargan los datos (aria-hidden: el lector de pantalla no los lee)
export function Esqueleto({ filas = 3, alto = 72 }) {
  return (
    <div className="esqueletos" aria-hidden="true">
      {Array.from({ length: filas }, (_, i) => <div key={i} className="esqueleto" style={{ height: alto }} />)}
    </div>
  );
}

// Aviso de éxito que se puede cerrar; el texto lo anuncia la región role="status" de la pantalla
export function AvisoExito({ texto, onCerrar }) {
  const t = useT();
  if (!texto) return null;
  return (
    <p className="aviso-exito">
      <Icono nombre="check" /> <span>{texto}</span>
      <button type="button" className="aviso-cerrar" onClick={onCerrar} aria-label={t('comun.cerrarAviso')}>
        <Icono nombre="cerrar" />
      </button>
    </p>
  );
}

// Campo de formulario con etiqueta visible, ayuda y error asociados (WCAG 1.3.1, 3.3.1, 3.3.2)
export function Campo({ etiqueta, error, ayuda, opcional, prefijo, sufijo, accion, as = 'input', children, className = '', ...props }) {
  const t = useT();
  const idBase = useId();
  const id = props.id || `campo${idBase}`;
  // Ids para conectar la etiqueta, la ayuda y el error con el campo (los lee el lector de pantalla)
  const idAyuda = ayuda ? `${id}-ayuda` : undefined;
  const idError = error ? `${id}-error` : undefined;
  const Control = as;
  return (
    <div className={`campo ${className}`}>
      <label htmlFor={id}>
        {etiqueta}
        {opcional && <span className="opcional">{t('comun.opcional')}</span>}
      </label>
      {ayuda && <p id={idAyuda} className="campo-ayuda">{ayuda}</p>}
      <div className={`control ${prefijo ? 'con-prefijo' : ''} ${sufijo ? 'con-sufijo' : ''}`}>
        {prefijo && <span className="prefijo" aria-hidden="true">{prefijo}</span>}
        <Control
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={[idAyuda, idError].filter(Boolean).join(' ') || undefined}
          {...props}
        >
          {children}
        </Control>
        {sufijo && <span className="sufijo" aria-hidden="true">{sufijo}</span>}
        {accion}
      </div>
      {error && (
        <p id={idError} className="campo-error">
          <Icono nombre="alerta" /> {error}
        </p>
      )}
    </div>
  );
}

// Botón para mostrar u ocultar la contraseña. Va dentro de la caja del campo (prop "accion" de Campo),
// así queda centrado en el campo aunque haya texto de ayuda encima.
export function BotonVerClave({ visible, onCambiar }) {
  const t = useT();
  return (
    <button type="button" className="ver-clave" aria-pressed={visible} onClick={onCambiar}>
      <Icono nombre={visible ? 'ojo-tachado' : 'ojo'} />
      <span className="sr-only">{t('login.mostrarClave')}</span>
    </button>
  );
}

// Diálogo modal nativo: atrapa el foco, se cierra con Esc y devuelve el foco al cerrar
export function Dialogo({ titulo, onCerrar, children, pie, onSubmit }) {
  const ref = useRef(null);
  const idTitulo = useId();
  const t = useT();

  useEffect(() => {
    // Se guarda qué elemento tenía el foco para devolvérselo al cerrar
    const anterior = document.activeElement;
    const d = ref.current;
    d.showModal();
    return () => {
      if (d.open) d.close();
      anterior?.focus?.();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialogo"
      aria-labelledby={idTitulo}
      onCancel={(e) => { e.preventDefault(); onCerrar(); }}
    >
      <form onSubmit={onSubmit} noValidate>
        <header className="dialogo-encabezado">
          <h2 id={idTitulo}>{titulo}</h2>
          <button type="button" className="icono-btn" onClick={onCerrar} aria-label={t('comun.cerrar')}>
            <Icono nombre="cerrar" />
          </button>
        </header>
        <div className="dialogo-cuerpo">{children}</div>
        {pie && <footer className="dialogo-pie">{pie}</footer>}
      </form>
    </dialog>
  );
}
