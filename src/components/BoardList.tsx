import React, { useState, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Calendar,
  Layers,
  ShieldCheck,
  ChevronRight,
  LayoutGrid,
  Cloud,
  MessageSquare,
  ShieldAlert,
  LogIn,
  LogOut,
  Settings,
  Link2,
  ExternalLink,
  CloudLightning,
  Monitor,
  Users,
} from 'lucide-react';
import { db, collection, query, orderBy, onSnapshot, doc, setDoc, deleteDoc } from '../lib/firebase.js';
import LegalFooter from './LegalFooter.js';
import FeedbackWidget from './FeedbackWidget.js';
import { AuthSession } from '../types.js';
import { ADMIN_GOOGLE_EMAIL, authFetch } from '../lib/authClient.js';

interface BoardSummary {
  id: string;
  name: string;
  createdAt: number;
  elementCount: number;
}

interface ExternalLinkItem {
  id: string;
  title: string;
  url: string;
}

interface BoardListProps {
  onSelectBoard: (boardId: string, boardName: string) => void;
  isAdminGlobal: boolean;
  authSession: AuthSession | null;
  onAdminSignIn: () => void;
  onAdminSignOut: () => void;
  onLogout: () => void;
  onOpenAdminPanel: () => void;
  contactEmail: string;
}

