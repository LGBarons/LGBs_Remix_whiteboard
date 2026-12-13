import React, { useState, useEffect, useRef } from 'react';
import { Video, VideoOff, Mic, MicOff, Phone, PhoneOff, AlertCircle, Sparkles } from 'lucide-react';
import { User } from '../types.js';

interface MediaChatProps {
  users: User[];
  currentUser: User;
  onUpdateUserPresence: (update: Partial<User>) => void;
  socket: WebSocket | null;
  boardId: string;
}

interface PeerConnectionWrapper {
  userId: string;
  pc: RTCPeerConnection;
}

export default function MediaChat({
  users,
  currentUser,
  onUpdateUserPresence,
  socket,
  boardId,
}: MediaChatProps) {
  const [inCall, setInCall] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const peerConnections = useRef<Record<string, PeerConnectionWrapper>>({});
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const iceCandidatesQueue = useRef<Record<string, RTCIceCandidateInit[]>>({});

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopCall();
    };
  }, []);

  // Update parent state when mic or camera settings change
  useEffect(() => {
    if (inCall) {
      onUpdateUserPresence({ isMuted, isCameraOff });
    }
  }, [isMuted, isCameraOff, inCall]);

  const flushIceCandidates = async (peerId: string, pc: RTCPeerConnection) => {
    const queue = iceCandidatesQueue.current[peerId];
    if (queue && queue.length > 0) {
      console.log(`Flushing ${queue.length} queued ICE candidates for peer ${peerId}`);
      for (const candidate of queue) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (e) {
          console.error("Error adding queued ICE candidate:", e);
        }
      }
      iceCandidatesQueue.current[peerId] = [];
    }
  };

  // Handle incoming WebRTC signaling messages from WebSocket
  useEffect(() => {
    if (!socket || !inCall) return;

    const handleWsSignal = async (e: MessageEvent) => {
      try {
        const payload = JSON.parse(e.data);
        if (payload.type !== 'webrtc_signal') return;
        if (payload.to !== currentUser.id) return;
        if (payload.signal && typeof payload.signal === 'object' && payload.signal.channel === 'screen') return;

        const { from, signal } = payload;

        if (signal.type === 'offer') {
          console.log(`Received WebRTC offer from peer ${from}`);
          const pc = getOrCreatePeerConnection(from);
          await pc.setRemoteDescription(new RTCSessionDescription(signal));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);

          socket.send(JSON.stringify({
            type: 'webrtc_signal',
            from: currentUser.id,
            to: from,
            signal: { type: 'answer', sdp: answer.sdp }
          }));

          await flushIceCandidates(from, pc);
        } else if (signal.type === 'answer') {
          console.log(`Received WebRTC answer from peer ${from}`);
          const pcWrapper = peerConnections.current[from];
          if (pcWrapper) {
            await pcWrapper.pc.setRemoteDescription(new RTCSessionDescription(signal));
            await flushIceCandidates(from, pcWrapper.pc);
          }
        } else if (signal.candidate) {
          const pcWrapper = peerConnections.current[from];
          if (pcWrapper && pcWrapper.pc.remoteDescription) {
            try {
              await pcWrapper.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } catch (err) {
              console.error('Error adding Ice Candidate directly:', err);
            }
          } else {
            // Queue ICE candidate if remote description is not ready yet
            if (!iceCandidatesQueue.current[from]) {
              iceCandidatesQueue.current[from] = [];
            }
            iceCandidatesQueue.current[from].push(signal.candidate);
          }
        }
      } catch (err) {
        console.error('Error in WebRTC signaling handler:', err);
      }
    };

    socket.addEventListener('message', handleWsSignal);
    return () => {
      socket.removeEventListener('message', handleWsSignal);
    };
  }, [socket, inCall, localStream]);

  // Synchronize peer connections based on presence list (active call participants)
  useEffect(() => {
    if (!inCall) {
      if (Object.keys(peerConnections.current).length > 0) {
        (Object.values(peerConnections.current) as PeerConnectionWrapper[]).forEach((wrapper) => {
          wrapper.pc.close();
        });
        peerConnections.current = {};
        setRemoteStreams({});
        iceCandidatesQueue.current = {};
      }
      return;
    }

    // List of active user IDs on call (peers who have isMuted/isCameraOff set)
    const activeCallUsers = users.filter(
      (u) => u.id !== currentUser.id && (u.isMuted !== undefined || u.isCameraOff !== undefined)
    );
    const activeCallUserIds = new Set(activeCallUsers.map((u) => u.id));

    // 1. Clean up stale connections (users who left the call)
    Object.keys(peerConnections.current).forEach((peerId) => {
      if (!activeCallUserIds.has(peerId)) {
        console.log(`Closing WebRTC connection to peer ${peerId} (left call)`);
        peerConnections.current[peerId].pc.close();
        delete peerConnections.current[peerId];
        delete iceCandidatesQueue.current[peerId];
        setRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[peerId];
          return next;
        });
      }
    });

    // 2. Connect to active users
    activeCallUsers.forEach(async (peer) => {
      // Avoid connecting if connection already exists
      if (peerConnections.current[peer.id]) return;

      // Lexicographically smaller ID acts as initiator to avoid glare/collisions
      const isInitiator = currentUser.id < peer.id;

      if (isInitiator) {
        console.log(`Initiating WebRTC connection to peer ${peer.id} (${peer.username})`);
        const pc = getOrCreatePeerConnection(peer.id);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({
              type: 'webrtc_signal',
              from: currentUser.id,
              to: peer.id,
              signal: { type: 'offer', sdp: offer.sdp }
            }));
          }
        } catch (err) {
          console.error(`Failed to create offer for peer ${peer.id}:`, err);
        }
      } else {
        console.log(`Waiting for WebRTC connection from peer ${peer.id} (${peer.username})`);
      }
    });
  }, [users, inCall, localStream]);

  // Start Voice & Video Call
  const startCall = async () => {
    setErrorMsg(null);
    try {
      // Constraints for camera and mic
      const constraints = {
        audio: true,
        video: { width: 320, height: 240, facingMode: 'user' }
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      setLocalStream(stream);
      setInCall(true);
      setIsMuted(false);
      setIsCameraOff(false);

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      // Notify other users we joined the call
      onUpdateUserPresence({ isMuted: false, isCameraOff: false });

    } catch (err: any) {
      console.error('Failed to get user media:', err);
      // Fallback: If device is blocked or camera is missing (very common inside iframe sandboxes)
      // we still let them "join" the call as a virtual avatar so they can participate in signaling!
      setInCall(true);
      setIsMuted(true);
      setIsCameraOff(true);
      setErrorMsg(
        'Kamera-/Mikrofonzugriff blockiert oder nicht verfügbar. (Oft durch Browser-Sicherheitsregeln in eingebetteten iFrames). Virtuelle Teilnahme aktiv!'
      );
    }
  };

  // Stop Call
  const stopCall = () => {
    if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      setLocalStream(null);
    }

    // Close all peer connections
    (Object.values(peerConnections.current) as PeerConnectionWrapper[]).forEach(wrapper => {
      wrapper.pc.close();
    });
    peerConnections.current = {};
    setRemoteStreams({});
    setInCall(false);
    setErrorMsg(null);

    // Reset parent presence state
    onUpdateUserPresence({ isMuted: undefined, isCameraOff: undefined });
  };

  // Toggle Mute
  const toggleMute = () => {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !audioTrack.enabled;
        setIsMuted(!audioTrack.enabled);
      }
    } else {
      setIsMuted(!isMuted);
    }
  };

  // Toggle Camera
  const toggleCamera = () => {
    if (localStream) {
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = !videoTrack.enabled;
        setIsCameraOff(!videoTrack.enabled);
      }
    } else {
      setIsCameraOff(!isCameraOff);
    }
  };

  // Setup Peer Connection
  const getOrCreatePeerConnection = (peerId: string): RTCPeerConnection => {
    if (peerConnections.current[peerId]) {
      return peerConnections.current[peerId].pc;
    }

    const pc = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    });

    // Add local tracks if available
    if (localStream) {
      localStream.getTracks().forEach(track => {
        pc.addTrack(track, localStream);
      });
    }

    // Handle remote tracks arriving and accumulating them safely inside a single MediaStream
    pc.ontrack = (event) => {
      console.log(`Received remote WebRTC track of type ${event.track.kind} from peer ${peerId}`);
      const track = event.track;
      
      setRemoteStreams(prev => {
        const existingStream = prev[peerId];
        if (existingStream) {
          // If the track is not already present, add it
          if (!existingStream.getTracks().find(t => t.id === track.id)) {
            existingStream.addTrack(track);
          }
          return {
            ...prev,
            [peerId]: existingStream
          };
        } else {
          const newStream = event.streams[0] || new MediaStream([track]);
          return {
            ...prev,
            [peerId]: newStream
          };
        }
      });
    };

    // Handle ICE candidates
    pc.onicecandidate = (event) => {
      if (event.candidate && socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({
          type: 'webrtc_signal',
          from: currentUser.id,
          to: peerId,
          signal: { candidate: event.candidate }
        }));
      }
    };

    peerConnections.current[peerId] = { userId: peerId, pc };
    return pc;
  };

  // Render a single participant frame
  const renderParticipantFrame = (user: User, isLocal: boolean, stream?: MediaStream) => {
    const isCameraDisabled = isLocal ? isCameraOff : user.isCameraOff;
    const isMicDisabled = isLocal ? isMuted : user.isMuted;

    return (
      <div 
        key={user.id} 
        className="relative bg-slate-900 rounded-2xl overflow-hidden aspect-video border border-slate-700/50 flex flex-col items-center justify-center shadow-lg"
      >
        {/* Play audio stream if camera is off and it's a remote peer */}
        {isCameraDisabled && !isLocal && stream && (
          <audio
            autoPlay
            ref={(el) => {
              if (el && el.srcObject !== stream) {
                el.srcObject = stream;
              }
            }}
          />
        )}

        {/* Camera stream or animated avatar */}
        {!isCameraDisabled && stream ? (
          <video
            autoPlay
            playsInline
            muted={isLocal}
            ref={(el) => {
              if (el && el.srcObject !== stream) {
                el.srcObject = stream;
              }
            }}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-center space-y-2">
            {/* Visual audio pulsation effect for talking peers */}
            <div className={`relative ${!isMicDisabled ? 'animate-pulse' : ''}`}>
              {!isMicDisabled && (
                <div className="absolute -inset-1.5 bg-indigo-500/30 rounded-full blur animate-ping" />
              )}
              <span className="text-4xl bg-slate-800 w-16 h-16 rounded-2xl border border-slate-700 flex items-center justify-center shadow-md relative z-10">
                {user.avatar}
              </span>
            </div>
            <span className="text-[10px] bg-slate-800 text-slate-300 font-bold px-2 py-0.5 rounded-full border border-slate-700">
              Kamera aus
            </span>
          </div>
        )}

        {/* Overlay Badges */}
        <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between pointer-events-none">
          <span className="text-[10px] font-bold text-white bg-slate-950/70 px-2 py-0.5 rounded-lg backdrop-blur-md truncate max-w-[120px]">
            {user.username} {isLocal ? '(Du)' : ''}
          </span>
          <span className="p-1 bg-slate-950/70 rounded-md backdrop-blur-md">
            {isMicDisabled ? (
              <MicOff className="w-3 h-3 text-red-500" />
            ) : (
              <Mic className="w-3 h-3 text-emerald-400" />
            )}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="absolute bottom-4 left-4 z-30 flex flex-col gap-3 pointer-events-auto max-w-[340px]">
      
      {/* Active Call UI */}
      {inCall ? (
        <div className="bg-slate-950/95 backdrop-blur-md border border-slate-800 p-4 rounded-3xl shadow-2xl flex flex-col gap-3 w-[320px] animate-in fade-in slide-in-from-bottom-2 duration-300 text-slate-200">
          
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <div className="flex items-center gap-2">
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
              </span>
              <h4 className="text-xs font-bold tracking-tight uppercase text-slate-400">Team Audio & Video</h4>
            </div>
            <button
              onClick={stopCall}
              className="p-1.5 hover:bg-red-500/20 text-red-400 hover:text-red-300 rounded-lg transition-colors cursor-pointer"
              title="Anruf verlassen"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>

          {/* Diagnostics Error Notification inside iframe */}
          {errorMsg && (
            <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-xl p-2.5 flex items-start gap-2 text-[10px] text-yellow-300 leading-normal">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-yellow-500 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Participant Grid */}
          <div className="grid grid-cols-2 gap-2 max-h-[220px] overflow-y-auto pr-1">
            {/* Local Video Card */}
            {renderParticipantFrame(currentUser, true, localStream || undefined)}

            {/* Remote Participants */}
            {users
              .filter(u => u.id !== currentUser.id && (u.isMuted !== undefined || u.isCameraOff !== undefined))
              .map(u => renderParticipantFrame(u, false, remoteStreams[u.id]))}
          </div>

          {/* Action Control Bar */}
          <div className="flex items-center justify-center gap-2 bg-slate-900/50 p-1.5 rounded-2xl border border-slate-800">
            <button
              onClick={toggleMute}
              className={`p-2.5 rounded-xl transition-all cursor-pointer ${
                isMuted 
                  ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' 
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
              title={isMuted ? 'Mikrofon einschalten' : 'Mikrofon stummschalten'}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <button
              onClick={toggleCamera}
              className={`p-2.5 rounded-xl transition-all cursor-pointer ${
                isCameraOff 
                  ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' 
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
              title={isCameraOff ? 'Kamera einschalten' : 'Kamera ausschalten'}
            >
              {isCameraOff ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
            </button>
          </div>
        </div>
      ) : (
        /* Call Setup Trigger Launcher */
        <button
          onClick={startCall}
          className="flex items-center gap-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold py-3 px-5 rounded-full shadow-lg shadow-indigo-600/20 hover:shadow-indigo-600/30 transition-all cursor-pointer hover:scale-105 active:scale-95 group text-sm"
        >
          <div className="relative">
            <Phone className="w-4 h-4 animate-bounce group-hover:scale-110" />
            <span className="absolute -top-1 -right-1 flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
            </span>
          </div>
          Anruf starten
        </button>
      )}
    </div>
  );
}
