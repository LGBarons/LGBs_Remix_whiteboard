import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import pg from 'pg';
import dotenv from 'dotenv';
import { Board, WhiteboardElement, ChatMessage, User, Role, AuthSession } from './src/types.js';

dotenv.config();

const { Pool } = pg;
const ADMIN_GOOGLE_EMAIL = 'lgbarons@gmail.com';
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

let FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID?.trim() || '';
if (!FIREBASE_PROJECT_ID) {
  FIREBASE_PROJECT_ID = 'knowledgeable-kingdom-bxhgq';
  try {
    const fbConfigPath = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(fbConfigPath)) {
      const fbCfg = JSON.parse(fs.readFileSync(fbConfigPath, 'utf-8'));
      if (fbCfg.projectId) FIREBASE_PROJECT_ID = fbCfg.projectId;
    }
  } catch (e) {
    console.warn('Could not read firebase-applet-config.json projectId, using default.');
  }
}

// Express and HTTP server setup
const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const PORT = 3000;

// Set up JSON body parser with increased limit for Base64 image uploads
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Ensure data and uploads directories exist, supporting both absolute docker mounts and local fallback
const DATA_DIR = fs.existsSync('/app/data') ? '/app/data' : (process.env.DATA_DIR || path.join(process.cwd(), 'data'));
const UPLOADS_DIR = fs.existsSync('/app/uploads') ? '/app/uploads' : (process.env.UPLOADS_DIR || path.join(process.cwd(), 'uploads'));
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// State storage
const BOARDS_FILE = path.join(DATA_DIR, 'boards.json');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');
const LINKS_FILE = path.join(DATA_DIR, 'links.json');
const FEEDBACKS_FILE = path.join(DATA_DIR, 'feedbacks.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const GROUP_LOGINS_FILE = path.join(DATA_DIR, 'group_logins.json');

interface StoredGroupLogin {
  id: string;
  name: string;
  passwordHash: string;
  defaultRole: 'editor' | 'viewer';
  createdAt: number;
  expiresAt: number;
  isActive: boolean;
  createdBy: string;
  lastUsedAt?: number;
}

// Memory state
let boards: Record<string, Board> = {};
let boardMessages: Record<string, ChatMessage[]> = {};
let links: any[] = [];
let feedbacks: any[] = [];
let groupLogins: StoredGroupLogin[] = [];
let settings: Record<string, any> = {
  contact: { email: 'support@lgb-solutions.icu' },
  admin: {
    allowedEmail: ADMIN_GOOGLE_EMAIL,
    authMode: 'google_only',
  }
};

// PostgreSQL pool initialization
const postgresUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
let pool: pg.Pool | null = null;

if (postgresUrl) {
  console.log('PostgreSQL DATABASE_URL found. Initializing PostgreSQL pool...');
  pool = new Pool({
    connectionString: postgresUrl,
    ssl: postgresUrl.includes('localhost') || postgresUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false }
  });
}

