import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldCheck, X, ShieldAlert } from 'lucide-react';
import { AuthSession } from '../types.js';
import { ADMIN_GOOGLE_EMAIL, authFetch, setAuthToken } from '../lib/authClient.js';
import { auth, googleProvider, signInWithPopup, signOut } from '../lib/firebase.js';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (session: AuthSession) => void;
}

export default function AdminLoginModal({ isOpen, onClose, onSuccess }: AdminLoginModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleGoogleAdminLogin = async () => {
    setError(null);
    setIsLoading(true);

    try {
      const result = await signInWithPopup(auth, googleProvider);
      const user = result.user;
      const email = user.email?.toLowerCase() || '';

      if (!user.emailVerified || email !== ADMIN_GOOGLE_EMAIL) {
        await signOut(auth).catch(() => {});
        setError(`Zugriff verweigert: Nur ${ADMIN_GOOGLE_EMAIL} ist als Administrator zugelassen.`);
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
        return;
      }

      if (data.token) {
        setAuthToken(data.token);
      }
      onSuccess(data.session as AuthSession);
      onClose();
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
      setIsLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: 'spring', duration: 0.4 }}
            className="w-full max-w-md bg-white rounded-3xl border border-slate-200/80 shadow-2xl overflow-hidden relative z-10"
          >
            {/* Header Accent Line */}
            <div className="h-1.5 bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-400" />

            <div className="p-8">
              {/* Close Button */}
              <button
                onClick={onClose}
                className="absolute top-5 right-5 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-all cursor-pointer"
                aria-label="Schließen"
              >
                <X className="w-5 h-5" />
              </button>

              {/* Title Header */}
              <div className="flex flex-col items-center text-center mb-6">
                <div className="w-14 h-14 bg-indigo-50 rounded-2xl flex items-center justify-center text-indigo-600 mb-4 shadow-xs">
                  <ShieldCheck className="w-7 h-7 text-indigo-600" />
                </div>
                <h3 className="text-xl font-bold text-slate-800 font-display tracking-tight">
                  Administrator Anmeldung
                </h3>
                <p className="text-xs text-slate-500 mt-1.5 max-w-xs leading-relaxed">
                  Der Admin-Login erfolgt ausschließlich über Google und ist fest auf{' '}
                  <span className="font-bold text-indigo-700">{ADMIN_GOOGLE_EMAIL}</span> beschränkt.
                </p>
              </div>

              <div className="space-y-4">
                {error && (
                  <div className="text-xs bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-xl flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-red-500 shrink-0" />
                    <p className="font-semibold leading-normal">{error}</p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleGoogleAdminLogin}
                  disabled={isLoading}
                  className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-2.5"
                >
                  <span className="bg-white rounded-full p-1 flex items-center justify-center">
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" aria-hidden="true">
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
                  </span>
                  <span>{isLoading ? 'Google-Anmeldung läuft...' : 'Mit Google anmelden'}</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
