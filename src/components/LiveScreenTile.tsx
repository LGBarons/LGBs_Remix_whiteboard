import React, { useEffect, useRef } from 'react';
import { MonitorUp, RefreshCw, Square, Eye, Wifi } from 'lucide-react';
import { ScreenShareData } from '../lib/screenShare.js';

interface LiveScreenTileProps {
  data: ScreenShareData;
  stream?: MediaStream;
  isPresenter: boolean;
  isInteractive: boolean; // true only in select mode so drawing tools paint right on top of the live video
  onSwitchSource?: () => void;
  onStopShare?: () => void;
}

export default function LiveScreenTile({
  data,
  stream,
  isPresenter,
  isInteractive,
  onSwitchSource,
  onStopShare,
}: LiveScreenTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (stream) {
      if (videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
      }
      videoEl.play().catch(() => {
        // Autoplay policy fallback (muted videos almost always autoplay)
      });
    } else {
      videoEl.srcObject = null;
    }
  }, [stream]);

  return (
    <div
      data-testid="live-screen-tile"
      data-share-id={data.shareId}
      className={`w-full h-full rounded-xl overflow-hidden border-2 ${
        stream ? 'border-rose-500/90' : 'border-slate-700'
      } bg-slate-950 shadow-2xl flex flex-col select-none ${
        isInteractive ? '' : 'pointer-events-none'
      }`}
    >
      {/* Tactical Live Header Bar */}
      <div className="h-[34px] shrink-0 bg-slate-900/95 border-b border-slate-800 px-2.5 flex items-center justify-between gap-2 text-white">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-rose-600/90 text-[10px] font-extrabold uppercase tracking-wider shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            LIVE
          </span>
          <span className="text-[11px] font-bold text-slate-100 truncate" title={data.label}>
            {data.label}
          </span>
          <span className="text-[10px] text-slate-400 truncate hidden sm:inline">
            · {data.presenterName}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isPresenter ? (
            <>
              {onSwitchSource && (
                <button
                  type="button"
                  aria-label="Geteilten Tab wechseln"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSwitchSource();
                  }}
                  className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer transition-colors"
                  title="Anderen Browser-Tab oder Fenster auswählen"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Wechseln</span>
                </button>
              )}
              {onStopShare && (
                <button
                  type="button"
                  aria-label="Live-Tab-Freigabe beenden"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onStopShare();
                  }}
                  className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-[10px] font-bold text-white flex items-center gap-1 cursor-pointer transition-colors"
                  title="Freigabe beenden und Fenster entfernen"
                >
                  <Square className="w-2.5 h-2.5 fill-current" />
                  <span>Beenden</span>
                </button>
              )}
            </>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-300">
              <Eye className="w-3 h-3 text-sky-400" />
              Nur Ansicht
            </span>
          )}
        </div>
      </div>

      {/* View-Only Live Video Viewport */}
      <div className="relative flex-1 bg-slate-950 flex items-center justify-center overflow-hidden pointer-events-none">
        {stream ? (
          <video
            key={stream.id}
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-contain bg-black pointer-events-none select-none"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-2.5 px-6 text-center text-slate-300">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center">
              {data.active ? (
                <Wifi className="w-5 h-5 text-sky-400 animate-pulse" />
              ) : (
                <MonitorUp className="w-5 h-5 text-slate-500" />
              )}
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-white">
                {data.active
                  ? `Verbinde Live-Tab von ${data.presenterName}…`
                  : 'Live-Freigabe beendet'}
              </p>
              <p className="text-[11px] text-slate-400">
                {data.active
                  ? 'Reine Zuschauer-Ansicht – Steuerung bleibt beim Moderator.'
                  : 'Dieses Fenster kann bei Bedarf entfernt werden.'}
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
