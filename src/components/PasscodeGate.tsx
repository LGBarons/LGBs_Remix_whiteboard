import React, { useState, useEffect, useRef } from 'react';
import { Lock, Eye, EyeOff, ArrowRight, ShieldAlert, Users, ShieldCheck } from 'lucide-react';
import LegalFooter from './LegalFooter.js';
import { AuthSession } from '../types.js';
import {
  ADMIN_GOOGLE_EMAIL,
  authFetch,
  ensureAuthResetEpoch,
  setAuthToken,
  clearLegacyAuthStorage,
} from '../lib/authClient.js';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from '../lib/firebase.js';

interface PasscodeGateProps {
  children: React.ReactNode;
  session: AuthSession | null;
  onSessionChange: (session: AuthSession | null) => void;
}

export default function PasscodeGate({ children, session, onSessionChange }: PasscodeGateProps) {
  const [groupName, setGroupName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [isSubmittingGroup, setIsSubmittingGroup] = useState(false);
  const [isSubmittingGoogle, setIsSubmittingGoogle] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sessionRef = useRef<AuthSession | null>(session);
  sessionRef.current = session;

  useEffect(() => {
    let isMounted = true;
    let unsubscribeAuth: (() => void) | null = null;

    const bootstrapAuth = async () => {
      try {
        const wasReset = ensureAuthResetEpoch();
        if (wasReset) {
          clearLegacyAuthStorage();
          setAuthToken(null);
          await signOut(auth).catch(() => {});
          await authFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
          if (isMounted) {
            onSessionChange(null);
          }
        } else {
          // Check existing HttpOnly server session cookie
          try {
            const res = await authFetch('/api/auth/session');
            if (res.ok) {
              const data = await res.json();
              if (isMounted && data.authenticated && data.session) {
                onSessionChange(data.session as AuthSession);
              }
            }
          } catch {
            // Ignore transient boot error
          }
        }
      } finally {
        if (isMounted) {
          setIsChecking(false);
        }
      }

      // Listen for Firebase Google Auth changes (for Admin restore)
      unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
        if (!isMounted || !fbUser) return;
        const email = fbUser.email?.toLowerCase() || '';
        if (email !== ADMIN_GOOGLE_EMAIL || !fbUser.emailVerified) {
          await signOut(auth).catch(() => {});
          return;
        }
        // Already authenticated as admin on server session
        if (sessionRef.current?.isAdmin) return;

        try {
          const idToken = await fbUser.getIdToken();
          const res = await authFetch('/api/auth/admin-google', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.token) setAuthToken(data.token);
            if (isMounted && data.session) {
              onSessionChange(data.session as AuthSession);
            }
          }
        } catch {
          // User can click button manually if restore fails
        }
      });
    };

    bootstrapAuth();

    return () => {
      isMounted = false;
      if (unsubscribeAuth) unsubscribeAuth();
    };
  }, [onSessionChange]);

  const triggerShake = () => {
    const element = document.getElementById('passcode-card');
    if (element) {
      element.classList.add('animate-shake');
      setTimeout(() => element.classList.remove('animate-shake'), 500);
    }
  };

  const handleGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmittingGroup(true);

    try {
      const res = await authFetch('/api/group-logins/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groupName: groupName.trim(),
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Anmeldung fehlgeschlagen.');
        triggerShake();
        return;
      }

      if (data.token) {
        setAuthToken(data.token);
      }
      setPassword('');
      onSessionChange(data.session as AuthSession);
    } catch {
      setError('Verbindung zum Server fehlgeschlagen. Bitte versuchen Sie es erneut.');
      triggerShake();
    } finally {
      setIsSubmittingGroup(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setError(null);
    setIsSubmittingGoogle(true);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      const email = user.email?.toLowerCase() || '';

      if (!user.emailVerified || email !== ADMIN_GOOGLE_EMAIL) {
        await signOut(auth).catch(() => {});
        setError(`Zugriff verweigert: Nur ${ADMIN_GOOGLE_EMAIL} ist als Administrator zugelassen.`);
        triggerShake();
        return;
      }

      const idToken = await user.getIdToken(true);
      const res = await authFetch('/api/auth/admin-google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await signOut(auth).catch(() => {});
        setError(data.error || 'Google-Administrator-Anmeldung fehlgeschlagen.');
        triggerShake();
        return;
      }

      if (data.token) {
        setAuthToken(data.token);
      }
      onSessionChange(data.session as AuthSession);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Google-Anmeldung wurde abgebrochen.');
      } else if (code === 'auth/popup-blocked') {
        setError('Das Anmeldefenster wurde vom Browser blockiert. Bitte Pop-ups zulassen.');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'diese Domain';
        setError(`Domain nicht autorisiert (${host}): Bitte diese Domain in der Firebase Console unter Authentication → Settings → Authorized domains eintragen.`);
      } else {
        setError(`Google-Anmeldung fehlgeschlagen${code ? ` (${code})` : ''}. Bitte versuchen Sie es erneut.`);
      }
    } finally {
      setIsSubmittingGoogle(false);
    }
  };

  const isLocalAutostart =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('autostart') === '1' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  if (isLocalAutostart) {
    return <>{children}</>;
  }

  if (isChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (session) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen w-screen flex flex-col justify-between bg-slate-50 pt-6 pb-20 px-6 md:pt-12 md:pb-24 md:px-12 overflow-y-auto relative overflow-hidden">
      {/* Background image layer with 80% opacity */}
      <div
        className="absolute inset-0 z-0 opacity-80 pointer-events-none bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/bgblue.png')" }}
      />

      {/* Top spacer */}
      <div className="relative z-10" />

      {/* Main Card */}
      <div className="w-full max-w-md mx-auto my-auto relative z-10">
        <div
          id="passcode-card"
          className="bg-white rounded-3xl border border-slate-200/80 shadow-xl shadow-slate-100 p-8 relative overflow-hidden transition-all duration-300"
        >
          {/* Accent decoration */}
          <div className="absolute top-0 inset-x-0 h-2 bg-gradient-to-r from-indigo-500 to-indigo-600" />

          {/* Icon Header */}
          <div className="flex flex-col items-center text-center mb-7">
            <div className="w-14 h-14 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 mb-4 shadow-sm">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-800 font-display tracking-tight">
              Geschützter Zugang
            </h2>
            <p className="text-xs text-slate-500 mt-1.5 max-w-xs leading-relaxed">
              Alle bisherigen Sitzungen wurden zurückgesetzt. Bitte melden Sie sich über einen Gruppen-Login oder als Google-Administrator an.
            </p>
          </div>

          <form onSubmit={handleGroupSubmit} className="space-y-4">
            {/* Group Name input */}
            <div>
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                Gruppenname
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-3.5 text-slate-400">
                  <Users className="w-4 h-4" />
                </span>
                <input
                  type="text"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="z.B. Projektteam-Alpha"
                  className="w-full pl-10 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm font-medium transition-all"
                  required
                  autoFocus
                />
              </div>
            </div>

            {/* Group Password input */}
            <div>
              <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1.5">
                Gruppen-Passwort
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-sm font-medium transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Passwort anzeigen"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-xs flex items-center gap-2.5 shadow-xs">
                <ShieldAlert className="w-4 h-4 shrink-0 text-red-500" />
                <span className="font-semibold">{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmittingGroup || isSubmittingGoogle || !groupName.trim() || !password}
              className="w-full py-3 bg-slate-800 hover:bg-indigo-600 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-lg hover:shadow-indigo-100 transition-all cursor-pointer flex items-center justify-center gap-2 group"
            >
              <span>{isSubmittingGroup ? 'Prüfe Zugang...' : 'Mit Gruppen-Login anmelden'}</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </form>

          {/* Divider */}
          <div className="relative flex py-5 items-center">
            <div className="flex-grow border-t border-slate-200" />
            <span className="flex-shrink mx-3 text-[10px] text-slate-400 font-bold uppercase tracking-wider">
              Administrator
            </span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          {/* Exclusive Google Admin Login */}
          <button
            type="button"
            onClick={handleGoogleAdminLogin}
            disabled={isSubmittingGoogle || isSubmittingGroup}
            className="w-full py-3 px-4 bg-white hover:bg-slate-50 border border-slate-200 hover:border-indigo-300 disabled:opacity-50 text-slate-800 font-bold text-xs rounded-xl shadow-sm transition-all cursor-pointer flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>
              {isSubmittingGoogle ? 'Google-Anmeldung läuft...' : 'Admin-Login mit Google'}
            </span>
          </button>

          <p className="mt-3 text-[10px] text-center text-slate-400 flex items-center justify-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-indigo-500" />
            <span>Admin-Zugang exklusiv für {ADMIN_GOOGLE_EMAIL}</span>
          </p>
        </div>
      </div>

      {/* Embedded Legal Footer */}
      <div className="relative z-10">
        <LegalFooter />
      </div>
    </div>
  );
}
