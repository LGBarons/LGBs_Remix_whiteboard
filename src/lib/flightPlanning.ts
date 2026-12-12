export interface DogHouseData {
  legLabel: string;
  heading: string;     // e.g. "MH 085°"
  distance: string;    // e.g. "18 NM"
  ete: string;         // e.g. "03+36"
  altitude: string;    // e.g. "500 AGL"
  esa: string;         // e.g. "2400 MSL"
  fuel: string;        // e.g. "3850 LBS"
  speed: string;       // e.g. "300 KTAS"
}

export interface NavRulerData {
  trueTrack: number;   // rwK / TT (0-359)
  variation: number;   // Var / OM (negative = West, positive = East, e.g. -10 or +4)
  deviation: number;   // Dev (negative = West, positive = East)
  wca: number;         // Luvwinkel / WCA (-45 to +45)
  windDir: number;     // Wind FROM direction (0-359)
  windSpeed: number;   // Wind speed in KT
  tas: number;         // True Airspeed in KTAS
  mode: 'lesson' | 'protractor'; // Full teaching diagram (grafik.png) or transparent map protractor
  showArcs: boolean;
}

export interface FlightLogRow {
  id: string;
  maneuver: string;
  fuel: string;        // Numeric string or "As required"
  dist: string;        // Numeric string or empty
  time: string;        // Numeric string (MIN) or empty
  pph?: string;        // Optional burn rate PPH for quick calc
}

export interface FlightLogData {
  title: string;
  startFuel: number;
  rows: FlightLogRow[];
}

export const DEFAULT_DOGHOUSE: DogHouseData = {
  legLabel: 'CP 1 → CP 2',
  heading: '085° MH',
  distance: '18 NM',
  ete: '03+36',
  altitude: '500 AGL',
  esa: '2400 MSL',
  fuel: '3850 LBS',
  speed: '300 KTAS',
};

export const DEFAULT_NAV_RULER: NavRulerData = {
  trueTrack: 58,
  variation: -18, // mwN shifted left (West) as in lesson graphic
  deviation: -14, // KN shifted further left
  wca: 18,        // Right crab / Luvwinkel
  windDir: 145,   // Wind from SE pushing left/up
  windSpeed: 30,
  tas: 300,
  mode: 'lesson',
  showArcs: true,
};

export const DEFAULT_FLIGHTLOG: FlightLogData = {
  title: 'Standard Planning Data',
  startFuel: 4700,
  rows: [
    { id: 'r1', maneuver: 'Start/taxi', fuel: '390', dist: '', time: '' },
    { id: 'r2', maneuver: 'T/O/ Climb to 10K/Accel to 280', fuel: '270', dist: '10', time: '2' },
    { id: 'r3', maneuver: 'Cruise at 10K/280 KTAS/2100 PPH', fuel: 'As required', dist: '', time: '', pph: '2100' },
    { id: 'r4', maneuver: 'Idle Descent/10K 500 AGL (270 KTAS/600 PPH)', fuel: '30', dist: '12', time: '2', pph: '600' },
    { id: 'r5', maneuver: 'Low Alt Cruise/500 AGL/300 KTS (3200 PPH, Start point to IP)', fuel: 'As required', dist: '', time: '', pph: '3200' },
    { id: 'r6', maneuver: 'Low Alt Cruise/500 AGL/360 KTS (4000 PPH, IP to Target)', fuel: 'As required', dist: '', time: '', pph: '4000' },
    { id: 'r7', maneuver: 'Climb/19K/270 KTAS', fuel: '480', dist: '56', time: '5' },
    { id: 'r8', maneuver: 'Cruise/19K/300 KTAS/1700 PPH', fuel: 'As required', dist: '', time: '', pph: '1700' },
    { id: 'r9', maneuver: 'Instrument approach', fuel: '300', dist: '', time: '' },
  ],
};

export function parseDogHouseData(raw?: string): DogHouseData {
  if (!raw) return { ...DEFAULT_DOGHOUSE };
  try {
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_DOGHOUSE, ...parsed };
  } catch {
    return { ...DEFAULT_DOGHOUSE };
  }
}

export function parseNavRulerData(raw?: string): NavRulerData {
  if (!raw) return { ...DEFAULT_NAV_RULER };
  try {
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_NAV_RULER, ...parsed };
  } catch {
    return { ...DEFAULT_NAV_RULER };
  }
}

export function parseFlightLogData(raw?: string): FlightLogData {
  if (!raw) return { ...DEFAULT_FLIGHTLOG, rows: DEFAULT_FLIGHTLOG.rows.map((r) => ({ ...r })) };
  try {
    const parsed = JSON.parse(raw);
    return {
      title: typeof parsed.title === 'string' ? parsed.title : DEFAULT_FLIGHTLOG.title,
      startFuel: Number.isFinite(Number(parsed.startFuel)) ? Number(parsed.startFuel) : 4700,
      rows: Array.isArray(parsed.rows)
        ? parsed.rows.map((r: any, idx: number) => ({
            id: String(r?.id || `row_${idx}`),
            maneuver: String(r?.maneuver ?? ''),
            fuel: String(r?.fuel ?? ''),
            dist: String(r?.dist ?? ''),
            time: String(r?.time ?? ''),
            pph: r?.pph !== undefined ? String(r.pph) : undefined,
          }))
        : DEFAULT_FLIGHTLOG.rows.map((r) => ({ ...r })),
    };
  } catch {
    return { ...DEFAULT_FLIGHTLOG, rows: DEFAULT_FLIGHTLOG.rows.map((r) => ({ ...r })) };
  }
}

export function normalizeHeading(deg: number): number {
  const mod = ((Math.round(deg) % 360) + 360) % 360;
  return mod;
}

export function formatHeading3(deg: number): string {
  return String(normalizeHeading(deg)).padStart(3, '0') + '°';
}

