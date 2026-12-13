import { WhiteboardElement } from '../types.js';

export interface ScreenShareData {
  shareId: string;
  presenterId: string;
  presenterName: string;
  label: string;
  active: boolean;
  startedAt: number;
}

export type ScreenShareSignal =
  | { channel: 'screen'; shareId: string; type: 'screen_request' }
  | { channel: 'screen'; shareId: string; type: 'screen_ended' }
  | { channel: 'screen'; shareId: string; type: 'offer'; sdp: string }
  | { channel: 'screen'; shareId: string; type: 'answer'; sdp: string }
  | { channel: 'screen'; shareId: string; type: 'candidate'; candidate: RTCIceCandidateInit };

export function parseScreenShareData(raw?: string): ScreenShareData | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed.shareId !== 'string' ||
      !parsed.shareId ||
      typeof parsed.presenterId !== 'string' ||
      !parsed.presenterId
    ) {
      return null;
    }
    return {
      shareId: parsed.shareId,
      presenterId: parsed.presenterId,
      presenterName: typeof parsed.presenterName === 'string' && parsed.presenterName.trim()
        ? parsed.presenterName.trim()
        : 'Moderator',
      label: formatScreenShareLabel(typeof parsed.label === 'string' ? parsed.label : ''),
      active: Boolean(parsed.active),
      startedAt: typeof parsed.startedAt === 'number' && Number.isFinite(parsed.startedAt)
        ? parsed.startedAt
        : Date.now(),
    };
  } catch {
    return null;
  }
}

export function serializeScreenShareData(data: ScreenShareData): string {
  return JSON.stringify({
    shareId: data.shareId,
    presenterId: data.presenterId,
    presenterName: data.presenterName,
    label: formatScreenShareLabel(data.label),
    active: Boolean(data.active),
    startedAt: data.startedAt,
  });
}

export function formatScreenShareLabel(rawLabel?: string | null): string {
  if (!rawLabel || typeof rawLabel !== 'string') return 'Geteilter Browser-Tab';
  const trimmed = rawLabel.trim();
  if (!trimmed) return 'Geteilter Browser-Tab';

  // Chrome often emits internal track labels like "web-contents-media-stream://123:45" or "window:1234:0"
  if (/^(web-contents-media-stream:\/\/|window:\d+|screen:\d+|tab:\d+)/i.test(trimmed)) {
    return 'Geteilter Browser-Tab';
  }

  const collapsed = trimmed.replace(/\s+/g, ' ');
  if (collapsed.length <= 48) return collapsed;
  return collapsed.slice(0, 45).trimEnd() + '…';
}

export function computeScreenShareBox(
  viewport: { width: number; height: number },
  panOffset: { x: number; y: number },
  zoom: number,
  aspectRatio: number = 16 / 9
): { x: number; y: number; width: number; height: number } {
  const safeZoom = Math.max(0.25, zoom || 1);
  const safeRatio = Math.max(0.75, Math.min(2.4, Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 16 / 9));

  const targetScreenW = Math.max(420, Math.min(720, Math.round(viewport.width * 0.48)));
  const width = Math.round(targetScreenW / safeZoom);
  const headerH = 34;
  const videoH = Math.round(width / safeRatio);
  const height = videoH + headerH;

  const centerX = (viewport.width / 2 - panOffset.x) / safeZoom;
  const centerY = (viewport.height / 2 - panOffset.y) / safeZoom;

  return {
    x: Math.round(centerX - width / 2),
    y: Math.round(centerY - height / 2),
    width,
    height,
  };
}

export function isScreenShareSignal(signal: unknown): signal is ScreenShareSignal {
  if (!signal || typeof signal !== 'object') return false;
  const s = signal as Record<string, unknown>;
  if (s.channel !== 'screen') return false;
  if (typeof s.shareId !== 'string' || !s.shareId) return false;
  return (
    s.type === 'screen_request' ||
    s.type === 'screen_ended' ||
    s.type === 'offer' ||
    s.type === 'answer' ||
    s.type === 'candidate'
  );
}

export function collectActiveRemoteShares(
  elements: Record<string, WhiteboardElement>,
  currentUserId: string
): Array<{ elementId: string; data: ScreenShareData }> {
  const result: Array<{ elementId: string; data: ScreenShareData }> = [];
  for (const el of Object.values(elements)) {
    if (el.type !== 'screen_share') continue;
    const data = parseScreenShareData(el.text);
    if (!data || !data.active) continue;
    if (data.presenterId === currentUserId) continue;
    result.push({ elementId: el.id, data });
  }
  return result;
}

export function getScreenShareErrorMessage(err: unknown): string | null {
  if (!err || typeof err !== 'object') {
    return 'Browser-Tab konnte nicht freigegeben werden.';
  }
  const name = String((err as { name?: unknown }).name || '');
  // User simply pressed "Abbrechen" in the native browser picker — no error toast needed
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return null;
  }
  if (name === 'NotSupportedError' || name === 'TypeError') {
    return 'Dieser Browser unterstützt keine Live-Tab-Freigabe (bitte Chrome, Edge oder Firefox über HTTPS nutzen).';
  }
  if (name === 'SecurityError') {
    return 'Tab-Freigabe wird in diesem eingebetteten Fenster vom Browser blockiert. Bitte die App direkt im eigenen Browser-Tab öffnen.';
  }
  if (name === 'NotFoundError') {
    return 'Es wurde kein teilbarer Browser-Tab oder Bildschirm gefunden.';
  }
  return 'Live-Tab-Freigabe konnte nicht gestartet werden.';
}