// Function to save state to disk (throttled/called on changes)
function saveBoards() {
  try {
    fs.writeFileSync(BOARDS_FILE, JSON.stringify(boards, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save boards to disk', e);
  }
}

function saveMessages() {
  try {
    fs.writeFileSync(MESSAGES_FILE, JSON.stringify(boardMessages, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save messages to disk', e);
  }
}

function saveLinks() {
  try {
    fs.writeFileSync(LINKS_FILE, JSON.stringify(links, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save links to disk', e);
  }
}

function saveFeedbacks() {
  try {
    fs.writeFileSync(FEEDBACKS_FILE, JSON.stringify(feedbacks, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save feedbacks to disk', e);
  }
}

function saveSettings() {
  try {
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save settings to disk', e);
  }
}

function saveGroupLogins() {
  try {
    fs.writeFileSync(GROUP_LOGINS_FILE, JSON.stringify(groupLogins, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to save group logins to disk', e);
  }
}

// PostgreSQL DB Schema Initialization
async function initDb() {
  if (!pool) return;
  try {
    // Create boards table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS boards (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        created_at BIGINT NOT NULL,
        elements JSONB DEFAULT '{}'::jsonb
      )
    `);

    // Create messages table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id VARCHAR(50) PRIMARY KEY,
        board_id VARCHAR(50) REFERENCES boards(id) ON DELETE CASCADE,
        user_id VARCHAR(50) NOT NULL,
        username VARCHAR(255) NOT NULL,
        avatar VARCHAR(50) NOT NULL,
        text TEXT NOT NULL,
        timestamp BIGINT NOT NULL
      )
    `);

    // Create external links table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS external_links (
        id VARCHAR(50) PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        url TEXT NOT NULL,
        created_at BIGINT NOT NULL
      )
    `);

    // Create feedbacks table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS feedbacks (
        id VARCHAR(50) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        comment TEXT NOT NULL,
        reply TEXT,
        timestamp BIGINT NOT NULL
      )
    `);

    // Create settings table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS settings (
        key VARCHAR(50) PRIMARY KEY,
        value JSONB NOT NULL
      )
    `);

    // Create group logins table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS group_logins (
        id VARCHAR(64) PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        password_hash TEXT NOT NULL,
        default_role VARCHAR(16) NOT NULL,
        created_at BIGINT NOT NULL,
        expires_at BIGINT NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_by VARCHAR(200) NOT NULL,
        last_used_at BIGINT
      )
    `);

    console.log('PostgreSQL database schema initialized successfully.');
  } catch (err) {
    console.error('Failed to initialize PostgreSQL schema. Falling back to local files:', err);
    pool = null; // Fallback to files
  }
}

// Load all states on startup (either from PostgreSQL or JSON files)
async function loadAllStates() {
  // 1. Initial fallbacks from local file system
  try {
    if (fs.existsSync(BOARDS_FILE)) {
      boards = JSON.parse(fs.readFileSync(BOARDS_FILE, 'utf-8'));
    }
    if (fs.existsSync(MESSAGES_FILE)) {
      boardMessages = JSON.parse(fs.readFileSync(MESSAGES_FILE, 'utf-8'));
    }
    if (fs.existsSync(LINKS_FILE)) {
      links = JSON.parse(fs.readFileSync(LINKS_FILE, 'utf-8'));
    }
    if (fs.existsSync(FEEDBACKS_FILE)) {
      feedbacks = JSON.parse(fs.readFileSync(FEEDBACKS_FILE, 'utf-8'));
    }
    if (fs.existsSync(SETTINGS_FILE)) {
      settings = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
    }
    if (fs.existsSync(GROUP_LOGINS_FILE)) {
      groupLogins = JSON.parse(fs.readFileSync(GROUP_LOGINS_FILE, 'utf-8'));
    }
  } catch (e) {
    console.error('Error loading fallback JSON files:', e);
  }

  // 2. Load from PostgreSQL if pool is active
  if (pool) {
    await initDb();
    if (!pool) return; // check again if turned off during initDb error

    try {
      // Load Boards
      const boardsRes = await pool.query('SELECT * FROM boards');
      boards = {};
      boardsRes.rows.forEach(row => {
        boards[row.id] = {
          id: row.id,
          name: row.name,
          createdAt: Number(row.created_at),
          elements: row.elements || {},
        };
      });
      console.log(`Loaded ${boardsRes.rowCount} boards from PostgreSQL.`);

      // Load Messages
      const msgsRes = await pool.query('SELECT * FROM messages ORDER BY timestamp ASC');
      boardMessages = {};
      msgsRes.rows.forEach(row => {
        if (!boardMessages[row.board_id]) {
          boardMessages[row.board_id] = [];
        }
        boardMessages[row.board_id].push({
          id: row.id,
          userId: row.user_id,
          username: row.username,
          avatar: row.avatar,
          text: row.text,
          timestamp: Number(row.timestamp),
        });
      });
      console.log(`Loaded ${msgsRes.rowCount} chat messages from PostgreSQL.`);

      // Load Links
      const linksRes = await pool.query('SELECT * FROM external_links ORDER BY created_at DESC');
      links = linksRes.rows.map(row => ({
        id: row.id,
        title: row.title,
        url: row.url,
        createdAt: Number(row.created_at)
      }));
      console.log(`Loaded ${linksRes.rowCount} external links from PostgreSQL.`);

      // Load Feedbacks
      const feedbacksRes = await pool.query('SELECT * FROM feedbacks ORDER BY timestamp DESC');
      feedbacks = feedbacksRes.rows.map(row => ({
        id: row.id,
        name: row.name,
        comment: row.comment,
        reply: row.reply || '',
        timestamp: Number(row.timestamp)
      }));
      console.log(`Loaded ${feedbacksRes.rowCount} feedbacks from PostgreSQL.`);

      // Load Settings
      const settingsRes = await pool.query('SELECT * FROM settings');
      settingsRes.rows.forEach(row => {
        settings[row.key] = row.value;
      });
      console.log('Loaded settings from PostgreSQL.');

      // Load Group Logins
      const groupLoginsRes = await pool.query('SELECT * FROM group_logins ORDER BY created_at DESC');
      groupLogins = groupLoginsRes.rows.map(row => ({
        id: row.id,
        name: row.name,
        passwordHash: row.password_hash,
        defaultRole: row.default_role === 'viewer' ? 'viewer' : 'editor',
        createdAt: Number(row.created_at),
        expiresAt: Number(row.expires_at),
        isActive: Boolean(row.is_active),
        createdBy: row.created_by,
        lastUsedAt: row.last_used_at ? Number(row.last_used_at) : undefined,
      }));
      console.log(`Loaded ${groupLoginsRes.rowCount} group logins from PostgreSQL.`);
    } catch (err) {
      console.error('Failed to query PostgreSQL data, keeping file fallbacks:', err);
    }
  }

  // Enforce reset of legacy password-based admin credentials to Google-only lgbarons@gmail.com
  if (!settings.admin || settings.admin.passwordHash || settings.admin.username || settings.admin.allowedEmail !== ADMIN_GOOGLE_EMAIL) {
    settings.admin = {
      allowedEmail: ADMIN_GOOGLE_EMAIL,
      authMode: 'google_only',
    };
    saveSettings();
    if (pool) {
      await persistSettingToDb('admin', settings.admin);
    }
  }

  // Ensure Proggi Bildeditor link exists and has the correct up-to-date address
  let proggiLink = links.find(l => (l.title || '').toLowerCase().includes('proggi') || (l.title || '').toLowerCase().includes('bildeditor'));
  if (proggiLink) {
    if (proggiLink.url !== 'https://proggibe.lgb-solutions.icu/') {
      proggiLink.url = 'https://proggibe.lgb-solutions.icu/';
      saveLinks();
      if (pool) {
        await persistLinkToDb(proggiLink);
      }
      console.log('Updated existing Proggi Bildeditor url on startup.');
    }
  } else {
    const defaultProggi = {
      id: 'link_proggibe',
      title: 'Proggi Bildeditor',
      url: 'https://proggibe.lgb-solutions.icu/',
      createdAt: Date.now()
    };
    links.unshift(defaultProggi);
    saveLinks();
    if (pool) {
      await persistLinkToDb(defaultProggi);
    }
    console.log('Seeded default Proggi Bildeditor link on startup.');
  }
}

// PostgreSQL persistence helper functions
async function persistBoardToDb(boardId: string) {
  if (!pool || !boards[boardId]) return;
  try {
    const board = boards[boardId];
    await pool.query(
      `INSERT INTO boards (id, name, created_at, elements) 
       VALUES ($1, $2, $3, $4) 
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, elements = EXCLUDED.elements`,
      [board.id, board.name, board.createdAt, JSON.stringify(board.elements)]
    );
  } catch (err) {
    console.error(`PostgreSQL save error for board ${boardId}:`, err);
  }
}

async function deleteBoardFromDb(boardId: string) {
  if (!pool) return;
  try {
    await pool.query('DELETE FROM boards WHERE id = $1', [boardId]);
  } catch (err) {
    console.error(`PostgreSQL delete error for board ${boardId}:`, err);
  }
}

async function persistMessageToDb(msg: ChatMessage, boardId: string) {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO messages (id, board_id, user_id, username, avatar, text, timestamp) 
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (id) DO NOTHING`,
      [msg.id, boardId, msg.userId, msg.username, msg.avatar, msg.text, msg.timestamp]
    );
  } catch (err) {
    console.error('PostgreSQL save error for message:', err);
  }
}

async function persistLinkToDb(link: any) {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO external_links (id, title, url, created_at) 
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, url = EXCLUDED.url`,
      [link.id, link.title, link.url, link.createdAt]
    );
  } catch (err) {
    console.error('PostgreSQL save error for link:', err);
  }
}

async function deleteLinkFromDb(linkId: string) {
  if (!pool) return;
  try {
    await pool.query('DELETE FROM external_links WHERE id = $1', [linkId]);
  } catch (err) {
    console.error('PostgreSQL delete error for link:', err);
  }
}

async function persistFeedbackToDb(fb: any) {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO feedbacks (id, name, comment, reply, timestamp) 
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET reply = EXCLUDED.reply`,
      [fb.id, fb.name, fb.comment, fb.reply, fb.timestamp]
    );
  } catch (err) {
    console.error('PostgreSQL save error for feedback:', err);
  }
}

async function deleteFeedbackFromDb(fbId: string) {
  if (!pool) return;
  try {
    await pool.query('DELETE FROM feedbacks WHERE id = $1', [fbId]);
  } catch (err) {
    console.error('PostgreSQL delete error for feedback:', err);
  }
}

async function persistSettingToDb(key: string, value: any) {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [key, JSON.stringify(value)]
    );
  } catch (err) {
    console.error(`PostgreSQL save error for settings key ${key}:`, err);
  }
}

async function persistGroupLoginToDb(group: StoredGroupLogin) {
  if (!pool) return;
  try {
    await pool.query(
      `INSERT INTO group_logins (id, name, password_hash, default_role, created_at, expires_at, is_active, created_by, last_used_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         password_hash = EXCLUDED.password_hash,
         default_role = EXCLUDED.default_role,
         expires_at = EXCLUDED.expires_at,
         is_active = EXCLUDED.is_active,
         last_used_at = EXCLUDED.last_used_at`,
      [
        group.id,
        group.name,
        group.passwordHash,
        group.defaultRole,
        group.createdAt,
        group.expiresAt,
        group.isActive,
        group.createdBy,
        group.lastUsedAt || null
      ]
    );
  } catch (err) {
    console.error('PostgreSQL save error for group login:', err);
  }
}

async function deleteGroupLoginFromDb(groupId: string) {
  if (!pool) return;
  try {
    await pool.query('DELETE FROM group_logins WHERE id = $1', [groupId]);
  } catch (err) {
    console.error('PostgreSQL delete error for group login:', err);
  }
}

// --- Security & Authentication Helpers ---

function hashGroupPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyGroupPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

interface SignedSessionPayload extends AuthSession {
  exp: number;
  iat: number;
}

function signSessionToken(session: AuthSession, ttlMs: number): string {
  const now = Date.now();
  const payload: SignedSessionPayload = {
    ...session,
    iat: now,
    exp: now + ttlMs,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): AuthSession | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf-8');
    const expectedBuf = Buffer.from(expectedSig, 'utf-8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SignedSessionPayload;
    if (!decoded.exp || Date.now() > decoded.exp) {
      return null;
    }
    if (decoded.type === 'admin') {
      if (decoded.email?.toLowerCase() !== ADMIN_GOOGLE_EMAIL) return null;
      return {
        type: 'admin',
        email: decoded.email,
        isAdmin: true,
      };
    }
    if (decoded.type === 'group' && decoded.groupId) {
      const group = groupLogins.find(g => g.id === decoded.groupId);
      if (!group || !group.isActive || Date.now() > group.expiresAt) {
        return null;
      }
      return {
        type: 'group',
        isAdmin: false,
        groupId: group.id,
        groupName: group.name,
        defaultRole: group.defaultRole,
        expiresAt: group.expiresAt,
      };
    }
    return null;
  } catch {
    return null;
  }
}

let cachedFirebaseCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedFirebaseCerts).length > 0) {
    return cachedFirebaseCerts;
  }
  const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
  if (!resp.ok) {
    throw new Error('Failed to fetch Google Firebase public certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedFirebaseCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + maxAgeSec * 1000;
  return cachedFirebaseCerts;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ uid: string; email: string; emailVerified: boolean }> {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid ID token format');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf-8'));
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8'));

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid ID token algorithm or key ID');
  }

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown Firebase token signing certificate');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const signatureValid = verifier.verify(cert, Buffer.from(signatureB64, 'base64url'));
  if (!signatureValid) {
    throw new Error('Invalid ID token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Invalid ID token audience');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Invalid ID token issuer');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Invalid ID token subject');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('ID token expired');
  }
  if (payload.iat && payload.iat > nowSec + 300) {
    throw new Error('ID token issued in the future');
  }

  return {
    uid: payload.sub,
    email: String(payload.email || ''),
    emailVerified: Boolean(payload.email_verified),
  };
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  });
  return cookies;
}

function setSessionCookie(res: express.Response, req: express.Request, token: string, maxAgeMs: number) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const maxAgeSec = Math.max(1, Math.floor(maxAgeMs / 1000));
  const attrs = [
    `wb_session=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    ...(isHttps ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res: express.Response, req: express.Request) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  const attrs = [
    'wb_session=',
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    ...(isHttps ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function getRequestAuth(req: express.Request): { session: AuthSession | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const session = verifySessionToken(token);
    if (session) return { session, viaCookie: false };
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.wb_session) {
    const session = verifySessionToken(cookies.wb_session);
    if (session) return { session, viaCookie: true };
  }
  return { session: null, viaCookie: false };
}

function checkCsrfOrigin(req: express.Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const expectedHost = (req.headers['x-forwarded-host'] as string) || req.headers.host;
  if (!origin || !expectedHost) return false;
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}

function requireAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const { session, viaCookie } = getRequestAuth(req);
  if (!session) {
    res.status(401).json({ error: 'Anmeldung erforderlich.' });
    return;
  }
  if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'Ungültige Anfragequelle (CSRF).' });
    return;
  }
  (req as any).authSession = session;
  next();
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const { session, viaCookie } = getRequestAuth(req);
  if (!session || session.type !== 'admin' || !session.isAdmin || session.email?.toLowerCase() !== ADMIN_GOOGLE_EMAIL) {
    res.status(403).json({ error: 'Nur der Google-Administrator (lgbarons@gmail.com) ist berechtigt.' });
    return;
  }
  if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !checkCsrfOrigin(req)) {
    res.status(403).json({ error: 'Ungültige Anfragequelle (CSRF).' });
    return;
  }
  (req as any).authSession = session;
  next();
}

