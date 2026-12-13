// BRAND SECURITY PROTECTION: (C) 2026 LGB & Google AI Studio Coding Agent. Signature: [LGB-STUDIO-PRO-SECURE-KEY]
// Unauthorized reproduction or distribution is strictly prohibited.
import React, { useState, useEffect, useRef } from 'react';
import { Board, WhiteboardElement, ChatMessage, User, Role, ClientCursor, Point, AuthSession } from './types.js';
import BoardList from './components/BoardList.js';
import Auth from './components/Auth.js';
import Canvas from './components/Canvas.js';
import Toolbar from './components/Toolbar.js';
import Sidebar from './components/Sidebar.js';
import SpecialElementsModal from './components/SpecialElementsModal.js';
import MediaChat from './components/MediaChat.js';
import PrivateChatModal from './components/PrivateChatModal.js';
import { ShieldCheck, LogOut, Info, ShieldAlert, CloudLightning, MessageSquare, Users, Cloud, Settings, Save, FolderOpen, RotateCcw, LogIn, Share2, Copy } from 'lucide-react';
import PasscodeGate from './components/PasscodeGate.js';
import AdminPanel from './components/AdminPanel.js';
import AdminLoginModal from './components/AdminLoginModal.js';
import FeedbackWidget from './components/FeedbackWidget.js';
import { useLiveScreenShare } from './hooks/useLiveScreenShare.js';
import { compressImage } from './lib/imageCompressor.js';
import {
  DEFAULT_DOGHOUSE,
  DEFAULT_NAV_RULER,
  DEFAULT_FLIGHTLOG,
  DEFAULT_FLIGHT_CHART,
  FLIGHT_CHART_PRESETS,
  FlightChartPresetKey,
  FlightGroundSpeed,
  parseFlightRouteData,
  computeFlightRouteGeometry,
  resolveLegDogHouse,
  getWaypointType,
  getWaypointDisplayLabel,
  getWaypointSymbolAngle,
  getActiveFlightChart,
  getCalibratedPxPerNm,
  parseChartCalibration,
  serializeChartCalibration,
} from './lib/flightPlanning.js';
import {
  authFetch,
  getAuthToken,
  setAuthToken,
  clearLegacyAuthStorage,
} from './lib/authClient.js';
import { 
  db, 
  auth,
  signOut,
  collection, 
  doc, 
  setDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  query, 
  orderBy, 
  onSnapshot, 
  writeBatch,
  deleteField 
} from './lib/firebase.js';

class FirestoreVirtualSocket {
  private listeners: Record<string, Set<(event: MessageEvent) => void>> = {};
  private unsubscribe: (() => void) | null = null;
  public readyState: number = 1; // WebSocket.OPEN

  constructor(private boardId: string, private myUserId: string) {
    const q = query(
      collection(db, 'boards', boardId, 'signals'),
      orderBy('timestamp', 'asc')
    );
    this.unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const data = change.doc.data();
          if (data.to === this.myUserId && data.from !== this.myUserId) {
            const payload = {
              type: 'webrtc_signal',
              from: data.from,
              to: data.to,
              signal: data.signal
            };
            const event = new MessageEvent('message', {
              data: JSON.stringify(payload)
            });
            this.listeners['message']?.forEach(cb => cb(event));
          }
        }
      });
    }, (err) => {
      console.error('Virtual socket signals sync error:', err);
    });
  }

  send(dataStr: string) {
    try {
      const payload = JSON.parse(dataStr);
      if (payload.type === 'webrtc_signal') {
        const signalId = 'sig_' + Math.random().toString(36).substring(2, 11);
        setDoc(doc(db, 'boards', this.boardId, 'signals', signalId), {
          from: payload.from,
          to: payload.to,
          signal: payload.signal,
          timestamp: Date.now()
        }).catch(err => console.error('Error sending signal:', err));
      }
    } catch (e) {
      console.error('Error sending via virtual socket:', e);
    }
  }

  addEventListener(type: string, callback: any) {
    if (!this.listeners[type]) {
      this.listeners[type] = new Set();
    }
    this.listeners[type].add(callback);
  }

  removeEventListener(type: string, callback: any) {
    this.listeners[type]?.delete(callback);
  }

  close() {
    if (this.unsubscribe) {
      this.unsubscribe();
    }
    this.readyState = 3; // CLOSED
  }
}

