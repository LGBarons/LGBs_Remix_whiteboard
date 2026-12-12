import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLIGHT_GROUNDSPEEDS,
  DEFAULT_FLIGHT_CHART,
  DEFAULT_FLIGHT_ROUTE,
  getNmPerMinute,
  formatFlightTime,
  parseFlightRouteData,
  computeFlightRouteGeometry,
  getCalibratedPxPerNm,
  resolveLegDogHouse,
  updateLegDogHouse,
  toggleLegDogHouseUpright,
  setAllLegDogHousesUpright,
  setWaypointType,
  getWaypointType,
  getWaypointDisplayLabel,
  getWaypointSymbolAngle,
  isIpToTargetLeg,
  getLegGroundSpeedInfo,
  setLegGroundSpeed,
} from './flightPlanning';

test('supports all four required military groundspeeds (420, 450, 480, 540 kt)', () => {
  assert.deepEqual([...FLIGHT_GROUNDSPEEDS], [420, 450, 480, 540]);
  assert.equal(getNmPerMinute(420), 7);
  assert.equal(getNmPerMinute(450), 7.5);
  assert.equal(getNmPerMinute(480), 8);
  assert.equal(getNmPerMinute(540), 9);
});

test('places 1-minute and 30-second time tickmarks accurately for each groundspeed', () => {
  // Using pxPerNm = 10 for crisp exact arithmetic:
  // 420 kt = 7.0 NM/min = 70 px/min -> over 280 px (28 NM) = exactly 4.0 min -> 1', 2', 3' ticks (3 full-min ticks)
  const route420 = computeFlightRouteGeometry(
    { x: 100, y: 100 },
    [{ x: 0, y: 0 }, { x: 280, y: 0 }],
    { ...DEFAULT_FLIGHT_ROUTE, groundSpeedKt: 420, pxPerNm: 10, showHalfMinuteTicks: false }
  );
  assert.equal(route420.totalDistanceNm, 28);
  assert.equal(Math.round(route420.totalTimeSec), 240);
  assert.equal(route420.legs[0].trueTrackDeg, 90);
  assert.deepEqual(
    route420.ticks.map((t) => ({ x: Math.round(t.x), label: t.label })),
    [
      { x: 170, label: "1'" },
      { x: 240, label: "2'" },
      { x: 310, label: "3'" },
    ]
  );

  // At 540 kt = 9.0 NM/min = 90 px/min -> over same 280 px = 3.111 min -> ticks at 90, 180, 270 px
  const route540 = computeFlightRouteGeometry(
    { x: 100, y: 100 },
    [{ x: 0, y: 0 }, { x: 280, y: 0 }],
    { ...DEFAULT_FLIGHT_ROUTE, groundSpeedKt: 540, pxPerNm: 10, showHalfMinuteTicks: false }
  );
  assert.deepEqual(
    route540.ticks.map((t) => Math.round(t.x)),
    [190, 280, 370]
  );

  // Half-minute ticks at 480 kt (80 px/min -> 40 px per 30s) over 170 px (2.125 min)
  const route480Half = computeFlightRouteGeometry(
    { x: 0, y: 0 },
    [{ x: 0, y: 0 }, { x: 170, y: 0 }],
    { ...DEFAULT_FLIGHT_ROUTE, groundSpeedKt: 480, pxPerNm: 10, showHalfMinuteTicks: true }
  );
  assert.deepEqual(
    route480Half.ticks.map((t) => ({ x: Math.round(t.x), half: t.isHalfMinute, label: t.label })),
    [
      { x: 40, half: true, label: '' },
      { x: 80, half: false, label: "1'" },
      { x: 120, half: true, label: '' },
      { x: 160, half: false, label: "2'" },
    ]
  );
});

