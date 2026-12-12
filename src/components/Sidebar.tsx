import React, { useState, useEffect, useRef } from 'react';
import { Users, Send, MessageSquare, Shield, ShieldAlert, ShieldCheck, X, Link2, ExternalLink } from 'lucide-react';
import { User, ChatMessage, Role } from '../types.js';

interface SidebarProps {
  users: User[];
  currentUser: User;
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  onUpdateUserRole: (userId: string, role: Role) => void;
  onClose?: () => void;
  externalLinks?: { id: string; title: string; url: string }[];
  onOpenPrivateChat?: (user: User) => void;
}

export default function Sidebar({
  users,
  currentUser,
  messages,
  onSendMessage,
  onUpdateUserRole,
  onClose,
  externalLinks = [],
  onOpenPrivateChat,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<'users' | 'chat' | 'links'>('users');
  const [inputText, setInputText] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll chat to bottom when new messages arrive
  useEffect(() => {
    if (activeTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, activeTab]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    onSendMessage(inputText.trim());
    setInputText('');
  };

  const getRoleIcon = (role: Role) => {
    switch (role) {
      case 'admin':
        return <ShieldAlert className="w-4 h-4 text-rose-500" title="Administrator" />;
      case 'editor':
        return <ShieldCheck className="w-4 h-4 text-indigo-500" title="Editor" />;
      case 'viewer':
        return <Shield className="w-4 h-4 text-slate-400" title="Viewer (Lesezugriff)" />;
    }
  };

  const getRoleLabel = (role: Role) => {
    switch (role) {
      case 'admin': return 'Admin';
      case 'editor': return 'Editor';
      case 'viewer': return 'Betrachter';
    }
  };

  const getDisplayRole = (u: User) => {
    if (u.role === 'admin') {
      return u.isAdminGlobal ? 'admin' : 'editor';
    }
    return u.role;
  };

  return (
    <div className="w-80 sm:w-96 bg-white border-l border-slate-200 flex flex-col h-full max-h-full overflow-hidden z-20 shadow-2xl relative select-none shrink-0">
      {/* Header and Close Button */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-white shrink-0">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 font-display">Menü & Chat</span>
        {onClose && (
          <button 
            onClick={onClose}
            className="p-1 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 transition-all cursor-pointer"
            title="Schließen"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Tabs Header */}
      <div className="flex border-b border-slate-100 bg-slate-50/50 p-2 gap-1 font-display shrink-0">
        <button
          onClick={() => setActiveTab('users')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-[10px] font-bold rounded-xl cursor-pointer transition-all ${
            activeTab === 'users'
              ? 'bg-white text-indigo-600 shadow-xs border border-slate-200/50'
              : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>User ({users.length})</span>
        </button>
        <button
          onClick={() => setActiveTab('chat')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-[10px] font-bold rounded-xl cursor-pointer transition-all ${
            activeTab === 'chat'
              ? 'bg-white text-indigo-600 shadow-xs border border-slate-200/50'
              : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Chat</span>
          {messages.length > 0 && (
            <span className="bg-indigo-600 text-white px-1.5 py-0.5 text-[9px] rounded-full font-extrabold scale-90 shadow-sm">
              {messages.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('links')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 text-[10px] font-bold rounded-xl cursor-pointer transition-all ${
            activeTab === 'links'
              ? 'bg-white text-indigo-600 shadow-xs border border-slate-200/50'
              : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          <span>Tools</span>
          {externalLinks.length > 0 && (
            <span className="bg-amber-500 text-slate-950 px-1.5 py-0.5 text-[9px] rounded-full font-extrabold scale-90 shadow-sm">
              {externalLinks.length}
            </span>
          )}
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'users' && (
          /* USERS PANEL */
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
            <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
              Aktive Nutzer im Raum
            </h3>
            
            <div className="space-y-2.5">
              {users.map((user) => {
                const isMe = user.id === currentUser.id;
                const isAdmin = currentUser.role === 'admin';
                const displayRole = getDisplayRole(user);

                return (
                  <div
                    key={user.id}
                    className={`flex items-center justify-between p-3 rounded-2xl border border-slate-100 hover:border-slate-200/80 bg-slate-50/40 transition-colors ${!isMe ? 'cursor-pointer hover:bg-slate-100/50' : ''}`}
                    title={isMe ? `Name: ${user.username}\nRolle: ${getRoleLabel(displayRole)} (Du)` : `Name: ${user.username}\nRolle: ${getRoleLabel(displayRole)}\nKlicken für privaten Chat`}
                    onClick={() => {
                      if (!isMe && onOpenPrivateChat) {
                        onOpenPrivateChat(user);
                      }
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Avatar & Presence Tracker Indicator */}
                      <div className="relative flex-shrink-0">
                        <span className="text-2xl w-10 h-10 flex items-center justify-center bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden">
                          {user.avatar && (user.avatar.startsWith('http') || user.avatar.startsWith('data:image')) ? (
                            <img src={user.avatar} className="w-full h-full object-cover" alt={user.username} />
                          ) : (
                            user.avatar
                          )}
                        </span>
                        <div
                          className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-white"
                          style={{ backgroundColor: user.color }}
                          title={`Farbe: ${user.color}`}
                        />
                      </div>

                      {/* Username & Current Role */}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 truncate flex items-center gap-1">
                          {user.username}
                          {isMe && <span className="text-[10px] bg-slate-100 text-slate-500 font-bold px-1.5 py-0.5 rounded-full">Ich</span>}
                        </p>
                        <p className="text-[10px] text-slate-400 font-medium flex items-center gap-1 mt-0.5">
                          {getRoleIcon(displayRole)}
                          {getRoleLabel(displayRole)}
                        </p>
                      </div>
                    </div>

                    {/* Role Modification for Admin */}
                    {isAdmin && !isMe ? (
                      <select
                        value={user.role}
                        onChange={(e) => {
                          e.stopPropagation(); // Prevent triggering private chat onClick
                          onUpdateUserRole(user.id, e.target.value as Role);
                        }}
                        className="text-xs bg-white border border-slate-200 rounded-lg py-1 px-1.5 text-slate-600 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium cursor-pointer"
                      >
                        <option value="admin">Admin</option>
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'chat' && (
          /* CHAT PANEL */
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-slate-50/40">
            {/* Messages Thread list */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 space-y-3">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 p-4 text-center">
                  <MessageSquare className="w-8 h-8 stroke-[1.2] text-slate-300 mb-2" />
                  <p className="text-xs font-semibold">Keine Nachrichten vorhanden</p>
                  <p className="text-[10px] text-slate-400 mt-1">Schreibe eine Nachricht, um das Team zu benachrichtigen!</p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMe = msg.userId === currentUser.id;
                  return (
                    <div
                      key={msg.id}
                      className={`flex items-start gap-2 max-w-[88%] ${
                        isMe ? 'ml-auto flex-row-reverse' : 'mr-auto'
                      }`}
                    >
                      {/* Avatar */}
                      <span className="text-lg flex-shrink-0 w-7 h-7 bg-white rounded-lg border border-slate-100 flex items-center justify-center shadow-sm overflow-hidden">
                        {msg.avatar && (msg.avatar.startsWith('http') || msg.avatar.startsWith('data:image')) ? (
                          <img src={msg.avatar} className="w-full h-full object-cover" alt={msg.username} />
                        ) : (
                          msg.avatar
                        )}
                      </span>

                      {/* Content */}
                      <div className="space-y-0.5 min-w-0">
                        <div className={`flex items-center gap-1 text-[10px] text-slate-400 ${isMe ? 'justify-end' : ''}`}>
                          <span className="font-bold truncate max-w-[80px]">{msg.username}</span>
                          <span>•</span>
                          <span>
                            {new Date(msg.timestamp).toLocaleTimeString('de-DE', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <div
                          className={`text-xs px-3 py-2 rounded-2xl shadow-sm leading-relaxed break-words ${
                            isMe
                              ? 'bg-indigo-600 text-white rounded-tr-none'
                              : 'bg-white text-slate-700 rounded-tl-none border border-slate-200/50'
                          }`}
                        >
                          {msg.text}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input Form - Always anchored at the bottom */}
            <form onSubmit={handleSend} className="shrink-0 p-3 bg-white border-t border-slate-200 flex gap-2 z-10 shadow-lg">
              <input
                type="text"
                required
                maxLength={400}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Nachricht schreiben..."
                className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 focus:bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all text-slate-800"
              />
              <button
                type="submit"
                disabled={!inputText.trim()}
                className="p-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-45 disabled:hover:bg-indigo-600 rounded-xl transition-all shadow-md cursor-pointer flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {activeTab === 'links' && (
          /* EXTERNAL LINKS PANEL */
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
            <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1">
              <Link2 className="w-3.5 h-3.5 text-indigo-500" />
              <span>Externe Tools & Links</span>
            </h3>

            <div className="space-y-2">
              {externalLinks.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-slate-400 p-6 text-center">
                  <Link2 className="w-8 h-8 stroke-[1.2] text-slate-300 mb-2" />
                  <p className="text-xs font-semibold">Keine Links hinterlegt</p>
                  <p className="text-[10px] text-slate-400 mt-1">Der Admin kann im Dashboard nützliche Arbeitslinks für das Team anlegen.</p>
                </div>
              ) : (
                externalLinks.map((link) => (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between p-3 bg-slate-50 hover:bg-indigo-50 border border-slate-100 rounded-xl text-xs text-slate-700 font-bold transition-all group shadow-2xs"
                  >
                    <span className="truncate pr-2 group-hover:text-indigo-650">{link.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-650 shrink-0" />
                  </a>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
