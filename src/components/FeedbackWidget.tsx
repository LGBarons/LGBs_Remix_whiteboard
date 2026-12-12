import React, { useState, useEffect, useCallback } from 'react';
import { MessageSquare, Mail, Send, X, MessageCircle, User, ThumbsUp, Calendar, ShieldCheck } from 'lucide-react';
import { db, collection, addDoc, query, orderBy, limit, onSnapshot, doc } from '../lib/firebase.js';
import { authFetch } from '../lib/authClient.js';

interface FeedbackComment {
  id: string;
  name: string;
  comment: string;
  reply?: string;
  timestamp: any;
}

interface FeedbackWidgetProps {
  isOpen: boolean;
  onClose: () => void;
  isSelfHosted?: boolean;
  initialContactEmail?: string;
}

export default function FeedbackWidget({
  isOpen,
  onClose,
  isSelfHosted = true,
  initialContactEmail = 'support@lgb-solutions.icu',
}: FeedbackWidgetProps) {
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const [comments, setComments] = useState<FeedbackComment[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [contactEmail, setContactEmail] = useState(initialContactEmail);

  useEffect(() => {
    setContactEmail(initialContactEmail);
  }, [initialContactEmail]);

  const fetchSelfHostedFeedbacks = useCallback(async () => {
    if (!isOpen || !isSelfHosted) return;
    try {
      const res = await authFetch('/api/feedbacks');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setComments(data);
        }
      }
    } catch (err) {
      console.error('Error fetching feedbacks:', err);
    }
  }, [isOpen, isSelfHosted]);

  // Fetch contact email
  useEffect(() => {
    if (isSelfHosted) {
      authFetch('/api/config')
        .then((res) => res.json())
        .then((data) => {
          if (data.contactEmail) setContactEmail(data.contactEmail);
        })
        .catch(() => {});
      return;
    }

    try {
      const unsub = onSnapshot(doc(db, 'settings', 'contact'), (docSnap) => {
        if (docSnap.exists()) {
          setContactEmail(docSnap.data().email || 'support@lgb-solutions.icu');
        }
      });
      return () => unsub();
    } catch (err) {
      console.error('Error fetching contact email in FeedbackWidget:', err);
    }
  }, [isSelfHosted, isOpen]);

  // Subscribe or poll feedbacks
  useEffect(() => {
    if (!isOpen) return;

    if (isSelfHosted) {
      fetchSelfHostedFeedbacks();
      const interval = setInterval(fetchSelfHostedFeedbacks, 8000);
      return () => clearInterval(interval);
    }

    const q = query(collection(db, 'feedbacks'), orderBy('timestamp', 'desc'), limit(25));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: FeedbackComment[] = [];
        snapshot.forEach((d) => {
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
        setComments(list);
      },
      (err) => {
        console.error('Error listening to feedbacks:', err);
      }
    );

    return () => unsubscribe();
  }, [isOpen, isSelfHosted, fetchSelfHostedFeedbacks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim()) return;

    setIsSubmitting(true);
    try {
      if (isSelfHosted) {
        const res = await authFetch('/api/feedbacks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim() || 'Anonym',
            comment: comment.trim(),
          }),
        });
        if (res.ok) {
          const created = await res.json();
          setComments((prev) => [created, ...prev]);
        }
      } else {
        await addDoc(collection(db, 'feedbacks'), {
          name: name.trim() || 'Anonym',
          comment: comment.trim(),
          timestamp: { seconds: Math.floor(Date.now() / 1000) },
        });
      }
      setComment('');
      setName('');
      setSuccess(true);
      setTimeout(() => setSuccess(false), 4000);
    } catch (e) {
      console.error('Error saving feedback:', e);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl border border-slate-100 pointer-events-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-5 h-5 text-indigo-600" />
            <div>
              <h3 className="text-base font-bold text-slate-800 font-display">Feedback & Vorschläge</h3>
              <p className="text-[11px] text-slate-400">
                Teilen Sie Ihre Meinung oder kontaktieren Sie den Entwickler
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Panel */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-100">
          {/* Left: Feedback Form & Contact Info */}
          <div className="p-6 flex flex-col justify-between space-y-6">
            <div className="space-y-4">
              <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider">
                Feedback senden
              </h4>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Ihr Name (Optional)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-3.5 text-slate-400">
                      <User className="w-3.5 h-3.5" />
                    </span>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Anonym"
                      maxLength={30}
                      className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-medium"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Kommentar / Vorschlag
                  </label>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    required
                    placeholder="Was können wir verbessern? Ideen, Fehlerberichte..."
                    rows={4}
                    maxLength={500}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 placeholder-slate-400 text-xs focus:outline-hidden focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-500 transition-all font-medium resize-none"
                  />
                </div>

                {success && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3 py-2 text-[11px] font-semibold flex items-center gap-1.5">
                    <ThumbsUp className="w-3.5 h-3.5 text-emerald-600" />
                    Feedback erfolgreich gespeichert! Danke.
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || !comment.trim()}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Abschicken</span>
                </button>
              </form>
            </div>

            {/* Direct Email Contact Widget */}
            <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-indigo-50 text-indigo-600 rounded-lg">
                  <Mail className="w-4 h-4" />
                </div>
                <span className="text-xs font-bold text-slate-700 font-display">Direkter Kontakt</span>
              </div>
              <p className="text-[10px] text-slate-500 leading-relaxed">
                Möchten Sie eine direkte E-Mail senden? Kontaktieren Sie uns bei technischen Fragen oder geschäftlichen Anliegen.
              </p>
              <a
                href={`mailto:${contactEmail}?subject=Team-Whiteboard%20Feedback`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 hover:underline transition-colors mt-1"
              >
                <span>{contactEmail}</span>
                <Send className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Right: Comments Stream */}
          <div className="p-6 flex flex-col min-h-[250px] md:max-h-[500px]">
            <h4 className="text-xs font-extrabold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4 text-indigo-500" />
              Bisherige Kommentare ({comments.length})
            </h4>

            <div className="flex-1 overflow-y-auto space-y-3.5 pr-1 max-h-[350px]">
              {comments.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-8 text-slate-400">
                  <MessageSquare className="w-8 h-8 stroke-[1.2] text-slate-300 mb-2" />
                  <p className="text-xs font-medium">Noch keine Kommentare.</p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Seien Sie der Erste, der Feedback hinterlässt!
                  </p>
                </div>
              ) : (
                comments.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 bg-slate-50 border border-slate-100 rounded-xl space-y-1.5 relative overflow-hidden group hover:border-slate-200/80 transition-all flex flex-col"
                  >
                    <div className="flex justify-between items-center text-[10px]">
                      <span className="font-extrabold text-indigo-600 truncate max-w-[120px]">
                        {item.name}
                      </span>
                      <span className="text-slate-400 flex items-center gap-1 shrink-0 font-medium">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(item.timestamp).toLocaleDateString('de-DE')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed break-words whitespace-pre-wrap font-semibold">
                      {item.comment}
                    </p>

                    {item.reply && (
                      <div className="mt-2.5 p-2 bg-indigo-50/50 border border-indigo-100/60 rounded-xl space-y-1 self-stretch flex flex-col">
                        <div className="flex items-center gap-1 text-[9px] font-extrabold text-indigo-700 uppercase tracking-wide">
                          <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Admin-Antwort:</span>
                        </div>
                        <p className="text-[11px] text-slate-700 font-medium break-all leading-normal whitespace-pre-wrap pl-0.5">
                          {item.reply}
                        </p>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex justify-end bg-slate-50/50">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-950 text-white font-bold text-xs rounded-xl shadow-md transition-all cursor-pointer"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
}