test('cumulative mode carries elapsed time across turnpoints while per_leg resets', () => {
  // 480 kt, pxPerNm = 10 -> 80 px/min.
  // Leg 1: 120 px East (1.5 min = 90s). Leg 2: 120 px North (1.5 min = 90s). Total = 3.0 min.
  const pts = [{ x: 0, y: 0 }, { x: 120, y: 0 }, { x: 120, y: -120 }];

  const cumulative = computeFlightRouteGeometry(
    { x: 0, y: 0 },
    pts,
    { ...DEFAULT_FLIGHT_ROUTE, groundSpeedKt: 480, pxPerNm: 10, tickMode: 'cumulative', showHalfMinuteTicks: false }
  );
  assert.equal(cumulative.legs[0].trueTrackDeg, 90);
  assert.equal(cumulative.legs[1].trueTrackDeg, 0);
  // Cumulative 1' at (80, 0) on leg 0; 2' at 30s into leg 1 -> (120, -40)
  assert.deepEqual(
    cumulative.ticks.map((t) => ({ x: Math.round(t.x), y: Math.round(t.y), label: t.label, leg: t.legIndex })),
    [
      { x: 80, y: 0, label: "1'", leg: 0 },
      { x: 120, y: -40, label: "2'", leg: 1 },
    ]
  );

  const perLeg = computeFlightRouteGeometry(
    { x: 0, y: 0 },
    pts,
    { ...DEFAULT_FLIGHT_ROUTE, groundSpeedKt: 480, pxPerNm: 10, tickMode: 'per_leg', showHalfMinuteTicks: false }
  );
  // Per-leg 1' at (80, 0) on leg 0; 1' again at 80px into leg 1 -> (120, -80)
  assert.deepEqual(
    perLeg.ticks.map((t) => ({ x: Math.round(t.x), y: Math.round(t.y), label: t.label, leg: t.legIndex })),
    [
      { x: 80, y: 0, label: "1'", leg: 0 },
      { x: 120, y: -80, label: "1'", leg: 1 },
    ]
  );
});

test('formats flight time and calibrates pxPerNm from resized background chart', () => {
  assert.equal(formatFlightTime(0), '00:00');
  assert.equal(formatFlightTime(95), '01:35');
  assert.equal(formatFlightTime(360), '06:00');

  assert.equal(parseFlightRouteData(JSON.stringify({ groundSpeedKt: 450 })).groundSpeedKt, 450);
  assert.equal(parseFlightRouteData(JSON.stringify({ groundSpeedKt: 999 })).groundSpeedKt, 480);

  const calibratedDefault = getCalibratedPxPerNm({});
  assert.equal(calibratedDefault, DEFAULT_FLIGHT_CHART.pxPerNm);

  const calibratedScaled = getCalibratedPxPerNm({
    [DEFAULT_FLIGHT_CHART.id]: {
      id: DEFAULT_FLIGHT_CHART.id,
      type: 'image',
      imageUrl: DEFAULT_FLIGHT_CHART.url,
      width: DEFAULT_FLIGHT_CHART.width * 2,
    },
  });
  assert.equal(calibratedScaled, Math.round(DEFAULT_FLIGHT_CHART.pxPerNm * 2 * 100) / 100);
});