// Serve uploaded local images
app.use('/uploads', express.static(UPLOADS_DIR));

// Serve the bgblue.png background image
app.get('/bgblue.png', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'bgblue.png'));
});

// Serve the favicon.ico
app.get('/favicon.ico', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'favicon.ico'));
});

// Serve the logoneu.png
app.get('/logoneu.png', (req, res) => {
  res.sendFile(path.join(process.cwd(), 'logoneu.png'));
});

// --- Auth & Group Login Endpoints ---

app.get('/api/auth/session', (req, res) => {
  const { session } = getRequestAuth(req);
  if (!session) {
    res.json({ authenticated: false, session: null });
    return;
  }
  res.json({ authenticated: true, session });
});

app.post('/api/auth/admin-google', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    const tokenFromHeader = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const idToken = (req.body?.idToken as string) || tokenFromHeader;
    if (!idToken || typeof idToken !== 'string') {
      res.status(400).json({ error: 'Google ID-Token fehlt.' });
      return;
    }

    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified.emailVerified || verified.email.toLowerCase() !== ADMIN_GOOGLE_EMAIL) {
      res.status(403).json({
        error: `Zugriff verweigert: Nur ${ADMIN_GOOGLE_EMAIL} ist als Administrator zugelassen.`
      });
      return;
    }

    const session: AuthSession = {
      type: 'admin',
      email: verified.email,
      isAdmin: true,
    };
    const ttlMs = 12 * 60 * 60 * 1000;
    const token = signSessionToken(session, ttlMs);
    setSessionCookie(res, req, token, ttlMs);
    res.json({ success: true, token, session });
  } catch (err: any) {
    console.error('Google Admin Auth error:', err);
    res.status(401).json({ error: 'Google-Authentifizierung fehlgeschlagen oder ungültiges Token.' });
  }
});

