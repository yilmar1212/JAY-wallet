import { useCallback, useSyncExternalStore } from 'react';
import es from './es';
import en from './en';

// Localización e internacionalización (requisito 18).
// Mismo patrón que tema.js: el idioma elegido se guarda en el navegador y todas las pantallas se actualizan.
// Si la persona no ha elegido, se usa el idioma de su navegador (español por defecto).
const DICCIONARIOS = { es, en };
export const IDIOMAS = [
  { codigo: 'es', nombre: 'Español', locale: 'es-CO' },
  { codigo: 'en', nombre: 'English', locale: 'en-US' },
];

const CLAVE = 'idioma_jaywallet';
const oyentes = new Set();

const leerGuardado = () => {
  try { return localStorage.getItem(CLAVE); } catch { return null; }
};

export const idiomaActual = () => {
  const guardado = leerGuardado();
  if (DICCIONARIOS[guardado]) return guardado;
  return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'es';
};

// Formato regional de fechas y números: es-CO usa "15 dic" y "$ 250.000"; en-US "Dec 15" y "COP 250,000"
export const localeActual = () => IDIOMAS.find((i) => i.codigo === idiomaActual()).locale;

const aplicar = () => {
  document.documentElement.lang = idiomaActual();
  oyentes.forEach((fn) => fn());
};

export function cambiarIdioma(codigo) {
  try { localStorage.setItem(CLAVE, codigo); } catch { /* sin almacenamiento: dura solo esta visita */ }
  aplicar();
}

// Traduce una clave ('nav.inicio'). Las variables van entre llaves: 'Hola, {nombre}'.
// Si falta una traducción en inglés, se muestra la de español.
export function traducir(clave, variables = {}, idioma = idiomaActual()) {
  const texto = DICCIONARIOS[idioma][clave] ?? DICCIONARIOS.es[clave] ?? clave;
  return texto.replace(/\{(\w+)\}/g, (_, v) => variables[v] ?? '');
}

export function useIdioma() {
  return useSyncExternalStore((fn) => { oyentes.add(fn); return () => oyentes.delete(fn); }, idiomaActual);
}

// const t = useT();  t('login.titulo')
export function useT() {
  const idioma = useIdioma();
  return useCallback((clave, variables) => traducir(clave, variables, idioma), [idioma]);
}

aplicar();
