import React, { useState, useEffect } from 'react';
import { Shield, Sparkles, User as UserIcon, Upload, Users, ShieldCheck } from 'lucide-react';
import { Role } from '../types.js';
import { compressImage } from '../lib/imageCompressor.js';
import { ADMIN_GOOGLE_EMAIL } from '../lib/authClient.js';

interface AuthProps {
  onJoin: (identity: { username: string; avatar: string; role: Role }) => void;
  boardName: string;
  defaultRole?: Role;
  groupName?: string;
  isAdminGlobal?: boolean;
}

const AVATARS = [
  '🦊', '🐱', '🐨', '🐼', '🐯', '🦁', '🐸', '🦄', '🐙', '👾',
  '💻', '🎨', '🚀', '🧠', '🎧', '⚡', '☕', '🔥', '🧙', '🦸'
];

export default function Auth({
  onJoin,
  boardName,
  defaultRole = 'editor',
  groupName,
  isAdminGlobal = false,
}: AuthProps) {
  const [username, setUsername] = useState(isAdminGlobal ? 'Bruno' : '');
  const [selectedAvatar, setSelectedAvatar] = useState('🦊');
  const [requestedRole, setRequestedRole] = useState<Role>(
    isAdminGlobal ? 'admin' : defaultRole
  );

  // Sync default role if props change
  useEffect(() => {
    setRequestedRole(isAdminGlobal ? 'admin' : defaultRole);
  }, [defaultRole, isAdminGlobal]);

  // Load saved nickname/avatar if user already entered one in this epoch
  useEffect(() => {
    const savedName = localStorage.getItem('board_username');
    const savedAvatar = localStorage.getItem('board_avatar');
    if (savedName) setUsername(savedName);
    if (savedAvatar) setSelectedAvatar(savedAvatar);
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;

    const trimmedName = username.trim().substring(0, 20);
    localStorage.setItem('board_username', trimmedName);
    localStorage.setItem('board_avatar', selectedAvatar);

    onJoin({
      username: trimmedName,
      avatar: selectedAvatar,
      role: isAdminGlobal ? 'admin' : requestedRole,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background image layer with 80% opacity */}
      <div
        className="absolute inset-0 z-0 opacity-80 pointer-events-none bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/bgblue.png')" }}
      />

      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200/60 overflow-hidden relative z-10">
        {/* Decorative Top Accent */}
        <div className="bg-indigo-600 h-2 w-full" />

        <div className="p-8">
          {/* Header */}
          <div className="text-center mb-8 flex flex-col items-center">
            <div className="mb-4">
              <img
                src="/logoneu.png"
                alt="LGB Logo"
                className="h-16 w-auto object-contain drop-shadow-md mx-auto"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                  const fallback = document.getElementById('logo-fallback-auth');
                  if (fallback) fallback.style.display = 'inline-flex';
                }}
              />
              <div
                id="logo-fallback-auth"
                style={{ display: 'none' }}
                className="p-4 bg-indigo-600 text-white rounded-3xl shadow-lg shadow-indigo-100 inline-flex"
              >
                <Shield className="w-8 h-8" />
              </div>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 font-display tracking-tight">
              Sicheres Whiteboard
            </h1>
            <p className="text-slate-500 text-sm mt-1.5">
              Workspace:{' '}
              <span className="font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md font-display">
                {boardName}
              </span>
            </p>
            {isAdminGlobal ? (
              <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 border border-amber-200 rounded-lg text-[11px] font-bold text-amber-900">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                <span>Google Admin: {ADMIN_GOOGLE_EMAIL}</span>
              </div>
            ) : groupName ? (
              <div className="mt-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 bg-indigo-50 border border-indigo-200 rounded-lg text-[11px] font-bold text-indigo-800">
                <Users className="w-3.5 h-3.5 text-indigo-600" />
                <span>Gruppe: {groupName}</span>
              </div>
            ) : null}
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Nickname Input */}
            <div>
              <label
                htmlFor="username"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2"
              >
                Dein Name / Nickname
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <UserIcon className="w-4 h-4" />
                </div>
                <input
                  id="username"
                  type="text"
                  required
                  maxLength={20}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="z.B. Johanna, Dev Lead"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 text-sm transition-all placeholder:text-slate-400"
                />
              </div>
            </div>

            {/* Avatar Picker */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Wähle einen Avatar
              </label>
              <div className="grid grid-cols-5 gap-2.5 bg-slate-50 p-3 rounded-2xl border border-slate-100 max-h-40 overflow-y-auto">
                {AVATARS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setSelectedAvatar(emoji)}
                    className={`text-2xl p-2 rounded-xl transition-all duration-150 cursor-pointer text-center ${
                      selectedAvatar === emoji
                        ? 'bg-indigo-600 text-indigo-50 scale-110 shadow-md'
                        : 'hover:bg-slate-100 hover:scale-105 active:scale-95'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              {/* Custom Image Avatar Upload Option */}
              <div className="mt-3">
                <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100">
                  <div className="flex-shrink-0">
                    {selectedAvatar &&
                    (selectedAvatar.startsWith('http') || selectedAvatar.startsWith('data:image')) ? (
                      <img
                        src={selectedAvatar}
                        className="w-11 h-11 rounded-xl object-cover border-2 border-indigo-500 shadow-sm"
                        alt="Eigener Avatar"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-100 text-2xl flex items-center justify-center">
                        {selectedAvatar || '👤'}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-bold text-slate-700">Eigenes Bild hochladen</p>
                    <p className="text-[9px] text-slate-400 mt-0.5 leading-tight">
                      Als runder Minibild-Avatar auf dem Board.
                    </p>
                  </div>
                  <label className="flex-shrink-0">
                    <span className="flex items-center gap-1 py-1.5 px-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95">
                      <Upload className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Auswählen</span>
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          try {
                            const base64 = await compressImage(file, 96, 96, 0.85);
                            setSelectedAvatar(base64);
                          } catch (err) {
                            console.error('Error compressing avatar:', err);
                          }
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
            </div>

            {/* Role Permissions Request (hidden for Admin since Admin always has full rights) */}
            {!isAdminGlobal && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                  Rollenberechtigung anfordern
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setRequestedRole('editor')}
                    className={`flex flex-col items-center p-3 rounded-xl border text-left cursor-pointer transition-all ${
                      requestedRole === 'editor'
                        ? 'border-indigo-600 bg-indigo-50/40 text-indigo-900 ring-1 ring-indigo-600'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-sm font-semibold">Editor</span>
                    <span className="text-[10px] text-slate-400 mt-1 text-center">
                      Zeichnen, schreiben & Dateien hochladen
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRequestedRole('viewer')}
                    className={`flex flex-col items-center p-3 rounded-xl border text-left cursor-pointer transition-all ${
                      requestedRole === 'viewer'
                        ? 'border-indigo-600 bg-indigo-50/40 text-indigo-900 ring-1 ring-indigo-600'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span className="text-sm font-semibold">Viewer</span>
                    <span className="text-[10px] text-slate-400 mt-1 text-center">
                      Nur ansehen, chatten & Video-Calls beitreten
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Submit Button */}
            <button
              id="auth-submit-btn"
              type="submit"
              disabled={!username.trim()}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:hover:bg-indigo-600 text-white font-medium text-sm rounded-xl shadow-lg shadow-indigo-600/15 cursor-pointer transition-all transform active:scale-98"
            >
              <Sparkles className="w-4 h-4" />
              Zusammenarbeit starten
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