app.post('/api/group-logins/login', async (req, res) => {
  const groupName = typeof req.body?.groupName === 'string' ? req.body.groupName.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!groupName || !password) {
    res.status(400).json({ error: 'Bitte Gruppenname und Passwort eingeben.' });
    return;
  }

  const group = groupLogins.find(g => g.name.toLowerCase() === groupName.toLowerCase());
  if (!group || !verifyGroupPassword(password, group.passwordHash)) {
    res.status(401).json({ error: 'Ungültiger Gruppenname oder falsches Passwort.' });
    return;
  }

  if (!group.isActive) {
    res.status(403).json({ error: 'Dieser Gruppen-Zugang wurde vom Administrator deaktiviert.' });
    return;
  }

  const now = Date.now();
  if (now > group.expiresAt) {
    const expStr = new Date(group.expiresAt).toLocaleDateString('de-DE');
    res.status(403).json({ error: `Dieser Gruppen-Zugang ist am ${expStr} abgelaufen.` });
    return;
  }

  group.lastUsedAt = now;
  saveGroupLogins();
  if (pool) {
    persistGroupLoginToDb(group).catch(err => console.error(err));
  }

  const session: AuthSession = {
    type: 'group',
    isAdmin: false,
    groupId: group.id,
    groupName: group.name,
    defaultRole: group.defaultRole,
    expiresAt: group.expiresAt,
  };
  const ttlMs = Math.min(group.expiresAt - now, 24 * 60 * 60 * 1000);
  const token = signSessionToken(session, ttlMs);
  setSessionCookie(res, req, token, ttlMs);
  res.json({ success: true, token, session });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(res, req);
  res.json({ success: true });
});

// Admin-only Group Logins CRUD
app.get('/api/group-logins', requireAdmin, (req, res) => {
  const now = Date.now();
  const safeList = groupLogins.map(({ passwordHash: _ph, ...rest }) => ({
    ...rest,
    isExpired: now > rest.expiresAt,
  }));
  res.json(safeList);
});

