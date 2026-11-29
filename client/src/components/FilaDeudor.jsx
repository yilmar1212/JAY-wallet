import { Link } from 'react-router-dom';
import { Estado } from './Comunes';
import { pesos, iniciales, detalleDeudor, montoDeudor } from '../utils/formato';
import { useT } from '../i18n';

// Una fila de deudor: toda la tarjeta es un enlace a "Info deudor"
function FilaDeudor({ deudor: d, conTelefono = true }) {
  // Monto que se muestra: saldo pendiente si debe, monto prestado si ya pagó, nada si no tiene préstamos
  const valor = montoDeudor(d);
  const t = useT();
  return (
    <li>
      <Link to={`/deudores/${d.id}`} className="fila-deudor">
        {/* Círculo con las iniciales (decorativo) */}
        <span className="avatar" aria-hidden="true">{iniciales(d.nombre)}</span>
        <span className="fila-datos">
          <span className="fila-nombre">{d.nombre}</span>
          <span className="fila-detalle">{detalleDeudor(d)}</span>
        </span>
        {/* El teléfono solo se muestra en la lista completa, no en Principal */}
        {conTelefono && <span className="fila-telefono">{d.telefono || '—'}</span>}
        <span className="fila-lado">
          {valor !== null ? (
            <span className="monto">
              <span className="sr-only">{d.estado === 'pagado' ? t('fila.montoPrestado') : t('fila.saldoPendiente')}</span>
              {pesos(valor)}
            </span>
          ) : (
            <span className="monto sin-monto" aria-hidden="true">—</span>
          )}
          <Estado estado={d.estado} />
        </span>
      </Link>
    </li>
  );
}

export default FilaDeudor;
