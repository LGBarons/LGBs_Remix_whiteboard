import React, { useState, useEffect, useRef } from 'react';
import { Send, X, MessageSquare, Lock } from 'lucide-react';
import { User } from '../types.js';
import { db, collection, doc, setDoc, query, orderBy, onSnapshot } from '../lib/firebase.js';

interface PrivateChatModalProps {
  boardId: string;
  currentUser: User;
  otherUser: User;
  onClose: () => void;
}

interface PrivateMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  recipientId: string;
  text: string;
  timestamp: number;
}

export default function PrivateChatModal({
  boardId,
  currentUser,
  otherUser,
  onClose,
}: PrivateChatModalProps) {
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<PrivateMessage[]>([]);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Sync private messages in real-time
  useEffect(() => {
    if (!boardId || !currentUser.id || !otherUser.id) return;

    const q = query(
      collection(db, 'boards', boardId, 'private_messages'),
      orderBy('timestamp', 'asc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const msgs: PrivateMessage[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() as PrivateMessage;
          // Only include messages between currentUser and otherUser
          if (
            (data.senderId === currentUser.id && data.recipientId === otherUser.id) ||
            (data.senderId === otherUser.id && data.recipientId === currentUser.id)
          ) {
            msgs.push(data);
          }
        });
        setMessages(msgs);
      },
      (err) => {
        console.error('Error synchronizing private messages:', err);
      }
    );

    return () => unsubscribe();
  }, [boardId, currentUser.id, otherUser.id]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const msgId = 'pmsg_' + Math.random().toString(36).substring(2, 11);
    const newMsg = {
      id: msgId,
      senderId: currentUser.id,
      senderName: currentUser.username,
      senderAvatar: currentUser.avatar,
      recipientId: otherUser.id,
      text: inputText.trim(),
      timestamp: Date.now(),
    };

    setInputText('');

    try {
      await setDoc(doc(db, 'boards', boardId, 'private_messages', msgId), newMsg);
    } catch (err) {
      console.error('Error sending private message:', err);
    }
  };

  const getDisplayRoleLabel = (u: User) => {
    if (u.role === 'admin') {
      return u.isAdminGlobal ? 'Admin' : 'Editor';
    }
    return u.role === 'editor' ? 'Editor' : 'Betrachter';
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center z-55 p-4 select-none animate-in fade-in duration-200">
      {/* Modal Card */}
      <div 
        className="bg-white rounded-3xl shadow-2xl border border-slate-200/60 w-full max-w-md h-[520px] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-3 min-w-0">
            {/* Other User Avatar */}
            <div className="relative">
              <span className="text-2xl w-10 h-10 flex items-center justify-center bg-white rounded-xl shadow-sm border border-slate-150 overflow-hidden">
                {otherUser.avatar && (otherUser.avatar.startsWith('http') || otherUser.avatar.startsWith('data:image')) ? (
                  <img src={otherUser.avatar} className="w-full h-full object-cover" alt={otherUser.username} />
                ) : (
                  otherUser.avatar
                )}
              </span>
              <div 
                className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-white"
                style={{ backgroundColor: otherUser.color }}
              />
            </div>

            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-800 truncate flex items-center gap-1.5">
                <span>{otherUser.username}</span>
                <span className="text-[10px] bg-indigo-50 text-indigo-600 font-extrabold px-1.5 py-0.5 rounded-md uppercase tracking-wider">
                  Privat
                </span>
              </h2>
              <p className="text-[10px] text-slate-400 font-medium flex items-center gap-1 mt-0.5">
                Rolle: <span className="font-semibold text-slate-600">{getDisplayRoleLabel(otherUser)}</span>
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-400 hover:text-slate-600 transition-all cursor-pointer"
            title="Schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Info Banner */}
        <div className="bg-slate-50 px-4 py-2 border-b border-slate-100/60 flex items-center gap-1.5 text-[10px] font-medium text-slate-500 justify-center">
          <Lock className="w-3 h-3 text-indigo-500 shrink-0" />
          <span>Dieser Chat ist privat und nur für euch beide sichtbar.</span>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/30">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-400 p-4 text-center">
              <MessageSquare className="w-10 h-10 stroke-[1.2] text-slate-300 mb-2" />
              <p className="text-xs font-semibold">Keine Nachrichten vorhanden</p>
              <p className="text-[10px] text-slate-400 mt-1">Schreibe eine private Nachricht an {otherUser.username}!</p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMe = msg.senderId === currentUser.id;
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2.5 max-w-[85%] ${
                    isMe ? 'ml-auto flex-row-reverse' : 'mr-auto'
                  }`}
                >
                  {/* Sender Avatar */}
                  <span className="text-lg flex-shrink-0 w-8 h-8 bg-white rounded-lg border border-slate-100 flex items-center justify-center shadow-sm overflow-hidden">
                    {msg.senderAvatar && (msg.senderAvatar.startsWith('http') || msg.senderAvatar.startsWith('data:image')) ? (
                      <img src={msg.senderAvatar} className="w-full h-full object-cover" alt={msg.senderName} />
                    ) : (
                      msg.senderAvatar
                    )}
                  </span>

                  {/* Message Bubble & Time */}
                  <div className="space-y-0.5 min-w-0">
                    <div className={`flex items-center gap-1 text-[9px] text-slate-400 ${isMe ? 'justify-end' : ''}`}>
                      <span className="font-bold truncate max-w-[80px]">{msg.senderName}</span>
                      <span>•</span>
                      <span>
                        {new Date(msg.timestamp).toLocaleTimeString('de-DE', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div
                      className={`text-xs px-3 py-2 rounded-2xl shadow-sm leading-relaxed break-words whitespace-pre-wrap ${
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

        {/* Send Input Form */}
        <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-100 flex gap-2">
          <input
            type="text"
            required
            maxLength={400}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={`Schreibe eine Nachricht an ${otherUser.username}...`}
            className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 focus:bg-white rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all text-slate-800"
          />
          <button
            type="submit"
            disabled={!inputText.trim()}
            className="p-2 bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-45 disabled:hover:bg-indigo-600 rounded-xl transition-all shadow-md cursor-pointer flex items-center justify-center"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
