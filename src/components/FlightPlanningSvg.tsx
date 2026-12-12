import React from 'react';
import { WhiteboardElement } from '../types.js';
import {
  parseDogHouseData,
  parseNavRulerData,
  parseFlightLogData,
  parseFlightRouteData,
  computeNavCourses,
  computeFlightLogTotals,
  computeFlightRouteGeometry,
  resolveLegDogHouse,
  getWaypointType,
  getWaypointDisplayLabel,
  getWaypointSymbolAngle,
  getNmPerMinute,
  formatHeading3,
  formatFlightTime,
} from '../lib/flightPlanning.js';

interface SvgElProps {
  el: WhiteboardElement;
}

function polarPoint(cx: number, cy: number, r: number, compassDeg: number) {
  const rad = (compassDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.sin(rad),
    y: cy - r * Math.cos(rad),
  };
}

function describeCompassArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const p1 = polarPoint(cx, cy, r, startDeg);
  const p2 = polarPoint(cx, cy, r, endDeg);
  let delta = endDeg - startDeg;
  // Normalize shortest or directional sweep
  while (delta > 360) delta -= 360;
  while (delta < -360) delta += 360;
  const sweepFlag = delta >= 0 ? 1 : 0;
  const largeArcFlag = Math.abs(delta) > 180 ? 1 : 0;
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} ${sweepFlag} ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
}

function getArcArrowPoints(
  cx: number,
  cy: number,
  r: number,
  endDeg: number,
  clockwise: boolean
): string {
  const tip = polarPoint(cx, cy, r, endDeg);
  // Tangent along circle at endDeg
  const tangentDeg = clockwise ? endDeg + 90 : endDeg - 90;
  const rad = (tangentDeg * Math.PI) / 180;
  const len = 7;
  const spread = 0.45;
  // Backwards along tangent
  const bx1 = tip.x - len * Math.sin(rad - spread);
  const by1 = tip.y + len * Math.cos(rad - spread);
  const bx2 = tip.x - len * Math.sin(rad + spread);
  const by2 = tip.y + len * Math.cos(rad + spread);
  return `${tip.x.toFixed(1)},${tip.y.toFixed(1)} ${bx1.toFixed(1)},${by1.toFixed(1)} ${bx2.toFixed(1)},${by2.toFixed(1)}`;
}

function getLineArrowPoints(x1: number, y1: number, x2: number, y2: number, len = 12): string {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const x3 = x2 - len * Math.cos(angle - Math.PI / 6);
  const y3 = y2 - len * Math.sin(angle - Math.PI / 6);
  const x4 = x2 - len * Math.cos(angle + Math.PI / 6);
  const y4 = y2 - len * Math.sin(angle + Math.PI / 6);
  return `${x2.toFixed(1)},${y2.toFixed(1)} ${x3.toFixed(1)},${y3.toFixed(1)} ${x4.toFixed(1)},${y4.toFixed(1)}`;
}

export const DogHouseSvg: React.FC<SvgElProps> = ({ el }) => {
  const w = Math.max(120, Math.abs(el.width || 190));
  const h = Math.max(120, Math.abs(el.height || 190));
  const x = (el.width || 0) < 0 ? el.x + (el.width || 0) : el.x;
  const y = (el.height || 0) < 0 ? el.y + (el.height || 0) : el.y;

  const data = parseDogHouseData(el.text);
  const stroke = el.color && el.color !== 'transparent' ? el.color : '#1E293B';
  const fill = el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'rgba(255, 255, 255, 0.94)';
  const sw = Math.max(1.5, el.strokeWidth || 2);

  const roofBaseY = y + h * 0.36;
  const rowHeight = (h * 0.64) / 3;
  const midX = x + w / 2;

  const polyPoints = `${midX},${y} ${x + w},${roofBaseY} ${x + w},${y + h} ${x},${y + h} ${x},${roofBaseY}`;

  return (
    <g filter="drop-shadow(0px 4px 8px rgba(15, 23, 42, 0.14))">
      <polygon
        points={polyPoints}
        fill={fill}
        stroke={stroke}
        strokeWidth={sw}
        strokeLinejoin="round"
      />
      {/* Horizontal dividers */}
      <line x1={x} y1={roofBaseY} x2={x + w} y2={roofBaseY} stroke={stroke} strokeWidth={sw} />
      <line
        x1={x}
        y1={roofBaseY + rowHeight}
        x2={x + w}
        y2={roofBaseY + rowHeight}
        stroke={stroke}
        strokeWidth={Math.max(1, sw * 0.7)}
      />
      <line
        x1={x}
        y1={roofBaseY + rowHeight * 2}
        x2={x + w}
        y2={roofBaseY + rowHeight * 2}
        stroke={stroke}
        strokeWidth={Math.max(1, sw * 0.7)}
      />
      {/* Vertical center divider for body */}
      <line
        x1={midX}
        y1={roofBaseY}
        x2={midX}
        y2={y + h}
        stroke={stroke}
        strokeWidth={Math.max(1, sw * 0.7)}
      />

      {/* Roof text: Leg label + Course/Heading */}
      <foreignObject x={x + w * 0.18} y={y + h * 0.08} width={w * 0.64} height={h * 0.27} className="pointer-events-none">
        <div className="w-full h-full flex flex-col items-center justify-end pb-1 text-center font-sans select-none">
          <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700 leading-none truncate max-w-full">
            {data.legLabel}
          </span>
          <span className="text-sm font-black text-slate-950 leading-tight mt-0.5 truncate max-w-full">
            {data.heading}
          </span>
        </div>
      </foreignObject>

      {/* Row 1: DIST | ETE */}
      <foreignObject x={x + 2} y={roofBaseY + 1} width={w / 2 - 4} height={rowHeight - 2} className="pointer-events-none">
        <div className="w-full h-full flex flex-col items-center justify-center text-center font-sans select-none px-1">
          <span className="text-[8px] font-bold uppercase tracking-wider text-slate-400 leading-none">DIST</span>
          <span className="text-[11px] font-extrabold text-slate-900 leading-tight truncate max-w-full">{data.distance}</span>
        </div>
      </foreignObject>
      <foreignObject x={midX + 2} y={roofBaseY + 1} width={w / 2 - 4} height={rowHeight - 2} className="pointer-events-none">
        <div className="w-full h-full flex flex-col items-center justify-center text-center font-sans select-none px-1">
          <span className="text-[8px] font-bold uppercase tracking-wider text-slate-400 leading-none">ETE</span>
          <span className="text-[11px] font-extrabold text-slate-900 leading-tight truncate max-w-full">{data.ete}</span>
        </div>
      </foreignObject>

      {/* Row 2: ALT | ESA */}
      <foreignObject x={x + 2} y={roofBaseY + rowHeight + 1} width={w / 2 - 4} height={rowHeight - 2} className="pointer-events-none">
        <div className="w-full h-full flex flex-col items-center justify-center text-center font-sans select-none px-1">
          <span className="text-[8px] font-bold uppercase tracking-wider text-slate-400 leading-none">ALT / MEA</span>
          <span className="text-[11px] font-extrabold text-slate-900 leading-tight truncate max-w-full">{data.altitude}</span>
        </div>
      </foreignObject>
      <foreignObject x={midX + 2} y={roofBaseY + rowHeight + 1} width={w / 2 - 4} height={rowHeight - 2} className="pointer-events-none">
        <div className="w-full h-full flex flex-col items-center justify-center text-center font-sans select-none px-1">
          <span className="text-[8px] font-bold uppercase tracking-wider text-rose-500 leading-none">ESA</span>
          <span className="text-[11px] font-extrabold text-rose-700 leading-tight truncate max-w-full">{data.esa}</span>
        </div>
      </foreignObject>

      {/* Row 3: EFR (Fuel) | TAS */}
      <foreignObject x={x + 2} y={roofBaseY + rowHeight * 2 + 1} width={w / 2 - 4} height={rowHeight - 2} className="pointer-events-none">
        <div className="w-full h-full flex flex-col items-center justify-center text-center font-sans select-none px-1">
          <span className="text-[8px] font-bold uppercase tracking-wider text-emerald-600 leading-none">EFR / FUEL</span>
          <span className="text-[11px] font-extrabold text-emerald-800 leading-tight truncate max-w-full">{data.fuel}</span>
        </div>
      </foreignObject>
      <foreignObject x={midX + 2} y={roofBaseY + rowHeight * 2 + 1} width={w / 2 - 4} height={rowHeight - 2} className="pointer-events-none">
        <div className="w-full h-full flex flex-col items-center justify-center text-center font-sans select-none px-1">
          <span className="text-[8px] font-bold uppercase tracking-wider text-slate-400 leading-none">TAS</span>
          <span className="text-[11px] font-extrabold text-slate-900 leading-tight truncate max-w-full">{data.speed}</span>
        </div>
      </foreignObject>
    </g>
  );
};