export default function App() {
  const isLocalAutostart = (() => {
    const params = new URLSearchParams(window.location.search);
    const host = window.location.hostname;
    return params.get('autostart') === '1' && (host === 'localhost' || host === '127.0.0.1');
  })();

  // Navigation & Board Room Selection - Defaulting to query param if present, else null (showing BoardList overview)
  const [selectedBoardId, setSelectedBoardId] = useState<string | null>(() => {
    if (isLocalAutostart) return 'local-board';
    const params = new URLSearchParams(window.location.search);
    const boardParam = params.get('boardId');
    return boardParam || null;
  });
  const [selectedBoardName, setSelectedBoardName] = useState<string>(() => {
    if (isLocalAutostart) return 'Flugplanung (Lokal)';
    const params = new URLSearchParams(window.location.search);
    if (params.get('boardId')) {
      return 'Lade Board...';
    }
    return 'Dashboard';
  });

  // Identity / Authentication Onboarding - Preset default to null to always trigger user selection on join/create
  const [identity, setIdentity] = useState<{ username: string; avatar: string; role: Role } | null>(() =>
    isLocalAutostart ? { username: 'Pilot', avatar: '✈️', role: 'admin' } : null
  );

  const [showWelcomeModal, setShowWelcomeModal] = useState(!isLocalAutostart);
  const [hasUnexportedChanges, setHasUnexportedChanges] = useState(false);
  const [loadedBoardSource, setLoadedBoardSource] = useState<'blanko' | 'user-file'>(() => {
    const cached = localStorage.getItem('board_elements_local-board');
    return cached ? 'user-file' : 'blanko';
  });

  const [myUserId] = useState(() => {
    const savedId = localStorage.getItem('board_user_id');
    if (savedId) return savedId;
    const newId = 'user_' + Math.random().toString(36).substring(2, 11);
    localStorage.setItem('board_user_id', newId);
    return newId;
  });

  // Core Collaborative States
  const [elements, setElements] = useState<Record<string, WhiteboardElement>>({});
  const [users, setUsers] = useState<User[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cursors, setCursors] = useState<Record<string, ClientCursor>>({});
  const [activeDrawer, setActiveDrawer] = useState<{ userId: string; username: string } | null>(null);

  // Navigation & Toolbar Layout Config
  const [activeTool, setActiveTool] = useState<WhiteboardElement['type'] | 'select' | 'pan'>('pencil');
  const [color, setColor] = useState('#1F2937');
  const [fillColor, setFillColor] = useState('transparent');
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [zoom, setZoom] = useState(1);

  // Military Flight Planning Route Drawing Tool Settings
  const [flightGroundSpeed, setFlightGroundSpeed] = useState<FlightGroundSpeed>(480);
  const [flightTickMode, setFlightTickMode] = useState<'cumulative' | 'per_leg'>('cumulative');
  const [flightHalfMinuteTicks, setFlightHalfMinuteTicks] = useState<boolean>(true);
  const [isCalibratingMap, setIsCalibratingMap] = useState<boolean>(false);

  // Undo & Redo History stacks
  const [undoStack, setUndoStack] = useState<Record<string, WhiteboardElement>[]>([]);
  const [redoStack, setRedoStack] = useState<Record<string, WhiteboardElement>[]>([]);

  // Local Offline Synchronization Queue
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [offlineQueue, setOfflineQueue] = useState<WhiteboardElement[]>([]);

  // Sidebar visibility state (overlay drawer/modal)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Active user for private chat modal
  const [activePrivateChatUser, setActivePrivateChatUser] = useState<User | null>(null);

  // Special elements modal & Custom uploaded emojis
  const [isSelfHosted, setIsSelfHosted] = useState(true);
  const [useHttpFallback, setUseHttpFallback] = useState(false);
  const [isSpecialElementsModalOpen, setIsSpecialElementsModalOpen] = useState(false);
  const [specialModalTab, setSpecialModalTab] = useState<'tools' | 'flight' | 'emojis'>('tools');
  const [customEmojis, setCustomEmojis] = useState<{ id: string; url: string; name: string; createdAt: number }[]>([]);

  // Synchronize custom emojis for the selected board
  useEffect(() => {
    if (!selectedBoardId) {
      setCustomEmojis([]);
      return;
    }
    if (selectedBoardId === 'local-board' || isSelfHosted) {
      const cached = localStorage.getItem(`board_custom_emojis_${selectedBoardId}`);
      if (cached) {
        try {
          setCustomEmojis(JSON.parse(cached));
        } catch (e) {
          setCustomEmojis([]);
        }
      } else {
        setCustomEmojis([]);
      }
      return;
    }
    try {
      const q = query(
        collection(db, 'boards', selectedBoardId, 'custom_emojis'),
        orderBy('createdAt', 'desc')
      );
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          list.push({
            id: docSnap.id,
            url: data.url || '',
            name: data.name || 'Emoji',
            createdAt: data.createdAt || Date.now()
          });
        });
        setCustomEmojis(list);
      }, (err) => {
        console.error('Error listening to custom emojis:', err);
      });
      return () => unsubscribe();
    } catch (err) {
      console.error('Error setting up custom emojis listener:', err);
    }
  }, [selectedBoardId, isSelfHosted]);

  // Authentication, Google Administration & External Tool Links States
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const isAdminGlobal = Boolean(authSession?.isAdmin);
  const [isAdminPanelOpen, setIsAdminPanelOpen] = useState(false);
  const [isAdminLoginOpen, setIsAdminLoginOpen] = useState(false);
  const [externalLinks, setExternalLinks] = useState<{ id: string; title: string; url: string }[]>([]);
  const [contactEmail, setContactEmail] = useState('support@lgb-solutions.icu');
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);

  // Initialize/Update default links or fetch from API once authenticated
  useEffect(() => {
    if (!authSession) return;
    if (isSelfHosted) {
      authFetch('/api/links')
        .then(res => (res.ok ? res.json() : []))
        .then(data => {
          if (Array.isArray(data)) {
            setExternalLinks(data);
          }
        })
        .catch(() => {});
      return;
    }
    const initDefaultLinks = async () => {
      try {
        const linksCollRef = collection(db, 'links');
        const querySnapshot = await getDocs(linksCollRef);
        
        let hasProggi = false;
        let proggiDocId = '';
        
        querySnapshot.forEach((doc) => {
          const data = doc.data();
          const title = (data.title || '').toLowerCase();
          if (title.includes('proggi') || title.includes('bildeditor')) {
            hasProggi = true;
            proggiDocId = doc.id;
          }
        });
        
        if (!hasProggi) {
          const linkId = 'link_proggibe';
          await setDoc(doc(db, 'links', linkId), {
            id: linkId,
            title: 'Proggi Bildeditor',
            url: 'https://proggibe.lgb-solutions.icu/',
            createdAt: Date.now()
          });
          console.log('Seeded default Proggi Bildeditor link successfully.');
        } else if (proggiDocId) {
          const docRef = doc(db, 'links', proggiDocId);
          await updateDoc(docRef, {
            url: 'https://proggibe.lgb-solutions.icu/'
          });
          console.log('Updated Proggi Bildeditor link URL successfully.');
        }
      } catch (err) {
        console.error('Error seeding default links:', err);
      }
    };
    initDefaultLinks();
  }, [isSelfHosted, authSession]);

  // Synchronize Contact Email Settings
  useEffect(() => {
    if (isSelfHosted) return;
    try {
      const unsubscribe = onSnapshot(doc(db, 'settings', 'contact'), (docSnap) => {
        if (docSnap.exists()) {
          setContactEmail(docSnap.data().email || 'support@lgb-solutions.icu');
        }
      });
      return () => unsubscribe();
    } catch (err) {
      console.error('Error listening to contact settings in App:', err);
    }
  }, [isSelfHosted]);

  // Fetch external links (Firestore backup mode)
  useEffect(() => {
    if (isSelfHosted) return;
    try {
      const q = query(collection(db, 'links'), orderBy('createdAt', 'desc'));
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const linksData: { id: string; title: string; url: string }[] = [];
        snapshot.forEach((doc) => {
          const data = doc.data();
          linksData.push({
            id: doc.id,
            title: data.title || '',
            url: data.url || ''
          });
        });
        setExternalLinks(linksData);
      }, (err) => {
        console.error('Error listening to links:', err);
      });
      return () => unsubscribe();
    } catch (err) {
      console.error('Error setting up links onSnapshot:', err);
    }
  }, [isSelfHosted]);

  // Synchronize isAdminGlobal status to user's presence document
  useEffect(() => {
    if (selectedBoardId && identity && !isSelfHosted) {
      try {
        const userDocRef = doc(db, 'boards', selectedBoardId, 'users', myUserId);
        updateDoc(userDocRef, { isAdminGlobal: isAdminGlobal }).catch(() => {});
      } catch (e) {
        // Ignore errors if user document is not yet registered
      }
    }
  }, [isAdminGlobal, selectedBoardId, identity, myUserId, isSelfHosted]);

  const handleAdminSignIn = () => {
    setIsAdminLoginOpen(true);
  };

  const handleFullLogout = async () => {
    try {
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }
      await signOut(auth).catch(() => {});
      await authFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
      setAuthToken(null);
      clearLegacyAuthStorage();
      setIsAdminPanelOpen(false);
      setIdentity(null);
      setSelectedBoardId(null);
      setAuthSession(null);
    } catch (err) {
      console.error('Logout error:', err);
    }
  };

  const handleAdminSignOut = () => {
    void handleFullLogout();
  };

  // Socket & Image upload references
  const socketRef = useRef<WebSocket | null>(null);
  const [activeSocket, setActiveSocket] = useState<WebSocket | null>(null);
  const imageUploadRef = useRef<HTMLInputElement | null>(null);
  const jsonUploadRef = useRef<HTMLInputElement | null>(null);
  const isInitialLoadRef = useRef(true);

  // Synchronize browser connection status
  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    authFetch('/api/config')
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.selfHosted === 'boolean') {
          setIsSelfHosted(data.selfHosted);
          setContactEmail(data.contactEmail || 'support@lgb-solutions.icu');
        }
      })
      .catch(() => {});
  }, []);

  const sendWsMessage = async (payload: any) => {
    if (isSelfHosted && socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify(payload));
      return true;
    }
    if (isSelfHosted && selectedBoardId && selectedBoardId !== 'local-board') {
      try {
        const res = await authFetch(`/api/boards/${selectedBoardId}/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: myUserId,
            payload: {
              ...payload,
              user: identity,
            }
          }),
        });
        if (res.status === 401) {
          setAuthToken(null);
          setAuthSession(null);
          return false;
        }
        return res.ok;
      } catch (err) {
        console.error('HTTP sync POST error:', err);
      }
    }
    return false;
  };

  // Warn when closing browser with unexported changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnexportedChanges) {
        const message = 'Sie haben ungesicherte Änderungen. Möchten Sie Ihr Board vor dem Schließen als .json-Datei exportieren?';
        e.preventDefault();
        e.returnValue = message;
        return message;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnexportedChanges]);

  // Sync URL query parameter with selectedBoardId
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedBoardId && selectedBoardId !== 'local-board') {
      url.searchParams.set('boardId', selectedBoardId);
    } else {
      url.searchParams.delete('boardId');
    }
    window.history.pushState({}, '', url.toString());
  }, [selectedBoardId]);

  // Local mode state loading and presence management
  useEffect(() => {
    if (selectedBoardId !== 'local-board' || !identity) return;

    setIsOffline(false);

    // Flag that we are doing an initial load so auto-save doesn't mark it as modified immediately
    isInitialLoadRef.current = true;

    const cachedElements = localStorage.getItem('board_elements_local-board');
    if (cachedElements) {
      try {
        setElements(JSON.parse(cachedElements));
      } catch (e) {
        setElements({});
      }
    } else {
      setElements({});
    }

    const cachedMessages = localStorage.getItem('board_messages_local-board');
    if (cachedMessages) {
      try {
        setMessages(JSON.parse(cachedMessages));
      } catch (e) {
        setMessages([]);
      }
    } else {
      setMessages([]);
    }

    setUsers([{
      id: myUserId,
      username: identity.username,
      avatar: identity.avatar,
      color: '#4F46E5',
      role: 'admin',
      isMuted: false,
      isCameraOff: true,
      lastActive: Date.now()
    }]);
  }, [selectedBoardId, identity, myUserId]);

  // Auto-save changes to localStorage in local mode & mark unexported changes
  useEffect(() => {
    if (selectedBoardId !== 'local-board' || !identity) return;

    // Skip the very first run to prevent setting hasUnexportedChanges on load
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      return;
    }

    localStorage.setItem('board_elements_local-board', JSON.stringify(elements));
    setHasUnexportedChanges(true);
  }, [elements, selectedBoardId, identity]);

  useEffect(() => {
    if (selectedBoardId !== 'local-board' || !identity) return;

    localStorage.setItem('board_messages_local-board', JSON.stringify(messages));
  }, [messages, selectedBoardId, identity]);

  // Synchronize board elements, messages, users, cursors and signals via WebSocket/Firestore
  useEffect(() => {
    if (!authSession || !selectedBoardId || !identity) return;
    if (selectedBoardId === 'local-board') return;

    setIsOffline(false);

    // Initial cache loading
    const cachedElements = localStorage.getItem(`board_elements_${selectedBoardId}`);
    if (cachedElements) {
      try {
        setElements(JSON.parse(cachedElements));
      } catch (e) {
        setElements({});
      }
    } else {
      setElements({});
    }

    const cachedMessages = localStorage.getItem(`board_messages_${selectedBoardId}`);
    if (cachedMessages) {
      try {
        setMessages(JSON.parse(cachedMessages));
      } catch (e) {
        setMessages([]);
      }
    } else {
      setMessages([]);
    }

    if (isSelfHosted) {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsToken = getAuthToken();
      const wsUrl = `${protocol}//${window.location.host}/ws?boardId=${selectedBoardId}&userId=${myUserId}&username=${encodeURIComponent(identity.username)}&avatar=${encodeURIComponent(identity.avatar)}&role=${identity.role}${wsToken ? `&token=${encodeURIComponent(wsToken)}` : ''}`;
      let ws: WebSocket | null = null;

      try {
        ws = new WebSocket(wsUrl);
        socketRef.current = ws;
        setActiveSocket(ws);

        ws.onopen = () => {
          setUseHttpFallback(false);
        };

        ws.onerror = () => {
          console.warn('WebSocket connection error or blocked by proxy. Enabling HTTP Polling fallback.');
          setUseHttpFallback(true);
        };

        ws.onclose = () => {
          console.log('WebSocket connection closed.');
          setUseHttpFallback(true);
        };

        ws.onmessage = (event) => {
          try {
            const payload = JSON.parse(event.data);
            switch (payload.type) {
              case 'init':
                setElements(payload.data.elements || {});
                setMessages(payload.data.messages || []);
                setUsers(payload.data.users || []);
                if (payload.data.activeDrawer !== undefined) {
                  setActiveDrawer(payload.data.activeDrawer);
                }
                localStorage.setItem(`board_elements_${selectedBoardId}`, JSON.stringify(payload.data.elements || {}));
                localStorage.setItem(`board_messages_${selectedBoardId}`, JSON.stringify(payload.data.messages || []));
                break;
              case 'drawing_lock_updated':
                setActiveDrawer(payload.activeDrawer);
                break;
              case 'user_joined':
                setUsers(prev => {
                  if (prev.some(u => u.id === payload.user.id)) return prev;
                  return [...prev, payload.user];
                });
                break;
              case 'user_left':
                setUsers(prev => prev.filter(u => u.id !== payload.userId));
                setCursors(prev => {
                  const next = { ...prev };
                  delete next[payload.userId];
                  return next;
                });
                break;
              case 'user_updated':
                setUsers(prev => prev.map(u => u.id === payload.user.id ? payload.user : u));
                break;
              case 'cursor_move':
                setCursors(prev => ({
                  ...prev,
                  [payload.cursor.userId]: payload.cursor
                }));
                break;
              case 'element_created':
              case 'element_updated':
                setElements(prev => ({
                  ...prev,
                  [payload.element.id]: payload.element
                }));
                break;
              case 'element_deleted':
                setElements(prev => {
                  const next = { ...prev };
                  delete next[payload.elementId];
                  return next;
                });
                break;
              case 'canvas_cleared':
                setElements({});
                break;
              case 'chat_message':
                setMessages(prev => {
                  if (prev.some(m => m.id === payload.message.id)) return prev;
                  return [...prev, payload.message];
                });
                break;
              case 'role_updated':
                setUsers(prev => prev.map(u => u.id === payload.userId ? { ...u, role: payload.role } : u));
                break;
              case 'sync_offline':
                setElements(prev => {
                  const next = { ...prev };
                  (payload.elements || []).forEach((el: any) => {
                    next[el.id] = el;
                  });
                  return next;
                });
                break;
            }
          } catch (e) {
            console.error('Error parsing WS message:', e);
          }
        };
      } catch (e) {
        console.warn('Failed to construct WebSocket, enabling HTTP Polling fallback.', e);
        setUseHttpFallback(true);
      }

      // Proactive fallback trigger if WebSocket is not open within 2.5s
      const wsTimeout = setTimeout(() => {
        if (!socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
          setUseHttpFallback(true);
        }
      }, 2500);

      return () => {
        clearTimeout(wsTimeout);
        if (ws) ws.close();
        socketRef.current = null;
        setActiveSocket(null);
      };
    } else {
      // 0. Subscribe to Board metadata (e.g. board name)
      const unsubBoard = onSnapshot(doc(db, 'boards', selectedBoardId), (snap) => {
        if (snap.exists()) {
          const boardData = snap.data();
          if (boardData && boardData.name) {
            setSelectedBoardName(boardData.name);
          }
        }
      }, (err) => {
        console.error('Firestore board document sync error:', err);
      });

      // 1. Join Board / Register User Presence
      const userDocRef = doc(db, 'boards', selectedBoardId, 'users', myUserId);
      
      getDocs(collection(db, 'boards', selectedBoardId, 'users')).then((snap) => {
        const isFirst = snap.empty;
        const finalRole = isFirst ? 'admin' : identity.role;
        
        const colors = [
          '#E02424', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6',
          '#EC4899', '#06B6D4', '#F97316', '#14B8A6', '#6366F1'
        ];
        const userColor = colors[Math.floor(Math.random() * colors.length)];

        setDoc(userDocRef, {
          id: myUserId,
          username: identity.username,
          avatar: identity.avatar,
          color: userColor,
          role: finalRole,
          isMuted: false,
          isCameraOff: true,
          lastActive: Date.now(),
          isAdminGlobal: isAdminGlobal,
        });
      }).catch(err => {
        console.error('Error checking user presence:', err);
      });

      // Heartbeat to keep user presence alive (throttled to 20 seconds to conserve Firestore quota)
      const heartbeatInterval = setInterval(() => {
        updateDoc(userDocRef, { lastActive: Date.now() }).catch(() => {});
      }, 20000);

      // Unload listener to clean up presence on tab close/reload
      const handleBeforeUnload = () => {
        deleteDoc(userDocRef).catch(() => {});
      };
      window.addEventListener('beforeunload', handleBeforeUnload);

      // 2. Subscribe to Elements subcollection
      const unsubElements = onSnapshot(collection(db, 'boards', selectedBoardId, 'elements'), (snapshot) => {
        const newElements: Record<string, WhiteboardElement> = {};
        snapshot.forEach((d) => {
          newElements[d.id] = d.data() as WhiteboardElement;
        });
        setElements(newElements);
        localStorage.setItem(`board_elements_${selectedBoardId}`, JSON.stringify(newElements));
      }, (err) => {
        console.error('Firestore elements sync error:', err);
      });

      // 3. Subscribe to Messages subcollection
      const unsubMessages = onSnapshot(
        query(collection(db, 'boards', selectedBoardId, 'messages'), orderBy('timestamp', 'asc')), 
        (snapshot) => {
          const msgs: ChatMessage[] = [];
          snapshot.forEach((d) => {
            msgs.push(d.data() as ChatMessage);
          });
          setMessages(msgs);
          localStorage.setItem(`board_messages_${selectedBoardId}`, JSON.stringify(msgs));
        }, (err) => {
          console.error('Firestore messages sync error:', err);
        }
      );

      // 4. Subscribe to Users presence
      const unsubUsers = onSnapshot(collection(db, 'boards', selectedBoardId, 'users'), (snapshot) => {
        const usersList: User[] = [];
        const now = Date.now();
        snapshot.forEach((d) => {
          const u = d.data() as User;
          // Keep user if they don't have lastActive yet, or if they have been active in the last 60 seconds (aligned with 20s heartbeat)
          if (!u.lastActive || now - u.lastActive < 60000) {
            usersList.push(u);
          }
        });
        setUsers(usersList);
      }, (err) => {
        console.error('Firestore users presence sync error:', err);
      });

      // 5. Subscribe to Cursors
      const unsubCursors = onSnapshot(collection(db, 'boards', selectedBoardId, 'cursors'), (snapshot) => {
        const cursorMap: Record<string, ClientCursor> = {};
        const now = Date.now();
        snapshot.forEach((d) => {
          if (d.id !== myUserId) {
            const data = d.data();
            if (now - (data.updatedAt || 0) < 15000) { // stale check: 15 seconds
              cursorMap[d.id] = data as ClientCursor;
            }
          }
        });
        setCursors(cursorMap);
      }, (err) => {
        console.error('Firestore cursors sync error:', err);
      });

      // 6. Setup Virtual WebSocket for WebRTC signaling
      const virtualSocket = new FirestoreVirtualSocket(selectedBoardId, myUserId);
      socketRef.current = virtualSocket as any;
      setActiveSocket(virtualSocket as any);

      return () => {
        clearInterval(heartbeatInterval);
        window.removeEventListener('beforeunload', handleBeforeUnload);
        unsubBoard();
        unsubElements();
        unsubMessages();
        unsubUsers();
        unsubCursors();
        virtualSocket.close();
        socketRef.current = null;
        setActiveSocket(null);
        // Remove presence on leave
        deleteDoc(userDocRef).catch(err => console.error('Error removing user presence:', err));
      };
    }
  }, [authSession, selectedBoardId, identity, isSelfHosted]);

  // Local user instance representation
  const foundMe = users.find(u => u.id === myUserId);
  const me: User = foundMe
    ? {
        ...foundMe,
        role: isAdminGlobal ? 'admin' : foundMe.role,
        isAdminGlobal,
      }
    : {
        id: myUserId,
        username: identity?.username || 'Anonym',
        avatar: identity?.avatar || '👤',
        color: '#3B82F6',
        role: isAdminGlobal ? 'admin' : (identity?.role || 'editor'),
        isAdminGlobal,
      };

  // HTTP Polling Sync Fallback Effect (when corporate network / firewall blocks WebSockets)
  useEffect(() => {
    if (!authSession || !isSelfHosted || !selectedBoardId || !identity || selectedBoardId === 'local-board') return;
    if (!useHttpFallback) return;

    let isMounted = true;
    const fetchSync = async () => {
      try {
        const url = `/api/boards/${selectedBoardId}/sync?userId=${myUserId}&username=${encodeURIComponent(identity.username)}&avatar=${encodeURIComponent(identity.avatar)}&role=${identity.role}`;
        const res = await authFetch(url);
        if (res.status === 401) {
          setAuthToken(null);
          setAuthSession(null);
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (!isMounted) return;
          if (data.name) setSelectedBoardName(data.name);
          if (data.elements) setElements(data.elements);
          if (data.messages) setMessages(data.messages);
          if (data.users) setUsers(data.users);
          if (data.activeDrawer !== undefined) setActiveDrawer(data.activeDrawer);
        }
      } catch (e) {
        console.error('HTTP Polling sync error:', e);
      }
    };

    fetchSync();
    const interval = setInterval(fetchSync, 2000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [authSession, isSelfHosted, selectedBoardId, identity, useHttpFallback, myUserId]);

  const handleClaimDrawingLock = async () => {
    if (activeDrawer && activeDrawer.userId === myUserId) {
      if (selectedBoardId === 'local-board') {
        setActiveDrawer(null);
      } else {
        await sendWsMessage({ type: 'release_drawing_lock' });
      }
    } else {
      if (selectedBoardId === 'local-board') {
        setActiveDrawer({ userId: myUserId, username: identity?.username || 'Ich' });
      } else {
        await sendWsMessage({ type: 'claim_drawing_lock' });
      }
    }
  };

  const handleUpdateElement = async (el: WhiteboardElement) => {
    // Keep history for undo stack (save state prior to edit)
    const prevElements = { ...elements };
    setUndoStack(prev => [...prev, prevElements]);
    setRedoStack([]); // Clear redo on new action

    setElements(prev => ({ ...prev, [el.id]: el }));

    if (selectedBoardId) {
      if (selectedBoardId === 'local-board') return;
      if (isSelfHosted) {
        sendWsMessage({ type: 'element_updated', element: el });
      } else {
        try {
          await setDoc(doc(db, 'boards', selectedBoardId, 'elements', el.id), el);
          const currentElementCount = Object.keys(elements).length + (elements[el.id] ? 0 : 1);
          await updateDoc(doc(db, 'boards', selectedBoardId), { elementCount: currentElementCount });
        } catch (err) {
          console.error('Error writing element to Firestore:', err);
        }
      }
    }
  };

  const handleDeleteElement = async (id: string) => {
    const prevElements = { ...elements };
    setUndoStack(prev => [...prev, prevElements]);
    setRedoStack([]);

    setElements(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

    if (selectedBoardId) {
      if (selectedBoardId === 'local-board') return;
      if (isSelfHosted) {
        sendWsMessage({ type: 'element_deleted', elementId: id });
      } else {
        try {
          await deleteDoc(doc(db, 'boards', selectedBoardId, 'elements', id));
          const currentElementCount = Math.max(0, Object.keys(elements).length - 1);
          await updateDoc(doc(db, 'boards', selectedBoardId), { elementCount: currentElementCount });
        } catch (err) {
          console.error('Error deleting element in Firestore:', err);
        }
      }
    }
  };

  // Live view-only browser tab / screen share on the whiteboard
  const {
    isSharingScreen,
    screenShareStreams,
    screenShareError,
    clearScreenShareError,
    startScreenShare,
    stopScreenShare,
  } = useLiveScreenShare({
    elements,
    users,
    currentUser: me,
    socket: activeSocket,
    zoom,
    onCreateOrUpdateElement: handleUpdateElement,
    onDeleteElement: handleDeleteElement,
  });

  const handleToggleScreenShare = () => {
    if (isSharingScreen) {
      stopScreenShare({ deleteCanvasElement: true });
    } else {
      startScreenShare();
    }
  };

  const handleClearCanvas = async () => {
    if (me.role === 'viewer') return;
    if (!confirm('Möchtest du das gesamte Whiteboard wirklich leeren?')) return;

    const prevElements = { ...elements };
    setUndoStack(prev => [...prev, prevElements]);
    setRedoStack([]);

    setElements({});

    if (selectedBoardId) {
      if (selectedBoardId === 'local-board') return;
      if (isSelfHosted) {
        sendWsMessage({ type: 'canvas_cleared' });
      } else {
        try {
          const querySnapshot = await getDocs(collection(db, 'boards', selectedBoardId, 'elements'));
          const batch = writeBatch(db);
          querySnapshot.forEach((doc) => {
            batch.delete(doc.ref);
          });
          await batch.commit();
          await updateDoc(doc(db, 'boards', selectedBoardId), { elementCount: 0 });
        } catch (err) {
          console.error('Error clearing canvas in Firestore:', err);
        }
      }
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!text.trim()) return;

    if (selectedBoardId) {
      if (selectedBoardId === 'local-board') {
        const msgId = 'msg_' + Math.random().toString(36).substring(2, 11);
        const msg: ChatMessage = {
          id: msgId,
          userId: myUserId,
          username: me.username,
          avatar: me.avatar,
          text: text.trim(),
          timestamp: Date.now(),
        };
        setMessages(prev => [...prev, msg]);
        return;
      }
      if (isSelfHosted) {
        sendWsMessage({ type: 'chat_message', text: text.trim() });
      } else {
        try {
          const msgId = 'msg_' + Math.random().toString(36).substring(2, 11);
          const msg: ChatMessage = {
            id: msgId,
            userId: myUserId,
            username: me.username,
            avatar: me.avatar,
            text: text.trim(),
            timestamp: Date.now(),
          };
          await setDoc(doc(db, 'boards', selectedBoardId, 'messages', msgId), msg);
        } catch (err) {
          console.error('Error sending message to Firestore:', err);
        }
      }
    }
  };

  const handleUpdateUserRole = async (userId: string, newRole: Role) => {
    if (me.role !== 'admin') return;
    if (selectedBoardId) {
      if (selectedBoardId === 'local-board') return;
      if (isSelfHosted) {
        sendWsMessage({ type: 'role_updated', userId, role: newRole });
      } else {
        try {
          await updateDoc(doc(db, 'boards', selectedBoardId, 'users', userId), { role: newRole });
        } catch (err) {
          console.error('Error updating user role in Firestore:', err);
        }
      }
    }
  };

  const handleUpdateUserPresence = async (update: Partial<User>) => {
    if (selectedBoardId) {
      if (selectedBoardId === 'local-board') {
        setUsers(prev => prev.map(u => u.id === myUserId ? { ...u, ...update } : u));
        return;
      }
      if (isSelfHosted) {
        sendWsMessage({ type: 'user_updated', user: update });
      } else {
        try {
          const cleanUpdate: Record<string, any> = {};
          for (const [key, val] of Object.entries(update)) {
            if (val === undefined) {
              cleanUpdate[key] = deleteField();
            } else {
              cleanUpdate[key] = val;
            }
          }
          if (Object.keys(cleanUpdate).length > 0) {
            await updateDoc(doc(db, 'boards', selectedBoardId, 'users', myUserId), cleanUpdate);
          }
        } catch (err) {
          console.error('Error updating presence in Firestore:', err);
        }
      }
    }
  };

  // Throttled cursor position sender over Firestore / WS
  const cursorThrottleRef = useRef<number>(0);
  const handleSendCursor = async (x: number, y: number) => {
    if (isOffline) return;
    
    // Quota optimization: If no other users are on this board, skip cursor writes completely!
    const otherActiveUsers = users.filter(u => u.id !== myUserId);
    if (otherActiveUsers.length === 0) return;

    const now = Date.now();
    if (now - cursorThrottleRef.current > 150) { // Throttled to ~7 FPS (150ms) for high performance and minimal latency
      cursorThrottleRef.current = now;
      const rect = document.getElementById('canvas-container')?.getBoundingClientRect();
      if (rect && selectedBoardId) {
        const canvasX = (x - rect.left - ((window as any).__panOffset?.x || 0)) / ((window as any).__zoom || 1);
        const canvasY = (y - rect.top - ((window as any).__panOffset?.y || 0)) / ((window as any).__zoom || 1);
        
        if (isSelfHosted) {
          sendWsMessage({ type: 'cursor_move', x: canvasX, y: canvasY });
        } else {
          try {
            await setDoc(doc(db, 'boards', selectedBoardId, 'cursors', myUserId), {
              userId: myUserId,
              username: me.username,
              avatar: me.avatar,
              color: me.color || '#3B82F6',
              x: canvasX,
              y: canvasY,
              updatedAt: Date.now()
            });
          } catch (e) {
            // Ignore transient write errors
          }
        }
      }
    }
  };

  // Sync panOffset & zoom with global scope for cursor calculation
  const setGlobalZoomAndPan = (z: number, pan: Point) => {
    (window as any).__zoom = z;
    (window as any).__panOffset = pan;
  };

  // Undo / Redo triggers
  const handleUndo = async () => {
    if (undoStack.length === 0 || me.role === 'viewer') return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack(prev => [...prev, elements]);
    setElements(previous);
    setUndoStack(prev => prev.slice(0, -1));

    if (selectedBoardId) {
      if (selectedBoardId === 'local-board') return;
      if (isSelfHosted) {
        sendWsMessage({ type: 'canvas_cleared' });
        sendWsMessage({ type: 'sync_offline', elements: Object.values(previous) });
      } else {
        try {
          // Overwrite full elements state
          const querySnapshot = await getDocs(collection(db, 'boards', selectedBoardId, 'elements'));
          const batch = writeBatch(db);
          querySnapshot.forEach((doc) => {
            batch.delete(doc.ref);
          });
          (Object.values(previous) as WhiteboardElement[]).forEach((el) => {
            batch.set(doc(db, 'boards', selectedBoardId, 'elements', el.id), el);
          });
          await batch.commit();
          await updateDoc(doc(db, 'boards', selectedBoardId), { elementCount: Object.keys(previous).length });
        } catch (err) {
          console.error('Error undoing elements state:', err);
        }
      }
    }
  };

  const handleRedo = async () => {
    if (redoStack.length === 0 || me.role === 'viewer') return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack(prev => [...prev, elements]);
    setElements(next);
    setRedoStack(prev => prev.slice(0, -1));

    if (selectedBoardId) {
      if (selectedBoardId === 'local-board') return;
      if (isSelfHosted) {
        sendWsMessage({ type: 'canvas_cleared' });
        sendWsMessage({ type: 'sync_offline', elements: Object.values(next) });
      } else {
        try {
          // Overwrite full elements state
          const querySnapshot = await getDocs(collection(db, 'boards', selectedBoardId, 'elements'));
          const batch = writeBatch(db);
          querySnapshot.forEach((doc) => {
            batch.delete(doc.ref);
          });
          (Object.values(next) as WhiteboardElement[]).forEach((el) => {
            batch.set(doc(db, 'boards', selectedBoardId, 'elements', el.id), el);
          });
          await batch.commit();
          await updateDoc(doc(db, 'boards', selectedBoardId), { elementCount: Object.keys(next).length });
        } catch (err) {
          console.error('Error redoing elements state:', err);
        }
      }
    }
  };

  // Helper to add special elements to canvas (on click template)
  const handleAddSpecialElement = (type: string, customUrl?: string) => {
    if (!selectedBoardId) return;
    const id = 'el_' + Math.random().toString(36).substring(2, 11);
    
    // Default position at canvas center
    const x = 300;
    const y = 200;

    let newEl: WhiteboardElement = {
      id,
      type: type as any,
      x,
      y,
      width: 150,
      height: 90,
      color: color,
      fillColor: fillColor,
      strokeWidth: strokeWidth,
      createdBy: me.id,
      creatorName: me.username,
      updatedAt: Date.now(),
    };

    if (type === 'mindmap') {
      newEl.text = "Hauptthema\nZweig 1\nZweig 2\nZweig 3";
      newEl.width = 280;
      newEl.height = 180;
      newEl.fillColor = '#EEF2FF';
      newEl.color = '#6366F1';
    } else if (type === 'flowchart') {
      newEl.text = "Prozess-Schritt";
      newEl.width = 180;
      newEl.height = 90;
      newEl.fillColor = '#ECFDF5';
      newEl.color = '#059669';
      newEl.strokeWidth = 2;
    } else if (type === 'table') {
      newEl.text = "Kopf 1 | Kopf 2\nInhalt A | Inhalt B\nInhalt C | Inhalt D";
      newEl.width = 300;
      newEl.height = 160;
      newEl.fillColor = '#ffffff';
      newEl.color = '#cbd5e1';
    } else if (type === 'emoji') {
      newEl.width = 60;
      newEl.height = 60;
      if (customUrl) {
        newEl.imageUrl = customUrl;
        newEl.text = '';
      } else {
        newEl.text = '😀';
      }
    } else if (type === 'gif') {
      newEl.imageUrl = "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExdWxhN3B6cmZ5cnZudHlhd3p3NTAydWlrbmQ4NmdpcTRjNHRzNXNjdSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3NtY188QaxDdC/giphy.gif";
      newEl.width = 200;
      newEl.height = 150;
    } else if (type === 'doghouse') {
      newEl.width = 190;
      newEl.height = 190;
      newEl.color = '#1E293B';
      newEl.fillColor = 'rgba(255,255,255,0.94)';
      newEl.strokeWidth = 2;
      newEl.text = JSON.stringify(DEFAULT_DOGHOUSE);
    } else if (type === 'nav_ruler') {
      newEl.width = 520;
      newEl.height = 370;
      newEl.color = '#64748B';
      newEl.fillColor = 'rgba(255,255,255,0.96)';
      newEl.strokeWidth = 2;
      newEl.text = JSON.stringify(DEFAULT_NAV_RULER);
    } else if (type === 'flightlog') {
      newEl.width = 580;
      newEl.height = 340;
      newEl.color = '#334155';
      newEl.fillColor = '#ffffff';
      newEl.strokeWidth = 1.5;
      newEl.text = JSON.stringify(DEFAULT_FLIGHTLOG);
    } else if (type === 'ip_marker') {
      newEl.width = 56;
      newEl.height = 56;
      newEl.color = '#0F172A';
      newEl.fillColor = 'transparent';
      newEl.strokeWidth = 3;
      newEl.text = 'IP';
    } else if (type === 'tgt_marker') {
      newEl.width = 62;
      newEl.height = 62;
      newEl.color = '#DC2626';
      newEl.fillColor = 'transparent';
      newEl.strokeWidth = 3;
      newEl.text = 'TGT';
    }

    setElements(prev => ({ ...prev, [id]: newEl }));
    handleUpdateElement(newEl);
  };

  // Upload high-resolution aeronautical / tactical map as locked background layer
  const handleUploadBackgroundMap = async (file: File) => {
    if (!selectedBoardId) return;
    try {
      const base64Content = await compressImage(file, 2400, 2400, 0.85);

      // Measure natural dimensions to keep aspect ratio intact
      const dims = await new Promise<{ w: number; h: number }>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const targetW = 1800;
          const ratio = img.naturalWidth > 0 ? img.naturalHeight / img.naturalWidth : 0.7;
          resolve({ w: targetW, h: Math.round(targetW * ratio) });
        };
        img.onerror = () => resolve({ w: 1800, h: 1200 });
        img.src = base64Content;
      });

      let mapUrl = base64Content;
      try {
        const res = await authFetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: file.name.replace(/\.[^/.]+$/, '') + '_map.jpg',
            filedata: base64Content,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.url) mapUrl = data.url;
        }
      } catch {
        // Keep base64 fallback
      }

      const mapEl: WhiteboardElement = {
        id: DEFAULT_FLIGHT_CHART.id,
        type: 'image',
        x: 0,
        y: 0,
        width: dims.w,
        height: dims.h,
        imageUrl: mapUrl,
        color: 'transparent',
        strokeWidth: 0,
        zIndex: -100,
        isLocked: true,
        createdBy: me.id,
        creatorName: me.username,
        updatedAt: Date.now(),
      };

      setElements(prev => ({ ...prev, [DEFAULT_FLIGHT_CHART.id]: mapEl }));
      handleUpdateElement(mapEl);
      // Offer immediate 2-point calibration right after uploading a custom chart
      setIsCalibratingMap(true);
    } catch (err) {
      console.error('Error uploading background map:', err);
      alert('Karten-Upload fehlgeschlagen.');
    }
  };

  // Active flight chart & calibrated scale (px/NM)
  const activeFlightChart = getActiveFlightChart(elements);
  const hasFlightMap = Boolean(activeFlightChart);
  const activePxPerNm = getCalibratedPxPerNm(elements);

  // Sync updated pxPerNm across all existing flight_route elements on the board
  const syncRouteScales = (nextPxPerNm: number, baseElements: Record<string, WhiteboardElement>) => {
    const updatedRoutes: WhiteboardElement[] = [];
    for (const el of Object.values(baseElements)) {
      if (el.type === 'flight_route') {
        const parsed = parseFlightRouteData(el.text);
        if (parsed.pxPerNm !== nextPxPerNm) {
          updatedRoutes.push({
            ...el,
            text: JSON.stringify({ ...parsed, pxPerNm: nextPxPerNm }),
            updatedAt: Date.now(),
          });
        }
      }
    }
    return updatedRoutes;
  };

  // Load built-in calibrated flight planning chart (TPC 1:500,000 or ONC E-2 1:1,000,000)
  const handleLoadFlightChart = (presetKey: FlightChartPresetKey = 'tpc_500k') => {
    if (!selectedBoardId) return;
    const preset = FLIGHT_CHART_PRESETS[presetKey] || DEFAULT_FLIGHT_CHART;
    const mapEl: WhiteboardElement = {
      id: preset.id,
      type: 'image',
      x: 0,
      y: 0,
      width: preset.width,
      height: preset.height,
      imageUrl: preset.url,
      text: serializeChartCalibration({
        pxPerNm: preset.pxPerNm,
        referenceWidth: preset.width,
        presetKey: preset.presetKey,
        label: preset.shortLabel,
      }),
      color: 'transparent',
      strokeWidth: 0,
      zIndex: -100,
      isLocked: true,
      createdBy: me.id,
      creatorName: me.username,
      updatedAt: Date.now(),
    };

    const updatedRoutes = syncRouteScales(preset.pxPerNm, elements);
    setElements(prev => {
      const next: Record<string, WhiteboardElement> = { ...prev, [preset.id]: mapEl };
      for (const route of updatedRoutes) {
        next[route.id] = route;
      }
      return next;
    });
    handleUpdateElement(mapEl);
    for (const route of updatedRoutes) {
      handleUpdateElement(route);
    }
    setIsCalibratingMap(false);
  };

  const handleLoadDefaultFlightMap = () => handleLoadFlightChart('tpc_500k');

  const handleApplyMapCalibration = (pxPerNm: number) => {
    const chartEl: WhiteboardElement | null =
      getActiveFlightChart<WhiteboardElement>(elements) ||
      (Object.values(elements) as WhiteboardElement[]).find((el) => el.type === 'image') ||
      null;

    const updatedRoutes = syncRouteScales(pxPerNm, elements);
    let updatedChart: WhiteboardElement | null = null;
    if (chartEl) {
      const existingCal = parseChartCalibration(chartEl.text);
      updatedChart = {
        ...chartEl,
        text: serializeChartCalibration({
          pxPerNm,
          referenceWidth: Math.abs(chartEl.width || 1800),
          presetKey: existingCal?.presetKey,
          label: existingCal?.label || 'Kalibrierte Karte',
        }),
        updatedAt: Date.now(),
      };
    }

    setElements(prev => {
      const next: Record<string, WhiteboardElement> = { ...prev };
      if (updatedChart) next[updatedChart.id] = updatedChart;
      for (const route of updatedRoutes) {
        next[route.id] = route;
      }
      return next;
    });
    if (updatedChart) handleUpdateElement(updatedChart);
    for (const route of updatedRoutes) {
      handleUpdateElement(route);
    }
    setIsCalibratingMap(false);
    setActiveTool('flight_route');
  };

  const handleSelectFlightRouteTool = () => {
    if (!hasFlightMap && selectedBoardId) {
      handleLoadFlightChart('tpc_500k');
    }
    setIsCalibratingMap(false);
    setActiveTool('flight_route');
  };

  // Local File Base64 multipart-simulated uploads
  const handleLocalImageUpload = async (file: File): Promise<string | null> => {
    try {
      // Compress the image file to a safe, highly-optimized base64 string before uploading or storing
      const base64Content = await compressImage(file, 800, 800, 0.75);

      // Try uploading to the server first
      try {
        const res = await authFetch('/api/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ filename: file.name.replace(/\.[^/.]+$/, "") + ".jpg", filedata: base64Content }),
        });

        if (res.ok) {
          const data = await res.json();
          return data.url; // e.g. /uploads/170000_image.png
        }
      } catch (err) {
        console.warn('Server upload failed or unreachable, falling back to local Base64 data URI', err);
      }

      // Fallback: return the Base64 data URL directly
      return base64Content;
    } catch (e) {
      console.error('Error uploading file locally:', e);
      alert('Lokaler Bildupload fehlgeschlagen.');
      return null;
    }
  };

  const handleAddCustomEmojiLocal = async (emoji: { url: string; name: string; createdAt: number }) => {
    const id = 'emoji_' + Math.random().toString(36).substring(2, 11);
    const newEmoji = { id, ...emoji };
    setCustomEmojis(prev => {
      const next = [newEmoji, ...prev];
      localStorage.setItem('local_board_custom_emojis', JSON.stringify(next));
      return next;
    });
  };

  const handleDeleteCustomEmojiLocal = async (id: string) => {
    setCustomEmojis(prev => {
      const next = prev.filter(e => e.id !== id);
      localStorage.setItem('local_board_custom_emojis', JSON.stringify(next));
      return next;
    });
  };

  // Export board elements to cropped SVG file
  const handleExportToSvg = () => {
    const elList = Object.values(elements) as WhiteboardElement[];
    if (elList.length === 0) {
      alert('Das Whiteboard ist leer. Es gibt nichts zu exportieren!');
      return;
    }

    // 1. Calculate bounding box of all elements to crop precisely
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    elList.forEach((el) => {
      if (el.type === 'pencil' && el.points) {
        el.points.forEach(p => {
          minX = Math.min(minX, p.x);
          minY = Math.min(minY, p.y);
          maxX = Math.max(maxX, p.x);
          maxY = Math.max(maxY, p.y);
        });
      } else if ((el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route') && el.points) {
        el.points.forEach(p => {
          minX = Math.min(minX, el.x + p.x);
          minY = Math.min(minY, el.y + p.y);
          maxX = Math.max(maxX, el.x + p.x);
          maxY = Math.max(maxY, el.y + p.y);
        });
      } else {
        const w = el.width || 0;
        const h = el.height || 0;
        const x1 = Math.min(el.x, el.x + w);
        const y1 = Math.min(el.y, el.y + h);
        const x2 = Math.max(el.x, el.x + w);
        const y2 = Math.max(el.y, el.y + h);

        minX = Math.min(minX, x1);
        minY = Math.min(minY, y1);
        maxX = Math.max(maxX, x2);
        maxY = Math.max(maxY, y2);
      }
    });

    // Add some padding to bounds
    minX -= 40;
    minY -= 40;
    maxX += 40;
    maxY += 40;

    const width = maxX - minX;
    const height = maxY - minY;

    // 2. Format SVG string
    let svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${width}" height="${height}" style="background-color: #F8FAFC;">\n`;
    
    // Add grid pattern defs
    svgContent += `  <defs>\n`;
    svgContent += `    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">\n`;
    svgContent += `      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#F1F5F9" stroke-width="0.5" />\n`;
    svgContent += `    </pattern>\n`;
    svgContent += `  </defs>\n`;
    svgContent += `  <rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="url(#grid)" />\n`;

    // Render nodes sorted by zIndex so background maps appear behind drawings
    elList
      .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
      .forEach((el) => {
      const w = el.width || 0;
      const h = el.height || 0;

      if (el.type === 'pencil' && el.points && el.points.length > 0) {
        let d = `M ${el.points[0].x} ${el.points[0].y}`;
        for (let i = 1; i < el.points.length; i++) {
          const xc = (el.points[i].x + el.points[i - 1].x) / 2;
          const yc = (el.points[i].y + el.points[i - 1].y) / 2;
          d += ` Q ${el.points[i - 1].x} ${el.points[i - 1].y}, ${xc} ${yc}`;
        }
        svgContent += `  <path d="${d}" fill="none" stroke="${el.color}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" />\n`;
      } 
      else if (el.type === 'rect') {
        const x = w < 0 ? el.x + w : el.x;
        const y = h < 0 ? el.y + h : el.y;
        svgContent += `  <rect x="${x}" y="${y}" width="${Math.abs(w)}" height="${Math.abs(h)}" stroke="${el.color}" fill="${el.fillColor || 'none'}" stroke-width="${el.strokeWidth}" rx="4" />\n`;
      } 
      else if (el.type === 'circle') {
        const cx = el.x + w / 2;
        const cy = el.y + h / 2;
        svgContent += `  <ellipse cx="${cx}" cy="${cy}" rx="${Math.abs(w / 2)}" ry="${Math.abs(h / 2)}" stroke="${el.color}" fill="${el.fillColor || 'none'}" stroke-width="${el.strokeWidth}" />\n`;
      } 
      else if (el.type === 'line') {
        svgContent += `  <line x1="${el.x}" y1="${el.y}" x2="${el.x + w}" y2="${el.y + h}" stroke="${el.color}" stroke-width="${el.strokeWidth}" stroke-linecap="round" />\n`;
      } 
      else if (el.type === 'arrow') {
        const angle = Math.atan2(h, w);
        const len = 15;
        const ax = el.x + w;
        const ay = el.y + h;
        const x3 = ax - len * Math.cos(angle - Math.PI / 6);
        const y3 = ay - len * Math.sin(angle - Math.PI / 6);
        const x4 = ax - len * Math.cos(angle + Math.PI / 6);
        const y4 = ay - len * Math.sin(angle + Math.PI / 6);

        svgContent += `  <g>\n`;
        svgContent += `    <line x1="${el.x}" y1="${el.y}" x2="${ax}" y2="${ay}" stroke="${el.color}" stroke-width="${el.strokeWidth}" stroke-linecap="round" />\n`;
        svgContent += `    <polygon points="${ax},${ay} ${x3},${y3} ${x4},${y4}" fill="${el.color}" />\n`;
        svgContent += `  </g>\n`;
      } 
      else if (el.type === 'text') {
        svgContent += `  <text x="${el.x}" y="${el.y + 18}" fill="${el.color}" font-size="15px" font-weight="500" font-family="sans-serif">${el.text}</text>\n`;
      } 
      else if (el.type === 'sticky') {
        const x = w < 0 ? el.x + w : el.x;
        const y = h < 0 ? el.y + h : el.y;
        svgContent += `  <g>\n`;
        svgContent += `    <rect x="${x}" y="${y}" width="${Math.abs(w)}" height="${Math.abs(h)}" fill="${el.fillColor || '#FEF08A'}" rx="8" />\n`;
        svgContent += `    <text x="${x + 12}" y="${y + 24}" fill="#1F2937" font-size="12px" font-weight="600" font-family="sans-serif">${el.text}</text>\n`;
        svgContent += `  </g>\n`;
      }
      else if (el.type === 'flight_route' && el.points && el.points.length > 1) {
        const rData = parseFlightRouteData(el.text);
        const geom = computeFlightRouteGeometry({ x: el.x, y: el.y }, el.points, rData);
        const d = el.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${el.x + p.x} ${el.y + p.y}`).join(' ');
        const stroke = el.color || '#E11D48';
        svgContent += `  <g>\n`;
        svgContent += `    <path d="${d}" fill="none" stroke="rgba(255,255,255,0.9)" stroke-width="${(el.strokeWidth || 3) + 3.5}" stroke-linecap="round" stroke-linejoin="round" />\n`;
        svgContent += `    <path d="${d}" fill="none" stroke="${stroke}" stroke-width="${el.strokeWidth || 3}" stroke-linecap="round" stroke-linejoin="round" />\n`;
        geom.ticks.forEach((tick) => {
          const halfLen = tick.isHalfMinute ? 5.5 : tick.isFiveMinute ? 14 : 10;
          svgContent += `    <line x1="${tick.x - tick.nx * halfLen}" y1="${tick.y - tick.ny * halfLen}" x2="${tick.x + tick.nx * halfLen}" y2="${tick.y + tick.ny * halfLen}" stroke="${stroke}" stroke-width="${tick.isHalfMinute ? 1.8 : 3}" stroke-linecap="round" />\n`;
          if (!tick.isHalfMinute && tick.label) {
            svgContent += `    <text x="${tick.x + tick.nx * 20}" y="${tick.y + tick.ny * 20 + 4}" text-anchor="middle" font-size="11" font-weight="bold" font-family="monospace" fill="#0F172A">${tick.label}</text>\n`;
          }
        });
        if (rData.showLegLabels) {
          geom.legs.forEach((leg) => {
            if (leg.lengthPx < 85) return;
            const dh = resolveLegDogHouse(leg, rData);
            const dx = dh.anchorX - dh.width / 2;
            const dy = dh.anchorY - dh.height / 2;
            const dw = dh.width;
            const dhh = dh.height;
            const roofBaseY = dy + dhh * 0.37;
            const rowH = (dhh * 0.63) / 3;
            const midX = dx + dw / 2;
            const poly = `${midX},${dy} ${dx + dw},${roofBaseY} ${dx + dw},${dy + dhh} ${dx},${dy + dhh} ${dx},${roofBaseY}`;
            svgContent += `    <line x1="${leg.midpoint.x}" y1="${leg.midpoint.y}" x2="${dh.anchorX}" y2="${dh.anchorY}" stroke="${stroke}" stroke-width="1.4" stroke-dasharray="4,3" />\n`;
            svgContent += `    <g transform="rotate(${dh.rotationDeg}, ${dh.anchorX}, ${dh.anchorY})">\n`;
            svgContent += `      <polygon points="${poly}" fill="rgba(255,255,255,0.96)" stroke="#0F172A" stroke-width="1.7" />\n`;
            svgContent += `      <line x1="${dx}" y1="${roofBaseY}" x2="${dx + dw}" y2="${roofBaseY}" stroke="#0F172A" stroke-width="1.5" />\n`;
            svgContent += `      <line x1="${dx}" y1="${roofBaseY + rowH}" x2="${dx + dw}" y2="${roofBaseY + rowH}" stroke="#334155" stroke-width="1" />\n`;
            svgContent += `      <line x1="${dx}" y1="${roofBaseY + rowH * 2}" x2="${dx + dw}" y2="${roofBaseY + rowH * 2}" stroke="#334155" stroke-width="1" />\n`;
            svgContent += `      <line x1="${midX}" y1="${roofBaseY}" x2="${midX}" y2="${dy + dhh}" stroke="#334155" stroke-width="1" />\n`;
            svgContent += `      <text x="${midX}" y="${dy + dhh * 0.21}" text-anchor="middle" font-size="7" font-weight="bold" font-family="sans-serif" fill="#B45309">${dh.legLabel}</text>\n`;
            svgContent += `      <text x="${midX}" y="${roofBaseY - 4.5}" text-anchor="middle" font-size="11.5" font-weight="bold" font-family="monospace" fill="#0F172A">${dh.heading}</text>\n`;
            svgContent += `      <text x="${dx + dw * 0.25}" y="${roofBaseY + rowH - 4}" text-anchor="middle" font-size="8.8" font-weight="bold" font-family="monospace" fill="#0F172A">${dh.distance}</text>\n`;
            svgContent += `      <text x="${dx + dw * 0.75}" y="${roofBaseY + rowH - 4}" text-anchor="middle" font-size="8.8" font-weight="bold" font-family="monospace" fill="#0F172A">${dh.ete}</text>\n`;
            svgContent += `      <text x="${dx + dw * 0.25}" y="${roofBaseY + rowH * 2 - 4}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="monospace" fill="#0F172A">${dh.altitude}</text>\n`;
            svgContent += `      <text x="${dx + dw * 0.75}" y="${roofBaseY + rowH * 2 - 4}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="monospace" fill="#BE123C">${dh.esa}</text>\n`;
            svgContent += `      <text x="${dx + dw * 0.25}" y="${dy + dhh - 4}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="monospace" fill="#047857">${dh.fuel}</text>\n`;
            svgContent += `      <text x="${dx + dw * 0.75}" y="${dy + dhh - 4}" text-anchor="middle" font-size="8.5" font-weight="bold" font-family="monospace" fill="#0F172A">${dh.speed}</text>\n`;
            svgContent += `    </g>\n`;
          });
        }
        el.points.forEach((pt, idx) => {
          const wx = el.x + pt.x;
          const wy = el.y + pt.y;
          const wpType = getWaypointType(rData, idx);
          const wpLabel = getWaypointDisplayLabel(rData, idx);
          if (wpType === 'ip') {
            const ang = getWaypointSymbolAngle(geom.legs, idx);
            svgContent += `    <g transform="rotate(${ang}, ${wx}, ${wy})">\n`;
            svgContent += `      <rect x="${wx - 12}" y="${wy - 12}" width="24" height="24" fill="none" stroke="rgba(255,255,255,0.92)" stroke-width="5.5" />\n`;
            svgContent += `      <rect x="${wx - 12}" y="${wy - 12}" width="24" height="24" fill="none" stroke="#0F172A" stroke-width="2.6" />\n`;
            svgContent += `      <circle cx="${wx}" cy="${wy}" r="2.2" fill="#0F172A" />\n`;
            svgContent += `    </g>\n`;
            svgContent += `    <text x="${wx}" y="${wy - 17}" text-anchor="middle" font-size="10" font-weight="bold" font-family="monospace" fill="#0F172A">${wpLabel}</text>\n`;
          } else if (wpType === 'tgt') {
            const ang = getWaypointSymbolAngle(geom.legs, idx);
            const triPts = `${wx},${wy - 16} ${wx + 13},${wy + 11} ${wx - 13},${wy + 11}`;
            svgContent += `    <g transform="rotate(${ang}, ${wx}, ${wy})">\n`;
            svgContent += `      <polygon points="${triPts}" fill="none" stroke="rgba(255,255,255,0.92)" stroke-width="5.5" stroke-linejoin="miter" />\n`;
            svgContent += `      <polygon points="${triPts}" fill="none" stroke="#DC2626" stroke-width="2.8" stroke-linejoin="miter" />\n`;
            svgContent += `      <circle cx="${wx}" cy="${wy}" r="2.2" fill="#DC2626" />\n`;
            svgContent += `    </g>\n`;
            svgContent += `    <text x="${wx}" y="${wy + 25}" text-anchor="middle" font-size="10" font-weight="bold" font-family="monospace" fill="#DC2626">${wpLabel}</text>\n`;
          }
        });
        svgContent += `  </g>\n`;
      }
      else if (el.type === 'ip_marker') {
        const iw = Math.abs(w) || 56;
        const ih = Math.abs(h) || 56;
        const ix = w < 0 ? el.x + w : el.x;
        const iy = h < 0 ? el.y + h : el.y;
        const side = Math.max(20, Math.min(iw, ih) * 0.64);
        const cx = ix + iw / 2;
        const cy = iy + ih / 2;
        const rot = el.angle || 0;
        svgContent += `  <g transform="rotate(${rot}, ${cx}, ${cy})">\n`;
        svgContent += `    <rect x="${cx - side / 2}" y="${cy - side / 2}" width="${side}" height="${side}" fill="${el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'none'}" stroke="rgba(255,255,255,0.9)" stroke-width="${(el.strokeWidth || 3) + 3}" />\n`;
        svgContent += `    <rect x="${cx - side / 2}" y="${cy - side / 2}" width="${side}" height="${side}" fill="none" stroke="${el.color || '#0F172A'}" stroke-width="${el.strokeWidth || 3}" />\n`;
        svgContent += `    <circle cx="${cx}" cy="${cy}" r="2.4" fill="${el.color || '#0F172A'}" />\n`;
        svgContent += `    <text x="${cx}" y="${cy - side / 2 - 6}" text-anchor="middle" font-size="11" font-weight="bold" font-family="monospace" fill="#0F172A">${el.text || 'IP'}</text>\n`;
        svgContent += `  </g>\n`;
      }
      else if (el.type === 'tgt_marker') {
        const tw = Math.abs(w) || 62;
        const th = Math.abs(h) || 62;
        const tx = w < 0 ? el.x + w : el.x;
        const ty = h < 0 ? el.y + h : el.y;
        const cx = tx + tw / 2;
        const cy = ty + th / 2;
        const r = Math.max(12, Math.min(tw, th) * 0.42);
        const triPts = `${cx},${cy - r} ${cx + r * 0.88},${cy + r * 0.72} ${cx - r * 0.88},${cy + r * 0.72}`;
        const rot = el.angle || 0;
        svgContent += `  <g transform="rotate(${rot}, ${cx}, ${cy})">\n`;
        svgContent += `    <polygon points="${triPts}" fill="${el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'none'}" stroke="rgba(255,255,255,0.9)" stroke-width="${(el.strokeWidth || 3) + 3}" stroke-linejoin="miter" />\n`;
        svgContent += `    <polygon points="${triPts}" fill="none" stroke="${el.color || '#DC2626'}" stroke-width="${el.strokeWidth || 3}" stroke-linejoin="miter" />\n`;
        svgContent += `    <circle cx="${cx}" cy="${cy + r * 0.12}" r="2.4" fill="${el.color || '#DC2626'}" />\n`;
        svgContent += `    <text x="${cx}" y="${cy + r * 0.72 + 16}" text-anchor="middle" font-size="11" font-weight="bold" font-family="monospace" fill="#DC2626">${el.text || 'TGT'}</text>\n`;
        svgContent += `  </g>\n`;
      }
      else if (el.type === 'image' && el.imageUrl) {
        // Image node (embed or absolute reference)
        const resolvedUrl = el.imageUrl.startsWith('data:') || el.imageUrl.startsWith('http') ? el.imageUrl : `${window.location.origin}${el.imageUrl}`;
        svgContent += `  <image href="${resolvedUrl}" x="${el.x}" y="${el.y}" width="${el.width}" height="${el.height}" />\n`;
      }
    });

    svgContent += `</svg>`;

    // 3. Initiate client download
    const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = `${selectedBoardName.toLowerCase().replace(/\s+/g, '_')}_export.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(blobUrl);
  };

  const handleLeaveBoard = () => {
    if (selectedBoardId === 'local-board' && hasUnexportedChanges) {
      const confirmSave = confirm(
        'Achtung: Sie haben ungesicherte Änderungen! Möchten Sie Ihr Board vor dem Verlassen als .json-Datei auf Ihrem Computer sichern?'
      );
      if (confirmSave) {
        handleExportBoardJson();
        return; // Prevent immediate leave so they can verify the download succeeded
      }
    }

    if (confirm('Möchtest du das Board wirklich verlassen und zur Übersicht zurückkehren?')) {
      if (socketRef.current) {
        socketRef.current.close();
      }
      setSelectedBoardId(null);
      setIdentity(null);
      setElements({});
      setUsers([]);
      setMessages([]);
      setCursors({});
    }
  };

  const handleExportBoardJson = () => {
    const dataStr = JSON.stringify({
      version: "1.5.0",
      boardName: selectedBoardName,
      elements: elements,
      messages: messages,
      customEmojis: customEmojis,
      exportedAt: Date.now()
    }, null, 2);
    
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${selectedBoardName.toLowerCase().replace(/\s+/g, '_')}_board.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    setHasUnexportedChanges(false);
    alert('Board-Konfiguration erfolgreich als JSON gesichert!');
  };

  const handleImportBoardJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed.elements) {
          isInitialLoadRef.current = true;
          setElements(parsed.elements);
          if (parsed.boardName) {
            setSelectedBoardName(parsed.boardName);
            localStorage.setItem('board_name_local-board', parsed.boardName);
          }
          if (parsed.messages) {
            setMessages(parsed.messages);
            localStorage.setItem('board_messages_local-board', JSON.stringify(parsed.messages));
          }
          if (parsed.customEmojis) {
            setCustomEmojis(parsed.customEmojis);
            localStorage.setItem('local_board_custom_emojis', JSON.stringify(parsed.customEmojis));
          }
          
          localStorage.setItem('board_elements_local-board', JSON.stringify(parsed.elements));
          setLoadedBoardSource('user-file');
          setHasUnexportedChanges(false);

          // Force user login so nickname selection appears after loading the board
          setIdentity(null);
          localStorage.removeItem('board_user_identity');

          alert('Eigene JSON-Datenbank erfolgreich geladen! Bitte wähle nun deinen Benutzernamen.');
        } else {
          alert('Ungültige JSON-Datei: Keine Board-Elemente gefunden.');
        }
      } catch (err) {
        console.error(err);
        alert('Fehler beim Einlesen der JSON-Datei.');
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset input
  };

  const handleResetToBlanko = () => {
    if (!confirm('Möchtest du das aktuelle Board wirklich zurücksetzen und das Standard-Blanko-Board laden? Alle ungesicherten Änderungen gehen verloren.')) return;
    
    isInitialLoadRef.current = true;
    setElements({});
    setMessages([]);
    setCustomEmojis([]);
    setSelectedBoardName('Standard-Blanko-Board');
    setLoadedBoardSource('blanko');
    setHasUnexportedChanges(false);
    
    localStorage.removeItem('board_elements_local-board');
    localStorage.removeItem('board_messages_local-board');
    localStorage.removeItem('local_board_custom_emojis');
    localStorage.setItem('board_name_local-board', 'Standard-Blanko-Board');
    
    alert('Standard-Blanko-Board geladen!');
  };

  const handlePublishLocalToCloud = async () => {
    const newName = prompt('Geben Sie einen Namen für das neue Cloud-Board ein, das für alle Teilnehmer freigegeben werden soll:', selectedBoardName);
    if (!newName) return;

    try {
      if (isSelfHosted) {
        const createRes = await authFetch('/api/boards', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: newName }),
        });
        if (!createRes.ok) throw new Error('Failed to create board');
        const createdBoard = await createRes.json();
        const newBoardId = createdBoard.id;

        await authFetch(`/api/boards/${newBoardId}/sync`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: myUserId,
            payload: {
              type: 'sync_offline',
              elements: Object.values(elements),
              user: identity,
            },
          }),
        });

        setIdentity(null);
        setSelectedBoardId(newBoardId);
        setSelectedBoardName(newName);
        setHasUnexportedChanges(false);
        alert(`Erfolgreich veröffentlicht! Ihr Board ist ab sofort live unter dem Namen "${newName}".`);
        return;
      }

      const newBoardId = 'board_' + Math.random().toString(36).substring(2, 11);
      
      // 1. Create Board document
      await setDoc(doc(db, 'boards', newBoardId), {
        id: newBoardId,
        name: newName,
        createdAt: Date.now(),
        elementCount: Object.keys(elements).length
      });

      // 2. Upload current elements in a batch
      const batch = writeBatch(db);
      Object.values(elements).forEach((el: any) => {
        batch.set(doc(db, 'boards', newBoardId, 'elements', el.id), el);
      });
      await batch.commit();

      // 3. Switch to the newly created online board
      setIdentity(null);
      setSelectedBoardId(newBoardId);
      setSelectedBoardName(newName);
      setHasUnexportedChanges(false);

      alert(`Erfolgreich veröffentlicht! Ihr Board wurde in die Cloud übertragen und ist ab sofort live unter dem Namen "${newName}". Sie können nun andere Teilnehmer einladen!`);
    } catch (err) {
      console.error('Error publishing board:', err);
      alert('Fehler beim Veröffentlichen des Boards. Bitte prüfen Sie Ihre Verbindung oder stellen Sie sicher, dass Sie angemeldet sind.');
    }
  };

  // Render content depending on selected scene
  const renderContent = () => {
    // 1. SCENE 1: Board list Selection Dashboard
    if (!selectedBoardId) {
      return (
        <BoardList 
          onSelectBoard={(id, name) => {
            setIdentity(null);
            setSelectedBoardId(id);
            setSelectedBoardName(name);
          }}  
          isAdminGlobal={isAdminGlobal}
          authSession={authSession}
          onAdminSignIn={handleAdminSignIn}
          onAdminSignOut={handleAdminSignOut}
          onLogout={handleFullLogout}
          onOpenAdminPanel={() => setIsAdminPanelOpen(true)}
          contactEmail={contactEmail}
        />
      );
    }

    // 2. SCENE 2: Nickname & Avatar Selection
    if (!identity) {
      return (
        <Auth 
          onJoin={(userIdent) => {
            const effectiveIdent = isAdminGlobal
              ? { ...userIdent, role: 'admin' as Role }
              : userIdent;
            setIdentity(effectiveIdent);
            localStorage.setItem('board_user_identity', JSON.stringify(effectiveIdent));
          }} 
          boardName={selectedBoardName}
          defaultRole={authSession?.defaultRole || 'editor'}
          groupName={authSession?.groupName}
          isAdminGlobal={isAdminGlobal}
        />
      );
    }

    // Sync state for cursors calculations
    setGlobalZoomAndPan(zoom, (window as any).__panOffset || { x: 0, y: 0 });

    // 3. SCENE 3: Main Active Whiteboard Interface
    return (
      <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-50 font-sans text-slate-800">
      
      {/* Header Navigation */}
      <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between z-30 shrink-0 shadow-sm pointer-events-auto">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => setIsAdminLoginOpen(true)}
            className="relative w-12 h-12 flex items-center justify-center flex-shrink-0 cursor-pointer focus:outline-none transition-transform active:scale-95 hover:scale-105"
            title="Sicherheits-Administrator Login"
          >
            <img 
              src="/logoneu.png" 
              alt="LGB Logo" 
              className="h-10 w-auto object-contain drop-shadow-md mx-auto"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
                const fallback = document.getElementById('logo-fallback-header');
                if (fallback) fallback.style.display = 'flex';
              }}
            />
            <div id="logo-fallback-header" style={{ display: 'none' }} className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-100">
              <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
            </div>
            {isAdminGlobal && (
              <div 
                className="absolute -top-0.5 -right-1 bg-gradient-to-tr from-amber-500 to-yellow-400 text-white rounded-full p-0.5 shadow-sm shadow-amber-200 border border-white animate-pulse" 
                title="Sicherheits-Administrator Modus Aktiviert"
              >
                <ShieldCheck className="w-2.5 h-2.5 text-white" />
              </div>
            )}
          </button>
          <div>
            <h1 className="text-base font-bold text-slate-800 font-display tracking-tight flex items-center gap-2">
              {selectedBoardName}
            </h1>
            <div className="flex items-center gap-2">
              {selectedBoardId === 'local-board' ? (
                <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider font-extrabold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md" title="Daten werden ausschließlich lokal im Browser gesichert.">
                  <span className="w-1.5 h-1.5 bg-indigo-500 rounded-full" />
                  {loadedBoardSource === 'user-file' ? 'Eigene Datenbank geladen' : 'Blanko Standard Board geladen'}
                </span>
              ) : (
                <>
                  <span className="flex items-center gap-1 text-[10px] uppercase tracking-wider font-extrabold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md">
                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                    Cloud-Datenbank: Aktiv
                  </span>
                  <button
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(selectedBoardId || '');
                        alert(`Raum-ID "${selectedBoardId}" wurde in die Zwischenablage kopiert!`);
                      } catch (err) {
                        alert(`Raum-ID: ${selectedBoardId}`);
                      }
                    }}
                    className="flex items-center gap-1 text-[10px] font-extrabold text-slate-600 hover:text-indigo-700 bg-slate-100 hover:bg-indigo-50 px-2 py-0.5 rounded-md transition-colors cursor-pointer border border-slate-200"
                    title="Klicken, um die Raum-ID zu kopieren"
                  >
                    <span>Raum-ID:</span>
                    <span className="text-indigo-650 font-mono">{selectedBoardId}</span>
                    <Copy className="w-2.5 h-2.5 text-slate-400" />
                  </button>
                </>
              )}
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                Rolle: <span className="text-indigo-600 font-extrabold">
                  {(me.role === 'admin' ? (isAdminGlobal ? 'Admin' : 'Editor') : (me.role === 'editor' ? 'Editor' : 'Betrachter')).toUpperCase()}
                </span>
              </span>
              <span className="flex items-center gap-1 text-[10px] uppercase font-black text-amber-900 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md shadow-2xs tracking-wider" title="Einstufung / Sicherheitshinweis">
                🛡️ Nur bis VS-Offen
              </span>
            </div>
          </div>
          
          {/* Local-only Board configuration save/load & reset database buttons */}
          {selectedBoardId === 'local-board' && (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-4 hidden xl:flex">
              <button
                onClick={handleExportBoardJson}
                className="px-3 py-1.5 bg-slate-50 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 rounded-xl font-bold text-[11px] transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 hover:border-emerald-200"
                title="Aktuelles Board als JSON-Datei auf Ihren Computer herunterladen"
              >
                <Save className="w-3.5 h-3.5 text-emerald-600" />
                <span>Board Sichern (.json)</span>
              </button>

              <button
                onClick={() => jsonUploadRef.current?.click()}
                className="px-3 py-1.5 bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 rounded-xl font-bold text-[11px] transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 hover:border-indigo-200"
                title="Eigene JSON-Board-Datei hochladen"
              >
                <FolderOpen className="w-3.5 h-3.5 text-indigo-600" />
                <span>Board Laden (.json)</span>
              </button>

              <button
                onClick={handleResetToBlanko}
                className="px-3 py-1.5 bg-slate-50 hover:bg-rose-50 text-slate-600 hover:text-rose-600 rounded-xl font-bold text-[11px] transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 hover:border-rose-200"
                title="Board leeren und neues Standard-Blanko-Board laden"
              >
                <RotateCcw className="w-3.5 h-3.5 text-rose-500" />
                <span>Standard-Blanko laden</span>
              </button>

              <button
                onClick={handlePublishLocalToCloud}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-[11px] transition-all flex items-center gap-1.5 cursor-pointer shadow-sm shadow-indigo-100"
                title="Dieses Board in die Cloud übertragen, um mit anderen live zusammenzuarbeiten"
              >
                <CloudLightning className="w-3.5 h-3.5 text-indigo-200 animate-pulse" />
                <span>In Cloud-Board umwandeln</span>
              </button>
            </div>
          )}

          {/* Cloud Board direct sharing / invitation */}
          {selectedBoardId !== 'local-board' && (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-4 hidden md:flex">
              <button
                onClick={async () => {
                  const shareUrl = `${window.location.origin}${window.location.pathname}?boardId=${selectedBoardId}`;
                  try {
                    await navigator.clipboard.writeText(shareUrl);
                    alert('Einladungs-Link kopiert! Sie können diesen Link nun an andere Teilnehmer senden, damit sie diesem Board beitreten können.');
                  } catch (err) {
                    const tempInput = document.createElement('input');
                    tempInput.value = shareUrl;
                    document.body.appendChild(tempInput);
                    tempInput.select();
                    document.execCommand('copy');
                    document.body.removeChild(tempInput);
                    alert('Einladungs-Link kopiert!');
                  }
                }}
                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 hover:text-emerald-900 rounded-xl font-bold text-[11px] transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-200 shadow-xs"
                title="Kopieren Sie den Direktlink zu diesem Board, damit andere Teilnehmer in Echtzeit beitreten können"
              >
                <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Mitglieder einladen (Link kopieren)</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Admin & Feedback Integration */}
          {isAdminGlobal ? (
            <div className="flex items-center gap-1.5 bg-slate-900 text-white px-3 py-1.5 rounded-xl border border-slate-800">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
              <span className="text-[10px] font-bold uppercase tracking-wider hidden lg:inline">Admin</span>
              <button
                onClick={() => setIsAdminPanelOpen(true)}
                className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-[10px] font-extrabold rounded-lg flex items-center gap-1 transition-all cursor-pointer shadow-xs"
                title="Admin Dashboard öffnen"
              >
                <Settings className="w-3.5 h-3.5 text-amber-350" />
                <span>Panel</span>
              </button>
              <button
                onClick={handleAdminSignOut}
                className="p-1 hover:bg-red-500 hover:text-white rounded-lg transition-colors cursor-pointer text-slate-400"
                title="Abmelden"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : null}

          <button
            onClick={() => setIsFeedbackOpen(true)}
            className="px-3 py-2 bg-slate-50 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200 hover:border-indigo-200"
            title="Feedback & Kommentare abgeben"
          >
            <MessageSquare className="w-3.5 h-3.5 text-indigo-650" />
            <span className="hidden md:inline">Feedback</span>
          </button>

          {/* Participant Bubble List */}
          <div className="flex -space-x-2 mr-2 hidden sm:flex">
            {users.slice(0, 4).map((user) => {
              const isMe = user.id === myUserId;
              const displayRoleText = user.role === 'admin' 
                ? (user.isAdminGlobal ? 'Admin' : 'Editor')
                : (user.role === 'editor' ? 'Editor' : 'Betrachter');
              
              const hoverTitle = isMe 
                ? `${user.username}\nRolle: ${displayRoleText} (Du)` 
                : `${user.username}\nRolle: ${displayRoleText}\nKlicken für privaten Chat`;

              return (
                <div 
                  key={user.id} 
                  className="w-9 h-9 rounded-full border-2 border-white flex items-center justify-center text-sm shadow-sm ring-2 ring-transparent hover:ring-indigo-500 cursor-pointer transition-all overflow-hidden"
                  style={{ backgroundColor: user.color + '20', color: user.color }}
                  title={hoverTitle}
                  onClick={() => {
                    if (!isMe) {
                      setActivePrivateChatUser(user);
                    }
                  }}
                >
                  {user.avatar && (user.avatar.startsWith('http') || user.avatar.startsWith('data:image')) ? (
                    <img src={user.avatar} className="w-full h-full object-cover" alt={user.username} />
                  ) : (
                    user.avatar
                  )}
                </div>
              );
            })}
            {users.length > 4 && (
              <div className="w-9 h-9 rounded-full border-2 border-white bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600">
                +{users.length - 4}
              </div>
            )}
          </div>

          <button 
            onClick={() => setIsSidebarOpen(true)}
            className="relative px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer border border-slate-200"
            title="Chat und Teilnehmer anzeigen"
          >
            <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
            <span>Chat & Team</span>
            {messages.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-indigo-600 text-white min-w-[16px] h-4 px-1 flex items-center justify-center text-[9px] rounded-full font-extrabold shadow-sm shadow-indigo-100 animate-pulse">
                {messages.length}
              </span>
            )}
          </button>

          <button 
            onClick={handleLeaveBoard}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs shadow-md shadow-indigo-100 transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Verlassen
          </button>
        </div>
      </header>

      {/* Main workspace container with canvas & sidebar side-by-side */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left Workspace Side: Board Canvas & Overlays */}
        <div className="flex-1 flex flex-col relative h-full">
          {/* Floating Controls Toolbar */}
          <Toolbar
            activeTool={activeTool}
            setActiveTool={setActiveTool}
            color={color}
            setColor={setColor}
            fillColor={fillColor}
            setFillColor={setFillColor}
            strokeWidth={strokeWidth}
            setStrokeWidth={setStrokeWidth}
            onUndo={handleUndo}
            onRedo={handleRedo}
            canUndo={undoStack.length > 0}
            canRedo={redoStack.length > 0}
            zoom={zoom}
            setZoom={setZoom}
            onClear={handleClearCanvas}
            onExport={handleExportToSvg}
            onImageUploadClick={() => imageUploadRef.current?.click()}
            userRole={me.role}
            onOpenSpecialModal={() => {
              setSpecialModalTab('tools');
              setIsSpecialElementsModalOpen(true);
            }}
            onOpenFlightPlanningModal={() => {
              setSpecialModalTab('flight');
              setIsSpecialElementsModalOpen(true);
            }}
            onSelectFlightRouteTool={handleSelectFlightRouteTool}
            flightGroundSpeed={flightGroundSpeed}
            setFlightGroundSpeed={setFlightGroundSpeed}
            flightTickMode={flightTickMode}
            setFlightTickMode={setFlightTickMode}
            flightHalfMinuteTicks={flightHalfMinuteTicks}
            setFlightHalfMinuteTicks={setFlightHalfMinuteTicks}
            hasFlightMap={hasFlightMap}
            onLoadDefaultFlightMap={handleLoadDefaultFlightMap}
            activePxPerNm={activePxPerNm}
            isCalibratingMap={isCalibratingMap}
            onToggleMapCalibration={() => setIsCalibratingMap((prev) => !prev)}
            activeDrawer={activeDrawer}
            currentUserId={me.id}
            onClaimDrawingLock={handleClaimDrawingLock}
            isSharingScreen={isSharingScreen}
            onToggleScreenShare={handleToggleScreenShare}
          />

          {screenShareError && (
            <div
              role="alert"
              className="absolute top-20 left-1/2 -translate-x-1/2 z-40 max-w-md bg-slate-900/95 text-white border border-rose-500/70 rounded-2xl shadow-2xl px-4 py-2.5 flex items-center gap-3 text-xs backdrop-blur-md"
            >
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="leading-snug">{screenShareError}</span>
              <button
                type="button"
                onClick={clearScreenShareError}
                className="px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold cursor-pointer shrink-0"
              >
                OK
              </button>
            </div>
          )}

          {/* SVG Drawing Workspace */}
          <Canvas
            elements={elements}
            setElements={setElements}
            activeTool={activeTool}
            setActiveTool={setActiveTool}
            color={color}
            fillColor={fillColor}
            strokeWidth={strokeWidth}
            zoom={zoom}
            setZoom={setZoom}
            currentUser={me}
            onUpdateElement={handleUpdateElement}
            onDeleteElement={handleDeleteElement}
            onSendCursor={handleSendCursor}
            cursors={cursors}
            isOffline={isOffline}
            onSyncOffline={onSyncOffline => setOfflineQueue(onSyncOffline)}
            imageUploadRef={imageUploadRef}
            onLocalUpload={handleLocalImageUpload}
            activeDrawer={activeDrawer}
            onClaimDrawingLock={handleClaimDrawingLock}
            flightGroundSpeed={flightGroundSpeed}
            flightTickMode={flightTickMode}
            flightHalfMinuteTicks={flightHalfMinuteTicks}
            isCalibratingMap={isCalibratingMap}
            onCancelMapCalibration={() => setIsCalibratingMap(false)}
            onApplyMapCalibration={handleApplyMapCalibration}
            screenShareStreams={screenShareStreams}
            onSwitchScreenShare={() => startScreenShare({ replaceExisting: true })}
            onStopScreenShare={() => stopScreenShare({ deleteCanvasElement: true })}
          />

          {/* Floating WebRTC Voice/Video Panel */}
          <MediaChat
            users={users}
            currentUser={me}
            onUpdateUserPresence={handleUpdateUserPresence}
            socket={activeSocket}
            boardId={selectedBoardId}
          />

          {/* Special Elements Drag & Drop Template Modal */}
          <SpecialElementsModal
            isOpen={isSpecialElementsModalOpen}
            onClose={() => setIsSpecialElementsModalOpen(false)}
            selectedBoardId={selectedBoardId}
            customEmojis={customEmojis}
            onLocalUpload={handleLocalImageUpload}
            onAddElement={handleAddSpecialElement}
            onUploadBackgroundMap={handleUploadBackgroundMap}
            onLoadFlightChart={handleLoadFlightChart}
            onStartMapCalibration={() => setIsCalibratingMap(true)}
            onSelectFlightRouteTool={handleSelectFlightRouteTool}
            initialTab={specialModalTab}
            onAddCustomEmoji={selectedBoardId === 'local-board' ? handleAddCustomEmojiLocal : undefined}
            onDeleteCustomEmoji={selectedBoardId === 'local-board' ? handleDeleteCustomEmojiLocal : undefined}
          />

          {/* Private Chat Modal */}
          {activePrivateChatUser && (
            <PrivateChatModal
              boardId={selectedBoardId}
              currentUser={me}
              otherUser={activePrivateChatUser}
              onClose={() => setActivePrivateChatUser(null)}
            />
          )}
        </div>

        {/* Right Side: Participant Management List & Chat Sidebar (floating modal/drawer overlay) */}
        {isSidebarOpen && (
          <>
            {/* Backdrop */}
            <div 
              className="absolute inset-0 bg-slate-900/20 backdrop-blur-xs z-40 transition-all cursor-pointer"
              onClick={() => setIsSidebarOpen(false)}
            />
            {/* Sidebar drawer Container */}
            <div className="absolute right-0 top-0 bottom-0 z-50 flex shadow-2xl h-full">
              <Sidebar
                users={users}
                currentUser={me}
                messages={messages}
                onSendMessage={handleSendMessage}
                onUpdateUserRole={handleUpdateUserRole}
                onClose={() => setIsSidebarOpen(false)}
                externalLinks={externalLinks}
                onOpenPrivateChat={setActivePrivateChatUser}
              />
            </div>
          </>
        )}
      </div>

      {/* Bottom Status Bar */}
      <footer className="h-8 bg-slate-900 text-white flex items-center justify-between px-4 text-[10px] font-medium shrink-0 z-30 select-none">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${isOffline ? 'bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)] animate-pulse' : useHttpFallback ? 'bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)]' : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-ping'}`} />
            {isOffline ? 'Getrennt (Offline-Sync aktiv)' : useHttpFallback ? 'Verbunden (HTTP-Fallback / Firewall-Modus)' : 'Verbunden (Echtzeit WebSocket)'}
          </span>
          <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded font-black uppercase tracking-wider text-[9px] flex items-center gap-1">
            <span>🛡️</span>
            <span>Nur bis VS-Offen</span>
          </span>
          <span className="text-slate-500 italic hidden md:inline">
            {selectedBoardId === 'local-board' ? 'Alle Änderungen lokal im Browser gesichert' : 'Alle Änderungen lokal & in der Cloud gespeichert'}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span>Nutzer: <span className="text-indigo-400 font-bold">{me.username}</span></span>
          <span className="flex items-center gap-1 text-slate-400">
            <svg className="w-3 h-3 text-emerald-400" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
            </svg>
            AES-256 TLS Verschlüsselung
          </span>
        </div>
      </footer>
    </div>
    );
  };

  return (
    <PasscodeGate session={authSession} onSessionChange={setAuthSession}>
      {renderContent()}

      <input
        type="file"
        ref={jsonUploadRef}
        onChange={handleImportBoardJson}
        accept=".json"
        className="hidden"
      />

      {/* Welcome / Upload Option Modal on Startup */}
      {showWelcomeModal && selectedBoardId === 'local-board' && (
        <div className="fixed inset-0 z-[60] grid place-items-center p-4 bg-slate-950/75 backdrop-blur-md pointer-events-auto overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md p-6 text-center animate-in zoom-in-95 duration-200">
            <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-indigo-100">
              <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
              </svg>
            </div>
            
            <h2 className="text-xl font-extrabold text-slate-900 tracking-tight mb-2">
              Willkommen bei Ihrem Whiteboard!
            </h2>
            <p className="text-sm text-slate-500 font-medium mb-6">
              Ihre Daten werden ausschließlich <b>lokal im Browser</b> gespeichert. Sie können ein neues leeres Board starten oder eine vorhandene Sicherungsdatei (.json) laden.
            </p>

            <div className="flex flex-col gap-3">
              <button
                onClick={() => {
                  jsonUploadRef.current?.click();
                  setShowWelcomeModal(false);
                }}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm transition-all shadow-md shadow-indigo-100 flex items-center justify-center gap-2 cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                <span>Eigenes Board (.json) laden</span>
              </button>

              <button
                onClick={() => setShowWelcomeModal(false)}
                className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm transition-all flex items-center justify-center gap-2 cursor-pointer border border-slate-200"
              >
                <span>Standard-Blanko starten</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isAdminPanelOpen && (
        <AdminPanel
          isOpen={isAdminPanelOpen}
          isAdmin={isAdminGlobal}
          onClose={() => setIsAdminPanelOpen(false)}
          contactEmail={contactEmail}
          isSelfHosted={isSelfHosted}
          onContactEmailUpdated={setContactEmail}
        />
      )}
      <AdminLoginModal
        isOpen={isAdminLoginOpen}
        onClose={() => setIsAdminLoginOpen(false)}
        onSuccess={(nextSession) => {
          setAuthSession(nextSession);
        }}
      />
      <FeedbackWidget
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        isSelfHosted={isSelfHosted}
        initialContactEmail={contactEmail}
      />
    </PasscodeGate>
  );
}
