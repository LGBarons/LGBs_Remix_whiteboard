import { useState, useEffect, useRef, useCallback } from 'react';
import { User, WhiteboardElement } from '../types.js';
import {
  collectActiveRemoteShares,
  computeScreenShareBox,
  formatScreenShareLabel,
  getScreenShareErrorMessage,
  isScreenShareSignal,
  parseScreenShareData,
  ScreenShareSignal,
  serializeScreenShareData,
} from '../lib/screenShare.js';

interface UseLiveScreenShareParams {
  elements: Record<string, WhiteboardElement>;
  users: User[];
  currentUser: User | null;
  socket: WebSocket | null;
  zoom: number;
  onCreateOrUpdateElement: (el: WhiteboardElement) => void;
  onDeleteElement: (id: string) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function useLiveScreenShare({
  elements,
  users,
  currentUser,
  socket,
  zoom,
  onCreateOrUpdateElement,
  onDeleteElement,
}: UseLiveScreenShareParams) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [localShareId, setLocalShareId] = useState<string | null>(null);
  const [localElementId, setLocalElementId] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [screenShareError, setScreenShareError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const localShareIdRef = useRef<string | null>(null);
  const localElementIdRef = useRef<string | null>(null);
  const localElementSeenRef = useRef(false);
  const elementsRef = useRef(elements);
  elementsRef.current = elements;
  const onCreateOrUpdateElementRef = useRef(onCreateOrUpdateElement);
  onCreateOrUpdateElementRef.current = onCreateOrUpdateElement;
  const onDeleteElementRef = useRef(onDeleteElement);
  onDeleteElementRef.current = onDeleteElement;

  // Presenter side: keyed by viewer userId
  const presenterPcs = useRef<Record<string, RTCPeerConnection>>({});
  const presenterIceQueues = useRef<Record<string, RTCIceCandidateInit[]>>({});

  // Viewer side: keyed by shareId
  const viewerPcs = useRef<Record<string, RTCPeerConnection>>({});
  const viewerIceQueues = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const requestedShareIds = useRef<Set<string>>(new Set());

  const sendScreenSignal = useCallback(
    (to: string, signal: ScreenShareSignal) => {
      if (!currentUser || !socket || socket.readyState !== WebSocket.OPEN) return;
      try {
        socket.send(
          JSON.stringify({
            type: 'webrtc_signal',
            from: currentUser.id,
            to,
            signal,
          })
        );
      } catch (err) {
        console.error('Failed to send screen share signal:', err);
      }
    },
    [currentUser, socket]
  );

  const closeAllPresenterPeers = useCallback(
    (notifyEnded: boolean) => {
      const activeShareId = localShareIdRef.current;
      (Object.entries(presenterPcs.current) as [string, RTCPeerConnection][]).forEach(([viewerId, pc]) => {
        if (notifyEnded && activeShareId) {
          sendScreenSignal(viewerId, {
            channel: 'screen',
            shareId: activeShareId,
            type: 'screen_ended',
          });
        }
        try {
          pc.close();
        } catch {
          // ignore
        }
      });
      presenterPcs.current = {};
      presenterIceQueues.current = {};
    },
    [sendScreenSignal]
  );

  const stopScreenShare = useCallback(
    (options?: { deleteCanvasElement?: boolean }) => {
      const shouldDelete = options?.deleteCanvasElement !== false;
      const elId = localElementIdRef.current;

      closeAllPresenterPeers(true);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
        localStreamRef.current = null;
      }

      localShareIdRef.current = null;
      localElementIdRef.current = null;
      localElementSeenRef.current = false;
      setLocalStream(null);
      setLocalShareId(null);
      setLocalElementId(null);

      if (shouldDelete && elId && elementsRef.current[elId]) {
        onDeleteElementRef.current(elId);
      }
    },
    [closeAllPresenterPeers]
  );

  const stopScreenShareRef = useRef(stopScreenShare);
  stopScreenShareRef.current = stopScreenShare;