app.post('/api/group-logins', requireAdmin, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const expiresAt = Number(req.body?.expiresAt);
  const defaultRole: 'editor' | 'viewer' = req.body?.defaultRole === 'viewer' ? 'viewer' : 'editor';

  if (!name || name.length > 80) {
    res.status(400).json({ error: 'Gruppenname ist erforderlich (max. 80 Zeichen).' });
    return;
  }
  if (!password || password.length < 4) {
    res.status(400).json({ error: 'Passwort muss mindestens 4 Zeichen lang sein.' });
    return;
  }
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    res.status(400).json({ error: 'Das Ablaufdatum muss in der Zukunft liegen.' });
    return;
  }
  if (groupLogins.some(g => g.name.toLowerCase() === name.toLowerCase())) {
    res.status(409).json({ error: 'Ein Gruppen-Login mit diesem Namen existiert bereits.' });
    return;
  }

  const newGroup: StoredGroupLogin = {
    id: 'grp_' + crypto.randomBytes(6).toString('hex'),
    name,
    passwordHash: hashGroupPassword(password),
    defaultRole,
    createdAt: Date.now(),
    expiresAt,
    isActive: true,
    createdBy: ADMIN_GOOGLE_EMAIL,
  };

  groupLogins.unshift(newGroup);
  saveGroupLogins();
  if (pool) {
    await persistGroupLoginToDb(newGroup);
  }

  const { passwordHash: _ph, ...safeGroup } = newGroup;
  res.json({ ...safeGroup, isExpired: false });
});

app.patch('/api/group-logins/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const group = groupLogins.find(g => g.id === id);
  if (!group) {
    res.status(404).json({ error: 'Gruppen-Login nicht gefunden.' });
    return;
  }

  if (typeof req.body?.isActive === 'boolean') {
    group.isActive = req.body.isActive;
  }
  if (req.body?.expiresAt !== undefined) {
    const nextExp = Number(req.body.expiresAt);
    if (!Number.isFinite(nextExp)) {
      res.status(400).json({ error: 'Ungültiges Ablaufdatum.' });
      return;
    }
    group.expiresAt = nextExp;
  }
  if (req.body?.defaultRole === 'editor' || req.body?.defaultRole === 'viewer') {
    group.defaultRole = req.body.defaultRole;
  }
  if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
    if (req.body.password.length < 4) {
      res.status(400).json({ error: 'Passwort muss mindestens 4 Zeichen lang sein.' });
      return;
    }
    group.passwordHash = hashGroupPassword(req.body.password);
  }

  saveGroupLogins();
  if (pool) {
    await persistGroupLoginToDb(group);
  }

  const { passwordHash: _ph, ...safeGroup } = group;
  res.json({ ...safeGroup, isExpired: Date.now() > group.expiresAt });
});

app.delete('/api/group-logins/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const existed = groupLogins.some(g => g.id === id);
  if (!existed) {
    res.status(404).json({ error: 'Gruppen-Login nicht gefunden.' });
    return;
  }
  groupLogins = groupLogins.filter(g => g.id !== id);
  saveGroupLogins();
  if (pool) {
    await deleteGroupLoginFromDb(id);
  }
  res.json({ success: true });
});

// Create a local API to get boards
app.get('/api/boards', requireAuth, (req, res) => {
  const list = Object.values(boards).map(b => ({
    id: b.id,
    name: b.name,
    createdAt: b.createdAt,
    elementCount: Object.keys(b.elements || {}).length,
  }));
  res.json(list);
});

// Create a new board
app.post('/api/boards', requireAuth, async (req, res) => {
  const { name } = req.body;
  if (!name) {
    res.status(400).json({ error: 'Name is required' });
    return;
  }
  const id = 'board_' + Math.random().toString(36).substring(2, 11);
  boards[id] = {
    id,
    name,
    createdAt: Date.now(),
    elements: {},
  };
  boardMessages[id] = [];
  saveBoards();
  saveMessages();
  if (pool) {
    await persistBoardToDb(id);
  }
  res.json(boards[id]);
});

// Update board name
app.put('/api/boards/:id', requireAuth, async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  if (!name) {
    res.status(400).json({ error: 'Name is required' });
    return;
  }
  if (boards[id]) {
    boards[id].name = name;
    saveBoards();
    if (pool) {
      await persistBoardToDb(id);
    }
    res.json({ success: true, board: boards[id] });
  } else {
    res.status(404).json({ error: 'Board not found' });
  }
});

// Delete a board (Admin only)
app.delete('/api/boards/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  if (boards[id]) {
    delete boards[id];
    delete boardMessages[id];
    saveBoards();
    saveMessages();
    if (pool) {
      await deleteBoardFromDb(id);
    }
    res.json({ success: true });
  } else {
    res.status(404).json({ error: 'Board not found' });
  }
});

// Serve Self-Hosted configuration details
app.get('/api/config', (req, res) => {
  res.json({
    selfHosted: true,
    contactEmail: settings.contact?.email || 'support@lgb-solutions.icu',
    adminEmail: ADMIN_GOOGLE_EMAIL,
  });
});

// External links endpoints
app.get('/api/links', requireAuth, (req, res) => {
  res.json(links);
});

app.post('/api/links', requireAdmin, async (req, res) => {
  const { title, url } = req.body;
  if (!title || !url) {
    res.status(400).json({ error: 'Title and URL are required' });
    return;
  }
  const id = 'link_' + Math.random().toString(36).substring(2, 11);
  const newLink = { id, title, url, createdAt: Date.now() };
  links.unshift(newLink);
  saveLinks();
  if (pool) {
    await persistLinkToDb(newLink);
  }
  res.json(newLink);
});

app.delete('/api/links/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  links = links.filter(l => l.id !== id);
  saveLinks();
  if (pool) {
    await deleteLinkFromDb(id);
  }
  res.json({ success: true });
});

// Feedback Comments endpoints
app.get('/api/feedbacks', requireAuth, (req, res) => {
  res.json(feedbacks);
});

