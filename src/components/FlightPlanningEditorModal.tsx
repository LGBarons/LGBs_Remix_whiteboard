import React, { useState, useEffect } from 'react';
import { X, Check, Compass, Home, ClipboardList, Calculator, Plus, Trash2, RotateCcw, Timer } from 'lucide-react';
import { WhiteboardElement } from '../types.js';
import {
  DogHouseData,
  NavRulerData,
  FlightLogData,
  FlightRouteData,
  WaypointSymbolType,
  FLIGHT_GROUNDSPEEDS,
  DEFAULT_FLIGHT_CHART,
  DEFAULT_FLIGHTLOG,
  parseDogHouseData,
  parseNavRulerData,
  parseFlightLogData,
  parseFlightRouteData,
  computeNavCourses,
  computeWcaFromWind,
  computeFlightLogTotals,
  computeFlightRouteGeometry,
  resolveLegDogHouse,
  updateLegDogHouse,
  toggleLegDogHouseUpright,
  setAllLegDogHousesUpright,
  getWaypointType,
  getWaypointDisplayLabel,
  setWaypointType,
  setLegGroundSpeed,
  isIpToTargetLeg,
  IP_TO_TARGET_DEFAULT_GS,
  getNmPerMinute,
  formatHeading3,
  formatFlightTime,
} from '../lib/flightPlanning.js';

interface FlightPlanningEditorModalProps {
  element: WhiteboardElement | null;
  onClose: () => void;
  onSave: (updated: WhiteboardElement) => void;
}