export const NavRulerSvg: React.FC<SvgElProps> = ({ el }) => {
  const w = Math.max(260, Math.abs(el.width || 520));
  const h = Math.max(200, Math.abs(el.height || 370));
  const x = (el.width || 0) < 0 ? el.x + (el.width || 0) : el.x;
  const y = (el.height || 0) < 0 ? el.y + (el.height || 0) : el.y;

  const data = parseNavRulerData(el.text);
  const courses = computeNavCourses(data);

  const cx = x + w * 0.44;
  const cy = y + h * 0.56;
  const scale = Math.min(w / 520, h / 370);
  const axisLen = 135 * scale;
  const tailLen = 95 * scale;

  const mnDeg = data.variation; // Offset from rwN (0)
  const cnDeg = data.variation + data.deviation;
  const ttDeg = data.trueTrack;
  const thDeg = ttDeg + data.wca;

  // North lines (rwN, mwN, KN)
  const rwnTip = polarPoint(cx, cy, axisLen, 0);
  const rwnTail = polarPoint(cx, cy, tailLen, 180);

  const mwnTip = polarPoint(cx, cy, axisLen * 0.94, mnDeg);
  const mwnTail = polarPoint(cx, cy, tailLen * 1.15, mnDeg + 180);

  const knTip = polarPoint(cx, cy, axisLen * 0.88, cnDeg);
  const knTail = polarPoint(cx, cy, tailLen * 1.15, cnDeg + 180);

  // Track line (Kurslinie / Kurs über Grund)
  const trackSpanF = 215 * scale;
  const trackSpanB = 145 * scale;
  const trackEnd = polarPoint(cx, cy, trackSpanF, ttDeg);
  const trackStart = polarPoint(cx, cy, trackSpanB, ttDeg + 180);

  // Heading line (Steuerkurslinie) offset slightly perpendicular so jet & track stay legible
  const hdgForward = 200 * scale;
  const hdgBack = 145 * scale;
  const hdgOrigin = { x: cx, y: cy + 16 * scale };
  const hdgStart = polarPoint(hdgOrigin.x, hdgOrigin.y, hdgBack, thDeg + 180);
  const hdgEnd = polarPoint(hdgOrigin.x, hdgOrigin.y, hdgForward, thDeg);

  // Fighter jet silhouette along Steuerkurslinie
  const jetPos = polarPoint(hdgOrigin.x, hdgOrigin.y, -78 * scale, thDeg);
  const jetRotate = thDeg - 90;

  // Wind vector (blows FROM windDir -> towards windDir + 180)
  const windCenter = { x: x + w * 0.82, y: y + h * 0.78 };
  const windToDeg = data.windDir + 180;

  if (data.mode === 'protractor') {
    const compassR = Math.min(w, h) * 0.38;
    const ticks = Array.from({ length: 72 }, (_, i) => i * 5);

    return (
      <g>
        {/* Transparent tactical map protractor */}
        <circle
          cx={cx}
          cy={cy}
          r={compassR}
          fill="rgba(255, 255, 255, 0.14)"
          stroke="#1E293B"
          strokeWidth="1.5"
        />
        <circle
          cx={cx}
          cy={cy}
          r={compassR * 0.72}
          fill="none"
          stroke="#64748B"
          strokeWidth="0.8"
          strokeDasharray="3,3"
        />
        {ticks.map((deg) => {
          const isMajor = deg % 30 === 0;
          const isMed = deg % 10 === 0;
          const inner = compassR * (isMajor ? 0.86 : isMed ? 0.91 : 0.95);
          const pIn = polarPoint(cx, cy, inner, deg);
          const pOut = polarPoint(cx, cy, compassR, deg);
          const lblPos = polarPoint(cx, cy, compassR * 1.11, deg);
          return (
            <g key={deg}>
              <line
                x1={pIn.x}
                y1={pIn.y}
                x2={pOut.x}
                y2={pOut.y}
                stroke={deg === 0 ? '#0F172A' : '#334155'}
                strokeWidth={isMajor ? 1.5 : 0.75}
              />
              {isMajor && (
                <text
                  x={lblPos.x}
                  y={lblPos.y + 3}
                  textAnchor="middle"
                  fontSize={Math.max(8, 9 * scale)}
                  fontWeight="800"
                  fill="#0F172A"
                  fontFamily="sans-serif"
                  className="select-none"
                >
                  {deg === 0 ? 'N' : String(deg).padStart(3, '0')}
                </text>
              )}
            </g>
          );
        })}

        {/* Ruler straight edge extending along True Track */}
        <g transform={`rotate(${ttDeg - 90}, ${cx}, ${cy})`}>
          <rect
            x={cx - trackSpanB * 0.85}
            y={cy - 12 * scale}
            width={(trackSpanB * 0.85 + trackSpanF * 0.95)}
            height={24 * scale}
            rx={4}
            fill="rgba(254, 249, 195, 0.25)"
            stroke="#0F172A"
            strokeWidth="1.2"
          />
          {Array.from({ length: 13 }, (_, idx) => {
            const tx = cx - trackSpanB * 0.7 + idx * (26 * scale);
            return (
              <line
                key={idx}
                x1={tx}
                y1={cy - 12 * scale}
                x2={tx}
                y2={cy - (idx % 2 === 0 ? 4 : 7) * scale}
                stroke="#0F172A"
                strokeWidth="1"
              />
            );
          })}
        </g>

        {/* North, Variation & Track/Heading vectors */}
        <line x1={cx} y1={cy} x2={rwnTip.x} y2={rwnTip.y} stroke="#0F172A" strokeWidth="1.8" />
        <line x1={cx} y1={cy} x2={mwnTip.x} y2={mwnTip.y} stroke="#DC2626" strokeWidth="1.8" strokeDasharray="4,2" />
        <line x1={trackStart.x} y1={trackStart.y} x2={trackEnd.x} y2={trackEnd.y} stroke="#0F172A" strokeWidth="2" />
        <line x1={cx} y1={cy} x2={hdgEnd.x} y2={hdgEnd.y} stroke="#2563EB" strokeWidth="2.5" />
        <polygon points={getLineArrowPoints(cx, cy, hdgEnd.x, hdgEnd.y, 10)} fill="#2563EB" />
        <circle cx={cx} cy={cy} r="3.5" fill="#2563EB" stroke="white" strokeWidth="1.2" />

        {/* Live tactical readout badge */}
        <foreignObject x={x + 6} y={y + 6} width={Math.min(w - 12, 230)} height={46} className="pointer-events-none">
          <div className="bg-slate-900/90 text-white rounded-lg px-2 py-1 text-[9px] font-mono leading-tight shadow-md flex items-center justify-between gap-2 select-none">
            <span>TT:{formatHeading3(courses.tt)}</span>
            <span className="text-sky-300">TH:{formatHeading3(courses.th)}</span>
            <span className="text-rose-300">MH:{formatHeading3(courses.mh)}</span>
            <span className="text-emerald-300">CH:{formatHeading3(courses.ch)}</span>
          </div>
        </foreignObject>
      </g>
    );
  }

  // Full Lesson Diagram Mode (matching grafik.png)
  const rVar = 82 * scale;
  const rDev = 65 * scale;
  const rTT = 104 * scale;
  const rTH = 92 * scale;
  const rMH = 68 * scale;
  const rCH = 48 * scale;
  const rWCA = 148 * scale;

  const varMid = polarPoint(cx, cy, rVar + 13 * scale, mnDeg / 2);
  const devMid = polarPoint(cx, cy, rDev + 12 * scale, (mnDeg + cnDeg) / 2);
  const ttMid = polarPoint(cx, cy, rTT + 12 * scale, ttDeg * 0.55);
  const thMid = polarPoint(cx, cy, rTH - 9 * scale, thDeg * 0.5);
  const mhMid = polarPoint(cx, cy, rMH - 9 * scale, (mnDeg + thDeg) * 0.5);
  const chMid = polarPoint(cx, cy, rCH - 8 * scale, (cnDeg + thDeg) * 0.5);
  const wcaMid = polarPoint(cx, cy, rWCA + 14 * scale, (ttDeg + thDeg) * 0.5);

  const trackLabelPt = polarPoint(cx, cy, 42 * scale, ttDeg);
  const trackLabelAngle = ttDeg - 90;
  const hdgLabelPt = polarPoint(hdgOrigin.x, hdgOrigin.y, 128 * scale, thDeg);

  return (
    <g>
      {/* Crisp white lesson frame */}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill={el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'rgba(255, 255, 255, 0.96)'}
        stroke={el.color && el.color !== 'transparent' ? el.color : '#64748B'}
        strokeWidth="1.5"
        rx="6"
        filter="drop-shadow(0px 4px 10px rgba(15, 23, 42, 0.08))"
      />

      {/* Top live course readout strip */}
      <foreignObject x={x + 8} y={y + 6} width={w - 16} height={24} className="pointer-events-none">
        <div className="flex items-center justify-between text-[9px] font-bold font-mono text-slate-600 px-1 select-none">
          <span>rwK/TT: <strong className="text-slate-900">{formatHeading3(courses.tt)}</strong></span>
          <span>rwSK/TH: <strong className="text-blue-700">{formatHeading3(courses.th)}</strong></span>
          <span>mwSK/MH: <strong className="text-red-600">{formatHeading3(courses.mh)}</strong></span>
          <span>KK/CH: <strong className="text-emerald-700">{formatHeading3(courses.ch)}</strong></span>
          <span className="text-indigo-700">WCA: {data.wca >= 0 ? `+${data.wca}°` : `${data.wca}°`}</span>
        </div>
      </foreignObject>

      {/* rwN / TN (Black vertical True North axis) */}
      <line x1={rwnTail.x} y1={rwnTail.y} x2={rwnTip.x} y2={rwnTip.y} stroke="#0F172A" strokeWidth={2.5 * scale} />
      <polygon points={getLineArrowPoints(cx, cy, rwnTip.x, rwnTip.y, 11 * scale)} fill="#0F172A" />
      <text
        x={rwnTip.x}
        y={rwnTip.y - 12 * scale}
        textAnchor="middle"
        fontSize={Math.max(10, 15 * scale)}
        fontWeight="800"
        fill="#0F172A"
        fontFamily="sans-serif"
        className="select-none"
      >
        rwN / TN
      </text>

      {/* mwN / MN (Red Magnetic North axis) */}
      <line x1={mwnTail.x} y1={mwnTail.y} x2={mwnTip.x} y2={mwnTip.y} stroke="#DC2626" strokeWidth={2.2 * scale} />
      <polygon points={getLineArrowPoints(cx, cy, mwnTip.x, mwnTip.y, 10 * scale)} fill="#DC2626" />
      <text
        x={mwnTip.x - 10 * scale}
        y={mwnTip.y - 8 * scale}
        textAnchor="end"
        fontSize={Math.max(9, 12 * scale)}
        fontWeight="700"
        fill="#DC2626"
        fontFamily="sans-serif"
        className="select-none"
      >
        mwN / MN
      </text>

      {/* KN / CN (Green Compass North axis) */}
      <line x1={knTail.x} y1={knTail.y} x2={knTip.x} y2={knTip.y} stroke="#65A30D" strokeWidth={1.8 * scale} />
      <polygon points={getLineArrowPoints(cx, cy, knTip.x, knTip.y, 9 * scale)} fill="#65A30D" />
      <text
        x={knTip.x - 10 * scale}
        y={knTip.y - 4 * scale}
        textAnchor="end"
        fontSize={Math.max(9, 12 * scale)}
        fontWeight="700"
        fill="#16A34A"
        fontFamily="sans-serif"
        className="select-none"
      >
        KN / CN
      </text>

      {/* Kurslinie / Kurs über Grund */}
      <line x1={trackStart.x} y1={trackStart.y} x2={trackEnd.x} y2={trackEnd.y} stroke="#334155" strokeWidth={1.1 * scale} />
      <circle cx={trackStart.x} cy={trackStart.y} r={3.5 * scale} fill="white" stroke="#334155" strokeWidth="1.2" />
      <circle cx={trackEnd.x} cy={trackEnd.y} r={3.5 * scale} fill="white" stroke="#334155" strokeWidth="1.2" />
      <text
        x={trackLabelPt.x}
        y={trackLabelPt.y - 5 * scale}
        textAnchor="middle"
        transform={`rotate(${trackLabelAngle}, ${trackLabelPt.x}, ${trackLabelPt.y - 5 * scale})`}
        fontSize={Math.max(8, 10.5 * scale)}
        fontWeight="600"
        fill="#0F172A"
        fontFamily="sans-serif"
        className="select-none"
      >
        Kurslinie / Kurs über Grund
      </text>

      {/* Angle Arcs (optional toggle) */}
      {data.showArcs && (
        <g>
          {/* Var / OM arc */}
          {Math.abs(data.variation) > 1 && (
            <>
              <path
                d={describeCompassArc(cx, cy, rVar, 0, mnDeg)}
                fill="none"
                stroke="#DC2626"
                strokeWidth={1.8 * scale}
              />
              <polygon points={getArcArrowPoints(cx, cy, rVar, mnDeg, data.variation >= 0)} fill="#DC2626" />
              <text
                x={varMid.x}
                y={varMid.y}
                textAnchor="middle"
                fontSize={Math.max(8, 10 * scale)}
                fontWeight="700"
                fill="#DC2626"
                fontFamily="sans-serif"
                className="select-none"
              >
                Var / OM ({data.variation > 0 ? `+${data.variation}` : data.variation}°)
              </text>
            </>
          )}

          {/* Dev arc */}
          {Math.abs(data.deviation) > 1 && (
            <>
              <path
                d={describeCompassArc(cx, cy, rDev, mnDeg, cnDeg)}
                fill="none"
                stroke="#65A30D"
                strokeWidth={1.6 * scale}
              />
              <polygon points={getArcArrowPoints(cx, cy, rDev, cnDeg, data.deviation >= 0)} fill="#65A30D" />
              <text
                x={devMid.x - 4 * scale}
                y={devMid.y}
                textAnchor="end"
                fontSize={Math.max(8, 10 * scale)}
                fontWeight="700"
                fill="#16A34A"
                fontFamily="sans-serif"
                className="select-none"
              >
                Dev ({data.deviation > 0 ? `+${data.deviation}` : data.deviation}°)
              </text>
            </>
          )}

          {/* rwK / TT arc (from 0 to ttDeg) */}
          <path
            d={describeCompassArc(cx, cy, rTT, 0, ttDeg)}
            fill="none"
            stroke="#0F172A"
            strokeWidth={1.5 * scale}
          />
          <polygon points={getArcArrowPoints(cx, cy, rTT, ttDeg, ttDeg >= 0)} fill="#0F172A" />
          <text
            x={ttMid.x}
            y={ttMid.y}
            textAnchor="middle"
            fontSize={Math.max(9, 11.5 * scale)}
            fontStyle="italic"
            fontWeight="700"
            fill="#0F172A"
            fontFamily="sans-serif"
            className="select-none"
          >
            rwK / TT
          </text>

          {/* rwSK / TH arc (from 0 to thDeg) */}
          <path
            d={describeCompassArc(cx, cy, rTH, 0, thDeg)}
            fill="none"
            stroke="#3B82F6"
            strokeWidth={1.8 * scale}
          />
          <polygon points={getArcArrowPoints(cx, cy, rTH, thDeg, thDeg >= 0)} fill="#3B82F6" />
          <text
            x={thMid.x}
            y={thMid.y}
            textAnchor="middle"
            fontSize={Math.max(8, 10 * scale)}
            fontWeight="700"
            fill="#1D4ED8"
            fontFamily="sans-serif"
            className="select-none"
          >
            rwSK / TH
          </text>

          {/* mwSK / MH arc (from mnDeg to thDeg) */}
          <path
            d={describeCompassArc(cx, cy, rMH, mnDeg, thDeg)}
            fill="none"
            stroke="#DC2626"
            strokeWidth={1.7 * scale}
          />
          <polygon points={getArcArrowPoints(cx, cy, rMH, thDeg, thDeg >= mnDeg)} fill="#DC2626" />
          <text
            x={mhMid.x}
            y={mhMid.y}
            textAnchor="middle"
            fontSize={Math.max(8, 10 * scale)}
            fontWeight="700"
            fill="#DC2626"
            fontFamily="sans-serif"
            className="select-none"
          >
            mwSK / MH
          </text>

          {/* KK / CH arc (from cnDeg to thDeg) */}
          <path
            d={describeCompassArc(cx, cy, rCH, cnDeg, thDeg)}
            fill="none"
            stroke="#65A30D"
            strokeWidth={1.7 * scale}
          />
          <polygon points={getArcArrowPoints(cx, cy, rCH, thDeg, thDeg >= cnDeg)} fill="#65A30D" />
          <text
            x={chMid.x}
            y={chMid.y}
            textAnchor="middle"
            fontSize={Math.max(8, 9.5 * scale)}
            fontWeight="700"
            fill="#16A34A"
            fontFamily="sans-serif"
            className="select-none"
          >
            KK / CH
          </text>

          {/* Luvwinkel / WCA arc (between ttDeg and thDeg) */}
          {Math.abs(data.wca) > 1 && (
            <>
              <path
                d={describeCompassArc(cx, cy, rWCA, ttDeg, thDeg)}
                fill="none"
                stroke="#4F46E5"
                strokeWidth={2 * scale}
              />
              <polygon points={getArcArrowPoints(cx, cy, rWCA, thDeg, data.wca >= 0)} fill="#4F46E5" />
              <text
                x={wcaMid.x + 8 * scale}
                y={wcaMid.y}
                textAnchor="start"
                fontSize={Math.max(8, 10 * scale)}
                fontWeight="700"
                fill="#1E3A8A"
                fontFamily="sans-serif"
                className="select-none"
              >
                Luvwinkel / WCA
              </text>
            </>
          )}
        </g>
      )}

      {/* Steuerkurslinie (Thick blue heading arrow) */}
      <line
        x1={hdgStart.x}
        y1={hdgStart.y}
        x2={hdgEnd.x}
        y2={hdgEnd.y}
        stroke="#2563EB"
        strokeWidth={3.2 * scale}
        strokeLinecap="round"
      />
      <polygon points={getLineArrowPoints(hdgStart.x, hdgStart.y, hdgEnd.x, hdgEnd.y, 14 * scale)} fill="#2563EB" />
      <text
        x={hdgLabelPt.x}
        y={hdgLabelPt.y + 16 * scale}
        textAnchor="middle"
        fontSize={Math.max(9, 11.5 * scale)}
        fontWeight="700"
        fill="#1D4ED8"
        fontFamily="sans-serif"
        className="select-none"
      >
        Steuerkurslinie
      </text>

      {/* Fighter Jet Silhouette along Steuerkurslinie */}
      <g transform={`translate(${jetPos.x}, ${jetPos.y}) rotate(${jetRotate}) scale(${scale * 0.9})`}>
        <path
          d="M 28 0 L 14 -3 L 4 -3 L -8 -20 L -14 -20 L -7 -4 L -20 -4 L -26 -11 L -30 -11 L -26 0 L -30 11 L -26 11 L -20 4 L -7 4 L -14 20 L -8 20 L 4 3 L 14 3 Z"
          fill="#0F172A"
        />
      </g>

      {/* Wind Double Chevron Vector */}
      <g transform={`translate(${windCenter.x}, ${windCenter.y}) rotate(${windToDeg}) scale(${scale})`}>
        <polygon
          points="0,-24 14,8 5,4 5,20 -5,20 -5,4 -14,8"
          fill="#93C5FD"
          stroke="#1D4ED8"
          strokeWidth="1.5"
        />
        <polygon
          points="0,-10 12,18 4,14 4,28 -4,28 -4,14 -12,18"
          fill="#BFDBFE"
          stroke="#1D4ED8"
          strokeWidth="1.5"
        />
      </g>
      <text
        x={windCenter.x}
        y={windCenter.y + 34 * scale}
        textAnchor="middle"
        fontSize={Math.max(8, 10 * scale)}
        fontWeight="800"
        fill="#1E3A8A"
        fontFamily="sans-serif"
        className="select-none"
      >
        Wind {formatHeading3(data.windDir)}/{data.windSpeed}kt
      </text>
    </g>
  );
};