app.post('/api/feedbacks', requireAuth, async (req, res) => {
  const { name, comment } = req.body;
  if (!comment) {
    res.status(400).json({ error: 'Comment is required' });
    return;
  }
  const id = 'fb_' + Math.random().toString(36).substring(2, 11);
  const newFeedback = {
    id,
    name: name || 'Anonym',
    comment,
    reply: '',
    timestamp: Date.now()
  };
  feedbacks.unshift(newFeedback);
  saveFeedbacks();
  if (pool) {
    await persistFeedbackToDb(newFeedback);
  }
  res.json(newFeedback);
});

app.put('/api/feedbacks/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { reply } = req.body;
  const fb = feedbacks.find(f => f.id === id);
  if (fb) {
    fb.reply = reply || '';
    saveFeedbacks();
    if (pool) {
      await persistFeedbackToDb(fb);
    }
    res.json({ success: true, feedback: fb });
  } else {
    res.status(404).json({ error: 'Feedback not found' });
  }
});

app.delete('/api/feedbacks/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  feedbacks = feedbacks.filter(f => f.id !== id);
  saveFeedbacks();
  if (pool) {
    await deleteFeedbackFromDb(id);
  }
  res.json({ success: true });
});

// App settings endpoints (Admin configuration and Contact)
app.get('/api/settings', requireAdmin, (req, res) => {
  res.json({
    contactEmail: settings.contact?.email || 'support@lgb-solutions.icu',
    allowedAdminEmail: ADMIN_GOOGLE_EMAIL,
  });
});

app.post('/api/settings', requireAdmin, async (req, res) => {
  const { contactEmail } = req.body;
  
  if (contactEmail) {
    if (!settings.contact) settings.contact = {};
    settings.contact.email = contactEmail;
    saveSettings();
    if (pool) {
      await persistSettingToDb('contact', settings.contact);
    }
  }

  res.json({ success: true, settings: {
    contactEmail: settings.contact?.email,
    allowedAdminEmail: ADMIN_GOOGLE_EMAIL,
  }});
});

// Base64 Local Image Upload
app.post('/api/upload', requireAuth, (req, res) => {
  const { filename, filedata } = req.body;
  if (!filename || !filedata) {
    res.status(400).json({ error: 'Filename and filedata are required' });
    return;
  }

  try {
    // Strip header from base64 if present (e.g. data:image/png;base64,)
    const matches = filedata.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
    let base64Content = filedata;
    if (matches && matches.length === 3) {
      base64Content = matches[2];
    }

    const buffer = Buffer.from(base64Content, 'base64');
    const safeName = `${Date.now()}_${filename.replace(/[^a-zA-Z0-9.\-_]/g, '')}`;
    const filePath = path.join(UPLOADS_DIR, safeName);

    fs.writeFileSync(filePath, buffer);
    const fileUrl = `/uploads/${safeName}`;
    res.json({ url: fileUrl });
  } catch (error: any) {
    console.error('Error handling local image upload:', error);
    res.status(500).json({ error: 'Failed to upload image locally' });
  }
});

// Clean up uploads (delete files that are not referenced in any board)
app.post('/api/cleanup', requireAdmin, (req, res) => {
  try {
    const activeUrls = new Set<string>();
    Object.values(boards).forEach(b => {
      Object.values(b.elements || {}).forEach(el => {
        if (el.imageUrl) {
          activeUrls.add(el.imageUrl);
        }
      });
    });

    const files = fs.readdirSync(UPLOADS_DIR);
    let deletedCount = 0;
    files.forEach(file => {
      const url = `/uploads/${file}`;
      if (!activeUrls.has(url)) {
        fs.unlinkSync(path.join(UPLOADS_DIR, file));
        deletedCount++;
      }
    });
    res.json({ success: true, deleted: deletedCount });
  } catch (error: any) {
    res.status(500).json({ error: 'Cleanup failed' });
  }
});

// HTTP Polling GET Sync Endpoint for Firewall / WebSocket Fallback
// Track active drawing lock per room (boardId -> { userId, username, timestamp })
const boardDrawers: Record<string, { userId: string; username: string; timestamp: number } | null> = {};

app.get('/api/boards/:id/sync', requireAuth, (req, res) => {
  const boardId = req.params.id;
  const userId = req.query.userId as string;
  const username = (req.query.username as string) || 'Anonym';
  const avatar = (req.query.avatar as string) || '👤';
  const role = (req.query.role as Role) || 'editor';

  if (!boards[boardId]) {
    boards[boardId] = {
      id: boardId,
      name: 'Unbenanntes Whiteboard',
      createdAt: Date.now(),
      elements: {},
    };
    boardMessages[boardId] = [];
    saveBoards();
    saveMessages();
  }

  if (!activeRooms[boardId]) {
    activeRooms[boardId] = {};
  }

  if (userId) {
    const isFirstUser = Object.keys(activeRooms[boardId]).length === 0;
    const finalRole: Role = isFirstUser ? 'admin' : role;
    const colors = [
      '#E02424', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6',
      '#EC4899', '#06B6D4', '#F97316', '#14B8A6', '#6366F1'
    ];
    const userColor = colors[Math.floor(Math.random() * colors.length)];

    if (!activeRooms[boardId][userId]) {
      activeRooms[boardId][userId] = {
        user: {
          id: userId,
          username,
          avatar,
          color: userColor,
          role: finalRole,
          isMuted: false,
          isCameraOff: true,
        },
        socket: null,
        lastSeen: Date.now(),
      };
    } else {
      activeRooms[boardId][userId].lastSeen = Date.now();
      if (username) activeRooms[boardId][userId].user.username = username;
      if (avatar) activeRooms[boardId][userId].user.avatar = avatar;
    }
  }

  // Clean up users inactive for more than 15s (polling fallback disconnect)
  const now = Date.now();
  Object.entries(activeRooms[boardId]).forEach(([uid, client]) => {
    if (!client.socket && client.lastSeen && now - client.lastSeen > 15000) {
      delete activeRooms[boardId][uid];
    }
  });

  res.json({
    boardId,
    name: boards[boardId].name,
    elements: boards[boardId].elements || {},
    messages: boardMessages[boardId] || [],
    users: Object.values(activeRooms[boardId]).map(c => c.user),
    activeDrawer: boardDrawers[boardId] || null,
  });
});