export default function FlightPlanningEditorModal({
  element,
  onClose,
  onSave,
}: FlightPlanningEditorModalProps) {
  const [dogHouse, setDogHouse] = useState<DogHouseData | null>(null);
  const [navRuler, setNavRuler] = useState<NavRulerData | null>(null);
  const [flightLog, setFlightLog] = useState<FlightLogData | null>(null);
  const [flightRoute, setFlightRoute] = useState<FlightRouteData | null>(null);

  useEffect(() => {
    if (!element) return;
    if (element.type === 'doghouse') {
      setDogHouse(parseDogHouseData(element.text));
      setNavRuler(null);
      setFlightLog(null);
      setFlightRoute(null);
    } else if (element.type === 'nav_ruler') {
      setNavRuler(parseNavRulerData(element.text));
      setDogHouse(null);
      setFlightLog(null);
      setFlightRoute(null);
    } else if (element.type === 'flightlog') {
      setFlightLog(parseFlightLogData(element.text));
      setDogHouse(null);
      setNavRuler(null);
      setFlightRoute(null);
    } else if (element.type === 'flight_route') {
      setFlightRoute(parseFlightRouteData(element.text));
      setDogHouse(null);
      setNavRuler(null);
      setFlightLog(null);
    }
  }, [element]);

  if (!element) return null;

  const handleSave = () => {
    let serialized = element.text || '';
    if (element.type === 'doghouse' && dogHouse) {
      serialized = JSON.stringify(dogHouse);
    } else if (element.type === 'nav_ruler' && navRuler) {
      serialized = JSON.stringify(navRuler);
    } else if (element.type === 'flightlog' && flightLog) {
      serialized = JSON.stringify(flightLog);
    } else if (element.type === 'flight_route' && flightRoute) {
      serialized = JSON.stringify(flightRoute);
    }
    onSave({
      ...element,
      text: serialized,
      updatedAt: Date.now(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center p-4 bg-slate-950/65 pointer-events-auto overflow-y-auto"
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl flex flex-col max-h-[88vh] overflow-hidden animate-in zoom-in-95 duration-200 my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="bg-amber-100 p-2 rounded-2xl text-amber-700">
              {element.type === 'doghouse' && <Home className="w-5 h-5" />}
              {element.type === 'nav_ruler' && <Compass className="w-5 h-5" />}
              {element.type === 'flightlog' && <ClipboardList className="w-5 h-5" />}
              {element.type === 'flight_route' && <Timer className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                {element.type === 'doghouse' && 'Low-Level Dog House (P-821 Fig 6-1) bearbeiten'}
                {element.type === 'nav_ruler' && 'Navigationslineal & Kursdreieck konfigurieren'}
                {element.type === 'flightlog' && 'Standard Planning Data / Flightlog ausfüllen'}
                {element.type === 'flight_route' && 'Flugroute & Zeit-Tickmarks konfigurieren'}
              </h2>
              <p className="text-[11px] text-slate-500 font-medium">
                {element.type === 'doghouse' && 'Dach = Steuerkurs (MH), Felder darunter = taktische Tiefflugdaten.'}
                {element.type === 'nav_ruler' && 'rwN/mwN/KN, Variation (OM), Deviation, WCA & Windvektor live berechnen.'}
                {element.type === 'flightlog' && 'Tragen Sie Kraftstoff (LBS), Distanz (NM) und Zeit (MIN) für die Leg-Berechnung ein.'}
                {element.type === 'flight_route' && 'Groundspeed (420 / 450 / 480 / 540 kt), Zeitmarken-Intervall & Kartenmaßstab anpassen.'}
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {element.type === 'doghouse' && dogHouse && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 bg-amber-50/70 border border-amber-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-extrabold uppercase text-amber-800">Leg / Wegpunkt (Dach)</span>
                  <input
                    type="text"
                    value={dogHouse.legLabel}
                    onChange={(e) => setDogHouse({ ...dogHouse, legLabel: e.target.value })}
                    className="px-3 py-2 text-xs font-bold bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                    placeholder="z.B. IP → Target"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-extrabold uppercase text-amber-800">Steuerkurs / Course (Dach)</span>
                  <input
                    type="text"
                    value={dogHouse.heading}
                    onChange={(e) => setDogHouse({ ...dogHouse, heading: e.target.value })}
                    className="px-3 py-2 text-xs font-black bg-white border border-amber-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500"
                    placeholder="z.B. 085° MH"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-extrabold uppercase text-slate-500">Distanz (DIST)</span>
                <input
                  type="text"
                  value={dogHouse.distance}
                  onChange={(e) => setDogHouse({ ...dogHouse, distance: e.target.value })}
                  className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="18 NM"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-extrabold uppercase text-slate-500">Flugzeit (ETE)</span>
                <input
                  type="text"
                  value={dogHouse.ete}
                  onChange={(e) => setDogHouse({ ...dogHouse, ete: e.target.value })}
                  className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="03+36"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-extrabold uppercase text-slate-500">Geplante Flughöhe (ALT / MEA)</span>
                <input
                  type="text"
                  value={dogHouse.altitude}
                  onChange={(e) => setDogHouse({ ...dogHouse, altitude: e.target.value })}
                  className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="500 AGL"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-extrabold uppercase text-rose-600">Emergency Safe Alt (ESA)</span>
                <input
                  type="text"
                  value={dogHouse.esa}
                  onChange={(e) => setDogHouse({ ...dogHouse, esa: e.target.value })}
                  className="px-3 py-2 text-xs font-bold border border-rose-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500"
                  placeholder="2400 MSL"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-extrabold uppercase text-emerald-700">Kraftstoff (EFR / Fuel)</span>
                <input
                  type="text"
                  value={dogHouse.fuel}
                  onChange={(e) => setDogHouse({ ...dogHouse, fuel: e.target.value })}
                  className="px-3 py-2 text-xs font-bold border border-emerald-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  placeholder="3850 LBS"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-extrabold uppercase text-slate-500">Geschwindigkeit (TAS)</span>
                <input
                  type="text"
                  value={dogHouse.speed}
                  onChange={(e) => setDogHouse({ ...dogHouse, speed: e.target.value })}
                  className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  placeholder="300 KTAS"
                />
              </label>
            </div>
          )}

          {element.type === 'nav_ruler' && navRuler && (() => {
            const courses = computeNavCourses(navRuler);
            return (
              <div className="space-y-5">
                {/* Mode Toggle */}
                <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => setNavRuler({ ...navRuler, mode: 'lesson' })}
                    className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                      navRuler.mode === 'lesson'
                        ? 'bg-white text-indigo-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Lehrdiagramm (rwN / mwN / KN / Bögen)
                  </button>
                  <button
                    type="button"
                    onClick={() => setNavRuler({ ...navRuler, mode: 'protractor' })}
                    className={`py-2 px-3 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                      navRuler.mode === 'protractor'
                        ? 'bg-white text-amber-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Transparentes Kartenlineal (auf Karte legen)
                  </button>
                </div>

                {/* Live Computed Course Summary */}
                <div className="grid grid-cols-4 gap-2 bg-slate-900 text-white p-3.5 rounded-2xl text-center">
                  <div>
                    <div className="text-[9px] uppercase text-slate-400 font-bold">rwK / TT</div>
                    <div className="text-sm font-black font-mono">{formatHeading3(courses.tt)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-sky-400 font-bold">rwSK / TH</div>
                    <div className="text-sm font-black font-mono text-sky-300">{formatHeading3(courses.th)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-rose-400 font-bold">mwSK / MH</div>
                    <div className="text-sm font-black font-mono text-rose-300">{formatHeading3(courses.mh)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-emerald-400 font-bold">KK / CH</div>
                    <div className="text-sm font-black font-mono text-emerald-300">{formatHeading3(courses.ch)}</div>
                  </div>
                </div>

                {/* Course Angles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-bold text-slate-800">
                      <span>Rechtweisender Kurs (rwK / TT)</span>
                      <span className="font-mono">{formatHeading3(navRuler.trueTrack)}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={359}
                      value={navRuler.trueTrack}
                      onChange={(e) => setNavRuler({ ...navRuler, trueTrack: Number(e.target.value) })}
                      className="w-full accent-slate-900 cursor-pointer"
                    />
                  </div>

                  <div className="bg-indigo-50/70 border border-indigo-200 rounded-2xl p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-bold text-indigo-900">
                      <span>Luvwinkel / WCA</span>
                      <span className="font-mono">{navRuler.wca > 0 ? `+${navRuler.wca}°` : `${navRuler.wca}°`}</span>
                    </div>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      value={navRuler.wca}
                      onChange={(e) => setNavRuler({ ...navRuler, wca: Number(e.target.value) })}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>

                  <div className="bg-rose-50/70 border border-rose-200 rounded-2xl p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-bold text-rose-900">
                      <span>Missweisung (Var / OM)</span>
                      <span className="font-mono">
                        {navRuler.variation === 0 ? '0°' : navRuler.variation < 0 ? `${Math.abs(navRuler.variation)}° W` : `${navRuler.variation}° E`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-45}
                      max={45}
                      value={navRuler.variation}
                      onChange={(e) => setNavRuler({ ...navRuler, variation: Number(e.target.value) })}
                      className="w-full accent-rose-600 cursor-pointer"
                    />
                  </div>

                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-bold text-emerald-900">
                      <span>Deviation (Dev)</span>
                      <span className="font-mono">
                        {navRuler.deviation === 0 ? '0°' : navRuler.deviation < 0 ? `${Math.abs(navRuler.deviation)}° W` : `${navRuler.deviation}° E`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-30}
                      max={30}
                      value={navRuler.deviation}
                      onChange={(e) => setNavRuler({ ...navRuler, deviation: Number(e.target.value) })}
                      className="w-full accent-emerald-600 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Wind & WCA Calculator */}
                <div className="p-4 rounded-2xl border border-blue-200 bg-blue-50/50 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-extrabold text-blue-950">Winddreieck & automatische Luvwinkel-Berechnung</span>
                    <button
                      type="button"
                      onClick={() => {
                        const computed = computeWcaFromWind(
                          navRuler.trueTrack,
                          navRuler.windDir,
                          navRuler.windSpeed,
                          navRuler.tas
                        );
                        setNavRuler({ ...navRuler, wca: computed });
                      }}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>WCA aus Wind berechnen</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase text-blue-900">Wind aus (°)</span>
                      <input
                        type="number"
                        min={0}
                        max={359}
                        value={navRuler.windDir}
                        onChange={(e) => setNavRuler({ ...navRuler, windDir: Number(e.target.value) })}
                        className="px-2.5 py-1.5 text-xs font-bold bg-white border border-blue-200 rounded-xl"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase text-blue-900">Windstärke (kt)</span>
                      <input
                        type="number"
                        min={0}
                        max={150}
                        value={navRuler.windSpeed}
                        onChange={(e) => setNavRuler({ ...navRuler, windSpeed: Number(e.target.value) })}
                        className="px-2.5 py-1.5 text-xs font-bold bg-white border border-blue-200 rounded-xl"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10px] font-bold uppercase text-blue-900">Eigengeschw. (KTAS)</span>
                      <input
                        type="number"
                        min={50}
                        max={900}
                        value={navRuler.tas}
                        onChange={(e) => setNavRuler({ ...navRuler, tas: Number(e.target.value) })}
                        className="px-2.5 py-1.5 text-xs font-bold bg-white border border-blue-200 rounded-xl"
                      />
                    </label>
                  </div>
                </div>

                {navRuler.mode === 'lesson' && (
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={navRuler.showArcs}
                      onChange={(e) => setNavRuler({ ...navRuler, showArcs: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Winkelbögen (Var, Dev, rwK, rwSK, mwSK, KK, Luvwinkel) im Diagramm anzeigen</span>
                  </label>
                )}
              </div>
            );
          })()}

          {element.type === 'flightlog' && flightLog && (() => {
            const totals = computeFlightLogTotals(flightLog);
            return (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <label className="flex flex-col gap-1 sm:col-span-2">
                    <span className="text-[10px] font-extrabold uppercase text-slate-500">Überschrift / Planungsblatt</span>
                    <input
                      type="text"
                      value={flightLog.title}
                      onChange={(e) => setFlightLog({ ...flightLog, title: e.target.value })}
                      className="px-3 py-2 text-xs font-bold border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-extrabold uppercase text-indigo-700">Start Fuel (LBS)</span>
                    <input
                      type="number"
                      value={flightLog.startFuel}
                      onChange={(e) => setFlightLog({ ...flightLog, startFuel: Number(e.target.value) || 0 })}
                      className="px-3 py-2 text-xs font-black font-mono border border-indigo-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </label>
                </div>

                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-700 font-extrabold border-b border-slate-200">
                        <th className="p-2 text-left">Maneuver</th>
                        <th className="p-2 text-left w-28">Fuel (LBS)</th>
                        <th className="p-2 text-left w-24">Dist. (NM)</th>
                        <th className="p-2 text-left w-24">Time (MIN)</th>
                        <th className="p-2 w-20 text-right">Aktion</th>
                      </tr>
                    </thead>
                    <tbody>
                      {flightLog.rows.map((row, idx) => {
                        const pphVal = row.pph ? parseFloat(row.pph) : NaN;
                        const timeVal = parseFloat(row.time.replace(',', '.'));
                        const canAutoFuel = Number.isFinite(pphVal) && Number.isFinite(timeVal) && timeVal > 0;

                        return (
                          <tr key={row.id} className="border-b border-slate-100 last:border-b-0">
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={row.maneuver}
                                onChange={(e) => {
                                  const next = [...flightLog.rows];
                                  next[idx] = { ...row, maneuver: e.target.value };
                                  setFlightLog({ ...flightLog, rows: next });
                                }}
                                className="w-full px-2 py-1 text-xs font-medium border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={row.fuel}
                                onChange={(e) => {
                                  const next = [...flightLog.rows];
                                  next[idx] = { ...row, fuel: e.target.value };
                                  setFlightLog({ ...flightLog, rows: next });
                                }}
                                className="w-full px-2 py-1 text-xs font-mono font-bold border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                placeholder="LBS"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={row.dist}
                                onChange={(e) => {
                                  const next = [...flightLog.rows];
                                  next[idx] = { ...row, dist: e.target.value };
                                  setFlightLog({ ...flightLog, rows: next });
                                }}
                                className="w-full px-2 py-1 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                placeholder="NM"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={row.time}
                                onChange={(e) => {
                                  const next = [...flightLog.rows];
                                  next[idx] = { ...row, time: e.target.value };
                                  setFlightLog({ ...flightLog, rows: next });
                                }}
                                className="w-full px-2 py-1 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                placeholder="MIN"
                              />
                            </td>
                            <td className="p-1.5 text-right">
                              <div className="flex items-center justify-end gap-1">
                                {canAutoFuel && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const calcFuel = Math.round((pphVal * timeVal) / 60);
                                      const next = [...flightLog.rows];
                                      next[idx] = { ...row, fuel: String(calcFuel) };
                                      setFlightLog({ ...flightLog, rows: next });
                                    }}
                                    className="px-1.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 rounded-md text-[10px] font-bold cursor-pointer"
                                    title={`Fuel aus ${pphVal} PPH × ${timeVal} MIN berechnen`}
                                  >
                                    Calc
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = flightLog.rows.filter((_, i) => i !== idx);
                                    setFlightLog({ ...flightLog, rows: next });
                                  }}
                                  className="p-1 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                                  title="Zeile löschen"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Add / Reset + Totals */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFlightLog({
                          ...flightLog,
                          rows: [
                            ...flightLog.rows,
                            {
                              id: 'r_' + Math.random().toString(36).substring(2, 8),
                              maneuver: 'Neues Leg / Maneuver',
                              fuel: '',
                              dist: '',
                              time: '',
                            },
                          ],
                        })
                      }
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Zeile hinzufügen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFlightLog({
                          ...DEFAULT_FLIGHTLOG,
                          rows: DEFAULT_FLIGHTLOG.rows.map((r) => ({ ...r })),
                        })
                      }
                      className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Standard-Übung zurücksetzen</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-4 bg-slate-900 text-white px-4 py-2 rounded-xl text-xs font-mono">
                    <span>Verbraucht: <strong>{totals.fuelUsed} LBS</strong></span>
                    <span className={totals.remainingFuel < 0 ? 'text-rose-300' : 'text-emerald-300'}>
                      Rest: <strong>{totals.remainingFuel} LBS</strong>
                    </span>
                    <span>Dist: <strong>{totals.totalDist} NM</strong></span>
                    <span>Zeit: <strong>{totals.totalTime} MIN</strong></span>
                  </div>
                </div>
              </div>
            );
          })()}

          {element.type === 'flight_route' && flightRoute && (() => {
            const geom = computeFlightRouteGeometry(
              { x: element.x, y: element.y },
              element.points || [],
              flightRoute
            );
            return (
              <div className="space-y-5">
                {/* Groundspeed Presets (420 / 450 / 480 / 540 kt) */}
                <div>
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                    Groundspeed (GS) für Zeit-Tickmarks
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {FLIGHT_GROUNDSPEEDS.map((gs) => {
                      const active = flightRoute.groundSpeedKt === gs;
                      return (
                        <button
                          key={gs}
                          type="button"
                          onClick={() => setFlightRoute({ ...flightRoute, groundSpeedKt: gs })}
                          className={`p-3 rounded-2xl border text-center transition-all cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900 shadow-md'
                              : 'bg-slate-50 hover:bg-amber-50 text-slate-800 border-slate-200 hover:border-amber-300'
                          }`}
                        >
                          <div className="text-base font-black font-mono">{gs} kt</div>
                          <div className={`text-[10px] font-bold ${active ? 'text-amber-300' : 'text-slate-500'}`}>
                            {getNmPerMinute(gs).toFixed(1)} NM / min
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Live Summary Bar */}
                <div className="grid grid-cols-3 gap-2 bg-slate-900 text-white p-3.5 rounded-2xl text-center">
                  <div>
                    <div className="text-[9px] uppercase text-slate-400 font-bold">Gesamt-Distanz</div>
                    <div className="text-sm font-black font-mono">{geom.totalDistanceNm.toFixed(1)} NM</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-amber-400 font-bold">Gesamt-Flugzeit (ETE)</div>
                    <div className="text-sm font-black font-mono text-amber-300">{formatFlightTime(geom.totalTimeSec)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] uppercase text-emerald-400 font-bold">Zeitmarken</div>
                    <div className="text-sm font-black font-mono text-emerald-300">
                      {geom.ticks.filter((t) => !t.isHalfMinute).length} Min-Ticks
                    </div>
                  </div>
                </div>

                {/* Tick Mode & Display Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                    <span className="text-[10px] font-extrabold uppercase text-slate-500">Zählweise der Zeitmarken</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFlightRoute({ ...flightRoute, tickMode: 'cumulative' })}
                        className={`py-2 px-2.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                          flightRoute.tickMode === 'cumulative'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Kumulativ (ab SP)
                      </button>
                      <button
                        type="button"
                        onClick={() => setFlightRoute({ ...flightRoute, tickMode: 'per_leg' })}
                        className={`py-2 px-2.5 rounded-xl text-xs font-extrabold cursor-pointer transition-all ${
                          flightRoute.tickMode === 'per_leg'
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        Pro Leg (Reset)
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                    <span className="text-[10px] font-extrabold uppercase text-slate-500">Anzeige-Optionen</span>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={flightRoute.showHalfMinuteTicks}
                        onChange={(e) => setFlightRoute({ ...flightRoute, showHalfMinuteTicks: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>30-Sekunden-Halbstriche anzeigen</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={flightRoute.showLegLabels}
                        onChange={(e) => setFlightRoute({ ...flightRoute, showLegLabels: e.target.checked })}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span>Dog Houses an den Legs anzeigen</span>
                    </label>
                  </div>
                </div>

                {/* Chart Scale Calibration */}
                <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-extrabold text-amber-950">Kartenmaßstab-Kalibrierung (px pro NM)</div>
                    <div className="text-[10px] text-amber-800">
                      Standard-Karte TPC 1:500.000 = {DEFAULT_FLIGHT_CHART.pxPerNm} px/NM (1 Min = {Math.round(geom.pxPerMinute)} px)
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="0.1"
                      min={2}
                      max={100}
                      value={flightRoute.pxPerNm}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (Number.isFinite(v) && v >= 2 && v <= 200) {
                          setFlightRoute({ ...flightRoute, pxPerNm: v });
                        }
                      }}
                      className="w-24 px-2.5 py-1.5 text-xs font-mono font-bold bg-white border border-amber-300 rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={() => setFlightRoute({ ...flightRoute, pxPerNm: DEFAULT_FLIGHT_CHART.pxPerNm })}
                      className="px-2.5 py-1.5 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>TPC Standard</span>
                    </button>
                  </div>
                </div>

                {/* Waypoint Tactical Symbols (CP ○ / IP □ / TGT △) */}
                {(element.points?.length || 0) >= 2 && (
                  <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white">
                    <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between">
                      <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wider">
                        Wegpunkt-Symbole (CP ○ · IP □ · TGT △)
                      </span>
                      <span className="text-[10px] font-medium text-slate-500">
                        IP = 4-Eck · Target = 3-Eck in Flugrichtung
                      </span>
                    </div>
                    <div className="p-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(element.points || []).map((_, wpIdx) => {
                        const wpType = getWaypointType(flightRoute, wpIdx);
                        const wpLabel = getWaypointDisplayLabel(flightRoute, wpIdx);
                        const activeKey: WaypointSymbolType = wpType === 'auto' ? 'cp' : wpType;
                        return (
                          <div
                            key={wpIdx}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200"
                          >
                            <span className="text-xs font-extrabold font-mono text-slate-800">
                              WP {wpIdx + 1} <span className="text-slate-400 font-normal">({wpLabel})</span>
                            </span>
                            <div className="flex items-center gap-1">
                              {(['cp', 'ip', 'tgt'] as const).map((sym) => {
                                const isActive = activeKey === sym;
                                return (
                                  <button
                                    key={sym}
                                    type="button"
                                    onClick={() => setFlightRoute(setWaypointType(flightRoute, wpIdx, sym))}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-extrabold cursor-pointer transition-colors ${
                                      isActive
                                        ? sym === 'tgt'
                                          ? 'bg-rose-600 text-white'
                                          : sym === 'ip'
                                            ? 'bg-slate-900 text-amber-300'
                                            : 'bg-indigo-600 text-white'
                                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                                    }`}
                                  >
                                    {sym === 'cp' ? '○ CP' : sym === 'ip' ? '□ IP' : '△ TGT'}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Computed Legs & Editable Dog House Table */}
                {geom.legs.length > 0 && (
                  <div className="border border-slate-200 rounded-2xl overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-100 border-b border-slate-200">
                      <span className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wider">
                        Leg Dog Houses (Felder & Ausrichtung)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFlightRoute(setAllLegDogHousesUpright(flightRoute, geom.legs.length, false))}
                          className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 rounded-lg cursor-pointer"
                        >
                          Alle in Flugrichtung
                        </button>
                        <button
                          type="button"
                          onClick={() => setFlightRoute(setAllLegDogHousesUpright(flightRoute, geom.legs.length, true))}
                          className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                        >
                          Alle gerade (0°)
                        </button>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-50 text-slate-600 font-extrabold border-b border-slate-200 text-[10px] uppercase">
                            <th className="p-2 text-left">Leg</th>
                            <th className="p-2 text-left">Kurs</th>
                            <th className="p-2 text-left">GS (kt)</th>
                            <th className="p-2 text-left">Dist / ETE</th>
                            <th className="p-2 text-left">ALT</th>
                            <th className="p-2 text-left">ESA</th>
                            <th className="p-2 text-left">EFR</th>
                            <th className="p-2 text-center">Ausrichtung</th>
                          </tr>
                        </thead>
                        <tbody>
                          {geom.legs.map((leg) => {
                            const dh = resolveLegDogHouse(leg, flightRoute);
                            const isIpTgt = isIpToTargetLeg(flightRoute, leg.index);
                            const hasCustomGs = leg.speedSource === 'custom';
                            return (
                              <tr key={leg.index} className="border-b border-slate-100 last:border-b-0 font-mono">
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={dh.legLabel}
                                    onChange={(e) => setFlightRoute(updateLegDogHouse(flightRoute, leg.index, { legLabel: e.target.value }))}
                                    className="w-24 px-1.5 py-1 text-[11px] font-sans font-bold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={dh.heading}
                                    onChange={(e) => setFlightRoute(updateLegDogHouse(flightRoute, leg.index, { heading: e.target.value }))}
                                    className="w-16 px-1.5 py-1 text-[11px] font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded-lg"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <div className="flex flex-col gap-0.5">
                                    <div className="flex items-center gap-1">
                                      <input
                                        type="number"
                                        min={100}
                                        max={1200}
                                        step={10}
                                        aria-label={`Modal Leg ${leg.index + 1} GS`}
                                        value={leg.groundSpeedKt}
                                        onChange={(e) => {
                                          const v = Number(e.target.value);
                                          if (Number.isFinite(v) && v >= 100 && v <= 1200) {
                                            setFlightRoute(setLegGroundSpeed(flightRoute, leg.index, v));
                                          }
                                        }}
                                        className={`w-16 px-1.5 py-1 text-[11px] font-mono font-extrabold rounded-lg border ${
                                          leg.speedSource === 'ip_to_tgt'
                                            ? 'bg-rose-50 text-rose-700 border-rose-300'
                                            : hasCustomGs
                                              ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
                                              : 'bg-slate-50 text-slate-800 border-slate-200'
                                        }`}
                                      />
                                      {hasCustomGs && (
                                        <button
                                          type="button"
                                          onClick={() => setFlightRoute(setLegGroundSpeed(flightRoute, leg.index, null))}
                                          className="px-1 py-0.5 text-[9px] font-sans font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 rounded cursor-pointer"
                                          title={isIpTgt ? `Zurück auf Auto ${IP_TO_TARGET_DEFAULT_GS} kt (IP→TGT)` : 'Zurück auf Routen-GS'}
                                        >
                                          Auto
                                        </button>
                                      )}
                                    </div>
                                    <span className={`text-[9px] font-sans font-bold ${leg.speedSource === 'ip_to_tgt' ? 'text-rose-600' : 'text-slate-400'}`}>
                                      {leg.speedSource === 'ip_to_tgt'
                                        ? 'IP→TGT Auto'
                                        : hasCustomGs
                                          ? `${leg.nmPerMinute.toFixed(1)} NM/m`
                                          : 'Route GS'}
                                    </span>
                                  </div>
                                </td>
                                <td className="p-1.5 text-[11px] text-slate-700 whitespace-nowrap">
                                  <div>{dh.distance}</div>
                                  <div className="text-indigo-700 font-bold">{dh.ete}</div>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={dh.altitude}
                                    onChange={(e) => setFlightRoute(updateLegDogHouse(flightRoute, leg.index, { altitude: e.target.value }))}
                                    className="w-20 px-1.5 py-1 text-[11px] text-slate-800 bg-slate-50 border border-slate-200 rounded-lg"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={dh.esa}
                                    onChange={(e) => setFlightRoute(updateLegDogHouse(flightRoute, leg.index, { esa: e.target.value }))}
                                    className="w-20 px-1.5 py-1 text-[11px] font-bold text-rose-700 bg-rose-50/40 border border-rose-200 rounded-lg"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={dh.fuel}
                                    onChange={(e) => setFlightRoute(updateLegDogHouse(flightRoute, leg.index, { fuel: e.target.value }))}
                                    className="w-16 px-1.5 py-1 text-[11px] font-bold text-emerald-800 bg-emerald-50/40 border border-emerald-200 rounded-lg"
                                  />
                                </td>
                                <td className="p-1.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() => setFlightRoute(toggleLegDogHouseUpright(flightRoute, leg.index))}
                                    className={`px-2 py-1 rounded-lg text-[10px] font-sans font-bold cursor-pointer border transition-colors ${
                                      dh.upright
                                        ? 'bg-amber-100 text-amber-900 border-amber-300'
                                        : 'bg-slate-800 text-amber-300 border-slate-700'
                                    }`}
                                  >
                                    {dh.upright ? 'Gerade (0°)' : `${formatHeading3(leg.trueTrackDeg)} Flug`}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
          >
            Abbrechen
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="py-2 px-5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Auf Board übernehmen</span>
          </button>
        </div>
      </div>
    </div>
  );
}