test('orients leg Dog Houses in flight direction, straightens on double-click, and preserves field overrides', () => {
  const pts = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 200 }];
  const baseData = { ...DEFAULT_FLIGHT_ROUTE, groundSpeedKt: 480 as const, pxPerNm: 10 };
  const geom = computeFlightRouteGeometry({ x: 100, y: 100 }, pts, baseData);

  // Leg 0 flies East (090°T), Leg 1 flies South (180°T)
  const dh0 = resolveLegDogHouse(geom.legs[0], baseData);
  const dh1 = resolveLegDogHouse(geom.legs[1], baseData);
  assert.equal(dh0.rotationDeg, 90);
  assert.equal(dh0.upright, false);
  assert.equal(dh0.heading, '090°T');
  assert.equal(dh0.distance, '20.0 NM');
  assert.equal(dh0.ete, '02:30');
  assert.equal(dh1.rotationDeg, 180);

  // Double-click straightens Leg 0 to 0° without affecting Leg 1
  const straightened = toggleLegDogHouseUpright(baseData, 0, true);
  assert.equal(resolveLegDogHouse(geom.legs[0], straightened).rotationDeg, 0);
  assert.equal(resolveLegDogHouse(geom.legs[0], straightened).upright, true);
  assert.equal(resolveLegDogHouse(geom.legs[1], straightened).rotationDeg, 180);

  // Editing ALT / ESA / EFR preserves overrides across JSON round-trip while unedited fields follow GS
  const edited = updateLegDogHouse(straightened, 0, {
    altitude: '300 AGL',
    esa: '3100 MSL',
    fuel: '3200#',
  });
  const roundTripped = parseFlightRouteData(JSON.stringify({ ...edited, groundSpeedKt: 540 }));
  const geom540 = computeFlightRouteGeometry({ x: 100, y: 100 }, pts, roundTripped);
  const dh0After = resolveLegDogHouse(geom540.legs[0], roundTripped);
  assert.equal(dh0After.altitude, '300 AGL');
  assert.equal(dh0After.esa, '3100 MSL');
  assert.equal(dh0After.fuel, '3200#');
  assert.equal(dh0After.speed, '540 KT');
  assert.equal(dh0After.upright, true);

  // Re-align all back to flight direction
  const realigned = setAllLegDogHousesUpright(roundTripped, 2, false);
  assert.equal(resolveLegDogHouse(geom540.legs[0], realigned).rotationDeg, 90);
  assert.equal(resolveLegDogHouse(geom540.legs[1], realigned).rotationDeg, 180);
});

test('assigns IP (square) and TGT (triangle) waypoint symbols, updates leg labels, and aligns TGT to attack track', () => {
  const pts = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 200 }];
  let data: ReturnType<typeof parseFlightRouteData> = { ...DEFAULT_FLIGHT_ROUTE, groundSpeedKt: 480, pxPerNm: 10 };
  data = setWaypointType(data, 1, 'ip');
  data = setWaypointType(data, 2, 'tgt');

  const roundTripped = parseFlightRouteData(JSON.stringify(data));
  assert.equal(getWaypointType(roundTripped, 1), 'ip');
  assert.equal(getWaypointType(roundTripped, 2), 'tgt');
  assert.equal(getWaypointDisplayLabel(roundTripped, 0), 'SP');
  assert.equal(getWaypointDisplayLabel(roundTripped, 1), 'IP');
  assert.equal(getWaypointDisplayLabel(roundTripped, 2), 'TGT');
  assert.equal(getWaypointDisplayLabel(roundTripped, 3), 'CP 4');

  const geom = computeFlightRouteGeometry({ x: 0, y: 0 }, pts, roundTripped);
  assert.equal(resolveLegDogHouse(geom.legs[0], roundTripped).legLabel, 'SP → IP');
  assert.equal(resolveLegDogHouse(geom.legs[1], roundTripped).legLabel, 'IP → TGT');
  assert.equal(resolveLegDogHouse(geom.legs[2], roundTripped).legLabel, 'TGT → CP 4');

  // TGT at wpIndex 2 receives incoming leg 1 heading (090°T East)
  assert.equal(getWaypointSymbolAngle(geom.legs, 2), 90);
  // Last turnpoint at wpIndex 3 receives incoming leg 2 heading (180°T South)
  assert.equal(getWaypointSymbolAngle(geom.legs, 3), 180);
});

