export type Role = 'admin' | 'editor' | 'viewer';

export interface User {
  id: string;
  username: string;
  avatar: string; // Emoji or custom string
  color: string;  // Visual cursor color hex
  role: Role;
  isMuted?: boolean;
  isCameraOff?: boolean;
  lastActive?: number;
  isAdminGlobal?: boolean;
}

export interface GroupLogin {
  id: string;
  name: string;
  defaultRole: 'editor' | 'viewer';
  createdAt: number;
  expiresAt: number;
  isActive: boolean;
  createdBy: string;
  lastUsedAt?: number;
  isExpired?: boolean;
}

export interface AuthSession {
  type: 'admin' | 'group';
  email?: string;
  isAdmin: boolean;
  groupId?: string;
  groupName?: string;
  defaultRole?: 'editor' | 'viewer';
  expiresAt?: number;
}

export type ElementType =
  | 'pencil'
  | 'rect'
  | 'circle'
  | 'line'
  | 'arrow'
  | 'text'
  | 'sticky'
  | 'image'
  | 'mindmap'
  | 'flowchart'
  | 'table'
  | 'emoji'
  | 'gif'
  | 'polyline'
  | 'polyarrow'
  | 'doghouse'
  | 'nav_ruler'
  | 'flightlog'
  | 'flight_route'
  | 'ip_marker'
  | 'tgt_marker'
  | 'screen_share';

export interface Point {
  x: number;
  y: number;
}

export interface SlideContent {
  title?: string;
  markdown?: string;
  imageUrl?: string;
  tableData?: string; // Semicolon or comma or pipe separated
}

export interface WhiteboardElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  width?: number;
  height?: number;
  points?: Point[];
  color: string;
  fillColor?: string;
  strokeWidth: number;
  text?: string;
  imageUrl?: string;
  nodeOffsets?: Point[];
  nodeColors?: string[];
  nodeFillColors?: string[];
  nodeShapes?: string[];
  nodeSlides?: Record<string, SlideContent>; // Key is node index (e.g. '0', '1') or 'default'
  createdBy: string;
  creatorName: string;
  updatedAt: number;
  zIndex?: number;
  angle?: number;
  isLocked?: boolean;
}

export interface ChatMessage {
  id: string;
  userId: string;
  username: string;
  avatar: string;
  text: string;
  timestamp: number;
}

export interface Board {
  id: string;
  name: string;
  createdAt: number;
  elements: Record<string, WhiteboardElement>;
}

export interface ClientCursor {
  userId: string;
  username: string;
  avatar: string;
  color: string;
  x: number;
  y: number;
}

// WebSocket Event Types
export type WsPayload =
  | { type: 'init'; data: { boardId: string; elements: Record<string, WhiteboardElement>; users: User[]; messages: ChatMessage[] } }
  | { type: 'user_joined'; user: User }
  | { type: 'user_left'; userId: string }
  | { type: 'user_updated'; user: User }
  | { type: 'element_created'; element: WhiteboardElement }
  | { type: 'element_updated'; element: WhiteboardElement }
  | { type: 'element_deleted'; elementId: string }
  | { type: 'canvas_cleared' }
  | { type: 'cursor_move'; cursor: ClientCursor }
  | { type: 'chat_message'; message: ChatMessage }
  | { type: 'role_updated'; userId: string; role: Role }
  // WebRTC Signaling
  | { type: 'webrtc_signal'; from: string; to: string; signal: any }
  | { type: 'sync_offline'; elements: WhiteboardElement[] };