export const FlightLogSvg: React.FC<SvgElProps> = ({ el }) => {
  const w = Math.max(360, Math.abs(el.width || 580));
  const h = Math.max(220, Math.abs(el.height || 340));
  const x = (el.width || 0) < 0 ? el.x + (el.width || 0) : el.x;
  const y = (el.height || 0) < 0 ? el.y + (el.height || 0) : el.y;

  const log = parseFlightLogData(el.text);
  const totals = computeFlightLogTotals(log);

  return (
    <g filter="drop-shadow(0px 4px 12px rgba(15, 23, 42, 0.10))">
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        fill="white"
        stroke={el.color && el.color !== 'transparent' ? el.color : '#334155'}
        strokeWidth={el.strokeWidth || 1.5}
        rx="6"
      />
      <foreignObject x={x + 8} y={y + 8} width={Math.max(10, w - 16)} height={Math.max(10, h - 16)}>
        <div className="w-full h-full flex flex-col font-serif text-slate-900 select-none overflow-hidden">
          {/* Header Row matching Standard Planning Data */}
          <div className="flex items-center justify-between pb-1.5 border-b border-slate-300 mb-1.5 shrink-0 font-sans">
            <div className="flex items-baseline gap-4">
              <span className="text-xs font-extrabold underline decoration-2 underline-offset-2 text-slate-950">
                {log.title}:
              </span>
              <span className="text-xs font-extrabold text-slate-900">
                Start Fuel: <span className="text-indigo-700 font-mono">{log.startFuel}</span> LBS
              </span>
            </div>
            <span className="text-[9px] font-sans font-bold text-slate-400">
              Doppelklick zum Ausfüllen
            </span>
          </div>

          {/* Grid Table */}
          <div className="flex-1 overflow-auto font-sans">
            <table className="w-full border-collapse text-[10px] border border-slate-800">
              <thead>
                <tr className="bg-slate-100 text-slate-950 font-extrabold border-b border-slate-800">
                  <th className="p-1 text-left border-r border-slate-800">Maneuver</th>
                  <th className="p-1 text-left border-r border-slate-800 w-24">Fuel (LBS)</th>
                  <th className="p-1 text-left border-r border-slate-800 w-20">Dist. (NM)</th>
                  <th className="p-1 text-left w-20">Time (MIN)</th>
                </tr>
              </thead>
              <tbody>
                {log.rows.map((row) => {
                  const isPending = row.fuel.toLowerCase().includes('required');
                  return (
                    <tr key={row.id} className="border-b border-slate-800 leading-tight">
                      <td className="px-1.5 py-0.5 border-r border-slate-800 font-medium text-slate-900">
                        {row.maneuver}
                      </td>
                      <td
                        className={`px-1.5 py-0.5 border-r border-slate-800 font-mono ${
                          isPending ? 'italic text-amber-700 font-semibold bg-amber-50/50' : 'text-slate-900 font-bold'
                        }`}
                      >
                        {row.fuel || '—'}
                      </td>
                      <td className="px-1.5 py-0.5 border-r border-slate-800 font-mono text-slate-900">
                        {row.dist || ''}
                      </td>
                      <td className="px-1.5 py-0.5 font-mono text-slate-900">
                        {row.time || ''}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-900 text-white font-bold">
                  <td className="px-1.5 py-1 border-r border-slate-700">TOTALS:</td>
                  <td className="px-1.5 py-1 border-r border-slate-700 font-mono">
                    <span>{totals.fuelUsed}</span>
                    <span
                      className={`ml-1.5 text-[9px] ${
                        totals.remainingFuel < 0 ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      (Rest: {totals.remainingFuel})
                    </span>
                  </td>
                  <td className="px-1.5 py-1 border-r border-slate-700 font-mono">
                    {totals.totalDist} NM
                  </td>
                  <td className="px-1.5 py-1 font-mono">{totals.totalTime} MIN</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </foreignObject>
    </g>
  );
};

interface FlightRouteSvgProps extends SvgElProps {
  editingLegIndex?: number | null;
  onLegDogHouseDoubleClick?: (legIndex: number, e: React.MouseEvent) => void;
}

export const FlightRouteSvg: React.FC<FlightRouteSvgProps> = ({
  el,
  editingLegIndex = null,
  onLegDogHouseDoubleClick,
}) => {
  const points = el.points || [];
  if (points.length === 0) return null;

  const data = parseFlightRouteData(el.text);
  const geom = computeFlightRouteGeometry({ x: el.x, y: el.y }, points, data);
  const stroke = el.color && el.color !== 'transparent' ? el.color : '#E11D48';
  const sw = Math.max(2.5, el.strokeWidth || 3);

  const pathD = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${(el.x + p.x).toFixed(1)} ${(el.y + p.y).toFixed(1)}`)
    .join(' ');

  const lastLeg = geom.legs[geom.legs.length - 1];
  const lastAbs = {
    x: el.x + points[points.length - 1].x,
    y: el.y + points[points.length - 1].y,
  };

  return (
    <g data-flight-route-gs={data.groundSpeedKt}>
      {/* High-contrast white outer halo for tactical chart legibility */}
      <path
        d={pathD}
        fill="none"
        stroke="rgba(255, 255, 255, 0.9)"
        strokeWidth={sw + 3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Main tactical course line */}
      <path
        d={pathD}
        fill="none"
        stroke={stroke}
        strokeWidth={sw}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Perpendicular Time Tickmarks (1-min major, 5-min accented, 30s half-minute) */}
      {geom.ticks.map((tick, idx) => {
        const halfLen = tick.isHalfMinute ? 5.5 : tick.isFiveMinute ? 14 : 10;
        const x1 = tick.x - tick.nx * halfLen;
        const y1 = tick.y - tick.ny * halfLen;
        const x2 = tick.x + tick.nx * halfLen;
        const y2 = tick.y + tick.ny * halfLen;
        const tickWidth = tick.isHalfMinute ? Math.max(1.5, sw * 0.6) : tick.isFiveMinute ? sw + 1 : sw;

        const labelDist = tick.isFiveMinute ? 24 : 20;
        const lx = tick.x + tick.nx * labelDist;
        const ly = tick.y + tick.ny * labelDist;

        return (
          <g key={`tick_${idx}`}>
            {/* White halo behind tick */}
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="rgba(255, 255, 255, 0.92)"
              strokeWidth={tickWidth + 3}
              strokeLinecap="round"
            />
            {/* Tick bar */}
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={stroke}
              strokeWidth={tickWidth}
              strokeLinecap="round"
            />
            {/* Minute label */}
            {!tick.isHalfMinute && tick.label && (
              <text
                x={lx}
                y={ly + 4}
                textAnchor="middle"
                fontSize={tick.isFiveMinute ? '12' : '11'}
                fontWeight="900"
                fontFamily="ui-monospace, SFMono-Regular, monospace"
                fill="#0F172A"
                stroke="rgba(255, 255, 255, 0.96)"
                strokeWidth="4"
                paintOrder="stroke"
                className="select-none pointer-events-none"
              >
                {tick.label}
              </text>
            )}
          </g>
        );
      })}

      {/* Per-Leg Tactical Dog Houses (oriented in Flugrichtung; double-click to straighten & edit fields) */}
      {data.showLegLabels &&
        geom.legs.map((leg) => {
          const minLegPx = leg.speedSource === 'ip_to_tgt' ? 20 : 35;
          if (leg.lengthPx < minLegPx) return null;
          const dh = resolveLegDogHouse(leg, data);
          const isEditingThisLeg = editingLegIndex === leg.index;
          const x = dh.anchorX - dh.width / 2;
          const y = dh.anchorY - dh.height / 2;
          const w = dh.width;
          const h = dh.height;
          const roofBaseY = y + h * 0.37;
          const rowH = (h * 0.63) / 3;
          const midX = x + w / 2;
          const polyPoints = `${midX},${y} ${x + w},${roofBaseY} ${x + w},${y + h} ${x},${y + h} ${x},${roofBaseY}`;
          const roofFill = dh.upright ? 'rgba(254, 243, 199, 0.96)' : 'rgba(255, 255, 255, 0.96)';

          return (
            <g key={`leg_dh_${leg.index}`}>
              {/* Subtle dashed leader line linking Dog House to its leg midpoint */}
              <line
                x1={leg.midpoint.x}
                y1={leg.midpoint.y}
                x2={dh.anchorX}
                y2={dh.anchorY}
                stroke="rgba(255, 255, 255, 0.85)"
                strokeWidth="3"
                strokeDasharray="4,3"
                className="pointer-events-none"
              />
              <line
                x1={leg.midpoint.x}
                y1={leg.midpoint.y}
                x2={dh.anchorX}
                y2={dh.anchorY}
                stroke={stroke}
                strokeWidth="1.4"
                strokeDasharray="4,3"
                className="pointer-events-none"
              />
              <circle
                cx={leg.midpoint.x}
                cy={leg.midpoint.y}
                r="2.8"
                fill="white"
                stroke={stroke}
                strokeWidth="1.6"
                className="pointer-events-none"
              />

              {/* Hide static SVG house while the crisp HTML inline editor overlay is open on top of this leg */}
              {!isEditingThisLeg && (
                <g
                  data-leg-doghouse={leg.index}
                  data-upright={dh.upright ? 'true' : 'false'}
                  data-rotation={dh.rotationDeg}
                  transform={`rotate(${dh.rotationDeg}, ${dh.anchorX.toFixed(1)}, ${dh.anchorY.toFixed(1)})`}
                  filter="drop-shadow(0px 3px 6px rgba(15, 23, 42, 0.28))"
                  className="cursor-pointer pointer-events-auto select-none"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onLegDogHouseDoubleClick?.(leg.index, e);
                  }}
                >
                  <title>{`${dh.legLabel} (${dh.heading}) — Doppelklick: Gerade richten & Felder beschriften`}</title>

                  {/* Outer white contrast halo for crisp legibility over busy tactical maps */}
                  <polygon
                    points={polyPoints}
                    fill={roofFill}
                    stroke="rgba(255, 255, 255, 0.95)"
                    strokeWidth="4"
                    strokeLinejoin="round"
                  />
                  {/* Main Dog House outline */}
                  <polygon
                    points={polyPoints}
                    fill={roofFill}
                    stroke="#0F172A"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  {/* Roof directional accent band (highlights flight-direction peak) */}
                  <polygon
                    points={`${midX},${y + 1.5} ${x + w - 2},${roofBaseY} ${x + 2},${roofBaseY}`}
                    fill={dh.upright ? 'rgba(254, 243, 199, 0.92)' : 'rgba(248, 250, 252, 0.96)'}
                    stroke={stroke}
                    strokeWidth="1.3"
                    strokeLinejoin="round"
                  />

                  {/* Grid dividers */}
                  <line x1={x} y1={roofBaseY} x2={x + w} y2={roofBaseY} stroke="#0F172A" strokeWidth="1.5" />
                  <line x1={x} y1={roofBaseY + rowH} x2={x + w} y2={roofBaseY + rowH} stroke="#334155" strokeWidth="1" />
                  <line x1={x} y1={roofBaseY + rowH * 2} x2={x + w} y2={roofBaseY + rowH * 2} stroke="#334155" strokeWidth="1" />
                  <line x1={midX} y1={roofBaseY} x2={midX} y2={y + h} stroke="#334155" strokeWidth="1" />

                  {/* Roof: Leg label + Heading */}
                  <text
                    x={midX}
                    y={y + h * 0.21}
                    textAnchor="middle"
                    fontSize="7"
                    fontWeight="800"
                    fontFamily="sans-serif"
                    fill="#B45309"
                  >
                    {dh.legLabel.slice(0, 14)}
                  </text>
                  <text
                    x={midX}
                    y={roofBaseY - 4.5}
                    textAnchor="middle"
                    fontSize="11.5"
                    fontWeight="900"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                    fill="#0F172A"
                  >
                    {dh.heading.slice(0, 10)}
                  </text>

                  {/* Row 1: DIST | ETE */}
                  <text x={x + w * 0.25} y={roofBaseY + 8.5} textAnchor="middle" fontSize="6" fontWeight="800" fontFamily="sans-serif" fill="#64748B">
                    DIST
                  </text>
                  <text x={x + w * 0.25} y={roofBaseY + rowH - 4} textAnchor="middle" fontSize="8.8" fontWeight="900" fontFamily="ui-monospace, SFMono-Regular, monospace" fill="#0F172A">
                    {dh.distance.slice(0, 9)}
                  </text>
                  <text x={x + w * 0.75} y={roofBaseY + 8.5} textAnchor="middle" fontSize="6" fontWeight="800" fontFamily="sans-serif" fill="#64748B">
                    ETE
                  </text>
                  <text x={x + w * 0.75} y={roofBaseY + rowH - 4} textAnchor="middle" fontSize="8.8" fontWeight="900" fontFamily="ui-monospace, SFMono-Regular, monospace" fill="#0F172A">
                    {dh.ete.slice(0, 9)}
                  </text>

                  {/* Row 2: ALT | ESA */}
                  <text x={x + w * 0.25} y={roofBaseY + rowH + 8.5} textAnchor="middle" fontSize="6" fontWeight="800" fontFamily="sans-serif" fill="#64748B">
                    ALT
                  </text>
                  <text x={x + w * 0.25} y={roofBaseY + rowH * 2 - 4} textAnchor="middle" fontSize="8.5" fontWeight="800" fontFamily="ui-monospace, SFMono-Regular, monospace" fill="#0F172A">
                    {dh.altitude.slice(0, 9)}
                  </text>
                  <text x={x + w * 0.75} y={roofBaseY + rowH + 8.5} textAnchor="middle" fontSize="6" fontWeight="800" fontFamily="sans-serif" fill="#E11D48">
                    ESA
                  </text>
                  <text x={x + w * 0.75} y={roofBaseY + rowH * 2 - 4} textAnchor="middle" fontSize="8.5" fontWeight="900" fontFamily="ui-monospace, SFMono-Regular, monospace" fill="#BE123C">
                    {dh.esa.slice(0, 9)}
                  </text>

                  {/* Row 3: EFR | GS */}
                  <text x={x + w * 0.25} y={roofBaseY + rowH * 2 + 8.5} textAnchor="middle" fontSize="6" fontWeight="800" fontFamily="sans-serif" fill="#059669">
                    EFR
                  </text>
                  <text x={x + w * 0.25} y={y + h - 4} textAnchor="middle" fontSize="8.5" fontWeight="900" fontFamily="ui-monospace, SFMono-Regular, monospace" fill="#047857">
                    {dh.fuel.slice(0, 9)}
                  </text>
                  <text
                    x={x + w * 0.75}
                    y={roofBaseY + rowH * 2 + 8.5}
                    textAnchor="middle"
                    fontSize="6"
                    fontWeight="800"
                    fontFamily="sans-serif"
                    fill={dh.speedSource === 'ip_to_tgt' ? '#DC2626' : dh.speedSource === 'custom' ? '#2563EB' : '#64748B'}
                  >
                    {dh.speedSource === 'ip_to_tgt' ? 'GS (IP→TGT)' : 'GS'}
                  </text>
                  <text
                    x={x + w * 0.75}
                    y={y + h - 4}
                    textAnchor="middle"
                    fontSize="8.5"
                    fontWeight={dh.speedSource === 'route' ? '800' : '900'}
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                    fill={dh.speedSource === 'ip_to_tgt' ? '#B91C1C' : dh.speedSource === 'custom' ? '#1D4ED8' : '#0F172A'}
                  >
                    {dh.speed.slice(0, 9)}
                  </text>
                </g>
              )}
            </g>
          );
        })}

      {/* Waypoint Turnpoint Markers (SP, CP circle, IP 4-Eck, TGT 3-Eck in flight direction) */}
      {points.map((p, idx) => {
        const px = el.x + p.x;
        const py = el.y + p.y;
        const isFirst = idx === 0;
        const isLast = idx === points.length - 1;
        const wpType = getWaypointType(data, idx);
        const wpLabel = getWaypointDisplayLabel(data, idx);

        // Hide generic circle on final point (arrowhead is drawn), unless explicitly marked IP or TGT
        if (isLast && points.length > 1 && wpType !== 'ip' && wpType !== 'tgt') return null;

        if (wpType === 'ip') {
          const half = 12;
          const ipAngle = getWaypointSymbolAngle(geom.legs, idx);
          return (
            <g key={`wp_${idx}`} data-route-waypoint={idx} data-wp-type="ip">
              <g transform={`rotate(${ipAngle}, ${px.toFixed(1)}, ${py.toFixed(1)})`}>
                {/* White contrast halo */}
                <rect
                  x={px - half}
                  y={py - half}
                  width={half * 2}
                  height={half * 2}
                  fill="rgba(255, 255, 255, 0.24)"
                  stroke="rgba(255, 255, 255, 0.95)"
                  strokeWidth="5.5"
                  strokeLinejoin="miter"
                />
                {/* Tactical IP 4-Eck (open square) */}
                <rect
                  x={px - half}
                  y={py - half}
                  width={half * 2}
                  height={half * 2}
                  fill="rgba(255, 255, 255, 0.22)"
                  stroke="#0F172A"
                  strokeWidth="2.6"
                  strokeLinejoin="miter"
                />
                <circle cx={px} cy={py} r="2" fill="#0F172A" />
              </g>
              {(() => {
                const badgeW = Math.max(28, wpLabel.length * 7.2 + 12);
                return (
                  <g transform={`translate(${px}, ${py - 20})`} className="select-none pointer-events-none">
                    <rect
                      x={-badgeW / 2}
                      y={-11}
                      width={badgeW}
                      height={16}
                      rx={3}
                      fill="rgba(255, 255, 255, 0.95)"
                      stroke="#0F172A"
                      strokeWidth="1.2"
                    />
                    <text
                      x={0}
                      y={1}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="900"
                      fontFamily="sans-serif"
                      fill="#0F172A"
                    >
                      {wpLabel}
                    </text>
                  </g>
                );
              })()}
            </g>
          );
        }

        if (wpType === 'tgt') {
          // Tactical Target 3-Eck (open triangle) pointing in flight direction (apex at top at 0°)
          const tgtAngle = getWaypointSymbolAngle(geom.legs, idx);
          const triPts = `${px},${(py - 16).toFixed(1)} ${(px + 14).toFixed(1)},${(py + 11).toFixed(1)} ${(px - 14).toFixed(1)},${(py + 11).toFixed(1)}`;
          return (
            <g key={`wp_${idx}`} data-route-waypoint={idx} data-wp-type="tgt">
              <g transform={`rotate(${tgtAngle}, ${px.toFixed(1)}, ${py.toFixed(1)})`}>
                {/* White contrast halo */}
                <polygon
                  points={triPts}
                  fill="rgba(255, 255, 255, 0.22)"
                  stroke="rgba(255, 255, 255, 0.95)"
                  strokeWidth="5.5"
                  strokeLinejoin="miter"
                />
                {/* Tactical TGT 3-Eck (open triangle) */}
                <polygon
                  points={triPts}
                  fill="rgba(255, 255, 255, 0.18)"
                  stroke="#DC2626"
                  strokeWidth="2.8"
                  strokeLinejoin="miter"
                />
                <circle cx={px} cy={py + 1} r="2.2" fill="#DC2626" />
              </g>
              {(() => {
                const badgeW = Math.max(34, wpLabel.length * 7.2 + 12);
                return (
                  <g transform={`translate(${px}, ${py - 22})`} className="select-none pointer-events-none">
                    <rect
                      x={-badgeW / 2}
                      y={-11}
                      width={badgeW}
                      height={16}
                      rx={3}
                      fill="rgba(255, 255, 255, 0.96)"
                      stroke="#DC2626"
                      strokeWidth="1.3"
                    />
                    <text
                      x={0}
                      y={1}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="900"
                      fontFamily="sans-serif"
                      fill="#B91C1C"
                    >
                      {wpLabel}
                    </text>
                  </g>
                );
              })()}
            </g>
          );
        }

        return (
          <g key={`wp_${idx}`} data-route-waypoint={idx} data-wp-type={wpType}>
            <circle
              cx={px}
              cy={py}
              r={isFirst ? 7 : 7.5}
              fill="rgba(255, 255, 255, 0.82)"
              stroke={stroke}
              strokeWidth="2.5"
            />
            {isFirst && <circle cx={px} cy={py} r="2.5" fill={stroke} />}
            <text
              x={px}
              y={py - 12}
              textAnchor="middle"
              fontSize="10.5"
              fontWeight="900"
              fontFamily="sans-serif"
              fill="#0F172A"
              stroke="rgba(255, 255, 255, 0.96)"
              strokeWidth="3.5"
              paintOrder="stroke"
              className="select-none pointer-events-none"
            >
              {wpLabel}
            </text>
          </g>
        );
      })}

      {/* Directional Arrowhead at Final Waypoint (only when endpoint is not an IP/TGT symbol) */}
      {lastLeg && (() => {
        const lastWpType = getWaypointType(data, points.length - 1);
        if (lastWpType === 'ip' || lastWpType === 'tgt') return null;
        return (
          <g>
            <polygon
              points={getLineArrowPoints(lastLeg.start.x, lastLeg.start.y, lastLeg.end.x, lastLeg.end.y, 16)}
              fill="rgba(255, 255, 255, 0.92)"
              stroke="rgba(255, 255, 255, 0.92)"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <polygon
              points={getLineArrowPoints(lastLeg.start.x, lastLeg.start.y, lastLeg.end.x, lastLeg.end.y, 14)}
              fill={stroke}
            />
          </g>
        );
      })()}

      {/* Route Groundspeed & Total Timing Callout at Endpoint */}
      {geom.legs.length > 0 && (() => {
        const distinctSpeeds = Array.from(new Set(geom.legs.map((l) => l.groundSpeedKt)));
        const hasMixedSpeeds = distinctSpeeds.length > 1;
        const speedHeader = hasMixedSpeeds
          ? `GS ${distinctSpeeds.join(' / ')} KT`
          : `GS ${distinctSpeeds[0]} KT (${getNmPerMinute(distinctSpeeds[0]).toFixed(1)} NM/min)`;
        return (
          <g
            transform={`translate(${lastAbs.x + 18}, ${lastAbs.y - 16})`}
            className="select-none pointer-events-none"
          >
            <rect
              x={0}
              y={0}
              width={186}
              height={34}
              rx={8}
              fill="rgba(15, 23, 42, 0.92)"
              stroke={stroke}
              strokeWidth="1.6"
            />
            <text
              x={8}
              y={13}
              fontSize="9.5"
              fontWeight="900"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
              fill="#FDE047"
            >
              {speedHeader}
            </text>
            <text
              x={8}
              y={26}
              fontSize="9.5"
              fontWeight="800"
              fontFamily="ui-monospace, SFMono-Regular, monospace"
              fill="#F8FAFC"
            >
              {geom.totalDistanceNm.toFixed(1)} NM · ETE {formatFlightTime(geom.totalTimeSec)}
            </text>
          </g>
        );
      })()}
    </g>
  );
};

/**
 * Standalone Tactical IP (Initial Point) Marker: Open Square (4-Eck) with high-contrast halo & label.
 */
export const IpMarkerSvg: React.FC<SvgElProps> = ({ el }) => {
  const w = Math.max(36, Math.abs(el.width || 56));
  const h = Math.max(36, Math.abs(el.height || 56));
  const x = (el.width || 0) < 0 ? el.x + (el.width || 0) : el.x;
  const y = (el.height || 0) < 0 ? el.y + (el.height || 0) : el.y;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const side = Math.min(w, h) * 0.64;
  const sx = cx - side / 2;
  const sy = cy - side / 2;
  const stroke = el.color && el.color !== 'transparent' ? el.color : '#0F172A';
  const sw = Math.max(2.5, el.strokeWidth || 3);
  const label = (el.text || 'IP').trim() || 'IP';

  return (
    <g data-tactical-symbol="ip">
      {/* Contrast halo */}
      <rect
        x={sx}
        y={sy}
        width={side}
        height={side}
        fill={el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'rgba(255, 255, 255, 0.22)'}
        stroke="rgba(255, 255, 255, 0.95)"
        strokeWidth={sw + 3.5}
        strokeLinejoin="miter"
      />
      {/* Open 4-Eck Square */}
      <rect
        x={sx}
        y={sy}
        width={side}
        height={side}
        fill={el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'rgba(255, 255, 255, 0.18)'}
        stroke={stroke}
        strokeWidth={sw}
        strokeLinejoin="miter"
      />
      {/* Exact center pin dot */}
      <circle cx={cx} cy={cy} r="2.2" fill={stroke} />
      {/* IP Callout Badge */}
      <g transform={`translate(${cx}, ${sy - 11})`} className="select-none pointer-events-none">
        <rect
          x={-Math.max(16, label.length * 4.5 + 8)}
          y={-11}
          width={Math.max(32, label.length * 9 + 16)}
          height={17}
          rx={3.5}
          fill="rgba(255, 255, 255, 0.96)"
          stroke={stroke}
          strokeWidth="1.3"
        />
        <text
          x={0}
          y={1.5}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="900"
          fontFamily="sans-serif"
          fill={stroke}
        >
          {label}
        </text>
      </g>
    </g>
  );
};

/**
 * Standalone Tactical Target (TGT) Marker: Open Triangle (3-Eck) with high-contrast halo & label.
 * Rotatable via the element's rotation handle to point along the attack heading.
 */
export const TgtMarkerSvg: React.FC<SvgElProps> = ({ el }) => {
  const w = Math.max(40, Math.abs(el.width || 62));
  const h = Math.max(40, Math.abs(el.height || 62));
  const x = (el.width || 0) < 0 ? el.x + (el.width || 0) : el.x;
  const y = (el.height || 0) < 0 ? el.y + (el.height || 0) : el.y;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const r = Math.min(w, h) * 0.42;
  // Equilateral triangle pointing UP (0° = North) so rotating to attack heading points apex into target
  const pTop = `${cx.toFixed(1)},${(cy - r).toFixed(1)}`;
  const pRight = `${(cx + r * 0.88).toFixed(1)},${(cy + r * 0.72).toFixed(1)}`;
  const pLeft = `${(cx - r * 0.88).toFixed(1)},${(cy + r * 0.72).toFixed(1)}`;
  const triPts = `${pTop} ${pRight} ${pLeft}`;
  const stroke = el.color && el.color !== 'transparent' ? el.color : '#DC2626';
  const sw = Math.max(2.5, el.strokeWidth || 3);
  const label = (el.text || 'TGT').trim() || 'TGT';

  return (
    <g data-tactical-symbol="tgt">
      {/* Contrast halo */}
      <polygon
        points={triPts}
        fill={el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'rgba(255, 255, 255, 0.22)'}
        stroke="rgba(255, 255, 255, 0.95)"
        strokeWidth={sw + 3.5}
        strokeLinejoin="miter"
      />
      {/* Open 3-Eck Triangle */}
      <polygon
        points={triPts}
        fill={el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'rgba(255, 255, 255, 0.16)'}
        stroke={stroke}
        strokeWidth={sw}
        strokeLinejoin="miter"
      />
      {/* Exact target center dot */}
      <circle cx={cx} cy={cy + r * 0.12} r="2.4" fill={stroke} />
      {/* TGT Callout Badge */}
      <g transform={`translate(${cx}, ${cy + r * 0.72 + 16})`} className="select-none pointer-events-none">
        <rect
          x={-Math.max(19, label.length * 4.5 + 8)}
          y={-11}
          width={Math.max(38, label.length * 9 + 16)}
          height={17}
          rx={3.5}
          fill="rgba(255, 255, 255, 0.96)"
          stroke={stroke}
          strokeWidth="1.3"
        />
        <text
          x={0}
          y={1.5}
          textAnchor="middle"
          fontSize="10.5"
          fontWeight="900"
          fontFamily="sans-serif"
          fill={stroke}
        >
          {label}
        </text>
      </g>
    </g>
  );
};