test('auto-calculates IP to TGT leg at 540 kt and supports per-leg custom groundspeed overrides', () => {
  // pxPerNm = 10:
  // Leg 0 (SP->IP): 160 px = 16 NM @ 480 kt (8 NM/min) = 2:00 (120s), 1' tick at x=80
  // Leg 1 (IP->TGT): 180 px = 18 NM @ auto 540 kt (9 NM/min) = 2:00 (120s), 3' tick at x=160+90=250
  // Leg 2 (TGT->CP4): 160 px = 16 NM @ 480 kt (8 NM/min) = 2:00 (120s), 5' tick at x=340+80=420
  const pts = [{ x: 0, y: 0 }, { x: 160, y: 0 }, { x: 340, y: 0 }, { x: 500, y: 0 }];
  let data: ReturnType<typeof parseFlightRouteData> = {
    ...DEFAULT_FLIGHT_ROUTE,
    groundSpeedKt: 480,
    pxPerNm: 10,
    showHalfMinuteTicks: false,
    tickMode: 'cumulative',
  };
  data = setWaypointType(data, 1, 'ip');
  data = setWaypointType(data, 2, 'tgt');

  assert.equal(isIpToTargetLeg(data, 0), false);
  assert.equal(isIpToTargetLeg(data, 1), true);
  assert.equal(isIpToTargetLeg(data, 2), false);

  assert.deepEqual(getLegGroundSpeedInfo(data, 0), { groundSpeedKt: 480, source: 'route' });
  assert.deepEqual(getLegGroundSpeedInfo(data, 1), { groundSpeedKt: 540, source: 'ip_to_tgt' });
  assert.deepEqual(getLegGroundSpeedInfo(data, 2), { groundSpeedKt: 480, source: 'route' });

  const geom = computeFlightRouteGeometry({ x: 0, y: 0 }, pts, data);
  assert.equal(geom.legs[0].groundSpeedKt, 480);
  assert.equal(Math.round(geom.legs[0].timeSec), 120);
  assert.equal(geom.legs[1].groundSpeedKt, 540);
  assert.equal(geom.legs[1].speedSource, 'ip_to_tgt');
  assert.equal(Math.round(geom.legs[1].timeSec), 120);
  assert.equal(geom.legs[2].groundSpeedKt, 480);
  assert.equal(Math.round(geom.legs[2].timeSec), 120);
  assert.equal(Math.round(geom.totalTimeSec), 360);

  // Tick 3' sits at 160 + 90 = 250 px (9 NM/min on IP -> TGT leg)
  const tick3 = geom.ticks.find((t) => t.label === "3'");
  assert.ok(tick3);
  assert.equal(tick3.legIndex, 1);
  assert.equal(Math.round(tick3.x), 250);

  // Dog House on IP -> TGT displays 540 KT automatically
  const dhIpTgt = resolveLegDogHouse(geom.legs[1], data);
  assert.equal(dhIpTgt.speed, '540 KT');
  assert.equal(dhIpTgt.ete, '02:00');

  // Override IP -> TGT manually to 450 kt (7.5 NM/min => 18 NM takes 144s = 02:24)
  const overridden = parseFlightRouteData(JSON.stringify(setLegGroundSpeed(data, 1, 450)));
  assert.deepEqual(getLegGroundSpeedInfo(overridden, 1), { groundSpeedKt: 450, source: 'custom' });
  const geom450 = computeFlightRouteGeometry({ x: 0, y: 0 }, pts, overridden);
  assert.equal(Math.round(geom450.legs[1].timeSec), 144);
  assert.equal(resolveLegDogHouse(geom450.legs[1], overridden).speed, '450 KT');
  assert.equal(resolveLegDogHouse(geom450.legs[1], overridden).ete, '02:24');

  // Tick 3' moves to 160 + 75 = 235 px at 450 kt (7.5 NM/min)
  const tick3At450 = geom450.ticks.find((t) => t.label === "3'");
  assert.ok(tick3At450);
  assert.equal(Math.round(tick3At450.x), 235);

  // Clearing override reverts IP -> TGT back to automatic 540 kt
  const reverted = setLegGroundSpeed(overridden, 1, null);
  assert.deepEqual(getLegGroundSpeedInfo(reverted, 1), { groundSpeedKt: 540, source: 'ip_to_tgt' });
});

