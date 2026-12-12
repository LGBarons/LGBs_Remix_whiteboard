import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Sparkles,
  Network,
  Workflow,
  Table,
  Smile,
  Image as ImageIcon,
  Upload,
  Trash2,
  Loader2,
  Compass,
  Plane,
  Home,
  ClipboardList,
  Map as MapIcon,
  Timer,
  Ruler,
} from 'lucide-react';
import { db } from '../lib/firebase.js';
import { collection, addDoc, deleteDoc, doc } from 'firebase/firestore';
import { FLIGHT_CHART_PRESETS, FlightChartPresetKey } from '../lib/flightPlanning.js';

interface CustomEmoji {
  id: string;
  url: string;
  name: string;
  createdAt: number;
}

interface SpecialElementsModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedBoardId: string | null;
  customEmojis: CustomEmoji[];
  onLocalUpload: (file: File) => Promise<string | null>;
  onAddElement: (type: string, customUrl?: string) => void;
  onUploadBackgroundMap?: (file: File) => Promise<void>;
  onLoadFlightChart?: (presetKey: FlightChartPresetKey) => void;
  onStartMapCalibration?: () => void;
  onSelectFlightRouteTool?: () => void;
  onAddCustomEmoji?: (emoji: { url: string; name: string; createdAt: number }) => Promise<void>;
  onDeleteCustomEmoji?: (id: string) => Promise<void>;
  initialTab?: 'tools' | 'flight' | 'emojis';
}

const STANDARD_EMOJIS = [
  '😀','😃','😄','😁','😆','😅','😂','🤣','😊','😇','🙂','🙃','😉','😌','😍','🥰',
  '😘','😗','😙','😚','😋','😛','😝','😜','🤪','🤨','🧐','🤓','😎','🤩','🥳','😏',
  '😒','😞','😔','😟','😕','🙁','☹️','😣','😖','😫','😩','🥺','😢','😭','😤','😠',
  '😡','🤬','🤯','😳','🥵','🥶','😱','😨','😰','😥','😓','🤗','🤔','🤭','🤫','🤥',
  '😶','😐','😑','😬','🙄','😯','😦','😧','😮','😲','🥱','😴','🤤','😪','😵','🤐',
  '🥴','🤢','🤮','🤧','😷','🤒','🤕','🤑','🤠','😈','👿','👹','👺','🤡','💩','👻',
  '💀','☠️','👽','👾','🤖','🎃','😺','😸','😹','😻','😼','😽','🙀','😿','😾',
  '👋','🤚','🖐️','✋','🖖','👌','🤌','🤏','✌️','🤞','🤟','🤘','🤙','👈','👉','👆',
  '🖕','👇','☝️','👍','👎','✊','👊','🤛','🤜','👏','🙌','👐','🤲','🤝','🙏','✍️',
  '💅','🤳','💪','🦾','🦿','🦵','🦶','👂','🦻','👃','🧠','🫀','🫁','🦷','🦴','👀',
  '👁️','👅','👄','💋','🩸','❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❤️‍🔥',
  '❤️‍🩹','❣️','💕','💞','💓','💗','💖','💘','💝','💟','☮️','✝️','☪️','🕉️','☸️','✡️',
  '🔯','🕎','☯️','☦️','🛐','⛎','♈','♉','♊','♋','♌','♍','♎','♏','♐','♑',
  '♒','♓','🆔','⚛️','✨','🌟','⭐','⚡','💥','🔥','🌈','☀️','🌤️','⛅','🌥️','☁️',
  '⚡','❄️','⛄','🌀','🌊','💧','☔','☂️','🪐','🌠','☄️','🌲','🌳','🌴','🌵','🌿',
  '🍀','🍁','🍂','🍃','🍇','🍈','🍉','🍊','🍋','🍌','🍍','🥭','🍎','🍏','🍐','🍑',
  '🍒','🍓','🫐','🥝','🍅','🫒','🥥','🥑','🍆','🥔','🥕','🌽','🌶️','🫑','🧅',
  '🧄','🍞','🥐','🥖','🫓','🥨','🥯','🥞','🧇','🧀','🍖','🍗','🥩','🥓','🍔','🍟',
  '🍕','🌭','🥪','🌮','🌯','🥙','🧆','🥚','🍳','🥘','🍲','🥣','🥗','🍿','🧈',
  '🧂','🥫','🍱','🍘','🍙','🍚','🍛','🍜','🍝','🍠','🍢','🍣','🍤','🍥','🥮','🍡',
  '🥟','🥠','🥡','🦀','🦞','🦐','🦑','🦪','🍦','🍧','🍨','🍩','🍪','🎂','🍰','🧁',
  '🥧','🍫','🍬','🍭','🍮','🍯','🍼','🥛','☕','🍵','🍶','🍾','🍷','🍸','🍹','🍺',
  '🍻','🥂','🥃','🥤','🧋','🧉','🧊','🥢','🍽️','🍴','🥄','🔪','🏺','🎯','🎳','🎮',
  '🎰','🎲','🧩','🧸','🪅','🪩','🎨','🎬','🎤','🎧','🎼','🎹','🥁','🎷','🎺','🎸',
  '🪕','🎻','🎲','♟️','🎯','🎳','⛳','🏌️','🏂','🎿','🚴','🏃','🚶','🏋️','🤸'
];