// HTTP Polling POST Sync Endpoint for Firewall / WebSocket Fallback
app.post('/api/boards/:id/sync', requireAuth, (req, res) => {
  const boardId = req.params.id;
  const { userId, payload } = req.body;
  if (!boardId || !userId || !payload) {
    res.status(400).json({ error: 'Missing parameters' });
    return;
  }
  handleBoardMutationPayload(boardId, userId, payload);
  res.json({ success: true });
});

// WebSocket Setup
const wss = new WebSocketServer({ noServer: true });

// Track active users and their sockets per room
// boardId -> userId -> { user: User, socket: WebSocket | null, lastSeen?: number }
const activeRooms: Record<string, Record<string, { user: User; socket: WebSocket | null; lastSeen?: number }>> = {};

const broadcastToRoom = (boardId: string, senderId: string | null, payload: any) => {
  const room = activeRooms[boardId];
  if (!room) return;
  Object.entries(room).forEach(([uid, client]) => {
    if (uid !== senderId && client.socket && client.socket.readyState === WebSocket.OPEN) {
      client.socket.send(JSON.stringify(payload));
    }
  });
};

function handleBoardMutationPayload(boardId: string, userId: string, payload: any) {
  if (!boards[boardId]) return;
  if (!activeRooms[boardId]) activeRooms[boardId] = {};
  const room = activeRooms[boardId];
  const currentUser = room[userId]?.user || {
    id: userId,
    username: payload.user?.username || 'Anonym',
    avatar: payload.user?.avatar || '👤',
    color: '#3B82F6',
    role: (payload.user?.role as Role) || 'editor',
    isMuted: false,
    isCameraOff: true,
  };

  const isViewer = currentUser.role === 'viewer';

  switch (payload.type) {
    case 'cursor_move':
      if (room[userId]) room[userId].lastSeen = Date.now();
      broadcastToRoom(boardId, userId, {
        type: 'cursor_move',
        cursor: {
          userId,
          username: currentUser.username,
          avatar: currentUser.avatar,
          color: currentUser.color,
          x: payload.x,
          y: payload.y,
        },
      });
      break;

    case 'element_created':
    case 'element_updated':
      if (isViewer) break;
      if (payload.element && payload.element.id) {
        boards[boardId].elements[payload.element.id] = payload.element;
        saveBoards();
        if (pool) persistBoardToDb(boardId).catch(err => console.error(err));
        broadcastToRoom(boardId, userId, {
          type: payload.type,
          element: payload.element,
        });
      }
      break;

    case 'element_deleted':
      if (isViewer) break;
      if (payload.elementId && boards[boardId].elements[payload.elementId]) {
        delete boards[boardId].elements[payload.elementId];
        saveBoards();
        if (pool) persistBoardToDb(boardId).catch(err => console.error(err));
        broadcastToRoom(boardId, userId, {
          type: 'element_deleted',
          elementId: payload.elementId,
        });
      }
      break;

    case 'canvas_cleared':
      if (isViewer) break;
      boards[boardId].elements = {};
      saveBoards();
      if (pool) persistBoardToDb(boardId).catch(err => console.error(err));
      broadcastToRoom(boardId, userId, {
        type: 'canvas_cleared',
      });
      break;

    case 'chat_message':
      const msg: ChatMessage = {
        id: 'msg_' + Math.random().toString(36).substring(2, 11),
        userId,
        username: currentUser.username,
        avatar: currentUser.avatar,
        text: payload.text || '',
        timestamp: Date.now(),
      };
      if (!boardMessages[boardId]) boardMessages[boardId] = [];
      boardMessages[boardId].push(msg);
      saveMessages();
      if (pool) persistMessageToDb(msg, boardId).catch(err => console.error(err));
      broadcastToRoom(boardId, null, {
        type: 'chat_message',
        message: msg,
      });
      break;

    case 'role_updated':
      if (currentUser.role !== 'admin') break;
      const targetUid = payload.userId;
      const newRole = payload.role;
      const targetClient = room[targetUid];
      if (targetClient) {
        targetClient.user.role = newRole;
        broadcastToRoom(boardId, null, {
          type: 'role_updated',
          userId: targetUid,
          role: newRole,
        });
      }
      break;

    case 'user_updated':
      currentUser.username = payload.user?.username || currentUser.username;
      currentUser.avatar = payload.user?.avatar || currentUser.avatar;
      currentUser.isMuted = payload.user?.isMuted !== undefined ? payload.user.isMuted : currentUser.isMuted;
      currentUser.isCameraOff = payload.user?.isCameraOff !== undefined ? payload.user.isCameraOff : currentUser.isCameraOff;
      if (room[userId]) room[userId].user = currentUser;
      broadcastToRoom(boardId, null, {
        type: 'user_updated',
        user: currentUser,
      });
      break;

    case 'claim_drawing_lock':
      if (isViewer) break;
      boardDrawers[boardId] = {
        userId,
        username: currentUser.username,
        timestamp: Date.now(),
      };
      broadcastToRoom(boardId, null, {
        type: 'drawing_lock_updated',
        activeDrawer: boardDrawers[boardId],
      });
      break;

    case 'release_drawing_lock':
      if (boardDrawers[boardId]?.userId === userId) {
        boardDrawers[boardId] = null;
        broadcastToRoom(boardId, null, {
          type: 'drawing_lock_updated',
          activeDrawer: null,
        });
      }
      break;

    case 'webrtc_signal': {
      const targetUserId = payload.to;
      if (targetUserId && room[targetUserId] && room[targetUserId].socket.readyState === WebSocket.OPEN) {
        room[targetUserId].socket.send(
          JSON.stringify({
            type: 'webrtc_signal',
            from: userId,
            to: targetUserId,
            signal: payload.signal,
          })
        );
      }
      break;
    }

    case 'sync_offline':
      if (isViewer) break;
      const offlineElements: WhiteboardElement[] = payload.elements || [];
      offlineElements.forEach((el) => {
        boards[boardId].elements[el.id] = el;
      });
      saveBoards();
      broadcastToRoom(boardId, userId, {
        type: 'sync_offline',
        elements: offlineElements,
      });
      break;
  }
}