test('calibrates ONC E-2 (1:1,000,000) preset and custom 2-point map calibrations accurately', async () => {
  const {
    FLIGHT_CHART_PRESETS,
    computePxPerNmFromTwoPoints,
    serializeChartCalibration,
    parseChartCalibration,
  } = await import('./flightPlanning');

  const onc = FLIGHT_CHART_PRESETS.onc_e2_1m;
  assert.equal(onc.pxPerNm, 3.0);
  assert.equal(onc.width, 2400);
  assert.equal(onc.height, 1735);

  // Loaded ONC E-2 resolves directly to 3.0 px/NM -> 360 px = 120 NM = 15:00 at 480 kt
  const oncPxPerNm = getCalibratedPxPerNm({
    [onc.id]: {
      id: onc.id,
      type: 'image',
      imageUrl: onc.url,
      width: onc.width,
      isLocked: true,
      zIndex: -100,
    },
  });
  assert.equal(oncPxPerNm, 3.0);

  const oncRoute = computeFlightRouteGeometry(
    { x: 200, y: 200 },
    [{ x: 0, y: 0 }, { x: 360, y: 0 }],
    { ...DEFAULT_FLIGHT_ROUTE, groundSpeedKt: 480, pxPerNm: oncPxPerNm, showHalfMinuteTicks: false }
  );
  assert.equal(oncRoute.totalDistanceNm, 120);
  assert.equal(Math.round(oncRoute.totalTimeSec), 900);

  // 2-point calibration: 1° latitude = 60 NM over 180 px -> 3.00 px/NM; 100 NM over 450 px -> 4.50 px/NM
  assert.equal(computePxPerNmFromTwoPoints({ x: 100, y: 100 }, { x: 100, y: 280 }, 60), 3);
  assert.equal(computePxPerNmFromTwoPoints({ x: 0, y: 0 }, { x: 450, y: 0 }, 100), 4.5);
  assert.equal(computePxPerNmFromTwoPoints({ x: 10, y: 10 }, { x: 11, y: 11 }, 60), null); // too close
  assert.equal(computePxPerNmFromTwoPoints({ x: 0, y: 0 }, { x: 100, y: 0 }, 0), null); // invalid distance

  // Custom calibration stored on uploaded chart persists and scales proportionally if chart is resized
  const calText = serializeChartCalibration({
    pxPerNm: 4.5,
    referenceWidth: 1600,
    label: 'Custom Chart',
  });
  assert.equal(parseChartCalibration(calText)?.pxPerNm, 4.5);

  const customCalPxPerNm = getCalibratedPxPerNm({
    map_custom: {
      id: 'map_custom',
      type: 'image',
      imageUrl: '/uploads/custom.jpg',
      width: 2400, // resized 1.5x from 1600
      text: calText,
      isLocked: true,
      zIndex: -100,
    },
  });
  assert.equal(customCalPxPerNm, 6.75);
});