export function computeNavCourses(data: NavRulerData) {
  const tt = normalizeHeading(data.trueTrack);
  const th = normalizeHeading(tt + data.wca); // True Heading (rwSK / TH)
  const mh = normalizeHeading(th - data.variation); // Magnetic Heading (mwSK / MH)
  const ch = normalizeHeading(mh - data.deviation); // Compass Heading (KK / CH)
  const mt = normalizeHeading(tt - data.variation); // Magnetic Track (mwK / MT)
  return { tt, th, mh, ch, mt };
}

export function computeWcaFromWind(trueTrack: number, windDir: number, windSpeed: number, tas: number): number {
  if (tas <= 0 || windSpeed <= 0) return 0;
  const relRad = ((windDir - trueTrack) * Math.PI) / 180;
  const sinWca = Math.max(-0.95, Math.min(0.95, (windSpeed / tas) * Math.sin(relRad)));
  return Math.round((Math.asin(sinWca) * 180) / Math.PI);
}

export function computeFlightLogTotals(log: FlightLogData) {
  let fuelUsed = 0;
  let totalDist = 0;
  let totalTime = 0;

  for (const r of log.rows) {
    const f = parseFloat(r.fuel.replace(',', '.'));
    if (Number.isFinite(f)) fuelUsed += f;
    const d = parseFloat(r.dist.replace(',', '.'));
    if (Number.isFinite(d)) totalDist += d;
    const t = parseFloat(r.time.replace(',', '.'));
    if (Number.isFinite(t)) totalTime += t;
  }

  return {
    fuelUsed: Math.round(fuelUsed),
    remainingFuel: Math.round(log.startFuel - fuelUsed),
    totalDist: Math.round(totalDist * 10) / 10,
    totalTime: Math.round(totalTime * 10) / 10,
  };
}

// --- Tactical Flight Planning Background Chart & Time-Tickmark Route Tool ---

export const FLIGHT_GROUNDSPEEDS = [420, 450, 480, 540] as const;
export type FlightGroundSpeed = (typeof FLIGHT_GROUNDSPEEDS)[number];

export type FlightChartPresetKey = 'tpc_500k' | 'onc_e2_1m';

export interface FlightChartPreset {
  id: string;
  presetKey: FlightChartPresetKey;
  url: string;
  label: string;
  shortLabel: string;
  scaleLabel: string;
  width: number;
  height: number;
  pxPerNm: number;
  calibrationNote: string;
}

export interface ChartCalibrationMeta {
  pxPerNm: number;
  referenceWidth: number;
  presetKey?: FlightChartPresetKey;
  label?: string;
  calibratedAt?: number;
}

/**
 * Built-in calibrated aeronautical charts:
 * - TPC 1:500,000 (Rheinland-Pfalz / Rhein-Main): 3048x1894 -> 1800x1119 canvas units (13.23 px/NM)
 * - ONC E-2 1:1,000,000 (North & Central Europe, 48°N-56°N): 9254x6688 -> 2400x1735 canvas units.
 *   Measured directly on the chart's printed 0-150 NM scale bar (1734 px / 150 NM = 11.56 px/NM at 9254 px)
 *   and cross-checked against 48°N-56°N meridian span (480 NM): 11.56 * (2400 / 9254) = 3.00 px/NM.
 */
export const FLIGHT_CHART_PRESETS: Record<FlightChartPresetKey, FlightChartPreset> = {
  tpc_500k: {
    id: 'flight_bg_map',
    presetKey: 'tpc_500k',
    url: '/assets/aistudio/nav1_a459630d.png',
    label: 'Taktische Flugplanungskarte (TPC 1:500.000)',
    shortLabel: 'TPC 1:500.000',
    scaleLabel: '1:500.000',
    width: 1800,
    height: 1119,
    pxPerNm: 13.23,
    calibrationNote: 'Südwestdeutschland · 13.23 px/NM',
  },
  onc_e2_1m: {
    id: 'flight_bg_map',
    presetKey: 'onc_e2_1m',
    url: '/assets/aistudio/txu-pclmaps-oclc-8322829_e_2_e95ec42d.jpg',
    label: 'Operational Navigation Chart ONC E-2 (1:1.000.000)',
    shortLabel: 'ONC E-2 1:1.000.000',
    scaleLabel: '1:1.000.000',
    width: 2400,
    height: 1735,
    pxPerNm: 3.0,
    calibrationNote: '48°N–56°N (Nord-/Mitteleuropa) · 3.00 px/NM',
  },
};

export const DEFAULT_FLIGHT_CHART = FLIGHT_CHART_PRESETS.tpc_500k;

export const MIN_CALIBRATED_PX_PER_NM = 0.5;
export const MAX_CALIBRATED_PX_PER_NM = 300;

export function parseChartCalibration(raw?: string): ChartCalibrationMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    const cal = parsed?.chartCalibration;
    if (!cal || typeof cal !== 'object') return null;
    const pxPerNm = Number(cal.pxPerNm);
    const referenceWidth = Number(cal.referenceWidth);
    if (
      !Number.isFinite(pxPerNm) ||
      pxPerNm < MIN_CALIBRATED_PX_PER_NM ||
      pxPerNm > MAX_CALIBRATED_PX_PER_NM ||
      !Number.isFinite(referenceWidth) ||
      referenceWidth < 50
    ) {
      return null;
    }
    return {
      pxPerNm: Math.round(pxPerNm * 100) / 100,
      referenceWidth,
      presetKey: cal.presetKey === 'tpc_500k' || cal.presetKey === 'onc_e2_1m' ? cal.presetKey : undefined,
      label: typeof cal.label === 'string' ? cal.label : undefined,
      calibratedAt: typeof cal.calibratedAt === 'number' ? cal.calibratedAt : undefined,
    };
  } catch {
    return null;
  }
}

export function serializeChartCalibration(meta: ChartCalibrationMeta): string {
  return JSON.stringify({
    chartCalibration: {
      pxPerNm: Math.round(meta.pxPerNm * 100) / 100,
      referenceWidth: Math.round(meta.referenceWidth * 10) / 10,
      ...(meta.presetKey ? { presetKey: meta.presetKey } : {}),
      ...(meta.label ? { label: meta.label } : {}),
      calibratedAt: meta.calibratedAt ?? Date.now(),
    },
  });
}

