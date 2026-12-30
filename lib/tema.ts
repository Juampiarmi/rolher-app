/**
 * Tema visual (solo presentación): Modo Claro (A) por defecto, Modo Oscuro (B) a elección.
 * La elección vive en localStorage de cada dispositivo; no toca ningún dato.
 */
export type Tema = 'claro' | 'oscuro';
export const CLAVE_TEMA = 'rolher-tema';

/** Color de la barra del navegador / estado del celular según tema y app. */
export const COLOR_BARRA = {
  claro: { rolher: '#F5F6F8', gea: '#F3EEE7' },
  oscuro: { rolher: '#0B1220', gea: '#0B1220' },
} as const;

/**
 * Script que corre en <head> antes de pintar: aplica el tema guardado y la app (RolHer / GEA)
 * según la ruta, así no hay parpadeo blanco al recargar en oscuro.
 */
export const SCRIPT_TEMA = `(function(){try{var d=document.documentElement;var t=localStorage.getItem('${CLAVE_TEMA}');var o=t==='oscuro';d.classList.toggle('dark',o);var g=location.pathname.indexOf('/hotel-interno')===0;d.setAttribute('data-app',g?'gea':'rolher');var c=o?'${COLOR_BARRA.oscuro.rolher}':(g?'${COLOR_BARRA.claro.gea}':'${COLOR_BARRA.claro.rolher}');var m=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<m.length;i++)m[i].setAttribute('content',c);}catch(e){}})();`;

export function leerTema(): Tema {
  if (typeof document === 'undefined') return 'claro';
  return document.documentElement.classList.contains('dark') ? 'oscuro' : 'claro';
}

export function colorBarra(tema: Tema, gea: boolean): string {
  return COLOR_BARRA[tema][gea ? 'gea' : 'rolher'];
}

/** Aplica el tema con una transición corta de colores y lo recuerda en el dispositivo. */
export function aplicarTema(tema: Tema, gea: boolean) {
  const d = document.documentElement;
  d.classList.add('cambiando-tema');
  d.classList.toggle('dark', tema === 'oscuro');
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', colorBarra(tema, gea)));
  try {
    localStorage.setItem(CLAVE_TEMA, tema);
  } catch {
    /* modo privado: el tema dura hasta recargar */
  }
  window.setTimeout(() => d.classList.remove('cambiando-tema'), 320);
}
