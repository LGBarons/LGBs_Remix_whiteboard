import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  X,
  FolderLock,
  Mail,
  MessageSquare,
  Link2,
  Trash2,
  Check,
  Plus,
  ExternalLink,
  Edit,
  Save,
  MessageCircle,
  Clock,
  Sparkles,
  Users,
  Eye,
  EyeOff,
  Calendar,
  Power,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import {
  db,
  collection,
  query,
  orderBy,
  onSnapshot,
  doc,
  setDoc,
  deleteDoc,
  updateDoc,
} from '../lib/firebase.js';
import { GroupLogin } from '../types.js';
import { ADMIN_GOOGLE_EMAIL, authFetch } from '../lib/authClient.js';

interface AdminPanelProps {
  isOpen: boolean;
  onClose: () => void;
  isAdmin: boolean;
  contactEmail: string;
  isSelfHosted?: boolean;
  onContactEmailUpdated?: (email: string) => void;
}

interface BoardSummary {
  id: string;
  name: string;
  createdAt: number;
}

interface FeedbackComment {
  id: string;
  name: string;
  comment: string;
  reply?: string;
  timestamp: any;
}

interface ExternalLinkItem {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

function toDateInputValue(timestampMs: number): string {
  const d = new Date(timestampMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateInputToEndOfDayMs(dateStr: string): number {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return Date.now();
  return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999).getTime();
}

function generateGroupPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export default function AdminPanel({
  isOpen,
  onClose,
  isAdmin,
  contactEmail,
  isSelfHosted = true,
  onContactEmailUpdated,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<'rooms' | 'groups' | 'feedback' | 'links' | 'contact'>('groups');
  const [panelError, setPanelError] = useState<string | null>(null);

  // States for Rooms
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [editingBoardName, setEditingBoardName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // States for Group Logins
  const [groupLogins, setGroupLogins] = useState<GroupLogin[]>([]);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupPassword, setNewGroupPassword] = useState('');
  const [showNewGroupPassword, setShowNewGroupPassword] = useState(false);
  const [newGroupExpiresDate, setNewGroupExpiresDate] = useState(() =>
    toDateInputValue(Date.now() + 7 * 24 * 60 * 60 * 1000)
  );
  const [newGroupRole, setNewGroupRole] = useState<'editor' | 'viewer'>('editor');
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [groupNotice, setGroupNotice] = useState<string | null>(null);
  const [editingGroupDateId, setEditingGroupDateId] = useState<string | null>(null);
  const [editingGroupDateVal, setEditingGroupDateVal] = useState('');
  const [editingGroupPassId, setEditingGroupPassId] = useState<string | null>(null);
  const [editingGroupPassVal, setEditingGroupPassVal] = useState('');

  // States for Contact
  const [newEmail, setNewEmail] = useState(contactEmail);
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [emailSuccess, setEmailSuccess] = useState(false);

  // States for Feedbacks
  const [feedbacks, setFeedbacks] = useState<FeedbackComment[]>([]);
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});

  // States for Links
  const [links, setLinks] = useState<ExternalLinkItem[]>([]);
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  useEffect(() => {
    setNewEmail(contactEmail);
  }, [contactEmail]);

  const loadSelfHostedAdminData = useCallback(async () => {
    if (!isOpen || !isAdmin || !isSelfHosted) return;
    try {
      const [boardsRes, feedbacksRes, linksRes, groupsRes] = await Promise.all([
        authFetch('/api/boards'),
        authFetch('/api/feedbacks'),
        authFetch('/api/links'),
        authFetch('/api/group-logins'),
      ]);

      if (boardsRes.ok) {
        const bData = await boardsRes.json();
        setBoards(
          Array.isArray(bData)
            ? [...bData].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
            : []
        );
      }
      if (feedbacksRes.ok) {
        const fData = await feedbacksRes.json();
        setFeedbacks(Array.isArray(fData) ? fData : []);
      }
      if (linksRes.ok) {
        const lData = await linksRes.json();
        setLinks(Array.isArray(lData) ? lData : []);
      }
      if (groupsRes.ok) {
        const gData = await groupsRes.json();
        setGroupLogins(Array.isArray(gData) ? gData : []);
      }
    } catch (err) {
      console.error('Error loading admin data:', err);
    }
  }, [isOpen, isAdmin, isSelfHosted]);

  useEffect(() => {
    if (!isOpen || !isAdmin) return;

    if (isSelfHosted) {
      loadSelfHostedAdminData();
      const interval = setInterval(loadSelfHostedAdminData, 8000);
      return () => clearInterval(interval);
    }

    // Firestore fallback mode
    const qBoards = query(collection(db, 'boards'), orderBy('createdAt', 'desc'));
    const unsubBoards = onSnapshot(qBoards, (snap) => {
      const list: BoardSummary[] = [];
      snap.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          name: data.name || 'Unbenanntes Board',
          createdAt: data.createdAt || Date.now(),
        });
      });
      setBoards(list);
    });

    const qFeedbacks = query(collection(db, 'feedbacks'), orderBy('timestamp', 'desc'));
    const unsubFeedbacks = onSnapshot(qFeedbacks, (snap) => {
      const list: FeedbackComment[] = [];
      snap.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          name: data.name || 'Anonym',
          comment: data.comment || '',
          reply: data.reply || '',
          timestamp: data.timestamp
            ? data.timestamp.seconds
              ? data.timestamp.seconds * 1000
              : data.timestamp
            : Date.now(),
        });
      });
      setFeedbacks(list);
    });

    const qLinks = query(collection(db, 'links'), orderBy('createdAt', 'desc'));
    const unsubLinks = onSnapshot(qLinks, (snap) => {
      const list: ExternalLinkItem[] = [];
      snap.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          title: data.title || '',
          url: data.url || '',
          createdAt: data.createdAt || Date.now(),
        });
      });
      setLinks(list);
    });

    return () => {
      unsubBoards();
      unsubFeedbacks();
      unsubLinks();
    };
  }, [isOpen, isAdmin, isSelfHosted, loadSelfHostedAdminData]);

  // --- Group Login Handlers ---
  const setPresetDays = (days: number) => {
    setNewGroupExpiresDate(toDateInputValue(Date.now() + days * 24 * 60 * 60 * 1000));
  };

  const handleCreateGroupLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPanelError(null);
    setGroupNotice(null);

    const expiresAt = dateInputToEndOfDayMs(newGroupExpiresDate);
    if (!newGroupName.trim() || !newGroupPassword) return;
    if (expiresAt <= Date.now()) {
      setPanelError('Das Ablaufdatum muss in der Zukunft liegen.');
      return;
    }

    setIsCreatingGroup(true);
    try {
      const res = await authFetch('/api/group-logins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newGroupName.trim(),
          password: newGroupPassword,
          expiresAt,
          defaultRole: newGroupRole,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPanelError(data.error || 'Gruppen-Login konnte nicht erstellt werden.');
        return;
      }

      setGroupLogins((prev) => [data as GroupLogin, ...prev]);
      setNewGroupName('');
      setNewGroupPassword('');
      setGroupNotice(`Gruppen-Login "${data.name}" erfolgreich erstellt.`);
      setTimeout(() => setGroupNotice(null), 4000);
    } catch {
      setPanelError('Fehler beim Erstellen des Gruppen-Logins.');
    } finally {
      setIsCreatingGroup(false);
    }
  };

  const handleToggleGroupActive = async (group: GroupLogin) => {
    setPanelError(null);
    try {
      const res = await authFetch(`/api/group-logins/${group.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !group.isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPanelError(data.error || 'Status konnte nicht geändert werden.');
        return;
      }
      setGroupLogins((prev) => prev.map((g) => (g.id === group.id ? (data as GroupLogin) : g)));
    } catch {
      setPanelError('Status konnte nicht geändert werden.');
    }
  };

  const handleExtendGroup7Days = async (group: GroupLogin) => {
    setPanelError(null);
    const base = Math.max(Date.now(), group.expiresAt);
    const nextExp = base + 7 * 24 * 60 * 60 * 1000;
    try {
      const res = await authFetch(`/api/group-logins/${group.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresAt: nextExp, isActive: true }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPanelError(data.error || 'Verlängerung fehlgeschlagen.');
        return;
      }
      setGroupLogins((prev) => prev.map((g) => (g.id === group.id ? (data as GroupLogin) : g)));
    } catch {
      setPanelError('Verlängerung fehlgeschlagen.');
    }
  };

  const handleSaveGroupDate = async (groupId: string) => {
    setPanelError(null);
    const nextExp = dateInputToEndOfDayMs(editingGroupDateVal);
    try {
      const res = await authFetch(`/api/group-logins/${groupId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expiresAt: nextExp }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPanelError(data.error || 'Ablaufdatum konnte nicht gespeichert werden.');
        return;
      }
      setGroupLogins((prev) => prev.map((g) => (g.id === groupId ? (data as GroupLogin) : g)));
      setEditingGroupDateId(null);
    } catch {
      setPanelError('Ablaufdatum konnte nicht gespeichert werden.');
    }
  };

  const handleSaveGroupPassword = async (groupId: string) => {
    setPanelError(null);
    if (!editingGroupPassVal || editingGroupPassVal.length < 4) {
      setPanelError('Das neue Passwort muss mindestens 4 Zeichen lang sein.');
      return;
    }
    try {
      const res = await authFetch(`/api/group-logins/${groupId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: editingGroupPassVal }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPanelError(data.error || 'Passwort konnte nicht aktualisiert werden.');
        return;
      }
      setGroupLogins((prev) => prev.map((g) => (g.id === groupId ? (data as GroupLogin) : g)));
      setEditingGroupPassId(null);
      setEditingGroupPassVal('');
      setGroupNotice('Gruppen-Passwort aktualisiert.');
      setTimeout(() => setGroupNotice(null), 3000);
    } catch {
      setPanelError('Passwort konnte nicht aktualisiert werden.');
    }
  };

  const handleDeleteGroupLogin = async (groupId: string) => {
    setPanelError(null);
    try {
      const res = await authFetch(`/api/group-logins/${groupId}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setPanelError(data.error || 'Gruppen-Login konnte nicht gelöscht werden.');
        return;
      }
      setGroupLogins((prev) => prev.filter((g) => g.id !== groupId));
      setConfirmDeleteId(null);
    } catch {
      setPanelError('Gruppen-Login konnte nicht gelöscht werden.');
    }
  };

  // --- Contact Email Handler ---
  const handleUpdateEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmail.trim()) return;
    setIsSavingEmail(true);
    setPanelError(null);
    try {
      const cleanEmail = newEmail.trim();
      if (isSelfHosted) {
        const res = await authFetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contactEmail: cleanEmail }),
        });
        if (!res.ok) throw new Error('Failed to save settings');
      } else {
        await setDoc(doc(db, 'settings', 'contact'), {
          email: cleanEmail,
          updatedAt: Date.now(),
        });
      }
      onContactEmailUpdated?.(cleanEmail);
      setEmailSuccess(true);
      setTimeout(() => setEmailSuccess(false), 3000);
    } catch (err) {
      console.error('Error updating contact email:', err);
      setPanelError('Konnte E-Mail nicht speichern.');
    } finally {
      setIsSavingEmail(false);
    }
  };

  // --- Board Handlers ---
  const handleRenameBoard = async (boardId: string) => {
    if (!editingBoardName.trim()) return;
    setPanelError(null);
    try {
      const trimmed = editingBoardName.trim();
      if (isSelfHosted) {
        const res = await authFetch(`/api/boards/${boardId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: trimmed }),
        });
        if (!res.ok) throw new Error('Rename failed');
        setBoards((prev) => prev.map((b) => (b.id === boardId ? { ...b, name: trimmed } : b)));
      } else {
        await updateDoc(doc(db, 'boards', boardId), { name: trimmed });
      }
      setEditingBoardId(null);
    } catch (err) {
      console.error('Error renaming board:', err);
      setPanelError('Umbenennen fehlgeschlagen.');
    }
  };

  const handleDeleteBoard = async (boardId: string) => {
    setPanelError(null);
    try {
      if (isSelfHosted) {
        const res = await authFetch(`/api/boards/${boardId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed');
        setBoards((prev) => prev.filter((b) => b.id !== boardId));
      } else {
        await deleteDoc(doc(db, 'boards', boardId));
      }
      setConfirmDeleteId(null);
    } catch (err) {
      console.error('Error deleting board:', err);
      setPanelError('Löschen fehlgeschlagen.');
    }
  };

  // --- Feedback Handlers ---
  const handleAddReply = async (feedbackId: string) => {
    const text = replyTexts[feedbackId]?.trim();
    if (!text) return;
    setPanelError(null);
    try {
      if (isSelfHosted) {
        const res = await authFetch(`/api/feedbacks/${feedbackId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reply: text }),
        });
        if (!res.ok) throw new Error('Reply failed');
        setFeedbacks((prev) => prev.map((f) => (f.id === feedbackId ? { ...f, reply: text } : f)));
      } else {
        await updateDoc(doc(db, 'feedbacks', feedbackId), { reply: text });
      }
      setReplyTexts((prev) => ({ ...prev, [feedbackId]: '' }));
    } catch (err) {
      console.error('Error replying to feedback:', err);
      setPanelError('Antworten fehlgeschlagen.');
    }
  };

  const handleDeleteFeedback = async (feedbackId: string) => {
    setPanelError(null);
    try {
      if (isSelfHosted) {
        const res = await authFetch(`/api/feedbacks/${feedbackId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete failed');
        setFeedbacks((prev) => prev.filter((f) => f.id !== feedbackId));
      } else {
        await deleteDoc(doc(db, 'feedbacks', feedbackId));
      }
      setConfirmDeleteId(null);
    } catch (err) {
      console.error('Error deleting feedback:', err);
      setPanelError('Löschen fehlgeschlagen.');
    }
  };

  // --- External Links Handlers ---
  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLinkTitle.trim() || !newLinkUrl.trim()) return;
    setPanelError(null);

    let cleanUrl = newLinkUrl.trim();
    if (!/^https?:\/\//i.test(cleanUrl)) {
      cleanUrl = 'https://' + cleanUrl;
    }

    try {
      if (isSelfHosted) {
        const res = await authFetch('/api/links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: newLinkTitle.trim(), url: cleanUrl }),
        });
        if (!res.ok) throw new Error('Add link failed');
        const created = await res.json();
        setLinks((prev) => [created, ...prev]);
      } else {
        const linkId = 'link_' + Math.random().toString(36).substring(2, 11);
        await setDoc(doc(db, 'links', linkId), {
          id: linkId,
          title: newLinkTitle.trim(),
          url: cleanUrl,
          createdAt: Date.now(),
        });
      }
      setNewLinkTitle('');
      setNewLinkUrl('');
    } catch (err) {
      console.error('Error adding external link:', err);
      setPanelError('Link hinzufügen fehlgeschlagen.');
    }
  };

  const handleDeleteLink = async (linkId: string) => {
    setPanelError(null);
    try {
      if (isSelfHosted) {
        const res = await authFetch(`/api/links/${linkId}`, { method: 'DELETE' });
        if (!res.ok) throw new Error('Delete link failed');
        setLinks((prev) => prev.filter((l) => l.id !== linkId));
      } else {
        await deleteDoc(doc(db, 'links', linkId));
      }
      setConfirmDeleteId(null);
    } catch (err) {
      console.error('Error deleting link:', err);
      setPanelError('Löschen fehlgeschlagen.');
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 select-none"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl w-full max-w-4xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl border border-slate-100 pointer-events-auto font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-indigo-950 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-xl">
              <ShieldCheck className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold font-display tracking-tight flex items-center gap-2">
                Globaler Admin-Bereich
                <span className="text-[10px] bg-amber-400 text-slate-950 font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider">
                  Google Admin
                </span>
              </h3>
              <p className="text-xs text-indigo-200">
                Berechtigter Zugriff ausschließlich für {ADMIN_GOOGLE_EMAIL}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-indigo-300 hover:text-white hover:bg-indigo-900 rounded-xl transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Outer body wrapper */}
        <div className="flex-1 flex overflow-hidden min-h-[380px]">
          {/* Sidebar Navigation */}
          <div className="w-56 bg-slate-50 border-r border-slate-100 p-4 space-y-2 shrink-0">
            <span className="text-[10px] uppercase tracking-wider font-extrabold text-slate-400 px-3">
              Verwaltung
            </span>

            <button
              onClick={() => {
                setActiveTab('groups');
                setPanelError(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-xl transition-all duration-150 cursor-pointer ${
                activeTab === 'groups'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" />
              Gruppen-Logins ({groupLogins.length})
            </button>

            <button
              onClick={() => {
                setActiveTab('rooms');
                setPanelError(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-xl transition-all duration-150 cursor-pointer ${
                activeTab === 'rooms'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900'
              }`}
            >
              <FolderLock className="w-4 h-4" />
              Räume verwalten ({boards.length})
            </button>

            <button
              onClick={() => {
                setActiveTab('feedback');
                setPanelError(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-xl transition-all duration-150 cursor-pointer ${
                activeTab === 'feedback'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              Feedbacks ({feedbacks.length})
            </button>

            <button
              onClick={() => {
                setActiveTab('links');
                setPanelError(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-xl transition-all duration-150 cursor-pointer ${
                activeTab === 'links'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900'
              }`}
            >
              <Link2 className="w-4 h-4" />
              Externe Links ({links.length})
            </button>

            <button
              onClick={() => {
                setActiveTab('contact');
                setPanelError(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-bold rounded-xl transition-all duration-150 cursor-pointer ${
                activeTab === 'contact'
                  ? 'bg-indigo-600 text-white shadow-md'
                  : 'text-slate-600 hover:bg-slate-200/50 hover:text-slate-900'
              }`}
            >
              <Mail className="w-4 h-4" />
              Kontakt E-Mail
            </button>
          </div>

          {/* Active Panel View */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
            {panelError && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
                <span>{panelError}</span>
                <button
                  onClick={() => setPanelError(null)}
                  className="text-red-500 hover:text-red-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* TAB: GROUP LOGINS */}
            {activeTab === 'groups' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-800">
                      Gruppen-Logins mit Ablaufdatum verwalten
                    </h4>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Legen Sie einfache Team- oder Projekt-Logins mit zeitlich begrenzter Gültigkeit an. Nach Ablauf wird der Zugang automatisch gesperrt.
                    </p>
                  </div>
                  <div className="px-3 py-1.5 bg-indigo-50 border border-indigo-200 rounded-xl text-[11px] font-bold text-indigo-800 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Google Admin: {ADMIN_GOOGLE_EMAIL}</span>
                  </div>
                </div>

                {/* Create Group Login Form */}
                <form
                  onSubmit={handleCreateGroupLogin}
                  className="p-4 bg-slate-50 border border-slate-200/70 rounded-2xl space-y-4"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Gruppenname
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        placeholder="z.B. Workshop-Dienstag"
                        value={newGroupName}
                        onChange={(e) => setNewGroupName(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Gruppen-Passwort (min. 4 Zeichen)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <input
                            type={showNewGroupPassword ? 'text' : 'password'}
                            required
                            minLength={4}
                            placeholder="Passwort vergeben"
                            value={newGroupPassword}
                            onChange={(e) => setNewGroupPassword(e.target.value)}
                            className="w-full pl-3 pr-9 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewGroupPassword(!showNewGroupPassword)}
                            className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            {showNewGroupPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setNewGroupPassword(generateGroupPassword());
                            setShowNewGroupPassword(true);
                          }}
                          className="px-2.5 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-[11px] font-bold cursor-pointer flex items-center gap-1 shrink-0"
                          title="Sicheres Zufallspasswort erzeugen"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Zufall</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Ablaufdatum
                      </label>
                      <input
                        type="date"
                        required
                        min={toDateInputValue(Date.now())}
                        value={newGroupExpiresDate}
                        onChange={(e) => setNewGroupExpiresDate(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      />
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {[
                          { label: '+1 Tag', days: 1 },
                          { label: '+7 Tage', days: 7 },
                          { label: '+30 Tage', days: 30 },
                          { label: '+90 Tage', days: 90 },
                        ].map((preset) => (
                          <button
                            key={preset.days}
                            type="button"
                            onClick={() => setPresetDays(preset.days)}
                            className="px-2 py-0.5 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 rounded-md text-[10px] font-bold text-slate-600 hover:text-indigo-700 cursor-pointer"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Standard-Rolle im Board
                      </label>
                      <select
                        value={newGroupRole}
                        onChange={(e) =>
                          setNewGroupRole(e.target.value === 'viewer' ? 'viewer' : 'editor')
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                      >
                        <option value="editor">Editor (Zeichnen & Bearbeiten)</option>
                        <option value="viewer">Viewer (Nur ansehen & Chatten)</option>
                      </select>
                    </div>
                  </div>

                  {groupNotice && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-emerald-600" />
                      <span>{groupNotice}</span>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isCreatingGroup || !newGroupName.trim() || newGroupPassword.length < 4}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{isCreatingGroup ? 'Wird angelegt...' : 'Gruppen-Login anlegen'}</span>
                    </button>
                  </div>
                </form>

                {/* Group Logins List */}
                <div className="border border-slate-100 rounded-2xl overflow-hidden divide-y divide-slate-100">
                  {groupLogins.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      Noch keine Gruppen-Logins erstellt.
                    </div>
                  ) : (
                    groupLogins.map((g) => {
                      const expired = Boolean(g.isExpired) || Date.now() > g.expiresAt;
                      const daysLeft = Math.ceil((g.expiresAt - Date.now()) / (24 * 60 * 60 * 1000));
                      return (
                        <div key={g.id} className="p-4 bg-white space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-slate-800">{g.name}</span>
                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                                  {g.defaultRole === 'viewer' ? 'Viewer' : 'Editor'}
                                </span>
                                {!g.isActive ? (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-200 text-slate-700">
                                    Deaktiviert
                                  </span>
                                ) : expired ? (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-red-100 text-red-700">
                                    Abgelaufen
                                  </span>
                                ) : (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700">
                                    Aktiv
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-3 mt-1 text-[10px] text-slate-400">
                                <span className="flex items-center gap-1">
                                  <Calendar className="w-3.5 h-3.5 text-slate-300" />
                                  Läuft ab am: {new Date(g.expiresAt).toLocaleDateString('de-DE')}
                                  {!expired && ` (noch ${Math.max(1, daysLeft)} Tag${daysLeft === 1 ? '' : 'e'})`}
                                </span>
                                {g.lastUsedAt && (
                                  <span className="flex items-center gap-1">
                                    <Clock className="w-3.5 h-3.5 text-slate-300" />
                                    Zuletzt genutzt: {new Date(g.lastUsedAt).toLocaleDateString('de-DE')}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => handleExtendGroup7Days(g)}
                                className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-lg text-[10px] font-bold cursor-pointer"
                                title="Gültigkeit um 7 Tage verlängern"
                              >
                                +7 Tage
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGroupDateId(editingGroupDateId === g.id ? null : g.id);
                                  setEditingGroupDateVal(toDateInputValue(g.expiresAt));
                                  setEditingGroupPassId(null);
                                }}
                                className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                                title="Ablaufdatum ändern"
                              >
                                <Calendar className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGroupPassId(editingGroupPassId === g.id ? null : g.id);
                                  setEditingGroupPassVal('');
                                  setEditingGroupDateId(null);
                                }}
                                className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                                title="Passwort neu setzen"
                              >
                                <KeyRound className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleGroupActive(g)}
                                className={`p-1.5 rounded-lg cursor-pointer ${
                                  g.isActive
                                    ? 'text-emerald-600 hover:bg-amber-50 hover:text-amber-700'
                                    : 'text-slate-400 hover:bg-emerald-50 hover:text-emerald-600'
                                }`}
                                title={g.isActive ? 'Zugang deaktivieren' : 'Zugang aktivieren'}
                              >
                                <Power className="w-4 h-4" />
                              </button>
                              {confirmDeleteId === `grp_${g.id}` ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteGroupLogin(g.id)}
                                    className="px-2 py-1 bg-red-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                                  >
                                    Bestätigen
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-bold cursor-pointer"
                                  >
                                    Abbruch
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(`grp_${g.id}`)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                                  title="Gruppen-Login löschen"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {editingGroupDateId === g.id && (
                            <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                              <span className="text-[11px] font-bold text-slate-600">Neues Ablaufdatum:</span>
                              <input
                                type="date"
                                value={editingGroupDateVal}
                                onChange={(e) => setEditingGroupDateVal(e.target.value)}
                                className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveGroupDate(g.id)}
                                className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                              >
                                Speichern
                              </button>
                            </div>
                          )}

                          {editingGroupPassId === g.id && (
                            <div className="flex items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                              <span className="text-[11px] font-bold text-slate-600">Neues Passwort:</span>
                              <input
                                type="text"
                                minLength={4}
                                placeholder="Mind. 4 Zeichen"
                                value={editingGroupPassVal}
                                onChange={(e) => setEditingGroupPassVal(e.target.value)}
                                className="flex-1 px-2.5 py-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveGroupPassword(g.id)}
                                className="px-3 py-1 bg-indigo-600 text-white rounded-lg text-xs font-bold cursor-pointer"
                              >
                                Speichern
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* TAB 1: ROOMS / BOARDS */}
            {activeTab === 'rooms' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Aktive Projekträume moderieren</h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Hier können Sie Namen ändern oder veraltete/inaktive Whiteboard-Sitzungen löschen.
                  </p>
                </div>

                <div className="border border-slate-100 rounded-2xl overflow-hidden divide-y divide-slate-100">
                  {boards.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs">Keine Räume gefunden.</div>
                  ) : (
                    boards.map((b) => (
                      <div
                        key={b.id}
                        className="p-4 bg-white hover:bg-slate-50/50 flex items-center justify-between gap-4 transition-colors"
                      >
                        <div className="flex-1 min-w-0">
                          {editingBoardId === b.id ? (
                            <div className="flex items-center gap-2 max-w-md">
                              <input
                                type="text"
                                value={editingBoardName}
                                onChange={(e) => setEditingBoardName(e.target.value)}
                                className="px-3 py-1.5 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/10 text-slate-800 font-semibold"
                                maxLength={40}
                              />
                              <button
                                onClick={() => handleRenameBoard(b.id)}
                                className="p-1.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 cursor-pointer shadow-xs"
                                title="Speichern"
                              >
                                <Save className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setEditingBoardId(null)}
                                className="p-1.5 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-600 cursor-pointer"
                                title="Abbrechen"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <h5 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                              <span>{b.name}</span>
                              <span className="text-[9px] text-slate-400 font-mono">({b.id})</span>
                            </h5>
                          )}
                          <p className="text-[10px] text-slate-400 flex items-center gap-1 mt-1">
                            <Clock className="w-3.5 h-3.5 text-slate-300" />
                            Erstellt am: {new Date(b.createdAt).toLocaleDateString('de-DE')}{' '}
                            {new Date(b.createdAt).toLocaleTimeString('de-DE', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {editingBoardId !== b.id && (
                            <button
                              onClick={() => {
                                setEditingBoardId(b.id);
                                setEditingBoardName(b.name);
                              }}
                              className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                              title="Name anpassen"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          )}
                          {confirmDeleteId === `brd_${b.id}` ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDeleteBoard(b.id)}
                                className="px-2 py-1 bg-red-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                              >
                                Löschen
                              </button>
                              <button
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-bold cursor-pointer"
                              >
                                Abbruch
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteId(`brd_${b.id}`)}
                              className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="Board löschen"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: FEEDBACK REPLY */}
            {activeTab === 'feedback' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Nutzer-Feedback & Antworten</h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Hier sehen Sie alle abgegebenen Kommentare. Sie können Antworten hinterlassen, die direkt beim Kommentar angezeigt werden.
                  </p>
                </div>

                <div className="space-y-4">
                  {feedbacks.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      Keine Feedback-Kommentare vorhanden.
                    </div>
                  ) : (
                    feedbacks.map((f) => (
                      <div
                        key={f.id}
                        className="p-4 bg-slate-50 border border-slate-100 rounded-2xl space-y-3 relative hover:border-slate-200 transition-all"
                      >
                        <div className="flex justify-between items-start">
                          <div>
                            <span className="text-xs font-bold text-slate-800">{f.name}</span>
                            <span className="text-[10px] text-slate-400 block mt-0.5">
                              {new Date(f.timestamp).toLocaleDateString('de-DE')}{' '}
                              {new Date(f.timestamp).toLocaleTimeString('de-DE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          {confirmDeleteId === `fb_${f.id}` ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDeleteFeedback(f.id)}
                                className="px-2 py-1 bg-red-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                              >
                                Löschen
                              </button>
                              <button
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-bold cursor-pointer"
                              >
                                Abbruch
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteId(`fb_${f.id}`)}
                              className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="Kommentar löschen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="bg-white p-3 rounded-xl border border-slate-100 text-xs text-slate-700 font-medium break-words leading-relaxed">
                          {f.comment}
                        </div>

                        {f.reply && (
                          <div className="ml-4 pl-3.5 border-l-2 border-indigo-500 space-y-1 bg-indigo-50/30 p-2.5 rounded-r-xl">
                            <span className="text-[10px] font-extrabold text-indigo-700 uppercase tracking-wider flex items-center gap-1">
                              <Sparkles className="w-3 h-3 text-amber-500" />
                              <span>Antwort von Admin:</span>
                            </span>
                            <p className="text-xs text-slate-800 font-semibold leading-normal">{f.reply}</p>
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder={
                              f.reply
                                ? 'Antwort anpassen...'
                                : 'Hinterlassen Sie eine offizielle Antwort...'
                            }
                            value={replyTexts[f.id] || ''}
                            onChange={(e) =>
                              setReplyTexts((prev) => ({ ...prev, [f.id]: e.target.value }))
                            }
                            className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-medium"
                          />
                          <button
                            onClick={() => handleAddReply(f.id)}
                            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-xl shadow-xs cursor-pointer flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>{f.reply ? 'Ändern' : 'Antworten'}</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: EXTERNAL TOOL LINKS */}
            {activeTab === 'links' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Externe Links & Team-Tools verwalten</h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Legen Sie nützliche Verknüpfungen an (z.B. Jira, Figma, Shared Docs), die für alle Nutzer sichtbar sind.
                  </p>
                </div>

                <form
                  onSubmit={handleAddLink}
                  className="p-4 bg-slate-50 border border-slate-100 rounded-2xl grid grid-cols-1 md:grid-cols-2 gap-4"
                >
                  <div className="space-y-1 md:col-span-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Link-Titel / Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="z.B. Team-Figma Board"
                      value={newLinkTitle}
                      onChange={(e) => setNewLinkTitle(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-semibold"
                      maxLength={35}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Ziel-URL (Link)
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="z.B. figma.com/file/..."
                      value={newLinkUrl}
                      onChange={(e) => setNewLinkUrl(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-medium"
                    />
                  </div>
                  <div className="md:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={!newLinkTitle.trim() || !newLinkUrl.trim()}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      Link hinzufügen
                    </button>
                  </div>
                </form>

                <div className="border border-slate-100 rounded-2xl overflow-hidden divide-y divide-slate-100">
                  {links.length === 0 ? (
                    <div className="p-8 text-center text-slate-400 text-xs">
                      Noch keine externen Links eingepflegt.
                    </div>
                  ) : (
                    links.map((l) => (
                      <div key={l.id} className="p-4 bg-white flex items-center justify-between gap-4">
                        <div className="min-w-0 flex items-center gap-2.5">
                          <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                            <Link2 className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h6 className="text-xs font-bold text-slate-800 truncate">{l.title}</h6>
                            <a
                              href={l.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[10px] text-slate-400 hover:text-indigo-600 hover:underline flex items-center gap-1 truncate"
                            >
                              <span>{l.url}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>

                        {confirmDeleteId === `lnk_${l.id}` ? (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleDeleteLink(l.id)}
                              className="px-2 py-1 bg-red-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                            >
                              Löschen
                            </button>
                            <button
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 bg-slate-100 text-slate-600 rounded-lg text-[10px] font-bold cursor-pointer"
                            >
                              Abbruch
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setConfirmDeleteId(`lnk_${l.id}`)}
                            className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Link löschen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: CONTACT / PREFERENCES */}
            {activeTab === 'contact' && (
              <div className="space-y-6">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Direkte Kontaktmöglichkeiten anpassen</h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Hier können Sie die im Feedback-Bereich eingebettete offizielle Kontakt-E-Mail konfigurieren.
                  </p>
                </div>

                <form onSubmit={handleUpdateEmail} className="space-y-4 max-w-md">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                      Offizielle Kontakt E-Mail
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-3.5 text-slate-400">
                        <Mail className="w-4 h-4" />
                      </span>
                      <input
                        type="email"
                        required
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        placeholder="z.B. info@firma.de"
                        className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500 font-semibold"
                      />
                    </div>
                  </div>

                  {emailSuccess && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3.5 py-2.5 text-xs font-semibold flex items-center gap-1.5">
                      <Check className="w-4 h-4 text-emerald-600" />
                      Kontakt-E-Mail erfolgreich aktualisiert!
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSavingEmail || !newEmail.trim()}
                    className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-md transition-all cursor-pointer"
                  >
                    {isSavingEmail ? 'Wird gespeichert...' : 'Änderungen speichern'}
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex justify-between items-center bg-slate-50/50">
          <span className="text-[10px] text-slate-400 font-mono">
            Whiteboard Engine v2.3 • Google Admin: {ADMIN_GOOGLE_EMAIL}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-950 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer"
          >
            Dashboard schließen
          </button>
        </div>
      </div>
    </div>
  );
}