/**
 * Computes calibrated px/NM from two reference points clicked on the map and their known
 * nautical-mile distance (e.g., 1° latitude = 60 NM, or endpoints of the chart's NM scale bar).
 */
export function computePxPerNmFromTwoPoints(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  realDistanceNm: number
): number | null {
  if (!Number.isFinite(realDistanceNm) || realDistanceNm <= 0) return null;
  const distPx = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (!Number.isFinite(distPx) || distPx < 5) return null;
  const raw = distPx / realDistanceNm;
  if (raw < MIN_CALIBRATED_PX_PER_NM || raw > MAX_CALIBRATED_PX_PER_NM) return null;
  return Math.round(raw * 100) / 100;
}

export type WaypointSymbolType = 'auto' | 'cp' | 'ip' | 'tgt';

export interface FlightRouteLegDogHouse {
  legLabel?: string;
  heading?: string;
  distance?: string;
  ete?: string;
  altitude?: string;
  esa?: string;
  fuel?: string;
  speed?: string;
  groundSpeedKt?: number; // Optional per-leg Groundspeed override in kt (otherwise IP->TGT = 540 kt, else route GS)
  upright?: boolean; // false/undefined = in Flugrichtung (trueTrackDeg), true = gerade gerichtet (0°)
}

export interface FlightRouteData {
  groundSpeedKt: FlightGroundSpeed;
  pxPerNm: number;
  tickMode: 'cumulative' | 'per_leg';
  showHalfMinuteTicks: boolean;
  showLegLabels: boolean;
  routeName: string;
  legDogHouses?: Record<string, FlightRouteLegDogHouse>;
  waypointTypes?: Record<string, WaypointSymbolType>;
  waypointLabels?: Record<string, string>;
}

export const DEFAULT_FLIGHT_ROUTE: FlightRouteData = {
  groundSpeedKt: 480,
  pxPerNm: DEFAULT_FLIGHT_CHART.pxPerNm,
  tickMode: 'cumulative',
  showHalfMinuteTicks: true,
  showLegLabels: true,
  routeName: 'Low-Level Route',
  legDogHouses: {},
  waypointTypes: {},
  waypointLabels: {},
};

export function normalizeGroundSpeed(speed: unknown): FlightGroundSpeed {
  const n = Number(speed);
  if ((FLIGHT_GROUNDSPEEDS as readonly number[]).includes(n)) {
    return n as FlightGroundSpeed;
  }
  return DEFAULT_FLIGHT_ROUTE.groundSpeedKt;
}

export function parseFlightRouteData(raw?: string): FlightRouteData {
  if (!raw) return { ...DEFAULT_FLIGHT_ROUTE, legDogHouses: {}, waypointTypes: {}, waypointLabels: {} };
  try {
    const parsed = JSON.parse(raw);
    const pxPerNm = Number(parsed.pxPerNm);
    const rawLegs =
      parsed.legDogHouses && typeof parsed.legDogHouses === 'object' && !Array.isArray(parsed.legDogHouses)
        ? parsed.legDogHouses
        : {};
    const legDogHouses: Record<string, FlightRouteLegDogHouse> = {};
    for (const [k, v] of Object.entries(rawLegs)) {
      if (v && typeof v === 'object') {
        const entry = v as Record<string, unknown>;
        legDogHouses[k] = {
          ...(typeof entry.legLabel === 'string' ? { legLabel: entry.legLabel } : {}),
          ...(typeof entry.heading === 'string' ? { heading: entry.heading } : {}),
          ...(typeof entry.distance === 'string' ? { distance: entry.distance } : {}),
          ...(typeof entry.ete === 'string' ? { ete: entry.ete } : {}),
          ...(typeof entry.altitude === 'string' ? { altitude: entry.altitude } : {}),
          ...(typeof entry.esa === 'string' ? { esa: entry.esa } : {}),
          ...(typeof entry.fuel === 'string' ? { fuel: entry.fuel } : {}),
          ...(typeof entry.speed === 'string' ? { speed: entry.speed } : {}),
          ...(typeof entry.groundSpeedKt === 'number' && Number.isFinite(entry.groundSpeedKt) && entry.groundSpeedKt >= 100 && entry.groundSpeedKt <= 1200
            ? { groundSpeedKt: Math.round(entry.groundSpeedKt) }
            : {}),
          ...(typeof entry.upright === 'boolean' ? { upright: entry.upright } : {}),
        };
      }
    }
    const rawWps =
      parsed.waypointTypes && typeof parsed.waypointTypes === 'object' && !Array.isArray(parsed.waypointTypes)
        ? parsed.waypointTypes
        : {};
    const waypointTypes: Record<string, WaypointSymbolType> = {};
    for (const [k, v] of Object.entries(rawWps)) {
      if (v === 'cp' || v === 'ip' || v === 'tgt' || v === 'auto') {
        waypointTypes[k] = v;
      }
    }
    const rawLabels =
      parsed.waypointLabels && typeof parsed.waypointLabels === 'object' && !Array.isArray(parsed.waypointLabels)
        ? parsed.waypointLabels
        : {};
    const waypointLabels: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawLabels)) {
      if (typeof v === 'string' && v.trim()) {
        waypointLabels[k] = v.trim().slice(0, 24);
      }
    }
    return {
      groundSpeedKt: normalizeGroundSpeed(parsed.groundSpeedKt),
      pxPerNm:
        Number.isFinite(pxPerNm) && pxPerNm >= MIN_CALIBRATED_PX_PER_NM && pxPerNm <= MAX_CALIBRATED_PX_PER_NM
          ? pxPerNm
          : DEFAULT_FLIGHT_CHART.pxPerNm,
      tickMode: parsed.tickMode === 'per_leg' ? 'per_leg' : 'cumulative',
      showHalfMinuteTicks: parsed.showHalfMinuteTicks !== undefined ? Boolean(parsed.showHalfMinuteTicks) : true,
      showLegLabels: parsed.showLegLabels !== undefined ? Boolean(parsed.showLegLabels) : true,
      routeName: typeof parsed.routeName === 'string' && parsed.routeName.trim() ? parsed.routeName : DEFAULT_FLIGHT_ROUTE.routeName,
      legDogHouses,
      waypointTypes,
      waypointLabels,
    };
  } catch {
    return { ...DEFAULT_FLIGHT_ROUTE, legDogHouses: {}, waypointTypes: {}, waypointLabels: {} };
  }
}