export default function SpecialElementsModal({
  isOpen,
  onClose,
  selectedBoardId,
  customEmojis,
  onLocalUpload,
  onAddElement,
  onUploadBackgroundMap,
  onLoadFlightChart,
  onStartMapCalibration,
  onSelectFlightRouteTool,
  onAddCustomEmoji,
  onDeleteCustomEmoji,
  initialTab = 'tools',
}: SpecialElementsModalProps) {
  const [activeTab, setActiveTab] = useState<'tools' | 'flight' | 'emojis'>(initialTab);
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadingMap, setIsUploadingMap] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mapInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  const handleDragStart = (e: React.DragEvent, type: string, customUrl?: string) => {
    e.dataTransfer.setData('text/special-element-type', type);
    if (customUrl) {
      e.dataTransfer.setData('text/custom-emoji-url', customUrl);
    }
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedBoardId) return;

    setIsUploading(true);
    try {
      const url = await onLocalUpload(file);
      if (url) {
        if (onAddCustomEmoji) {
          await onAddCustomEmoji({
            url,
            name: file.name.split('.')[0] || 'Emoji',
            createdAt: Date.now(),
          });
        } else {
          await addDoc(collection(db, 'boards', selectedBoardId, 'custom_emojis'), {
            url,
            name: file.name.split('.')[0] || 'Emoji',
            createdAt: Date.now(),
          });
        }
      }
    } catch (err) {
      console.error('Error saving custom emoji:', err);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleMapUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onUploadBackgroundMap) return;
    setIsUploadingMap(true);
    try {
      await onUploadBackgroundMap(file);
      onClose();
    } catch (err) {
      console.error('Error uploading background map:', err);
    } finally {
      setIsUploadingMap(false);
      if (mapInputRef.current) mapInputRef.current.value = '';
    }
  };

  const handleDeleteCustomEmoji = async (emojiId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!selectedBoardId) return;
    if (!confirm('Möchtest du diesen benutzerdefinierten Sticker wirklich löschen?')) return;

    try {
      if (onDeleteCustomEmoji) {
        await onDeleteCustomEmoji(emojiId);
      } else {
        await deleteDoc(doc(db, 'boards', selectedBoardId, 'custom_emojis', emojiId));
      }
    } catch (err) {
      console.error('Error deleting custom emoji:', err);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center p-4 md:p-10 bg-slate-950/65 pointer-events-auto overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl flex flex-col max-h-[85vh] md:max-h-[82vh] overflow-hidden animate-in zoom-in-95 duration-200 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-2.5">
            <div className="bg-amber-100 p-2 rounded-2xl">
              <Sparkles className="w-5 h-5 text-amber-600" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 tracking-tight">
                Spezial-Elemente & Lehrlektionen
              </h2>
              <p className="text-xs text-slate-500 font-medium">
                Ziehe Elemente auf das Board oder klicke, um sie zu platzieren.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-100 bg-slate-50/20 px-6 pt-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab('tools')}
            className={`px-4 py-3 text-xs sm:text-sm font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'tools'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Workflow className="w-4 h-4" />
            <span>Vorlagen & Strukturen</span>
          </button>
          <button
            onClick={() => setActiveTab('flight')}
            className={`px-4 py-3 text-xs sm:text-sm font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'flight'
                ? 'border-amber-600 text-amber-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Plane className="w-4 h-4" />
            <span>Militärische Flugplanung</span>
          </button>
          <button
            onClick={() => setActiveTab('emojis')}
            className={`px-4 py-3 text-xs sm:text-sm font-extrabold flex items-center gap-2 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === 'emojis'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Smile className="w-4 h-4" />
            <span>Emojis & Sticker</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === 'tools' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Mindmap Card */}
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, 'mindmap')}
                onClick={() => {
                  onAddElement('mindmap');
                  onClose();
                }}
                className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-indigo-400 hover:shadow-lg hover:shadow-indigo-500/5 transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start"
              >
                <div className="bg-indigo-50 p-3 rounded-xl text-indigo-600 group-hover:bg-indigo-100 transition-colors">
                  <Network className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5">
                    <span>Mindmap</span>
                    <span className="text-[9px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded-md uppercase">
                      Template
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 leading-normal">
                    Ein zentrales Thema mit kreisförmig verbundenen Zweigen. Ideal für Brainstorming.
                  </p>
                </div>
              </div>

              {/* Flowchart Card */}
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, 'flowchart')}
                onClick={() => {
                  onAddElement('flowchart');
                  onClose();
                }}
                className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-emerald-400 hover:shadow-lg hover:shadow-emerald-500/5 transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start"
              >
                <div className="bg-emerald-50 p-3 rounded-xl text-emerald-600 group-hover:bg-emerald-100 transition-colors">
                  <Workflow className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5">
                    <span>Flowchart Block</span>
                    <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-md uppercase">
                      Struktur
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 leading-normal">
                    Frei anpassbare Flussdiagramm-Boxen (Prozess, Entscheidung, DB, Start/Ende).
                  </p>
                </div>
              </div>

              {/* Table Card */}
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, 'table')}
                onClick={() => {
                  onAddElement('table');
                  onClose();
                }}
                className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-cyan-400 hover:shadow-lg hover:shadow-cyan-500/5 transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start"
              >
                <div className="bg-cyan-50 p-3 rounded-xl text-cyan-600 group-hover:bg-cyan-100 transition-colors">
                  <Table className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5">
                    <span>Kollaborative Tabelle</span>
                    <span className="text-[9px] font-bold text-cyan-600 bg-cyan-50 px-1.5 py-0.5 rounded-md uppercase">
                      Daten
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 leading-normal">
                    Interaktive Tabelle. Zeilen und Spalten lassen sich im Editor direkt per Button erweitern.
                  </p>
                </div>
              </div>

              {/* GIF Card */}
              <div
                draggable
                onDragStart={(e) => handleDragStart(e, 'gif')}
                onClick={() => {
                  onAddElement('gif');
                  onClose();
                }}
                className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-pink-400 hover:shadow-lg hover:shadow-pink-500/5 transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start"
              >
                <div className="bg-pink-50 p-3 rounded-xl text-pink-600 group-hover:bg-pink-100 transition-colors">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5">
                    <span>Giphy GIF</span>
                    <span className="text-[9px] font-bold text-pink-600 bg-pink-50 px-1.5 py-0.5 rounded-md uppercase">
                      Medien
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500 leading-normal">
                    Füge animierte GIFs hinzu. Doppelklicke, um aus beliebten Templates zu wählen.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'flight' && (
            <div className="space-y-5">
              {/* Lesson Header & Calibrated Aeronautical Charts (TPC 1:500k + ONC E-2 1:1M + Custom Calibration) */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white border border-slate-800 shadow-lg flex flex-col gap-3.5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Plane className="w-4 h-4 text-amber-400" />
                      <h3 className="text-sm font-extrabold tracking-tight">
                        Kalibrierte Flugplanungskarten &amp; Maßstab
                      </h3>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      Wähle eine vorkalibrierte Karte (TPC 1:500.000 oder ONC E-2 1:1.000.000) oder lade eine eigene Karte hoch und kalibriere sie per 2-Punkt-Referenzstrecke (z. B. 1° Breite = 60 NM oder NM-Maßstabsleiste).
                    </p>
                  </div>
                </div>

                {/* Built-in Pre-Calibrated Chart Presets */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(['tpc_500k', 'onc_e2_1m'] as FlightChartPresetKey[]).map((key) => {
                    const chart = FLIGHT_CHART_PRESETS[key];
                    const isOnc = key === 'onc_e2_1m';
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          onLoadFlightChart?.(key);
                          onClose();
                        }}
                        aria-label={`${chart.shortLabel} Karte laden`}
                        className="group text-left p-2.5 rounded-xl bg-white/5 hover:bg-white/12 border border-white/15 hover:border-amber-400/70 transition-all cursor-pointer flex items-center gap-3"
                      >
                        <img
                          src={chart.url}
                          alt={chart.label}
                          className="w-20 h-16 object-cover rounded-lg border border-white/20 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-extrabold text-white group-hover:text-amber-300 transition-colors">
                              {chart.shortLabel}
                            </span>
                            {isOnc && (
                              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
                                Neu
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-300 leading-snug">
                            {chart.calibrationNote}
                          </p>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 pt-0.5">
                            <MapIcon className="w-3 h-3" />
                            <span>Als Hintergrund laden</span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Map Upload & 2-Point Calibration Actions */}
                <div className="pt-1 flex flex-wrap items-center gap-2 border-t border-white/10">
                  {onStartMapCalibration && (
                    <button
                      type="button"
                      onClick={() => {
                        onStartMapCalibration();
                        onClose();
                      }}
                      className="px-3.5 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs rounded-xl shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <Ruler className="w-4 h-4" />
                      <span>Karte 2-Punkt kalibrieren</span>
                    </button>
                  )}
                  {onUploadBackgroundMap && (
                    <>
                      <button
                        type="button"
                        onClick={() => mapInputRef.current?.click()}
                        disabled={isUploadingMap}
                        className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl border border-white/15 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {isUploadingMap ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        <span>Eigene Karte hochladen</span>
                      </button>
                      <input
                        ref={mapInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleMapUpload}
                        className="hidden"
                      />
                    </>
                  )}
                </div>
              </div>

              {/* Military Flight Planning Elements Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 0. Tactical Flight Route Drawing Tool with Time Tickmarks */}
                {onSelectFlightRouteTool && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectFlightRouteTool();
                      onClose();
                    }}
                    className="group text-left border-2 border-rose-200 rounded-2xl p-4 bg-rose-50/40 hover:border-rose-500 hover:bg-rose-50/80 hover:shadow-lg transition-all duration-200 cursor-pointer flex gap-4 items-start md:col-span-2"
                  >
                    <div className="bg-rose-600 p-3 rounded-xl text-white shadow-sm group-hover:scale-105 transition-transform shrink-0">
                      <Timer className="w-6 h-6" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-extrabold text-slate-900 mb-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>Flugroute mit Zeit-Tickmarks zeichnen</span>
                        <span className="text-[9px] font-bold text-rose-800 bg-rose-100 px-1.5 py-0.5 rounded-md uppercase font-mono">
                          420 / 450 / 480 / 540 kt GS
                        </span>
                      </h4>
                      <p className="text-xs text-slate-600 leading-normal">
                        Punkt-zu-Punkt-Kurslinie direkt auf die Karte zeichnen: automatische 1-Minuten- & 30-Sekunden-Zeitmarken, True Track (°T), Distanz (NM) und Gesamt-ETE für 420, 450, 480 oder 540 Knoten Groundspeed.
                      </p>
                    </div>
                  </button>
                )}

                {/* 1. Low-Level Dog House (US Navy P-821 Fig. 6-1) */}
                <div
                  draggable
                  onDragStart={(e) => handleDragStart(e, 'doghouse')}
                  onClick={() => {
                    onAddElement('doghouse');
                    onClose();
                  }}
                  className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-amber-500 hover:shadow-lg transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start"
                >
                  <div className="bg-amber-50 p-3 rounded-xl text-amber-700 group-hover:bg-amber-100 transition-colors shrink-0">
                    <Home className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>Low-Level Dog House</span>
                      <span className="text-[9px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded-md uppercase">
                        P-821 Fig 6-1
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500 leading-normal">
                      Klassische taktische Wegpunkt-Box: Steuerkurs (MH) im Dach, darunter Distanz, ETE, Flughöhe/ESA und Restkraftstoff (EFR). Frei drehbar parallel zur Kurslinie.
                    </p>
                  </div>
                </div>

                {/* 1b. Initial Point (IP) - 4-Eck */}
                <div
                  draggable
                  onDragStart={(e) => handleDragStart(e, 'ip_marker')}
                  onClick={() => {
                    onAddElement('ip_marker');
                    onClose();
                  }}
                  className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-slate-900 hover:shadow-lg transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start"
                >
                  <div className="bg-slate-100 p-3 rounded-xl text-slate-900 group-hover:bg-slate-200 transition-colors shrink-0">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
                      <rect x="4" y="4" width="16" height="16" />
                      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>Initial Point (IP)</span>
                      <span className="text-[9px] font-bold text-slate-800 bg-slate-200 px-1.5 py-0.5 rounded-md uppercase font-mono">
                        4-Eck / IP
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500 leading-normal">
                      Offenes taktisches 4-Eck mit Mittelpunkt zur Markierung des Initial Point auf der Karte. Frei verschiebbar, drehbar &amp; per Doppelklick beschriftbar.
                    </p>
                  </div>
                </div>

                {/* 1c. Target (TGT) - 3-Eck */}
                <div
                  draggable
                  onDragStart={(e) => handleDragStart(e, 'tgt_marker')}
                  onClick={() => {
                    onAddElement('tgt_marker');
                    onClose();
                  }}
                  className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-rose-500 hover:shadow-lg transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start"
                >
                  <div className="bg-rose-50 p-3 rounded-xl text-rose-600 group-hover:bg-rose-100 transition-colors shrink-0">
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="miter" aria-hidden="true">
                      <polygon points="21,12 5,4 5,20" />
                      <circle cx="10.5" cy="12" r="1.5" fill="currentColor" stroke="none" />
                    </svg>
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>Target (TGT)</span>
                      <span className="text-[9px] font-bold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded-md uppercase font-mono">
                        3-Eck / TGT
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500 leading-normal">
                      Offenes taktisches 3-Eck mit Spitze in Flugrichtung / Anflugrichtung. Frei drehbar auf den Zielkurs, skalierbar &amp; per Doppelklick beschriftbar.
                    </p>
                  </div>
                </div>

                {/* 2. Navigation Ruler & Course Diagram */}
                <div
                  draggable
                  onDragStart={(e) => handleDragStart(e, 'nav_ruler')}
                  onClick={() => {
                    onAddElement('nav_ruler');
                    onClose();
                  }}
                  className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-indigo-500 hover:shadow-lg transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start"
                >
                  <div className="bg-indigo-50 p-3 rounded-xl text-indigo-700 group-hover:bg-indigo-100 transition-colors shrink-0">
                    <Compass className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>Navigationslineal & Kurse</span>
                      <span className="text-[9px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded-md uppercase">
                        rwN / mwN / KN
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500 leading-normal">
                      Interaktives Kursdreieck mit rwN/TN, mwN/MN (Var/OM), KN/CN (Dev), rwK/TT, Luvwinkel/WCA, Steuerkurslinie & Windvektor — als Lehrdiagramm oder Kartenlineal.
                    </p>
                  </div>
                </div>

                {/* 3. Military Flight Log */}
                <div
                  draggable
                  onDragStart={(e) => handleDragStart(e, 'flightlog')}
                  onClick={() => {
                    onAddElement('flightlog');
                    onClose();
                  }}
                  className="group border border-slate-200 rounded-2xl p-4 bg-white hover:border-emerald-500 hover:shadow-lg transition-all duration-200 cursor-grab active:cursor-grabbing flex gap-4 items-start md:col-span-2"
                >
                  <div className="bg-emerald-50 p-3 rounded-xl text-emerald-700 group-hover:bg-emerald-100 transition-colors shrink-0">
                    <ClipboardList className="w-6 h-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-extrabold text-slate-800 mb-0.5 flex items-center gap-1.5 flex-wrap">
                      <span>Standard Planning Data / Flightlog</span>
                      <span className="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-md uppercase">
                        Ausfüllbar + Totals
                      </span>
                    </h4>
                    <p className="text-xs text-slate-500 leading-normal">
                      Militärisches Flightlog-Blatt (Start Fuel: 4700 LBS, Maneuver, Fuel LBS, Dist. NM, Time MIN) mit automatischer Summen- & Resttreibstoff-Berechnung. Per Doppelklick direkt ausfüllbar.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'emojis' && (
            <div className="space-y-6">
              {/* Custom Uploaded Emojis / Stickers Section */}
              <div className="border border-dashed border-slate-200 rounded-2xl p-4 bg-slate-50/50">
                <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-800">Eigene Emojis & Sticker</h3>
                    <p className="text-[11px] text-slate-500">
                      Lade PNG, JPG oder SVG hoch, um sie als Stempel auf dem Board zu verwenden.
                    </p>
                  </div>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading || !selectedBoardId}
                    className="py-1.5 px-3 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md shadow-indigo-600/10 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>Emoji hochladen</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </div>

                {customEmojis.length === 0 ? (
                  <div className="text-center py-6 text-xs text-slate-400 font-semibold">
                    Noch keine eigenen Emojis hochgeladen. Sei der Erste!
                  </div>
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-3">
                    {customEmojis.map((emoji) => (
                      <div
                        key={emoji.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, 'emoji', emoji.url)}
                        onClick={() => {
                          onAddElement('emoji', emoji.url);
                          onClose();
                        }}
                        className="group relative bg-white border border-slate-200 rounded-xl p-2.5 flex flex-col items-center justify-center hover:border-indigo-400 hover:shadow-md cursor-grab active:cursor-grabbing transition-all h-20"
                        title="Auf das Board ziehen oder anklicken"
                      >
                        <img
                          src={emoji.url}
                          alt={emoji.name}
                          className="w-12 h-12 object-contain select-none pointer-events-none"
                          referrerPolicy="no-referrer"
                        />
                        <button
                          onClick={(e) => handleDeleteCustomEmoji(emoji.id, e)}
                          className="absolute -top-1.5 -right-1.5 opacity-0 group-hover:opacity-100 p-1 bg-red-500 hover:bg-red-600 text-white rounded-full shadow-md transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Standard Emojis Palette */}
              <div>
                <h3 className="text-sm font-extrabold text-slate-800 mb-2">Standard Emoji Palette</h3>
                <div className="grid grid-cols-8 sm:grid-cols-10 gap-2 h-64 overflow-y-auto border border-slate-100 p-3 rounded-2xl bg-slate-50/20 scrollbar-thin">
                  {STANDARD_EMOJIS.map((emoji, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        onAddElement('emoji', undefined);
                        onClose();
                      }}
                      draggable
                      onDragStart={(e) => {
                        handleDragStart(e, 'emoji');
                        e.dataTransfer.setData('text/plain', emoji);
                      }}
                      className="w-10 h-10 text-2xl flex items-center justify-center rounded-xl hover:bg-white hover:scale-115 hover:shadow-sm cursor-grab active:cursor-grabbing transition-all select-none"
                      title="Ziehen oder klicken, um zu stempeln"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end">
          <button
            onClick={onClose}
            className="py-2 px-5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-extrabold rounded-xl text-xs transition-colors cursor-pointer"
          >
            Schließen
          </button>
        </div>
      </div>
    </div>
  );
}
