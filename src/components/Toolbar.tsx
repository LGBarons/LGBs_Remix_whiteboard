import React, { useState } from 'react';
import { 
  Type, 
  Square, 
  Circle, 
  Minus, 
  ArrowUpRight, 
  Trash2, 
  Undo2, 
  Redo2, 
  ZoomIn, 
  ZoomOut, 
  MousePointer2, 
  Hand,
  StickyNote,
  Image as ImageIcon,
  Palette,
  Sparkles,
  Route,
  Waypoints,
  Pencil,
  Lock,
  Download,
  Plane,
  Timer,
  Map as MapIcon,
  Ruler,
  MonitorUp
} from 'lucide-react';
import { ElementType } from '../types.js';
import { FLIGHT_GROUNDSPEEDS, FlightGroundSpeed, getNmPerMinute } from '../lib/flightPlanning.js';

interface ToolbarProps {
  activeTool: ElementType | 'select' | 'pan';
  setActiveTool: (tool: ElementType | 'select' | 'pan') => void;
  color: string;
  setColor: (color: string) => void;
  fillColor: string;
  setFillColor: (color: string) => void;
  strokeWidth: number;
  setStrokeWidth: (width: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  setZoom: (zoom: number | ((prev: number) => number)) => void;
  onClear: () => void;
  onExport: () => void;
  onImageUploadClick: () => void;
  userRole: string;
  onOpenSpecialModal?: () => void;
  onOpenFlightPlanningModal?: () => void;
  onSelectFlightRouteTool?: () => void;
  flightGroundSpeed?: FlightGroundSpeed;
  setFlightGroundSpeed?: (speed: FlightGroundSpeed) => void;
  flightTickMode?: 'cumulative' | 'per_leg';
  setFlightTickMode?: (mode: 'cumulative' | 'per_leg') => void;
  flightHalfMinuteTicks?: boolean;
  setFlightHalfMinuteTicks?: (show: boolean) => void;
  hasFlightMap?: boolean;
  onLoadDefaultFlightMap?: () => void;
  activePxPerNm?: number;
  isCalibratingMap?: boolean;
  onToggleMapCalibration?: () => void;
  activeDrawer?: { userId: string; username: string } | null;
  currentUserId?: string;
  onClaimDrawingLock?: () => void;
  isSharingScreen?: boolean;
  onToggleScreenShare?: () => void;
}

const COLORS = [
  { hex: '#1F2937', name: 'Charcoal' },
  { hex: '#EF4444', name: 'Red' },
  { hex: '#3B82F6', name: 'Blue' },
  { hex: '#10B981', name: 'Green' },
  { hex: '#F59E0B', name: 'Yellow' },
  { hex: '#8B5CF6', name: 'Violet' },
  { hex: '#14B8A6', name: 'Teal' },
];

const STICKY_COLORS = [
  { hex: '#FEF08A', name: 'Yellow' },
  { hex: '#FBCFE8', name: 'Pink' },
  { hex: '#BFDBFE', name: 'Blue' },
  { hex: '#A7F3D0', name: 'Green' },
  { hex: '#DDD6FE', name: 'Purple' },
];

export default function Toolbar({
  activeTool,
  setActiveTool,
  color,
  setColor,
  fillColor,
  setFillColor,
  strokeWidth,
  setStrokeWidth,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  zoom,
  setZoom,
  onClear,
  onExport,
  onImageUploadClick,
  userRole,
  onOpenSpecialModal,
  onOpenFlightPlanningModal,
  onSelectFlightRouteTool,
  flightGroundSpeed = 480,
  setFlightGroundSpeed,
  flightTickMode = 'cumulative',
  setFlightTickMode,
  flightHalfMinuteTicks = true,
  setFlightHalfMinuteTicks,
  hasFlightMap = false,
  onLoadDefaultFlightMap,
  activePxPerNm,
  isCalibratingMap = false,
  onToggleMapCalibration,
  activeDrawer,
  currentUserId,
  onClaimDrawingLock,
  isSharingScreen = false,
  onToggleScreenShare,
}: ToolbarProps) {
  const isViewer = userRole === 'viewer';
  const isMyLock = activeDrawer && activeDrawer.userId === currentUserId;

  return (
    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 pointer-events-auto max-w-full">
      {/* Consolidated Drawing & Navigation Toolset */}
      <div className="flex items-center gap-1 bg-white/95 backdrop-blur-md px-3 py-2 rounded-2xl shadow-xl border border-slate-200/80 overflow-x-auto max-w-[98vw] scrollbar-none">
        
        {/* Navigation & Zoom Tools */}
        <button
          id="tool-select"
          onClick={() => setActiveTool('select')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            activeTool === 'select' 
              ? 'bg-slate-900 text-white shadow-md shadow-slate-900/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Auswählen & Verschieben (V)"
        >
          <MousePointer2 className="w-5 h-5" />
        </button>

        <button
          id="tool-pan"
          onClick={() => setActiveTool('pan')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            activeTool === 'pan' 
              ? 'bg-slate-900 text-white shadow-md shadow-slate-900/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Hand-Modus / Canvas verschieben (H / Leertaste)"
        >
          <Hand className="w-5 h-5" />
        </button>

        {/* Integrated Zoom Controls */}
        <div className="flex items-center gap-0.5 bg-slate-100/80 rounded-xl px-1.5 py-1 text-xs">
          <button 
            onClick={() => setZoom(prev => Math.max(0.1, prev - 0.1))}
            className="p-1 hover:bg-white rounded-lg text-slate-700 font-bold cursor-pointer transition-colors"
            title="Rauszoomen (-)"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setZoom(1)}
            className="px-1.5 py-0.5 text-[10px] font-extrabold text-slate-700 hover:text-indigo-600 font-mono transition-colors cursor-pointer"
            title="Zoom auf 100% zurücksetzen"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button 
            onClick={() => setZoom(prev => Math.min(3, prev + 0.1))}
            className="p-1 hover:bg-white rounded-lg text-slate-700 font-bold cursor-pointer transition-colors"
            title="Reinzoomen (+)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="w-[1px] h-6 bg-slate-200 mx-1" />

        {/* Drawing Rights Lock Button */}
        {!isViewer && onClaimDrawingLock && (
          <>
            {isMyLock ? (
              <button
                onClick={onClaimDrawingLock}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-300/80 text-xs font-bold hover:bg-emerald-100 transition-all cursor-pointer shadow-2xs"
                title="Du besitzt aktuell die Zeichenrechte. Klicken zum Freigeben"
              >
                <Pencil className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                <span>Stift aktiv (Du)</span>
              </button>
            ) : activeDrawer ? (
              <button
                onClick={onClaimDrawingLock}
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-amber-50 text-amber-900 border border-amber-300/80 text-xs font-bold hover:bg-amber-100 transition-all cursor-pointer shadow-2xs"
                title={`Aktuell zeichnet ${activeDrawer.username}. Klicken, um Stift-Rechte zu übernehmen`}
              >
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="truncate max-w-[80px] text-[11px]">{activeDrawer.username}</span>
                <span className="bg-amber-600 text-white px-1.5 py-0.5 text-[9px] rounded-md font-extrabold uppercase">
                  Holen
                </span>
              </button>
            ) : (
              <button
                onClick={onClaimDrawingLock}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-xs font-bold hover:bg-indigo-100 transition-all cursor-pointer shadow-2xs"
                title="Stift-Rechte reservieren für störungsfreies Zeichnen"
              >
                <Pencil className="w-3.5 h-3.5 text-indigo-600" />
                <span>Stift holen</span>
              </button>
            )}
            <div className="w-[1px] h-6 bg-slate-200 mx-1" />
          </>
        )}

        {/* Drawing Tools (Disabled for Viewers) */}
        <button
          id="tool-pencil"
          disabled={isViewer}
          onClick={() => setActiveTool('pencil')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'pencil' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title={isViewer ? 'Nur für Editoren verfügbar' : 'Freihand zeichnen (P)'}
        >
          <Palette className="w-5 h-5" />
        </button>

        <button
          id="tool-rect"
          disabled={isViewer}
          onClick={() => setActiveTool('rect')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'rect' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Rechteck (R)"
        >
          <Square className="w-5 h-5" />
        </button>

        <button
          id="tool-circle"
          disabled={isViewer}
          onClick={() => setActiveTool('circle')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'circle' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Kreis (O)"
        >
          <Circle className="w-5 h-5" />
        </button>

        <button
          id="tool-line"
          disabled={isViewer}
          onClick={() => setActiveTool('line')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'line' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Linie (L)"
        >
          <Minus className="w-5 h-5" />
        </button>

        <button
          id="tool-arrow"
          disabled={isViewer}
          onClick={() => setActiveTool('arrow')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'arrow' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Pfeil (A)"
        >
          <ArrowUpRight className="w-5 h-5" />
        </button>

        <button
          id="tool-polyline"
          disabled={isViewer}
          onClick={() => setActiveTool('polyline')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'polyline' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Mehrfachlinie / Polygonlinie (Q)"
        >
          <Route className="w-5 h-5" />
        </button>

        <button
          id="tool-polyarrow"
          disabled={isViewer}
          onClick={() => setActiveTool('polyarrow')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'polyarrow' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Mehrfach-Pfeil (W)"
        >
          <Waypoints className="w-5 h-5" />
        </button>

        <button
          id="tool-text"
          disabled={isViewer}
          onClick={() => setActiveTool('text')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'text' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Text hinzufügen (T)"
        >
          <Type className="w-5 h-5" />
        </button>

        <button
          id="tool-sticky"
          disabled={isViewer}
          onClick={() => setActiveTool('sticky')}
          className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
            isViewer ? 'opacity-40 cursor-not-allowed' :
            activeTool === 'sticky' 
              ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
              : 'hover:bg-slate-100 text-slate-700'
          }`}
          title="Notizzettel / Post-it (N)"
        >
          <StickyNote className="w-5 h-5" />
        </button>

        <button
          id="tool-image"
          disabled={isViewer}
          onClick={onImageUploadClick}
          className="p-2 rounded-xl transition-all duration-200 cursor-pointer hover:bg-slate-100 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed"
          title={isViewer ? 'Nur für Editoren verfügbar' : 'Bild hochladen (I)'}
        >
          <ImageIcon className="w-5 h-5" />
        </button>

        {!isViewer && onToggleScreenShare && (
          <button
            id="tool-screen-share"
            type="button"
            onClick={onToggleScreenShare}
            aria-label={isSharingScreen ? 'Live-Tab-Freigabe beenden' : 'Browser-Tab live teilen'}
            className={`p-2 rounded-xl transition-all duration-200 cursor-pointer flex items-center gap-1.5 ${
              isSharingScreen
                ? 'bg-rose-600 text-white shadow-md shadow-rose-600/25 hover:bg-rose-700'
                : 'hover:bg-sky-50 text-sky-700'
            }`}
            title={
              isSharingScreen
                ? 'Live-Tab-Freigabe aktiv — Klick beendet die Übertragung'
                : 'Anderen Browser-Tab live auf dem Whiteboard zeigen (Nur Ansicht für Teilnehmer)'
            }
          >
            <MonitorUp className="w-5 h-5" />
            {isSharingScreen && (
              <span className="text-[10px] font-extrabold tracking-wider uppercase flex items-center gap-1 pr-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                LIVE
              </span>
            )}
          </button>
        )}

        {!isViewer && (
          <>
            <button
              id="tool-extras"
              onClick={onOpenSpecialModal}
              className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
                activeTool === 'mindmap' || activeTool === 'flowchart' || activeTool === 'table' || activeTool === 'emoji' || activeTool === 'gif'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/10' 
                  : 'hover:bg-slate-100 text-slate-700'
              }`}
              title="Spezial-Elemente (Mindmaps, Flussdiagramme, Tabellen, Emojis, Gifs)"
            >
              <Sparkles className="w-5 h-5 text-amber-500" />
            </button>

            {onSelectFlightRouteTool && (
              <button
                id="tool-flight-route"
                onClick={onSelectFlightRouteTool}
                className={`p-2 rounded-xl transition-all duration-200 cursor-pointer flex items-center gap-1 ${
                  activeTool === 'flight_route'
                    ? 'bg-rose-600 text-white shadow-md shadow-rose-600/20'
                    : 'hover:bg-rose-50 text-rose-700'
                }`}
                aria-label="Flugroute mit Zeit-Tickmarks zeichnen"
                title="Flugroute mit Zeit-Tickmarks (420 / 450 / 480 / 540 kt GS) zeichnen (F)"
              >
                <Timer className="w-5 h-5" />
                <span className="text-[10px] font-extrabold font-mono hidden sm:inline">{flightGroundSpeed}kt</span>
              </button>
            )}

            {onOpenFlightPlanningModal && (
              <button
                id="tool-flight-planning"
                onClick={onOpenFlightPlanningModal}
                className={`p-2 rounded-xl transition-all duration-200 cursor-pointer ${
                  activeTool === 'doghouse' || activeTool === 'nav_ruler' || activeTool === 'flightlog'
                    ? 'bg-amber-600 text-white shadow-md shadow-amber-600/10'
                    : 'hover:bg-amber-50 text-amber-700'
                }`}
                aria-label="Militärische Flugplanung öffnen"
                title="Militärische Flugplanung (Karte, Route, Dog House, Navigationslineal, Flightlog)"
              >
                <Plane className="w-5 h-5" />
              </button>
            )}
          </>
        )}

        <div className="w-[1px] h-6 bg-slate-200 mx-1" />

        {/* Undo, Redo, Export & Clear */}
        <button
          id="tool-undo"
          onClick={onUndo}
          disabled={!canUndo || isViewer}
          className="p-2 rounded-xl transition-all duration-200 cursor-pointer hover:bg-slate-100 text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
          title="Rückgängig (Strg + Z)"
        >
          <Undo2 className="w-5 h-5" />
        </button>

        <button
          id="tool-redo"
          onClick={onRedo}
          disabled={!canRedo || isViewer}
          className="p-2 rounded-xl transition-all duration-200 cursor-pointer hover:bg-slate-100 text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
          title="Wiederholen (Strg + Y)"
        >
          <Redo2 className="w-5 h-5" />
        </button>

        <button
          id="tool-export"
          onClick={onExport}
          className="p-2 rounded-xl transition-all duration-200 cursor-pointer hover:bg-slate-100 text-slate-700"
          title="Board als SVG exportieren"
        >
          <Download className="w-5 h-5" />
        </button>

        {userRole !== 'viewer' && (
          <button
            id="tool-clear"
            onClick={onClear}
            className="p-2 rounded-xl transition-all duration-200 cursor-pointer hover:bg-red-50 text-red-600 border border-transparent hover:border-red-100"
            title={userRole === 'admin' ? 'Whiteboard komplett leeren (Admin)' : 'Eigene Änderungen zurücksetzen'}
          >
            <Trash2 className="w-5 h-5" />
          </button>
        )}
      </div>

      {!isViewer && activeTool !== 'select' && activeTool !== 'pan' && (
        <div className="flex items-center gap-3 bg-white/95 backdrop-blur-md px-4 py-2 rounded-full shadow-lg border border-slate-200/80 mt-1 animate-in fade-in slide-in-from-top-1 duration-200">
          
          {/* Stroke Palette */}
          <div className="flex items-center gap-1.5" title="Strichfarbe">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold font-display mr-1">Farbe</span>
            {activeTool === 'sticky' ? (
              STICKY_COLORS.map(c => (
                <button
                  key={c.hex}
                  onClick={() => {
                    setColor('#1F2937'); // stickies keep dark text
                    setFillColor(c.hex);
                  }}
                  className={`w-5 h-5 rounded-full border transition-transform duration-150 cursor-pointer ${
                    fillColor === c.hex ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.name}
                />
              ))
            ) : (
              COLORS.map(c => (
                <button
                  key={c.hex}
                  onClick={() => setColor(c.hex)}
                  className={`w-5 h-5 rounded-full border transition-transform duration-150 cursor-pointer ${
                    color === c.hex ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  title={c.name}
                />
              ))
            )}
          </div>

          {/* Fill Option for shapes */}
          {(activeTool === 'rect' || activeTool === 'circle') && (
            <>
              <div className="w-[1px] h-4 bg-slate-200" />
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold font-display">Füllung</span>
                <button
                  onClick={() => setFillColor('transparent')}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md border cursor-pointer transition-colors ${
                    fillColor === 'transparent' ? 'bg-slate-100 border-slate-300 text-slate-800' : 'bg-white border-slate-200 text-slate-400'
                  }`}
                >
                  Transparent
                </button>
                <button
                  onClick={() => setFillColor(color + '25')} // semi-transparent hex
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md border cursor-pointer transition-colors ${
                    fillColor !== 'transparent' && fillColor !== color ? 'bg-slate-100 border-slate-300 text-slate-800' : 'bg-white border-slate-200 text-slate-400'
                  }`}
                >
                  Matt
                </button>
                <button
                  onClick={() => setFillColor(color)} // solid
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md border cursor-pointer transition-colors ${
                    fillColor === color ? 'bg-slate-100 border-slate-300 text-slate-800' : 'bg-white border-slate-200 text-slate-400'
                  }`}
                >
                  Solid
                </button>
              </div>
            </>
          )}

          {/* Stroke Width Selector */}
          {activeTool !== 'text' && activeTool !== 'sticky' && (
            <>
              <div className="w-[1px] h-4 bg-slate-200" />
              <div className="flex items-center gap-1.5" title="Strichstärke">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold font-display">Stärke</span>
                {[2, 4, 8].map(w => (
                  <button
                    key={w}
                    onClick={() => setStrokeWidth(w)}
                    className={`w-6 h-6 flex items-center justify-center rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                      strokeWidth === w 
                        ? 'bg-slate-100 border-slate-300 text-slate-800' 
                        : 'bg-white border-slate-200 text-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    {w === 2 ? 'S' : w === 4 ? 'M' : 'L'}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Dedicated Flight Route Groundspeed, Time-Tickmark & Tactical Symbol Bar */}
      {!isViewer && (activeTool === 'flight_route' || activeTool === 'ip_marker' || activeTool === 'tgt_marker' || isCalibratingMap) && setFlightGroundSpeed && (
        <div
          data-testid="flight-route-subbar"
          className="flex flex-wrap items-center justify-center gap-2 bg-slate-900/95 text-white backdrop-blur-md px-3.5 py-2 rounded-2xl shadow-xl border border-slate-700 animate-in fade-in slide-in-from-top-1 duration-200 max-w-[96vw]"
        >
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-1">
            <Timer className="w-3.5 h-3.5" />
            <span>Groundspeed</span>
          </span>

          <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-xl">
            {FLIGHT_GROUNDSPEEDS.map((gs) => {
              const isSelected = flightGroundSpeed === gs;
              return (
                <button
                  key={gs}
                  type="button"
                  onClick={() => {
                    setFlightGroundSpeed(gs);
                    if (activeTool !== 'flight_route') setActiveTool('flight_route');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-extrabold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700'
                  }`}
                  title={`${gs} Knoten Groundspeed (${getNmPerMinute(gs).toFixed(1)} NM/min)`}
                >
                  {gs} kt
                </button>
              );
            })}
          </div>

          <span className="text-[10px] font-mono text-slate-300 hidden md:inline">
            ({getNmPerMinute(flightGroundSpeed).toFixed(1)} NM/min)
          </span>

          <div className="w-[1px] h-4 bg-slate-700" />

          {setFlightHalfMinuteTicks && (
            <button
              type="button"
              onClick={() => setFlightHalfMinuteTicks(!flightHalfMinuteTicks)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                flightHalfMinuteTicks
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
              title="Zusätzliche 30-Sekunden-Teilstriche anzeigen"
            >
              30s-Ticks
            </button>
          )}

          {setFlightTickMode && (
            <button
              type="button"
              onClick={() => setFlightTickMode(flightTickMode === 'cumulative' ? 'per_leg' : 'cumulative')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-all cursor-pointer"
              title="Zwischen kumulativer Gesamtzeit und Reset pro Leg umschalten"
            >
              {flightTickMode === 'cumulative' ? 'Kumulativ' : 'Pro Leg'}
            </button>
          )}

          <div className="w-[1px] h-4 bg-slate-700" />

          {/* Tactical IP (4-Eck) & TGT (3-Eck) Quick Placement Buttons */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTool(activeTool === 'ip_marker' ? 'flight_route' : 'ip_marker')}
              aria-label="IP Symbol (4-Eck) platzieren"
              title="Initial Point (IP, 4-Eck) direkt an die Flugroute anhängen (Tickmarks laufen weiter) oder Wegpunkt umwandeln"
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer border flex items-center gap-1 ${
                activeTool === 'ip_marker'
                  ? 'bg-amber-400 border-amber-300 text-slate-950 shadow-sm'
                  : 'bg-slate-800 border-slate-700 text-slate-100 hover:bg-slate-700'
              }`}
            >
              <span>□ IP</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTool(activeTool === 'tgt_marker' ? 'flight_route' : 'tgt_marker')}
              aria-label="Target Symbol (3-Eck) platzieren"
              title="Target (TGT, 3-Eck) direkt an die Flugroute anhängen (ab IP automatisch 540 kt & laufende Tickmarks)"
              className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer border flex items-center gap-1 ${
                activeTool === 'tgt_marker'
                  ? 'bg-rose-500 border-rose-400 text-white shadow-sm'
                  : 'bg-slate-800 border-slate-700 text-rose-300 hover:bg-slate-700 hover:text-rose-200'
              }`}
            >
              <span>△ TGT</span>
            </button>
          </div>

          {onToggleMapCalibration && (
            <>
              <div className="w-[1px] h-4 bg-slate-700" />
              <button
                type="button"
                onClick={onToggleMapCalibration}
                aria-label="Karte 2-Punkt kalibrieren"
                title="Maßstab per 2-Punkt-Referenzstrecke auf der Karte kalibrieren (z. B. 1° Breite = 60 NM oder Maßstabsleiste)"
                className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer border flex items-center gap-1.5 ${
                  isCalibratingMap
                    ? 'bg-amber-400 border-amber-300 text-slate-950 shadow-sm'
                    : 'bg-slate-800 border-slate-700 text-amber-300 hover:bg-slate-700 hover:text-amber-200'
                }`}
              >
                <Ruler className="w-3.5 h-3.5" />
                <span>{isCalibratingMap ? 'Kalibrierung aktiv' : 'Kalibrieren'}</span>
                {typeof activePxPerNm === 'number' && (
                  <span
                    data-testid="active-map-scale"
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                      isCalibratingMap ? 'bg-slate-950/15 text-slate-950' : 'bg-slate-950/60 text-slate-200'
                    }`}
                  >
                    {activePxPerNm.toFixed(2)} px/NM
                  </span>
                )}
              </button>
            </>
          )}

          {onLoadDefaultFlightMap && !hasFlightMap && (
            <>
              <div className="w-[1px] h-4 bg-slate-700" />
              <button
                type="button"
                onClick={onLoadDefaultFlightMap}
                className="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-all cursor-pointer flex items-center gap-1"
              >
                <MapIcon className="w-3.5 h-3.5" />
                <span>Karte laden</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

