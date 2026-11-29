import { useEffect, useState } from 'react';
import {
  avisarVencimientos, avisoDePrueba, avisosSoportados, pedirPermisoAvisos, permisoAvisos, DIAS_ANTICIPACION,
} from '../utils/avisos';
import { useT } from '../i18n';

// Tarjeta para activar los avisos de vencimiento y, si ya están activos, enviarlos (una vez al día).
function AvisosVencimiento({ deudores }) {
  const [permiso, setPermiso] = useState(permisoAvisos);
  const [mensaje, setMensaje] = useState('');
  const t = useT();

  // Cada vez que llegan los deudores, avisa los cobros pendientes (máximo una vez al día)
  useEffect(() => {
    if (deudores) avisarVencimientos(deudores).catch(() => {});
  }, [deudores]);

  // Si el navegador no soporta avisos o ya están activados, la tarjeta no se muestra
  if (!avisosSoportados() || permiso === 'granted') return null;

  // Al activar: pedir permiso, mandar un aviso de prueba y revisar los cobros de una vez
  const activar = async () => {
    const resultado = await pedirPermisoAvisos();
    setPermiso(resultado);
    if (resultado === 'granted') {
      await avisoDePrueba().catch(() => {});
      if (deudores) await avisarVencimientos(deudores, { forzar: true }).catch(() => {});
    } else {
      setMensaje(t('avisos.sinPermiso'));
    }
  };

  return (
    <section className="resumen-tarjeta avisos" aria-labelledby="titulo-avisos">
      <h2 id="titulo-avisos" className="seccion-h">{t('avisos.titulo')}</h2>
      <p className="resumen-pie">
        {t('avisos.desc', { dias: DIAS_ANTICIPACION })}
      </p>
      {permiso === 'denied' ? (
        <p className="resumen-pie" role="status">
          {mensaje || t('avisos.bloqueados')}
        </p>
      ) : (
        <button type="button" className="btn btn-secundario" onClick={activar}>{t('avisos.activar')}</button>
      )}
    </section>
  );
}

export default AvisosVencimiento;
