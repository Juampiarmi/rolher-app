'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Loader2, LogIn } from 'lucide-react';
import { Field } from '@/components/ui';
import { ConfigBanner } from '@/components/ConfigBanner';
import { iniciarSesion, validarCredenciales } from '@/lib/auth';
import { destinoSeguro, supabaseConfigurado } from '@/lib/env';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [tocados, setTocados] = useState({ email: false, password: false });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errores = useMemo(() => validarCredenciales(email, password), [email, password]);
  const valido = !errores.email && !errores.password && supabaseConfigurado;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTocados({ email: true, password: true });
    if (!valido || enviando) return;
    setEnviando(true);
    setError(null);
    const res = await iniciarSesion(email, password);
    if (res.error !== null) {
      setEnviando(false);
      setError(res.error);
      return;
    }
    // Navegación completa: el middleware valida la cookie de sesión recién creada.
    const next = new URLSearchParams(window.location.search).get('next');
    window.location.replace(destinoSeguro(next));
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-slate-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-900 text-lg font-bold text-white">R</span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">RolHer</h1>
          <p className="mt-1 text-sm text-slate-500">Gestión financiera y de flota</p>
        </div>

        <ConfigBanner />

        <form onSubmit={onSubmit} noValidate className="card space-y-4 p-5 sm:p-6">
          <Field label="Email" htmlFor="email" error={tocados.email ? errores.email : undefined}>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTocados((t) => ({ ...t, email: true }))}
              aria-invalid={Boolean(tocados.email && errores.email) || undefined}
              className={`input ${tocados.email && errores.email ? 'input-error' : ''}`}
            />
          </Field>

          <Field label="Contraseña" htmlFor="password" error={tocados.password ? errores.password : undefined}>
            <div className="relative">
              <input
                id="password"
                type={verPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => setTocados((t) => ({ ...t, password: true }))}
                aria-invalid={Boolean(tocados.password && errores.password) || undefined}
                className={`input pr-12 ${tocados.password && errores.password ? 'input-error' : ''}`}
              />
              <button
                type="button"
                onClick={() => setVerPassword((v) => !v)}
                className="absolute inset-y-0 right-0 grid w-12 place-items-center text-slate-400 hover:text-slate-700"
                aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {verPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </Field>

          {error && (
            <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              {error}
            </p>
          )}

          <button type="submit" disabled={!valido || enviando} className="btn-primary w-full">
            {enviando ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <LogIn className="h-5 w-5" aria-hidden />}
            {enviando ? 'Ingresando…' : 'Ingresar'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-500">
          Acceso solo por invitación. Pedile tu usuario al administrador.
        </p>
      </div>
    </div>
  );
}