test('connects IP and TGT directly to an existing flight route, snapping near waypoints and continuing cumulative 540 kt tickmarks', async () => {
  const {
    findTargetFlightRoute,
    connectWaypointToFlightRoute,
  } = await import('./flightPlanning');

  // Target route selection priority: activeDrawing > selected > most recently updated
  const rOld = { id: 'r1', type: 'flight_route', x: 100, y: 100, points: [{ x: 0, y: 0 }, { x: 140, y: 0 }], updatedAt: 100 };
  const rNew = { id: 'r2', type: 'flight_route', x: 200, y: 200, points: [{ x: 0, y: 0 }, { x: 200, y: 0 }], updatedAt: 200 };
  const map = { r1: rOld, r2: rNew, m1: { id: 'm1', type: 'ip_marker', x: 0, y: 0, updatedAt: 999 } };

  assert.equal(findTargetFlightRoute(map, 'r1', 'r2')?.id, 'r1');
  assert.equal(findTargetFlightRoute(map, null, 'r1')?.id, 'r1');
  assert.equal(findTargetFlightRoute(map, null, null)?.id, 'r2');
  assert.equal(findTargetFlightRoute({ m1: map.m1 }, null, null), null);

  // Finished 2-point route: SP(100,100) -> CP2(240,100) = 140px = 14 NM @ 420 kt (7 NM/min, pxPerNm=10) => exactly 2:00 (120s)
  const origin = { x: 100, y: 100 };
  const basePoints = [{ x: 0, y: 0 }, { x: 140, y: 0 }];
  const baseData = {
    ...DEFAULT_FLIGHT_ROUTE,
    groundSpeedKt: 420 as const,
    pxPerNm: 10,
    tickMode: 'cumulative' as const,
    showHalfMinuteTicks: false,
  };

  // Case 1: Clicking IP right near CP2 (within 28px) converts CP2 -> IP without duplicating the point
  const snapIp = connectWaypointToFlightRoute({
    origin,
    points: basePoints,
    data: baseData,
    targetAbsPoint: { x: 248, y: 105 },
    role: 'ip',
  });
  assert.equal(snapIp.action, 'converted');
  assert.equal(snapIp.waypointIndex, 1);
  assert.equal(snapIp.points.length, 2);
  assert.equal(getWaypointType(snapIp.data, 1), 'ip');

  // Case 2: Clicking TGT 180px East of IP (x=420, y=100) appends connected leg IP->TGT @ auto 540 kt (9 NM/min = 90 px/min)
  const appendedTgt = connectWaypointToFlightRoute({
    origin,
    points: snapIp.points,
    data: snapIp.data,
    targetAbsPoint: { x: 420, y: 100 },
    role: 'tgt',
  });
  assert.equal(appendedTgt.action, 'appended');
  assert.equal(appendedTgt.waypointIndex, 2);
  assert.equal(appendedTgt.points.length, 3);
  assert.equal(getWaypointType(appendedTgt.data, 2), 'tgt');

  // Verify cumulative tickmarks continue seamlessly from 2:00 at IP -> 3' tick at x=240+90=330 (9.0 NM/min @ 540 kt)!
  const geom = computeFlightRouteGeometry(origin, appendedTgt.points, appendedTgt.data);
  assert.equal(geom.legs.length, 2);
  assert.equal(geom.legs[0].groundSpeedKt, 420);
  assert.equal(geom.legs[1].groundSpeedKt, 540);
  assert.equal(geom.legs[1].speedSource, 'ip_to_tgt');
  assert.equal(Math.round(geom.totalTimeSec), 240); // 2:00 + 2:00 = 4:00
  assert.deepEqual(
    geom.ticks.map((t) => ({ x: Math.round(t.x), label: t.label, leg: t.legIndex })),
    [
      { x: 170, label: "1'", leg: 0 },
      { x: 330, label: "3'", leg: 1 },
    ]
  );

  // Case 3: Appending IP directly while actively drawing a route (last point is live rubber-band cursor)
  const activePoints = [{ x: 0, y: 0 }, { x: 140, y: 0 }, { x: 200, y: 50 }];
  const activeIp = connectWaypointToFlightRoute({
    origin,
    points: activePoints,
    data: baseData,
    targetAbsPoint: { x: 310, y: 100 },
    role: 'ip',
    isActivelyDrawing: true,
  });
  assert.equal(activeIp.action, 'appended');
  assert.equal(activeIp.waypointIndex, 2);
  assert.equal(activeIp.shouldFinishDrawing, false);
  // Committed SP, CP2, IP plus fresh rubber-band tip
  assert.equal(activeIp.points.length, 4);
  assert.equal(getWaypointType(activeIp.data, 2), 'ip');

  // Now placing TGT while actively drawing commits TGT and signals finish
  const activeTgt = connectWaypointToFlightRoute({
    origin,
    points: activeIp.points,
    data: activeIp.data,
    targetAbsPoint: { x: 490, y: 100 },
    role: 'tgt',
    isActivelyDrawing: true,
  });
  assert.equal(activeTgt.action, 'appended');
  assert.equal(activeTgt.waypointIndex, 3);
  assert.equal(activeTgt.shouldFinishDrawing, true);
  assert.equal(activeTgt.points.length, 4);
  assert.equal(getWaypointType(activeTgt.data, 3), 'tgt');
  assert.equal(isIpToTargetLeg(activeTgt.data, 2), true);
});