export function getWaypointType(data: FlightRouteData, wpIndex: number): WaypointSymbolType {
  return data.waypointTypes?.[String(wpIndex)] || 'auto';
}

export function getDefaultWaypointLabel(data: FlightRouteData, wpIndex: number): string {
  const t = getWaypointType(data, wpIndex);
  if (t === 'ip') return 'IP';
  if (t === 'tgt') return 'TGT';
  if (wpIndex === 0) return 'SP';
  return `CP ${wpIndex + 1}`;
}

export function getWaypointDisplayLabel(data: FlightRouteData, wpIndex: number): string {
  const custom = data.waypointLabels?.[String(wpIndex)]?.trim();
  if (custom) return custom;
  return getDefaultWaypointLabel(data, wpIndex);
}

export function setWaypointLabel(
  data: FlightRouteData,
  wpIndex: number,
  label: string
): FlightRouteData {
  const nextLabels: Record<string, string> = { ...(data.waypointLabels || {}) };
  const cleaned = label.trim().slice(0, 24);
  if (!cleaned) {
    delete nextLabels[String(wpIndex)];
  } else {
    nextLabels[String(wpIndex)] = cleaned;
  }
  return {
    ...data,
    waypointLabels: nextLabels,
  };
}

export function setWaypointType(
  data: FlightRouteData,
  wpIndex: number,
  type: WaypointSymbolType
): FlightRouteData {
  const nextWps: Record<string, WaypointSymbolType> = { ...(data.waypointTypes || {}) };
  if (type === 'auto') {
    delete nextWps[String(wpIndex)];
  } else {
    nextWps[String(wpIndex)] = type;
  }
  return {
    ...data,
    waypointTypes: nextWps,
  };
}

/**
 * Returns the tactical orientation angle (degrees clockwise from North) for a waypoint symbol
 * (e.g. TGT triangle apex pointing along incoming attack heading, IP square aligned to track).
 */
export function getWaypointSymbolAngle(legs: ComputedFlightLeg[], wpIndex: number): number {
  if (legs.length === 0) return 0;
  // Prefer incoming leg direction (e.g. IP -> TGT attack heading); fallback to outgoing leg for index 0.
  const incoming = legs[wpIndex - 1];
  if (incoming) return incoming.trueTrackDeg;
  const outgoing = legs[wpIndex];
  if (outgoing) return outgoing.trueTrackDeg;
  return legs[legs.length - 1].trueTrackDeg;
}

export const IP_TO_TARGET_DEFAULT_GS = 540 as const;

export type LegSpeedSource = 'custom' | 'ip_to_tgt' | 'route';

/**
 * Returns true when the given leg directly connects an IP (Initial Point) to a TGT (Target).
 */
export function isIpToTargetLeg(data: FlightRouteData, legIndex: number): boolean {
  return getWaypointType(data, legIndex) === 'ip' && getWaypointType(data, legIndex + 1) === 'tgt';
}

/**
 * Resolves the active Groundspeed (kt) for a specific leg:
 * 1) Explicit per-leg override (`legDogHouses[legIndex].groundSpeedKt`), if set
 * 2) Automatic 540 kt attack speed on IP -> TGT legs
 * 3) Base route groundspeed (`data.groundSpeedKt`)
 */
export function getLegGroundSpeedInfo(
  data: FlightRouteData,
  legIndex: number
): { groundSpeedKt: number; source: LegSpeedSource } {
  const customGs = data.legDogHouses?.[String(legIndex)]?.groundSpeedKt;
  if (typeof customGs === 'number' && Number.isFinite(customGs) && customGs >= 100 && customGs <= 1200) {
    return { groundSpeedKt: Math.round(customGs), source: 'custom' };
  }
  if (isIpToTargetLeg(data, legIndex)) {
    return { groundSpeedKt: IP_TO_TARGET_DEFAULT_GS, source: 'ip_to_tgt' };
  }
  return { groundSpeedKt: data.groundSpeedKt, source: 'route' };
}

/**
 * Sets or clears (null) a per-leg groundspeed override (kt).
 * Also clears any stale manual `speed` display string so the Dog House reflects the updated groundspeed.
 */
export function setLegGroundSpeed(
  data: FlightRouteData,
  legIndex: number,
  groundSpeedKt: number | null
): FlightRouteData {
  const key = String(legIndex);
  const existing = { ...(data.legDogHouses?.[key] || {}) };
  delete existing.speed;
  if (groundSpeedKt === null || !Number.isFinite(groundSpeedKt)) {
    delete existing.groundSpeedKt;
  } else {
    existing.groundSpeedKt = Math.max(100, Math.min(1200, Math.round(groundSpeedKt)));
  }
  return {
    ...data,
    legDogHouses: {
      ...(data.legDogHouses || {}),
      [key]: existing,
    },
  };
}

export function getNmPerMinute(groundSpeedKt: number): number {
  return groundSpeedKt / 60;
}

