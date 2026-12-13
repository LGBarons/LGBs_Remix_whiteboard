import React, { useState, useRef, useEffect } from 'react';
import { 
  WhiteboardElement, 
  Point, 
  ElementType, 
  User, 
  ClientCursor,
  SlideContent 
} from '../types.js';
import { SlideModal } from './SlideModal.jsx';
import { DogHouseSvg, NavRulerSvg, FlightLogSvg, FlightRouteSvg, IpMarkerSvg, TgtMarkerSvg } from './FlightPlanningSvg.js';
import FlightPlanningEditorModal from './FlightPlanningEditorModal.js';
import LiveScreenTile from './LiveScreenTile.js';
import { parseScreenShareData } from '../lib/screenShare.js';
import {
  DEFAULT_DOGHOUSE,
  DEFAULT_NAV_RULER,
  DEFAULT_FLIGHTLOG,
  FLIGHT_GROUNDSPEEDS,
  FlightGroundSpeed,
  FlightRouteLegDogHouse,
  WaypointSymbolType,
  parseFlightRouteData,
  computeFlightRouteGeometry,
  getCalibratedPxPerNm,
  getNmPerMinute,
  formatFlightTime,
  resolveLegDogHouse,
  updateLegDogHouse,
  toggleLegDogHouseUpright,
  setAllLegDogHousesUpright,
  setWaypointType,
  getWaypointType,
  getDefaultWaypointLabel,
  getWaypointDisplayLabel,
  setWaypointLabel,
  setLegGroundSpeed,
  IP_TO_TARGET_DEFAULT_GS,
  computePxPerNmFromTwoPoints,
  findTargetFlightRoute,
  findNearestWaypointIndex,
  connectWaypointToFlightRoute,
  moveWaypointOnFlightRoute,
  deleteWaypointFromFlightRoute,
  insertWaypointOnFlightRoute,
  normalizeHeading,
  formatHeading3,
} from '../lib/flightPlanning.js';
import { 
  CloudOff, 
  RefreshCw,
  Plus,
  Minus,
  Check,
  X,
  Workflow,
  Network,
  Table,
  Smile,
  Image as ImageIcon,
  Layers,
  HelpCircle,
  ArrowUp,
  ArrowDown,
  ChevronUp,
  ChevronDown,
  Trash2,
  Paintbrush,
  ArrowUpCircle,
  ArrowDownCircle,
  StickyNote,
  Type,
  Square,
  Circle,
  Play,
  Lock,
  Unlock,
  Pencil,
  Plane,
  Timer,
  Compass,
  RotateCcw,
  Ruler,
  Link2,
  Route
} from 'lucide-react';

interface CanvasProps {
  elements: Record<string, WhiteboardElement>;
  setElements: React.Dispatch<React.SetStateAction<Record<string, WhiteboardElement>>>;
  activeTool: ElementType | 'select' | 'pan';
  setActiveTool: (tool: ElementType | 'select' | 'pan') => void;
  color: string;
  fillColor: string;
  strokeWidth: number;
  zoom: number;
  setZoom: React.Dispatch<React.SetStateAction<number>>;
  currentUser: User;
  onUpdateElement: (el: WhiteboardElement) => void;
  onDeleteElement: (id: string) => void;
  onSendCursor: (x: number, y: number) => void;
  cursors: Record<string, ClientCursor>;
  isOffline: boolean;
  onSyncOffline: (offlineEdits: WhiteboardElement[]) => void;
  imageUploadRef: React.RefObject<HTMLInputElement | null>;
  onLocalUpload: (file: File) => Promise<string | null>;
  activeDrawer?: { userId: string; username: string } | null;
  onClaimDrawingLock?: () => void;
  flightGroundSpeed?: FlightGroundSpeed;
  flightTickMode?: 'cumulative' | 'per_leg';
  flightHalfMinuteTicks?: boolean;
  isCalibratingMap?: boolean;
  onCancelMapCalibration?: () => void;
  onApplyMapCalibration?: (pxPerNm: number) => void;
  screenShareStreams?: Record<string, MediaStream>;
  onSwitchScreenShare?: () => void;
  onStopScreenShare?: () => void;
}

// Flowchart shape detection and text formatting helpers
const getFlowchartShape = (text: string) => {
  const t = (text || '').trim().toLowerCase();
  if (t.endsWith('?') || t.includes('[decision]') || t.includes('[dec]')) {
    return 'decision';
  }
  if (t.includes('[db]') || t.includes('[database]')) {
    return 'database';
  }
  if (t.includes('[start]') || t.includes('[end]') || t.includes('[term]') || (t.startsWith('(') && t.endsWith(')'))) {
    return 'terminator';
  }
  if (t.includes('[data]') || t.includes('[io]') || t.includes('[input]') || t.includes('[output]')) {
    return 'data';
  }
  return 'process';
};

const getCleanFlowchartText = (text: string) => {
  return (text || '')
    .replace(/\[decision\]/gi, '')
    .replace(/\[dec\]/gi, '')
    .replace(/\[db\]/gi, '')
    .replace(/\[database\]/gi, '')
    .replace(/\[start\]/gi, '')
    .replace(/\[end\]/gi, '')
    .replace(/\[term\]/gi, '')
    .replace(/\[data\]/gi, '')
    .replace(/\[io\]/gi, '')
    .replace(/\[input\]/gi, '')
    .replace(/\[output\]/gi, '')
    .replace(/^\((.*)\)$/, '$1')
    .trim();
};

const getClickedMindmapNodeIndex = (el: WhiteboardElement, canvasPos: Point): number => {
  const lines = (el.text || '').split('\n');
  const nodeTexts = lines.slice(1);
  if (nodeTexts.length === 0) {
    nodeTexts.push('Zweig A', 'Zweig B', 'Zweig C');
  }

  const w = el.width || 280;
  const h = el.height || 180;
  const cx = el.x + w / 2;
  const cy = el.y + h / 2;
  const rx = Math.abs(w / 2);
  const ry = Math.abs(h / 2);

  // Check center node (150 width, 50 height)
  if (canvasPos.x >= cx - 75 && canvasPos.x <= cx + 75 && canvasPos.y >= cy - 25 && canvasPos.y <= cy + 25) {
    return 0; // Center node
  }

  // Check branch nodes (130 width, 42 height)
  for (let index = 0; index < nodeTexts.length; index++) {
    const angle = (index * 2 * Math.PI) / nodeTexts.length;
    const offset = el.nodeOffsets?.[index] || { x: 0, y: 0 };
    const defaultNx = cx + (rx * 0.75) * Math.cos(angle);
    const defaultNy = cy + (ry * 0.75) * Math.sin(angle);
    
    const nx = defaultNx + offset.x;
    const ny = defaultNy + offset.y;

    if (canvasPos.x >= nx - 65 && canvasPos.x <= nx + 65 && canvasPos.y >= ny - 21 && canvasPos.y <= ny + 21) {
      return index + 1; // 1-based branch index (lines[1..])
    }
  }

  return -1;
};