export default function BoardList({
  onSelectBoard,
  isAdminGlobal,
  authSession,
  onAdminSignIn,
  onAdminSignOut,
  onLogout,
  onOpenAdminPanel,
  contactEmail,
}: BoardListProps) {
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [newBoardName, setNewBoardName] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [links, setLinks] = useState<ExternalLinkItem[]>([]);

  const [isSelfHosted, setIsSelfHosted] = useState(true);

  useEffect(() => {
    authFetch('/api/config')
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.selfHosted === 'boolean') {
          setIsSelfHosted(data.selfHosted);
        }
      })
      .catch(() => {});
  }, []);

  // Fetch boards
  useEffect(() => {
    setIsLoading(true);
    setError(null);

    if (isSelfHosted) {
      const fetchLocalBoards = async () => {
        try {
          const res = await authFetch('/api/boards');
          if (res.ok) {
            const data = await res.json();
            setBoards(data);
          }
          setIsLoading(false);
        } catch (err) {
          console.error('Error fetching local boards:', err);
          setError('Fehler beim Laden der Whiteboards.');
          setIsLoading(false);
        }
      };
      fetchLocalBoards();
      const interval = setInterval(fetchLocalBoards, 5000);
      return () => clearInterval(interval);
    } else {
      try {
        const q = query(collection(db, 'boards'), orderBy('createdAt', 'desc'));
        const unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            const boardsData: BoardSummary[] = [];
            snapshot.forEach((d) => {
              const data = d.data();
              boardsData.push({
                id: d.id,
                name: data.name || 'Unbenanntes Board',
                createdAt: data.createdAt || Date.now(),
                elementCount: data.elementCount || 0,
              });
            });
            setBoards(boardsData);
            setIsLoading(false);
          },
          (err) => {
            console.error('Error in Firestore onSnapshot:', err);
            setError('Fehler beim Verbinden mit der Cloud-Datenbank.');
            setIsLoading(false);
          }
        );

        return () => unsubscribe();
      } catch (err: any) {
        console.error('Error setting up onSnapshot for boards:', err);
        setError('Firebase konnte nicht initialisiert werden.');
        setIsLoading(false);
      }
    }
  }, [isSelfHosted]);

  // Fetch external links
  useEffect(() => {
    if (isSelfHosted) {
      const fetchLocalLinks = async () => {
        try {
          const res = await authFetch('/api/links');
          if (res.ok) {
            const data = await res.json();
            setLinks(data);
          }
        } catch (err) {
          console.error('Error fetching local links:', err);
        }
      };
      fetchLocalLinks();
      const interval = setInterval(fetchLocalLinks, 5000);
      return () => clearInterval(interval);
    } else {
      try {
        const qLinks = query(collection(db, 'links'), orderBy('createdAt', 'desc'));
        const unsubscribeLinks = onSnapshot(
          qLinks,
          (snapshot) => {
            const linksData: ExternalLinkItem[] = [];
            snapshot.forEach((d) => {
              const data = d.data();
              linksData.push({
                id: d.id,
                title: data.title || '',
                url: data.url || '',
              });
            });
            setLinks(linksData);
          },
          (err) => {
            console.error('Error fetching external links:', err);
          }
        );
        return () => unsubscribeLinks();
      } catch (err) {
        console.error('Error setting up onSnapshot for links:', err);
      }
    }
  }, [isSelfHosted]);

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBoardName.trim()) return;

    try {
      if (isSelfHosted) {
        const res = await authFetch('/api/boards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: newBoardName.trim() }),
        });
        if (res.ok) {
          const data = await res.json();
          setNewBoardName('');
          onSelectBoard(data.id, data.name);
        } else {
          throw new Error('Failed to create board');
        }
      } else {
        const id = 'board_' + Math.random().toString(36).substring(2, 11);
        const boardDocRef = doc(db, 'boards', id);
        await setDoc(boardDocRef, {
          id,
          name: newBoardName.trim(),
          createdAt: Date.now(),
          elementCount: 0,
        });
        setNewBoardName('');
        onSelectBoard(id, newBoardName.trim());
      }
    } catch (err: any) {
      console.error('Error creating board:', err);
      setError('Konnte Whiteboard nicht erstellen.');
    }
  };

  const handleDeleteBoard = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!isAdminGlobal) return;
    if (!confirm('Möchtest du dieses Whiteboard wirklich unwiderruflich löschen?')) return;

    try {
      if (isSelfHosted) {
        const res = await authFetch(`/api/boards/${id}`, {
          method: 'DELETE',
        });
        if (res.ok) {
          setBoards((prev) => prev.filter((b) => b.id !== id));
        } else {
          throw new Error('Failed to delete board');
        }
      } else {
        await deleteDoc(doc(db, 'boards', id));
      }
    } catch (err: any) {
      console.error('Error deleting board:', err);
      setError('Konnte Board nicht löschen.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center pt-12 pb-24 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      {/* Background image layer with 80% opacity */}
      <div
        className="absolute inset-0 z-0 opacity-80 pointer-events-none bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: "url('/bgblue.png')" }}
      />

      {/* Top Session / Admin Bar */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2 flex-wrap justify-end">
        {isAdminGlobal ? (
          <div className="flex items-center gap-2 bg-indigo-950 text-white px-3.5 py-1.5 rounded-2xl shadow-lg border border-indigo-800">
            <ShieldAlert className="w-4 h-4 text-amber-400 animate-pulse" />
            <span className="text-[10px] font-bold tracking-tight">
              Admin: {authSession?.email || ADMIN_GOOGLE_EMAIL}
            </span>
            <button
              onClick={onOpenAdminPanel}
              className="ml-2 px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-[10px] font-extrabold rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-xs"
            >
              <Settings className="w-3 h-3 text-amber-300" />
              <span>Dashboard</span>
            </button>
            <button
              onClick={onAdminSignOut}
              className="p-1 hover:bg-red-500 hover:text-white rounded-lg transition-colors cursor-pointer text-slate-300"
              title="Abmelden"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : authSession?.type === 'group' ? (
          <div className="flex items-center gap-2 bg-white/90 backdrop-blur-md text-slate-800 px-3.5 py-1.5 rounded-2xl shadow-md border border-slate-200">
            <Users className="w-4 h-4 text-indigo-600" />
            <div className="text-[10px] font-bold leading-tight">
              <span>Gruppe: {authSession.groupName}</span>
              {authSession.expiresAt && (
                <span className="text-slate-400 ml-1.5 font-medium">
                  (bis {new Date(authSession.expiresAt).toLocaleDateString('de-DE')})
                </span>
              )}
            </div>
            <button
              onClick={onAdminSignIn}
              className="ml-1 px-2 py-1 bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-[10px] font-bold rounded-lg transition-all cursor-pointer"
              title="Als Google-Administrator anmelden"
            >
              Admin
            </button>
            <button
              onClick={onLogout}
              className="p-1 hover:bg-red-50 hover:text-red-600 rounded-lg transition-colors cursor-pointer text-slate-400"
              title="Abmelden"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : null}
      </div>

      <div className="max-w-4xl w-full mx-auto space-y-8 relative z-10">
        {/* Header */}
        <div className="text-center flex flex-col items-center">
          <button
            onClick={onAdminSignIn}
            className="relative mb-4 cursor-pointer focus:outline-none transition-transform active:scale-95 hover:scale-105"
            title="Google-Administrator Login"
          >
            <img
              src="/logoneu.png"
              alt="LGB Logo"
              className="h-16 w-auto object-contain drop-shadow-md mx-auto"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                const fallback = document.getElementById('logo-fallback-boardlist');
                if (fallback) fallback.style.display = 'inline-flex';
              }}
            />
            <div
              id="logo-fallback-boardlist"
              style={{ display: 'none' }}
              className="p-4 bg-indigo-600 text-white rounded-3xl shadow-lg shadow-indigo-100 inline-flex"
            >
              <LayoutGrid className="w-8 h-8" />
            </div>
            {isAdminGlobal && (
              <div
                className="absolute -top-1 -right-2 bg-gradient-to-tr from-amber-500 to-yellow-400 text-white rounded-full p-1.5 shadow-md shadow-amber-200 border border-white animate-pulse"
                title="Sicherheits-Administrator Modus Aktiviert"
              >
                <ShieldCheck className="w-4 h-4 text-white" />
              </div>
            )}
          </button>
          <h1 className="text-3xl font-extrabold text-slate-900 font-display tracking-tight mt-2 drop-shadow-xs">
            Team-Kollaborations-Whiteboard
          </h1>
          <p className="mt-3 text-xs md:text-sm text-indigo-950 font-bold bg-white/70 backdrop-blur-md px-4 py-1.5 rounded-full border border-white/80 shadow-xs max-w-md mx-auto inline-flex items-center justify-center">
            100% lokal gehostet und datenschutzkonform. Zeichnen, planen und kommunizieren Sie sicher in Echtzeit.
          </p>

          <div className="mt-4 flex justify-center">
            <button
              onClick={() => setIsFeedbackOpen(true)}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-500/10 hover:bg-indigo-600 hover:text-white text-indigo-700 text-xs font-extrabold rounded-2xl border border-indigo-200/50 shadow-sm transition-all cursor-pointer"
            >
              <MessageSquare className="w-4 h-4 text-indigo-600 animate-pulse" />
              <span>Feedback & Kommentare abgeben</span>
            </button>
          </div>
        </div>

        {isSelfHosted ? (
          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 text-xs text-indigo-800 flex items-start gap-3 shadow-sm">
            <CloudLightning className="w-5 h-5 text-indigo-600 mt-0.5 shrink-0 animate-pulse" />
            <div>
              <p className="font-bold font-display">Live-Server Aktiv (Coolify / Persistent Volumes)</p>
              <p className="mt-1 text-indigo-700/95 leading-relaxed">
                Dieses System läuft unabhängig von externen Dritt-Datenbanken. Alle Whiteboards, hochgeladenen Grafiken und Chats werden sicher auf dem Server gespeichert und in Echtzeit synchronisiert.
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-xs text-emerald-800 flex items-start gap-3 shadow-sm">
            <Cloud className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
            <div>
              <p className="font-bold font-display">Cloud-Datenbank aktiv</p>
              <p className="mt-1 text-emerald-700/95 leading-relaxed">
                Alle Whiteboards, Elemente und Chats werden sicher in Echtzeit in der Cloud synchronisiert.
              </p>
            </div>
          </div>
        )}

        {/* Dashboard Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Left Column: Create Board & External Tools */}
          <div className="md:col-span-1 space-y-6 flex flex-col">
            <div className="bg-white p-6 rounded-3xl border border-slate-200/60 shadow-md space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-800 font-display tracking-tight mb-2">
                  Neues Board erstellen
                </h2>
                <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                  Starten Sie eine neue Session. Jedes Whiteboard erhält einen unendlichen Workspace, ein Rollensystem sowie Audio-/Video-Chats.
                </p>
              </div>

              <form onSubmit={handleCreateBoard} className="space-y-3">
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={newBoardName}
                  onChange={(e) => setNewBoardName(e.target.value)}
                  placeholder="z.B. Marketing Sprint Q3"
                  className="w-full px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 text-sm transition-all"
                />
                <button
                  type="submit"
                  disabled={!newBoardName.trim()}
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:hover:bg-indigo-600 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Erstellen & Beitreten
                </button>
              </form>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-200" />
                <span className="flex-shrink mx-4 text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                  Oder mit Raum-ID
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const targetId = (form.elements.namedItem('roomIdInput') as HTMLInputElement)?.value?.trim();
                  if (targetId) {
                    onSelectBoard(targetId, 'Lade Board...');
                  }
                }}
                className="space-y-3"
              >
                <input
                  name="roomIdInput"
                  type="text"
                  required
                  placeholder="Raum-ID (z.B. board_x9f2k3s)"
                  className="w-full px-4 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 text-slate-800 text-sm transition-all font-mono"
                />
                <button
                  type="submit"
                  className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  Mit Raum-ID beitreten
                </button>
              </form>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-200" />
                <span className="flex-shrink mx-4 text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                  Lokal
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                onClick={() =>
                  onSelectBoard(
                    'local-board',
                    localStorage.getItem('board_name_local-board') || 'Standard-Blanko-Board'
                  )
                }
                className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-slate-600 hover:text-slate-800 font-bold text-xs rounded-xl transition-all cursor-pointer shadow-xs"
              >
                <Monitor className="w-4 h-4 text-slate-500" />
                <span>Lokales Offline-Board öffnen</span>
              </button>
            </div>

            {/* External Links & Tools Widget */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200/60 shadow-md space-y-4 flex-1">
              <div>
                <h3 className="text-sm font-bold text-slate-800 font-display tracking-tight flex items-center gap-1.5">
                  <Link2 className="w-4 h-4 text-indigo-600" />
                  <span>Externe Links & Tools</span>
                </h3>
                <p className="text-[10px] text-slate-400 mt-1 leading-normal">
                  Vom Administrator bereitgestellte Verknüpfungen für schnellen Zugriff auf Teamressourcen.
                </p>
              </div>

              <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1">
                {links.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-4 text-center font-medium bg-slate-50/50 border border-dashed border-slate-200/60 rounded-xl">
                    Aktuell keine Links eingetragen.
                  </div>
                ) : (
                  links.map((link) => (
                    <a
                      key={link.id}
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between p-2.5 bg-slate-50 hover:bg-indigo-50/50 border border-slate-100 rounded-xl text-xs text-slate-700 font-semibold group transition-all"
                    >
                      <span className="truncate max-w-[140px] group-hover:text-indigo-600">
                        {link.title}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 shrink-0" />
                    </a>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Active Boards List */}
          <div className="md:col-span-2 bg-white rounded-3xl border border-slate-200/60 shadow-md overflow-hidden flex flex-col min-h-[300px]">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-800 font-display tracking-tight">
                Aktive Whiteboards ({boards.length})
              </h2>
              <div className="flex items-center gap-1.5 text-indigo-600 bg-indigo-50 px-2.5 py-1 rounded-md text-[10px] font-bold">
                {isSelfHosted ? (
                  <CloudLightning className="w-3.5 h-3.5" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                {isSelfHosted ? 'Echtzeit-WebSockets' : 'Cloud-synchronisiert'}
              </div>
            </div>

            {isLoading ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-400">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-indigo-600 border-t-transparent mb-2" />
                <span className="text-sm">Lade Whiteboard-Liste...</span>
              </div>
            ) : error ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <p className="text-red-500 font-medium text-sm mb-2">{error}</p>
                <button
                  onClick={() => window.location.reload()}
                  className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Erneut laden
                </button>
              </div>
            ) : boards.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-slate-400 text-center">
                <LayoutGrid className="w-12 h-12 stroke-[1.2] text-slate-300 mb-2" />
                <p className="text-sm">Noch keine aktiven Boards vorhanden.</p>
                <p className="text-xs text-slate-400 mt-1">Erstellen Sie links Ihr erstes Whiteboard!</p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto max-h-[360px] divide-y divide-slate-50">
                {boards.map((board) => (
                  <div
                    key={board.id}
                    onClick={() => onSelectBoard(board.id, board.name)}
                    className="flex items-center justify-between px-6 py-4 hover:bg-slate-50/50 cursor-pointer transition-colors group"
                  >
                    <div className="flex-1 min-w-0 pr-4">
                      <h3 className="text-sm font-semibold text-slate-800 font-display truncate group-hover:text-indigo-600 transition-colors">
                        {board.name}
                      </h3>
                      <div className="flex items-center gap-4 mt-1.5 text-xs text-slate-400">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {new Date(board.createdAt).toLocaleDateString('de-DE')}
                        </span>
                        <span className="flex items-center gap-1">
                          <Layers className="w-3.5 h-3.5" />
                          {board.elementCount} {board.elementCount === 1 ? 'Element' : 'Elemente'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {isAdminGlobal && (
                        <button
                          onClick={(e) => handleDeleteBoard(e, board.id)}
                          className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all cursor-pointer"
                          title="Board löschen (nur Admin)"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-indigo-500 transition-colors" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <LegalFooter />
        </div>
      </div>

      <FeedbackWidget
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        isSelfHosted={isSelfHosted}
        initialContactEmail={contactEmail}
      />
    </div>
  );
}