export function formatFlightTime(totalSeconds: number): string {
  const rounded = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface RoutePoint {
  x: number;
  y: number;
}

export interface ComputedFlightLeg {
  index: number;
  start: RoutePoint;
  end: RoutePoint;
  midpoint: RoutePoint;
  lengthPx: number;
  distanceNm: number;
  trueTrackDeg: number;
  groundSpeedKt: number;
  speedSource: LegSpeedSource;
  nmPerMinute: number;
  pxPerMinute: number;
  timeSec: number;
  cumulativeTimeSec: number;
  unitDx: number;
  unitDy: number;
  normalX: number;
  normalY: number;
}

export interface ComputedTimeTick {
  x: number;
  y: number;
  nx: number;
  ny: number;
  timeSec: number;
  minuteNumber: number;
  isHalfMinute: boolean;
  isFiveMinute: boolean;
  label: string;
  legIndex: number;
}

export interface ComputedFlightRoute {
  legs: ComputedFlightLeg[];
  ticks: ComputedTimeTick[];
  totalDistanceNm: number;
  totalTimeSec: number;
  nmPerMinute: number;
  pxPerMinute: number;
}

export function computeFlightRouteGeometry(
  origin: RoutePoint,
  relativePoints: RoutePoint[],
  data: FlightRouteData
): ComputedFlightRoute {
  const pxPerNm = Math.max(MIN_CALIBRATED_PX_PER_NM, data.pxPerNm || DEFAULT_FLIGHT_CHART.pxPerNm);
  const nmPerMinute = getNmPerMinute(data.groundSpeedKt);
  const pxPerMinute = nmPerMinute * pxPerNm;

  const legs: ComputedFlightLeg[] = [];
  const ticks: ComputedTimeTick[] = [];

  if (!relativePoints || relativePoints.length < 2) {
    return {
      legs,
      ticks,
      totalDistanceNm: 0,
      totalTimeSec: 0,
      nmPerMinute,
      pxPerMinute,
    };
  }

  const stepSec = data.showHalfMinuteTicks ? 30 : 60;
  let cumulativeSec = 0;
  let totalDistanceNm = 0;

  for (let i = 0; i < relativePoints.length - 1; i++) {
    const start = {
      x: origin.x + relativePoints[i].x,
      y: origin.y + relativePoints[i].y,
    };
    const end = {
      x: origin.x + relativePoints[i + 1].x,
      y: origin.y + relativePoints[i + 1].y,
    };
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthPx = Math.hypot(dx, dy);
    if (lengthPx < 1) continue;

    const legIndex = legs.length;
    const { groundSpeedKt: legGs, source: speedSource } = getLegGroundSpeedInfo(data, legIndex);
    const legNmPerMin = getNmPerMinute(legGs);
    const legPxPerMin = legNmPerMin * pxPerNm;
    const legPxPerSec = legPxPerMin / 60;

    const unitDx = dx / lengthPx;
    const unitDy = dy / lengthPx;
    // Perpendicular unit vector pointing to the right of travel direction
    const normalX = -unitDy;
    const normalY = unitDx;

    const distanceNm = lengthPx / pxPerNm;
    const timeSec = lengthPx / legPxPerSec;
    // Aviation compass bearing: 0° = North (-Y), 90° = East (+X)
    const rawDeg = (Math.atan2(dx, -dy) * 180) / Math.PI;
    const trueTrackDeg = normalizeHeading(rawDeg);

    const legStartSec = cumulativeSec;
    cumulativeSec += timeSec;
    totalDistanceNm += distanceNm;

    legs.push({
      index: legIndex,
      start,
      end,
      midpoint: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
      lengthPx,
      distanceNm: Math.round(distanceNm * 10) / 10,
      trueTrackDeg,
      groundSpeedKt: legGs,
      speedSource,
      nmPerMinute: legNmPerMin,
      pxPerMinute: legPxPerMin,
      timeSec,
      cumulativeTimeSec: cumulativeSec,
      unitDx,
      unitDy,
      normalX,
      normalY,
    });

    const spanStartSec = data.tickMode === 'cumulative' ? legStartSec : 0;
    const spanEndSec = data.tickMode === 'cumulative' ? cumulativeSec : timeSec;

    // First tick strictly after spanStartSec (avoid placing a tick right on top of start waypoint)
    const firstTickIndex = Math.floor(spanStartSec / stepSec) + 1;
    const lastTickIndex = Math.floor((spanEndSec - 0.5) / stepSec);

    for (let k = firstTickIndex; k <= lastTickIndex; k++) {
      const tickTimeSec = k * stepSec;
      const offsetSecIntoLeg = tickTimeSec - spanStartSec;
      const distPxAlongLeg = offsetSecIntoLeg * legPxPerSec;
      if (distPxAlongLeg <= 2 || distPxAlongLeg >= lengthPx - 2) continue;

      const isHalfMinute = tickTimeSec % 60 !== 0;
      const minuteNumber = tickTimeSec / 60;
      const isFiveMinute = !isHalfMinute && Math.round(minuteNumber) % 5 === 0;
      const label = isHalfMinute ? '' : `${Math.round(minuteNumber)}'`;

      ticks.push({
        x: start.x + unitDx * distPxAlongLeg,
        y: start.y + unitDy * distPxAlongLeg,
        nx: normalX,
        ny: normalY,
        timeSec: tickTimeSec,
        minuteNumber,
        isHalfMinute,
        isFiveMinute,
        label,
        legIndex,
      });
    }
  }

  return {
    legs,
    ticks,
    totalDistanceNm: Math.round(totalDistanceNm * 10) / 10,
    totalTimeSec: cumulativeSec,
    nmPerMinute,
    pxPerMinute,
  };
}

export interface ChartCandidateElement {
  id: string;
  type: string;
  imageUrl?: string;
  width?: number;
  text?: string;
  zIndex?: number;
  isLocked?: boolean;
  updatedAt?: number;
}

/**
 * Finds the active flight chart background image on the board.
 * Prefers the canonical background slot ('flight_bg_map'), then any calibrated/locked/low-zIndex map image.
 */
export function getActiveFlightChart<T extends ChartCandidateElement>(
  elements: Record<string, T>
): T | null {
  const canonical = elements[DEFAULT_FLIGHT_CHART.id];
  if (canonical && canonical.type === 'image') return canonical;

  const images = Object.values(elements).filter((el) => el.type === 'image');
  if (images.length === 0) return null;

  const presetUrls = new Set(Object.values(FLIGHT_CHART_PRESETS).map((p) => p.url));

  const calibrated = images
    .filter((el) => parseChartCalibration(el.text) !== null)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (calibrated.length > 0) return calibrated[0];

  const lockedOrBg = images
    .filter((el) => el.isLocked || (el.zIndex ?? 0) <= -50 || (el.imageUrl && presetUrls.has(el.imageUrl)))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  if (lockedOrBg.length > 0) return lockedOrBg[0];

  return null;
}

/**
 * Resolves the calibrated pxPerNm for the active chart on the canvas:
 * 1) Explicit custom calibration stored in chartEl.text (scaled if chart was resized)
 * 2) Matching built-in preset (TPC 1:500,000 or ONC E-2 1:1,000,000, scaled if resized)
 * 3) Fallback to DEFAULT_FLIGHT_CHART.pxPerNm
 */
export function getCalibratedPxPerNm(
  elements: Record<string, ChartCandidateElement>
): number {
  const chartEl = getActiveFlightChart(elements);
  if (chartEl) {
    const currentWidth = chartEl.width ? Math.abs(chartEl.width) : 0;
    const customCal = parseChartCalibration(chartEl.text);
    if (customCal) {
      if (currentWidth > 50 && customCal.referenceWidth > 50) {
        const scaled = (currentWidth / customCal.referenceWidth) * customCal.pxPerNm;
        return Math.round(scaled * 100) / 100;
      }
      return customCal.pxPerNm;
    }

    const matchedPreset = Object.values(FLIGHT_CHART_PRESETS).find(
      (p) => chartEl.imageUrl && p.url === chartEl.imageUrl
    );
    if (matchedPreset) {
      if (currentWidth > 50) {
        const scaled = (currentWidth / matchedPreset.width) * matchedPreset.pxPerNm;
        return Math.round(scaled * 100) / 100;
      }
      return matchedPreset.pxPerNm;
    }
  }
  return DEFAULT_FLIGHT_CHART.pxPerNm;
}

export interface ResolvedLegDogHouse extends DogHouseData {
  legIndex: number;
  groundSpeedKt: number;
  speedSource: LegSpeedSource;
  upright: boolean;
  rotationDeg: number;
  anchorX: number;
  anchorY: number;
  width: number;
  height: number;
}

export const LEG_DOGHOUSE_SIZE = { width: 126, height: 116 } as const;

/**
 * Resolves a route leg's Dog House display fields, position beside the leg (opposite side of tickmarks),
 * and rotation: pointing in flight direction (trueTrackDeg) by default, or 0° upright when straightened.
 */
export function resolveLegDogHouse(
  leg: ComputedFlightLeg,
  routeData: FlightRouteData
): ResolvedLegDogHouse {
  const override = routeData.legDogHouses?.[String(leg.index)] || {};
  const fromLabel = getWaypointDisplayLabel(routeData, leg.index);
  const toLabel = getWaypointDisplayLabel(routeData, leg.index + 1);
  const defaultLegLabel = `${fromLabel} → ${toLabel}`;
  const defaultHeading = `${formatHeading3(leg.trueTrackDeg)}T`;
  const defaultDistance = `${leg.distanceNm.toFixed(1)} NM`;
  const defaultEte = formatFlightTime(leg.timeSec);
  const defaultSpeed = `${leg.groundSpeedKt} KT`;

  const upright = Boolean(override.upright);
  // Dog House roof peak points North (0°) at rest, so rotating clockwise by trueTrackDeg aligns the roof in Flugrichtung.
  const rotationDeg = upright ? 0 : leg.trueTrackDeg;

  // Offset on the -normal side (opposite of minute tick labels) so the Dog House stays clear of course line and ticks.
  const clearance = 84;
  const anchorX = leg.midpoint.x - leg.normalX * clearance;
  const anchorY = leg.midpoint.y - leg.normalY * clearance;

  return {
    legIndex: leg.index,
    groundSpeedKt: leg.groundSpeedKt,
    speedSource: leg.speedSource,
    legLabel: override.legLabel !== undefined ? override.legLabel : defaultLegLabel,
    heading: override.heading !== undefined ? override.heading : defaultHeading,
    distance: override.distance !== undefined ? override.distance : defaultDistance,
    ete: override.ete !== undefined ? override.ete : defaultEte,
    altitude: override.altitude !== undefined ? override.altitude : '500 AGL',
    esa: override.esa !== undefined ? override.esa : '2400 MSL',
    fuel: override.fuel !== undefined ? override.fuel : '3800#',
    speed: override.speed !== undefined ? override.speed : defaultSpeed,
    upright,
    rotationDeg,
    anchorX,
    anchorY,
    width: LEG_DOGHOUSE_SIZE.width,
    height: LEG_DOGHOUSE_SIZE.height,
  };
}

export function updateLegDogHouse(
  data: FlightRouteData,
  legIndex: number,
  patch: Partial<FlightRouteLegDogHouse>
): FlightRouteData {
  const key = String(legIndex);
  const existing = data.legDogHouses?.[key] || {};
  return {
    ...data,
    legDogHouses: {
      ...(data.legDogHouses || {}),
      [key]: {
        ...existing,
        ...patch,
      },
    },
  };
}

export function toggleLegDogHouseUpright(
  data: FlightRouteData,
  legIndex: number,
  forceUpright?: boolean
): FlightRouteData {
  const key = String(legIndex);
  const existing = data.legDogHouses?.[key] || {};
  const nextUpright = forceUpright !== undefined ? forceUpright : !existing.upright;
  return updateLegDogHouse(data, legIndex, { upright: nextUpright });
}

export function setAllLegDogHousesUpright(
  data: FlightRouteData,
  legCount: number,
  upright: boolean
): FlightRouteData {
  const nextMap: Record<string, FlightRouteLegDogHouse> = { ...(data.legDogHouses || {}) };
  for (let i = 0; i < legCount; i++) {
    const key = String(i);
    nextMap[key] = { ...(nextMap[key] || {}), upright };
  }
  return {
    ...data,
    legDogHouses: nextMap,
  };
}

export interface FlightRouteCandidate {
  id: string;
  type: string;
  x: number;
  y: number;
  points?: RoutePoint[];
  text?: string;
  updatedAt?: number;
}

/**
 * Finds the best target flight_route on the board to connect a newly placed IP/TGT waypoint to:
 * 1) Currently drawn flight_route (activeDrawingId)
 * 2) Currently selected flight_route (selectedElementId)
 * 3) Most recently updated flight_route on the canvas
 */
export function findTargetFlightRoute<T extends FlightRouteCandidate>(
  elements: Record<string, T>,
  activeDrawingId: string | null,
  selectedElementId: string | null
): T | null {
  if (activeDrawingId) {
    const active = elements[activeDrawingId];
    if (active && active.type === 'flight_route' && active.points && active.points.length > 0) {
      return active;
    }
  }
  if (selectedElementId) {
    const selected = elements[selectedElementId];
    if (selected && selected.type === 'flight_route' && selected.points && selected.points.length > 0) {
      return selected;
    }
  }
  const routes = Object.values(elements)
    .filter((el) => el.type === 'flight_route' && el.points && el.points.length > 0)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return routes[0] || null;
}

/**
 * Finds the closest committed waypoint on a flight route within `maxRadiusPx` of `targetAbsPoint`.
 */
export function findNearestWaypointIndex(
  origin: RoutePoint,
  points: RoutePoint[],
  targetAbsPoint: RoutePoint,
  maxRadiusPx = 28,
  committedCount?: number
): number | null {
  const limit = committedCount !== undefined ? Math.min(committedCount, points.length) : points.length;
  let bestIdx: number | null = null;
  let bestDist = maxRadiusPx;

  for (let i = 0; i < limit; i++) {
    const wpAbsX = origin.x + points[i].x;
    const wpAbsY = origin.y + points[i].y;
    const dist = Math.hypot(targetAbsPoint.x - wpAbsX, targetAbsPoint.y - wpAbsY);
    if (dist <= bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export interface ConnectWaypointParams {
  origin: RoutePoint;
  points: RoutePoint[];
  data: FlightRouteData;
  targetAbsPoint: RoutePoint;
  role: 'ip' | 'tgt';
  snapRadiusPx?: number;
  isActivelyDrawing?: boolean;
}

export interface ConnectWaypointResult {
  points: RoutePoint[];
  data: FlightRouteData;
  waypointIndex: number;
  action: 'converted' | 'appended';
  shouldFinishDrawing: boolean;
}

/**
 * Connects an IP (square) or TGT (triangle) placement to an existing or actively drawn flight route:
 * - If placed within `snapRadiusPx` of an existing committed waypoint, converts that waypoint to `role`
 *   without introducing a zero-length duplicate leg.
 * - Otherwise appends a new connected leg from the last committed waypoint to `targetAbsPoint` so
 *   course line, cumulative time tickmarks, 540 kt IP->TGT attack speed, and Dog Houses continue seamlessly.
 */
export function connectWaypointToFlightRoute({
  origin,
  points,
  data,
  targetAbsPoint,
  role,
  snapRadiusPx = 28,
  isActivelyDrawing = false,
}: ConnectWaypointParams): ConnectWaypointResult {
  const relPos: RoutePoint = {
    x: targetAbsPoint.x - origin.x,
    y: targetAbsPoint.y - origin.y,
  };

  // While actively drawing a route, the last entry in `points` is the live cursor rubber-band preview.
  const committedCount = isActivelyDrawing && points.length >= 2 ? points.length - 1 : points.length;

  const snapIdx = findNearestWaypointIndex(origin, points, targetAbsPoint, snapRadiusPx, committedCount);
  if (snapIdx !== null) {
    const nextData = setWaypointType(data, snapIdx, role);
    if (isActivelyDrawing && role === 'tgt') {
      return {
        points: points.slice(0, committedCount),
        data: nextData,
        waypointIndex: snapIdx,
        action: 'converted',
        shouldFinishDrawing: true,
      };
    }
    return {
      points: [...points],
      data: nextData,
      waypointIndex: snapIdx,
      action: 'converted',
      shouldFinishDrawing: false,
    };
  }

  const committed = points.slice(0, committedCount);
  const newWaypointIdx = committed.length;
  const nextData = setWaypointType(data, newWaypointIdx, role);

  if (isActivelyDrawing) {
    if (role === 'tgt') {
      // Commit TGT as final endpoint and cleanly end active rubber-band drawing
      return {
        points: [...committed, relPos],
        data: nextData,
        waypointIndex: newWaypointIdx,
        action: 'appended',
        shouldFinishDrawing: true,
      };
    }
    // Commit IP and keep live rubber-band tip ready for the IP -> TGT attack leg
    return {
      points: [...committed, relPos, relPos],
      data: nextData,
      waypointIndex: newWaypointIdx,
      action: 'appended',
      shouldFinishDrawing: false,
    };
  }

  return {
    points: [...committed, relPos],
    data: nextData,
    waypointIndex: newWaypointIdx,
    action: 'appended',
    shouldFinishDrawing: false,
  };
}

function normalizeOriginAndPoints(
  origin: RoutePoint,
  points: RoutePoint[]
): { origin: RoutePoint; points: RoutePoint[] } {
  if (points.length === 0) return { origin, points: [] };
  const first = points[0];
  if (first.x === 0 && first.y === 0) {
    return { origin: { ...origin }, points: points.map((p) => ({ ...p })) };
  }
  return {
    origin: { x: origin.x + first.x, y: origin.y + first.y },
    points: points.map((p) => ({ x: p.x - first.x, y: p.y - first.y })),
  };
}

/**
 * Moves a single waypoint (`wpIndex`) to `targetAbsPoint` on the canvas, re-normalizing
 * `origin` if waypoint 0 moves so `points[0]` stays `{ x: 0, y: 0 }`.
 */
export function moveWaypointOnFlightRoute(
  origin: RoutePoint,
  points: RoutePoint[],
  wpIndex: number,
  targetAbsPoint: RoutePoint
): { origin: RoutePoint; points: RoutePoint[] } {
  if (wpIndex < 0 || wpIndex >= points.length) {
    return { origin: { ...origin }, points: points.map((p) => ({ ...p })) };
  }
  const nextPoints = points.map((p, idx) =>
    idx === wpIndex
      ? { x: targetAbsPoint.x - origin.x, y: targetAbsPoint.y - origin.y }
      : { ...p }
  );
  return normalizeOriginAndPoints(origin, nextPoints);
}

/**
 * Deletes a single waypoint (`wpIndex`) from a flight route (requires at least 3 points so a valid leg remains).
 * Cleanly shifts `waypointTypes`, `waypointLabels`, and `legDogHouses` for subsequent indices and preserves
 * tactical pilot notes (`altitude`, `esa`, `fuel`, `upright`) on the newly merged leg.
 */
export function deleteWaypointFromFlightRoute(
  origin: RoutePoint,
  points: RoutePoint[],
  data: FlightRouteData,
  wpIndex: number
): { origin: RoutePoint; points: RoutePoint[]; data: FlightRouteData } | null {
  if (points.length <= 2 || wpIndex < 0 || wpIndex >= points.length) {
    return null;
  }

  const rawPoints = points.filter((_, idx) => idx !== wpIndex);
  const normalized = normalizeOriginAndPoints(origin, rawPoints);

  const nextTypes: Record<string, WaypointSymbolType> = {};
  for (const [k, v] of Object.entries(data.waypointTypes || {})) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || idx === wpIndex) continue;
    nextTypes[String(idx > wpIndex ? idx - 1 : idx)] = v;
  }

  const nextLabels: Record<string, string> = {};
  for (const [k, v] of Object.entries(data.waypointLabels || {})) {
    const idx = Number(k);
    if (!Number.isInteger(idx) || idx === wpIndex) continue;
    nextLabels[String(idx > wpIndex ? idx - 1 : idx)] = v;
  }

  const nextLegs: Record<string, FlightRouteLegDogHouse> = {};
  const oldLegCount = points.length - 1;
  for (let oldLeg = 0; oldLeg < oldLegCount; oldLeg++) {
    const existing = data.legDogHouses?.[String(oldLeg)];
    if (!existing) continue;

    if (wpIndex === 0) {
      if (oldLeg === 0) continue;
      nextLegs[String(oldLeg - 1)] = { ...existing };
    } else if (wpIndex === points.length - 1) {
      if (oldLeg === oldLegCount - 1) continue;
      nextLegs[String(oldLeg)] = { ...existing };
    } else {
      if (oldLeg < wpIndex - 1) {
        nextLegs[String(oldLeg)] = { ...existing };
      } else if (oldLeg === wpIndex - 1) {
        // Merged leg: preserve pilot notes (altitude/esa/fuel/upright) while letting geometry recompute heading/dist/ete/label
        const preserved: FlightRouteLegDogHouse = {};
        if (existing.altitude !== undefined) preserved.altitude = existing.altitude;
        if (existing.esa !== undefined) preserved.esa = existing.esa;
        if (existing.fuel !== undefined) preserved.fuel = existing.fuel;
        if (existing.upright !== undefined) preserved.upright = existing.upright;
        if (Object.keys(preserved).length > 0) {
          nextLegs[String(oldLeg)] = preserved;
        }
      } else if (oldLeg === wpIndex) {
        continue;
      } else {
        nextLegs[String(oldLeg - 1)] = { ...existing };
      }
    }
  }

  return {
    origin: normalized.origin,
    points: normalized.points,
    data: {
      ...data,
      waypointTypes: nextTypes,
      waypointLabels: nextLabels,
      legDogHouses: nextLegs,
    },
  };
}

/**
 * Inserts a new waypoint along `legIndex` (defaulting to the leg's midpoint), cleanly shifting
 * subsequent `waypointTypes`, `waypointLabels`, and `legDogHouses` indices.
 */
export function insertWaypointOnFlightRoute(
  origin: RoutePoint,
  points: RoutePoint[],
  data: FlightRouteData,
  legIndex: number,
  insertAbsPoint?: RoutePoint
): { origin: RoutePoint; points: RoutePoint[]; data: FlightRouteData; insertedIndex: number } | null {
  if (legIndex < 0 || legIndex >= points.length - 1) return null;

  const p1 = points[legIndex];
  const p2 = points[legIndex + 1];
  const relInsert: RoutePoint = insertAbsPoint
    ? { x: insertAbsPoint.x - origin.x, y: insertAbsPoint.y - origin.y }
    : { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

  const insertedIndex = legIndex + 1;
  const nextPoints = [
    ...points.slice(0, insertedIndex),
    relInsert,
    ...points.slice(insertedIndex),
  ];

  const nextTypes: Record<string, WaypointSymbolType> = {};
  for (const [k, v] of Object.entries(data.waypointTypes || {})) {
    const idx = Number(k);
    if (!Number.isInteger(idx)) continue;
    nextTypes[String(idx >= insertedIndex ? idx + 1 : idx)] = v;
  }

  const nextLabels: Record<string, string> = {};
  for (const [k, v] of Object.entries(data.waypointLabels || {})) {
    const idx = Number(k);
    if (!Number.isInteger(idx)) continue;
    nextLabels[String(idx >= insertedIndex ? idx + 1 : idx)] = v;
  }

  const nextLegs: Record<string, FlightRouteLegDogHouse> = {};
  for (const [k, v] of Object.entries(data.legDogHouses || {})) {
    const idx = Number(k);
    if (!Number.isInteger(idx)) continue;
    if (idx < legIndex) {
      nextLegs[String(idx)] = { ...v };
    } else if (idx === legIndex) {
      // Preserve pilot notes on first half of split leg without stale geometry fields
      const preserved: FlightRouteLegDogHouse = {};
      if (v.altitude !== undefined) preserved.altitude = v.altitude;
      if (v.esa !== undefined) preserved.esa = v.esa;
      if (v.fuel !== undefined) preserved.fuel = v.fuel;
      if (v.upright !== undefined) preserved.upright = v.upright;
      if (Object.keys(preserved).length > 0) {
        nextLegs[String(idx)] = preserved;
      }
    } else {
      nextLegs[String(idx + 1)] = { ...v };
    }
  }

  return {
    origin: { ...origin },
    points: nextPoints,
    data: {
      ...data,
      waypointTypes: nextTypes,
      waypointLabels: nextLabels,
      legDogHouses: nextLegs,
    },
    insertedIndex,
  };
}