export default function Canvas({
  elements,
  setElements,
  activeTool,
  setActiveTool,
  color,
  fillColor,
  strokeWidth,
  zoom,
  setZoom,
  currentUser,
  onUpdateElement,
  onDeleteElement,
  onSendCursor,
  cursors,
  isOffline,
  onSyncOffline,
  imageUploadRef,
  onLocalUpload,
  activeDrawer,
  onClaimDrawingLock,
  flightGroundSpeed = 480,
  flightTickMode = 'cumulative',
  flightHalfMinuteTicks = true,
  isCalibratingMap = false,
  onCancelMapCalibration,
  onApplyMapCalibration,
  screenShareStreams = {},
  onSwitchScreenShare,
  onStopScreenShare,
}: CanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isViewer = currentUser.role === 'viewer';

  // Permission Logic: Admin (e.g. Bruno) ALWAYS has drawing rights. Non-admins need the lock!
  const isAdmin = currentUser.role === 'admin' || currentUser.username.toLowerCase() === 'bruno';
  const isMyLock = activeDrawer ? activeDrawer.userId === currentUser.id : false;
  const canDraw = isAdmin || isMyLock;
  const [showLockNotice, setShowLockNotice] = useState(false);

  // Pan Offset
  const [panOffset, setPanOffset] = useState<Point>({ x: 0, y: 0 });

  // Docking position of the sidebars ('left' or 'right')
  const [sidebarDockSide, setSidebarDockSide] = useState<'left' | 'right'>('right');

  // Interactive Action States
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentElementId, setCurrentElementId] = useState<string | null>(null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [dragStartOffset, setDragStartOffset] = useState<Point>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState<Point>({ x: 0, y: 0 });

  // Text / Sticky Note edit state
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [editTextValue, setEditTextValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Track key down for spacebar (pan)
  const [spacePressed, setSpacePressed] = useState(false);

  // Shift / Control key modifiers
  const [shiftPressed, setShiftPressed] = useState(false);
  const [ctrlPressed, setCtrlPressed] = useState(false);

  // Resize Action States
  const [isResizing, setIsResizing] = useState(false);
  const [resizeHandleType, setResizeHandleType] = useState<'tl' | 'tr' | 'bl' | 'br' | null>(null);
  const [resizeStartRect, setResizeStartRect] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [resizeStartPos, setResizeStartPos] = useState<Point | null>(null);

  // Rotation Action States
  const [isRotating, setIsRotating] = useState(false);
  const [rotationStartPos, setRotationStartPos] = useState<Point | null>(null);
  const [rotationInitialAngle, setRotationInitialAngle] = useState(0);
  const [rotationCenter, setRotationCenter] = useState<Point | null>(null);

  // Selection Lasso Frame State
  const [lassoStart, setLassoStart] = useState<Point | null>(null);
  const [lassoEnd, setLassoEnd] = useState<Point | null>(null);

  // Mindmap Branch Drag States
  const [isDraggingBranch, setIsDraggingBranch] = useState(false);
  const [draggingBranchIndex, setDraggingBranchIndex] = useState<number | null>(null);
  const [draggingBranchStartOffset, setDraggingBranchStartOffset] = useState<Point | null>(null);
  const [draggingBranchInitialOffset, setDraggingBranchInitialOffset] = useState<Point | null>(null);

  // Mindmap Branch Editing States
  const [editingBranchIndex, setEditingBranchIndex] = useState<number | null>(null);
  const [selectedMindmapBranchIndex, setSelectedMindmapBranchIndex] = useState<number | null>(null);

  // Interactive Slide Presentation States
  const [slideElementId, setSlideElementId] = useState<string | null>(null);
  const [slideNodeIndex, setSlideNodeIndex] = useState<number>(0);

  // Military Flight Planning Editor Modal State
  const [flightEditorId, setFlightEditorId] = useState<string | null>(null);
  // Active inline upright Dog House editor for a specific leg of a flight_route
  const [editingRouteLeg, setEditingRouteLeg] = useState<{ elementId: string; legIndex: number } | null>(null);

  // Interactive 2-Point Map Calibration State
  const [calPoint1, setCalPoint1] = useState<Point | null>(null);
  const [calPoint2, setCalPoint2] = useState<Point | null>(null);
  const [calHoverPos, setCalHoverPos] = useState<Point | null>(null);
  const [calDistanceNm, setCalDistanceNm] = useState<string>('60');

  useEffect(() => {
    if (!isCalibratingMap) {
      setCalPoint1(null);
      setCalPoint2(null);
      setCalHoverPos(null);
    }
  }, [isCalibratingMap]);

  // Live hover preview & standalone override for connecting IP (□) / TGT (△) onto a flight_route
  const [tacticalHoverPos, setTacticalHoverPos] = useState<Point | null>(null);
  const [placeStandaloneMarker, setPlaceStandaloneMarker] = useState(false);

  // Selected / dragged individual waypoint on a selected flight_route
  const [selectedRouteWaypoint, setSelectedRouteWaypoint] = useState<{ elementId: string; wpIndex: number } | null>(null);
  const [draggingRouteWaypoint, setDraggingRouteWaypoint] = useState<{ elementId: string; wpIndex: number } | null>(null);

  useEffect(() => {
    if (activeTool !== 'ip_marker' && activeTool !== 'tgt_marker') {
      setTacticalHoverPos(null);
      setPlaceStandaloneMarker(false);
    }
    if (activeTool !== 'select') {
      setSelectedRouteWaypoint(null);
      setDraggingRouteWaypoint(null);
    }
  }, [activeTool]);

  useEffect(() => {
    if (selectedRouteWaypoint && selectedElementId !== selectedRouteWaypoint.elementId) {
      setSelectedRouteWaypoint(null);
    }
  }, [selectedElementId, selectedRouteWaypoint]);

  // Right-click Context Menu State
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    canvasX: number;
    canvasY: number;
    elementId: string | null;
    mindmapBranchIndex: number | null;
  } | null>(null);

  // Stable refs for keyboard shortcuts to avoid stale closures
  const currentElementIdRef = useRef<string | null>(null);
  const finishPolylineRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    currentElementIdRef.current = currentElementId;
  }, [currentElementId]);

  useEffect(() => {
    finishPolylineRef.current = handleFinishPolyline;
  }, [currentElementId, elements]);

  // Live-sync groundspeed / tick options while actively drawing a flight_route
  useEffect(() => {
    if (!currentElementId) return;
    setElements(prev => {
      const activeEl = prev[currentElementId];
      if (!activeEl || activeEl.type !== 'flight_route') return prev;
      const parsed = parseFlightRouteData(activeEl.text);
      if (
        parsed.groundSpeedKt === flightGroundSpeed &&
        parsed.tickMode === flightTickMode &&
        parsed.showHalfMinuteTicks === flightHalfMinuteTicks
      ) {
        return prev;
      }
      return {
        ...prev,
        [currentElementId]: {
          ...activeEl,
          text: JSON.stringify({
            ...parsed,
            groundSpeedKt: flightGroundSpeed,
            tickMode: flightTickMode,
            showHalfMinuteTicks: flightHalfMinuteTicks,
          }),
          updatedAt: Date.now(),
        },
      };
    });
  }, [currentElementId, flightGroundSpeed, flightTickMode, flightHalfMinuteTicks, setElements]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (slideElementId) return;
      if (e.key === 'Shift') {
        setShiftPressed(true);
      }
      if (e.key === 'Control' || e.key === 'Meta') {
        setCtrlPressed(true);
      }

      // If pressing Enter or Escape while drawing a polyline, polyarrow, or flight_route, finish it!
      if (e.key === 'Enter' || e.key === 'Escape') {
        let handled = false;
        if (currentElementIdRef.current) {
          const el = elements[currentElementIdRef.current];
          if (el && (el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route')) {
            finishPolylineRef.current?.();
            handled = true;
          }
        }
        if (e.key === 'Escape') {
          if (isCalibratingMap) {
            onCancelMapCalibration?.();
            handled = true;
          }
          if (editingRouteLeg) {
            setEditingRouteLeg(null);
            handled = true;
          }
          if (selectedRouteWaypoint) {
            setSelectedRouteWaypoint(null);
            handled = true;
          } else if (editingTextId) {
            handleFinishEditingText();
            handled = true;
          } else if (selectedElementId) {
            setSelectedElementId(null);
            setSelectedMindmapBranchIndex(null);
            handled = true;
          }
          if (contextMenu) {
            setContextMenu(null);
            handled = true;
          }
        }
        if (handled) {
          e.preventDefault();
          return;
        }
      }

      if (e.code === 'Space' && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
        setSpacePressed(true);
        e.preventDefault();
      }
      // Keyboard shortcuts for tools
      if (document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
        const key = e.key.toLowerCase();
        if (key === 'v') setActiveTool('select');
        if (key === 'h') setActiveTool('pan');
        if (key === 'p') setActiveTool('pencil');
        if (key === 'r') setActiveTool('rect');
        if (key === 'o') setActiveTool('circle');
        if (key === 'l') setActiveTool('line');
        if (key === 'a') setActiveTool('arrow');
        if (key === 'q') setActiveTool('polyline');
        if (key === 'w') setActiveTool('polyarrow');
        if (key === 'f') setActiveTool('flight_route');
        if (key === 't') setActiveTool('text');
        if (key === 'n') setActiveTool('sticky');
        if (e.key === 'Delete' || e.key === 'Backspace') {
          if (selectedElementId && !isViewer) {
            const el = elements[selectedElementId];
            if (
              el &&
              el.type === 'flight_route' &&
              selectedRouteWaypoint &&
              selectedRouteWaypoint.elementId === el.id &&
              el.points &&
              el.points.length > 2
            ) {
              const rData = parseFlightRouteData(el.text);
              const deleted = deleteWaypointFromFlightRoute(
                { x: el.x, y: el.y },
                el.points,
                rData,
                selectedRouteWaypoint.wpIndex
              );
              if (deleted) {
                const updated: WhiteboardElement = {
                  ...el,
                  x: deleted.origin.x,
                  y: deleted.origin.y,
                  points: deleted.points,
                  text: JSON.stringify(deleted.data),
                  updatedAt: Date.now(),
                };
                setElements(prev => ({ ...prev, [el.id]: updated }));
                onUpdateElement(updated);
                setSelectedRouteWaypoint(null);
              }
            } else if (el && el.type === 'mindmap' && selectedMindmapBranchIndex !== null && selectedMindmapBranchIndex >= 1) {
              const lines = (el.text || '').split('\n');
              const newLines = lines.filter((_, idx) => idx !== selectedMindmapBranchIndex);
              
              const nodeOffsets = [...(el.nodeOffsets || [])];
              const nodeColors = [...(el.nodeColors || [])];
              const nodeFillColors = [...(el.nodeFillColors || [])];
              const nodeShapes = [...(el.nodeShapes || [])];
              
              nodeOffsets.splice(selectedMindmapBranchIndex - 1, 1);
              if (selectedMindmapBranchIndex < nodeColors.length) nodeColors.splice(selectedMindmapBranchIndex, 1);
              if (selectedMindmapBranchIndex < nodeFillColors.length) nodeFillColors.splice(selectedMindmapBranchIndex, 1);
              if (selectedMindmapBranchIndex < nodeShapes.length) nodeShapes.splice(selectedMindmapBranchIndex, 1);
              
              const updated: WhiteboardElement = {
                ...el,
                text: newLines.join('\n'),
                nodeOffsets,
                nodeColors,
                nodeFillColors,
                nodeShapes,
                updatedAt: Date.now(),
              };
              setElements(prev => ({ ...prev, [selectedElementId]: updated }));
              onUpdateElement(updated);
              setSelectedMindmapBranchIndex(null);
            } else {
              onDeleteElement(selectedElementId);
              setSelectedElementId(null);
              setSelectedMindmapBranchIndex(null);
              setSelectedRouteWaypoint(null);
            }
          }
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        setShiftPressed(false);
      }
      if (e.key === 'Control' || e.key === 'Meta') {
        setCtrlPressed(false);
      }
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    const handleBlur = () => {
      setShiftPressed(false);
      setCtrlPressed(false);
      setSpacePressed(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [selectedElementId, selectedMindmapBranchIndex, isViewer, elements, onDeleteElement, onUpdateElement, editingTextId, editingRouteLeg, contextMenu, handleFinishEditingText, slideElementId, isCalibratingMap, onCancelMapCalibration]);

  // Focus textarea when editing
  useEffect(() => {
    if (editingTextId) {
      const timer = setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.select();
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [editingTextId]);

  // Global clipboard paste handler to auto-insert text directly onto the canvas
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      // Let the default browser paste behavior work if we are already typing in the sidebar textarea
      if (editingTextId) return;

      const pastedText = e.clipboardData?.getData('text');
      if (pastedText && !isViewer) {
        const rect = containerRef.current?.getBoundingClientRect();
        const centerX = rect ? rect.width / 2 : window.innerWidth / 2;
        const centerY = rect ? rect.height / 2 : window.innerHeight / 2;
        const canvasPos = clientToCanvas(centerX, centerY);

        const id = 'el_' + Math.random().toString(36).substring(2, 11);
        const newEl: WhiteboardElement = {
          id,
          type: 'text',
          x: canvasPos.x - 80,
          y: canvasPos.y - 15,
          color,
          fillColor: 'transparent',
          strokeWidth,
          text: pastedText,
          width: 160,
          height: 30,
          createdBy: currentUser.id,
          creatorName: currentUser.username,
          updatedAt: Date.now(),
        };

        setElements(prev => ({ ...prev, [id]: newEl }));
        onUpdateElement(newEl);
        setSelectedElementId(id);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('paste', handlePaste);
    };
  }, [editingTextId, isViewer, color, strokeWidth, currentUser, onUpdateElement]);

  // Translate client coordinates (X, Y) to un-zoomed, un-panned Canvas coordinates
  const clientToCanvas = (clientX: number, clientY: number): Point => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return {
      x: (clientX - rect.left - panOffset.x) / zoom,
      y: (clientY - rect.top - panOffset.y) / zoom,
    };
  };

  // Smooth quadratic curves generator for Pencil brush strokes
  const getSvgPathFromPoints = (points: Point[]): string => {
    if (!points || points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y} L ${points[0].x} ${points[0].y}`;
    
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 1; i < points.length; i++) {
      const xc = (points[i].x + points[i - 1].x) / 2;
      const yc = (points[i].y + points[i - 1].y) / 2;
      d += ` Q ${points[i - 1].x} ${points[i - 1].y}, ${xc} ${yc}`;
    }
    d += ` L ${points[points.length - 1].x} ${points[points.length - 1].y}`;
    return d;
  };

  // Smooth zoom on wheel (centered on the mouse cursor position)
  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const zoomFactor = 1.08;
    const nextZoom = e.deltaY < 0 ? Math.min(3.0, zoom * zoomFactor) : Math.max(0.1, zoom / zoomFactor);

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const canvasMouseX = (mouseX - panOffset.x) / zoom;
    const canvasMouseY = (mouseY - panOffset.y) / zoom;

    setPanOffset({
      x: mouseX - canvasMouseX * nextZoom,
      y: mouseY - canvasMouseY * nextZoom,
    });
    setZoom(nextZoom);
  };

  // Drag and drop of local image files
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    if (isViewer) return;

    // 1. Support special elements dropped from the library modal
    const specialType = e.dataTransfer.getData('text/special-element-type');
    const customEmojiUrl = e.dataTransfer.getData('text/custom-emoji-url');
    const plainText = e.dataTransfer.getData('text/plain');

    if (specialType) {
      const canvasPos = clientToCanvas(e.clientX, e.clientY);
      const id = 'el_' + Math.random().toString(36).substring(2, 11);
      
      let newEl: WhiteboardElement = {
        id,
        type: specialType as ElementType,
        x: canvasPos.x - 75, // center roughly
        y: canvasPos.y - 45,
        width: 150,
        height: 90,
        color: color,
        fillColor: fillColor,
        strokeWidth: strokeWidth,
        createdBy: currentUser.id,
        creatorName: currentUser.username,
        updatedAt: Date.now(),
      };

      if (specialType === 'mindmap') {
        newEl.text = "Hauptthema\nZweig 1\nZweig 2\nZweig 3";
        newEl.width = 280;
        newEl.height = 180;
        newEl.fillColor = '#EEF2FF';
        newEl.color = '#6366F1';
      } else if (specialType === 'flowchart') {
        newEl.text = "Prozess-Schritt";
        newEl.width = 180;
        newEl.height = 90;
        newEl.fillColor = '#ECFDF5';
        newEl.color = '#059669';
        newEl.strokeWidth = 2;
      } else if (specialType === 'table') {
        newEl.text = "Kopf 1 | Kopf 2\nInhalt A | Inhalt B\nInhalt C | Inhalt D";
        newEl.width = 300;
        newEl.height = 160;
        newEl.fillColor = '#ffffff';
        newEl.color = '#cbd5e1';
      } else if (specialType === 'emoji') {
        newEl.width = 60;
        newEl.height = 60;
        if (customEmojiUrl) {
          newEl.imageUrl = customEmojiUrl;
          newEl.text = '';
        } else if (plainText) {
          newEl.text = plainText;
        } else {
          newEl.text = '😀';
        }
      } else if (specialType === 'gif') {
        newEl.imageUrl = "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExdWxhN3B6cmZ5cnZudHlhd3p3NTAydWlrbmQ4NmdpcTRjNHRzNXNjdSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3NtY188QaxDdC/giphy.gif";
        newEl.width = 200;
        newEl.height = 150;
      } else if (specialType === 'doghouse') {
        newEl.x = canvasPos.x - 95;
        newEl.y = canvasPos.y - 95;
        newEl.width = 190;
        newEl.height = 190;
        newEl.color = '#1E293B';
        newEl.fillColor = 'rgba(255,255,255,0.94)';
        newEl.strokeWidth = 2;
        newEl.text = JSON.stringify(DEFAULT_DOGHOUSE);
      } else if (specialType === 'nav_ruler') {
        newEl.x = canvasPos.x - 260;
        newEl.y = canvasPos.y - 185;
        newEl.width = 520;
        newEl.height = 370;
        newEl.color = '#64748B';
        newEl.fillColor = 'rgba(255,255,255,0.96)';
        newEl.strokeWidth = 2;
        newEl.text = JSON.stringify(DEFAULT_NAV_RULER);
      } else if (specialType === 'flightlog') {
        newEl.x = canvasPos.x - 290;
        newEl.y = canvasPos.y - 170;
        newEl.width = 580;
        newEl.height = 340;
        newEl.color = '#334155';
        newEl.fillColor = '#ffffff';
        newEl.strokeWidth = 1.5;
        newEl.text = JSON.stringify(DEFAULT_FLIGHTLOG);
      } else if (specialType === 'ip_marker') {
        newEl.x = canvasPos.x - 28;
        newEl.y = canvasPos.y - 28;
        newEl.width = 56;
        newEl.height = 56;
        newEl.color = '#0F172A';
        newEl.fillColor = 'transparent';
        newEl.strokeWidth = 3;
        newEl.text = 'IP';
      } else if (specialType === 'tgt_marker') {
        newEl.x = canvasPos.x - 31;
        newEl.y = canvasPos.y - 31;
        newEl.width = 62;
        newEl.height = 62;
        newEl.color = '#DC2626';
        newEl.fillColor = 'transparent';
        newEl.strokeWidth = 3;
        newEl.text = 'TGT';
      }

      setElements(prev => ({ ...prev, [id]: newEl }));
      onUpdateElement(newEl);
      setSelectedElementId(id);

      if (specialType === 'doghouse' || specialType === 'nav_ruler' || specialType === 'flightlog') {
        setFlightEditorId(id);
      } else if (specialType !== 'ip_marker' && specialType !== 'tgt_marker') {
        // Auto-trigger text edit for customizability
        setEditingTextId(id);
        setEditTextValue(newEl.type === 'gif' ? (newEl.imageUrl || '') : (newEl.text || ''));
      }
      return;
    }

    // 2. Fallback to image files dropped onto canvas
    const files = Array.from(e.dataTransfer.files) as File[];
    const imageFile = files.find((file: File) => file.type.startsWith('image/'));
    
    if (imageFile) {
      const canvasPos = clientToCanvas(e.clientX, e.clientY);
      const url = await onLocalUpload(imageFile);
      if (url) {
        const id = 'el_' + Math.random().toString(36).substring(2, 11);
        const newEl: WhiteboardElement = {
          id,
          type: 'image',
          x: canvasPos.x - 150, // center on cursor roughly
          y: canvasPos.y - 100,
          width: 300,
          height: 200,
          imageUrl: url,
          color: 'transparent',
          strokeWidth: 0,
          createdBy: currentUser.id,
          creatorName: currentUser.username,
          updatedAt: Date.now(),
        };

        setElements(prev => ({ ...prev, [id]: newEl }));
        onUpdateElement(newEl);
      }
    }
  };

  // Manual image upload trigger
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files[0] && !isViewer) {
      // Create image in the center of the viewport
      const rect = containerRef.current?.getBoundingClientRect();
      const centerX = rect ? rect.width / 2 : window.innerWidth / 2;
      const centerY = rect ? rect.height / 2 : window.innerHeight / 2;
      const canvasPos = clientToCanvas(centerX, centerY);

      const url = await onLocalUpload(files[0]);
      if (url) {
        const id = 'el_' + Math.random().toString(36).substring(2, 11);
        const newEl: WhiteboardElement = {
          id,
          type: 'image',
          x: canvasPos.x - 150,
          y: canvasPos.y - 100,
          width: 300,
          height: 200,
          imageUrl: url,
          color: 'transparent',
          strokeWidth: 0,
          createdBy: currentUser.id,
          creatorName: currentUser.username,
          updatedAt: Date.now(),
        };

        setElements(prev => ({ ...prev, [id]: newEl }));
        onUpdateElement(newEl);
      }
    }
  };

  const handleStartRotation = (elementId: string, e: React.PointerEvent) => {
    const el = elements[elementId];
    if (!el) return;
    
    // Calculate bounding box center
    let minX = el.x;
    let minY = el.y;
    let maxX = el.x + (el.width || 0);
    let maxY = el.y + (el.height || 0);

    if (el.type === 'pencil' && el.points) {
      const xs = el.points.map(p => p.x);
      const ys = el.points.map(p => p.y);
      minX = Math.min(...xs, el.x);
      minY = Math.min(...ys, el.y);
      maxX = Math.max(...xs, el.x);
      maxY = Math.max(...ys, el.y);
    } else if ((el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route') && el.points) {
      const xs = el.points.map(p => el.x + p.x);
      const ys = el.points.map(p => el.y + p.y);
      minX = Math.min(...xs, el.x);
      minY = Math.min(...ys, el.y);
      maxX = Math.max(...xs, el.x);
      maxY = Math.max(...ys, el.y);
    } else {
      const w = el.width || 0;
      const h = el.height || 0;
      minX = w < 0 ? el.x + w : el.x;
      maxX = w < 0 ? el.x : el.x + w;
      minY = h < 0 ? el.y + h : el.y;
      maxY = h < 0 ? el.y : el.y + h;
    }

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    setIsRotating(true);
    setRotationCenter({ x: cx, y: cy });
    setRotationInitialAngle(el.angle || 0);
    setRotationStartPos(clientToCanvas(e.clientX, e.clientY));
  };

  const handleStartResize = (elementId: string, handle: 'tl' | 'tr' | 'bl' | 'br', e: React.PointerEvent) => {
    const el = elements[elementId];
    if (!el) return;
    const w = el.width || 0;
    const h = el.height || 0;
    setIsResizing(true);
    setResizeHandleType(handle);
    setResizeStartRect({ x: el.x, y: el.y, width: w, height: h });
    setResizeStartPos(clientToCanvas(e.clientX, e.clientY));
  };

  // Pointer/Mouse Down
  const handlePointerDown = (e: React.PointerEvent) => {
    setContextMenu(null);
    if (editingRouteLeg) {
      setEditingRouteLeg(null);
    }
    if (editingTextId) return; // Ignore drawing actions while editing text

    // Set pointer capture to prevent elements from getting stuck when pointer leaves canvas or window
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      console.warn('Could not set pointer capture:', err);
    }

    const isPanAction = activeTool === 'pan' || spacePressed || e.button === 1; // Middle click

    if (isPanAction) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
      return;
    }

    if (isViewer) return;

    // Check drawing rights permission for non-admins
    if (!canDraw && activeTool !== 'select') {
      setShowLockNotice(true);
      return;
    }

    const canvasPos = clientToCanvas(e.clientX, e.clientY);

    // 0. INTERACTIVE 2-POINT MAP CALIBRATION MODE
    if (isCalibratingMap) {
      if (!calPoint1) {
        setCalPoint1(canvasPos);
        setCalPoint2(null);
        setCalHoverPos(canvasPos);
      } else if (!calPoint2) {
        if (Math.hypot(canvasPos.x - calPoint1.x, canvasPos.y - calPoint1.y) >= 5) {
          setCalPoint2(canvasPos);
        }
      } else {
        // Start a fresh 2-point span if user clicks the map again
        setCalPoint1(canvasPos);
        setCalPoint2(null);
        setCalHoverPos(canvasPos);
      }
      return;
    }

    // 1. SELECT MODE
    if (activeTool === 'select') {
      // Check if we are clicking on the current selected element's resize corner handles
      if (selectedElementId) {
        const el = elements[selectedElementId];
        if (el && el.type !== 'pencil' && el.type !== 'polyline' && el.type !== 'polyarrow' && el.type !== 'flight_route') {
          const w = el.width || 0;
          const h = el.height || 0;
          const minX = w < 0 ? el.x + w : el.x;
          const maxX = w < 0 ? el.x : el.x + w;
          const minY = h < 0 ? el.y + h : el.y;
          const maxY = h < 0 ? el.y : el.y + h;

          const handleSize = 14 / zoom; // easily clickable size
          const px = canvasPos.x;
          const py = canvasPos.y;

          let matchedCorner: 'tl' | 'tr' | 'bl' | 'br' | null = null;
          if (Math.abs(px - minX) < handleSize && Math.abs(py - minY) < handleSize) matchedCorner = 'tl';
          else if (Math.abs(px - maxX) < handleSize && Math.abs(py - minY) < handleSize) matchedCorner = 'tr';
          else if (Math.abs(px - minX) < handleSize && Math.abs(py - maxY) < handleSize) matchedCorner = 'bl';
          else if (Math.abs(px - maxX) < handleSize && Math.abs(py - maxY) < handleSize) matchedCorner = 'br';

          if (matchedCorner) {
            setIsResizing(true);
            setResizeHandleType(matchedCorner);
            setResizeStartRect({ x: el.x, y: el.y, width: w, height: h });
            setResizeStartPos(canvasPos);
            e.stopPropagation();
            return;
          }
        }
      }

      // Check if we are dragging a specific branch of a selected mindmap element
      if (selectedElementId) {
        const el = elements[selectedElementId];
        if (el && el.type === 'mindmap') {
          const branchIdx = getClickedMindmapNodeIndex(el, canvasPos);
          if (branchIdx >= 1) { // 1-based branch node
            if (selectedMindmapBranchIndex === branchIdx) {
              setIsDraggingBranch(true);
              setDraggingBranchIndex(branchIdx);
              setDraggingBranchStartOffset(canvasPos);
              const initialOffset = el.nodeOffsets?.[branchIdx - 1] || { x: 0, y: 0 };
              setDraggingBranchInitialOffset(initialOffset);
            } else {
              setSelectedMindmapBranchIndex(branchIdx);
            }
            e.stopPropagation();
            return;
          } else if (branchIdx === 0) {
            setSelectedMindmapBranchIndex(0);
          } else {
            setSelectedMindmapBranchIndex(null);
          }
        }
      }

      // Check if we are clicking on the current selected element while holding Shift/Ctrl to initiate direct resizing
      if (selectedElementId && (shiftPressed || ctrlPressed || e.shiftKey || e.ctrlKey)) {
        const el = elements[selectedElementId];
        if (el && !el.isLocked && el.type !== 'pencil' && el.type !== 'polyline' && el.type !== 'polyarrow' && el.type !== 'flight_route') {
          const w = el.width || 0;
          const h = el.height || 0;
          const minX = Math.min(el.x, el.x + w);
          const maxX = Math.max(el.x, el.x + w);
          const minY = Math.min(el.y, el.y + h);
          const maxY = Math.max(el.y, el.y + h);
          const padding = (el.type === 'text' || el.type === 'emoji') ? 20 : 6;

          if (canvasPos.x >= minX - padding && canvasPos.x <= maxX + padding && canvasPos.y >= minY - padding && canvasPos.y <= maxY + padding) {
            setIsResizing(true);
            setResizeHandleType('br'); // Drag anywhere to resize bottom-right
            setResizeStartRect({ x: el.x, y: el.y, width: w, height: h });
            setResizeStartPos(canvasPos);
            e.stopPropagation();
            return;
          }
        }
      }

      // Check individual waypoint drag / leg midpoint insert on currently selected flight_route
      if (selectedElementId && !isViewer) {
        const selEl = elements[selectedElementId];
        if (selEl && !selEl.isLocked && selEl.type === 'flight_route' && selEl.points && selEl.points.length > 0) {
          const hitWpIdx = findNearestWaypointIndex(
            { x: selEl.x, y: selEl.y },
            selEl.points,
            canvasPos,
            18 / Math.max(0.35, zoom)
          );
          if (hitWpIdx !== null) {
            if (document.activeElement instanceof HTMLElement && document.activeElement.tagName === 'INPUT') {
              document.activeElement.blur();
            }
            setSelectedRouteWaypoint({ elementId: selEl.id, wpIndex: hitWpIdx });
            setDraggingRouteWaypoint({ elementId: selEl.id, wpIndex: hitWpIdx });
            setIsDrawing(false);
            e.stopPropagation();
            return;
          }
          // Check '+' midpoint insert handle on any leg
          const selData = parseFlightRouteData(selEl.text);
          const selGeom = computeFlightRouteGeometry({ x: selEl.x, y: selEl.y }, selEl.points, selData);
          const insertHitRadius = 14 / Math.max(0.35, zoom);
          for (const leg of selGeom.legs) {
            if (leg.lengthPx < 55) continue;
            if (Math.hypot(canvasPos.x - leg.midpoint.x, canvasPos.y - leg.midpoint.y) <= insertHitRadius) {
              const inserted = insertWaypointOnFlightRoute(
                { x: selEl.x, y: selEl.y },
                selEl.points,
                selData,
                leg.index,
                leg.midpoint
              );
              if (inserted) {
                if (document.activeElement instanceof HTMLElement && document.activeElement.tagName === 'INPUT') {
                  document.activeElement.blur();
                }
                const updated: WhiteboardElement = {
                  ...selEl,
                  x: inserted.origin.x,
                  y: inserted.origin.y,
                  points: inserted.points,
                  text: JSON.stringify(inserted.data),
                  updatedAt: Date.now(),
                };
                setElements(prev => ({ ...prev, [selEl.id]: updated }));
                onUpdateElement(updated);
                setSelectedRouteWaypoint({ elementId: selEl.id, wpIndex: inserted.insertedIndex });
                setDraggingRouteWaypoint({ elementId: selEl.id, wpIndex: inserted.insertedIndex });
                setIsDrawing(false);
                e.stopPropagation();
                return;
              }
            }
          }
        }
      }

      // Find clicked element (sort by zIndex & updatedAt matching render order, then search front-to-back)
      const clickedEl = Object.values(elements)
        .sort((a, b) => {
          const az = a.zIndex ?? 0;
          const bz = b.zIndex ?? 0;
          if (az !== bz) return az - bz;
          return (a.updatedAt || 0) - (b.updatedAt || 0);
        })
        .reverse()
        .find(el => {
          if (el.type === 'pencil' && el.points) {
            // Check bounding box roughly
            const xs = el.points.map(p => p.x);
            const ys = el.points.map(p => p.y);
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            return canvasPos.x >= minX - 10 && canvasPos.x <= maxX + 10 && canvasPos.y >= minY - 10 && canvasPos.y <= maxY + 10;
          }
          if ((el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route') && el.points) {
            const xs = el.points.map(p => el.x + p.x);
            const ys = el.points.map(p => el.y + p.y);
            const minX = Math.min(...xs, el.x);
            const maxX = Math.max(...xs, el.x);
            const minY = Math.min(...ys, el.y);
            const maxY = Math.max(...ys, el.y);
            if (canvasPos.x >= minX - 14 && canvasPos.x <= maxX + 14 && canvasPos.y >= minY - 14 && canvasPos.y <= maxY + 14) {
              return true;
            }
            if (el.type === 'flight_route') {
              const rData = parseFlightRouteData(el.text);
              if (rData.showLegLabels) {
                const rGeom = computeFlightRouteGeometry({ x: el.x, y: el.y }, el.points, rData);
                for (const leg of rGeom.legs) {
                  const minLegPx = leg.speedSource === 'ip_to_tgt' ? 20 : 35;
                  if (leg.lengthPx < minLegPx) continue;
                  const dh = resolveLegDogHouse(leg, rData);
                  const hitR = Math.max(dh.width, dh.height) * 0.56;
                  if (Math.hypot(canvasPos.x - dh.anchorX, canvasPos.y - dh.anchorY) <= hitR) {
                    return true;
                  }
                }
              }
            }
            return false;
          }
          if (el.type === 'mindmap') {
            return getClickedMindmapNodeIndex(el, canvasPos) !== -1;
          }
          const w = el.width || 0;
          const h = el.height || 0;
          const x1 = el.x;
          const y1 = el.y;
          const x2 = el.x + w;
          const y2 = el.y + h;
          const minX = Math.min(x1, x2);
          const maxX = Math.max(x1, x2);
          const minY = Math.min(y1, y2);
          const maxY = Math.max(y1, y2);
          
          const padding = (el.type === 'text' || el.type === 'emoji') ? 20 : 6;
          return canvasPos.x >= minX - padding && canvasPos.x <= maxX + padding && canvasPos.y >= minY - padding && canvasPos.y <= maxY + padding;
        });

      if (clickedEl) {
        setSelectedElementId(clickedEl.id);
        if (clickedEl.isLocked) {
          setSelectedMindmapBranchIndex(null);
          setIsDrawing(false); // Locked background maps/layers can be selected to unlock/delete, never dragged
          return;
        }
        if (clickedEl.type === 'mindmap') {
          const branchIdx = getClickedMindmapNodeIndex(clickedEl, canvasPos);
          if (branchIdx >= 0) {
            setSelectedMindmapBranchIndex(branchIdx);
            if (branchIdx >= 1) {
              setIsDraggingBranch(true);
              setDraggingBranchIndex(branchIdx);
              setDraggingBranchStartOffset(canvasPos);
              const initialOffset = clickedEl.nodeOffsets?.[branchIdx - 1] || { x: 0, y: 0 };
              setDraggingBranchInitialOffset(initialOffset);
              setIsDrawing(false); // Do not drag the whole mindmap
              e.stopPropagation();
              return;
            } else {
              // Dragging the center node: moves the whole mindmap
              setIsDrawing(true);
              setDragStartOffset({
                x: canvasPos.x - clickedEl.x,
                y: canvasPos.y - clickedEl.y,
              });
            }
          } else {
            setSelectedMindmapBranchIndex(null);
            setIsDrawing(true);
            setDragStartOffset({
              x: canvasPos.x - clickedEl.x,
              y: canvasPos.y - clickedEl.y,
            });
          }
        } else {
          setSelectedMindmapBranchIndex(null);
          setIsDrawing(true); // Dragging selection
          setDragStartOffset({
            x: canvasPos.x - clickedEl.x,
            y: canvasPos.y - clickedEl.y,
          });
        }
      } else {
        setSelectedElementId(null);
        setSelectedMindmapBranchIndex(null);
        setLassoStart(canvasPos);
        setLassoEnd(canvasPos);
      }
      return;
    }

    // 1b. APPEND POINT TO EXISTING POLYLINE / POLYARROW / FLIGHT_ROUTE
    if ((activeTool === 'polyline' || activeTool === 'polyarrow' || activeTool === 'flight_route') && currentElementId) {
      if (e.detail >= 2) {
        handleFinishPolyline();
        e.stopPropagation();
        return;
      }
      const el = elements[currentElementId];
      if (el && el.points) {
        const relativePos = {
          x: canvasPos.x - el.x,
          y: canvasPos.y - el.y,
        };
        const updated = {
          ...el,
          points: [...el.points, relativePos],
          updatedAt: Date.now(),
        };
        setElements(prev => ({ ...prev, [currentElementId]: updated }));
        onUpdateElement(updated);
        setIsDrawing(true);
        return;
      }
    }

    // 1c. CONNECT IP (□) OR TGT (△) DIRECTLY TO ACTIVE OR LATEST FLIGHT_ROUTE
    if ((activeTool === 'ip_marker' || activeTool === 'tgt_marker') && !placeStandaloneMarker) {
      const targetRoute = findTargetFlightRoute(elements, currentElementId, selectedElementId);
      if (targetRoute && targetRoute.points && targetRoute.points.length > 0) {
        const isActivelyDrawingTarget = Boolean(
          currentElementId && currentElementId === targetRoute.id && isDrawing
        );
        const routeData = parseFlightRouteData(targetRoute.text);
        const role = activeTool === 'ip_marker' ? 'ip' : 'tgt';
        const res = connectWaypointToFlightRoute({
          origin: { x: targetRoute.x, y: targetRoute.y },
          points: targetRoute.points,
          data: routeData,
          targetAbsPoint: canvasPos,
          role,
          isActivelyDrawing: isActivelyDrawingTarget,
        });

        const updatedRoute: WhiteboardElement = {
          ...targetRoute,
          points: res.points,
          text: JSON.stringify(res.data),
          updatedAt: Date.now(),
        };

        setElements(prev => ({ ...prev, [targetRoute.id]: updatedRoute }));
        onUpdateElement(updatedRoute);
        setSelectedElementId(targetRoute.id);
        setTacticalHoverPos(null);

        if (isActivelyDrawingTarget) {
          if (res.shouldFinishDrawing) {
            setCurrentElementId(null);
            setIsDrawing(false);
          } else {
            setIsDrawing(true);
          }
        }
        // Return to flight_route tool so the tactical subbar remains visible (1 click away from TGT or next action)
        setActiveTool('flight_route');
        e.stopPropagation();
        return;
      }
    }

    // 2. CREATING NEW ELEMENT
    setIsDrawing(true);
    const id = 'el_' + Math.random().toString(36).substring(2, 11);
    setCurrentElementId(id);

    let newEl: WhiteboardElement = {
      id,
      type: activeTool,
      x: canvasPos.x,
      y: canvasPos.y,
      color,
      fillColor: fillColor === 'transparent' ? 'transparent' : fillColor,
      strokeWidth,
      createdBy: currentUser.id,
      creatorName: currentUser.username,
      updatedAt: Date.now(),
    };

    if (activeTool === 'pencil') {
      newEl.points = [canvasPos];
    } else if (activeTool === 'polyline' || activeTool === 'polyarrow') {
      newEl.points = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
    } else if (activeTool === 'flight_route') {
      newEl.points = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
      newEl.color = color === '#1F2937' ? '#E11D48' : color;
      newEl.strokeWidth = Math.max(3, strokeWidth);
      newEl.text = JSON.stringify({
        groundSpeedKt: flightGroundSpeed,
        pxPerNm: getCalibratedPxPerNm(elements),
        tickMode: flightTickMode,
        showHalfMinuteTicks: flightHalfMinuteTicks,
        showLegLabels: true,
        routeName: `Route (${flightGroundSpeed} kt)`,
      });
    } else if (activeTool === 'rect' || activeTool === 'circle' || activeTool === 'line' || activeTool === 'arrow') {
      newEl.width = 0;
      newEl.height = 0;
    } else if (activeTool === 'text') {
      newEl.text = '';
      newEl.width = 160;
      newEl.height = 30;
    } else if (activeTool === 'sticky') {
      newEl.text = 'Notiz';
      newEl.width = 150;
      newEl.height = 150;
      // Yellow sticky note default füllung if transparent
      if (fillColor === 'transparent') {
        newEl.fillColor = '#FEF08A';
      }
    } else if (activeTool === 'mindmap') {
      newEl.text = "Hauptthema\nZweig 1\nZweig 2\nZweig 3";
      newEl.width = 280;
      newEl.height = 180;
      newEl.fillColor = '#EEF2FF';
    } else if (activeTool === 'flowchart') {
      newEl.text = "Prozess-Schritt";
      newEl.width = 180;
      newEl.height = 90;
      newEl.fillColor = '#ECFDF5';
    } else if (activeTool === 'table') {
      newEl.text = "Kopf 1 | Kopf 2\nInhalt A | Inhalt B\nInhalt C | Inhalt D";
      newEl.width = 300;
      newEl.height = 160;
    } else if (activeTool === 'emoji') {
      newEl.text = "😀";
      newEl.width = 60;
      newEl.height = 60;
    } else if (activeTool === 'gif') {
      newEl.imageUrl = "https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExdWxhN3B6cmZ5cnZudHlhd3p3NTAydWlrbmQ4NmdpcTRjNHRzNXNjdSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3NtY188QaxDdC/giphy.gif";
      newEl.width = 200;
      newEl.height = 150;
    } else if (activeTool === 'doghouse') {
      newEl.width = 190;
      newEl.height = 190;
      newEl.color = '#1E293B';
      newEl.fillColor = 'rgba(255,255,255,0.94)';
      newEl.text = JSON.stringify(DEFAULT_DOGHOUSE);
    } else if (activeTool === 'nav_ruler') {
      newEl.width = 520;
      newEl.height = 370;
      newEl.color = '#64748B';
      newEl.fillColor = 'rgba(255,255,255,0.96)';
      newEl.text = JSON.stringify(DEFAULT_NAV_RULER);
    } else if (activeTool === 'flightlog') {
      newEl.width = 580;
      newEl.height = 340;
      newEl.color = '#334155';
      newEl.fillColor = '#ffffff';
      newEl.text = JSON.stringify(DEFAULT_FLIGHTLOG);
    } else if (activeTool === 'ip_marker') {
      newEl.x = canvasPos.x - 28;
      newEl.y = canvasPos.y - 28;
      newEl.width = 56;
      newEl.height = 56;
      newEl.color = '#0F172A';
      newEl.fillColor = 'transparent';
      newEl.strokeWidth = 3;
      newEl.text = 'IP';
    } else if (activeTool === 'tgt_marker') {
      newEl.x = canvasPos.x - 31;
      newEl.y = canvasPos.y - 31;
      newEl.width = 62;
      newEl.height = 62;
      newEl.color = '#DC2626';
      newEl.fillColor = 'transparent';
      newEl.strokeWidth = 3;
      newEl.text = 'TGT';
    }

    setElements(prev => ({ ...prev, [id]: newEl }));
  };

  // Pointer/Mouse Move
  const handlePointerMove = (e: React.PointerEvent) => {
    // Throttled cursor update
    onSendCursor(e.clientX, e.clientY);

    if (isPanning) {
      setPanOffset({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      });
      return;
    }

    if (isViewer) return;

    const canvasPos = clientToCanvas(e.clientX, e.clientY);

    if (isCalibratingMap) {
      if (calPoint1 && !calPoint2) {
        setCalHoverPos(canvasPos);
      }
      return;
    }

    // Live hover preview when placing IP (□) or TGT (△) onto a flight_route
    if ((activeTool === 'ip_marker' || activeTool === 'tgt_marker') && !placeStandaloneMarker) {
      const activeDrawingRoute =
        currentElementId && isDrawing && elements[currentElementId]?.type === 'flight_route'
          ? elements[currentElementId]
          : null;
      if (activeDrawingRoute && activeDrawingRoute.points) {
        setElements(prev => {
          const el = prev[activeDrawingRoute.id];
          if (!el || !el.points) return prev;
          const nextPts = [...el.points];
          nextPts[nextPts.length - 1] = { x: canvasPos.x - el.x, y: canvasPos.y - el.y };
          return { ...prev, [el.id]: { ...el, points: nextPts, updatedAt: Date.now() } };
        });
        return;
      }
      setTacticalHoverPos(canvasPos);
    }

    // Lasso Selection Frame Dragging
    if (lassoStart) {
      setLassoEnd(canvasPos);
      return;
    }

    // Dragging a single waypoint on a selected flight_route (live geometry & tickmark recalculation)
    if (draggingRouteWaypoint) {
      const routeEl = elements[draggingRouteWaypoint.elementId];
      if (routeEl && !routeEl.isLocked && routeEl.type === 'flight_route' && routeEl.points) {
        const moved = moveWaypointOnFlightRoute(
          { x: routeEl.x, y: routeEl.y },
          routeEl.points,
          draggingRouteWaypoint.wpIndex,
          canvasPos
        );
        const updated: WhiteboardElement = {
          ...routeEl,
          x: moved.origin.x,
          y: moved.origin.y,
          points: moved.points,
          updatedAt: Date.now(),
        };
        setElements(prev => ({ ...prev, [routeEl.id]: updated }));
      }
      return;
    }

    // If we are actively resizing an element
    if (isResizing && selectedElementId && resizeStartRect && resizeStartPos) {
      const el = elements[selectedElementId];
      if (el && !el.isLocked) {
        const deltaX = canvasPos.x - resizeStartPos.x;
        const deltaY = canvasPos.y - resizeStartPos.y;

        let newX = resizeStartRect.x;
        let newY = resizeStartRect.y;
        let newWidth = resizeStartRect.width;
        let newHeight = resizeStartRect.height;

        const minSize = 25; // minimum allowed size for items

        if (resizeHandleType === 'br') {
          newWidth = Math.max(minSize, resizeStartRect.width + deltaX);
          newHeight = Math.max(minSize, resizeStartRect.height + deltaY);
        } else if (resizeHandleType === 'bl') {
          newWidth = Math.max(minSize, resizeStartRect.width - deltaX);
          newHeight = Math.max(minSize, resizeStartRect.height + deltaY);
          if (newWidth > minSize) {
            newX = resizeStartRect.x + deltaX;
          }
        } else if (resizeHandleType === 'tr') {
          newWidth = Math.max(minSize, resizeStartRect.width + deltaX);
          newHeight = Math.max(minSize, resizeStartRect.height - deltaY);
          if (newHeight > minSize) {
            newY = resizeStartRect.y + deltaY;
          }
        } else if (resizeHandleType === 'tl') {
          newWidth = Math.max(minSize, resizeStartRect.width - deltaX);
          newHeight = Math.max(minSize, resizeStartRect.height - deltaY);
          if (newWidth > minSize) newX = resizeStartRect.x + deltaX;
          if (newHeight > minSize) newY = resizeStartRect.y + deltaY;
        }

        const updated: WhiteboardElement = {
          ...el,
          x: newX,
          y: newY,
          width: newWidth,
          height: newHeight,
          updatedAt: Date.now(),
        };

        setElements(prev => ({ ...prev, [selectedElementId]: updated }));
      }
      return;
    }

    // If we are rotating an element
    if (isRotating && selectedElementId && rotationCenter) {
      const el = elements[selectedElementId];
      if (el && !el.isLocked) {
        const dx = canvasPos.x - rotationCenter.x;
        const dy = canvasPos.y - rotationCenter.y;
        
        let angleRad = Math.atan2(dy, dx);
        let angleDeg = angleRad * (180 / Math.PI);
        
        // Adjust because top center handle is at -90 degrees
        angleDeg = angleDeg + 90;
        
        if (angleDeg < 0) angleDeg += 360;
        
        // Round to nearest 15 degrees if Shift is pressed for nice snapping!
        if (shiftPressed || e.shiftKey) {
          angleDeg = Math.round(angleDeg / 15) * 15;
        }

        const updated: WhiteboardElement = {
          ...el,
          angle: angleDeg % 360,
          updatedAt: Date.now(),
        };

        setElements(prev => ({ ...prev, [selectedElementId]: updated }));
      }
      return;
    }

    // If we are actively dragging a mindmap branch
    if (isDraggingBranch && selectedElementId && draggingBranchIndex !== null && draggingBranchStartOffset && draggingBranchInitialOffset) {
      const el = elements[selectedElementId];
      if (el) {
        const deltaX = canvasPos.x - draggingBranchStartOffset.x;
        const deltaY = canvasPos.y - draggingBranchStartOffset.y;

        const newOffsetX = draggingBranchInitialOffset.x + deltaX;
        const newOffsetY = draggingBranchInitialOffset.y + deltaY;

        const nodeOffsets = [...(el.nodeOffsets || [])];
        const lines = (el.text || '').split('\n');
        const branchCount = Math.max(0, lines.length - 1);
        while (nodeOffsets.length < branchCount) {
          nodeOffsets.push({ x: 0, y: 0 });
        }
        nodeOffsets[draggingBranchIndex - 1] = { x: newOffsetX, y: newOffsetY };

        const updated: WhiteboardElement = {
          ...el,
          nodeOffsets,
          updatedAt: Date.now(),
        };

        setElements(prev => ({ ...prev, [selectedElementId]: updated }));
      }
      return;
    }

    if (!isDrawing) return;

    // 1. DRAGGING / MOVING SELECTED ELEMENT
    if (activeTool === 'select' && selectedElementId) {
      const el = elements[selectedElementId];
      if (!el || el.isLocked) return;

      const deltaX = canvasPos.x - dragStartOffset.x - el.x;
      const deltaY = canvasPos.y - dragStartOffset.y - el.y;

      const updated: WhiteboardElement = {
        ...el,
        x: canvasPos.x - dragStartOffset.x,
        y: canvasPos.y - dragStartOffset.y,
        updatedAt: Date.now(),
      };

      // Move points as well if pencil freehand
      if (el.type === 'pencil' && el.points) {
        updated.points = el.points.map(p => ({
          x: p.x + deltaX,
          y: p.y + deltaY,
        }));
      }

      setElements(prev => ({ ...prev, [selectedElementId]: updated }));
      return;
    }

    // 2. EXPANDING CREATED ELEMENT
    if (!currentElementId) return;

    setElements(prev => {
      const el = prev[currentElementId];
      if (!el) return prev;

      const updated: WhiteboardElement = { ...el, updatedAt: Date.now() };

      if (el.type === 'pencil' && el.points) {
        const lastPoint = el.points[el.points.length - 1];
        // Throttle point addition by minimum 2px movement to maintain smooth high performance and avoid memory overflow
        if (lastPoint) {
          const dx = canvasPos.x - lastPoint.x;
          const dy = canvasPos.y - lastPoint.y;
          if (dx * dx + dy * dy < 4) {
            return prev;
          }
        }
        updated.points = [...el.points, canvasPos];
      } else if ((el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route') && el.points) {
        // Update the LAST point to track the cursor for real-time segments & live time tickmarks!
        const lastIdx = el.points.length - 1;
        const relativePos = {
          x: canvasPos.x - el.x,
          y: canvasPos.y - el.y,
        };
        const newPoints = [...el.points];
        newPoints[lastIdx] = relativePos;
        updated.points = newPoints;
      } else if (el.type === 'rect' || el.type === 'circle' || el.type === 'line' || el.type === 'arrow' || el.type === 'sticky' || el.type === 'mindmap' || el.type === 'flowchart' || el.type === 'table' || el.type === 'gif' || el.type === 'doghouse' || el.type === 'nav_ruler' || el.type === 'flightlog') {
        // Calculate width and height dynamically based on drag coordinates
        updated.width = canvasPos.x - el.x;
        updated.height = canvasPos.y - el.y;
      }

      return { ...prev, [currentElementId]: updated };
    });
  };

  // Pointer/Mouse Up
  const handlePointerUp = (e?: React.PointerEvent) => {
    if (e) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch (err) {}
    }

    if (isPanning) {
      setIsPanning(false);
      return;
    }

    if (lassoStart && lassoEnd) {
      const x1 = Math.min(lassoStart.x, lassoEnd.x);
      const x2 = Math.max(lassoStart.x, lassoEnd.x);
      const y1 = Math.min(lassoStart.y, lassoEnd.y);
      const y2 = Math.max(lassoStart.y, lassoEnd.y);
      
      const width = x2 - x1;
      const height = y2 - y1;
      
      // If the drag was actually a drag (not just a tiny click)
      if (width > 5 && height > 5) {
        // Find an element inside the box
        const foundEl = Object.values(elements).find(el => {
          let cx = el.x;
          let cy = el.y;
          if (el.type === 'pencil' && el.points && el.points.length > 0) {
            cx = el.points[0].x;
            cy = el.points[0].y;
          } else {
            const w = el.width || 0;
            const h = el.height || 0;
            cx = el.x + w / 2;
            cy = el.y + h / 2;
          }
          return cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
        });
        
        if (foundEl) {
          setSelectedElementId(foundEl.id);
        }
      }
      
      setLassoStart(null);
      setLassoEnd(null);
      return;
    }

    if (isResizing) {
      if (selectedElementId && elements[selectedElementId]) {
        onUpdateElement(elements[selectedElementId]);
      }
      setIsResizing(false);
      setResizeHandleType(null);
      setResizeStartRect(null);
      setResizeStartPos(null);
      return;
    }

    if (isRotating) {
      if (selectedElementId && elements[selectedElementId]) {
        onUpdateElement(elements[selectedElementId]);
      }
      setIsRotating(false);
      setRotationStartPos(null);
      setRotationCenter(null);
      return;
    }

    if (isDraggingBranch) {
      if (selectedElementId && elements[selectedElementId]) {
        onUpdateElement(elements[selectedElementId]);
      }
      setIsDraggingBranch(false);
      setDraggingBranchIndex(null);
      setDraggingBranchStartOffset(null);
      setDraggingBranchInitialOffset(null);
      return;
    }

    if (draggingRouteWaypoint) {
      const updatedRoute = elements[draggingRouteWaypoint.elementId];
      if (updatedRoute) {
        onUpdateElement(updatedRoute);
      }
      setDraggingRouteWaypoint(null);
      return;
    }

    if (!isDrawing) return;

    const activeId = currentElementId || selectedElementId;
    if (activeId) {
      const existingEl = elements[activeId];
      const isActivePolyDraw =
        activeId === currentElementId &&
        Boolean(existingEl && (existingEl.type === 'polyline' || existingEl.type === 'polyarrow' || existingEl.type === 'flight_route'));

      let savedElement: WhiteboardElement | null = existingEl || null;

      if (!isActivePolyDraw && existingEl) {
        let updated = { ...existingEl };

        // Normalizing negative widths/heights so bounding boxes are positive
        if (existingEl.type === 'rect' || existingEl.type === 'circle' || existingEl.type === 'sticky' || existingEl.type === 'mindmap' || existingEl.type === 'flowchart' || existingEl.type === 'table' || existingEl.type === 'gif' || existingEl.type === 'doghouse' || existingEl.type === 'nav_ruler' || existingEl.type === 'flightlog') {
          const w = existingEl.width || 0;
          const h = existingEl.height || 0;
          if (w < 0 || h < 0) {
            updated.x = w < 0 ? existingEl.x + w : existingEl.x;
            updated.y = h < 0 ? existingEl.y + h : existingEl.y;
            updated.width = Math.abs(w);
            updated.height = Math.abs(h);
          }
        }

        savedElement = updated;
        setElements(prev => (prev[activeId] ? { ...prev, [activeId]: updated } : prev));
      }

      if (!isActivePolyDraw) {
        setIsDrawing(false);
      }

      if (savedElement) {
        onUpdateElement(savedElement);

        const elToEdit = savedElement as WhiteboardElement;
        // Start text editing immediately on pointerUp for newly created text-bearing elements
        if (activeId === currentElementId) {
          if (elToEdit.type === 'text') {
            setEditingTextId(activeId);
            setEditTextValue('');
            setEditingBranchIndex(null);
          } else if (elToEdit.type === 'mindmap' || elToEdit.type === 'flowchart' || elToEdit.type === 'table' || elToEdit.type === 'emoji' || elToEdit.type === 'gif' || elToEdit.type === 'sticky') {
            setEditingTextId(activeId);
            setEditingBranchIndex(null);
            setEditTextValue(elToEdit.type === 'gif' ? (elToEdit.imageUrl || '') : (elToEdit.text || ''));
          }
        }
      }

      if (!isActivePolyDraw) {
        setCurrentElementId(null);
      }
    } else {
      setIsDrawing(false);
      setCurrentElementId(null);
    }
  };

  // Double-click on a leg's Dog House: straighten it upright (0°) and open inline field editing right on the map
  const handleLegDogHouseDoubleClick = (elementId: string, legIndex: number) => {
    if (isViewer) return;
    const el = elements[elementId];
    if (!el || el.type !== 'flight_route') return;

    const currentData = parseFlightRouteData(el.text);
    const straightenedData = toggleLegDogHouseUpright(currentData, legIndex, true);
    const updated: WhiteboardElement = {
      ...el,
      text: JSON.stringify(straightenedData),
      updatedAt: Date.now(),
    };
    setElements(prev => ({ ...prev, [elementId]: updated }));
    onUpdateElement(updated);
    setSelectedElementId(elementId);
    setEditingRouteLeg({ elementId, legIndex });
  };

  // Triggered when double-clicking elements (for in-place text edits)
  const handleElementDoubleClick = (el: WhiteboardElement, e: React.MouseEvent) => {
    if (isViewer) return;

    if (el.type === 'doghouse' || el.type === 'nav_ruler' || el.type === 'flightlog' || el.type === 'flight_route') {
      setFlightEditorId(el.id);
      e.stopPropagation();
      return;
    }

    const canvasPos = clientToCanvas(e.clientX, e.clientY);

    if (el.type === 'mindmap') {
      const nodeIndex = getClickedMindmapNodeIndex(el, canvasPos);
      if (nodeIndex >= 0) {
        setEditingTextId(el.id);
        setEditingBranchIndex(nodeIndex);
        setSelectedMindmapBranchIndex(nodeIndex);
        const lines = (el.text || '').split('\n');
        setEditTextValue(lines[nodeIndex] || '');
        e.stopPropagation();
        return;
      }
    }

    if (el.type === 'text' || el.type === 'sticky' || el.type === 'mindmap' || el.type === 'flowchart' || el.type === 'table' || el.type === 'emoji' || el.type === 'gif' || el.type === 'rect' || el.type === 'circle' || el.type === 'ip_marker' || el.type === 'tgt_marker') {
      setEditingTextId(el.id);
      setEditingBranchIndex(null);
      setEditTextValue(el.type === 'gif' ? (el.imageUrl || '') : (el.text || ''));
    }
  };

  // Right-click Context Menu Handler
  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isViewer) return;

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    const canvasPos = clientToCanvas(clientX, clientY);

    // Find if we right-clicked an element or a specific mindmap branch
    let clickedElId: string | null = null;
    let clickedBranchIdx: number | null = null;

    const sortedEls = Object.values(elements).sort((a, b) => (b.zIndex ?? 0) - (a.zIndex ?? 0));
    for (const el of sortedEls) {
      if (el.type === 'mindmap') {
        const branchIdx = getClickedMindmapNodeIndex(el, canvasPos);
        if (branchIdx >= 0) {
          clickedElId = el.id;
          clickedBranchIdx = branchIdx;
          break;
        }
      } else {
        const w = el.width || 0;
        const h = el.height || 0;
        const minX = w < 0 ? el.x + w : el.x;
        const maxX = w < 0 ? el.x : el.x + w;
        const minY = h < 0 ? el.y + h : el.y;
        const maxY = h < 0 ? el.y : el.y + h;
        if (canvasPos.x >= minX && canvasPos.x <= maxX && canvasPos.y >= minY && canvasPos.y <= maxY) {
          clickedElId = el.id;
          break;
        }
      }
    }

    if (clickedElId) {
      setSelectedElementId(clickedElId);
      if (clickedBranchIdx !== null) {
        setSelectedMindmapBranchIndex(clickedBranchIdx);
      } else {
        setSelectedMindmapBranchIndex(null);
      }
    } else {
      setSelectedElementId(null);
      setSelectedMindmapBranchIndex(null);
    }

    setContextMenu({
      x: clientX,
      y: clientY,
      canvasX: canvasPos.x,
      canvasY: canvasPos.y,
      elementId: clickedElId,
      mindmapBranchIndex: clickedBranchIdx,
    });
  };

  function handleFinishEditingText() {
    if (!editingTextId) return;

    const el = elements[editingTextId];
    if (el) {
      const trimmedText = editTextValue.trim();
      
      if (el.type === 'mindmap' && editingBranchIndex !== null) {
        const lines = (el.text || '').split('\n');
        while (lines.length <= editingBranchIndex) {
          lines.push('');
        }
        lines[editingBranchIndex] = trimmedText || (editingBranchIndex === 0 ? 'Hauptthema' : `Zweig ${editingBranchIndex}`);
        const newText = lines.join('\n');

        const updated: WhiteboardElement = {
          ...el,
          text: newText,
          updatedAt: Date.now(),
        };

        setElements(prev => ({ ...prev, [editingTextId]: updated }));
        onUpdateElement(updated);
      } else {
        // If a text element was newly created and left empty, clean it up
        if (el.type === 'text' && !trimmedText && (el.text === '' || el.text === 'Text' || el.text === 'Doppelklick zum Editieren')) {
          setElements(prev => {
            const next = { ...prev };
            delete next[editingTextId];
            return next;
          });
          onDeleteElement(editingTextId);
        } else {
          const updated: WhiteboardElement = {
            ...el,
            text: el.type === 'gif' ? '' : (trimmedText || (el.type === 'text' ? 'Text' : 'Leere Notiz')),
            updatedAt: Date.now(),
          };
          if (el.type === 'gif') {
            updated.imageUrl = trimmedText || el.imageUrl;
          }
          setElements(prev => ({ ...prev, [editingTextId]: updated }));
          onUpdateElement(updated);
        }
      }
    }

    setEditingTextId(null);
    setEditingBranchIndex(null);
    setEditTextValue('');
  };

  const handleFinishPolyline = () => {
    if (currentElementId) {
      const el = elements[currentElementId];
      if (el && (el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route') && el.points) {
        let finalPoints = [...el.points];
        if (finalPoints.length > 2) {
          finalPoints.pop();
        }
        // Clean up duplicate/almost identical consecutive points at the end resulting from double clicks
        while (finalPoints.length > 1) {
          const last = finalPoints[finalPoints.length - 1];
          const prev = finalPoints[finalPoints.length - 2];
          const dist = Math.hypot(last.x - prev.x, last.y - prev.y);
          if (dist < 12) {
            finalPoints.pop();
          } else {
            break;
          }
        }
        const updated = {
          ...el,
          points: finalPoints,
          updatedAt: Date.now()
        };
        setElements(prev => ({ ...prev, [currentElementId]: updated }));
        onUpdateElement(updated);
      }
      setCurrentElementId(null);
      setIsDrawing(false);
    }
  };

  const handleUpdateElementStyle = (fillColor: string, strokeColor?: string) => {
    if (!editingTextId) return;
    const el = elements[editingTextId];
    if (el) {
      const updated: WhiteboardElement = {
        ...el,
        fillColor: fillColor,
        color: strokeColor || el.color,
        updatedAt: Date.now()
      };
      setElements(prev => ({ ...prev, [editingTextId]: updated }));
      onUpdateElement(updated);
    }
  };

  const handleUpdateStickyColor = (colorHex: string) => {
    handleUpdateElementStyle(colorHex);
  };

  const handleUpdateSelectedElementStyle = (strokeColor?: string, fillColorVal?: string, sWidth?: number, shape?: string) => {
    if (!selectedElementId) return;
    const el = elements[selectedElementId];
    if (el) {
      const updated: WhiteboardElement = {
        ...el,
        updatedAt: Date.now()
      };

      if (el.type === 'mindmap' && selectedMindmapBranchIndex !== null) {
        const lines = (el.text || '').split('\n');
        const maxIndex = Math.max(0, lines.length - 1);

        if (strokeColor !== undefined) {
          const nodeColors = [...(el.nodeColors || [])];
          while (nodeColors.length <= maxIndex) {
            nodeColors.push(el.color || '#6366F1');
          }
          nodeColors[selectedMindmapBranchIndex] = strokeColor;
          updated.nodeColors = nodeColors;
        }

        if (fillColorVal !== undefined) {
          const nodeFillColors = [...(el.nodeFillColors || [])];
          while (nodeFillColors.length <= maxIndex) {
            nodeFillColors.push('');
          }
          nodeFillColors[selectedMindmapBranchIndex] = fillColorVal;
          updated.nodeFillColors = nodeFillColors;
        }

        if (shape !== undefined) {
          const nodeShapes = [...(el.nodeShapes || [])];
          while (nodeShapes.length <= maxIndex) {
            nodeShapes.push('rect');
          }
          nodeShapes[selectedMindmapBranchIndex] = shape;
          updated.nodeShapes = nodeShapes;
        }
      } else {
        if (strokeColor !== undefined) {
          if (el.fillColor === el.color) {
            updated.fillColor = strokeColor;
          } else if (el.fillColor && el.fillColor.startsWith(el.color) && el.fillColor.endsWith('25')) {
            updated.fillColor = strokeColor + '25';
          }
          updated.color = strokeColor;
        }
        if (fillColorVal !== undefined) updated.fillColor = fillColorVal;
        if (sWidth !== undefined) updated.strokeWidth = sWidth;
      }

      setElements(prev => ({ ...prev, [selectedElementId]: updated }));
      onUpdateElement(updated);
    }
  };

  const handleSaveSlide = (elementId: string, nodeIndex: number, slide: SlideContent) => {
    const el = elements[elementId];
    if (el) {
      const nodeSlides = { ...(el.nodeSlides || {}) };
      nodeSlides[nodeIndex.toString()] = slide;
      const updated: WhiteboardElement = {
        ...el,
        nodeSlides,
        updatedAt: Date.now(),
      };
      setElements(prev => ({ ...prev, [elementId]: updated }));
      onUpdateElement(updated);
    }
  };

  const handleBringToFront = () => {
    if (!selectedElementId) return;
    const el = elements[selectedElementId];
    if (el) {
      const allZ = Object.values(elements).map(e => e.zIndex || 0);
      const maxZ = allZ.length > 0 ? Math.max(...allZ) : 0;
      const updated: WhiteboardElement = { ...el, zIndex: maxZ + 1, updatedAt: Date.now() };
      setElements(prev => ({ ...prev, [selectedElementId]: updated }));
      onUpdateElement(updated);
    }
  };

  const handleSendToBack = () => {
    if (!selectedElementId) return;
    const el = elements[selectedElementId];
    if (el) {
      const allZ = Object.values(elements).map(e => e.zIndex || 0);
      const minZ = allZ.length > 0 ? Math.min(...allZ) : 0;
      const updated: WhiteboardElement = { ...el, zIndex: minZ - 1, updatedAt: Date.now() };
      setElements(prev => ({ ...prev, [selectedElementId]: updated }));
      onUpdateElement(updated);
    }
  };

  const handleBringForward = () => {
    if (!selectedElementId) return;
    const el = elements[selectedElementId];
    if (el) {
      const sorted = Object.values(elements).sort((a, b) => {
        const az = a.zIndex ?? 0;
        const bz = b.zIndex ?? 0;
        if (az !== bz) return az - bz;
        return (a.updatedAt || 0) - (b.updatedAt || 0);
      });
      const currentIndex = sorted.findIndex(e => e.id === el.id);
      if (currentIndex !== -1 && currentIndex < sorted.length - 1) {
        const nextEl = sorted[currentIndex + 1];
        const nextZ = nextEl.zIndex ?? 0;
        const updated: WhiteboardElement = { ...el, zIndex: nextZ + 1, updatedAt: Date.now() };
        setElements(prev => ({ ...prev, [selectedElementId]: updated }));
        onUpdateElement(updated);
      }
    }
  };

  const handleSendBackward = () => {
    if (!selectedElementId) return;
    const el = elements[selectedElementId];
    if (el) {
      const sorted = Object.values(elements).sort((a, b) => {
        const az = a.zIndex ?? 0;
        const bz = b.zIndex ?? 0;
        if (az !== bz) return az - bz;
        return (a.updatedAt || 0) - (b.updatedAt || 0);
      });
      const currentIndex = sorted.findIndex(e => e.id === el.id);
      if (currentIndex > 0) {
        const prevEl = sorted[currentIndex - 1];
        const prevZ = prevEl.zIndex ?? 0;
        const updated: WhiteboardElement = { ...el, zIndex: prevZ - 1, updatedAt: Date.now() };
        setElements(prev => ({ ...prev, [selectedElementId]: updated }));
        onUpdateElement(updated);
      }
    }
  };

  // Helper to calculate arrowhead polygon points
  const getArrowheadPoints = (x1: number, y1: number, x2: number, y2: number) => {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const len = 15;
    const x3 = x2 - len * Math.cos(angle - Math.PI / 6);
    const y3 = y2 - len * Math.sin(angle - Math.PI / 6);
    const x4 = x2 - len * Math.cos(angle + Math.PI / 6);
    const y4 = y2 - len * Math.sin(angle + Math.PI / 6);
    return `${x2},${y2} ${x3},${y3} ${x4},${y4}`;
  };

  return (
    <div 
      id="canvas-container"
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onContextMenu={handleContextMenu}
      onDoubleClick={(e) => {
        if (currentElementId) {
          const el = elements[currentElementId];
          if (el && (el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route')) {
            e.stopPropagation();
            handleFinishPolyline();
            return;
          }
        }
        // Detect double-click on any flight_route leg Dog House (immune to setPointerCapture retargeting)
        if (!isViewer) {
          const canvasPos = clientToCanvas(e.clientX, e.clientY);
          const routes = Object.values(elements)
            .filter((el) => el.type === 'flight_route' && el.points && el.points.length > 1)
            .sort((a, b) => ((b.zIndex ?? 0) - (a.zIndex ?? 0)) || ((b.updatedAt || 0) - (a.updatedAt || 0)));
          for (const route of routes) {
            const rData = parseFlightRouteData(route.text);
            if (!rData.showLegLabels) continue;
            const rGeom = computeFlightRouteGeometry({ x: route.x, y: route.y }, route.points || [], rData);
            for (const leg of rGeom.legs) {
              if (leg.lengthPx < 85) continue;
              const dh = resolveLegDogHouse(leg, rData);
              const hitR = Math.max(dh.width, dh.height) * 0.6;
              if (Math.hypot(canvasPos.x - dh.anchorX, canvasPos.y - dh.anchorY) <= hitR) {
                e.stopPropagation();
                handleLegDogHouseDoubleClick(route.id, leg.index);
                return;
              }
            }
          }
        }
      }}
      className={`flex-1 relative overflow-hidden bg-slate-50 select-none ${
        activeTool === 'pan' || spacePressed 
          ? 'cursor-grab active:cursor-grabbing' 
          : activeTool === 'select' 
          ? 'cursor-default' 
          : 'cursor-crosshair'
      }`}
    >
      {/* Hidden input for local manual image uploads */}
      <input
        ref={imageUploadRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Active Drawer Real-time Indicator Badge */}
      {activeDrawer && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 bg-slate-900/90 text-white text-xs px-4 py-2 rounded-full shadow-xl backdrop-blur-md border border-slate-700/60 pointer-events-auto">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="font-medium">
            ✏️ Stift-Rechte aktiv bei: <strong className="text-emerald-300 font-bold">{activeDrawer.username}</strong>
          </span>
          {isAdmin && activeDrawer.userId !== currentUser.id && onClaimDrawingLock && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClaimDrawingLock();
              }}
              className="ml-2 px-2.5 py-0.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-[10px] rounded-lg transition-all cursor-pointer shadow-xs"
              title="Stift-Rechte als Admin übernehmen"
            >
              Übernehmen
            </button>
          )}
        </div>
      )}

      {/* Lock Notice Warning for Non-Admins */}
      {showLockNotice && !canDraw && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 flex flex-col sm:flex-row items-center gap-3 bg-amber-500 text-slate-950 text-xs px-4 py-3 rounded-2xl shadow-2xl border border-amber-300 animate-in fade-in slide-in-from-top-2 pointer-events-auto">
          <div className="flex items-center gap-2 font-bold">
            <Lock className="w-4 h-4 text-slate-950 shrink-0" />
            <span>Hole dir zuerst die Stift-Rechte zum Zeichnen!</span>
          </div>
          {onClaimDrawingLock && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClaimDrawingLock();
                setShowLockNotice(false);
              }}
              className="px-3.5 py-1.5 bg-slate-950 text-white hover:bg-slate-800 font-extrabold text-xs rounded-xl shadow-md transition-all cursor-pointer shrink-0"
            >
              ✏️ Stift jetzt holen
            </button>
          )}
          <button
            onClick={() => setShowLockNotice(false)}
            className="p-1 hover:bg-amber-600/50 rounded-lg text-slate-950 cursor-pointer ml-1"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Connection Offline Status indicator overlay banner */}
      {isOffline && (
        <div className="absolute top-4 left-4 z-40 bg-amber-500 text-white font-bold text-xs px-3 py-1.5 rounded-full shadow-lg flex items-center gap-2 animate-pulse">
          <CloudOff className="w-4 h-4" />
          Offline-Modus aktiv — Änderungen werden lokal gesichert
        </div>
      )}

      {/* SVG Infinity Workspace Canvas Layer */}
      <svg className="absolute inset-0 w-full h-full pointer-events-none">
        <g transform={`translate(${panOffset.x}, ${panOffset.y}) scale(${zoom})`}>
          
          {/* Subtle Grid Pattern for infinite canvas layout */}
          <defs>
            <pattern id="grid-pattern" width="32" height="32" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="1" fill="#cbd5e1" />
            </pattern>
          </defs>
          <rect 
            x="-50000" 
            y="-50000" 
            width="100000" 
            height="100000" 
            fill="url(#grid-pattern)" 
          />

          {/* Draw Board Elements */}
          {Object.values(elements)
            .sort((a, b) => {
              const az = a.zIndex ?? 0;
              const bz = b.zIndex ?? 0;
              if (az !== bz) return az - bz;
              return (a.updatedAt || 0) - (b.updatedAt || 0);
            })
            .map((el) => {
            const isSelected = el.id === selectedElementId;
            const w = el.width || 0;
            const h = el.height || 0;
            const angle = el.angle || 0;

            // Calculate center for rotation transform
            let cx = el.x + w / 2;
            let cy = el.y + h / 2;
            if (el.type === 'pencil' && el.points && el.points.length > 0) {
              const xs = el.points.map(p => p.x);
              const ys = el.points.map(p => p.y);
              const minX = Math.min(...xs, el.x);
              const maxX = Math.max(...xs, el.x);
              const minY = Math.min(...ys, el.y);
              const maxY = Math.max(...ys, el.y);
              cx = (minX + maxX) / 2;
              cy = (minY + maxY) / 2;
            } else if ((el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route') && el.points && el.points.length > 0) {
              const xs = el.points.map(p => el.x + p.x);
              const ys = el.points.map(p => el.y + p.y);
              const minX = Math.min(...xs, el.x);
              const maxX = Math.max(...xs, el.x);
              const minY = Math.min(...ys, el.y);
              const maxY = Math.max(...ys, el.y);
              cx = (minX + maxX) / 2;
              cy = (minY + maxY) / 2;
            }

            return (
              <g 
                key={el.id} 
                className="pointer-events-auto"
                onDoubleClick={(e) => handleElementDoubleClick(el, e)}
                transform={angle ? `rotate(${angle}, ${cx}, ${cy})` : undefined}
              >
                {/* 1. Pencil Stroke */}
                {el.type === 'pencil' && el.points && (
                  <path
                    d={getSvgPathFromPoints(el.points)}
                    fill="none"
                    stroke={el.color}
                    strokeWidth={el.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* 2. Rectangle */}
                {el.type === 'rect' && (
                  <g>
                    <rect
                      x={w < 0 ? el.x + w : el.x}
                      y={h < 0 ? el.y + h : el.y}
                      width={Math.abs(w)}
                      height={Math.abs(h)}
                      stroke={el.color}
                      fill={el.fillColor || 'transparent'}
                      strokeWidth={el.strokeWidth}
                      rx="4"
                    />
                    {(el.text || editingTextId === el.id) && (
                      <foreignObject
                        x={(w < 0 ? el.x + w : el.x) + 8}
                        y={(h < 0 ? el.y + h : el.y) + 8}
                        width={Math.max(1, Math.abs(w) - 16)}
                        height={Math.max(1, Math.abs(h) - 16)}
                        className="pointer-events-none"
                      >
                        <div 
                          className="text-xs font-semibold text-center flex items-center justify-center h-full break-words leading-normal select-none overflow-hidden font-sans whitespace-pre-wrap"
                          style={{ color: el.color === '#1F2937' || el.color === 'charcoal' ? '#1e293b' : el.color }}
                        >
                          {editingTextId === el.id ? editTextValue : el.text}
                        </div>
                      </foreignObject>
                    )}
                  </g>
                )}

                {/* 3. Circle */}
                {el.type === 'circle' && (
                  <g>
                    <ellipse
                      cx={el.x + w / 2}
                      cy={el.y + h / 2}
                      rx={Math.abs(w / 2)}
                      ry={Math.abs(h / 2)}
                      stroke={el.color}
                      fill={el.fillColor || 'transparent'}
                      strokeWidth={el.strokeWidth}
                    />
                    {(el.text || editingTextId === el.id) && (
                      <foreignObject
                        x={(w < 0 ? el.x + w : el.x) + Math.abs(w) * 0.15}
                        y={(h < 0 ? el.y + h : el.y) + Math.abs(h) * 0.15}
                        width={Math.max(1, Math.abs(w) * 0.7)}
                        height={Math.max(1, Math.abs(h) * 0.7)}
                        className="pointer-events-none"
                      >
                        <div 
                          className="text-xs font-semibold text-center flex items-center justify-center h-full break-words leading-normal select-none overflow-hidden font-sans whitespace-pre-wrap"
                          style={{ color: el.color === '#1F2937' || el.color === 'charcoal' ? '#1e293b' : el.color }}
                        >
                          {editingTextId === el.id ? editTextValue : el.text}
                        </div>
                      </foreignObject>
                    )}
                  </g>
                )}

                {/* 4. Straight Line */}
                {el.type === 'line' && (
                  <line
                    x1={el.x}
                    y1={el.y}
                    x2={el.x + w}
                    y2={el.y + h}
                    stroke={el.color}
                    strokeWidth={el.strokeWidth}
                    strokeLinecap="round"
                  />
                )}

                {/* 5. Directed Arrow */}
                {el.type === 'arrow' && (
                  <g>
                    <line
                      x1={el.x}
                      y1={el.y}
                      x2={el.x + w}
                      y2={el.y + h}
                      stroke={el.color}
                      strokeWidth={el.strokeWidth}
                      strokeLinecap="round"
                    />
                    {/* Only draw arrow tip if arrow length is substantial */}
                    {(Math.abs(w) > 5 || Math.abs(h) > 5) && (
                      <polygon
                        points={getArrowheadPoints(el.x, el.y, el.x + w, el.y + h)}
                        fill={el.color}
                      />
                    )}
                  </g>
                )}

                {/* 5a. Polyline */}
                {el.type === 'polyline' && el.points && el.points.length > 0 && (
                  <path
                    d={el.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${el.x + p.x} ${el.y + p.y}`).join(' ') + (el.fillColor && el.fillColor !== 'transparent' ? ' Z' : '')}
                    fill={el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'none'}
                    stroke={el.color}
                    strokeWidth={el.strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* 5b. Polyarrow */}
                {el.type === 'polyarrow' && el.points && el.points.length > 0 && (
                  <g>
                    <path
                      d={el.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${el.x + p.x} ${el.y + p.y}`).join(' ') + (el.fillColor && el.fillColor !== 'transparent' ? ' Z' : '')}
                      fill={el.fillColor && el.fillColor !== 'transparent' ? el.fillColor : 'none'}
                      stroke={el.color}
                      strokeWidth={el.strokeWidth}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {el.points.length > 1 && (
                      <polygon
                        points={(() => {
                          const lastIdx = el.points.length - 1;
                          const p1 = el.points[lastIdx - 1];
                          const p2 = el.points[lastIdx];
                          return getArrowheadPoints(el.x + p1.x, el.y + p1.y, el.x + p2.x, el.y + p2.y);
                        })()}
                        fill={el.color}
                      />
                    )}
                  </g>
                )}

                {/* 6. Text element */}
                {el.type === 'text' && (
                  <text
                    x={el.x}
                    y={el.y + 18}
                    fill={el.color}
                    fontSize="15px"
                    fontWeight="500"
                    fontFamily="sans-serif"
                    className="select-none"
                  >
                    {editingTextId === el.id ? (editTextValue || 'Text...') : (el.text || 'Text...')}
                  </text>
                )}

                {/* 7. Sticky note */}
                {el.type === 'sticky' && (
                  <g>
                    {/* Shadow & card body */}
                    <rect
                      x={w < 0 ? el.x + w : el.x}
                      y={h < 0 ? el.y + h : el.y}
                      width={Math.abs(w)}
                      height={Math.abs(h)}
                      fill={el.fillColor || '#FEF08A'}
                      filter="drop-shadow(0px 4px 6px rgba(0, 0, 0, 0.08))"
                      rx="8"
                    />
                    <foreignObject
                      x={(w < 0 ? el.x + w : el.x) + 12}
                      y={(h < 0 ? el.y + h : el.y) + 12}
                      width={Math.max(1, Math.abs(w) - 24)}
                      height={Math.max(1, Math.abs(h) - 24)}
                    >
                      <div className="text-xs font-semibold text-slate-800 break-words h-full leading-normal select-none overflow-hidden font-sans whitespace-pre-wrap">
                        {editingTextId === el.id ? (editTextValue || 'Notiz...') : (el.text || 'Notiz...')}
                      </div>
                    </foreignObject>

                    {/* Sticky Note amber slide badge indicator */}
                    {el.nodeSlides?.['0'] !== undefined && (
                      <g 
                        className="cursor-pointer hover:opacity-80 transition-opacity duration-150 pointer-events-auto"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSlideElementId(el.id);
                          setSlideNodeIndex(0);
                        }}
                      >
                        <circle cx={(w < 0 ? el.x + w : el.x) + Math.abs(w) - 12} cy={(h < 0 ? el.y + h : el.y) + 12} r="9" fill="#F59E0B" stroke="white" strokeWidth="1.5" filter="drop-shadow(0px 2px 4px rgba(0,0,0,0.15))" />
                        <rect x={(w < 0 ? el.x + w : el.x) + Math.abs(w) - 16} y={(h < 0 ? el.y + h : el.y) + 8} width="8" height="7" rx="1" fill="white" />
                        <line x1={(w < 0 ? el.x + w : el.x) + Math.abs(w) - 14.5} y1={(h < 0 ? el.y + h : el.y) + 10} x2={(w < 0 ? el.x + w : el.x) + Math.abs(w) - 9.5} y2={(h < 0 ? el.y + h : el.y) + 10} stroke="#F59E0B" strokeWidth="1" />
                        <line x1={(w < 0 ? el.x + w : el.x) + Math.abs(w) - 14.5} y1={(h < 0 ? el.y + h : el.y) + 11.5} x2={(w < 0 ? el.x + w : el.x) + Math.abs(w) - 11} y2={(h < 0 ? el.y + h : el.y) + 11.5} stroke="#F59E0B" strokeWidth="1" />
                        <line x1={(w < 0 ? el.x + w : el.x) + Math.abs(w) - 14.5} y1={(h < 0 ? el.y + h : el.y) + 13} x2={(w < 0 ? el.x + w : el.x) + Math.abs(w) - 9.5} y2={(h < 0 ? el.y + h : el.y) + 13} stroke="#F59E0B" strokeWidth="1" />
                      </g>
                    )}
                  </g>
                )}

                {/* 7a. Mini-Mindmap element */}
                {el.type === 'mindmap' && (
                  <g>
                    {(() => {
                      const lines = (el.text || '').split('\n');
                      const centerText = lines[0] || 'Thema';
                      const nodeTexts = lines.slice(1);
                      if (nodeTexts.length === 0) {
                        nodeTexts.push('Zweig A', 'Zweig B', 'Zweig C');
                      }

                      const cx = el.x + w / 2;
                      const cy = el.y + h / 2;
                      const rx = Math.abs(w / 2);
                      const ry = Math.abs(h / 2);

                      return (
                        <g>
                          {/* Main container background boundary border */}
                          <rect
                            x={w < 0 ? el.x + w : el.x}
                            y={h < 0 ? el.y + h : el.y}
                            width={Math.abs(w)}
                            height={Math.abs(h)}
                            fill="transparent"
                            stroke="rgba(99, 102, 241, 0.1)"
                            strokeWidth="1"
                            strokeDasharray="2,2"
                            rx="12"
                          />

                          {nodeTexts.map((txt, index) => {
                            const angle = (index * 2 * Math.PI) / nodeTexts.length;
                            const offset = el.nodeOffsets?.[index] || { x: 0, y: 0 };
                            const defaultNx = cx + (rx * 0.75) * Math.cos(angle);
                            const defaultNy = cy + (ry * 0.75) * Math.sin(angle);
                            const nx = defaultNx + offset.x;
                            const ny = defaultNy + offset.y;

                            // Control points for organic curves
                            const cp1x = cx + (rx * 0.35) * Math.cos(angle) + offset.x * 0.2;
                            const cp1y = cy + offset.y * 0.2;
                            const cp2x = cx + (rx * 0.35) * Math.cos(angle) + offset.x * 0.8;
                            const cp2y = ny;

                            const branchColor = el.nodeColors?.[index + 1] || el.color || '#6366F1';
                            const isNodeEditing = editingTextId === el.id && editingBranchIndex === index + 1;

                            const nodeShape = el.nodeShapes?.[index + 1] || 'rect';
                            const nodeFill = el.nodeFillColors?.[index + 1] || 'white';
                            const isNodeSelected = isSelected && selectedMindmapBranchIndex === index + 1;

                            const shapeProps = {
                              stroke: branchColor,
                              strokeWidth: isNodeSelected ? "3" : "1.5",
                              fill: nodeFill === 'transparent' ? 'transparent' : nodeFill,
                              filter: isNodeSelected ? "drop-shadow(0px 4px 8px rgba(99, 102, 241, 0.25))" : "drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.05))",
                              className: `cursor-pointer transition-colors duration-150 ${isNodeSelected ? 'opacity-100' : 'hover:opacity-90'}`
                            };

                            let shapeElement = null;
                            if (nodeShape === 'pill') {
                              shapeElement = (
                                <rect
                                  x={nx - 65}
                                  y={ny - 21}
                                  width="130"
                                  height="42"
                                  rx="21"
                                  {...shapeProps}
                                />
                              );
                            } else if (nodeShape === 'oval') {
                              shapeElement = (
                                <ellipse
                                  cx={nx}
                                  cy={ny}
                                  rx="65"
                                  ry="21"
                                  {...shapeProps}
                                />
                              );
                            } else if (nodeShape === 'diamond') {
                              shapeElement = (
                                <polygon
                                  points={`${nx},${ny - 21} ${nx + 65},${ny} ${nx},${ny + 21} ${nx - 65},${ny}`}
                                  {...shapeProps}
                                />
                              );
                            } else {
                              // Default 'rect'
                              shapeElement = (
                                <rect
                                  x={nx - 65}
                                  y={ny - 21}
                                  width="130"
                                  height="42"
                                  rx="10"
                                  {...shapeProps}
                                />
                              );
                            }

                            const hasSlide = el.nodeSlides?.[(index + 1).toString()] !== undefined;

                            return (
                               <g key={index}>
                                 <path
                                   d={`M ${cx} ${cy} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${nx} ${ny}`}
                                   fill="none"
                                   stroke={branchColor}
                                   strokeWidth="2"
                                   strokeDasharray="2,2"
                                 />
                                 {shapeElement}
                                 <foreignObject x={nx - 60} y={ny - 17} width="120" height="34" className="pointer-events-none">
                                   <div className="text-xs text-center font-bold text-slate-700 flex items-center justify-center h-full break-words leading-tight font-sans overflow-hidden select-none">
                                     {isNodeEditing ? (editTextValue || 'Zweig...') : (txt || 'Zweig...')}
                                   </div>
                                 </foreignObject>

                                 {/* Amber slide badge indicator */}
                                 {hasSlide && (
                                   <g 
                                     className="cursor-pointer hover:opacity-80 transition-opacity duration-150 pointer-events-auto"
                                     onPointerDown={(e) => e.stopPropagation()}
                                     onMouseDown={(e) => e.stopPropagation()}
                                     onClick={(e) => {
                                       e.stopPropagation();
                                       setSlideElementId(el.id);
                                       setSlideNodeIndex(index + 1);
                                     }}
                                   >
                                     <circle cx={nx + 58} cy={ny - 16} r="9" fill="#F59E0B" stroke="white" strokeWidth="1.5" filter="drop-shadow(0px 2px 4px rgba(0,0,0,0.15))" />
                                     <rect x={nx + 54} y={ny - 20} width="8" height="7" rx="1" fill="white" />
                                     <line x1={nx + 55.5} y1={ny - 18} x2={nx + 60.5} y2={ny - 18} stroke="#F59E0B" strokeWidth="1" />
                                     <line x1={nx + 55.5} y1={ny - 16.5} x2={nx + 59} y2={ny - 16.5} stroke="#F59E0B" strokeWidth="1" />
                                     <line x1={nx + 55.5} y1={ny - 15} x2={nx + 60.5} y2={ny - 15} stroke="#F59E0B" strokeWidth="1" />
                                   </g>
                                 )}
                               </g>
                             );
                           })}

                           {/* Central node block */}
                           {(() => {
                             const centerColor = el.nodeColors?.[0] || el.color || '#6366F1';
                             const isCenterEditing = editingTextId === el.id && editingBranchIndex === 0;
                             const isCenterSelected = isSelected && selectedMindmapBranchIndex === 0;

                             const centerShape = el.nodeShapes?.[0] || 'rect';
                             const centerFill = el.nodeFillColors?.[0] || el.fillColor || '#EEF2FF';

                             const centerShapeProps = {
                               stroke: centerColor,
                               strokeWidth: isCenterSelected ? "3" : "2",
                               fill: centerFill === 'transparent' ? 'transparent' : centerFill,
                               filter: isCenterSelected ? "drop-shadow(0px 6px 12px rgba(99, 102, 241, 0.3))" : "drop-shadow(0px 4px 6px rgba(99, 102, 241, 0.12))",
                               className: `cursor-pointer transition-colors duration-150 ${isCenterSelected ? 'opacity-100' : 'hover:opacity-90'}`
                             };

                             let centerShapeElement = null;
                             if (centerShape === 'pill') {
                               centerShapeElement = (
                                 <rect
                                   x={cx - 75}
                                   y={cy - 25}
                                   width="150"
                                   height="50"
                                   rx="25"
                                   {...centerShapeProps}
                                 />
                               );
                             } else if (centerShape === 'oval') {
                               centerShapeElement = (
                                 <ellipse
                                   cx={cx}
                                   cy={cy}
                                   rx="75"
                                   ry="25"
                                   {...centerShapeProps}
                                 />
                               );
                             } else if (centerShape === 'diamond') {
                               centerShapeElement = (
                                 <polygon
                                   points={`${cx},${cy - 25} ${cx + 75},${cy} ${cx},${cy + 25} ${cx - 75},${cy}`}
                                   {...centerShapeProps}
                                 />
                               );
                             } else {
                               // Default rect
                               centerShapeElement = (
                                 <rect
                                   x={cx - 75}
                                   y={cy - 25}
                                   width="150"
                                   height="50"
                                   rx="12"
                                   {...centerShapeProps}
                                 />
                               );
                             }

                             return (
                               <>
                                 {centerShapeElement}
                                 {el.nodeSlides?.['0'] !== undefined && (
                                   <g 
                                     className="cursor-pointer hover:opacity-80 transition-opacity duration-150 pointer-events-auto"
                                     onPointerDown={(e) => e.stopPropagation()}
                                     onMouseDown={(e) => e.stopPropagation()}
                                     onClick={(e) => {
                                       e.stopPropagation();
                                       setSlideElementId(el.id);
                                       setSlideNodeIndex(0);
                                     }}
                                   >
                                     <circle cx={cx + 68} cy={cy - 20} r="9" fill="#F59E0B" stroke="white" strokeWidth="1.5" filter="drop-shadow(0px 2px 4px rgba(0,0,0,0.15))" />
                                     <rect x={cx + 64} y={cy - 24} width="8" height="7" rx="1" fill="white" />
                                     <line x1={cx + 65.5} y1={cy - 22} x2={cx + 70.5} y2={cy - 22} stroke="#F59E0B" strokeWidth="1" />
                                     <line x1={cx + 65.5} y1={cy - 20.5} x2={cx + 69} y2={cy - 20.5} stroke="#F59E0B" strokeWidth="1" />
                                     <line x1={cx + 65.5} y1={cy - 19} x2={cx + 70.5} y2={cy - 19} stroke="#F59E0B" strokeWidth="1" />
                                   </g>
                                 )}
                                 <foreignObject x={cx - 70} y={cy - 21} width="140" height="42" className="pointer-events-none">
                                   <div className="text-sm text-center font-extrabold text-indigo-950 flex items-center justify-center h-full break-words leading-tight font-sans overflow-hidden select-none">
                                     {isCenterEditing ? (editTextValue || 'Thema...') : (centerText || 'Thema...')}
                                   </div>
                                 </foreignObject>
                               </>
                             );
                           })()}
                        </g>
                      );
                    })()}
                  </g>
                )}

                {/* 7b. Flowchart element */}
                {el.type === 'flowchart' && (
                  <g>
                    {(() => {
                      const textToUse = editingTextId === el.id ? editTextValue : (el.text || '');
                      const shape = getFlowchartShape(textToUse);
                      const cleanText = getCleanFlowchartText(textToUse);

                      const cx = w < 0 ? el.x + w : el.x;
                      const cy = h < 0 ? el.y + h : el.y;
                      const absW = Math.abs(w);
                      const absH = Math.abs(h);

                      return (
                        <g>
                          {shape === 'decision' ? (
                            <polygon
                              points={`${cx + absW / 2},${cy} ${cx + absW},${cy + absH / 2} ${cx + absW / 2},${cy + absH} ${cx},${cy + absH / 2}`}
                              fill={el.fillColor || '#FEF3C7'}
                              stroke={el.color || '#D97706'}
                              strokeWidth={el.strokeWidth || 2}
                              filter="drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.05))"
                            />
                          ) : shape === 'database' ? (
                            <g>
                              <path
                                d={`M ${cx} ${cy + 12} 
                                    A ${absW / 2} 12 0 0 1 ${cx + absW} ${cy + 12} 
                                    L ${cx + absW} ${cy + absH - 12} 
                                    A ${absW / 2} 12 0 0 1 ${cx} ${cy + absH - 12} Z`}
                                fill={el.fillColor || '#E0F2FE'}
                                stroke={el.color || '#0284C7'}
                                strokeWidth={el.strokeWidth || 2}
                                filter="drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.05))"
                              />
                              <ellipse
                                cx={cx + absW / 2}
                                cy={cy + 12}
                                rx={absW / 2}
                                ry={12}
                                fill={el.fillColor || '#E0F2FE'}
                                stroke={el.color || '#0284C7'}
                                strokeWidth={el.strokeWidth || 2}
                              />
                            </g>
                          ) : shape === 'terminator' ? (
                            <rect
                              x={cx}
                              y={cy}
                              width={absW}
                              height={absH}
                              rx={Math.min(absW, absH) / 2}
                              fill={el.fillColor || '#FEE2E2'}
                              stroke={el.color || '#EF4444'}
                              strokeWidth={el.strokeWidth || 2}
                              filter="drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.05))"
                            />
                          ) : shape === 'data' ? (
                            (() => {
                              const skew = Math.min(absW * 0.15, 30);
                              return (
                                <polygon
                                  points={`${cx + skew},${cy} ${cx + absW},${cy} ${cx + absW - skew},${cy + absH} ${cx},${cy + absH}`}
                                  fill={el.fillColor || '#F3E8FF'}
                                  stroke={el.color || '#7C3AED'}
                                  strokeWidth={el.strokeWidth || 2}
                                  filter="drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.05))"
                                />
                              );
                            })()
                          ) : (
                            <rect
                              x={cx}
                              y={cy}
                              width={absW}
                              height={absH}
                              rx="8"
                              fill={el.fillColor || '#ECFDF5'}
                              stroke={el.color || '#059669'}
                              strokeWidth={el.strokeWidth || 2}
                              filter="drop-shadow(0px 2px 4px rgba(0, 0, 0, 0.05))"
                            />
                          )}

                          <foreignObject
                            x={shape === 'decision' ? cx + absW * 0.15 : (shape === 'data' ? cx + absW * 0.15 : cx + 10)}
                            y={shape === 'decision' ? cy + absH * 0.15 : (shape === 'database' ? cy + 22 : cy + 10)}
                            width={Math.max(1, shape === 'decision' ? absW * 0.7 : (shape === 'data' ? absW * 0.7 : absW - 20))}
                            height={Math.max(1, shape === 'decision' ? absH * 0.7 : (shape === 'database' ? absH - 34 : absH - 20))}
                          >
                            <div className="text-[11px] font-bold text-slate-800 break-words h-full flex items-center justify-center text-center select-none overflow-hidden font-sans">
                              {cleanText || 'Flussdiagramm'}
                            </div>
                          </foreignObject>
                        </g>
                      );
                    })()}
                  </g>
                )}

                {/* 7c. Table element */}
                {el.type === 'table' && (
                  <g>
                    <rect
                      x={w < 0 ? el.x + w : el.x}
                      y={h < 0 ? el.y + h : el.y}
                      width={Math.abs(w)}
                      height={Math.abs(h)}
                      fill="white"
                      stroke={el.color || '#cbd5e1'}
                      strokeWidth={el.strokeWidth || 1}
                      rx="8"
                      filter="drop-shadow(0 4px 10px rgba(0,0,0,0.06))"
                    />
                    <foreignObject
                      x={(w < 0 ? el.x + w : el.x) + 8}
                      y={(h < 0 ? el.y + h : el.y) + 8}
                      width={Math.max(1, Math.abs(w) - 16)}
                      height={Math.max(1, Math.abs(h) - 16)}
                    >
                      <div className="overflow-auto w-full h-full font-sans text-[10px]">
                        <table className="w-full border-collapse text-left text-slate-700">
                          {(() => {
                            const textToUse = editingTextId === el.id ? editTextValue : el.text;
                            const rows = (textToUse || 'Kopf 1 | Kopf 2\nInhalt A | Inhalt B').split('\n');
                            return (
                              <tbody>
                                {rows.map((row, rIndex) => {
                                  const cols = row.split('|').map(c => c.trim());
                                  const isHeader = rIndex === 0;
                                  return (
                                    <tr 
                                      key={rIndex} 
                                      className={isHeader ? 'border-b border-slate-300 bg-slate-50 font-extrabold text-slate-800' : 'border-b border-slate-100 hover:bg-slate-50/50'}
                                    >
                                      {cols.map((col, cIndex) => (
                                        <td 
                                          key={cIndex} 
                                          className={`p-1.5 border-r last:border-r-0 border-slate-200 ${isHeader ? 'font-bold' : ''}`}
                                        >
                                          {col}
                                        </td>
                                      ))}
                                    </tr>
                                  );
                                })}
                              </tbody>
                            );
                          })()}
                        </table>
                      </div>
                    </foreignObject>
                  </g>
                )}

                {/* 7d. Emoji element */}
                {el.type === 'emoji' && (
                  <g>
                    {el.imageUrl ? (
                      <image
                        href={el.imageUrl}
                        x={w < 0 ? el.x + w : el.x}
                        y={h < 0 ? el.y + h : el.y}
                        width={Math.abs(w) || 60}
                        height={Math.abs(h) || 60}
                        preserveAspectRatio="xMidYMid meet"
                      />
                    ) : (
                      <text
                        x={w < 0 ? el.x + w : el.x}
                        y={(h < 0 ? el.y + h : el.y) + Math.abs(h || 50) - 10}
                        fontSize={`${Math.abs(w || 50) - 10}px`}
                        className="select-none pointer-events-none"
                      >
                        {editingTextId === el.id ? (editTextValue || '😀') : (el.text || '😀')}
                      </text>
                    )}
                  </g>
                )}

                {/* 7e. GIF element */}
                {el.type === 'gif' && el.imageUrl && (
                  <image
                    href={el.imageUrl}
                    x={w < 0 ? el.x + w : el.x}
                    y={h < 0 ? el.y + h : el.y}
                    width={Math.abs(w)}
                    height={Math.abs(h)}
                    preserveAspectRatio="xMidYMid meet"
                  />
                )}

                {/* 8. Dropped Image */}
                {el.type === 'image' && el.imageUrl && (
                  <image
                    href={el.imageUrl}
                    x={el.x}
                    y={el.y}
                    width={el.width}
                    height={el.height}
                    preserveAspectRatio="xMidYMid meet"
                  />
                )}

                {/* 8b. Live View-Only Browser Tab / Screen Share */}
                {el.type === 'screen_share' && (() => {
                  const shareData = parseScreenShareData(el.text);
                  if (!shareData) return null;
                  const rx = w < 0 ? el.x + w : el.x;
                  const ry = h < 0 ? el.y + h : el.y;
                  const rw = Math.max(160, Math.abs(w || 640));
                  const rh = Math.max(120, Math.abs(h || 394));
                  const isPresenter = shareData.presenterId === currentUser.id;
                  return (
                    <foreignObject
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      style={{ pointerEvents: activeTool === 'select' ? 'auto' : 'none' }}
                    >
                      <LiveScreenTile
                        data={shareData}
                        stream={screenShareStreams[shareData.shareId]}
                        isPresenter={isPresenter}
                        isInteractive={activeTool === 'select'}
                        onSwitchSource={isPresenter ? onSwitchScreenShare : undefined}
                        onStopShare={isPresenter ? onStopScreenShare : undefined}
                      />
                    </foreignObject>
                  );
                })()}

                {/* 9. Military Flight Planning Elements */}
                {el.type === 'doghouse' && <DogHouseSvg el={el} />}
                {el.type === 'nav_ruler' && <NavRulerSvg el={el} />}
                {el.type === 'flightlog' && <FlightLogSvg el={el} />}
                {el.type === 'ip_marker' && <IpMarkerSvg el={el} />}
                {el.type === 'tgt_marker' && <TgtMarkerSvg el={el} />}
                {el.type === 'flight_route' && (
                  <FlightRouteSvg
                    el={el}
                    editingLegIndex={editingRouteLeg?.elementId === el.id ? editingRouteLeg.legIndex : null}
                    onLegDogHouseDoubleClick={(legIdx) => handleLegDogHouseDoubleClick(el.id, legIdx)}
                  />
                )}

                {/* Selection Visual bounding box handle */}
                {isSelected && (el.type !== 'mindmap' || selectedMindmapBranchIndex === null) && (
                  <g>
                    {(() => {
                      let minX = el.x;
                      let minY = el.y;
                      let maxX = el.x + (el.width || 0);
                      let maxY = el.y + (el.height || 0);

                      if (el.type === 'pencil' && el.points) {
                        const xs = el.points.map(p => p.x);
                        const ys = el.points.map(p => p.y);
                        minX = Math.min(...xs, el.x);
                        minY = Math.min(...ys, el.y);
                        maxX = Math.max(...xs, el.x);
                        maxY = Math.max(...ys, el.y);
                      } else if ((el.type === 'polyline' || el.type === 'polyarrow' || el.type === 'flight_route') && el.points) {
                        const xs = el.points.map(p => el.x + p.x);
                        const ys = el.points.map(p => el.y + p.y);
                        minX = Math.min(...xs, el.x);
                        minY = Math.min(...ys, el.y);
                        maxX = Math.max(...xs, el.x);
                        maxY = Math.max(...ys, el.y);
                      } else {
                        const w = el.width || 0;
                        const h = el.height || 0;
                        minX = w < 0 ? el.x + w : el.x;
                        maxX = w < 0 ? el.x : el.x + w;
                        minY = h < 0 ? el.y + h : el.y;
                        maxY = h < 0 ? el.y : el.y + h;
                      }

                      const boxWidth = maxX - minX;
                      const boxHeight = maxY - minY;
                      const size = 10 / zoom;
                      const half = size / 2;
                      const centerTopX = minX + boxWidth / 2;
                      const rotationHandleY = minY - 30 / zoom;

                      return (
                        <g>
                          {/* Selection bounding box */}
                          <rect
                            x={minX - 4}
                            y={minY - 4}
                            width={boxWidth + 8}
                            height={boxHeight + 8}
                            fill="none"
                            stroke={el.isLocked ? "#F59E0B" : (shiftPressed || ctrlPressed ? "#10B981" : "#6366F1")}
                            strokeWidth="1.5"
                            strokeDasharray="4,4"
                          />

                          {/* Line connecting to Rotation Handle */}
                          {!el.isLocked && (
                            <>
                              <line
                                x1={centerTopX}
                                y1={minY - 4}
                                x2={centerTopX}
                                y2={rotationHandleY}
                                stroke="#6366F1"
                                strokeWidth="1.5"
                                strokeDasharray="2,2"
                              />

                              {/* Rotation Handle (circle above the box) */}
                              <circle
                                cx={centerTopX}
                                cy={rotationHandleY}
                                r={size * 0.75}
                                fill="white"
                                stroke="#6366F1"
                                strokeWidth="2"
                                className="cursor-alias active:scale-125 transition-transform pointer-events-auto"
                                title="Drehen"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  handleStartRotation(el.id, e);
                                }}
                              />
                            </>
                          )}

                          {/* Corner Resize Handles */}
                          {!el.isLocked && el.type !== 'pencil' && el.type !== 'polyline' && el.type !== 'polyarrow' && el.type !== 'flight_route' && (
                            <>
                              {/* Top-Left */}
                              <rect
                                x={minX - half}
                                y={minY - half}
                                width={size}
                                height={size}
                                fill="white"
                                stroke="#6366F1"
                                strokeWidth="2"
                                rx="2"
                                className="cursor-nwse-resize pointer-events-auto"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  handleStartResize(el.id, 'tl', e);
                                }}
                              />
                              {/* Top-Right */}
                              <rect
                                x={maxX - half}
                                y={minY - half}
                                width={size}
                                height={size}
                                fill="white"
                                stroke="#6366F1"
                                strokeWidth="2"
                                rx="2"
                                className="cursor-nesw-resize pointer-events-auto"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  handleStartResize(el.id, 'tr', e);
                                }}
                              />
                              {/* Bottom-Left */}
                              <rect
                                x={minX - half}
                                y={maxY - half}
                                width={size}
                                height={size}
                                fill="white"
                                stroke="#6366F1"
                                strokeWidth="2"
                                rx="2"
                                className="cursor-nesw-resize pointer-events-auto"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  handleStartResize(el.id, 'bl', e);
                                }}
                              />
                              {/* Bottom-Right */}
                              <rect
                                x={maxX - half}
                                y={maxY - half}
                                width={size}
                                height={size}
                                fill="white"
                                stroke="#6366F1"
                                strokeWidth="2"
                                rx="2"
                                className="cursor-nwse-resize pointer-events-auto"
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  handleStartResize(el.id, 'br', e);
                                }}
                              />
                            </>
                          )}

                          {/* Interactive Waypoint Drag Handles & Leg '+' Insert Handles for Selected Flight Route */}
                          {!el.isLocked && el.type === 'flight_route' && el.points && el.points.length > 0 && activeTool === 'select' && (() => {
                            const rData = parseFlightRouteData(el.text);
                            const rGeom = computeFlightRouteGeometry({ x: el.x, y: el.y }, el.points, rData);
                            return (
                              <g>
                                {/* Midpoint '+' handles on each leg to insert a new waypoint */}
                                {rGeom.legs.map((leg) => {
                                  if (leg.lengthPx < 55) return null;
                                  return (
                                    <g
                                      key={`ins_${leg.index}`}
                                      data-route-leg-insert={leg.index}
                                      className="cursor-pointer pointer-events-auto"
                                    >
                                      <title>Klick: Neuen Wegpunkt auf diesem Leg einfügen</title>
                                      <circle
                                        cx={leg.midpoint.x}
                                        cy={leg.midpoint.y}
                                        r="8.5"
                                        fill="rgba(15, 23, 42, 0.9)"
                                        stroke="#FBBF24"
                                        strokeWidth="1.6"
                                      />
                                      <line
                                        x1={leg.midpoint.x - 3.5}
                                        y1={leg.midpoint.y}
                                        x2={leg.midpoint.x + 3.5}
                                        y2={leg.midpoint.y}
                                        stroke="#FDE68A"
                                        strokeWidth="1.8"
                                        strokeLinecap="round"
                                      />
                                      <line
                                        x1={leg.midpoint.x}
                                        y1={leg.midpoint.y - 3.5}
                                        x2={leg.midpoint.x}
                                        y2={leg.midpoint.y + 3.5}
                                        stroke="#FDE68A"
                                        strokeWidth="1.8"
                                        strokeLinecap="round"
                                      />
                                    </g>
                                  );
                                })}

                                {/* Individual draggable waypoint handles */}
                                {el.points.map((pt, wpIdx) => {
                                  const wx = el.x + pt.x;
                                  const wy = el.y + pt.y;
                                  const isWpActive =
                                    selectedRouteWaypoint?.elementId === el.id &&
                                    selectedRouteWaypoint.wpIndex === wpIdx;
                                  const wpLabel = getWaypointDisplayLabel(rData, wpIdx);
                                  return (
                                    <g
                                      key={`wp_handle_${wpIdx}`}
                                      data-route-wp-handle={wpIdx}
                                      className="cursor-grab active:cursor-grabbing pointer-events-auto"
                                    >
                                      <title>{`${wpLabel} — Ziehen zum Verschieben · Klick zum Umbenennen / Löschen`}</title>
                                      <circle
                                        cx={wx}
                                        cy={wy}
                                        r={isWpActive ? 15 : 12}
                                        fill={isWpActive ? 'rgba(251, 191, 36, 0.25)' : 'rgba(99, 102, 241, 0.14)'}
                                        stroke={isWpActive ? '#F59E0B' : '#4F46E5'}
                                        strokeWidth={isWpActive ? 2.6 : 2}
                                        strokeDasharray={isWpActive ? undefined : '3,2'}
                                      />
                                      <circle
                                        cx={wx}
                                        cy={wy}
                                        r="3.5"
                                        fill={isWpActive ? '#F59E0B' : '#FFFFFF'}
                                        stroke={isWpActive ? '#0F172A' : '#4F46E5'}
                                        strokeWidth="1.5"
                                      />
                                    </g>
                                  );
                                })}
                              </g>
                            );
                          })()}
                        </g>
                      );
                    })()}
                  </g>
                )}
              </g>
            );
          })}

          {/* Real-time cursors of other peers */}
          {Object.values(cursors).map((cur) => {
            if (cur.userId === currentUser.id) return null;
            return (
              <g key={cur.userId} transform={`translate(${cur.x}, ${cur.y})`}>
                {/* Telemetry cursor pointer tip */}
                <path
                  d="M 0 0 L 16 8 L 8 16 Z"
                  fill={cur.color}
                  stroke="white"
                  strokeWidth="1.5"
                />
                {/* Floating name and avatar card */}
                <g transform="translate(10, 15)">
                  <rect
                    x="-2"
                    y="-12"
                    width={cur.username.length * 6.5 + 26}
                    height="18"
                    fill="white"
                    rx="6"
                    filter="drop-shadow(0px 2px 4px rgba(0,0,0,0.1))"
                  />
                  {cur.avatar && (cur.avatar.startsWith('http') || cur.avatar.startsWith('data:image')) ? (
                    <>
                      <image
                        href={cur.avatar}
                        x="2"
                        y="-10"
                        width="14"
                        height="14"
                        rx="7"
                      />
                      <text
                        x="20"
                        y="1"
                        fontSize="10px"
                        fontWeight="bold"
                        fill="#1F2937"
                        fontFamily="sans-serif"
                      >
                        {cur.username}
                      </text>
                    </>
                  ) : (
                    <text
                      x="2"
                      y="1"
                      fontSize="10px"
                      fontWeight="bold"
                      fill="#1F2937"
                      fontFamily="sans-serif"
                    >
                      {cur.avatar} {cur.username}
                    </text>
                  )}
                </g>
              </g>
            );
          })}

          {/* Lasso Selection Box Frame UI */}
          {lassoStart && lassoEnd && (
            <rect
              x={Math.min(lassoStart.x, lassoEnd.x)}
              y={Math.min(lassoStart.y, lassoEnd.y)}
              width={Math.abs(lassoEnd.x - lassoStart.x)}
              height={Math.abs(lassoEnd.y - lassoStart.y)}
              fill="rgba(99, 102, 241, 0.08)"
              stroke="#6366F1"
              strokeWidth="1.5"
              strokeDasharray="3,3"
              rx="2"
            />
          )}

          {/* Interactive 2-Point Map Calibration Ruler Overlay */}
          {isCalibratingMap && calPoint1 && (() => {
            const targetPt = calPoint2 || calHoverPos || calPoint1;
            const distPx = Math.hypot(targetPt.x - calPoint1.x, targetPt.y - calPoint1.y);
            const midX = (calPoint1.x + targetPt.x) / 2;
            const midY = (calPoint1.y + targetPt.y) / 2;
            return (
              <g pointerEvents="none">
                <line
                  x1={calPoint1.x}
                  y1={calPoint1.y}
                  x2={targetPt.x}
                  y2={targetPt.y}
                  stroke="rgba(15,23,42,0.85)"
                  strokeWidth="5"
                  strokeLinecap="round"
                />
                <line
                  x1={calPoint1.x}
                  y1={calPoint1.y}
                  x2={targetPt.x}
                  y2={targetPt.y}
                  stroke="#FBBF24"
                  strokeWidth="2.5"
                  strokeDasharray="8,5"
                  strokeLinecap="round"
                />
                {[calPoint1, ...(calPoint2 ? [calPoint2] : [])].map((pt, i) => (
                  <g key={i}>
                    <circle cx={pt.x} cy={pt.y} r="10" fill="rgba(251,191,36,0.22)" stroke="#0F172A" strokeWidth="3" />
                    <circle cx={pt.x} cy={pt.y} r="10" fill="none" stroke="#FBBF24" strokeWidth="2" />
                    <circle cx={pt.x} cy={pt.y} r="2.5" fill="#FBBF24" />
                    <rect x={pt.x + 12} y={pt.y - 11} width="22" height="18" rx="4" fill="#0F172A" stroke="#FBBF24" strokeWidth="1.2" />
                    <text x={pt.x + 23} y={pt.y + 1.5} textAnchor="middle" fontSize="10" fontWeight="bold" fontFamily="monospace" fill="#FDE68A">
                      P{i + 1}
                    </text>
                  </g>
                ))}
                {distPx >= 8 && (
                  <g transform={`translate(${midX}, ${midY - 16})`}>
                    <rect x="-36" y="-11" width="72" height="20" rx="6" fill="#0F172A" stroke="#FBBF24" strokeWidth="1.2" />
                    <text x="0" y="3" textAnchor="middle" fontSize="10.5" fontWeight="bold" fontFamily="monospace" fill="#FDE68A">
                      {Math.round(distPx)} px
                    </text>
                  </g>
                )}
              </g>
            );
          })()}

          {/* Live Tactical IP (□) / TGT (△) Connection Preview from Last Route Waypoint */}
          {(activeTool === 'ip_marker' || activeTool === 'tgt_marker') &&
            !placeStandaloneMarker &&
            tacticalHoverPos &&
            !isDrawing && (() => {
              const targetRoute = findTargetFlightRoute(elements, currentElementId, selectedElementId);
              if (!targetRoute || !targetRoute.points || targetRoute.points.length === 0) return null;
              const routeData = parseFlightRouteData(targetRoute.text);
              const role = activeTool === 'ip_marker' ? 'ip' : 'tgt';
              const snapIdx = findNearestWaypointIndex(
                { x: targetRoute.x, y: targetRoute.y },
                targetRoute.points,
                tacticalHoverPos,
                28
              );

              if (snapIdx !== null) {
                const wp = targetRoute.points[snapIdx];
                const wx = targetRoute.x + wp.x;
                const wy = targetRoute.y + wp.y;
                const wpLabel = getWaypointDisplayLabel(routeData, snapIdx);
                const accent = role === 'tgt' ? '#DC2626' : '#F59E0B';
                return (
                  <g pointerEvents="none">
                    <circle
                      cx={wx}
                      cy={wy}
                      r="20"
                      fill={role === 'tgt' ? 'rgba(220,38,38,0.16)' : 'rgba(245,158,11,0.18)'}
                      stroke={accent}
                      strokeWidth="2.5"
                      strokeDasharray="5,3"
                    />
                    <g transform={`translate(${wx}, ${wy - 30})`}>
                      <rect x="-48" y="-11" width="96" height="20" rx="6" fill="#0F172A" stroke={accent} strokeWidth="1.2" />
                      <text x="0" y="3" textAnchor="middle" fontSize="10" fontWeight="bold" fontFamily="sans-serif" fill="#F8FAFC">
                        {wpLabel} → {role.toUpperCase()}
                      </text>
                    </g>
                  </g>
                );
              }

              const lastIdx = targetRoute.points.length - 1;
              const lastPt = targetRoute.points[lastIdx];
              const sx = targetRoute.x + lastPt.x;
              const sy = targetRoute.y + lastPt.y;
              const ex = tacticalHoverPos.x;
              const ey = tacticalHoverPos.y;
              const dx = ex - sx;
              const dy = ey - sy;
              const distPx = Math.hypot(dx, dy);
              const distNm = distPx / Math.max(0.5, routeData.pxPerNm);
              const hdg = normalizeHeading((Math.atan2(dx, -dy) * 180) / Math.PI);
              const prevIsIp = getWaypointType(routeData, lastIdx) === 'ip';
              const previewGs = role === 'tgt' && prevIsIp ? IP_TO_TARGET_DEFAULT_GS : routeData.groundSpeedKt;
              const accent = role === 'tgt' ? '#DC2626' : '#0F172A';
              const midX = (sx + ex) / 2;
              const midY = (sy + ey) / 2;

              return (
                <g pointerEvents="none">
                  <line
                    x1={sx}
                    y1={sy}
                    x2={ex}
                    y2={ey}
                    stroke="rgba(255,255,255,0.9)"
                    strokeWidth="5"
                    strokeDasharray="8,5"
                    strokeLinecap="round"
                  />
                  <line
                    x1={sx}
                    y1={sy}
                    x2={ex}
                    y2={ey}
                    stroke={role === 'tgt' ? '#DC2626' : '#E11D48'}
                    strokeWidth="2.6"
                    strokeDasharray="8,5"
                    strokeLinecap="round"
                  />
                  {role === 'ip' ? (
                    <g transform={`rotate(${hdg}, ${ex}, ${ey})`}>
                      <rect
                        x={ex - 12}
                        y={ey - 12}
                        width={24}
                        height={24}
                        fill="rgba(255,255,255,0.35)"
                        stroke="#0F172A"
                        strokeWidth="2.4"
                      />
                    </g>
                  ) : (
                    <g transform={`rotate(${hdg}, ${ex}, ${ey})`}>
                      <polygon
                        points={`${ex},${ey - 16} ${ex + 14},${ey + 11} ${ex - 14},${ey + 11}`}
                        fill="rgba(255,255,255,0.3)"
                        stroke="#DC2626"
                        strokeWidth="2.6"
                      />
                    </g>
                  )}
                  {distPx >= 15 && (
                    <g transform={`translate(${midX}, ${midY - 18})`}>
                      <rect x="-64" y="-11" width="128" height="20" rx="6" fill="rgba(15,23,42,0.92)" stroke={accent} strokeWidth="1.2" />
                      <text x="0" y="3" textAnchor="middle" fontSize="9.5" fontWeight="bold" fontFamily="monospace" fill="#FDE047">
                        {formatHeading3(hdg)}T · {distNm.toFixed(1)} NM · {previewGs} kt
                      </text>
                    </g>
                  )}
                </g>
              );
            })()}

        </g>
      </svg>

      {/* Background overlay mask for safe clicks outside to finish editing */}
      {editingTextId && (
        <div 
          className="fixed inset-0 z-30 bg-slate-950/10 backdrop-blur-[0.5px]"
          onClick={handleFinishEditingText}
          onPointerDown={handleFinishEditingText}
        />
      )}

      {/* Custom Context Menu UI */}
      {contextMenu && (
        <div
          className="fixed z-50 bg-white/95 border border-slate-200/80 shadow-2xl rounded-2xl p-2 min-w-[210px] backdrop-blur-md animate-in fade-in zoom-in-95 duration-100 flex flex-col gap-0.5 pointer-events-auto"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={() => setContextMenu(null)}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {contextMenu.elementId ? (() => {
            const el = elements[contextMenu.elementId];
            if (!el) return null;
            const isMindmap = el.type === 'mindmap';
            const isBranch = isMindmap && contextMenu.mindmapBranchIndex !== null;

            return (
              <>
                <div className="px-3 py-1.5 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider border-b border-slate-100 mb-1 select-none">
                  {isBranch ? (contextMenu.mindmapBranchIndex === 0 ? 'Hauptthema' : `Zweig ${contextMenu.mindmapBranchIndex}`) : 'Aktionen'}
                </div>

                <button
                  onClick={() => {
                    setEditingTextId(el.id);
                    setEditingBranchIndex(contextMenu.mindmapBranchIndex);
                    setEditTextValue(
                      isMindmap
                        ? (el.text || '').split('\n')[contextMenu.mindmapBranchIndex ?? 0] || ''
                        : el.text || ''
                    );
                  }}
                  className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
                >
                  <Paintbrush className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Inhalt bearbeiten</span>
                </button>

                {isMindmap && (
                  <button
                    onClick={() => {
                      const lines = (el.text || '').split('\n');
                      const newLines = [...lines, `Zweig ${lines.length}`];
                      const nodeOffsets = [...(el.nodeOffsets || [])];
                      nodeOffsets.push({ x: 0, y: 0 });
                      const updated: WhiteboardElement = {
                        ...el,
                        text: newLines.join('\n'),
                        nodeOffsets,
                        updatedAt: Date.now(),
                      };
                      setElements(prev => ({ ...prev, [el.id]: updated }));
                      onUpdateElement(updated);
                    }}
                    className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Zweig hinzufügen</span>
                  </button>
                )}

                {isBranch && contextMenu.mindmapBranchIndex! >= 1 && (
                  <button
                    onClick={() => {
                      const lines = (el.text || '').split('\n');
                      const activeIndex = contextMenu.mindmapBranchIndex!;
                      const newLines = lines.filter((_, idx) => idx !== activeIndex);
                      
                      const nodeOffsets = [...(el.nodeOffsets || [])];
                      const nodeColors = [...(el.nodeColors || [])];
                      const nodeFillColors = [...(el.nodeFillColors || [])];
                      const nodeShapes = [...(el.nodeShapes || [])];
                      
                      nodeOffsets.splice(activeIndex - 1, 1);
                      if (activeIndex < nodeColors.length) nodeColors.splice(activeIndex, 1);
                      if (activeIndex < nodeFillColors.length) nodeFillColors.splice(activeIndex, 1);
                      if (activeIndex < nodeShapes.length) nodeShapes.splice(activeIndex, 1);
                      
                      const updated: WhiteboardElement = {
                        ...el,
                        text: newLines.join('\n'),
                        nodeOffsets,
                        nodeColors,
                        nodeFillColors,
                        nodeShapes,
                        updatedAt: Date.now(),
                      };
                      setElements(prev => ({ ...prev, [el.id]: updated }));
                      onUpdateElement(updated);
                      setSelectedMindmapBranchIndex(null);
                    }}
                    className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg text-left transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-500" />
                    <span>Zweig löschen</span>
                  </button>
                )}

                <div className="border-t border-slate-100 my-1" />

                <button
                  onClick={() => {
                    const maxZ = Math.max(...Object.values(elements).map(e => e.zIndex ?? 0), 0);
                    const updated = { ...el, zIndex: maxZ + 1, updatedAt: Date.now() };
                    setElements(prev => ({ ...prev, [el.id]: updated }));
                    onUpdateElement(updated);
                  }}
                  className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
                >
                  <ArrowUpCircle className="w-3.5 h-3.5 text-slate-500" />
                  <span>Vordergrund</span>
                </button>

                <button
                  onClick={() => {
                    const minZ = Math.min(...Object.values(elements).map(e => e.zIndex ?? 0), 0);
                    const updated = { ...el, zIndex: minZ - 1, updatedAt: Date.now() };
                    setElements(prev => ({ ...prev, [el.id]: updated }));
                    onUpdateElement(updated);
                  }}
                  className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
                >
                  <ArrowDownCircle className="w-3.5 h-3.5 text-slate-500" />
                  <span>Hintergrund</span>
                </button>

                <div className="border-t border-slate-100 my-1" />

                <div className="px-3 py-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider select-none">
                  Rahmenfarbe
                </div>
                <div className="flex items-center gap-1.5 px-3 py-1 flex-wrap">
                  {[
                    { hex: '#1F2937', name: 'Dunkelgrau' },
                    { hex: '#EF4444', name: 'Rot' },
                    { hex: '#3B82F6', name: 'Blau' },
                    { hex: '#10B981', name: 'Grün' },
                    { hex: '#F59E0B', name: 'Gelb' },
                    { hex: '#8B5CF6', name: 'Violett' },
                    { hex: '#14B8A6', name: 'Türkis' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUpdateSelectedElementStyle(c.hex, undefined, undefined, undefined);
                        setContextMenu(null);
                      }}
                      className="w-4.5 h-4.5 rounded-full border border-slate-200 transition-transform duration-150 cursor-pointer hover:scale-125 hover:shadow-xs"
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    />
                  ))}
                </div>

                <div className="px-3 py-1 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider select-none mt-1">
                  Füllfarbe
                </div>
                <div className="flex items-center gap-1.5 px-3 py-1 flex-wrap">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleUpdateSelectedElementStyle(undefined, 'transparent', undefined, undefined);
                      setContextMenu(null);
                    }}
                    className="w-4.5 h-4.5 rounded-full border border-slate-200 transition-transform duration-150 cursor-pointer hover:scale-125 hover:shadow-xs bg-white relative overflow-hidden flex items-center justify-center"
                    title="Transparent"
                  >
                    <div className="absolute w-full h-0.5 bg-red-500 rotate-45" />
                  </button>
                  {[
                    { hex: '#FFFFFF', name: 'Weiß' },
                    { hex: '#F3F4F6', name: 'Grau' },
                    { hex: '#FEE2E2', name: 'Rot' },
                    { hex: '#DBEAFE', name: 'Blau' },
                    { hex: '#D1FAE5', name: 'Grün' },
                    { hex: '#FEF3C7', name: 'Gelb' },
                    { hex: '#F5F3FF', name: 'Violett' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUpdateSelectedElementStyle(undefined, c.hex, undefined, undefined);
                        setContextMenu(null);
                      }}
                      className="w-4.5 h-4.5 rounded-full border border-slate-200 transition-transform duration-150 cursor-pointer hover:scale-125 hover:shadow-xs"
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    />
                  ))}
                </div>

                <div className="border-t border-slate-100 my-1" />

                <button
                  onClick={() => {
                    setElements(prev => {
                      const copy = { ...prev };
                      delete copy[el.id];
                      return copy;
                    });
                    onDeleteElement(el.id);
                  }}
                  className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 rounded-lg text-left transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-500" />
                  <span>Löschen</span>
                </button>
              </>
            );
          })() : (
            <>
              <div className="px-3 py-1.5 text-[10px] font-extrabold text-slate-400 uppercase tracking-wider border-b border-slate-100 mb-1 select-none">
                Erstellen
              </div>

              <button
                onClick={() => {
                  const newEl: WhiteboardElement = {
                    id: 'el_' + Math.random().toString(36).substr(2, 9),
                    type: 'sticky',
                    x: contextMenu.canvasX - 100,
                    y: contextMenu.canvasY - 100,
                    width: 200,
                    height: 200,
                    color: '#F59E0B',
                    fillColor: '#FEF3C7',
                    text: 'Neue Notiz',
                    strokeWidth: 2,
                    createdBy: currentUser.id,
                    creatorName: currentUser.username,
                    zIndex: Math.max(...Object.values(elements).map(e => e.zIndex ?? 0), 0) + 1,
                    updatedAt: Date.now(),
                  };
                  setElements(prev => ({ ...prev, [newEl.id]: newEl }));
                  onUpdateElement(newEl);
                  setSelectedElementId(newEl.id);
                }}
                className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
              >
                <StickyNote className="w-3.5 h-3.5 text-amber-500" />
                <span>Neue Notiz</span>
              </button>

              <button
                onClick={() => {
                  const newEl: WhiteboardElement = {
                    id: 'el_' + Math.random().toString(36).substr(2, 9),
                    type: 'mindmap',
                    x: contextMenu.canvasX - 150,
                    y: contextMenu.canvasY - 100,
                    width: 300,
                    height: 200,
                    color: '#6366F1',
                    fillColor: '#EEF2FF',
                    text: 'Hauptthema\nZweig 1\nZweig 2',
                    strokeWidth: 2,
                    createdBy: currentUser.id,
                    creatorName: currentUser.username,
                    zIndex: Math.max(...Object.values(elements).map(e => e.zIndex ?? 0), 0) + 1,
                    updatedAt: Date.now(),
                  };
                  setElements(prev => ({ ...prev, [newEl.id]: newEl }));
                  onUpdateElement(newEl);
                  setSelectedElementId(newEl.id);
                }}
                className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
              >
                <Network className="w-3.5 h-3.5 text-indigo-500" />
                <span>Neue Mindmap</span>
              </button>

              <button
                onClick={() => {
                  const newEl: WhiteboardElement = {
                    id: 'el_' + Math.random().toString(36).substr(2, 9),
                    type: 'flowchart',
                    x: contextMenu.canvasX - 100,
                    y: contextMenu.canvasY - 60,
                    width: 200,
                    height: 120,
                    color: '#10B981',
                    fillColor: '#ECFDF5',
                    text: 'Start',
                    strokeWidth: 2,
                    createdBy: currentUser.id,
                    creatorName: currentUser.username,
                    zIndex: Math.max(...Object.values(elements).map(e => e.zIndex ?? 0), 0) + 1,
                    updatedAt: Date.now(),
                  };
                  setElements(prev => ({ ...prev, [newEl.id]: newEl }));
                  onUpdateElement(newEl);
                  setSelectedElementId(newEl.id);
                }}
                className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
              >
                <Workflow className="w-3.5 h-3.5 text-emerald-500" />
                <span>Flussdiagramm</span>
              </button>

              <button
                onClick={() => {
                  const newEl: WhiteboardElement = {
                    id: 'el_' + Math.random().toString(36).substr(2, 9),
                    type: 'table',
                    x: contextMenu.canvasX - 150,
                    y: contextMenu.canvasY - 100,
                    width: 300,
                    height: 200,
                    color: '#14B8A6',
                    text: 'Kopf A|Kopf B\nInhalt 1|Inhalt 2',
                    strokeWidth: 2,
                    createdBy: currentUser.id,
                    creatorName: currentUser.username,
                    zIndex: Math.max(...Object.values(elements).map(e => e.zIndex ?? 0), 0) + 1,
                    updatedAt: Date.now(),
                  };
                  setElements(prev => ({ ...prev, [newEl.id]: newEl }));
                  onUpdateElement(newEl);
                  setSelectedElementId(newEl.id);
                }}
                className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
              >
                <Table className="w-3.5 h-3.5 text-teal-500" />
                <span>Neue Tabelle</span>
              </button>

              <button
                onClick={() => {
                  const newEl: WhiteboardElement = {
                    id: 'el_' + Math.random().toString(36).substr(2, 9),
                    type: 'text',
                    x: contextMenu.canvasX - 75,
                    y: contextMenu.canvasY - 20,
                    width: 150,
                    height: 40,
                    color: '#1F2937',
                    text: 'Text',
                    strokeWidth: 0,
                    createdBy: currentUser.id,
                    creatorName: currentUser.username,
                    zIndex: Math.max(...Object.values(elements).map(e => e.zIndex ?? 0), 0) + 1,
                    updatedAt: Date.now(),
                  };
                  setElements(prev => ({ ...prev, [newEl.id]: newEl }));
                  onUpdateElement(newEl);
                  setSelectedElementId(newEl.id);
                }}
                className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-indigo-600 rounded-lg text-left transition-colors cursor-pointer"
              >
                <Type className="w-3.5 h-3.5 text-slate-700" />
                <span>Neuer Text</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Docked Canvas right/left-side Object/Text Editor Panel */}
      {editingTextId && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`absolute ${sidebarDockSide === 'left' ? 'left-4' : 'right-4'} top-4 bottom-4 z-40 pointer-events-auto bg-white/98 border border-slate-200 shadow-2xl p-5 rounded-2xl flex flex-col gap-4 min-w-[340px] max-w-[340px] overflow-y-auto animate-in ${sidebarDockSide === 'left' ? 'slide-in-from-left' : 'slide-in-from-right'} duration-200`}
        >
          {/* Header depending on element type */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-1.5 mr-2">
              {elements[editingTextId].type === 'table' && <Table className="w-4 h-4 text-cyan-600" />}
              {elements[editingTextId].type === 'flowchart' && <Workflow className="w-4 h-4 text-emerald-600" />}
              {elements[editingTextId].type === 'mindmap' && <Network className="w-4 h-4 text-indigo-600" />}
              {elements[editingTextId].type === 'emoji' && <Smile className="w-4 h-4 text-amber-500" />}
              {elements[editingTextId].type === 'gif' && <RefreshCw className="w-4 h-4 text-pink-600" />}
              {elements[editingTextId].type === 'rect' && <Square className="w-4 h-4 text-blue-600" />}
              {elements[editingTextId].type === 'circle' && <Circle className="w-4 h-4 text-violet-600" />}
              <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider truncate">
                {elements[editingTextId].type === 'table' && 'Tabelle'}
                {elements[editingTextId].type === 'flowchart' && 'Flussdiagramm'}
                {elements[editingTextId].type === 'mindmap' && (
                  editingBranchIndex === 0 ? 'Hauptthema' :
                  editingBranchIndex !== null ? `Zweig ${editingBranchIndex}` :
                  'Mindmap'
                )}
                {elements[editingTextId].type === 'emoji' && 'Emoji'}
                {elements[editingTextId].type === 'gif' && 'GIF'}
                {elements[editingTextId].type === 'sticky' && 'Notiz'}
                {elements[editingTextId].type === 'text' && 'Text'}
                {elements[editingTextId].type === 'rect' && 'Rechteck Text'}
                {elements[editingTextId].type === 'circle' && 'Kreis Text'}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => setSidebarDockSide(prev => prev === 'left' ? 'right' : 'left')}
                className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all flex items-center justify-center gap-1"
                title={sidebarDockSide === 'left' ? "Rechts andocken" : "Links andocken"}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="text-[9px] font-extrabold">{sidebarDockSide === 'left' ? "→" : "←"}</span>
              </button>
              <button 
                onClick={handleFinishEditingText}
                className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all"
                title="Schließen"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Textarea for actual text input */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Text / Inhalt:</span>
            <textarea
              ref={textareaRef}
              value={editTextValue}
              onChange={(e) => setEditTextValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && elements[editingTextId].type !== 'table' && elements[editingTextId].type !== 'mindmap') {
                  e.preventDefault();
                  handleFinishEditingText();
                }
                if (e.key === 'Escape') {
                  handleFinishEditingText();
                }
              }}
              className="p-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded-xl border border-slate-200 bg-slate-50/50 text-slate-800 leading-normal min-h-[60px]"
              placeholder={
                elements[editingTextId].type === 'table' ? 'Spalten mit | trennen, Zeilen mit Enter' :
                elements[editingTextId].type === 'mindmap' ? (
                  editingBranchIndex === 0 ? 'Hauptthema Text...' :
                  editingBranchIndex !== null ? 'Zweig Text...' :
                  'Zeile 1: Hauptthema\nZeilen darunter: Zweige'
                ) :
                'Geben Sie hier den Inhalt ein...'
              }
            />
          </div>

          {/* Specialized Controls based on element type */}

          {/* 1.5 MINDMAP NODE STYLING (SHAPE, BORDER COLOR, FILL COLOR) */}
          {elements[editingTextId].type === 'mindmap' && editingBranchIndex !== null && (() => {
            const currentElement = elements[editingTextId];
            const activeIndex = editingBranchIndex;
            const currentShape = currentElement.nodeShapes?.[activeIndex] || 'rect';
            const currentFill = currentElement.nodeFillColors?.[activeIndex] || (activeIndex === 0 ? '#EEF2FF' : 'white');
            const currentStroke = currentElement.nodeColors?.[activeIndex] || currentElement.color || '#6366F1';

            const shapes = [
              { id: 'rect', name: 'Rechteck', icon: '▢' },
              { id: 'pill', name: 'Pille', icon: '⌾' },
              { id: 'oval', name: 'Oval', icon: '◯' },
              { id: 'diamond', name: 'Raute', icon: '♢' },
            ];

            const borderColors = [
              '#1F2937', // Charcoal
              '#6366F1', // Indigo
              '#3B82F6', // Blue
              '#10B981', // Green
              '#F59E0B', // Yellow
              '#EF4444', // Red
              '#EC4899', // Pink
              '#8B5CF6', // Purple
              '#06B6D4', // Cyan
            ];

            const fillColors = [
              { hex: 'transparent', name: 'Transparent' },
              { hex: '#FFFFFF', name: 'Weiß' },
              { hex: '#EEF2FF', name: 'Hellblau' },
              { hex: '#FFF1F2', name: 'Hellrot' },
              { hex: '#ECFDF5', name: 'Hellgrün' },
              { hex: '#FFFBEB', name: 'Hellgelb' },
              { hex: '#F5F3FF', name: 'Helllila' },
            ];

            return (
              <div className="flex flex-col gap-3.5 bg-slate-50 p-3 rounded-xl border border-slate-100 animate-in fade-in-50 slide-in-from-bottom-2 duration-150">
                <span className="text-[10px] text-slate-500 font-extrabold uppercase">Knoten-Stil anpassen:</span>
                
                {/* Shape Selector */}
                <div className="flex flex-col gap-1">
                  <span className="text-[9px] text-slate-400 font-bold uppercase">Form:</span>
                  <div className="grid grid-cols-4 gap-1 bg-white p-1 rounded-lg border border-slate-200">
                    {shapes.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleUpdateSelectedElementStyle(undefined, undefined, undefined, s.id)}
                        className={`py-1.5 text-[10px] font-bold rounded flex flex-col items-center justify-center transition-all cursor-pointer ${
                          currentShape === s.id
                            ? 'bg-indigo-600 text-white shadow-xs'
                            : 'text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        <span className="text-sm leading-none mb-0.5">{s.icon}</span>
                        <span>{s.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Border Color */}
                <div className="flex flex-col gap-1">
                  <span className="text-[9px] text-slate-400 font-bold uppercase">Rahmen-Farbe:</span>
                  <div className="flex items-center gap-1.5 flex-wrap bg-white p-2 rounded-lg border border-slate-200">
                    {borderColors.map((colOption) => {
                      const isColorSelected = currentStroke === colOption;
                      return (
                        <button
                          key={colOption}
                          type="button"
                          onClick={() => handleUpdateSelectedElementStyle(colOption, undefined, undefined, undefined)}
                          className={`w-5.5 h-5.5 rounded-full border transition-transform duration-150 cursor-pointer hover:scale-110 flex items-center justify-center ${
                            isColorSelected ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: colOption }}
                        >
                          {isColorSelected && <Check className="w-3 h-3 text-white stroke-[3px]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Fill Color */}
                <div className="flex flex-col gap-1">
                  <span className="text-[9px] text-slate-400 font-bold uppercase">Hintergrund-Farbe:</span>
                  <div className="flex items-center gap-1.5 flex-wrap bg-white p-2 rounded-lg border border-slate-200">
                    {fillColors.map((c) => {
                      const isFillSelected = currentFill === c.hex;
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => handleUpdateSelectedElementStyle(undefined, c.hex, undefined, undefined)}
                          className={`w-5.5 h-5.5 rounded-full border transition-transform duration-150 cursor-pointer hover:scale-110 flex items-center justify-center relative ${
                            isFillSelected ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: c.hex === 'transparent' ? 'white' : c.hex }}
                          title={c.name}
                        >
                          {c.hex === 'transparent' && (
                            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-red-500/20 to-transparent rotate-45 border-t border-red-500 w-full h-0.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          )}
                          {isFillSelected && <Check className="w-3 h-3 text-slate-700 stroke-[3px] z-10" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* 1. TABLE CONTROLS */}
          {elements[editingTextId].type === 'table' && (
            <div className="flex flex-col gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-slate-500 font-extrabold uppercase">Zeilen & Spalten:</span>
                <span className="text-[9px] text-slate-400 font-medium">Automatische pipe-Generierung</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      const rows = editTextValue.split('\n');
                      const colCount = rows[0] ? rows[0].split('|').length : 2;
                      const newRow = Array(colCount).fill('Zelle').join(' | ');
                      setEditTextValue(prev => prev + '\n' + newRow);
                    }}
                    className="flex-1 py-1 px-2 text-[11px] font-bold bg-white text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 flex items-center justify-center gap-1 transition-all"
                  >
                    <Plus className="w-3 h-3 text-emerald-500" />
                    <span>Zeile +</span>
                  </button>
                  <button
                    onClick={() => {
                      const rows = editTextValue.split('\n');
                      if (rows.length > 1) {
                        setEditTextValue(rows.slice(0, -1).join('\n'));
                      }
                    }}
                    className="py-1 px-2 text-[11px] font-bold bg-white text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 flex items-center justify-center transition-all"
                  >
                    <Minus className="w-3 h-3 text-red-500" />
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => {
                      const rows = editTextValue.split('\n');
                      const updated = rows.map(r => {
                        const cols = r.split('|').map(c => c.trim());
                        cols.push('Zelle');
                        return cols.join(' | ');
                      });
                      setEditTextValue(updated.join('\n'));
                    }}
                    className="flex-1 py-1 px-2 text-[11px] font-bold bg-white text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 flex items-center justify-center gap-1 transition-all"
                  >
                    <Plus className="w-3 h-3 text-emerald-500" />
                    <span>Spalte +</span>
                  </button>
                  <button
                    onClick={() => {
                      const rows = editTextValue.split('\n');
                      const updated = rows.map(r => {
                        const cols = r.split('|').map(c => c.trim());
                        if (cols.length > 1) {
                          cols.pop();
                        }
                        return cols.join(' | ');
                      });
                      setEditTextValue(updated.join('\n'));
                    }}
                    className="py-1 px-2 text-[11px] font-bold bg-white text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 flex items-center justify-center transition-all"
                  >
                    <Minus className="w-3 h-3 text-red-500" />
                  </button>
                </div>
              </div>
              <p className="text-[9px] text-slate-400 font-semibold leading-normal">
                💡 Erste Zeile dient als Überschrift (fett). Spalten trennen mit <code className="bg-slate-200 px-1 rounded">|</code>.
              </p>
            </div>
          )}

          {/* 2. FLOWCHART CONTROLS */}
          {elements[editingTextId].type === 'flowchart' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-col gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-500 font-extrabold uppercase">Form-Auswahl:</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => {
                      const cleanText = getCleanFlowchartText(editTextValue) || 'Prozess-Schritt';
                      setEditTextValue(cleanText);
                    }}
                    className={`py-1 px-2 text-[10px] font-bold rounded-lg border flex items-center gap-1.5 transition-all ${
                      getFlowchartShape(editTextValue) === 'process'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="w-3 h-2 bg-emerald-400 border border-emerald-600 rounded-sm" />
                    <span>Prozess (Rechteck)</span>
                  </button>

                  <button
                    onClick={() => {
                      const cleanText = getCleanFlowchartText(editTextValue) || 'Entscheidung';
                      setEditTextValue(cleanText + ' ?');
                    }}
                    className={`py-1 px-2 text-[10px] font-bold rounded-lg border flex items-center gap-1.5 transition-all ${
                      getFlowchartShape(editTextValue) === 'decision'
                        ? 'bg-amber-50 border-amber-300 text-amber-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="w-2.5 h-2.5 bg-amber-300 border border-amber-500 rotate-45" />
                    <span>Entscheidung (Raute)</span>
                  </button>

                  <button
                    onClick={() => {
                      const cleanText = getCleanFlowchartText(editTextValue) || 'Datenbank';
                      setEditTextValue(cleanText + ' [db]');
                    }}
                    className={`py-1 px-2 text-[10px] font-bold rounded-lg border flex items-center gap-1.5 transition-all ${
                      getFlowchartShape(editTextValue) === 'database'
                        ? 'bg-sky-50 border-sky-300 text-sky-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="w-2.5 h-3 bg-sky-300 border border-sky-500 rounded-sm" />
                    <span>Datenbank (Zylinder)</span>
                  </button>

                  <button
                    onClick={() => {
                      const cleanText = getCleanFlowchartText(editTextValue) || 'Start/Ende';
                      setEditTextValue(`(${cleanText})`);
                    }}
                    className={`py-1 px-2 text-[10px] font-bold rounded-lg border flex items-center gap-1.5 transition-all ${
                      getFlowchartShape(editTextValue) === 'terminator'
                        ? 'bg-rose-50 border-rose-300 text-rose-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="w-3.5 h-2 bg-rose-300 border border-rose-500 rounded-full" />
                    <span>Terminator (Kapsel)</span>
                  </button>

                  <button
                    onClick={() => {
                      const cleanText = getCleanFlowchartText(editTextValue) || 'Daten';
                      setEditTextValue(cleanText + ' [data]');
                    }}
                    className={`py-1 px-2 text-[10px] font-bold rounded-lg border flex items-center gap-1.5 transition-all col-span-2 ${
                      getFlowchartShape(editTextValue) === 'data'
                        ? 'bg-purple-50 border-purple-300 text-purple-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="w-3.5 h-2 bg-purple-300 border border-purple-500 skew-x-12" />
                    <span>Eingabe/Ausgabe (Parallelogramm)</span>
                  </button>
                </div>
              </div>

              {/* Dynamic Theme Color Selector */}
              <div className="flex flex-col gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-500 font-extrabold uppercase">Box-Farbe & Thema:</span>
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { name: 'Standard Grün', fill: '#ECFDF5', stroke: '#059669' },
                    { name: 'Gelb', fill: '#FFFBEB', stroke: '#D97706' },
                    { name: 'Rot', fill: '#FFF1F2', stroke: '#E11D48' },
                    { name: 'Blau', fill: '#F0F9FF', stroke: '#0284C7' },
                    { name: 'Lila', fill: '#F5F3FF', stroke: '#7C3AED' },
                    { name: 'Grau', fill: '#F8FAFC', stroke: '#475569' },
                  ].map((theme) => (
                    <button
                      key={theme.name}
                      onClick={() => handleUpdateElementStyle(theme.fill, theme.stroke)}
                      className={`w-6 h-6 rounded-full border transition-transform duration-150 cursor-pointer flex items-center justify-center ${
                        elements[editingTextId].fillColor === theme.fill ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: theme.fill, borderColor: theme.stroke }}
                      title={theme.name}
                    >
                      <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: theme.stroke }} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 3. MINDMAP CONTROLS */}
          {elements[editingTextId].type === 'mindmap' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-col gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-500 font-extrabold uppercase">Zweige verwalten:</span>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      const lines = editTextValue.split('\n');
                      setEditTextValue(prev => prev + '\nNeuer Zweig ' + lines.length);
                    }}
                    className="flex-1 py-1 px-2.5 text-[11px] font-bold bg-white text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 flex items-center justify-center gap-1 transition-all"
                  >
                    <Plus className="w-3 h-3 text-indigo-500" />
                    <span>Zweig hinzufügen</span>
                  </button>
                  <button
                    onClick={() => {
                      const lines = editTextValue.split('\n');
                      if (lines.length > 1) {
                        setEditTextValue(lines.slice(0, -1).join('\n'));
                      }
                    }}
                    className="py-1 px-2.5 text-[11px] font-bold bg-white text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 flex items-center justify-center gap-1 transition-all text-red-600 hover:bg-red-50/50"
                  >
                    <Minus className="w-3 h-3" />
                    <span>Entfernen</span>
                  </button>
                </div>
                <p className="text-[9px] text-slate-400 font-semibold leading-normal">
                  💡 Erste Zeile bildet die Mitte, jede weitere Zeile ist ein Ast, der automatisch verbunden wird.
                </p>
              </div>

              {/* Dynamic Mindmap Theme Color Selector */}
              <div className="flex flex-col gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-500 font-extrabold uppercase">Zentrum-Farbe & Thema:</span>
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { name: 'Indigo', fill: '#EEF2FF', stroke: '#6366F1' },
                    { name: 'Pink', fill: '#FFF1F2', stroke: '#F43F5E' },
                    { name: 'Grün', fill: '#ECFDF5', stroke: '#10B981' },
                    { name: 'Gelb', fill: '#FFFBEB', stroke: '#F59E0B' },
                    { name: 'Blau', fill: '#F0F9FF', stroke: '#0EA5E9' },
                    { name: 'Lila', fill: '#F5F3FF', stroke: '#8B5CF6' },
                  ].map((theme) => (
                    <button
                      key={theme.name}
                      onClick={() => handleUpdateElementStyle(theme.fill, theme.stroke)}
                      className={`w-6 h-6 rounded-full border transition-transform duration-150 cursor-pointer flex items-center justify-center ${
                        elements[editingTextId].fillColor === theme.fill ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: theme.fill, borderColor: theme.stroke }}
                      title={theme.name}
                    >
                      <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: theme.stroke }} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. EMOJI CONTROLS */}
          {elements[editingTextId].type === 'emoji' && (
            <div className="flex flex-col gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-500 font-extrabold uppercase">Quick Emoji Picker:</span>
              <div className="grid grid-cols-8 gap-1.5 justify-items-center">
                {['😀','🚀','💡','🎉','👍','❤️','🔥','✅','❌','⭐','🎯','📌','🎨','💻','📈','⚠️'].map((emo) => (
                  <button
                    key={emo}
                    onClick={() => setEditTextValue(emo)}
                    className="w-7 h-7 text-sm rounded-lg hover:bg-slate-200 flex items-center justify-center transition-all cursor-pointer"
                  >
                    {emo}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 5. GIF CONTROLS */}
          {elements[editingTextId].type === 'gif' && (
            <div className="flex flex-col gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-500 font-extrabold uppercase">Beliebte GIF-Vorlagen:</span>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { name: '🎉 Erfolg', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExdWxhN3B6cmZ5cnZudHlhd3p3NTAydWlrbmQ4NmdpcTRjNHRzNXNjdSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3NtY188QaxDdC/giphy.gif' },
                  { name: '👍 Super!', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExM3pjdW15eTdwNWVpNHBmdnV0ZHVreWNtc2c2bXRmMW94eDFmNHB3NSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/t3s3vE6BHNRM4/giphy.gif' },
                  { name: '💡 Brainstorming', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExcmVzYnVyM2N5bHRuZmQ4N2Rlb2RkcmwwdGRnbXFrZjJreTZuNGphMSZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/26xBI73gWquCBBCDe/giphy.gif' },
                  { name: '💻 Arbeitet...', url: 'https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExbTZmaG5kNjRmdjJ4MXFscG1xMDNsZmptYzU4MDl2ZnQ3MHFuMDc4NiZlcD12MV9pbnRlcm5hbF9naWZfYnlfaWQmY3Q9Zw/3orifg31w2MOgZUMyA/giphy.gif' }
                ].map((gifPreset) => (
                  <button
                    key={gifPreset.name}
                    onClick={() => setEditTextValue(gifPreset.url)}
                    className="py-1 px-1.5 text-[10px] bg-white border border-slate-200 rounded-lg font-bold text-slate-700 hover:bg-slate-100 truncate text-left transition-all"
                  >
                    {gifPreset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 6. STICKY NOTE COLOR SELECTOR */}
          {elements[editingTextId].type === 'sticky' && (
            <div className="flex flex-col gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-500 font-extrabold uppercase">Zettel-Farbe:</span>
              <div className="flex items-center gap-3">
                {[
                  { hex: '#FEF08A', name: 'Gelb' },
                  { hex: '#FBCFE8', name: 'Pink' },
                  { hex: '#BFDBFE', name: 'Blau' },
                  { hex: '#A7F3D0', name: 'Grün' },
                  { hex: '#DDD6FE', name: 'Lila' },
                ].map((c) => (
                  <button
                    key={c.hex}
                    onClick={() => handleUpdateStickyColor(c.hex)}
                    className={`w-6 h-6 rounded-full border transition-transform duration-150 cursor-pointer ${
                      elements[editingTextId].fillColor === c.hex ? 'scale-125 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c.hex }}
                    title={c.name}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Footer Action buttons */}
          <div className="flex items-center gap-2 border-t border-slate-100 pt-3 mt-1">
            <button
              onClick={() => {
                if (editingTextId && !isViewer) {
                  onDeleteElement(editingTextId);
                  setEditingTextId(null);
                  setEditTextValue('');
                }
              }}
              className="py-1.5 px-3 rounded-xl text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 hover:text-red-800 transition-colors cursor-pointer mr-auto"
            >
              Löschen
            </button>
            <button
              onClick={() => {
                setEditingTextId(null);
                setEditTextValue('');
              }}
              className="py-1.5 px-3 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              onClick={handleFinishEditingText}
              className="py-1.5 px-4 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 hover:shadow-lg hover:shadow-indigo-600/15 flex items-center gap-1 transition-all cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Speichern</span>
            </button>
          </div>
        </div>
      )}

      {/* Polyline / Polyarrow / Flight Route active drawing control badge */}
      {currentElementId && (elements[currentElementId]?.type === 'polyline' || elements[currentElementId]?.type === 'polyarrow' || elements[currentElementId]?.type === 'flight_route') && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 text-white font-semibold text-xs px-4 py-2.5 rounded-full shadow-2xl backdrop-blur-md flex items-center gap-3 border border-slate-700 animate-in fade-in slide-in-from-bottom-3">
          <span className="flex h-2 w-2 relative">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
          </span>
          <span>
            {elements[currentElementId]?.type === 'flight_route'
              ? `Flugroute (${flightGroundSpeed} kt GS · ${getNmPerMinute(flightGroundSpeed).toFixed(1)} NM/min)`
              : elements[currentElementId]?.type === 'polyarrow'
              ? 'Mehrfach-Pfeil'
              : 'Mehrfachlinie'}{' '}
            wird gezeichnet...
          </span>
          <span className="text-white/60 font-medium">| Doppelklick, Enter oder</span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleFinishPolyline();
            }}
            className="bg-emerald-500 hover:bg-emerald-600 text-white px-3 py-1 rounded-full font-bold transition-all flex items-center gap-1 cursor-pointer shadow-sm hover:scale-105 active:scale-95"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Fertigstellen</span>
          </button>
        </div>
      )}

      {/* Tactical IP (□) / TGT (△) Route-Connection HUD */}
      {!isCalibratingMap && (activeTool === 'ip_marker' || activeTool === 'tgt_marker') && (() => {
        const targetRoute = findTargetFlightRoute(elements, currentElementId, selectedElementId);
        if (!targetRoute || !targetRoute.points || targetRoute.points.length === 0) return null;
        const routeData = parseFlightRouteData(targetRoute.text);
        const isActivelyDrawingTarget = Boolean(
          currentElementId && currentElementId === targetRoute.id && isDrawing
        );
        const lastCommittedIdx = Math.max(
          0,
          isActivelyDrawingTarget && targetRoute.points.length >= 2
            ? targetRoute.points.length - 2
            : targetRoute.points.length - 1
        );
        const lastWpLabel = getWaypointDisplayLabel(routeData, lastCommittedIdx);
        const lastWpIsIp = getWaypointType(routeData, lastCommittedIdx) === 'ip';
        const isTgt = activeTool === 'tgt_marker';

        return (
          <div
            data-testid="tactical-connect-hud"
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 text-white font-semibold text-xs px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-3 border border-amber-400/70 max-w-[95vw]"
          >
            <Link2 className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              {!placeStandaloneMarker
                ? isTgt
                  ? `△ TGT ab ${lastWpLabel} verbinden${lastWpIsIp ? ` (${IP_TO_TARGET_DEFAULT_GS} kt)` : ''} — Klick zeichnet Leg & Tickmarks weiter (Klick auf WP wandelt um)`
                  : `□ IP ab ${lastWpLabel} verbinden — Klick zeichnet Leg & Tickmarks weiter (Klick auf WP wandelt um)`
                : `Freies ${isTgt ? '△ TGT' : '□ IP'} Einzel-Symbol (nicht mit Route verbunden)`}
            </span>
            <button
              type="button"
              onClick={() => setPlaceStandaloneMarker((v) => !v)}
              className="px-2.5 py-1 rounded-full bg-slate-700 hover:bg-slate-600 text-amber-300 font-bold text-[11px] cursor-pointer transition-colors shrink-0"
            >
              {placeStandaloneMarker ? 'An Route anhängen' : 'Als Einzelsymbol'}
            </button>
          </div>
        );
      })()}

      {/* Interactive 2-Point Map Calibration HUD (shown while picking P1 & P2) */}
      {isCalibratingMap && (!calPoint1 || !calPoint2) && (
        <div
          data-testid="map-calibration-hud"
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 text-white font-semibold text-xs px-4 py-2.5 rounded-full shadow-2xl flex items-center gap-3 border border-amber-400/70"
        >
          <Ruler className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            {!calPoint1
              ? 'Karten-Kalibrierung (1/2): Ersten Referenzpunkt auf der Karte anklicken (z. B. 1° Breite oder 0 NM auf der Maßstabsleiste)'
              : 'Karten-Kalibrierung (2/2): Zweiten Referenzpunkt anklicken (z. B. 60 NM / 150 NM) — Leertaste zum Verschieben'}
          </span>
          <button
            type="button"
            onClick={() => onCancelMapCalibration?.()}
            className="px-2.5 py-1 rounded-full bg-slate-700 hover:bg-slate-600 text-slate-100 font-bold text-[11px] cursor-pointer transition-colors"
          >
            Abbrechen
          </button>
        </div>
      )}

      {isCalibratingMap && calPoint1 && calPoint2 && (() => {
        const distPx = Math.hypot(calPoint2.x - calPoint1.x, calPoint2.y - calPoint1.y);
        const parsedNm = parseFloat(calDistanceNm.replace(',', '.'));
        const computedScale = computePxPerNmFromTwoPoints(calPoint1, calPoint2, parsedNm);
        const popW = 296;
        const popH = 268;
        const containerW = containerRef.current?.clientWidth || 1280;
        const containerH = containerRef.current?.clientHeight || 800;
        const midScreenX = ((calPoint1.x + calPoint2.x) / 2) * zoom + panOffset.x;
        const midScreenY = ((calPoint1.y + calPoint2.y) / 2) * zoom + panOffset.y;
        const left = Math.max(14, Math.min(containerW - popW - 14, midScreenX - popW / 2));
        const top = Math.max(110, Math.min(containerH - popH - 20, midScreenY + 24));

        return (
          <div
            data-testid="map-calibration-popover"
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            style={{ left: `${left}px`, top: `${top}px`, width: `${popW}px` }}
            className="absolute z-50 bg-slate-900 text-white rounded-2xl shadow-2xl border-2 border-amber-400 p-3.5 space-y-2.5"
          >
            <div className="flex items-center justify-between border-b border-slate-700 pb-2">
              <div className="flex items-center gap-1.5">
                <Ruler className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-extrabold tracking-tight">Maßstab kalibrieren</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-amber-300 font-bold">
                  {Math.round(distPx)} px
                </span>
                <button
                  type="button"
                  onClick={() => onCancelMapCalibration?.()}
                  aria-label="Kalibrierung schließen"
                  className="p-0.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Schnellauswahl (Karten-Referenz)
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { label: "30 NM (30' Breite)", val: '30' },
                  { label: '60 NM (1° Breite)', val: '60' },
                  { label: '100 NM (Leiste)', val: '100' },
                  { label: '150 NM (ONC)', val: '150' },
                ].map((preset) => (
                  <button
                    key={preset.val}
                    type="button"
                    onClick={() => setCalDistanceNm(preset.val)}
                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all cursor-pointer ${
                      calDistanceNm === preset.val
                        ? 'bg-amber-400 border-amber-300 text-slate-950'
                        : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label className="flex-1 flex flex-col gap-0.5">
                <span className="text-[10px] font-bold text-slate-400">Reale Distanz (NM)</span>
                <input
                  type="number"
                  min={1}
                  max={2000}
                  step="any"
                  aria-label="Referenzdistanz in NM"
                  value={calDistanceNm}
                  onChange={(e) => setCalDistanceNm(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-600 text-sm font-mono font-extrabold text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <div className="text-right pt-3">
                <div className="text-[10px] text-slate-400 font-bold">Ergebnis</div>
                <div className="text-xs font-mono font-extrabold text-emerald-300">
                  {computedScale !== null ? `${computedScale.toFixed(2)} px/NM` : 'Ungültig'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                disabled={computedScale === null}
                onClick={() => {
                  if (computedScale !== null) {
                    onApplyMapCalibration?.(computedScale);
                    setCalPoint1(null);
                    setCalPoint2(null);
                    setCalHoverPos(null);
                  }
                }}
                className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-extrabold text-xs cursor-pointer transition-colors flex items-center justify-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Kalibrierung übernehmen</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalPoint1(null);
                  setCalPoint2(null);
                  setCalHoverPos(null);
                }}
                className="py-1.5 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer transition-colors"
              >
                Neu
              </button>
            </div>
          </div>
        );
      })()}

      {/* Inline Upright (0°) Dog House Editor Overlay when double-clicking a route leg's Dog House */}
      {editingRouteLeg && elements[editingRouteLeg.elementId]?.type === 'flight_route' && (() => {
        const routeEl = elements[editingRouteLeg.elementId];
        const rData = parseFlightRouteData(routeEl.text);
        const rGeom = computeFlightRouteGeometry({ x: routeEl.x, y: routeEl.y }, routeEl.points || [], rData);
        const leg = rGeom.legs.find((l) => l.index === editingRouteLeg.legIndex);
        if (!leg) return null;
        const dh = resolveLegDogHouse(leg, rData);

        const editorW = 240;
        const editorH = 278;
        const containerW = containerRef.current?.clientWidth || 1280;
        const containerH = containerRef.current?.clientHeight || 800;
        const rawLeft = dh.anchorX * zoom + panOffset.x - editorW / 2;
        const rawTop = dh.anchorY * zoom + panOffset.y - editorH / 2;
        const clampedLeft = Math.max(12, Math.min(containerW - editorW - 12, rawLeft));
        const clampedTop = Math.max(12, Math.min(containerH - editorH - 12, rawTop));

        const patchLegField = (patch: Partial<FlightRouteLegDogHouse>) => {
          const nextData = updateLegDogHouse(rData, leg.index, { ...patch, upright: true });
          const updated: WhiteboardElement = {
            ...routeEl,
            text: JSON.stringify(nextData),
            updatedAt: Date.now(),
          };
          setElements(prev => ({ ...prev, [routeEl.id]: updated }));
          onUpdateElement(updated);
        };

        const setLegSpeedKt = (gsKt: number | null) => {
          const nextData = updateLegDogHouse(setLegGroundSpeed(rData, leg.index, gsKt), leg.index, { upright: true });
          const updated: WhiteboardElement = {
            ...routeEl,
            text: JSON.stringify(nextData),
            updatedAt: Date.now(),
          };
          setElements(prev => ({ ...prev, [routeEl.id]: updated }));
          onUpdateElement(updated);
        };

        const alignBackToFlightDirection = () => {
          const nextData = toggleLegDogHouseUpright(rData, leg.index, false);
          const updated: WhiteboardElement = {
            ...routeEl,
            text: JSON.stringify(nextData),
            updatedAt: Date.now(),
          };
          setElements(prev => ({ ...prev, [routeEl.id]: updated }));
          onUpdateElement(updated);
          setEditingRouteLeg(null);
        };

        return (
          <div
            data-testid="inline-leg-doghouse-editor"
            style={{ left: clampedLeft, top: clampedTop, width: editorW }}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            className="absolute z-50 pointer-events-auto select-none drop-shadow-2xl"
          >
            {/* Pentagonal Roof */}
            <div className="relative h-[68px] w-full">
              <svg viewBox="0 0 228 68" className="absolute inset-0 w-full h-full pointer-events-none">
                <polygon
                  points="114,2 226,67 2,67"
                  fill="#FEF3C7"
                  stroke="#0F172A"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
                <polygon
                  points="114,5 221,65 7,65"
                  fill="none"
                  stroke={routeEl.color && routeEl.color !== 'transparent' ? routeEl.color : '#E11D48'}
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="relative z-10 h-full flex flex-col items-center justify-end pb-1.5 px-10">
                <input
                  type="text"
                  aria-label="Dog House Leg-Name"
                  value={dh.legLabel}
                  onChange={(e) => patchLegField({ legLabel: e.target.value })}
                  className="w-28 text-center text-[10px] font-extrabold uppercase tracking-wider text-amber-800 bg-white/80 hover:bg-white focus:bg-white rounded px-1 py-0.5 border border-amber-300/80 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  type="text"
                  aria-label="Dog House Kurs / Heading"
                  value={dh.heading}
                  onChange={(e) => patchLegField({ heading: e.target.value })}
                  className="w-28 mt-0.5 text-center text-sm font-mono font-black text-slate-950 bg-white/90 hover:bg-white focus:bg-white rounded px-1 py-0.5 border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            {/* 3x2 Editable Tactical Body */}
            <div className="bg-white border-x-2 border-b-2 border-slate-900 rounded-b-xl overflow-hidden shadow-xl">
              <div className="grid grid-cols-2 divide-x divide-slate-300 border-b border-slate-300">
                <label className="flex flex-col items-center px-1.5 py-1">
                  <span className="text-[8px] font-extrabold uppercase tracking-wider text-slate-400">DIST</span>
                  <input
                    type="text"
                    aria-label="Dog House Distanz"
                    value={dh.distance}
                    onChange={(e) => patchLegField({ distance: e.target.value })}
                    className="w-full text-center text-[11px] font-mono font-extrabold text-slate-900 bg-slate-50 focus:bg-white rounded px-1 py-0.5 border border-transparent focus:border-indigo-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col items-center px-1.5 py-1">
                  <span className="text-[8px] font-extrabold uppercase tracking-wider text-slate-400">ETE</span>
                  <input
                    type="text"
                    aria-label="Dog House Flugzeit ETE"
                    value={dh.ete}
                    onChange={(e) => patchLegField({ ete: e.target.value })}
                    className="w-full text-center text-[11px] font-mono font-extrabold text-slate-900 bg-slate-50 focus:bg-white rounded px-1 py-0.5 border border-transparent focus:border-indigo-400 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 divide-x divide-slate-300 border-b border-slate-300">
                <label className="flex flex-col items-center px-1.5 py-1">
                  <span className="text-[8px] font-extrabold uppercase tracking-wider text-slate-400">ALT</span>
                  <input
                    type="text"
                    aria-label="Dog House Flughöhe ALT"
                    value={dh.altitude}
                    onChange={(e) => patchLegField({ altitude: e.target.value })}
                    className="w-full text-center text-[11px] font-mono font-extrabold text-slate-900 bg-slate-50 focus:bg-white rounded px-1 py-0.5 border border-transparent focus:border-indigo-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col items-center px-1.5 py-1">
                  <span className="text-[8px] font-extrabold uppercase tracking-wider text-rose-500">ESA</span>
                  <input
                    type="text"
                    aria-label="Dog House ESA"
                    value={dh.esa}
                    onChange={(e) => patchLegField({ esa: e.target.value })}
                    className="w-full text-center text-[11px] font-mono font-extrabold text-rose-700 bg-rose-50/50 focus:bg-white rounded px-1 py-0.5 border border-transparent focus:border-rose-400 focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 divide-x divide-slate-300 border-b border-slate-200">
                <label className="flex flex-col items-center px-1.5 py-1">
                  <span className="text-[8px] font-extrabold uppercase tracking-wider text-emerald-600">EFR / FUEL</span>
                  <input
                    type="text"
                    aria-label="Dog House Kraftstoff EFR"
                    value={dh.fuel}
                    onChange={(e) => patchLegField({ fuel: e.target.value })}
                    className="w-full text-center text-[11px] font-mono font-extrabold text-emerald-800 bg-emerald-50/50 focus:bg-white rounded px-1 py-0.5 border border-transparent focus:border-emerald-400 focus:outline-none"
                  />
                </label>
                <label className="flex flex-col items-center px-1.5 py-1">
                  <span className="text-[8px] font-extrabold uppercase tracking-wider text-slate-400">GS / TAS</span>
                  <input
                    type="text"
                    aria-label="Dog House Groundspeed"
                    value={dh.speed}
                    onChange={(e) => patchLegField({ speed: e.target.value })}
                    className="w-full text-center text-[11px] font-mono font-extrabold text-slate-900 bg-slate-50 focus:bg-white rounded px-1 py-0.5 border border-transparent focus:border-indigo-400 focus:outline-none"
                  />
                </label>
              </div>

              {/* Quick Per-Leg Groundspeed Recalculation (Ticks + ETE) */}
              <div className="px-2 py-1.5 bg-slate-50 border-b border-slate-200 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[8.5px] font-extrabold uppercase tracking-wider text-slate-500">
                    Leg-GS (Tickmarks &amp; ETE)
                  </span>
                  <span className={`text-[8.5px] font-mono font-extrabold ${
                    dh.speedSource === 'ip_to_tgt'
                      ? 'text-rose-600'
                      : dh.speedSource === 'custom'
                        ? 'text-indigo-600'
                        : 'text-slate-500'
                  }`}>
                    {dh.speedSource === 'ip_to_tgt'
                      ? `Auto ${IP_TO_TARGET_DEFAULT_GS} kt (IP→TGT)`
                      : dh.speedSource === 'custom'
                        ? `Individuell (${dh.groundSpeedKt} kt)`
                        : `Route (${dh.groundSpeedKt} kt)`}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {FLIGHT_GROUNDSPEEDS.map((gs) => (
                    <button
                      key={gs}
                      type="button"
                      aria-label={`Inline Leg-GS ${gs} kt`}
                      onClick={() => setLegSpeedKt(gs)}
                      className={`flex-1 py-0.5 rounded text-[9.5px] font-mono font-extrabold cursor-pointer transition-colors ${
                        dh.groundSpeedKt === gs
                          ? dh.speedSource === 'ip_to_tgt'
                            ? 'bg-rose-600 text-white'
                            : 'bg-slate-900 text-amber-300'
                          : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {gs}
                    </button>
                  ))}
                  {dh.speedSource === 'custom' && (
                    <button
                      type="button"
                      aria-label="Inline Leg-GS auf Auto zurücksetzen"
                      onClick={() => setLegSpeedKt(null)}
                      className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 hover:bg-amber-200 text-amber-900 cursor-pointer"
                      title="Auf Standard / IP→TGT (540 kt) zurücksetzen"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>

              {/* Action bar: re-align to flight direction OR keep straightened (0°) */}
              <div className="flex items-center justify-between gap-1.5 p-1.5 bg-slate-900 text-white">
                <button
                  type="button"
                  onClick={alignBackToFlightDirection}
                  aria-label="In Flugrichtung ausrichten"
                  className="flex-1 py-1 px-2 rounded-lg text-[10px] font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <Compass className="w-3 h-3" />
                  <span>Flugrichtung</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingRouteLeg(null)}
                  aria-label="Bearbeitung abschließen"
                  className="flex-1 py-1 px-2 rounded-lg text-[10px] font-bold bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center gap-1 cursor-pointer transition-colors"
                >
                  <Check className="w-3 h-3" />
                  <span>Fertig (0°)</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Inline Floating Popover for Selected Individual Route Waypoint (Rename / Symbol / Delete) */}
      {selectedRouteWaypoint && !draggingRouteWaypoint && activeTool === 'select' && !isViewer && (() => {
        const routeEl = elements[selectedRouteWaypoint.elementId];
        if (!routeEl || routeEl.type !== 'flight_route' || !routeEl.points) return null;
        const wpIdx = selectedRouteWaypoint.wpIndex;
        const pt = routeEl.points[wpIdx];
        if (!pt) return null;

        const rData = parseFlightRouteData(routeEl.text);
        const curType = getWaypointType(rData, wpIdx);
        const defaultLbl = getDefaultWaypointLabel(rData, wpIdx);
        const customLbl = rData.waypointLabels?.[String(wpIdx)] ?? '';
        const canDeleteWp = routeEl.points.length > 2;

        const canvasRect = containerRef.current?.getBoundingClientRect();
        const originLeft = canvasRect ? canvasRect.left : 0;
        const originTop = canvasRect ? canvasRect.top : 0;
        const screenX = originLeft + (routeEl.x + pt.x) * zoom + panOffset.x;
        const screenY = originTop + (routeEl.y + pt.y) * zoom + panOffset.y;
        const popW = 264;
        const popH = 166;
        const maxLeft = typeof window !== 'undefined' ? window.innerWidth - popW - 340 : 820;
        const maxTop = typeof window !== 'undefined' ? window.innerHeight - popH - 24 : 650;
        const left = Math.max(16, Math.min(Math.max(16, maxLeft), screenX - popW / 2));
        const preferredBelow = screenY + 36;
        const top = preferredBelow <= maxTop
          ? Math.max(88, preferredBelow)
          : Math.max(88, screenY - popH - 28);

        const updateWpData = (nextData: ReturnType<typeof parseFlightRouteData>) => {
          const updated: WhiteboardElement = {
            ...routeEl,
            text: JSON.stringify(nextData),
            updatedAt: Date.now(),
          };
          setElements(prev => ({ ...prev, [routeEl.id]: updated }));
          onUpdateElement(updated);
        };

        const handleDeleteThisWp = () => {
          const deleted = deleteWaypointFromFlightRoute(
            { x: routeEl.x, y: routeEl.y },
            routeEl.points || [],
            rData,
            wpIdx
          );
          if (!deleted) return;
          const updated: WhiteboardElement = {
            ...routeEl,
            x: deleted.origin.x,
            y: deleted.origin.y,
            points: deleted.points,
            text: JSON.stringify(deleted.data),
            updatedAt: Date.now(),
          };
          setElements(prev => ({ ...prev, [routeEl.id]: updated }));
          onUpdateElement(updated);
          setSelectedRouteWaypoint(null);
        };

        return (
          <div
            data-testid="waypoint-edit-popover"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{ left, top, width: popW }}
            className="fixed z-40 bg-slate-900/95 text-white border border-amber-400/80 rounded-2xl shadow-2xl p-3 space-y-2.5 backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400">
                Wegpunkt {wpIdx + 1} bearbeiten
              </span>
              <button
                type="button"
                aria-label="Wegpunkt-Menü schließen"
                onClick={() => setSelectedRouteWaypoint(null)}
                className="p-0.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                aria-label="Wegpunkt-Name"
                value={customLbl}
                placeholder={defaultLbl}
                maxLength={24}
                onChange={(e) => updateWpData(setWaypointLabel(rData, wpIdx, e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') {
                    e.currentTarget.blur();
                  }
                }}
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-white placeholder-slate-400 focus:outline-hidden focus:border-amber-400"
              />
              <button
                type="button"
                disabled={!canDeleteWp}
                aria-label="Ausgewählten Wegpunkt löschen"
                title={canDeleteWp ? 'Diesen Wegpunkt löschen (Entf)' : 'Mindestens 2 Wegpunkte erforderlich'}
                onClick={handleDeleteThisWp}
                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Löschen</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => updateWpData(setWaypointType(rData, wpIdx, 'auto'))}
                className={`py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  curType === 'auto' || curType === 'cp'
                    ? 'bg-slate-600 text-white'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                ○ CP
              </button>
              <button
                type="button"
                onClick={() => updateWpData(setWaypointType(rData, wpIdx, 'ip'))}
                className={`py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  curType === 'ip'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                □ IP
              </button>
              <button
                type="button"
                onClick={() => updateWpData(setWaypointType(rData, wpIdx, 'tgt'))}
                className={`py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  curType === 'tgt'
                    ? 'bg-rose-500 text-white'
                    : 'bg-slate-800 text-rose-300 hover:text-white'
                }`}
              >
                △ TGT
              </button>
            </div>
            <p className="text-[10px] text-slate-400 leading-tight">
              Tipp: Wegpunkt auf der Karte direkt ziehen zum Verschieben · <strong>+</strong> auf einem Leg fügt einen Punkt ein.
            </p>
          </div>
        );
      })()}

      {/* Docked Selected Element Properties & Layering Panel */}
      {selectedElementId && activeTool === 'select' && !editingTextId && !isViewer && elements[selectedElementId] && (() => {
        const el = elements[selectedElementId];
        const hasFill = ['rect', 'circle', 'flowchart', 'sticky', 'table', 'doghouse', 'nav_ruler', 'ip_marker', 'tgt_marker'].includes(el.type);
        const hasStroke = ['pencil', 'rect', 'circle', 'line', 'arrow', 'polyline', 'polyarrow', 'flowchart', 'table', 'doghouse', 'nav_ruler', 'flightlog', 'flight_route', 'ip_marker', 'tgt_marker'].includes(el.type);
        const hasStrokeWidth = el.type !== 'text' && el.type !== 'image' && el.type !== 'emoji' && el.type !== 'gif' && el.type !== 'mindmap' && el.type !== 'screen_share';
        const isTextEditable = ['text', 'sticky', 'mindmap', 'flowchart', 'table', 'emoji', 'gif', 'rect', 'circle', 'ip_marker', 'tgt_marker'].includes(el.type);
        const isFlightElement = ['doghouse', 'nav_ruler', 'flightlog', 'flight_route'].includes(el.type);

        const colors = [
          { hex: '#1F2937', name: 'Charcoal' },
          { hex: '#EF4444', name: 'Red' },
          { hex: '#3B82F6', name: 'Blue' },
          { hex: '#10B981', name: 'Green' },
          { hex: '#F59E0B', name: 'Yellow' },
          { hex: '#8B5CF6', name: 'Violet' },
          { hex: '#14B8A6', name: 'Teal' },
        ];

        return (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className={`absolute ${sidebarDockSide === 'left' ? 'left-4' : 'right-4'} top-4 bottom-4 z-30 pointer-events-auto bg-white/98 border border-slate-200 shadow-2xl p-5 rounded-2xl flex flex-col gap-4 min-w-[340px] max-w-[340px] overflow-y-auto animate-in ${sidebarDockSide === 'left' ? 'slide-in-from-left' : 'slide-in-from-right'} duration-200`}
          >
            {/* Header: Title and Deselect Button */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div className="flex items-center gap-1.5 mr-2">
                <Layers className="w-4 h-4 text-indigo-600 animate-pulse" />
                <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider truncate">
                  Ebene & Stil ({el.type === 'mindmap' ? 'Mindmap' : el.type === 'flowchart' ? 'Flussdiagramm' : el.type === 'table' ? 'Tabelle' : el.type === 'sticky' ? 'Notiz' : el.type === 'rect' ? 'Rechteck' : el.type === 'circle' ? 'Kreis' : el.type === 'line' ? 'Linie' : el.type === 'arrow' ? 'Pfeil' : el.type === 'pencil' ? 'Freihand' : el.type === 'polyline' ? 'Linienzug' : el.type === 'polyarrow' ? 'Mehrfach-Pfeil' : el.type === 'doghouse' ? 'Dog House' : el.type === 'nav_ruler' ? 'Navigationslineal' : el.type === 'flightlog' ? 'Flightlog' : el.type === 'flight_route' ? 'Flugroute' : el.type === 'ip_marker' ? 'IP (4-Eck)' : el.type === 'tgt_marker' ? 'Target (3-Eck)' : el.type === 'screen_share' ? 'Live-Tab' : el.type === 'image' ? 'Karte / Bild' : el.type})
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => setSidebarDockSide(prev => prev === 'left' ? 'right' : 'left')}
                  className="p-1 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all flex items-center justify-center gap-1"
                  title={sidebarDockSide === 'left' ? "Rechts andocken" : "Links andocken"}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span className="text-[9px] font-extrabold">{sidebarDockSide === 'left' ? "→" : "←"}</span>
                </button>
                <button 
                  onClick={() => setSelectedElementId(null)}
                  className="p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-all"
                  title="Abwählen"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Quick Groundspeed & Time-Tickmark Switcher for Selected Flight Route */}
            {el.type === 'flight_route' && (() => {
              const rData = parseFlightRouteData(el.text);
              const rGeom = computeFlightRouteGeometry({ x: el.x, y: el.y }, el.points || [], rData);
              const updateRoute = (patch: Partial<typeof rData>) => {
                const next = { ...rData, ...patch };
                const updated: WhiteboardElement = {
                  ...el,
                  text: JSON.stringify(next),
                  updatedAt: Date.now(),
                };
                setElements(prev => ({ ...prev, [el.id]: updated }));
                onUpdateElement(updated);
              };
              return (
                <div className="bg-slate-900 text-white rounded-2xl p-3.5 space-y-3 border border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                      <Timer className="w-3.5 h-3.5" />
                      <span>Groundspeed (Tickmarks)</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-300">
                      {rGeom.totalDistanceNm.toFixed(1)} NM · {formatFlightTime(rGeom.totalTimeSec)}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      data-testid="resume-flight-route-btn"
                      onClick={() => {
                        const pts = el.points || [];
                        const last = pts[pts.length - 1] || { x: 0, y: 0 };
                        const updated: WhiteboardElement = {
                          ...el,
                          points: [...pts, { ...last }],
                          updatedAt: Date.now(),
                        };
                        setElements(prev => ({ ...prev, [el.id]: updated }));
                        setCurrentElementId(el.id);
                        setIsDrawing(true);
                        setActiveTool('flight_route');
                      }}
                      className="py-1.5 px-2 rounded-xl text-[10px] font-extrabold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-all cursor-pointer flex items-center justify-center gap-1"
                      title="Ab dem letzten Wegpunkt weitere Legs & Tickmarks weiterzeichnen"
                    >
                      <Route className="w-3 h-3" />
                      <span>+ Weiter</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaceStandaloneMarker(false);
                        setActiveTool('ip_marker');
                      }}
                      className="py-1.5 px-2 rounded-xl text-[10px] font-extrabold bg-amber-400/90 hover:bg-amber-300 text-slate-950 transition-all cursor-pointer"
                      title="IP (4-Eck) ab dem letzten Wegpunkt an diese Route anhängen"
                    >
                      + □ IP
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPlaceStandaloneMarker(false);
                        setActiveTool('tgt_marker');
                      }}
                      className="py-1.5 px-2 rounded-xl text-[10px] font-extrabold bg-rose-500 hover:bg-rose-400 text-white transition-all cursor-pointer"
                      title="Target (3-Eck) ab dem letzten Wegpunkt an diese Route anhängen (540 kt ab IP)"
                    >
                      + △ TGT
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {FLIGHT_GROUNDSPEEDS.map((gs) => (
                      <button
                        key={gs}
                        type="button"
                        aria-label={`${gs} kt Groundspeed`}
                        onClick={() => updateRoute({ groundSpeedKt: gs })}
                        className={`py-1.5 rounded-xl text-[11px] font-mono font-extrabold transition-all cursor-pointer ${
                          rData.groundSpeedKt === gs
                            ? 'bg-amber-400 text-slate-950 shadow-sm'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                        }`}
                      >
                        {gs} kt
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateRoute({ showHalfMinuteTicks: !rData.showHalfMinuteTicks })}
                      className={`py-1.5 px-2 rounded-xl text-[11px] font-bold cursor-pointer border transition-all ${
                        rData.showHalfMinuteTicks
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      30s-Ticks: {rData.showHalfMinuteTicks ? 'An' : 'Aus'}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateRoute({ tickMode: rData.tickMode === 'cumulative' ? 'per_leg' : 'cumulative' })}
                      className="py-1.5 px-2 rounded-xl text-[11px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer"
                    >
                      {rData.tickMode === 'cumulative' ? 'Kumulativ' : 'Pro Leg'}
                    </button>
                  </div>
                  <div className="pt-2 border-t border-slate-800 space-y-1.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                      Dog Houses an den Legs
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const next = setAllLegDogHousesUpright(rData, rGeom.legs.length, false);
                          const updated: WhiteboardElement = { ...el, text: JSON.stringify(next), updatedAt: Date.now() };
                          setElements(prev => ({ ...prev, [el.id]: updated }));
                          onUpdateElement(updated);
                          setEditingRouteLeg(null);
                        }}
                        className="py-1.5 px-2 rounded-xl text-[10px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Compass className="w-3 h-3" />
                        <span>Alle Flugrichtung</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = setAllLegDogHousesUpright(rData, rGeom.legs.length, true);
                          const updated: WhiteboardElement = { ...el, text: JSON.stringify(next), updatedAt: Date.now() };
                          setElements(prev => ({ ...prev, [el.id]: updated }));
                          onUpdateElement(updated);
                        }}
                        className="py-1.5 px-2 rounded-xl text-[10px] font-bold bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Alle gerade (0°)</span>
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-snug">
                      Doppelklick auf ein Dog House richtet es gerade (0°) und öffnet die Felder direkt zum Beschreiben.
                    </p>
                  </div>

                  {/* Waypoint Tactical Symbols, Rename & Delete: CP (○), IP (□), TGT (△) */}
                  {(el.points || []).length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                        Wegpunkte bearbeiten / löschen
                      </span>
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                        {(el.points || []).map((_, wpIdx) => {
                          const curType = getWaypointType(rData, wpIdx);
                          const defaultLbl = getDefaultWaypointLabel(rData, wpIdx);
                          const customLbl = rData.waypointLabels?.[String(wpIdx)] ?? '';
                          const canDeleteWp = (el.points || []).length > 2;
                          const isWpSelected =
                            selectedRouteWaypoint?.elementId === el.id &&
                            selectedRouteWaypoint.wpIndex === wpIdx;
                          const setWp = (nextType: WaypointSymbolType) => {
                            const next = setWaypointType(rData, wpIdx, nextType);
                            const updated: WhiteboardElement = { ...el, text: JSON.stringify(next), updatedAt: Date.now() };
                            setElements(prev => ({ ...prev, [el.id]: updated }));
                            onUpdateElement(updated);
                          };
                          const renameWp = (val: string) => {
                            const next = setWaypointLabel(rData, wpIdx, val);
                            const updated: WhiteboardElement = { ...el, text: JSON.stringify(next), updatedAt: Date.now() };
                            setElements(prev => ({ ...prev, [el.id]: updated }));
                            onUpdateElement(updated);
                          };
                          const deleteWp = () => {
                            const deleted = deleteWaypointFromFlightRoute(
                              { x: el.x, y: el.y },
                              el.points || [],
                              rData,
                              wpIdx
                            );
                            if (!deleted) return;
                            const updated: WhiteboardElement = {
                              ...el,
                              x: deleted.origin.x,
                              y: deleted.origin.y,
                              points: deleted.points,
                              text: JSON.stringify(deleted.data),
                              updatedAt: Date.now(),
                            };
                            setElements(prev => ({ ...prev, [el.id]: updated }));
                            onUpdateElement(updated);
                            setSelectedRouteWaypoint(null);
                          };
                          return (
                            <div
                              key={wpIdx}
                              onClick={() => setSelectedRouteWaypoint({ elementId: el.id, wpIndex: wpIdx })}
                              className={`flex flex-col gap-1 rounded-lg px-2 py-1.5 border transition-colors ${
                                isWpSelected
                                  ? 'bg-slate-800 border-amber-400/70'
                                  : 'bg-slate-800/70 border-transparent hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-mono font-bold text-slate-400 shrink-0">
                                  #{wpIdx + 1}
                                </span>
                                <input
                                  type="text"
                                  aria-label={`Name für Wegpunkt ${wpIdx + 1}`}
                                  value={customLbl}
                                  placeholder={defaultLbl}
                                  maxLength={24}
                                  onClick={(e) => e.stopPropagation()}
                                  onChange={(e) => renameWp(e.target.value)}
                                  className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] font-mono font-bold text-white placeholder-slate-400 focus:outline-hidden focus:border-amber-400"
                                />
                                <button
                                  type="button"
                                  disabled={!canDeleteWp}
                                  aria-label={`WP ${wpIdx + 1} löschen`}
                                  title={canDeleteWp ? `Wegpunkt ${wpIdx + 1} löschen` : 'Mindestens 2 Wegpunkte nötig'}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    deleteWp();
                                  }}
                                  className="p-1 rounded bg-slate-900 hover:bg-rose-600 disabled:opacity-35 disabled:cursor-not-allowed text-rose-400 hover:text-white transition-colors cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`WP ${wpIdx + 1} als CP`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setWp('auto');
                                  }}
                                  className={`flex-1 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                    curType === 'auto' || curType === 'cp'
                                      ? 'bg-slate-600 text-white'
                                      : 'bg-slate-900 text-slate-400 hover:text-white'
                                  }`}
                                >
                                  ○ CP
                                </button>
                                <button
                                  type="button"
                                  aria-label={`WP ${wpIdx + 1} als IP`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setWp('ip');
                                  }}
                                  className={`flex-1 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                    curType === 'ip'
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'bg-slate-900 text-slate-300 hover:text-white'
                                  }`}
                                >
                                  □ IP
                                </button>
                                <button
                                  type="button"
                                  aria-label={`WP ${wpIdx + 1} als TGT`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setWp('tgt');
                                  }}
                                  className={`flex-1 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                    curType === 'tgt'
                                      ? 'bg-rose-500 text-white'
                                      : 'bg-slate-900 text-rose-300 hover:text-white'
                                  }`}
                                >
                                  △ TGT
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-[10px] text-slate-400 leading-snug">
                        Auf der Karte: Wegpunkte direkt ziehen zum Verschieben · Klick öffnet Name/Löschen · <strong>+</strong> auf einem Leg fügt einen Punkt ein.
                      </p>
                    </div>
                  )}

                  {/* Per-Leg Groundspeed Controls (IP -> TGT defaults to 540 kt, every leg configurable) */}
                  {rGeom.legs.length > 0 && (
                    <div className="pt-2 border-t border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                          Geschwindigkeit pro Leg
                        </span>
                        <span className="text-[9px] font-mono text-rose-300 font-bold">
                          IP→TGT = {IP_TO_TARGET_DEFAULT_GS} kt
                        </span>
                      </div>
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                        {rGeom.legs.map((leg) => {
                          const fromLbl = getWaypointDisplayLabel(rData, leg.index);
                          const toLbl = getWaypointDisplayLabel(rData, leg.index + 1);
                          const updateLegGs = (gsKt: number | null) => {
                            const next = setLegGroundSpeed(rData, leg.index, gsKt);
                            const updated: WhiteboardElement = { ...el, text: JSON.stringify(next), updatedAt: Date.now() };
                            setElements(prev => ({ ...prev, [el.id]: updated }));
                            onUpdateElement(updated);
                          };
                          return (
                            <div
                              key={leg.index}
                              data-leg-speed-row={leg.index}
                              className="bg-slate-800/70 rounded-lg px-2 py-1.5 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                                <span className="font-bold text-slate-200 truncate">
                                  {fromLbl} → {toLbl}
                                </span>
                                <span className="flex items-center gap-1 shrink-0">
                                  {leg.speedSource === 'ip_to_tgt' && (
                                    <span className="px-1 py-0.2 rounded bg-rose-500/25 text-rose-300 text-[8.5px] font-sans font-extrabold">
                                      AUTO
                                    </span>
                                  )}
                                  {leg.speedSource === 'custom' && (
                                    <button
                                      type="button"
                                      aria-label={`Leg ${leg.index + 1} Geschwindigkeit Auto`}
                                      onClick={() => updateLegGs(null)}
                                      className="px-1 py-0.2 rounded bg-amber-400/20 hover:bg-amber-400/35 text-amber-300 text-[8.5px] font-sans font-bold cursor-pointer"
                                      title="Auf Auto (Route / 540 kt IP→TGT) zurücksetzen"
                                    >
                                      Reset
                                    </button>
                                  )}
                                  <span className="text-slate-400">
                                    {formatFlightTime(leg.timeSec)}
                                  </span>
                                </span>
                              </div>
                              <div className="grid grid-cols-4 gap-1">
                                {FLIGHT_GROUNDSPEEDS.map((gs) => {
                                  const isActive = leg.groundSpeedKt === gs;
                                  return (
                                    <button
                                      key={gs}
                                      type="button"
                                      aria-label={`Leg ${leg.index + 1} Geschwindigkeit ${gs} kt`}
                                      onClick={() => updateLegGs(gs)}
                                      className={`py-0.5 rounded text-[10px] font-mono font-extrabold cursor-pointer transition-colors ${
                                        isActive
                                          ? leg.speedSource === 'ip_to_tgt'
                                            ? 'bg-rose-500 text-white'
                                            : leg.speedSource === 'custom'
                                              ? 'bg-indigo-500 text-white'
                                              : 'bg-amber-400 text-slate-950'
                                          : 'bg-slate-900 text-slate-400 hover:text-white'
                                      }`}
                                    >
                                      {gs}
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
                </div>
              );
            })()}

            {/* One-click Connect Standalone IP / TGT Marker to Flight Route */}
            {(el.type === 'ip_marker' || el.type === 'tgt_marker') && (() => {
              const targetRoute = findTargetFlightRoute(elements, null, null);
              if (!targetRoute || !targetRoute.points || targetRoute.points.length === 0) return null;
              const routeData = parseFlightRouteData(targetRoute.text);
              const lastWpLabel = getWaypointDisplayLabel(routeData, targetRoute.points.length - 1);
              const role = el.type === 'ip_marker' ? 'ip' : 'tgt';
              return (
                <div className="bg-slate-900 text-white rounded-2xl p-3 space-y-2 border border-slate-800">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Mit Flugroute verbinden</span>
                  </div>
                  <p className="text-[10px] text-slate-300 leading-snug">
                    Verbindet dieses {role.toUpperCase()}-Symbol ab <strong>{lastWpLabel}</strong> direkt mit der Flugroute und rechnet Tickmarks &amp; Dog House weiter.
                  </p>
                  <button
                    type="button"
                    data-testid="connect-marker-to-route-btn"
                    onClick={() => {
                      const cx = el.x + (el.width || (role === 'ip' ? 56 : 62)) / 2;
                      const cy = el.y + (el.height || (role === 'ip' ? 56 : 62)) / 2;
                      const res = connectWaypointToFlightRoute({
                        origin: { x: targetRoute.x, y: targetRoute.y },
                        points: targetRoute.points || [],
                        data: routeData,
                        targetAbsPoint: { x: cx, y: cy },
                        role,
                      });
                      const updatedRoute: WhiteboardElement = {
                        ...targetRoute,
                        points: res.points,
                        text: JSON.stringify(res.data),
                        updatedAt: Date.now(),
                      };
                      setElements(prev => {
                        const next = { ...prev, [targetRoute.id]: updatedRoute };
                        delete next[el.id];
                        return next;
                      });
                      onUpdateElement(updatedRoute);
                      onDeleteElement(el.id);
                      setSelectedElementId(targetRoute.id);
                    }}
                    className="w-full py-2 px-3 rounded-xl text-xs font-extrabold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>An Flugroute anhängen</span>
                  </button>
                </div>
              );
            })()}

            {/* Military Flight Planning Edit Button */}
            {isFlightElement && (
              <button
                onClick={() => setFlightEditorId(el.id)}
                className="w-full py-2.5 px-3 text-xs font-extrabold bg-amber-100 text-amber-900 hover:bg-amber-200 rounded-xl border border-amber-300 flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
              >
                <Plane className="w-4 h-4 text-amber-700" />
                <span>Flugplanungs-Daten bearbeiten / ausfüllen</span>
              </button>
            )}

            {/* Background / Layer Lock Toggle */}
            {(el.type === 'image' || el.isLocked || isFlightElement) && (
              <button
                onClick={() => {
                  const updated: WhiteboardElement = {
                    ...el,
                    isLocked: !el.isLocked,
                    updatedAt: Date.now(),
                  };
                  setElements(prev => ({ ...prev, [el.id]: updated }));
                  onUpdateElement(updated);
                }}
                className={`w-full py-2 px-3 text-xs font-bold rounded-xl border flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  el.isLocked
                    ? 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {el.isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>{el.isLocked ? 'Element entsperren (verschiebbar machen)' : 'Position als Hintergrund sperren'}</span>
              </button>
            )}

            {/* Inhalt bearbeiten button for text-editable elements */}
            {isTextEditable && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Inhalt:</span>
                <button
                  onClick={() => {
                    setEditingTextId(el.id);
                    setEditingBranchIndex(el.type === 'mindmap' ? (selectedMindmapBranchIndex !== null ? selectedMindmapBranchIndex : 0) : null);
                    setEditTextValue(el.type === 'gif' ? (el.imageUrl || '') : (el.text || ''));
                  }}
                  className="w-full py-2 px-3 text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-xl border border-indigo-100 flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
                >
                  <Paintbrush className="w-3.5 h-3.5" />
                  <span>Text / Inhalt bearbeiten</span>
                </button>

                {/* Presentation Slide Button */}
                <button
                  onClick={() => {
                    setSlideElementId(el.id);
                    setSlideNodeIndex(el.type === 'mindmap' ? (selectedMindmapBranchIndex !== null ? selectedMindmapBranchIndex : 0) : 0);
                  }}
                  className="w-full py-2 px-3 text-xs font-bold bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-xl border border-amber-200 flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs mt-1"
                >
                  <Play className="w-3.5 h-3.5 fill-amber-700 stroke-none" />
                  <span>Folie bearbeiten / anzeigen</span>
                </button>
              </div>
            )}

            {/* Dedicated Mindmap Node Styling Inspector */}
            {el.type === 'mindmap' && (() => {
              const lines = (el.text || '').split('\n');
              const activeIndex = selectedMindmapBranchIndex !== null ? selectedMindmapBranchIndex : 0;
              const nodeName = activeIndex === 0 ? "Hauptthema" : `Zweig ${activeIndex} ("${lines[activeIndex] || ''}")`;
              
              const currentShape = el.nodeShapes?.[activeIndex] || 'rect';
              const currentFill = el.nodeFillColors?.[activeIndex] || (activeIndex === 0 ? '#EEF2FF' : 'white');
              const currentStroke = el.nodeColors?.[activeIndex] || el.color || '#6366F1';

              const shapes = [
                { id: 'rect', name: 'Rechteck', icon: '▢' },
                { id: 'pill', name: 'Pille', icon: '⌾' },
                { id: 'oval', name: 'Oval', icon: '◯' },
                { id: 'diamond', name: 'Raute', icon: '♢' },
              ];

              const fillColors = [
                { hex: 'transparent', name: 'Transparent' },
                { hex: '#FFFFFF', name: 'Weiß' },
                { hex: '#EEF2FF', name: 'Hellblau' },
                { hex: '#FFF1F2', name: 'Hellrot' },
                { hex: '#ECFDF5', name: 'Hellgrün' },
                { hex: '#FFFBEB', name: 'Hellgelb' },
                { hex: '#F5F3FF', name: 'Helllila' },
              ];

              return (
                <div className="flex flex-col gap-3.5 bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold text-indigo-950 uppercase tracking-wider">Knoten bearbeiten:</span>
                    <span className="text-[10px] font-extrabold bg-indigo-100 text-indigo-800 px-2 py-0.5 rounded-full truncate max-w-[150px]" title={nodeName}>
                      {activeIndex === 0 ? 'Mitte' : `Zweig ${activeIndex}`}
                    </span>
                  </div>

                  {/* Branch Navigation selector / dropdown */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[9px] text-slate-400 font-bold uppercase">Knoten auswählen:</span>
                    <select
                      value={activeIndex}
                      onChange={(e) => setSelectedMindmapBranchIndex(Number(e.target.value))}
                      className="w-full text-xs font-semibold bg-white border border-slate-200 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      {lines.map((lineText, idx) => (
                        <option key={idx} value={idx}>
                          {idx === 0 ? '📌 Hauptthema' : `🌿 Zweig ${idx}`} : {lineText || 'Leerer Zweig'}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Node Shape Picker */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[9px] text-slate-400 font-bold uppercase">Knoten-Form:</span>
                    <div className="grid grid-cols-4 gap-1 bg-white p-1 rounded-lg border border-slate-200">
                      {shapes.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => handleUpdateSelectedElementStyle(undefined, undefined, undefined, s.id)}
                          className={`py-1.5 text-[10px] font-bold rounded flex flex-col items-center justify-center transition-all cursor-pointer ${
                            currentShape === s.id
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          <span className="text-sm leading-none mb-0.5">{s.icon}</span>
                          <span>{s.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Node Border Color Picker */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[9px] text-slate-400 font-bold uppercase">Rahmen-Farbe:</span>
                    <div className="flex items-center gap-1.5 flex-wrap bg-white p-2 rounded-lg border border-slate-200">
                      {colors.map((c) => (
                        <button
                          key={c.hex}
                          onClick={() => handleUpdateSelectedElementStyle(c.hex, undefined, undefined, undefined)}
                          className={`w-5.5 h-5.5 rounded-full border transition-transform duration-150 cursor-pointer hover:scale-110 flex items-center justify-center ${
                            currentStroke === c.hex ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: c.hex }}
                          title={c.name}
                        >
                          {currentStroke === c.hex && <Check className="w-3 h-3 text-white stroke-[3px]" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Node Fill Color Picker */}
                  <div className="flex flex-col gap-1">
                    <span className="text-[9px] text-slate-400 font-bold uppercase">Hintergrund-Farbe:</span>
                    <div className="flex items-center gap-1.5 flex-wrap bg-white p-2 rounded-lg border border-slate-200">
                      {fillColors.map((c) => (
                        <button
                          key={c.hex}
                          onClick={() => handleUpdateSelectedElementStyle(undefined, c.hex, undefined, undefined)}
                          className={`w-5.5 h-5.5 rounded-full border transition-transform duration-150 cursor-pointer hover:scale-110 flex items-center justify-center relative ${
                            currentFill === c.hex ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: c.hex === 'transparent' ? 'white' : c.hex }}
                          title={c.name}
                        >
                          {c.hex === 'transparent' && (
                            <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-red-500/20 to-transparent rotate-45 border-t border-red-500 w-full h-0.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          )}
                          {currentFill === c.hex && <Check className="w-3 h-3 text-slate-700 stroke-[3px] z-10" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Branch Specific deletion button */}
                  {activeIndex >= 1 && (
                    <button
                      onClick={() => {
                        const lines = (el.text || '').split('\n');
                        const newLines = lines.filter((_, idx) => idx !== activeIndex);
                        
                        const nodeOffsets = [...(el.nodeOffsets || [])];
                        const nodeColors = [...(el.nodeColors || [])];
                        const nodeFillColors = [...(el.nodeFillColors || [])];
                        const nodeShapes = [...(el.nodeShapes || [])];
                        
                        nodeOffsets.splice(activeIndex - 1, 1);
                        if (activeIndex < nodeColors.length) nodeColors.splice(activeIndex, 1);
                        if (activeIndex < nodeFillColors.length) nodeFillColors.splice(activeIndex, 1);
                        if (activeIndex < nodeShapes.length) nodeShapes.splice(activeIndex, 1);
                        
                        const updated: WhiteboardElement = {
                          ...el,
                          text: newLines.join('\n'),
                          nodeOffsets,
                          nodeColors,
                          nodeFillColors,
                          nodeShapes,
                          updatedAt: Date.now(),
                        };
                        setElements(prev => ({ ...prev, [selectedElementId]: updated }));
                        onUpdateElement(updated);
                        setSelectedMindmapBranchIndex(null);
                      }}
                      className="w-full mt-1 py-1.5 px-3 rounded-lg text-[10px] font-bold text-red-600 bg-red-50 hover:bg-red-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Diesen Zweig löschen</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Layering / Ebene hierarchy section */}
            <div className="flex flex-col gap-1.5 bg-slate-50 p-3 rounded-xl border border-slate-100">
              <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Ebene / Tiefe:</span>
              <div className="flex items-center justify-between bg-white p-1.5 rounded-lg border border-slate-200">
                <button
                  onClick={handleSendToBack}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-indigo-600 transition-colors flex flex-col items-center gap-0.5 flex-1"
                  title="Ganz nach hinten"
                >
                  <ChevronDown className="w-4 h-4" />
                  <span className="text-[8px] font-bold text-slate-400">Ganz hinten</span>
                </button>
                <div className="h-6 w-[1px] bg-slate-100" />
                <button
                  onClick={handleSendBackward}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-indigo-600 transition-colors flex flex-col items-center gap-0.5 flex-1"
                  title="Ebene zurück"
                >
                  <ArrowDown className="w-4 h-4" />
                  <span className="text-[8px] font-bold text-slate-400">Ebene ab</span>
                </button>
                <div className="h-6 w-[1px] bg-slate-100" />
                <div className="flex flex-col items-center justify-center px-3 min-w-[40px]">
                  <span className="text-xs font-black text-slate-800">{el.zIndex || 0}</span>
                  <span className="text-[8px] font-bold text-slate-400">Index</span>
                </div>
                <div className="h-6 w-[1px] bg-slate-100" />
                <button
                  onClick={handleBringForward}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-indigo-600 transition-colors flex flex-col items-center gap-0.5 flex-1"
                  title="Ebene vor"
                >
                  <ArrowUp className="w-4 h-4" />
                  <span className="text-[8px] font-bold text-slate-400">Ebene auf</span>
                </button>
                <div className="h-6 w-[1px] bg-slate-100" />
                <button
                  onClick={handleBringToFront}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-indigo-600 transition-colors flex flex-col items-center gap-0.5 flex-1"
                  title="Ganz nach vorne"
                >
                  <ChevronUp className="w-4 h-4" />
                  <span className="text-[8px] font-bold text-slate-400">Ganz vorne</span>
                </button>
              </div>
            </div>

            {/* Colors picker for Stroke or General Color */}
            {hasStroke && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Farbe / Rand:</span>
                <div className="flex items-center gap-2 flex-wrap bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  {colors.map((c) => (
                    <button
                      key={c.hex}
                      onClick={() => handleUpdateSelectedElementStyle(c.hex)}
                      className={`w-6 h-6 rounded-full border transition-transform duration-150 cursor-pointer hover:scale-110 flex items-center justify-center ${
                        el.color === c.hex ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    >
                      {el.color === c.hex && <Check className="w-3 h-3 text-white stroke-[3px]" />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Fill styles (Transparent / Translucent / Solid) */}
            {hasFill && el.type !== 'sticky' && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Füllung:</span>
                <div className="flex items-center gap-1 bg-slate-50 p-1.5 rounded-xl border border-slate-100">
                  <button
                    onClick={() => handleUpdateSelectedElementStyle(undefined, 'transparent')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      el.fillColor === 'transparent' || !el.fillColor
                        ? 'bg-white text-slate-800 shadow-sm border border-slate-200'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Transparent
                  </button>
                  <button
                    onClick={() => handleUpdateSelectedElementStyle(undefined, el.color + '25')}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      el.fillColor && el.fillColor !== 'transparent' && el.fillColor !== el.color
                        ? 'bg-white text-slate-800 shadow-sm border border-slate-200'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Matt
                  </button>
                  <button
                    onClick={() => handleUpdateSelectedElementStyle(undefined, el.color)}
                    className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      el.fillColor === el.color
                        ? 'bg-white text-slate-800 shadow-sm border border-slate-200'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Solid
                  </button>
                </div>
              </div>
            )}

            {/* Sticky specific colors */}
            {el.type === 'sticky' && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Hintergrund-Farbe:</span>
                <div className="flex items-center gap-2 flex-wrap bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  {[
                    { hex: '#FEF08A', name: 'Gelb' },
                    { hex: '#FBCFE8', name: 'Pink' },
                    { hex: '#BFDBFE', name: 'Blau' },
                    { hex: '#A7F3D0', name: 'Grün' },
                    { hex: '#DDD6FE', name: 'Lila' },
                  ].map((c) => (
                    <button
                      key={c.hex}
                      onClick={() => handleUpdateSelectedElementStyle(undefined, c.hex)}
                      className={`w-6 h-6 rounded-full border transition-transform duration-150 cursor-pointer hover:scale-110 flex items-center justify-center ${
                        el.fillColor === c.hex ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 border-transparent' : 'border-slate-300'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    >
                      {el.fillColor === c.hex && <Check className="w-3 h-3 text-slate-700 stroke-[3px]" />}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Stroke Width Picker */}
            {hasStrokeWidth && (
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">Linienstärke:</span>
                <div className="flex items-center gap-1 bg-slate-50 p-1.5 rounded-xl border border-slate-100">
                  {[2, 4, 8].map((w) => (
                    <button
                      key={w}
                      onClick={() => handleUpdateSelectedElementStyle(undefined, undefined, w)}
                      className={`flex-1 py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                        el.strokeWidth === w
                          ? 'bg-white text-slate-800 shadow-sm border border-slate-200'
                          : 'text-slate-500 hover:text-slate-700'
                      }`}
                    >
                      {w === 2 ? 'Fein' : w === 4 ? 'Medium' : 'Dick'}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Delete button inside the sidebar inspector */}
            <div className="border-t border-slate-100 pt-3 mt-auto flex justify-between gap-2">
              <button
                onClick={() => setSelectedElementId(null)}
                className="py-2 px-4 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Abbrechen
              </button>
              <button
                onClick={() => {
                  onDeleteElement(el.id);
                  setSelectedElementId(null);
                }}
                className="py-2 px-4 rounded-xl text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Element löschen</span>
              </button>
            </div>
          </div>
        );
      })()}
      {/* Interactive Slide Modal */}
      <SlideModal
        isOpen={slideElementId !== null}
        onClose={() => setSlideElementId(null)}
        element={slideElementId ? elements[slideElementId] : null}
        initialNodeIndex={slideNodeIndex}
        onSave={handleSaveSlide}
        isViewer={isViewer}
      />

      {/* Military Flight Planning Interactive Editor Modal */}
      <FlightPlanningEditorModal
        element={flightEditorId ? elements[flightEditorId] : null}
        onClose={() => setFlightEditorId(null)}
        onSave={(updated) => {
          setElements(prev => ({ ...prev, [updated.id]: updated }));
          onUpdateElement(updated);
        }}
      />
    </div>
  );
}