  // Stop local capture automatically if the presenter deletes the screen_share tile from canvas
  useEffect(() => {
    if (!localElementId) {
      localElementSeenRef.current = false;
      return;
    }
    if (elements[localElementId]) {
      localElementSeenRef.current = true;
    } else if (localElementSeenRef.current) {
      stopScreenShareRef.current({ deleteCanvasElement: false });
    }
  }, [elements, localElementId]);

  // Clean up all streams & RTCPeerConnections strictly on unmount
  useEffect(() => {
    return () => {
      stopScreenShareRef.current({ deleteCanvasElement: false });
      (Object.values(viewerPcs.current) as RTCPeerConnection[]).forEach((pc) => {
        try {
          pc.close();
        } catch {
          // ignore
        }
      });
      viewerPcs.current = {};
      viewerIceQueues.current = {};
      requestedShareIds.current.clear();
    };
  }, []);

  // Helper: create presenter->viewer RTCPeerConnection and send offer
  const offerStreamToViewer = useCallback(
    async (viewerId: string, shareId: string) => {
      const stream = localStreamRef.current;
      if (!stream || !currentUser || viewerId === currentUser.id) return;

      // Close existing connection for this viewer before renegotiating
      if (presenterPcs.current[viewerId]) {
        try {
          presenterPcs.current[viewerId].close();
        } catch {
          // ignore
        }
        delete presenterPcs.current[viewerId];
      }
      presenterIceQueues.current[viewerId] = [];

      const pc = new RTCPeerConnection(RTC_CONFIG);
      presenterPcs.current[viewerId] = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendScreenSignal(viewerId, {
            channel: 'screen',
            shareId,
            type: 'candidate',
            candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (presenterPcs.current[viewerId] === pc) {
            delete presenterPcs.current[viewerId];
          }
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (offer.sdp) {
          sendScreenSignal(viewerId, {
            channel: 'screen',
            shareId,
            type: 'offer',
            sdp: offer.sdp,
          });
        }
      } catch (err) {
        console.error('Failed to create screen share offer:', err);
      }
    },
    [currentUser, sendScreenSignal]
  );

  // Start or switch live browser tab sharing
  const startScreenShare = useCallback(
    async (options?: { replaceExisting?: boolean }) => {
      if (!currentUser || currentUser.role === 'viewer') return;
      setScreenShareError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getDisplayMedia !== 'function'
      ) {
        setScreenShareError(getScreenShareErrorMessage({ name: 'NotSupportedError' }));
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: 24, max: 30 },
          },
          audio: false,
        });

        const videoTrack = stream.getVideoTracks()[0];
        if (!videoTrack) {
          stream.getTracks().forEach((t) => t.stop());
          setScreenShareError('Kein Videostream vom ausgewählten Tab erhalten.');
          return;
        }

        const settings = typeof videoTrack.getSettings === 'function' ? videoTrack.getSettings() : {};
        const trackRatio =
          settings.width && settings.height ? settings.width / settings.height : 16 / 9;
        const label = formatScreenShareLabel(videoTrack.label);

        const existingElId = localElementIdRef.current;
        const existingEl = existingElId ? elementsRef.current[existingElId] : undefined;

        if (options?.replaceExisting && existingEl && localShareIdRef.current) {
          // Stop previous tracks cleanly
          if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach((t) => {
              try {
                t.stop();
              } catch {
                // ignore
              }
            });
          }

          localStreamRef.current = stream;
          setLocalStream(stream);

          // Swap video track live on all connected viewer PeerConnections without dropping them
          (Object.values(presenterPcs.current) as RTCPeerConnection[]).forEach((pc) => {
            const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
            if (sender) {
              sender.replaceTrack(videoTrack).catch((e) => console.error('replaceTrack failed:', e));
            }
          });

          const existingData = parseScreenShareData(existingEl.text);
          const updatedData = serializeScreenShareData({
            shareId: localShareIdRef.current,
            presenterId: currentUser.id,
            presenterName: currentUser.username,
            label,
            active: true,
            startedAt: existingData?.startedAt || Date.now(),
          });

          onCreateOrUpdateElementRef.current({
            ...existingEl,
            text: updatedData,
            updatedAt: Date.now(),
          });
        } else {
          // If another local share was running, clean it up first
          if (localStreamRef.current) {
            stopScreenShare({ deleteCanvasElement: true });
          }

          const shareId = 'scr_' + Math.random().toString(36).substring(2, 11);
          const elementId = 'el_' + Math.random().toString(36).substring(2, 11);

          localStreamRef.current = stream;
          localShareIdRef.current = shareId;
          localElementIdRef.current = elementId;
          localElementSeenRef.current = false;
          setLocalStream(stream);
          setLocalShareId(shareId);
          setLocalElementId(elementId);

          const viewport = {
            width: typeof window !== 'undefined' ? window.innerWidth : 1280,
            height: typeof window !== 'undefined' ? window.innerHeight : 800,
          };
          const box = computeScreenShareBox(viewport, { x: 0, y: 0 }, zoom, trackRatio);

          // Keep zIndex low (below normal strokes which start at 1+ or higher) so annotations draw ON TOP
          const newElement: WhiteboardElement = {
            id: elementId,
            type: 'screen_share',
            x: box.x,
            y: box.y,
            width: box.width,
            height: box.height,
            color: '#0F172A',
            strokeWidth: 2,
            text: serializeScreenShareData({
              shareId,
              presenterId: currentUser.id,
              presenterName: currentUser.username,
              label,
              active: true,
              startedAt: Date.now(),
            }),
            createdBy: currentUser.id,
            creatorName: currentUser.username,
            updatedAt: Date.now(),
            zIndex: -10,
          };

          onCreateOrUpdateElementRef.current(newElement);

          // Proactively offer the live stream to all currently connected board participants
          users
            .filter((u) => u.id !== currentUser.id)
            .forEach((peer) => {
              offerStreamToViewer(peer.id, shareId);
            });
        }

        // Automatically stop cleanly when user clicks Chrome's native "Freigabe beenden" button
        videoTrack.addEventListener('ended', () => {
          if (localStreamRef.current === stream) {
            stopScreenShareRef.current({ deleteCanvasElement: true });
          }
        });
      } catch (err) {
        const msg = getScreenShareErrorMessage(err);
        if (msg) {
          setScreenShareError(msg);
        }
      }
    },
    [currentUser, zoom, users, offerStreamToViewer, stopScreenShare]
  );

  // Viewer side: automatically request active remote shares when joining or when a presenter starts one
  useEffect(() => {
    if (!currentUser) return;
    const activeRemoteShares = collectActiveRemoteShares(elements, currentUser.id);
    const activeIds = new Set(activeRemoteShares.map((s) => s.data.shareId));

    // Close viewer connections for shares that are no longer active/present
    Object.keys(viewerPcs.current).forEach((shareId) => {
      if (!activeIds.has(shareId)) {
        try {
          viewerPcs.current[shareId].close();
        } catch {
          // ignore
        }
        delete viewerPcs.current[shareId];
        delete viewerIceQueues.current[shareId];
        requestedShareIds.current.delete(shareId);
        setRemoteStreams((prev) => {
          if (!prev[shareId]) return prev;
          const next = { ...prev };
          delete next[shareId];
          return next;
        });
      }
    });

    // Request stream for any newly discovered active remote share
    activeRemoteShares.forEach(({ data }) => {
      if (!requestedShareIds.current.has(data.shareId) && !viewerPcs.current[data.shareId]) {
        requestedShareIds.current.add(data.shareId);
        sendScreenSignal(data.presenterId, {
          channel: 'screen',
          shareId: data.shareId,
          type: 'screen_request',
        });
      }
    });
  }, [elements, currentUser, sendScreenSignal]);

  // Handle incoming WebRTC signals strictly scoped to channel === 'screen'
  useEffect(() => {
    if (!socket || !currentUser) return;

    const handleWsMessage = async (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type !== 'webrtc_signal') return;
        if (payload.to !== currentUser.id) return;
        if (!isScreenShareSignal(payload.signal)) return;

        const from: string = payload.from;
        const signal = payload.signal;

        // Presenter handling viewer's request for stream
        if (signal.type === 'screen_request') {
          if (localStreamRef.current && localShareIdRef.current === signal.shareId) {
            await offerStreamToViewer(from, signal.shareId);
          }
          return;
        }

        // Viewer handling presenter ended notification
        if (signal.type === 'screen_ended') {
          const pc = viewerPcs.current[signal.shareId];
          if (pc) {
            try {
              pc.close();
            } catch {
              // ignore
            }
            delete viewerPcs.current[signal.shareId];
            delete viewerIceQueues.current[signal.shareId];
          }
          requestedShareIds.current.delete(signal.shareId);
          setRemoteStreams((prev) => {
            if (!prev[signal.shareId]) return prev;
            const next = { ...prev };
            delete next[signal.shareId];
            return next;
          });
          return;
        }

        // Viewer handling presenter's SDP offer
        if (signal.type === 'offer') {
          if (viewerPcs.current[signal.shareId]) {
            try {
              viewerPcs.current[signal.shareId].close();
            } catch {
              // ignore
            }
          }
          const pc = new RTCPeerConnection(RTC_CONFIG);
          viewerPcs.current[signal.shareId] = pc;

          pc.ontrack = (event) => {
            const incomingStream = event.streams[0] || new MediaStream([event.track]);
            setRemoteStreams((prev) => ({
              ...prev,
              [signal.shareId]: incomingStream,
            }));
          };

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              sendScreenSignal(from, {
                channel: 'screen',
                shareId: signal.shareId,
                type: 'candidate',
                candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate,
              });
            }
          };

          await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: signal.sdp }));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (answer.sdp) {
            sendScreenSignal(from, {
              channel: 'screen',
              shareId: signal.shareId,
              type: 'answer',
              sdp: answer.sdp,
            });
          }

          const queued = viewerIceQueues.current[signal.shareId] || [];
          for (const cand of queued) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            } catch {
              // ignore stale candidate
            }
          }
          viewerIceQueues.current[signal.shareId] = [];
          return;
        }

        // Presenter handling viewer's SDP answer
        if (signal.type === 'answer') {
          const pc = presenterPcs.current[from];
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: signal.sdp }));
            const queued = presenterIceQueues.current[from] || [];
            for (const cand of queued) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(cand));
              } catch {
                // ignore
              }
            }
            presenterIceQueues.current[from] = [];
          }
          return;
        }

        // ICE candidate (either presenter or viewer side)
        if (signal.type === 'candidate' && signal.candidate) {
          const isPresenter = localShareIdRef.current === signal.shareId;
          if (isPresenter) {
            const pc = presenterPcs.current[from];
            if (pc && pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } else {
              if (!presenterIceQueues.current[from]) presenterIceQueues.current[from] = [];
              presenterIceQueues.current[from].push(signal.candidate);
            }
          } else {
            const pc = viewerPcs.current[signal.shareId];
            if (pc && pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } else {
              if (!viewerIceQueues.current[signal.shareId]) viewerIceQueues.current[signal.shareId] = [];
              viewerIceQueues.current[signal.shareId].push(signal.candidate);
            }
          }
        }
      } catch (err) {
        console.error('Error handling screen share WebRTC signal:', err);
      }
    };

    socket.addEventListener('message', handleWsMessage);
    return () => {
      socket.removeEventListener('message', handleWsMessage);
    };
  }, [socket, currentUser, offerStreamToViewer, sendScreenSignal]);

  // Combine local & remote streams into a single lookup map keyed by shareId for Canvas rendering
  const screenShareStreams: Record<string, MediaStream> = { ...remoteStreams };
  if (localShareId && localStream) {
    screenShareStreams[localShareId] = localStream;
  }

  return {
    isSharingScreen: Boolean(localStream && localShareId),
    localShareId,
    localElementId,
    screenShareStreams,
    screenShareError,
    clearScreenShareError: () => setScreenShareError(null),
    startScreenShare,
    stopScreenShare,
  };
}
