'use client';

import { getSupabase, MENSAJE_SIN_CONFIG } from './supabase';
import type { Result } from './types';

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validarCredenciales(email: string, password: string): { email?: string; password?: string } {
  const e: { email?: string; password?: string } = {};
  if (!email.trim()) e.email = 'Ingresá tu email.';
  else if (!RE_EMAIL.test(email.trim())) e.email = 'El email no tiene un formato válido.';
  if (!password) e.password = 'Ingresá tu contraseña.';
  return e;
}

function traducirError(msg: string, status?: number): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Email o contraseña incorrectos.';
  if (m.includes('email not confirmed')) return 'El email todavía no fue confirmado. Revisalo en el panel de Supabase.';
  if (status === 429 || m.includes('rate limit')) return 'Demasiados intentos. Esperá unos minutos y volvé a probar.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Sin conexión con el servidor. Revisá tu red.';
  return 'No se pudo iniciar sesión. Intentá de nuevo.';
}

export async function iniciarSesion(email: string, password: string): Promise<Result<true>> {
  const sb = getSupabase();
  if (!sb) return { data: null, error: MENSAJE_SIN_CONFIG };
  try {
    const { error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) return { data: null, error: traducirError(error.message, error.status) };
    return { data: true, error: null };
  } catch (e) {
    return { data: null, error: traducirError(e instanceof Error ? e.message : '') };
  }
}

export async function cerrarSesion(): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  // scope 'local': cierra este dispositivo aunque falle la red.
  await sb.auth.signOut({ scope: 'local' }).catch(() => undefined);
}