wss.on('connection', (ws: WebSocket, request) => {
  const urlParams = new URLSearchParams(request.url?.split('?')[1] || '');
  const boardId = urlParams.get('boardId');
  const userId = urlParams.get('userId');
  const username = urlParams.get('username') || 'Anonym';
  const avatar = urlParams.get('avatar') || '👤';
  const requestedRole = (urlParams.get('role') as Role) || 'editor';
  const queryToken = urlParams.get('token');
  const cookies = parseCookies(request.headers.cookie);
  const authSession = (queryToken && verifySessionToken(queryToken)) || (cookies.wb_session && verifySessionToken(cookies.wb_session));

  if (!authSession) {
    ws.close(1008, 'Unauthorized');
    return;
  }

  if (!boardId || !userId) {
    ws.close(1008, 'Missing boardId or userId');
    return;
  }

  // Ensure board exists
  if (!boards[boardId]) {
    boards[boardId] = {
      id: boardId,
      name: 'Unbenanntes Whiteboard',
      createdAt: Date.now(),
      elements: {},
    };
    boardMessages[boardId] = [];
    saveBoards();
    saveMessages();
  }

  // Set up room if it doesn't exist
  if (!activeRooms[boardId]) {
    activeRooms[boardId] = {};
  }

  // Determine user's role:
  // If they are the very first user in the room, they are Admin
  const isFirstUser = Object.keys(activeRooms[boardId]).length === 0;
  const finalRole: Role = isFirstUser ? 'admin' : requestedRole;

  const colors = [
    '#E02424', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6',
    '#EC4899', '#06B6D4', '#F97316', '#14B8A6', '#6366F1'
  ];
  const userColor = colors[Math.floor(Math.random() * colors.length)];

  const user: User = {
    id: userId,
    username,
    avatar,
    color: userColor,
    role: finalRole,
    isMuted: false,
    isCameraOff: true,
  };

  // Add user to room
  activeRooms[boardId][userId] = { user, socket: ws };

  // Helper to send message to a specific client
  const sendToClient = (clientWs: WebSocket, payload: any) => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(payload));
    }
  };

  // Helper to broadcast to other clients in the same room
  const broadcastToRoom = (senderId: string | null, payload: any) => {
    const room = activeRooms[boardId];
    if (!room) return;
    Object.entries(room).forEach(([uid, client]) => {
      if (uid !== senderId && client.socket.readyState === WebSocket.OPEN) {
        client.socket.send(JSON.stringify(payload));
      }
    });
  };

  // 1. Send initial board state to the new client
  sendToClient(ws, {
    type: 'init',
    data: {
      boardId,
      elements: boards[boardId].elements || {},
      users: Object.values(activeRooms[boardId]).map(c => c.user),
      messages: boardMessages[boardId] || [],
      activeDrawer: boardDrawers[boardId] || null,
    },
  });

  // 2. Broadcast that a new user joined
  broadcastToRoom(userId, {
    type: 'user_joined',
    user,
  });

  console.log(`User ${username} (${userId}) joined board ${boardId} as ${finalRole}`);

  // Handle incoming messages
  ws.on('message', (messageRaw: string) => {
    try {
      const payload = JSON.parse(messageRaw);
      handleBoardMutationPayload(boardId, userId, payload);
    } catch (e) {
      console.error('Error handling WebSocket message:', e);
    }
  });

  // Handle client disconnection
  ws.on('close', () => {
    console.log(`User ${username} (${userId}) disconnected from board ${boardId}`);
    // Remove any live screen_share elements started by this user so viewers do not see dead tiles
    const boardEls = boards[boardId]?.elements;
    if (boardEls) {
      let removedAny = false;
      Object.values(boardEls).forEach((el) => {
        if (el.type === 'screen_share' && el.createdBy === userId) {
          delete boardEls[el.id];
          removedAny = true;
          broadcastToRoom(userId, {
            type: 'element_deleted',
            elementId: el.id,
          });
        }
      });
      if (removedAny) {
        saveBoards();
        if (pool) persistBoardToDb(boardId).catch(err => console.error(err));
      }
    }
    if (activeRooms[boardId]) {
      delete activeRooms[boardId][userId];
      // Clean up room if empty
      if (Object.keys(activeRooms[boardId]).length === 0) {
        delete activeRooms[boardId];
      } else {
        // Notify others
        broadcastToRoom(userId, {
          type: 'user_left',
          userId,
        });
      }
    }
  });
});

// Upgrade HTTP connection to WebSockets
server.on('upgrade', (request, socket, head) => {
  const pathname = request.url?.split('?')[0];
  if (pathname === '/ws' || pathname === '/ws/') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
  // Do not call socket.destroy() for non-/ws paths so Vite dev server can handle its own internal HMR/WebSocket connections
});

// Vite Integration for development vs production static serving
async function startApp() {
  await loadAllStates();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('Vite dev server mounted as middleware.');
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
    console.log('Serving production static assets.');
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running at http://0.0.0.0:${PORT}`);
  });
}

startApp().catch(e => {
  console.error('Failed to start server:', e);
});