test('supports moving, renaming, inserting, and deleting individual waypoints while keeping IP->TGT 540 kt and labels intact', async () => {
  const {
    setWaypointLabel,
    moveWaypointOnFlightRoute,
    deleteWaypointFromFlightRoute,
    insertWaypointOnFlightRoute,
  } = await import('./flightPlanning');

  // Route: SP(0,0) -> CP2(140,0) -> IP(280,0) -> TGT(460,0) with origin (100,100)
  let origin = { x: 100, y: 100 };
  let points = [{ x: 0, y: 0 }, { x: 140, y: 0 }, { x: 280, y: 0 }, { x: 460, y: 0 }];
  let data: ReturnType<typeof parseFlightRouteData> = {
    ...DEFAULT_FLIGHT_ROUTE,
    groundSpeedKt: 420,
    pxPerNm: 10,
    showHalfMinuteTicks: false,
  };
  data = setWaypointType(data, 2, 'ip');
  data = setWaypointType(data, 3, 'tgt');
  data = setWaypointLabel(data, 1, 'TRIER');
  data = updateLegDogHouse(data, 2, { altitude: '300 AGL', fuel: '3100#' });

  // Custom label persists through JSON round-trip and updates Dog House leg label
  const parsed = parseFlightRouteData(JSON.stringify(data));
  assert.equal(getWaypointDisplayLabel(parsed, 1), 'TRIER');
  const g0 = computeFlightRouteGeometry(origin, points, parsed);
  assert.equal(resolveLegDogHouse(g0.legs[0], parsed).legLabel, 'SP → TRIER');
  assert.equal(resolveLegDogHouse(g0.legs[1], parsed).legLabel, 'TRIER → IP');

  // Move waypoint 0 (SP) -> re-normalizes origin and keeps other waypoints fixed in absolute canvas coordinates
  const movedSp = moveWaypointOnFlightRoute(origin, points, 0, { x: 120, y: 130 });
  assert.deepEqual(movedSp.origin, { x: 120, y: 130 });
  assert.deepEqual(movedSp.points[0], { x: 0, y: 0 });
  assert.deepEqual({ x: movedSp.origin.x + movedSp.points[1].x, y: movedSp.origin.y + movedSp.points[1].y }, { x: 240, y: 100 });

  // Delete middle waypoint 1 (TRIER) -> IP shifts from 2 -> 1, TGT shifts from 3 -> 2, IP->TGT stays leg 1 @ 540 kt!
  const afterDel = deleteWaypointFromFlightRoute(origin, points, parsed, 1);
  assert.ok(afterDel);
  assert.equal(afterDel.points.length, 3);
  assert.equal(getWaypointType(afterDel.data, 1), 'ip');
  assert.equal(getWaypointType(afterDel.data, 2), 'tgt');
  assert.equal(isIpToTargetLeg(afterDel.data, 1), true);
  assert.equal(getLegGroundSpeedInfo(afterDel.data, 1).groundSpeedKt, 540);
  // Dog House notes on IP->TGT (previously leg 2, now leg 1) shifted cleanly
  const gAfterDel = computeFlightRouteGeometry(afterDel.origin, afterDel.points, afterDel.data);
  assert.equal(resolveLegDogHouse(gAfterDel.legs[1], afterDel.data).altitude, '300 AGL');
  assert.equal(resolveLegDogHouse(gAfterDel.legs[1], afterDel.data).fuel, '3100#');

  // Cannot delete when only 2 points remain
  const del2 = deleteWaypointFromFlightRoute(afterDel.origin, afterDel.points, afterDel.data, 0);
  assert.ok(del2);
  assert.equal(del2.points.length, 2);
  assert.equal(deleteWaypointFromFlightRoute(del2.origin, del2.points, del2.data, 0), null);

  // Insert waypoint on leg 0 (between SP and IP) -> IP shifts from 1 -> 2, TGT shifts from 2 -> 3, IP->TGT stays 540 kt!
  const inserted = insertWaypointOnFlightRoute(afterDel.origin, afterDel.points, afterDel.data, 0);
  assert.ok(inserted);
  assert.equal(inserted.insertedIndex, 1);
  assert.equal(inserted.points.length, 4);
  assert.deepEqual(inserted.points[1], { x: 140, y: 0 });
  assert.equal(getWaypointType(inserted.data, 2), 'ip');
  assert.equal(getWaypointType(inserted.data, 3), 'tgt');
  assert.equal(isIpToTargetLeg(inserted.data, 2), true);
});





