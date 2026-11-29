import { useSyncExternalStore } from 'react';

// Tema claro u oscuro. Si la persona no ha elegido, se respeta la preferencia de su sistema.
// El tema se aplica como atributo data-tema en <html>; el CSS cambia los colores con él.
const CLAVE = 'tema_jaywallet';
const oyentes = new Set();
const sistemaOscuro = window.matchMedia('(prefers-color-scheme: dark)');

const leerGuardado = () => {
  try { return localStorage.getItem(CLAVE); } catch { return null; }
};

export const temaActual = () =>
  leerGuardado() || (sistemaOscuro.matches ? 'oscuro' : 'claro');

const aplicar = () => {
  document.documentElement.dataset.tema = temaActual();
  oyentes.forEach((fn) => fn());
};

export function cambiarTema(tema) {
  try { localStorage.setItem(CLAVE, tema); } catch { /* sin almacenamiento: dura solo esta visita */ }
  aplicar();
}

// Si cambia la preferencia del sistema y la persona no eligió una, la seguimos
sistemaOscuro.addEventListener('change', () => { if (!leerGuardado()) aplicar(); });

export function useTema() {
  return useSyncExternalStore((fn) => { oyentes.add(fn); return () => oyentes.delete(fn); }, temaActual);
}

aplicar();
