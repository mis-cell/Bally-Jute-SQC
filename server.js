// ==============================================================================
// SQC - STATISTICAL QUALITY CONTROL MANAGEMENT SYSTEM
// Production Backend Server
// Target Server : BJCL
// Target DB     : "SQC"
// Default Port  : 3001
// ==============================================================================

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Pool } = require('pg');
require('dotenv').config();

const app = express();
const PORT = parseInt(process.env.PORT || '3001', 10);
const API_KEY = process.env.API_KEY || 'change-this-to-a-long-secret-key-123456';
const JWT_SECRET = process.env.JWT_SECRET || 'bjcl-sqc-jwt-secret-2026-quality-control';
const DB_NAME = process.env.PGDATABASE || process.env.LOCAL_DB_NAME || process.env.DB_NAME || 'SQC';
const DB_HOST = process.env.PGHOST || process.env.LOCAL_DB_HOST || process.env.DB_HOST || '127.0.0.1';

// 1. CORS Configuration for Local & Static IP Remote Access
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-api-key', 'ngrok-skip-browser-warning'],
}));

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// 2. PostgreSQL Connection Pool (bounded so shared PostgreSQL serves other apps reliably)
const pool = new Pool({
  host: DB_HOST,
  port: parseInt(process.env.PGPORT || process.env.LOCAL_DB_PORT || process.env.DB_PORT || '5432', 10),
  database: DB_NAME,
  user: process.env.PGUSER || process.env.LOCAL_DB_USER || process.env.DB_USER || 'postgres',
  password: process.env.PGPASSWORD || process.env.LOCAL_DB_PASSWORD || process.env.DB_PASSWORD || 'postgres',
  max: parseInt(process.env.DB_POOL_MAX || '10', 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: parseInt(process.env.DB_STATEMENT_TIMEOUT || '15000', 10),
  query_timeout: parseInt(process.env.DB_QUERY_TIMEOUT || '15000', 10),
});

let isDatabaseConnected = false;
let schemaInitialized = false;
let lastDbError = 'PostgreSQL connection pending initialization.';
let initPromise = null;
let lastInitAttemptAt = 0;
const INIT_RETRY_COOLDOWN_MS = 10000;

pool.on('error', (err) => {
  isDatabaseConnected = false;
  lastDbError = err?.message || 'PostgreSQL connection pool error.';
  console.error('❌ PostgreSQL pool error:', lastDbError);
});

function isPgConnectionError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'ECONNREFUSED' ||
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'ENOTFOUND' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code.startsWith('08') ||
    msg.includes('connection terminated') ||
    msg.includes('timeout exceeded') ||
    msg.includes('connect econnrefused')
  );
}

// Global Maintenance Mode state (persisted in PostgreSQL `system_settings`)
let maintenanceState = {
  enabled: false,
  message: 'Server is under maintenance. We will be back shortly.',
  activatedBy: null,
  activatedAt: null,
};

// 3. Individual Form Table Registry (module-level for ALL endpoints)
const FORM_TABLE_MAP = {
  'FORM-01': 'form_01_raw_jute_moisture',
  'FORM-02': 'form_02_emulsion_test',
  'FORM-03': 'form_03_breaker_card',
  'FORM-04': 'form_04_finisher_card',
  'FORM-05': 'form_05_drawing_1',
  'FORM-05 A': 'form_05_drawing_1',
  'FORM-05A': 'form_05_drawing_1',
  'FORM-05 B': 'form_05b_oil_in_emulsion',
  'FORM-05B': 'form_05b_oil_in_emulsion',
  'FORM-06': 'form_06_drawing_2',
  'FORM-07': 'form_07_drawing_3',
  'FORM-08': 'form_08_spinning_quality_ratio',
  'FORM-09': 'form_09_warp_winding',
  'FORM-09 A': 'form_09a_weft_winding',
  'FORM-09A': 'form_09a_weft_winding',
  'FORM-9A': 'form_09a_weft_winding',
  'FORM-09 B': 'form_09b_beaming',
  'FORM-09B': 'form_09b_beaming',
  'FORM-9B': 'form_09b_beaming',
  'FORM-10': 'form_10_weaving_efficiency',
  'FORM-11': 'form_11_hessian_quality',
  'FORM-12': 'form_12_sacking_quality',
  'FORM-13': 'form_13_damping_calendering',
  'FORM-14': 'form_14_cutting_check',
  'FORM-15': 'form_15_hemming_stitch',
  'FORM-16': 'form_16_herackle_stitch',
  'FORM-17': 'form_17_bag_inspection',
  'FORM-18': 'form_18_baling_press',
  'FORM-19': 'form_19_dispatch_container',
  'FORM-20': 'form_20_central_testing_lab',
  'FORM-21': 'form_21_moisture_meter_calibration',
  'FORM-22': 'form_22_scale_calibration',
  'FORM-23': 'form_23_warp_twist',
  'FORM-24': 'form_24_weft_twist',
  'FORM-25': 'form_25_jute_fineness',
  'FORM-26': 'form_26_oil_droplet',
  'FORM-27': 'form_27_waste_analysis',
  'FORM-28': 'form_28_roller_slippage',
  'FORM-29': 'form_29_tape_tension',
  'FORM-30': 'form_30_warp_stop_motion',
  'FORM-31': 'form_31_weft_feeler',
  'FORM-32': 'form_32_seam_strength',
  'FORM-33': 'form_33_drop_test',
  'FORM-34': 'form_34_ash_content',
  'FORM-35': 'form_35_oil_content',
  'FORM-36': 'form_36_humidity_temperature',
  'FORM-37': 'form_09b_beaming',
  'FORM-38': 'form_05b_oil_in_emulsion',
};

const UNIQUE_FORM_TABLES = Array.from(new Set(Object.values(FORM_TABLE_MAP)));

const FORM_TABLE_DEFAULT_META = {
  form_01_raw_jute_moisture: { formCode: 'FORM-01', formTitle: 'Raw Jute – Checking of Morrah Weight', departmentId: 'JSP', departmentName: 'Jute Spreader / Softener' },
  form_02_emulsion_test: { formCode: 'FORM-02', formTitle: 'Raw Jute – Raw Jute Bundle Strength', departmentId: 'JSP', departmentName: 'Jute Spreader / Softener' },
  form_03_breaker_card: { formCode: 'FORM-03', formTitle: 'Jute Spreader – Sliver Weight Checking Spreader', departmentId: 'JSP', departmentName: 'Jute Spreader / Softener' },
  form_04_finisher_card: { formCode: 'FORM-04', formTitle: 'Jute Spreader – Morrah Feeding Rate & Doffing Loss Time Checking', departmentId: 'JSP', departmentName: 'Jute Spreader / Softener' },
  form_05_drawing_1: { formCode: 'FORM-05 A', formTitle: 'Jute Spreader / Softener – Emulsion Application Checking', departmentId: 'JSP', departmentName: 'Jute Spreader / Softener' },
  form_05b_oil_in_emulsion: { formCode: 'FORM-05 B', formTitle: 'Jute Spreader / Softener – Oil % In Emulsion Checking', departmentId: 'JSP', departmentName: 'Jute Spreader / Softener' },
  form_06_drawing_2: { formCode: 'FORM-06', formTitle: 'Breaker Card – Sliver Weight Checking Breaker Card', departmentId: 'CRD', departmentName: 'Carding' },
  form_07_drawing_3: { formCode: 'FORM-07', formTitle: 'Inter Card – Sliver Weight Checking Inter Card', departmentId: 'CRD', departmentName: 'Carding' },
  form_08_spinning_quality_ratio: { formCode: 'FORM-08', formTitle: 'Finisher Card – Sliver Weight Checking Finisher Card', departmentId: 'CRD', departmentName: 'Carding' },
  form_09_warp_winding: { formCode: 'FORM-09 A', formTitle: 'Inter Card – Sliver Weight Checking Drawing(1, 2, Inter, Draw Head)', departmentId: 'CRD', departmentName: 'Carding' },
  form_09a_weft_winding: { formCode: 'FORM-09 A', formTitle: 'Inter Card – Sliver Weight Checking Drawing(1, 2, Inter, Draw Head)', departmentId: 'CRD', departmentName: 'Carding' },
  form_09b_beaming: { formCode: 'FORM-09 B', formTitle: 'Finisher Card – Sliver Weight Checking Finisher Drawing', departmentId: 'CRD', departmentName: 'Carding' },
  form_10_weaving_efficiency: { formCode: 'FORM-10', formTitle: 'Spinning – Yarn Count Checking', departmentId: 'SPG', departmentName: 'Spinning' },
  form_11_hessian_quality: { formCode: 'FORM-11', formTitle: 'Spinning – Yarn Parameter Checking', departmentId: 'SPG', departmentName: 'Spinning' },
  form_12_sacking_quality: { formCode: 'FORM-12', formTitle: 'Winding – Cop Dimension & Defects Checking', departmentId: 'WND', departmentName: 'Winding' },
  form_13_damping_calendering: { formCode: 'FORM-13', formTitle: 'Beaming – No. of Ends Checking at Beaming', departmentId: 'BMG', departmentName: 'Beaming' },
  form_14_cutting_check: { formCode: 'FORM-14', formTitle: 'Beaming – %MR Checking at Beam', departmentId: 'BMG', departmentName: 'Beaming' },
  form_15_hemming_stitch: { formCode: 'FORM-15', formTitle: 'Weaving – Width & Picks Checking at Loom', departmentId: 'WVG', departmentName: 'Weaving' },
  form_16_herackle_stitch: { formCode: 'FORM-16', formTitle: 'Weaving – Fabric Texture Checking on Loom', departmentId: 'WVG', departmentName: 'Weaving' },
  form_17_bag_inspection: { formCode: 'FORM-17', formTitle: 'Weaving – Fabric Inspection at Loom', departmentId: 'WVG', departmentName: 'Weaving' },
  form_18_baling_press: { formCode: 'FORM-18', formTitle: 'Damping / Calendering – %MR Checking', departmentId: 'FIN', departmentName: 'Finishing' },
  form_19_dispatch_container: { formCode: 'FORM-19', formTitle: 'Damping / Calendering – Width Checking', departmentId: 'FIN', departmentName: 'Finishing' },
  form_20_central_testing_lab: { formCode: 'FORM-20', formTitle: 'Cutting & Sewing – Cut Length & Bag Inspection', departmentId: 'FIN', departmentName: 'Finishing' },
  form_21_moisture_meter_calibration: { formCode: 'FORM-21', formTitle: 'FORM-21 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_22_scale_calibration: { formCode: 'FORM-22', formTitle: 'FORM-22 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_23_warp_twist: { formCode: 'FORM-23', formTitle: 'FORM-23 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_24_weft_twist: { formCode: 'FORM-24', formTitle: 'FORM-24 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_25_jute_fineness: { formCode: 'FORM-25', formTitle: 'Press – HY/LT Summary of Finished Bales', departmentId: 'PRS', departmentName: 'Press' },
  form_26_oil_droplet: { formCode: 'FORM-26', formTitle: 'Press – HY/LT Summary of Finished Rolls', departmentId: 'PRS', departmentName: 'Press' },
  form_27_waste_analysis: { formCode: 'FORM-27', formTitle: 'FORM-27 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_28_roller_slippage: { formCode: 'FORM-28', formTitle: 'FORM-28 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_29_tape_tension: { formCode: 'FORM-29', formTitle: 'FORM-29 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_30_warp_stop_motion: { formCode: 'FORM-30', formTitle: 'FORM-30 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_31_weft_feeler: { formCode: 'FORM-31', formTitle: 'FORM-31 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_32_seam_strength: { formCode: 'FORM-32', formTitle: 'FORM-32 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_33_drop_test: { formCode: 'FORM-33', formTitle: 'FORM-33 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_34_ash_content: { formCode: 'FORM-34', formTitle: 'FORM-34 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_35_oil_content: { formCode: 'FORM-35', formTitle: 'FORM-35 Inspection', departmentId: 'SQC', departmentName: 'SQC' },
  form_36_humidity_temperature: { formCode: 'FORM-36', formTitle: 'Work Study – Time & Motion Observation', departmentId: 'SQC', departmentName: 'SQC' },
};

function canonicalizeFormCode(formCode) {
  const raw = String(formCode || '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!raw) return '';
  if (raw === 'FORM-05' || raw === 'FORM-5' || raw === 'FORM-05 A' || raw === 'FORM-05A' || raw === 'FORM-5 A' || raw === 'FORM-5A') {
    return 'FORM-05 A';
  }
  if (raw === 'FORM-38' || raw === 'FORM-05 B' || raw === 'FORM-05B' || raw === 'FORM-5 B' || raw === 'FORM-5B') {
    return 'FORM-05 B';
  }
  if (raw === 'FORM-09' || raw === 'FORM-9' || raw === 'FORM-09 A' || raw === 'FORM-09A' || raw === 'FORM-9 A' || raw === 'FORM-9A') {
    return 'FORM-09 A';
  }
  if (raw === 'FORM-37' || raw === 'FORM-09 B' || raw === 'FORM-09B' || raw === 'FORM-9 B' || raw === 'FORM-9B') {
    return 'FORM-09 B';
  }
  const singleDigit = raw.match(/^FORM-(\d)$/);
  if (singleDigit) {
    return `FORM-0${singleDigit[1]}`;
  }
  return raw;
}

function resolveFormTable(formCode) {
  if (!formCode) return null;
  const raw = String(formCode).trim().toUpperCase().replace(/\s+/g, ' ');
  if (FORM_TABLE_MAP[raw]) return FORM_TABLE_MAP[raw];
  const canonical = canonicalizeFormCode(raw);
  if (canonical && FORM_TABLE_MAP[canonical]) return FORM_TABLE_MAP[canonical];
  return null;
}

const ALLOWED_ROLES = [
  'Admin',
  'HOD / Approver',
  'SQC Inspector / User',
  'Viewer / Auditor',
];
const GRANTABLE_MODULES = ['DASHBOARD', 'INSPECTIONS', 'APPROVALS', 'REPORTS', 'REPORTS_2', 'MASTERS'];
const ADMIN_ONLY_MODULES = ['USERS', 'AUDIT_LOGS', 'SETTINGS'];
const ALL_MODULES = [...GRANTABLE_MODULES, ...ADMIN_ONLY_MODULES];
const ALLOWED_DATA_SCOPES = ['OWN', 'DEPARTMENT', 'ALL'];
const ALLOWED_CONNECTION_MODES = ['ONLINE', 'OFFLINE'];
const CONNECTION_MODE_URLS = {
  ONLINE: 'http://115.187.60.183:3001/',
  OFFLINE: 'http://10.42.0.1:3001/',
};
const TOKEN_TTL_SECONDS = 15 * 60;

function isAdminRole(role) {
  return role === 'Admin';
}

function isHodRole(role) {
  return role === 'HOD / Approver' || role === 'HOD' || role === 'Approver';
}

function isLegacyElevatedRole(role) {
  const compact = String(role || '').replace(/\s+/g, '').toLowerCase();
  return compact === 'superadmin';
}

function sanitizeRole(role, fallback = 'SQC Inspector / User') {
  if (ALLOWED_ROLES.includes(role)) return role;
  if (role === 'HOD' || role === 'Approver') return 'HOD / Approver';
  if (role === 'Inspector' || role === 'Operator') return 'SQC Inspector / User';
  if (role === 'Auditor') return 'Viewer / Auditor';
  return fallback;
}

function sanitizeModules(modules, role) {
  if (isAdminRole(role)) return [...ALL_MODULES];
  if (!Array.isArray(modules)) return [];
  const valid = new Set(GRANTABLE_MODULES);
  return Array.from(
    new Set(
      modules
        .map(m => String(m || '').trim().toUpperCase())
        .filter(m => valid.has(m))
    )
  );
}

function sanitizeDataScope(scope, role) {
  if (isAdminRole(role)) return 'ALL';
  const clean = String(scope || '').trim().toUpperCase();
  return ALLOWED_DATA_SCOPES.includes(clean) ? clean : 'OWN';
}

function sanitizeConnectionMode(mode, fallback = 'ONLINE') {
  const clean = String(mode || '').trim().toUpperCase();
  return ALLOWED_CONNECTION_MODES.includes(clean) ? clean : fallback;
}

function getConnectionModeUrl(mode) {
  return CONNECTION_MODE_URLS[sanitizeConnectionMode(mode)] || CONNECTION_MODE_URLS.ONLINE;
}

function hasModuleAccess(user, moduleCode) {
  if (!user || !user.is_active) return false;
  if (isAdminRole(user.role)) return true;
  const mods = Array.isArray(user.permittedModules)
    ? user.permittedModules
    : sanitizeModules(parseJsonSafe(user.permitted_modules, []), user.role);
  return mods.includes(String(moduleCode || '').trim().toUpperCase());
}

function hasAnyModuleAccess(user, moduleCodes = []) {
  return moduleCodes.some(m => hasModuleAccess(user, m));
}

function expandFormCodeAliases(formCode) {
  const c = String(formCode || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const out = new Set();
  if (c) out.add(c);
  const canonical = canonicalizeFormCode(c);
  if (canonical) out.add(canonical);
  if (canonical === 'FORM-05 A') {
    ['FORM-05', 'FORM-5', 'FORM-05 A', 'FORM-05A', 'FORM-5 A', 'FORM-5A'].forEach(a => out.add(a));
  } else if (canonical === 'FORM-05 B') {
    ['FORM-38', 'FORM-05 B', 'FORM-05B', 'FORM-5 B', 'FORM-5B'].forEach(a => out.add(a));
  } else if (canonical === 'FORM-09 A') {
    ['FORM-09', 'FORM-9', 'FORM-09 A', 'FORM-09A', 'FORM-9 A', 'FORM-9A'].forEach(a => out.add(a));
  } else if (canonical === 'FORM-09 B') {
    ['FORM-37', 'FORM-09 B', 'FORM-09B', 'FORM-9 B', 'FORM-9B'].forEach(a => out.add(a));
  } else {
    const m = canonical.match(/^FORM-0(\d)$/);
    if (m) out.add(`FORM-${m[1]}`);
  }
  return Array.from(out);
}

// 4. Cryptographic Password Hashing (scrypt + legacy hash migration support, no shortcuts)
function generateSalt(length = 16) {
  return crypto.randomBytes(length).toString('hex');
}

function hashPassword(password, customSalt = null) {
  const salt = customSalt || generateSalt();
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function safeHexEqual(hexA, hexB) {
  try {
    const a = Buffer.from(hexA, 'hex');
    const b = Buffer.from(hexB, 'hex');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== 'string') return false;

  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    const derived = crypto.scryptSync(String(password), parts[1], 64).toString('hex');
    return safeHexEqual(derived, parts[2]);
  }

  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = parseInt(parts[1], 10);
    if (!Number.isFinite(iterations) || !parts[2] || !parts[3]) return false;
    const derived = crypto.pbkdf2Sync(String(password), parts[2], iterations, 32, 'sha256').toString('hex');
    return safeHexEqual(derived, parts[3]);
  }

  const colonParts = storedHash.split(':');
  if (colonParts.length === 2 && colonParts[0] && colonParts[1]) {
    const [salt, expectedHash] = colonParts;
    const computedHash = crypto.createHash('sha256').update(`${salt}:${password}`).digest('hex');
    return safeHexEqual(computedHash, expectedHash);
  }

  return false;
}

function signAuthToken({ userId, tokenVersion = 1 }) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    userId,
    tokenVersion: Number(tokenVersion || 1),
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', JWT_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifySignedToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(parts[0]).digest('base64url');
    const a = Buffer.from(parts[1], 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (!payload || !payload.userId) return null;
    if (payload.exp && Number(payload.exp) <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseJsonSafe(val, fallback) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
}

// 5. DTO Mappers (PostgreSQL snake_case -> Frontend camelCase; never exposes password_hash)
function mapUserRow(u, permittedForms) {
  const role = isAdminRole(u.role) ? 'Admin' : sanitizeRole(u.role);
  const permittedModules = sanitizeModules(parseJsonSafe(u.permitted_modules, []), role);
  const dataScope = sanitizeDataScope(u.data_scope, role);
  const connectionMode = sanitizeConnectionMode(u.connection_mode, 'ONLINE');
  const serverUrl = getConnectionModeUrl(connectionMode);
  return {
    id: u.id,
    username: u.username || (u.email ? u.email.split('@')[0] : u.id),
    employeeCode: u.employee_code || '',
    displayName: u.display_name,
    email: u.email,
    role,
    departmentId: u.department_id || '',
    departmentName: u.department_name || '',
    phone: u.phone || '',
    isActive: u.is_active !== false,
    canEditEntries: isAdminRole(role) || Boolean(u.can_edit_entries),
    canDeleteEntries: isAdminRole(role) || Boolean(u.can_delete_entries),
    permittedModules,
    permittedForms: isAdminRole(role) ? ['*'] : (permittedForms || []),
    dataScope,
    connectionMode,
    serverUrl,
    tokenVersion: Number(u.token_version || 1),
    createdAt: u.created_at,
    updatedAt: u.updated_at,
  };
}

function mapInspectionRow(r) {
  return {
    id: r.id,
    inspectionNo: r.inspection_no,
    formId: r.form_id || r.form_code,
    formCode: r.form_code,
    formTitle: r.form_title,
    departmentId: r.department_id || '',
    departmentName: r.department_name || '',
    sectionId: r.section_id || '',
    shiftId: r.shift_id || '',
    shiftName: r.shift_name || '',
    qualityId: r.quality_id || '',
    qualityName: r.quality_name || '',
    productSpecId: r.product_spec_id || '',
    productSpecName: r.product_spec_name || '',
    machineId: r.machine_id || '',
    machineNo: r.machine_no || '',
    loomId: r.loom_id || '',
    loomNo: r.loom_no || '',
    godownId: r.godown_id || '',
    godownName: r.godown_name || '',
    inspectorId: r.inspector_id || '',
    inspectorName: r.inspector_name || '',
    inspectionDate: r.inspection_date || '',
    inspectionTime: r.inspection_time || '',
    status: r.status || 'Draft',
    result: r.result || 'PASS',
    formData: parseJsonSafe(r.form_data, {}),
    readingRows: parseJsonSafe(r.reading_rows, []),
    summaryMetrics: parseJsonSafe(r.summary_metrics, {}),
    remarks: r.remarks || '',
    correctionRemarks: r.correction_remarks || '',
    approvalRemarks: r.approval_remarks || '',
    approvedBy: r.approved_by || undefined,
    approvedAt: r.approved_at || undefined,
    version: Number(r.version || 1),
    createdBy: r.created_by || '',
    createdAt: r.created_at,
    updatedBy: r.updated_by || '',
    updatedAt: r.updated_at,
  };
}

function mapDepartmentRow(d) {
  return {
    id: d.id,
    code: d.code,
    name: d.name,
    description: d.description || '',
    hodName: d.hod_name || '',
    orderIndex: Number(d.order_index || 0),
    status: d.status || 'Active',
    isActive: d.is_active !== false,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

function mapSectionRow(s) {
  return {
    id: s.id,
    departmentId: s.department_id || '',
    departmentCode: s.department_code || '',
    code: s.code,
    name: s.name,
    description: s.description || '',
    isActive: s.is_active !== false,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
  };
}

function mapMachineRow(m) {
  return {
    id: m.id,
    departmentId: m.department_id || '',
    departmentCode: m.department_code || '',
    sectionId: m.section_id || '',
    code: m.code,
    name: m.name,
    type: m.type || m.machine_type || '',
    machineType: m.machine_type || m.type || '',
    capacity: m.capacity || '',
    speedStandard: Number(m.speed_standard || 0),
    speedUnit: m.speed_unit || 'rpm',
    isActive: m.is_active !== false,
    createdAt: m.created_at,
    updatedAt: m.updated_at,
  };
}

function mapLoomRow(l) {
  return {
    id: l.id,
    loomNo: l.loom_no || l.code,
    code: l.code,
    name: l.name,
    shed: l.shed || '',
    shedType: l.shed_type || '',
    loomType: l.loom_type || '',
    reedSpace: l.reed_space || '',
    rpm: Number(l.rpm || l.standard_rpm || 140),
    standardRpm: Number(l.standard_rpm || l.rpm || 140),
    isActive: l.is_active !== false,
    createdAt: l.created_at,
    updatedAt: l.updated_at,
  };
}

function mapQualityRow(q) {
  return {
    id: q.id,
    code: q.code,
    name: q.name,
    category: q.category || '',
    nominalCount: q.nominal_count !== null && q.nominal_count !== undefined ? Number(q.nominal_count) : undefined,
    standardMR: q.standard_mr !== null && q.standard_mr !== undefined ? Number(q.standard_mr) : undefined,
    warpCount: q.warp_count !== null && q.warp_count !== undefined ? Number(q.warp_count) : undefined,
    weftCount: q.weft_count !== null && q.weft_count !== undefined ? Number(q.weft_count) : undefined,
    description: q.description || '',
    isActive: q.is_active !== false,
    createdAt: q.created_at,
    updatedAt: q.updated_at,
  };
}

function mapStandardRow(s) {
  return {
    id: s.id,
    code: s.standard_code || s.id,
    standardCode: s.standard_code || '',
    formCode: s.form_code,
    departmentId: s.department_id || '',
    qualityId: s.quality_id || '',
    name: s.name || s.parameter_name || s.parameter || '',
    parameterName: s.parameter_name || s.parameter || '',
    parameter: s.parameter || s.parameter_name || '',
    nominalValue: s.nominal_value !== null && s.nominal_value !== undefined ? Number(s.nominal_value) : undefined,
    lowerLimit: s.lower_limit !== null && s.lower_limit !== undefined ? Number(s.lower_limit) : undefined,
    upperLimit: s.upper_limit !== null && s.upper_limit !== undefined ? Number(s.upper_limit) : undefined,
    standardValue: s.standard_value !== null && s.standard_value !== undefined ? Number(s.standard_value) : undefined,
    tolerance: s.tolerance || '',
    unit: s.unit || '',
    isActive: s.is_active !== false,
    createdAt: s.created_at,
    updatedAt: s.updated_at,
  };
}

function mapReportRemarkResponseRow(r) {
  return {
    id: r.id,
    remarkId: r.remark_id,
    userId: r.user_id,
    userName: r.user_name,
    userRole: r.user_role || '',
    responseText: r.response_text,
    createdAt: r.created_at,
  };
}

function mapReportRemarkRow(r, responses = []) {
  return {
    id: r.id,
    formCode: r.form_code || 'ALL',
    formTitle: r.form_title || '',
    fromDate: r.from_date || '',
    toDate: r.to_date || '',
    remarkText: r.remark_text,
    status: r.status === 'CLOSED' ? 'CLOSED' : 'OPEN',
    createdById: r.created_by_id,
    createdByName: r.created_by_name,
    createdByRole: r.created_by_role || '',
    lastActivityById: r.last_activity_by_id || r.created_by_id || '',
    lastActivityByName: r.last_activity_by_name || r.created_by_name || '',
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    closedById: r.closed_by_id || undefined,
    closedByName: r.closed_by_name || undefined,
    closedAt: r.closed_at || undefined,
    responses,
  };
}

async function fetchReportRemarksWithResponses(dbClient, limit = 200) {
  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);
  const remarksRes = await dbClient.query(
    `SELECT * FROM report_remarks ORDER BY CASE WHEN status = 'OPEN' THEN 0 ELSE 1 END, updated_at DESC LIMIT $1`,
    [safeLimit]
  );
  if (remarksRes.rows.length === 0) return [];
  const remarkIds = remarksRes.rows.map(r => r.id);
  const respRes = await dbClient.query(
    `SELECT * FROM report_remark_responses WHERE remark_id = ANY($1::text[]) ORDER BY created_at ASC`,
    [remarkIds]
  );
  const respMap = {};
  for (const row of respRes.rows) {
    if (!respMap[row.remark_id]) respMap[row.remark_id] = [];
    respMap[row.remark_id].push(mapReportRemarkResponseRow(row));
  }
  return remarksRes.rows.map(row => mapReportRemarkRow(row, respMap[row.id] || []));
}

// Cell-wise HOD Correction Requests Mappers & Helpers
function mapCellCorrectionHistoryRow(r) {
  return {
    id: r.id,
    correctionId: r.correction_id,
    action: r.action,
    actorId: r.actor_id,
    actorName: r.actor_name,
    actorRole: r.actor_role || '',
    previousValue: r.previous_value ?? undefined,
    newValue: r.new_value ?? undefined,
    message: r.message || '',
    createdAt: r.created_at,
  };
}

function mapCellCorrectionRow(r, history = []) {
  const dueAtIso = r.due_at || null;
  const isOverdue =
    (r.status === 'PENDING' || r.status === 'REJECTED') &&
    dueAtIso &&
    new Date(dueAtIso).getTime() < Date.now();
  return {
    id: r.id,
    correctionCode: r.correction_code,
    recordId: r.record_id,
    inspectionNo: r.inspection_no || '',
    formCode: r.form_code,
    formTitle: r.form_title || '',
    reportDate: r.report_date || '',
    shiftId: r.shift_id || '',
    shiftName: r.shift_name || '',
    batchNo: r.batch_no || '',
    selectorName: r.selector_name || '',
    fieldId: r.field_id,
    fieldPath: r.field_path,
    readingIndex: r.reading_index !== null && r.reading_index !== undefined ? Number(r.reading_index) : undefined,
    columnLabel: r.column_label,
    originalValue: r.original_value ?? '',
    suggestedValue: r.suggested_value ?? '',
    correctedValue: r.corrected_value ?? undefined,
    hodRemarks: r.hod_remarks || '',
    userReply: r.user_reply || '',
    priority: r.priority || 'NORMAL',
    status: r.status || 'PENDING',
    isEditable: r.is_editable !== false,
    requestedById: r.requested_by_id,
    requestedByName: r.requested_by_name,
    requestedByRole: r.requested_by_role || '',
    assignedToId: r.assigned_to_id || '',
    assignedToName: r.assigned_to_name || '',
    resolvedById: r.resolved_by_id || undefined,
    resolvedByName: r.resolved_by_name || undefined,
    resolvedAt: r.resolved_at || undefined,
    correctedAt: r.corrected_at || undefined,
    reopenedCount: Number(r.reopened_count || 0),
    dueAt: dueAtIso || undefined,
    isOverdue: Boolean(isOverdue),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    history,
  };
}

function mapCellCorrectionNotificationRow(n) {
  return {
    id: n.id,
    correctionId: n.correction_id,
    userId: n.user_id,
    title: n.title,
    message: n.message,
    isRead: Boolean(n.is_read),
    isResolved: Boolean(n.is_resolved),
    createdAt: n.created_at,
    readAt: n.read_at || undefined,
  };
}

async function fetchCellCorrectionsForUser(dbClient, user, limit = 500) {
  const safeLimit = Math.min(Math.max(Number(limit) || 500, 1), 1000);
  const admin = isAdminRole(user.role);
  const hod = isHodRole(user.role);
  const viewer = String(user.role || '').toLowerCase().includes('viewer');
  const params = [];
  let whereSql = '';

  if (admin || (hod && sanitizeDataScope(user.data_scope, user.role) === 'ALL')) {
    whereSql = '';
  } else if (hod) {
    params.push(user.id);
    const uidParam = `$${params.length}`;
    if (user.department_id) {
      params.push(user.department_id);
      const deptParam = `$${params.length}`;
      whereSql = `WHERE (c.requested_by_id = ${uidParam} OR c.assigned_to_id = ${uidParam} OR EXISTS (SELECT 1 FROM inspections i WHERE i.id = c.record_id AND i.department_id = ${deptParam}))`;
    } else {
      whereSql = `WHERE (c.requested_by_id = ${uidParam} OR c.assigned_to_id = ${uidParam})`;
    }
  } else if (viewer) {
    if (sanitizeDataScope(user.data_scope, user.role) === 'ALL') {
      whereSql = '';
    } else if (user.department_id) {
      params.push(user.id);
      const uidParam = `$${params.length}`;
      params.push(user.department_id);
      const deptParam = `$${params.length}`;
      whereSql = `WHERE (c.assigned_to_id = ${uidParam} OR EXISTS (SELECT 1 FROM inspections i WHERE i.id = c.record_id AND i.department_id = ${deptParam}))`;
    } else {
      params.push(user.id);
      const uidParam = `$${params.length}`;
      whereSql = `WHERE (c.assigned_to_id = ${uidParam})`;
    }
  } else {
    params.push(user.id);
    const uidParam = `$${params.length}`;
    whereSql = `WHERE (c.assigned_to_id = ${uidParam} OR EXISTS (SELECT 1 FROM inspections i WHERE i.id = c.record_id AND i.inspector_id = ${uidParam}))`;
  }

  params.push(safeLimit);
  const rowsRes = await dbClient.query(
    `SELECT c.* FROM cell_correction_requests c
     ${whereSql}
     ORDER BY
       CASE
         WHEN c.status = 'CORRECTED' THEN 0
         WHEN c.status = 'PENDING' AND c.priority = 'URGENT' THEN 1
         WHEN c.status = 'PENDING' AND c.priority = 'HIGH' THEN 2
         WHEN c.status = 'REJECTED' THEN 3
         WHEN c.status = 'PENDING' THEN 4
         ELSE 5
       END,
       c.updated_at DESC
     LIMIT $${params.length}`,
    params
  );

  if (rowsRes.rows.length === 0) return [];
  const ids = rowsRes.rows.map(r => r.id);
  const histRes = await dbClient.query(
    `SELECT * FROM cell_correction_history WHERE correction_id = ANY($1::text[]) ORDER BY created_at ASC`,
    [ids]
  );
  const histMap = {};
  for (const h of histRes.rows) {
    if (!histMap[h.correction_id]) histMap[h.correction_id] = [];
    histMap[h.correction_id].push(mapCellCorrectionHistoryRow(h));
  }
  return rowsRes.rows.map(row => mapCellCorrectionRow(row, histMap[row.id] || []));
}

async function fetchCellCorrectionNotificationsForUser(dbClient, userId, limit = 100) {
  const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 300);
  const res = await dbClient.query(
    `SELECT * FROM cell_correction_notifications
     WHERE user_id = $1 AND is_resolved = FALSE
     ORDER BY is_read ASC, created_at DESC
     LIMIT $2`,
    [userId, safeLimit]
  );
  return res.rows.map(mapCellCorrectionNotificationRow);
}

async function fetchSingleCellCorrection(dbClient, id) {
  const r = await dbClient.query(`SELECT * FROM cell_correction_requests WHERE id = $1 LIMIT 1`, [id]);
  if (r.rows.length === 0) return null;
  const h = await dbClient.query(
    `SELECT * FROM cell_correction_history WHERE correction_id = $1 ORDER BY created_at ASC`,
    [id]
  );
  return mapCellCorrectionRow(r.rows[0], h.rows.map(mapCellCorrectionHistoryRow));
}

function applyCorrectionValueToInspection(insRow, fieldPath, readingIndex, newValueRaw, formCode, clientRecalcMetrics, clientRecalcResult) {
  const formData = { ...parseJsonSafe(insRow.form_data, {}) };
  const readingRows = Array.isArray(parseJsonSafe(insRow.reading_rows, []))
    ? parseJsonSafe(insRow.reading_rows, []).map(r => (r && typeof r === 'object' ? { ...r } : r))
    : [];
  let summaryMetrics = { ...parseJsonSafe(insRow.summary_metrics, {}) };
  let result = insRow.result || 'PASS';
  let qualityName = insRow.quality_name || '';

  const safePath = String(fieldPath || '').trim();
  const strVal = newValueRaw === null || newValueRaw === undefined ? '' : String(newValueRaw);
  const asNum = strVal.trim() !== '' && Number.isFinite(Number(strVal)) ? Number(strVal) : null;

  if (safePath.startsWith('readingRows.')) {
    const parts = safePath.split('.');
    const idx = Number.isInteger(readingIndex) && readingIndex >= 0 ? readingIndex : Number(parts[1]);
    const key = parts.slice(2).join('.');
    if (Number.isInteger(idx) && idx >= 0 && key) {
      while (readingRows.length <= idx) readingRows.push({});
      const existingVal = readingRows[idx][key];
      const shouldBeNum = typeof existingVal === 'number' || (asNum !== null && /weight|wt|gm|kg|count|mr|moisture|twist|ends|picks|width|length|rpm|speed|pct|percent|cv|val|reading|avg|min|max/i.test(key));
      readingRows[idx][key] = shouldBeNum && asNum !== null ? asNum : strVal;
    }
  } else if (safePath.startsWith('formData.')) {
    const key = safePath.slice('formData.'.length);
    if (key) {
      const existingVal = formData[key];
      const shouldBeNum = typeof existingVal === 'number';
      formData[key] = shouldBeNum && asNum !== null ? asNum : strVal;
      if (key === 'quality') {
        qualityName = strVal;
      }
    }
  } else if (safePath === 'result') {
    const up = strVal.trim().toUpperCase();
    if (up === 'PASS' || up === 'WARNING' || up === 'FAIL') {
      result = up;
    }
  } else if (safePath === 'qualityName') {
    qualityName = strVal;
    formData.quality = strVal;
  }

  // Server-authoritative recalculation for FORM-01 summary metrics
  if (String(formCode || insRow.form_code).toUpperCase() === 'FORM-01') {
    const vals = readingRows
      .map(r => Number(r?.morrahWeight))
      .filter(v => Number.isFinite(v) && v > 0);
    if (vals.length > 0) {
      const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
      const min = Math.min(...vals);
      const max = Math.max(...vals);
      const variance = vals.reduce((acc, v) => acc + Math.pow(v - avg, 2), 0) / vals.length;
      const sd = Math.sqrt(variance);
      const cvPercent = avg > 0 ? (sd / avg) * 100 : 0;
      summaryMetrics = {
        ...summaryMetrics,
        sampleCount: vals.length,
        avgMorrahWeightGm: Number(avg.toFixed(2)),
        miMorrahnWeightGm: Number(min.toFixed(2)),
        minMorrahWeightGm: Number(min.toFixed(2)),
        maxMorrahWeightGm: Number(max.toFixed(2)),
        rangeMorrahGm: Number((max - min).toFixed(2)),
        cvPercent: Number(cvPercent.toFixed(2)),
      };
    }
  } else if (clientRecalcMetrics && typeof clientRecalcMetrics === 'object') {
    // Allow sanitized numeric summary updates produced by FORM_REGISTRY calculations for other forms
    const allowedMerged = { ...summaryMetrics };
    for (const [k, v] of Object.entries(clientRecalcMetrics)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        allowedMerged[k] = Number(v.toFixed(4));
      } else if (typeof v === 'string' && v.length <= 60) {
        allowedMerged[k] = v;
      }
    }
    summaryMetrics = allowedMerged;
  }

  if (clientRecalcResult && (clientRecalcResult === 'PASS' || clientRecalcResult === 'WARNING' || clientRecalcResult === 'FAIL') && safePath !== 'result') {
    result = clientRecalcResult;
  }

  return { formData, readingRows, summaryMetrics, result, qualityName };
}

function normalizeInspectionPayload(raw = {}) {
  const inspectionNo = String(raw.inspectionNo || raw.inspection_no || '').trim();
  const rawFormCode = raw.formCode || raw.form_code || raw.formId || raw.form_id || '';
  const formCode = canonicalizeFormCode(rawFormCode) || String(rawFormCode || '').trim().toUpperCase();
  const formId = formCode || String(raw.formId || raw.form_id || '').trim();
  const mappedTable = resolveFormTable(formCode);
  const tableMeta = mappedTable ? FORM_TABLE_DEFAULT_META[mappedTable] : null;
  const formTitle = String(raw.formTitle || raw.form_title || tableMeta?.formTitle || formCode || '').trim();
  const parsedFormData = parseJsonSafe(raw.formData ?? raw.form_data, {});
  const parsedReadingRows = parseJsonSafe(raw.readingRows ?? raw.reading_rows, []);
  const parsedSummaryMetrics = parseJsonSafe(raw.summaryMetrics ?? raw.summary_metrics, {});
  return {
    id: raw.id ? String(raw.id).trim() : `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    inspectionNo,
    formId,
    formCode,
    formTitle,
    departmentId: raw.departmentId || raw.department_id || tableMeta?.departmentId || '',
    departmentName: raw.departmentName || raw.department_name || tableMeta?.departmentName || '',
    sectionId: raw.sectionId || raw.section_id || '',
    shiftId: raw.shiftId || raw.shift_id || 'Shift-A',
    shiftName: raw.shiftName || raw.shift_name || raw.shiftId || raw.shift_id || 'Shift-A',
    qualityId: raw.qualityId || raw.quality_id || '',
    qualityName: raw.qualityName || raw.quality_name || '',
    productSpecId: raw.productSpecId || raw.product_spec_id || '',
    productSpecName: raw.productSpecName || raw.product_spec_name || '',
    machineId: raw.machineId || raw.machine_id || '',
    machineNo: raw.machineNo || raw.machine_no || '',
    loomId: raw.loomId || raw.loom_id || '',
    loomNo: raw.loomNo || raw.loom_no || '',
    godownId: raw.godownId || raw.godown_id || '',
    godownName: raw.godownName || raw.godown_name || '',
    inspectorId: raw.inspectorId || raw.inspector_id || '',
    inspectorName: raw.inspectorName || raw.inspector_name || '',
    inspectionDate: raw.inspectionDate || raw.inspection_date || new Date().toISOString().split('T')[0],
    inspectionTime: raw.inspectionTime || raw.inspection_time || '',
    status: raw.status || 'Draft',
    result: raw.result || 'PASS',
    formData: parsedFormData && typeof parsedFormData === 'object' && !Array.isArray(parsedFormData) ? parsedFormData : {},
    readingRows: Array.isArray(parsedReadingRows) ? parsedReadingRows : [],
    summaryMetrics: parsedSummaryMetrics && typeof parsedSummaryMetrics === 'object' && !Array.isArray(parsedSummaryMetrics) ? parsedSummaryMetrics : {},
    remarks: raw.remarks || '',
    correctionRemarks: raw.correctionRemarks || raw.correction_remarks || '',
    approvalRemarks: raw.approvalRemarks || raw.approval_remarks || '',
    approvedBy: raw.approvedBy || raw.approved_by || null,
    approvedAt: raw.approvedAt || raw.approved_at || null,
    version: Number(raw.version || 1),
    createdBy: raw.createdBy || raw.created_by || raw.inspectorName || raw.inspector_name || '',
    updatedBy: raw.updatedBy || raw.updated_by || raw.inspectorName || raw.inspector_name || '',
  };
}

// 6. Database Schema Auto-Initialization & Self-Healing
async function initDatabase() {
  let client = null;
  try {
    client = await pool.connect();
    isDatabaseConnected = true;
    console.log(`📦 Connected to PostgreSQL database "${DB_NAME}" on host "${DB_HOST}"`);

    // Fast path: if schema DDL already verified during this process lifetime, just verify connectivity
    if (schemaInitialized) {
      await client.query('SELECT 1');
      lastDbError = '';
      return;
    }

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(100) PRIMARY KEY,
        username VARCHAR(100) UNIQUE NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        employee_code VARCHAR(50),
        display_name VARCHAR(150) NOT NULL,
        email VARCHAR(150) UNIQUE NOT NULL,
        role VARCHAR(50) NOT NULL DEFAULT 'SQC Inspector / User',
        department_id VARCHAR(100),
        department_name VARCHAR(150),
        phone VARCHAR(50),
        is_active BOOLEAN DEFAULT TRUE,
        can_edit_entries BOOLEAN DEFAULT FALSE,
        can_delete_entries BOOLEAN DEFAULT FALSE,
        permitted_modules JSONB DEFAULT '[]'::jsonb,
        data_scope VARCHAR(20) NOT NULL DEFAULT 'OWN',
        connection_mode VARCHAR(20) NOT NULL DEFAULT 'ONLINE',
        token_version INT NOT NULL DEFAULT 1,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE users ADD COLUMN IF NOT EXISTS username VARCHAR(100);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS employee_code VARCHAR(50);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name VARCHAR(150);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(150);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(50) DEFAULT 'SQC Inspector / User';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS department_id VARCHAR(100);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS department_name VARCHAR(150);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(50);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS can_edit_entries BOOLEAN DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS can_delete_entries BOOLEAN DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS permitted_modules JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS data_scope VARCHAR(20) DEFAULT 'OWN';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS connection_mode VARCHAR(20) DEFAULT 'ONLINE';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT DEFAULT 1;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;
      CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users (email);

      CREATE TABLE IF NOT EXISTS user_form_permissions (
        user_id VARCHAR(100) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        form_code VARCHAR(50) NOT NULL,
        granted_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        granted_by VARCHAR(100),
        PRIMARY KEY (user_id, form_code)
      );
      CREATE INDEX IF NOT EXISTS idx_user_perms_uid ON user_form_permissions (user_id);
      CREATE INDEX IF NOT EXISTS idx_user_perms_form ON user_form_permissions (form_code);

      CREATE TABLE IF NOT EXISTS departments (
        id VARCHAR(100) PRIMARY KEY,
        code VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(150) NOT NULL,
        description TEXT,
        hod_name VARCHAR(150),
        order_index INT DEFAULT 0,
        status VARCHAR(50) DEFAULT 'Active',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE departments ADD COLUMN IF NOT EXISTS description TEXT;
      ALTER TABLE departments ADD COLUMN IF NOT EXISTS hod_name VARCHAR(150);
      ALTER TABLE departments ADD COLUMN IF NOT EXISTS order_index INT DEFAULT 0;
      ALTER TABLE departments ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'Active';
      ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE departments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS sections (
        id VARCHAR(100) PRIMARY KEY,
        department_id VARCHAR(100),
        department_code VARCHAR(50),
        code VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(150) NOT NULL,
        description TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE sections ADD COLUMN IF NOT EXISTS department_id VARCHAR(100);
      ALTER TABLE sections ADD COLUMN IF NOT EXISTS department_code VARCHAR(50);
      ALTER TABLE sections ADD COLUMN IF NOT EXISTS description TEXT;
      ALTER TABLE sections ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE sections ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS machines (
        id VARCHAR(100) PRIMARY KEY,
        department_id VARCHAR(100),
        department_code VARCHAR(50),
        section_id VARCHAR(100),
        code VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(150) NOT NULL,
        type VARCHAR(100),
        machine_type VARCHAR(100),
        capacity VARCHAR(100),
        speed_standard NUMERIC DEFAULT 0,
        speed_unit VARCHAR(30) DEFAULT 'rpm',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS department_id VARCHAR(100);
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS department_code VARCHAR(50);
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS section_id VARCHAR(100);
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS type VARCHAR(100);
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS machine_type VARCHAR(100);
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS capacity VARCHAR(100);
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS speed_standard NUMERIC DEFAULT 0;
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS speed_unit VARCHAR(30) DEFAULT 'rpm';
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE machines ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS looms (
        id VARCHAR(100) PRIMARY KEY,
        loom_no VARCHAR(50),
        code VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(150) NOT NULL,
        shed VARCHAR(50),
        shed_type VARCHAR(50),
        loom_type VARCHAR(50),
        reed_space VARCHAR(50),
        rpm INT DEFAULT 140,
        standard_rpm INT DEFAULT 140,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS loom_no VARCHAR(50);
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS shed VARCHAR(50);
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS shed_type VARCHAR(50);
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS loom_type VARCHAR(50);
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS reed_space VARCHAR(50);
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS rpm INT DEFAULT 140;
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS standard_rpm INT DEFAULT 140;
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE looms ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS qualities (
        id VARCHAR(100) PRIMARY KEY,
        code VARCHAR(50) UNIQUE NOT NULL,
        name VARCHAR(150) NOT NULL,
        category VARCHAR(50),
        nominal_count NUMERIC(10,2),
        standard_mr NUMERIC(10,2),
        warp_count NUMERIC(10,2),
        weft_count NUMERIC(10,2),
        description TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE qualities ADD COLUMN IF NOT EXISTS category VARCHAR(50);
      ALTER TABLE qualities ADD COLUMN IF NOT EXISTS nominal_count NUMERIC(10,2);
      ALTER TABLE qualities ADD COLUMN IF NOT EXISTS standard_mr NUMERIC(10,2);
      ALTER TABLE qualities ADD COLUMN IF NOT EXISTS warp_count NUMERIC(10,2);
      ALTER TABLE qualities ADD COLUMN IF NOT EXISTS weft_count NUMERIC(10,2);
      ALTER TABLE qualities ADD COLUMN IF NOT EXISTS description TEXT;
      ALTER TABLE qualities ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE qualities ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS quality_standards (
        id VARCHAR(100) PRIMARY KEY,
        standard_code VARCHAR(50),
        form_code VARCHAR(50) NOT NULL,
        department_id VARCHAR(100),
        quality_id VARCHAR(100),
        name VARCHAR(200),
        parameter_name VARCHAR(150),
        parameter VARCHAR(150),
        nominal_value NUMERIC(10,4),
        lower_limit NUMERIC(10,4),
        upper_limit NUMERIC(10,4),
        standard_value NUMERIC(10,4),
        max_value NUMERIC(10,4),
        min_value NUMERIC(10,4),
        tolerance VARCHAR(50),
        tolerance_percentage NUMERIC(6,2),
        unit VARCHAR(50),
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS standard_code VARCHAR(50);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS department_id VARCHAR(100);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS quality_id VARCHAR(100);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS name VARCHAR(200);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS parameter_name VARCHAR(150);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS parameter VARCHAR(150);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS nominal_value NUMERIC(10,4);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS lower_limit NUMERIC(10,4);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS upper_limit NUMERIC(10,4);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS standard_value NUMERIC(10,4);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS tolerance VARCHAR(50);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS unit VARCHAR(50);
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;
      ALTER TABLE quality_standards ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS inspections (
        id VARCHAR(100) PRIMARY KEY,
        inspection_no VARCHAR(100) UNIQUE NOT NULL,
        form_id VARCHAR(50) NOT NULL,
        form_code VARCHAR(30) NOT NULL,
        form_title VARCHAR(255) NOT NULL,
        department_id VARCHAR(100),
        department_name VARCHAR(150),
        section_id VARCHAR(100),
        shift_id VARCHAR(50),
        shift_name VARCHAR(100),
        quality_id VARCHAR(100),
        quality_name VARCHAR(150),
        product_spec_id VARCHAR(100),
        product_spec_name VARCHAR(150),
        machine_id VARCHAR(100),
        machine_no VARCHAR(100),
        loom_id VARCHAR(100),
        loom_no VARCHAR(100),
        godown_id VARCHAR(100),
        godown_name VARCHAR(150),
        inspector_id VARCHAR(100),
        inspector_name VARCHAR(150),
        inspection_date VARCHAR(30),
        inspection_time VARCHAR(30),
        status VARCHAR(50) DEFAULT 'Draft',
        result VARCHAR(30) DEFAULT 'PASS',
        form_data JSONB DEFAULT '{}'::jsonb,
        reading_rows JSONB DEFAULT '[]'::jsonb,
        summary_metrics JSONB DEFAULT '{}'::jsonb,
        remarks TEXT,
        correction_remarks TEXT,
        approval_remarks TEXT,
        approved_by VARCHAR(150),
        approved_at TIMESTAMP WITH TIME ZONE,
        version INT DEFAULT 1,
        created_by VARCHAR(150),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_by VARCHAR(150),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS form_id VARCHAR(50);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS form_code VARCHAR(30);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS form_title VARCHAR(255);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS department_id VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS department_name VARCHAR(150);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS section_id VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS shift_id VARCHAR(50);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS shift_name VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS quality_id VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS quality_name VARCHAR(150);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS product_spec_id VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS product_spec_name VARCHAR(150);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS machine_id VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS machine_no VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS loom_id VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS loom_no VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS godown_id VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS godown_name VARCHAR(150);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS inspector_id VARCHAR(100);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS inspector_name VARCHAR(150);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS inspection_date VARCHAR(30);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS inspection_time VARCHAR(30);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS status VARCHAR(50) DEFAULT 'Draft';
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS result VARCHAR(30) DEFAULT 'PASS';
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS form_data JSONB DEFAULT '{}'::jsonb;
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS reading_rows JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS summary_metrics JSONB DEFAULT '{}'::jsonb;
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS remarks TEXT;
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS correction_remarks TEXT;
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS approval_remarks TEXT;
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS approved_by VARCHAR(150);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP WITH TIME ZONE;
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS version INT DEFAULT 1;
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS created_by VARCHAR(150);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS updated_by VARCHAR(150);
      ALTER TABLE inspections ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      CREATE TABLE IF NOT EXISTS audit_logs (
        id VARCHAR(100) PRIMARY KEY,
        entity_type VARCHAR(50) NOT NULL,
        entity_id VARCHAR(100) NOT NULL,
        action VARCHAR(50) NOT NULL,
        performed_by_id VARCHAR(100),
        performed_by_name VARCHAR(150),
        timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        details JSONB DEFAULT '{}'::jsonb
      );

      CREATE TABLE IF NOT EXISTS system_settings (
        key VARCHAR(100) PRIMARY KEY,
        value JSONB DEFAULT '{}'::jsonb,
        updated_by VARCHAR(150),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS report_remarks (
        id VARCHAR(100) PRIMARY KEY,
        form_code VARCHAR(50) NOT NULL DEFAULT 'ALL',
        form_title VARCHAR(255) DEFAULT '',
        from_date VARCHAR(30) DEFAULT '',
        to_date VARCHAR(30) DEFAULT '',
        remark_text TEXT NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'OPEN',
        created_by_id VARCHAR(100) NOT NULL,
        created_by_name VARCHAR(150) NOT NULL,
        created_by_role VARCHAR(80) DEFAULT '',
        last_activity_by_id VARCHAR(100) DEFAULT '',
        last_activity_by_name VARCHAR(150) DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        closed_by_id VARCHAR(100),
        closed_by_name VARCHAR(150),
        closed_at TIMESTAMP WITH TIME ZONE
      );
      CREATE INDEX IF NOT EXISTS idx_report_remarks_status ON report_remarks (status);
      CREATE INDEX IF NOT EXISTS idx_report_remarks_form ON report_remarks (form_code);
      CREATE INDEX IF NOT EXISTS idx_report_remarks_updated ON report_remarks (updated_at DESC);

      CREATE TABLE IF NOT EXISTS report_remark_responses (
        id VARCHAR(100) PRIMARY KEY,
        remark_id VARCHAR(100) NOT NULL REFERENCES report_remarks(id) ON DELETE CASCADE,
        user_id VARCHAR(100) NOT NULL,
        user_name VARCHAR(150) NOT NULL,
        user_role VARCHAR(80) DEFAULT '',
        response_text TEXT NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_report_remark_responses_remark ON report_remark_responses (remark_id);
      CREATE INDEX IF NOT EXISTS idx_report_remark_responses_created ON report_remark_responses (created_at ASC);

      CREATE TABLE IF NOT EXISTS cell_correction_requests (
        id VARCHAR(100) PRIMARY KEY,
        correction_code VARCHAR(60) UNIQUE NOT NULL,
        record_id VARCHAR(100) NOT NULL,
        inspection_no VARCHAR(100) DEFAULT '',
        form_code VARCHAR(50) NOT NULL,
        form_title VARCHAR(255) DEFAULT '',
        report_date VARCHAR(30) DEFAULT '',
        shift_id VARCHAR(80) DEFAULT '',
        shift_name VARCHAR(120) DEFAULT '',
        batch_no VARCHAR(80) DEFAULT '',
        selector_name VARCHAR(150) DEFAULT '',
        field_id VARCHAR(120) NOT NULL,
        field_path VARCHAR(180) NOT NULL,
        reading_index INT,
        column_label VARCHAR(150) NOT NULL,
        original_value TEXT DEFAULT '',
        suggested_value TEXT DEFAULT '',
        corrected_value TEXT,
        hod_remarks TEXT NOT NULL,
        user_reply TEXT DEFAULT '',
        priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
        status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
        is_editable BOOLEAN NOT NULL DEFAULT TRUE,
        requested_by_id VARCHAR(100) NOT NULL,
        requested_by_name VARCHAR(150) NOT NULL,
        requested_by_role VARCHAR(80) DEFAULT '',
        assigned_to_id VARCHAR(100) DEFAULT '',
        assigned_to_name VARCHAR(150) DEFAULT '',
        resolved_by_id VARCHAR(100),
        resolved_by_name VARCHAR(150),
        resolved_at TIMESTAMP WITH TIME ZONE,
        corrected_at TIMESTAMP WITH TIME ZONE,
        reopened_count INT NOT NULL DEFAULT 0,
        due_at TIMESTAMP WITH TIME ZONE DEFAULT (CURRENT_TIMESTAMP + INTERVAL '24 hours'),
        duplicate_key VARCHAR(220) DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_cell_corr_record ON cell_correction_requests (record_id);
      CREATE INDEX IF NOT EXISTS idx_cell_corr_form_date ON cell_correction_requests (form_code, report_date);
      CREATE INDEX IF NOT EXISTS idx_cell_corr_status ON cell_correction_requests (status);
      CREATE INDEX IF NOT EXISTS idx_cell_corr_assigned ON cell_correction_requests (assigned_to_id);
      CREATE INDEX IF NOT EXISTS idx_cell_corr_updated ON cell_correction_requests (updated_at DESC);

      CREATE TABLE IF NOT EXISTS cell_correction_history (
        id VARCHAR(100) PRIMARY KEY,
        correction_id VARCHAR(100) NOT NULL REFERENCES cell_correction_requests(id) ON DELETE CASCADE,
        action VARCHAR(40) NOT NULL,
        actor_id VARCHAR(100) NOT NULL,
        actor_name VARCHAR(150) NOT NULL,
        actor_role VARCHAR(80) DEFAULT '',
        previous_value TEXT,
        new_value TEXT,
        message TEXT DEFAULT '',
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_cell_corr_hist_corr ON cell_correction_history (correction_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS cell_correction_notifications (
        id VARCHAR(100) PRIMARY KEY,
        correction_id VARCHAR(100) NOT NULL REFERENCES cell_correction_requests(id) ON DELETE CASCADE,
        user_id VARCHAR(100) NOT NULL,
        title VARCHAR(200) NOT NULL,
        message TEXT NOT NULL,
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
        read_at TIMESTAMP WITH TIME ZONE
      );
      CREATE INDEX IF NOT EXISTS idx_cell_corr_notif_user ON cell_correction_notifications (user_id, is_resolved, is_read);
    `);

    // Load persisted Maintenance Mode setting from PostgreSQL
    await client.query(`
      INSERT INTO system_settings (key, value, updated_by)
      VALUES (
        'maintenance_mode',
        '{"enabled": false, "message": "Server is under maintenance. We will be back shortly.", "activatedBy": null, "activatedAt": null}'::jsonb,
        'SYSTEM'
      )
      ON CONFLICT (key) DO NOTHING;
    `);
    const maintRes = await client.query(`SELECT value FROM system_settings WHERE key = 'maintenance_mode' LIMIT 1`);
    if (maintRes.rows[0]?.value) {
      const val = parseJsonSafe(maintRes.rows[0].value, {});
      maintenanceState = {
        enabled: !!val.enabled,
        message: val.message || 'Server is under maintenance. We will be back shortly.',
        activatedBy: val.activatedBy || null,
        activatedAt: val.activatedAt || null,
      };
    }

    // Bootstrap initial Administrator ONLY when the users table is completely empty (COUNT(*) === 0)
    // so deleted, renamed, or replaced accounts never reappear after restart.
    const userCountRes = await client.query(`SELECT COUNT(*) AS cnt FROM users`);
    const totalUsers = Number(userCountRes.rows[0]?.cnt || 0);
    const allModulesJson = JSON.stringify(ALL_MODULES);
    if (totalUsers === 0) {
      const adminHash = 'bjcl_sqc_salt_2026:5d5a621bd54309c980763fcb42e09fd15c0ad7b82994b1ff985b30475b42c2fc';
      await client.query(`
        INSERT INTO users (id, username, password_hash, employee_code, display_name, email, role, department_name, is_active, can_edit_entries, can_delete_entries, permitted_modules, data_scope, token_version)
        VALUES ('usr-admin-01', 'admin', $1, 'EMP-001', 'System Administrator', 'admin@ballyjute.com', 'Admin', 'Administration', TRUE, TRUE, TRUE, $2::jsonb, 'ALL', 1)
        ON CONFLICT DO NOTHING
      `, [adminHash, allModulesJson]);
      console.log('✅ Initial Administrator account created (empty database bootstrap): admin');
    }

    // Migrate any legacy elevated accounts cleanly: 'admin' becomes 'Admin', all other legacy elevated accounts are downgraded to standard user with zero modules & OWN scope
    const legacyMigrated = await client.query(`
      UPDATE users
      SET role = CASE WHEN LOWER(username) = 'admin' THEN 'Admin' ELSE 'SQC Inspector / User' END,
          data_scope = CASE WHEN LOWER(username) = 'admin' THEN 'ALL' ELSE 'OWN' END,
          permitted_modules = CASE WHEN LOWER(username) = 'admin' THEN $1::jsonb ELSE '[]'::jsonb END,
          can_edit_entries = CASE WHEN LOWER(username) = 'admin' THEN TRUE ELSE FALSE END,
          can_delete_entries = CASE WHEN LOWER(username) = 'admin' THEN TRUE ELSE FALSE END,
          token_version = COALESCE(token_version, 1) + 1
      WHERE LOWER(REPLACE(COALESCE(role, ''), ' ', '')) = 'superadmin'
      RETURNING id, username, email, role
    `, [allModulesJson]);

    if (legacyMigrated.rows.length > 0) {
      console.log('🔒 Migrated legacy elevated role assignments:', legacyMigrated.rows.map(r => `${r.username} -> ${r.role}`).join(', '));
      for (const mig of legacyMigrated.rows) {
        if (!isAdminRole(mig.role)) {
          await client.query(`DELETE FROM user_form_permissions WHERE user_id = $1`, [mig.id]);
        }
        await client.query(
          `INSERT INTO audit_logs (id, entity_type, entity_id, action, performed_by_id, performed_by_name, details)
           VALUES ($1, 'USER', $2, 'ROLE_MIGRATION', 'SYSTEM', 'Security Migration', $3)`,
          [
            `log-mig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            mig.id,
            JSON.stringify({ username: mig.username, email: mig.email, migratedRole: mig.role }),
          ]
        );
      }
    }

    // Normalize existing Admin accounts and sanitize non-Admin data scopes & module lists
    await client.query(`
      UPDATE users
      SET permitted_modules = $1::jsonb,
          data_scope = 'ALL',
          can_edit_entries = TRUE,
          can_delete_entries = TRUE
      WHERE role = 'Admin'
    `, [allModulesJson]);

    await client.query(`
      UPDATE users
      SET data_scope = 'OWN'
      WHERE role <> 'Admin' AND (data_scope IS NULL OR data_scope NOT IN ('OWN', 'DEPARTMENT', 'ALL'))
    `);

    await client.query(`
      UPDATE users
      SET connection_mode = 'ONLINE'
      WHERE connection_mode IS NULL OR connection_mode NOT IN ('ONLINE', 'OFFLINE')
    `);

    // One-time non-destructive backfill: grant REPORTS_2 to existing users who already have REPORTS
    const migRep2Res = await client.query(`SELECT 1 FROM system_settings WHERE key = 'migrated_reports_2_perm' LIMIT 1`);
    if (migRep2Res.rows.length === 0) {
      await client.query(`
        UPDATE users
        SET permitted_modules = COALESCE(permitted_modules, '[]'::jsonb) || '["REPORTS_2"]'::jsonb,
            updated_at = NOW()
        WHERE role <> 'Admin'
          AND COALESCE(permitted_modules, '[]'::jsonb) ? 'REPORTS'
          AND NOT (COALESCE(permitted_modules, '[]'::jsonb) ? 'REPORTS_2')
      `);
      await client.query(`
        INSERT INTO system_settings (key, value, updated_by, updated_at)
        VALUES ('migrated_reports_2_perm', '{"migrated": true}'::jsonb, 'SYSTEM', NOW())
        ON CONFLICT (key) DO NOTHING
      `);
    }

    // Create / upgrade all individual form tables (deduplicated)
    const seenFormTables = new Set();
    for (const [fCode, tblName] of Object.entries(FORM_TABLE_MAP)) {
      if (seenFormTables.has(tblName)) continue;
      seenFormTables.add(tblName);
      const defaultMeta = FORM_TABLE_DEFAULT_META[tblName];
      const defaultCode = defaultMeta?.formCode || fCode;
      await client.query(`
        CREATE TABLE IF NOT EXISTS ${tblName} (
          id VARCHAR(100) PRIMARY KEY,
          inspection_no VARCHAR(100) UNIQUE NOT NULL,
          form_code VARCHAR(30) DEFAULT '${defaultCode}',
          department_id VARCHAR(100),
          department_name VARCHAR(150),
          section_id VARCHAR(100),
          shift_id VARCHAR(50),
          shift_name VARCHAR(100),
          quality_id VARCHAR(100),
          quality_name VARCHAR(150),
          product_spec_id VARCHAR(100),
          product_spec_name VARCHAR(150),
          machine_id VARCHAR(100),
          machine_no VARCHAR(100),
          loom_id VARCHAR(100),
          loom_no VARCHAR(100),
          godown_id VARCHAR(100),
          godown_name VARCHAR(150),
          inspector_id VARCHAR(100),
          inspector_name VARCHAR(150),
          inspection_date VARCHAR(30),
          inspection_time VARCHAR(30),
          status VARCHAR(50) DEFAULT 'Draft',
          result VARCHAR(30) DEFAULT 'PASS',
          form_data JSONB DEFAULT '{}'::jsonb,
          reading_rows JSONB DEFAULT '[]'::jsonb,
          summary_metrics JSONB DEFAULT '{}'::jsonb,
          remarks TEXT,
          correction_remarks TEXT,
          approval_remarks TEXT,
          approved_by VARCHAR(150),
          approved_at TIMESTAMP WITH TIME ZONE,
          version INT DEFAULT 1,
          created_by VARCHAR(150),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_by VARCHAR(150),
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
        );
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS product_spec_id VARCHAR(100);
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS product_spec_name VARCHAR(150);
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS machine_id VARCHAR(100);
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS loom_id VARCHAR(100);
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS godown_id VARCHAR(100);
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS godown_name VARCHAR(150);
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS correction_remarks TEXT;
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS created_by VARCHAR(150);
        ALTER TABLE ${tblName} ADD COLUMN IF NOT EXISTS updated_by VARCHAR(150);
        CREATE INDEX IF NOT EXISTS idx_${tblName}_no ON ${tblName} (inspection_no);
        CREATE INDEX IF NOT EXISTS idx_${tblName}_date ON ${tblName} (inspection_date);
      `);
    }

    // Backfill any rows present directly in dedicated form_* tables (or missing from inspections)
    try {
      await syncAllFormTablesToInspections(client, { force: true });
    } catch (syncErr) {
      console.warn('Initial form table -> inspections sync notice:', syncErr.message);
    }

    // Also migrate any historical rows saved as FORM-38 / FORM-05B / FORM-37 / FORM-09B into canonical codes inside inspections
    try {
      await client.query(`UPDATE inspections SET form_code = 'FORM-05 A', form_id = 'FORM-05 A' WHERE UPPER(TRIM(form_code)) IN ('FORM-05', 'FORM-5', 'FORM-05A', 'FORM-5A')`);
      await client.query(`UPDATE inspections SET form_code = 'FORM-05 B', form_id = 'FORM-05 B' WHERE UPPER(TRIM(form_code)) IN ('FORM-38', 'FORM-05B', 'FORM-5B')`);
      await client.query(`UPDATE inspections SET form_code = 'FORM-09 A', form_id = 'FORM-09 A' WHERE UPPER(TRIM(form_code)) IN ('FORM-09', 'FORM-9', 'FORM-09A', 'FORM-9A')`);
      await client.query(`UPDATE inspections SET form_code = 'FORM-09 B', form_id = 'FORM-09 B' WHERE UPPER(TRIM(form_code)) IN ('FORM-37', 'FORM-09B', 'FORM-9B')`);
      // Copy any FORM-05 B rows that were previously placed inside form_05_drawing_1 into form_05b_oil_in_emulsion
      await client.query(`
        INSERT INTO form_05b_oil_in_emulsion (
          id, inspection_no, form_code, department_id, department_name, section_id,
          shift_id, shift_name, quality_id, quality_name, product_spec_id, product_spec_name,
          machine_id, machine_no, loom_id, loom_no, godown_id, godown_name,
          inspector_id, inspector_name, inspection_date, inspection_time, status, result,
          form_data, reading_rows, summary_metrics, remarks, correction_remarks,
          approval_remarks, approved_by, approved_at, version, created_by, created_at, updated_by, updated_at
        )
        SELECT
          id, inspection_no, 'FORM-05 B', department_id, department_name, section_id,
          shift_id, shift_name, quality_id, quality_name, product_spec_id, product_spec_name,
          machine_id, machine_no, loom_id, loom_no, godown_id, godown_name,
          inspector_id, inspector_name, inspection_date, inspection_time, status, result,
          form_data, reading_rows, summary_metrics, remarks, correction_remarks,
          approval_remarks, approved_by, approved_at, version, created_by, created_at, updated_by, updated_at
        FROM inspections
        WHERE UPPER(TRIM(form_code)) = 'FORM-05 B'
        ON CONFLICT (inspection_no) DO NOTHING
      `);
    } catch (migErr) {
      console.warn('Form code canonicalization migration notice:', migErr.message);
    }

    schemaInitialized = true;
    lastDbError = '';
    console.log(`✅ SQC database tables and all ${seenFormTables.size} dedicated form tables verified & synced successfully.`);
  } catch (err) {
    isDatabaseConnected = false;
    lastDbError = err.message || 'Failed to connect to PostgreSQL.';
    console.error('❌ PostgreSQL Connection Error:', lastDbError);
  } finally {
    if (client) {
      try {
        client.release();
      } catch (_) {}
    }
  }
}

async function initDatabaseOnce(force = false) {
  if (initPromise) return initPromise;
  const now = Date.now();
  if (!force && !isDatabaseConnected && lastInitAttemptAt > 0 && now - lastInitAttemptAt < INIT_RETRY_COOLDOWN_MS) {
    return;
  }
  lastInitAttemptAt = now;
  initPromise = initDatabase().finally(() => {
    initPromise = null;
  });
  return initPromise;
}

async function ensureDatabase(res) {
  if (!isDatabaseConnected) {
    await initDatabaseOnce();
  }
  if (!isDatabaseConnected) {
    if (res) {
      res.status(503).json({
        success: false,
        dbUnavailable: true,
        message: `PostgreSQL database is unavailable: ${lastDbError}`,
      });
    }
    return false;
  }
  return true;
}

async function ensureDatabaseMiddleware(req, res, next) {
  if (!(await ensureDatabase(res))) return;
  next();
}

initDatabaseOnce();

// 7. Authentication & Authorization Middleware (Live PostgreSQL + Fail-Closed RBAC + Signed Tokens)
async function resolveUserFromToken(token) {
  const decoded = verifySignedToken(token);
  if (!decoded || !decoded.userId) return null;

  if (!isDatabaseConnected) {
    await initDatabaseOnce();
    if (!isDatabaseConnected) return null;
  }

  try {
    const userRes = await pool.query(
      `SELECT * FROM users WHERE id = $1 LIMIT 1`,
      [decoded.userId]
    );
    if (userRes.rows.length === 0) return null;
    const row = userRes.rows[0];
    if (!row.is_active) return null;
    if (Number(row.token_version || 1) !== Number(decoded.tokenVersion || 1)) {
      return null;
    }

    const role = isAdminRole(row.role) ? 'Admin' : sanitizeRole(row.role);
    let permittedForms = ['*'];
    if (!isAdminRole(role)) {
      const permRes = await pool.query(
        `SELECT form_code FROM user_form_permissions WHERE user_id = $1`,
        [row.id]
      );
      permittedForms = permRes.rows.map(r => r.form_code);
    }

    return {
      ...row,
      role,
      permittedModules: sanitizeModules(parseJsonSafe(row.permitted_modules, []), role),
      permittedForms,
      dataScope: sanitizeDataScope(row.data_scope, role),
      connectionMode: sanitizeConnectionMode(row.connection_mode, 'ONLINE'),
      serverUrl: getConnectionModeUrl(row.connection_mode),
    };
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message || 'PostgreSQL connection lost.';
    }
    return null;
  }
}

async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ success: false, message: 'Authentication required. Please log in.' });
  }

  if (!(await ensureDatabase(res))) return;

  const user = await resolveUserFromToken(token);
  if (!user) {
    if (!isDatabaseConnected) {
      return res.status(503).json({
        success: false,
        dbUnavailable: true,
        message: `PostgreSQL database is unavailable: ${lastDbError}`,
      });
    }
    return res.status(401).json({ success: false, message: 'Invalid, expired, or revoked authentication session.' });
  }
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || !isAdminRole(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Only Administrators can perform this action.',
    });
  }
  next();
}

function requireModule(moduleCode) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (hasModuleAccess(req.user, moduleCode)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: `Access Denied: You do not have permission for the ${moduleCode} module.`,
    });
  };
}

function requireAnyModule(moduleCodes) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (hasAnyModuleAccess(req.user, moduleCodes)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: 'Access Denied: You have no assigned module permissions for this resource.',
    });
  };
}

// Enforce Maintenance Mode globally on all protected /api/* routes for non-Admin users
app.use('/api', async (req, res, next) => {
  const openPaths = ['/health', '/maintenance/status', '/auth/login'];
  if (!maintenanceState.enabled || openPaths.includes(req.path)) {
    return next();
  }

  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  const user = token ? await resolveUserFromToken(token) : null;

  if (user && isAdminRole(user.role)) {
    req.user = user;
    return next();
  }

  return res.status(503).json({
    success: false,
    maintenanceMode: true,
    message: maintenanceState.message || 'Server is under maintenance. We will be back shortly.',
  });
});

async function verifyFormPermission(userId, userRole, formCode, preloadedForms = null) {
  if (isAdminRole(userRole)) return true;
  const aliases = expandFormCodeAliases(formCode);
  if (Array.isArray(preloadedForms)) {
    if (preloadedForms.includes('*')) return true;
    const set = new Set(preloadedForms.map(f => String(f || '').trim().toUpperCase()));
    return aliases.some(a => set.has(a));
  }
  if (!isDatabaseConnected) return false;
  const permRes = await pool.query(
    `SELECT 1 FROM user_form_permissions WHERE user_id = $1 AND form_code = ANY($2::text[]) LIMIT 1`,
    [userId, aliases]
  );
  return permRes.rows.length > 0;
}

function expandAllPermittedAliases(permittedForms = []) {
  const set = new Set();
  for (const fc of permittedForms) {
    for (const alias of expandFormCodeAliases(fc)) {
      set.add(alias);
    }
  }
  return Array.from(set);
}

function canAccessInspectionRow(user, row) {
  if (!user || !user.is_active) return false;
  if (isAdminRole(user.role)) return true;
  if (!hasAnyModuleAccess(user, ['INSPECTIONS', 'APPROVALS', 'DASHBOARD', 'REPORTS', 'REPORTS_2'])) return false;

  const scope = sanitizeDataScope(user.dataScope || user.data_scope, user.role);
  let scopeOk = false;
  if (scope === 'ALL') {
    scopeOk = true;
  } else if (scope === 'DEPARTMENT') {
    const isOwner = row.inspector_id === user.id;
    const sameDeptId = Boolean(user.department_id) && row.department_id === user.department_id;
    const sameDeptName =
      Boolean(user.department_name) &&
      String(row.department_name || '').trim().toLowerCase() === String(user.department_name).trim().toLowerCase();
    scopeOk = isOwner || sameDeptId || sameDeptName;
  } else {
    scopeOk = row.inspector_id === user.id;
  }
  if (!scopeOk) return false;

  // If user does not have Approvals module, enforce explicit form permission on inspection rows
  if (!hasModuleAccess(user, 'APPROVALS')) {
    const allowedAliases = expandAllPermittedAliases(user.permittedForms || []);
    return allowedAliases.includes(String(row.form_code || '').trim().toUpperCase());
  }
  return true;
}

function buildInspectionScopeWhere(user, params) {
  if (isAdminRole(user.role)) return '';
  let clause = '';
  const scope = sanitizeDataScope(user.dataScope || user.data_scope, user.role);
  if (scope === 'DEPARTMENT') {
    params.push(user.id);
    const uidIdx = params.length;
    params.push(user.department_id || '');
    const didIdx = params.length;
    params.push(user.department_name || '');
    const dnameIdx = params.length;
    clause += ` AND (inspector_id = $${uidIdx} OR ($${didIdx} <> '' AND department_id = $${didIdx}) OR ($${dnameIdx} <> '' AND LOWER(COALESCE(department_name, '')) = LOWER($${dnameIdx})))`;
  } else if (scope === 'OWN') {
    params.push(user.id);
    clause += ` AND inspector_id = $${params.length}`;
  }

  if (!hasModuleAccess(user, 'APPROVALS')) {
    const aliases = expandAllPermittedAliases(user.permittedForms || []);
    if (aliases.length === 0) {
      clause += ` AND 1=0`;
    } else {
      params.push(aliases);
      clause += ` AND UPPER(form_code) = ANY($${params.length}::text[])`;
    }
  }

  return clause;
}

async function logAuditEvent(dbClient, { entityType, entityId, action, user, details }) {
  if (!isDatabaseConnected && dbClient === pool) return;
  try {
    await dbClient.query(
      `INSERT INTO audit_logs (id, entity_type, entity_id, action, performed_by_id, performed_by_name, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        entityType,
        String(entityId || 'SYSTEM'),
        action,
        user?.id || 'SYSTEM',
        user?.display_name || user?.displayName || user?.username || 'System',
        JSON.stringify(details || {}),
      ]
    );
  } catch (e) {
    console.warn('Audit log write notice:', e.message);
  }
}

// 8. Core Helpers: Sync Dedicated form_* Tables <-> `inspections` & Safe Sequence Generation
let lastFormTableSyncAt = 0;
const FORM_TABLE_SYNC_COOLDOWN_MS = 3000;

async function syncFormTableToInspections(dbClient, tblName) {
  if (!tblName || !UNIQUE_FORM_TABLES.includes(tblName)) return 0;
  const meta = FORM_TABLE_DEFAULT_META[tblName] || {
    formCode: '',
    formTitle: tblName,
    departmentId: '',
    departmentName: '',
  };

  // Fetch only rows in the dedicated table that are missing from `inspections`
  const missingRes = await dbClient.query(`
    SELECT t.*
    FROM ${tblName} t
    WHERE t.inspection_no IS NOT NULL
      AND TRIM(t.inspection_no) <> ''
      AND NOT EXISTS (
        SELECT 1 FROM inspections i WHERE i.inspection_no = t.inspection_no
      )
    LIMIT 500
  `);
  if (missingRes.rows.length === 0) return 0;

  let synced = 0;
  for (const r of missingRes.rows) {
    const formCode = canonicalizeFormCode(r.form_code || meta.formCode) || meta.formCode;
    const formTitle = meta.formTitle || formCode;
    let candidateId = r.id ? String(r.id).trim() : `rec-sync-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    // Ensure no primary-key collision with an existing row in `inspections`
    const idCheck = await dbClient.query(`SELECT inspection_no FROM inspections WHERE id = $1 LIMIT 1`, [candidateId]);
    if (idCheck.rows.length > 0 && idCheck.rows[0].inspection_no !== r.inspection_no) {
      candidateId = `rec-sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }

    const formData = parseJsonSafe(r.form_data, {});
    const readingRows = parseJsonSafe(r.reading_rows, []);
    const summaryMetrics = parseJsonSafe(r.summary_metrics, {});

    await dbClient.query(
      `INSERT INTO inspections (
        id, inspection_no, form_id, form_code, form_title,
        department_id, department_name, section_id, shift_id, shift_name,
        quality_id, quality_name, product_spec_id, product_spec_name,
        machine_id, machine_no, loom_id, loom_no, godown_id, godown_name,
        inspector_id, inspector_name, inspection_date, inspection_time,
        status, result, form_data, reading_rows, summary_metrics,
        remarks, correction_remarks, approval_remarks, approved_by, approved_at,
        version, created_by, created_at, updated_by, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10,
        $11, $12, $13, $14,
        $15, $16, $17, $18, $19, $20,
        $21, $22, $23, $24,
        $25, $26, $27, $28, $29,
        $30, $31, $32, $33, $34,
        $35, $36, COALESCE($37, NOW()), $38, COALESCE($39, NOW())
      )
      ON CONFLICT (inspection_no) DO NOTHING`,
      [
        candidateId,
        r.inspection_no,
        formCode,
        formCode,
        formTitle,
        r.department_id || meta.departmentId || '',
        r.department_name || meta.departmentName || '',
        r.section_id || '',
        r.shift_id || 'Shift-A',
        r.shift_name || r.shift_id || 'Shift-A',
        r.quality_id || '',
        r.quality_name || '',
        r.product_spec_id || '',
        r.product_spec_name || '',
        r.machine_id || '',
        r.machine_no || '',
        r.loom_id || '',
        r.loom_no || '',
        r.godown_id || '',
        r.godown_name || '',
        r.inspector_id || '',
        r.inspector_name || '',
        r.inspection_date || new Date().toISOString().split('T')[0],
        r.inspection_time || '',
        r.status || 'Draft',
        r.result || 'PASS',
        JSON.stringify(formData && typeof formData === 'object' && !Array.isArray(formData) ? formData : {}),
        JSON.stringify(Array.isArray(readingRows) ? readingRows : []),
        JSON.stringify(summaryMetrics && typeof summaryMetrics === 'object' && !Array.isArray(summaryMetrics) ? summaryMetrics : {}),
        r.remarks || '',
        r.correction_remarks || '',
        r.approval_remarks || '',
        r.approved_by || null,
        r.approved_at || null,
        Number(r.version || 1),
        r.created_by || r.inspector_name || '',
        r.created_at || null,
        r.updated_by || r.inspector_name || '',
        r.updated_at || null,
      ]
    );
    synced++;
  }
  return synced;
}

async function syncAllFormTablesToInspections(dbClient, options = {}) {
  const now = Date.now();
  if (!options.force && now - lastFormTableSyncAt < FORM_TABLE_SYNC_COOLDOWN_MS) {
    return 0;
  }
  lastFormTableSyncAt = now;
  let totalSynced = 0;
  for (const tblName of UNIQUE_FORM_TABLES) {
    try {
      totalSynced += await syncFormTableToInspections(dbClient, tblName);
    } catch (err) {
      console.warn(`Form table sync notice (${tblName}):`, err.message);
    }
  }
  return totalSynced;
}

async function generateNextInspectionNo(dbClient, formCode, preferredPrefix = '') {
  const canonical = canonicalizeFormCode(formCode) || String(formCode || 'FORM-01').trim().toUpperCase();
  let prefix = String(preferredPrefix || '').trim();
  if (!prefix) {
    try {
      const sRes = await dbClient.query(`SELECT value FROM system_settings WHERE key = 'app_settings' LIMIT 1`);
      const parsed = sRes.rows[0]?.value ? parseJsonSafe(sRes.rows[0].value, null) : null;
      prefix = parsed?.inspectionPrefix || 'SQC/2026-27/';
    } catch (_) {
      prefix = 'SQC/2026-27/';
    }
  }
  const targetPrefix = `${prefix}${canonical}/`;
  const likePattern = `${targetPrefix}%`;
  let maxSeq = 0;

  const checkRes = await dbClient.query(
    `SELECT inspection_no FROM inspections WHERE inspection_no LIKE $1`,
    [likePattern]
  );
  for (const row of checkRes.rows) {
    const m = String(row.inspection_no || '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
    }
  }

  const formTable = resolveFormTable(canonical);
  if (formTable && UNIQUE_FORM_TABLES.includes(formTable)) {
    const tRes = await dbClient.query(
      `SELECT inspection_no FROM ${formTable} WHERE inspection_no LIKE $1`,
      [likePattern]
    );
    for (const row of tRes.rows) {
      const m = String(row.inspection_no || '').match(/(\d+)$/);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!Number.isNaN(n) && n > maxSeq) maxSeq = n;
      }
    }
  }

  return `${targetPrefix}${String(maxSeq + 1).padStart(6, '0')}`;
}

// Core Helper: Upsert Inspection into BOTH `inspections` AND dedicated `form_*` table
async function upsertInspectionAndFormTable(client, rawIns) {
  const ins = normalizeInspectionPayload(rawIns);

  // Prevent PK (`id`) collision when `inspection_no` matches an existing record or `id` belongs to a different record
  const byNo = await client.query(`SELECT id FROM inspections WHERE inspection_no = $1 LIMIT 1`, [ins.inspectionNo]);
  if (byNo.rows.length > 0) {
    ins.id = byNo.rows[0].id;
  } else {
    const byId = await client.query(`SELECT inspection_no FROM inspections WHERE id = $1 LIMIT 1`, [ins.id]);
    if (byId.rows.length > 0 && byId.rows[0].inspection_no !== ins.inspectionNo) {
      ins.id = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
  }

  const mainQuery = `
    INSERT INTO inspections (
      id, inspection_no, form_id, form_code, form_title,
      department_id, department_name, section_id, shift_id, shift_name,
      quality_id, quality_name, product_spec_id, product_spec_name,
      machine_id, machine_no, loom_id, loom_no, godown_id, godown_name,
      inspector_id, inspector_name, inspection_date, inspection_time,
      status, result, form_data, reading_rows, summary_metrics,
      remarks, correction_remarks, approval_remarks, approved_by, approved_at,
      version, created_by, updated_by, updated_at
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
      $11, $12, $13, $14, $15, $16, $17, $18, $19, $20,
      $21, $22, $23, $24, $25, $26, $27, $28, $29,
      $30, $31, $32, $33, $34, $35, $36, $37, NOW()
    )
    ON CONFLICT (inspection_no) DO UPDATE SET
      form_id = EXCLUDED.form_id,
      form_code = EXCLUDED.form_code,
      form_title = EXCLUDED.form_title,
      department_id = EXCLUDED.department_id,
      department_name = EXCLUDED.department_name,
      section_id = EXCLUDED.section_id,
      shift_id = EXCLUDED.shift_id,
      shift_name = EXCLUDED.shift_name,
      quality_id = EXCLUDED.quality_id,
      quality_name = EXCLUDED.quality_name,
      product_spec_id = EXCLUDED.product_spec_id,
      product_spec_name = EXCLUDED.product_spec_name,
      machine_id = EXCLUDED.machine_id,
      machine_no = EXCLUDED.machine_no,
      loom_id = EXCLUDED.loom_id,
      loom_no = EXCLUDED.loom_no,
      godown_id = EXCLUDED.godown_id,
      godown_name = EXCLUDED.godown_name,
      inspector_id = EXCLUDED.inspector_id,
      inspector_name = EXCLUDED.inspector_name,
      inspection_date = EXCLUDED.inspection_date,
      inspection_time = EXCLUDED.inspection_time,
      status = EXCLUDED.status,
      result = EXCLUDED.result,
      form_data = EXCLUDED.form_data,
      reading_rows = EXCLUDED.reading_rows,
      summary_metrics = EXCLUDED.summary_metrics,
      remarks = EXCLUDED.remarks,
      correction_remarks = EXCLUDED.correction_remarks,
      approval_remarks = EXCLUDED.approval_remarks,
      approved_by = EXCLUDED.approved_by,
      approved_at = EXCLUDED.approved_at,
      version = EXCLUDED.version,
      updated_by = EXCLUDED.updated_by,
      updated_at = NOW()
    RETURNING *;
  `;

  const mainValues = [
    ins.id,
    ins.inspectionNo,
    ins.formId,
    ins.formCode,
    ins.formTitle,
    ins.departmentId,
    ins.departmentName,
    ins.sectionId,
    ins.shiftId,
    ins.shiftName,
    ins.qualityId,
    ins.qualityName,
    ins.productSpecId,
    ins.productSpecName,
    ins.machineId,
    ins.machineNo,
    ins.loomId,
    ins.loomNo,
    ins.godownId,
    ins.godownName,
    ins.inspectorId,
    ins.inspectorName,
    ins.inspectionDate,
    ins.inspectionTime,
    ins.status,
    ins.result,
    JSON.stringify(ins.formData),
    JSON.stringify(ins.readingRows),
    JSON.stringify(ins.summaryMetrics),
    ins.remarks,
    ins.correctionRemarks,
    ins.approvalRemarks,
    ins.approvedBy,
    ins.approvedAt ? new Date(ins.approvedAt) : null,
    ins.version,
    ins.createdBy,
    ins.updatedBy,
  ];

  const mainRes = await client.query(mainQuery, mainValues);
  const savedRow = mainRes.rows[0];

  // Also insert/update into the specific dedicated form_* table!
  const formTable = resolveFormTable(ins.formCode) || resolveFormTable(ins.formId);
  if (formTable && UNIQUE_FORM_TABLES.includes(formTable)) {
    let formRowId = savedRow.id;
    const fByNo = await client.query(`SELECT id FROM ${formTable} WHERE inspection_no = $1 LIMIT 1`, [ins.inspectionNo]);
    if (fByNo.rows.length > 0) {
      formRowId = fByNo.rows[0].id;
    } else {
      const fById = await client.query(`SELECT inspection_no FROM ${formTable} WHERE id = $1 LIMIT 1`, [formRowId]);
      if (fById.rows.length > 0 && fById.rows[0].inspection_no !== ins.inspectionNo) {
        formRowId = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      }
    }

    const formQuery = `
      INSERT INTO ${formTable} (
        id, inspection_no, form_code,
        department_id, department_name, section_id, shift_id, shift_name,
        quality_id, quality_name, product_spec_id, product_spec_name,
        machine_id, machine_no, loom_id, loom_no, godown_id, godown_name,
        inspector_id, inspector_name, inspection_date, inspection_time,
        status, result, form_data, reading_rows, summary_metrics,
        remarks, correction_remarks, approval_remarks, approved_by, approved_at,
        version, created_by, updated_by, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8,
        $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
        $19, $20, $21, $22, $23, $24, $25, $26, $27,
        $28, $29, $30, $31, $32, $33, $34, $35, NOW()
      )
      ON CONFLICT (inspection_no) DO UPDATE SET
        form_code = EXCLUDED.form_code,
        department_id = EXCLUDED.department_id,
        department_name = EXCLUDED.department_name,
        section_id = EXCLUDED.section_id,
        shift_id = EXCLUDED.shift_id,
        shift_name = EXCLUDED.shift_name,
        quality_id = EXCLUDED.quality_id,
        quality_name = EXCLUDED.quality_name,
        product_spec_id = EXCLUDED.product_spec_id,
        product_spec_name = EXCLUDED.product_spec_name,
        machine_id = EXCLUDED.machine_id,
        machine_no = EXCLUDED.machine_no,
        loom_id = EXCLUDED.loom_id,
        loom_no = EXCLUDED.loom_no,
        godown_id = EXCLUDED.godown_id,
        godown_name = EXCLUDED.godown_name,
        inspector_id = EXCLUDED.inspector_id,
        inspector_name = EXCLUDED.inspector_name,
        inspection_date = EXCLUDED.inspection_date,
        inspection_time = EXCLUDED.inspection_time,
        status = EXCLUDED.status,
        result = EXCLUDED.result,
        form_data = EXCLUDED.form_data,
        reading_rows = EXCLUDED.reading_rows,
        summary_metrics = EXCLUDED.summary_metrics,
        remarks = EXCLUDED.remarks,
        correction_remarks = EXCLUDED.correction_remarks,
        approval_remarks = EXCLUDED.approval_remarks,
        approved_by = EXCLUDED.approved_by,
        approved_at = EXCLUDED.approved_at,
        version = EXCLUDED.version,
        updated_by = EXCLUDED.updated_by,
        updated_at = NOW();
    `;

    await client.query(formQuery, [
      formRowId,
      ins.inspectionNo,
      ins.formCode,
      ins.departmentId,
      ins.departmentName,
      ins.sectionId,
      ins.shiftId,
      ins.shiftName,
      ins.qualityId,
      ins.qualityName,
      ins.productSpecId,
      ins.productSpecName,
      ins.machineId,
      ins.machineNo,
      ins.loomId,
      ins.loomNo,
      ins.godownId,
      ins.godownName,
      ins.inspectorId,
      ins.inspectorName,
      ins.inspectionDate,
      ins.inspectionTime,
      ins.status,
      ins.result,
      JSON.stringify(ins.formData),
      JSON.stringify(ins.readingRows),
      JSON.stringify(ins.summaryMetrics),
      ins.remarks,
      ins.correctionRemarks,
      ins.approvalRemarks,
      ins.approvedBy,
      ins.approvedAt ? new Date(ins.approvedAt) : null,
      ins.version,
      ins.createdBy,
      ins.updatedBy,
    ]);
  }

  return {
    inspection: mapInspectionRow(savedRow),
    formTable,
  };
}

// Helper for upserting user + permissions inside a client/pool (Admin-only caller)
async function upsertUserRecord(client, u, actorId = 'ADMIN') {
  if (isLegacyElevatedRole(u.role)) {
    const err = new Error('Legacy elevated role is disabled. Only Admin or standard user roles are allowed.');
    err.statusCode = 400;
    throw err;
  }

  const email = (u.email || `${u.username || 'user'}@ballyjute.com`).trim();
  const username = (u.username || email.split('@')[0]).trim();
  const incomingId = u.id || `usr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

  const existingRes = await client.query(
    `SELECT * FROM users WHERE id = $1 OR LOWER(email) = LOWER($2) OR LOWER(username) = LOWER($3) LIMIT 1`,
    [incomingId, email, username]
  );

  const existing = existingRes.rows[0];
  const userId = existing ? existing.id : incomingId;

  const requestedRole = u.role !== undefined ? sanitizeRole(u.role) : (existing ? sanitizeRole(existing.role) : 'SQC Inspector / User');

  // Guard against demoting or deactivating the last active Admin
  if (existing && isAdminRole(existing.role)) {
    const nextActive = u.isActive !== undefined ? Boolean(u.isActive) : Boolean(existing.is_active);
    if (!isAdminRole(requestedRole) || !nextActive) {
      const otherAdmins = await client.query(
        `SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND is_active = TRUE AND id <> $1`,
        [userId]
      );
      if (Number(otherAdmins.rows[0]?.cnt || 0) === 0) {
        const err = new Error('Cannot demote or deactivate the last active Administrator account.');
        err.statusCode = 400;
        throw err;
      }
    }
  }

  let passwordHash = existing ? existing.password_hash : null;
  let bumpTokenVersion = false;
  if (u.password && String(u.password).trim()) {
    const pw = String(u.password).trim();
    if (pw.length < 6) {
      const err = new Error('Password must be at least 6 characters.');
      err.statusCode = 400;
      throw err;
    }
    passwordHash = hashPassword(pw);
    bumpTokenVersion = true;
  } else if (!existing) {
    const err = new Error('A password of at least 6 characters is required when creating a new user.');
    err.statusCode = 400;
    throw err;
  }

  const nextActive = u.isActive !== undefined ? Boolean(u.isActive) : (existing ? existing.is_active : true);
  if (existing && existing.is_active && !nextActive) {
    bumpTokenVersion = true;
  }

  const targetCanEdit = isAdminRole(requestedRole)
    ? true
    : u.canEditEntries !== undefined
    ? Boolean(u.canEditEntries)
    : Boolean(existing?.can_edit_entries);
  const targetCanDelete = isAdminRole(requestedRole)
    ? true
    : u.canDeleteEntries !== undefined
    ? Boolean(u.canDeleteEntries)
    : Boolean(existing?.can_delete_entries);

  const existingModules = existing ? parseJsonSafe(existing.permitted_modules, []) : [];
  const targetModules = u.permittedModules !== undefined
    ? sanitizeModules(u.permittedModules, requestedRole)
    : sanitizeModules(existingModules, requestedRole);

  const targetDataScope = u.dataScope !== undefined
    ? sanitizeDataScope(u.dataScope, requestedRole)
    : sanitizeDataScope(existing?.data_scope, requestedRole);

  const targetConnectionMode = u.connectionMode !== undefined
    ? sanitizeConnectionMode(u.connectionMode, 'ONLINE')
    : sanitizeConnectionMode(existing?.connection_mode, 'ONLINE');

  const nextTokenVersion = existing
    ? Number(existing.token_version || 1) + (bumpTokenVersion ? 1 : 0)
    : 1;

  let savedUserRow;
  if (existing) {
    const updRes = await client.query(
      `UPDATE users SET
        username = $2,
        password_hash = $3,
        employee_code = $4,
        display_name = $5,
        email = $6,
        role = $7,
        department_id = $8,
        department_name = $9,
        phone = $10,
        is_active = $11,
        can_edit_entries = $12,
        can_delete_entries = $13,
        permitted_modules = $14::jsonb,
        data_scope = $15,
        connection_mode = $16,
        token_version = $17,
        updated_at = NOW()
      WHERE id = $1
      RETURNING *`,
      [
        userId,
        username,
        passwordHash,
        u.employeeCode !== undefined ? u.employeeCode : existing.employee_code || '',
        u.displayName || existing.display_name,
        email,
        requestedRole,
        u.departmentId !== undefined ? u.departmentId : existing.department_id || '',
        u.departmentName !== undefined ? u.departmentName : existing.department_name || '',
        u.phone !== undefined ? u.phone : existing.phone || '',
        nextActive,
        targetCanEdit,
        targetCanDelete,
        JSON.stringify(targetModules),
        targetDataScope,
        targetConnectionMode,
        nextTokenVersion,
      ]
    );
    savedUserRow = updRes.rows[0];
  } else {
    const insRes = await client.query(
      `INSERT INTO users (id, username, password_hash, employee_code, display_name, email, role, department_id, department_name, phone, is_active, can_edit_entries, can_delete_entries, permitted_modules, data_scope, connection_mode, token_version, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15, $16, $17, NOW())
       RETURNING *`,
      [
        userId,
        username,
        passwordHash,
        u.employeeCode || '',
        u.displayName || username,
        email,
        requestedRole,
        u.departmentId || '',
        u.departmentName || '',
        u.phone || '',
        nextActive,
        targetCanEdit,
        targetCanDelete,
        JSON.stringify(targetModules),
        targetDataScope,
        targetConnectionMode,
        nextTokenVersion,
      ]
    );
    savedUserRow = insRes.rows[0];
  }

  if (Array.isArray(u.permittedForms) && !isAdminRole(requestedRole)) {
    await client.query(`DELETE FROM user_form_permissions WHERE user_id = $1`, [userId]);
    for (const fc of u.permittedForms) {
      if (fc && fc !== '*') {
        await client.query(
          `INSERT INTO user_form_permissions (user_id, form_code, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
          [userId, fc, actorId]
        );
      }
    }
  } else if (isAdminRole(requestedRole)) {
    await client.query(`DELETE FROM user_form_permissions WHERE user_id = $1`, [userId]);
  }

  const permRes = isAdminRole(requestedRole)
    ? { rows: [] }
    : await client.query(`SELECT form_code FROM user_form_permissions WHERE user_id = $1`, [userId]);
  return mapUserRow(savedUserRow, isAdminRole(requestedRole) ? ['*'] : permRes.rows.map(r => r.form_code));
}

// ==============================================================================
// 9. MAINTENANCE MODE & AUTHENTICATION API ROUTES
// ==============================================================================

app.get('/api/maintenance/status', async (req, res) => {
  try {
    if (!(await ensureDatabase(null))) {
      return res.status(503).json({
        success: false,
        dbUnavailable: true,
        enabled: maintenanceState.enabled,
        message: `PostgreSQL database is unavailable: ${lastDbError}`,
      });
    }
    const r = await pool.query(`SELECT value FROM system_settings WHERE key = 'maintenance_mode' LIMIT 1`);
    if (r.rows[0]?.value) {
      const val = parseJsonSafe(r.rows[0].value, {});
      maintenanceState = {
        enabled: !!val.enabled,
        message: val.message || 'Server is under maintenance. We will be back shortly.',
        activatedBy: val.activatedBy || null,
        activatedAt: val.activatedAt || null,
      };
    }
    res.json({ success: true, ...maintenanceState });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
    }
    res.status(503).json({
      success: false,
      dbUnavailable: true,
      enabled: maintenanceState.enabled,
      message: `PostgreSQL error: ${err.message}`,
    });
  }
});

app.post('/api/maintenance/toggle', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  try {
    const enabled = Boolean(req.body?.enabled);
    const customMsg = (req.body?.message || '').trim();
    const actor = req.user.display_name || req.user.username || 'Administrator';

    const nextState = {
      enabled,
      message: customMsg || 'Server is under maintenance. We will be back shortly.',
      activatedBy: enabled ? actor : null,
      activatedAt: enabled ? new Date().toISOString() : null,
    };

    await pool.query(
      `INSERT INTO system_settings (key, value, updated_by, updated_at)
       VALUES ('maintenance_mode', $1::jsonb, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET
         value = EXCLUDED.value,
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()`,
      [JSON.stringify(nextState), actor]
    );
    await logAuditEvent(pool, {
      entityType: 'SYSTEM',
      entityId: 'maintenance_mode',
      action: enabled ? 'MAINTENANCE_ON' : 'MAINTENANCE_OFF',
      user: req.user,
      details: nextState,
    });
    maintenanceState = nextState;

    res.json({
      success: true,
      ...maintenanceState,
      notice: enabled
        ? 'Maintenance Mode activated. All non-admin users have been locked out.'
        : 'Maintenance Mode deactivated. Normal user access restored.',
    });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/auth/login', ensureDatabaseMiddleware, async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Username and password are required.' });
  }

  const cleanId = String(username).trim();

  try {
    const userRes = await pool.query(
      `SELECT * FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1) OR LOWER(employee_code) = LOWER($1) LIMIT 1`,
      [cleanId]
    );

    if (userRes.rows.length === 0) {
      if (maintenanceState.enabled) {
        return res.status(503).json({
          success: false,
          maintenanceMode: true,
          message: maintenanceState.message || 'Server is under maintenance. We will be back shortly.',
        });
      }
      return res.status(401).json({ success: false, message: 'Invalid username or password.' });
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ success: false, message: 'User account is deactivated. Contact Administrator.' });
    }

    const isValid = verifyPassword(password, user.password_hash);
    if (!isValid) {
      if (maintenanceState.enabled && !isAdminRole(user.role)) {
        return res.status(503).json({
          success: false,
          maintenanceMode: true,
          message: maintenanceState.message || 'Server is under maintenance. We will be back shortly.',
        });
      }
      return res.status(401).json({ success: false, message: 'Invalid password. Please try again.' });
    }

    if (maintenanceState.enabled && !isAdminRole(user.role)) {
      return res.status(503).json({
        success: false,
        maintenanceMode: true,
        message: maintenanceState.message || 'Server is under maintenance. We will be back shortly.',
      });
    }

    // Transparently upgrade legacy hashes to scrypt on login
    if (user.password_hash && !user.password_hash.startsWith('scrypt$')) {
      try {
        const upgraded = hashPassword(password);
        await pool.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [upgraded, user.id]);
      } catch (_) {}
    }

    const permRes = await pool.query(
      `SELECT form_code FROM user_form_permissions WHERE user_id = $1`,
      [user.id]
    );
    const permittedForms = permRes.rows.map(r => r.form_code);
    const token = signAuthToken({ userId: user.id, tokenVersion: user.token_version || 1 });

    await logAuditEvent(pool, {
      entityType: 'AUTH',
      entityId: user.id,
      action: 'LOGIN',
      user,
      details: { username: user.username, role: user.role },
    });

    const mappedUser = mapUserRow(user, permittedForms);
    res.json({
      success: true,
      token,
      expiresInSeconds: TOKEN_TTL_SECONDS,
      maintenanceMode: maintenanceState,
      connectionMode: mappedUser.connectionMode,
      serverUrl: mappedUser.serverUrl,
      user: mappedUser,
    });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/auth/me', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  try {
    const user = req.user;
    const mappedUser = mapUserRow(user, user.permittedForms || []);
    res.json({
      success: true,
      maintenanceMode: maintenanceState,
      connectionMode: mappedUser.connectionMode,
      serverUrl: mappedUser.serverUrl,
      user: mappedUser,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Sliding 15-minute session refresh endpoint (called on active user interaction)
app.post('/api/auth/refresh', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  try {
    const token = signAuthToken({
      userId: req.user.id,
      tokenVersion: req.user.token_version || 1,
    });
    res.json({
      success: true,
      token,
      expiresInSeconds: TOKEN_TTL_SECONDS,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Self-service profile update (ONLY own displayName and phone; never role/modules/forms/scope)
app.put('/api/auth/profile', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  const { displayName, phone } = req.body || {};
  const cleanName = typeof displayName === 'string' ? displayName.trim() : '';
  const cleanPhone = typeof phone === 'string' ? phone.trim() : '';

  if (!cleanName) {
    return res.status(400).json({ success: false, message: 'Display name is required.' });
  }

  try {
    const upd = await pool.query(
      `UPDATE users SET display_name = $2, phone = $3, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [req.user.id, cleanName, cleanPhone]
    );
    if (upd.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    await logAuditEvent(pool, {
      entityType: 'USER',
      entityId: req.user.id,
      action: 'PROFILE_UPDATE',
      user: req.user,
      details: { displayName: cleanName, phone: cleanPhone },
    });

    res.json({
      success: true,
      user: mapUserRow(upd.rows[0], req.user.permittedForms || []),
    });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// Self-service password change (ONLY own password after verifying currentPassword)
app.post('/api/auth/change-password', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ success: false, message: 'Current password and new password are required.' });
  }
  const cleanNew = String(newPassword).trim();
  if (cleanNew.length < 6) {
    return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
  }

  try {
    const r = await pool.query(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [req.user.id]);
    if (r.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Account not found.' });
    }
    const userRow = r.rows[0];
    if (!verifyPassword(String(currentPassword), userRow.password_hash)) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    const newHash = hashPassword(cleanNew);
    const upd = await pool.query(
      `UPDATE users SET password_hash = $2, token_version = COALESCE(token_version, 1) + 1, updated_at = NOW()
       WHERE id = $1 RETURNING token_version`,
      [req.user.id, newHash]
    );
    const newVersion = upd.rows[0]?.token_version || 1;
    const newToken = signAuthToken({ userId: req.user.id, tokenVersion: newVersion });

    await logAuditEvent(pool, {
      entityType: 'USER',
      entityId: req.user.id,
      action: 'PASSWORD_CHANGE',
      user: req.user,
      details: { selfService: true },
    });

    res.json({ success: true, token: newToken, message: 'Password updated successfully.' });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==============================================================================
// 10. USER MANAGEMENT & FORM PERMISSIONS API (ADMIN-ONLY)
// ==============================================================================

app.get('/api/users', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  try {
    const usersRes = await pool.query(
      `SELECT id, username, employee_code, display_name, email, role, department_id, department_name, phone, is_active, can_edit_entries, can_delete_entries, permitted_modules, data_scope, connection_mode, token_version, created_at, updated_at FROM users ORDER BY display_name ASC`
    );

    const permsRes = await pool.query(`SELECT user_id, form_code FROM user_form_permissions`);
    const permsMap = {};
    permsRes.rows.forEach(p => {
      if (!permsMap[p.user_id]) permsMap[p.user_id] = [];
      permsMap[p.user_id].push(p.form_code);
    });

    res.json(usersRes.rows.map(u => mapUserRow(u, permsMap[u.id] || [])));
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/users', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  const u = req.body || {};
  if (!u.displayName && !u.username) {
    return res.status(400).json({ success: false, message: 'Display name or username is required.' });
  }

  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const savedUser = await upsertUserRecord(client, u, req.user.id);
      await logAuditEvent(client, {
        entityType: 'USER',
        entityId: savedUser.id,
        action: 'USER_SAVED',
        user: req.user,
        details: {
          username: savedUser.username,
          role: savedUser.role,
          dataScope: savedUser.dataScope,
          connectionMode: savedUser.connectionMode,
          serverUrl: savedUser.serverUrl,
          permittedModules: savedUser.permittedModules,
          permittedFormsCount: savedUser.permittedForms?.length || 0,
          isActive: savedUser.isActive,
        },
      });
      await client.query('COMMIT');
      res.json({ success: true, user: savedUser });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
});

// Admin-only password reset for another user (invalidates user's existing tokens)
app.post('/api/users/:id/reset-password', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { newPassword } = req.body || {};
  const cleanPw = String(newPassword || '').trim();
  if (cleanPw.length < 6) {
    return res.status(400).json({ success: false, message: 'New password must be at least 6 characters.' });
  }

  try {
    const newHash = hashPassword(cleanPw);
    const upd = await pool.query(
      `UPDATE users SET password_hash = $2, token_version = COALESCE(token_version, 1) + 1, updated_at = NOW()
       WHERE id = $1 RETURNING id, username, display_name`,
      [id, newHash]
    );
    if (upd.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    await logAuditEvent(pool, {
      entityType: 'USER',
      entityId: id,
      action: 'ADMIN_PASSWORD_RESET',
      user: req.user,
      details: { targetUsername: upd.rows[0].username },
    });

    res.json({ success: true, message: `Password reset for ${upd.rows[0].display_name}.` });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/users/:id', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  const { id } = req.params;
  if (id === req.user.id) {
    return res.status(400).json({ success: false, message: 'You cannot delete your own active Administrator account.' });
  }

  try {
    const targetRes = await pool.query(`SELECT id, username, role FROM users WHERE id = $1 LIMIT 1`, [id]);
    if (targetRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    const target = targetRes.rows[0];
    if (isAdminRole(target.role)) {
      const otherAdmins = await pool.query(
        `SELECT COUNT(*) AS cnt FROM users WHERE role = 'Admin' AND is_active = TRUE AND id <> $1`,
        [id]
      );
      if (Number(otherAdmins.rows[0]?.cnt || 0) === 0) {
        return res.status(400).json({ success: false, message: 'Cannot delete the last active Administrator account.' });
      }
    }

    await pool.query(`DELETE FROM users WHERE id = $1`, [id]);
    await logAuditEvent(pool, {
      entityType: 'USER',
      entityId: id,
      action: 'DELETE',
      user: req.user,
      details: { deletedUsername: target.username },
    });
    res.json({ success: true, message: `User ${id} removed.` });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==============================================================================
// 10B. ADMIN AUDIT LOGS & SYSTEM SETTINGS APIS
// ==============================================================================

app.get('/api/audit-logs', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  try {
    const r = await pool.query(
      `SELECT id, entity_type, entity_id, action, performed_by_id, performed_by_name, timestamp, details
       FROM audit_logs ORDER BY timestamp DESC LIMIT 500`
    );
    const formatted = r.rows.map(row => {
      const det = parseJsonSafe(row.details, {});
      return {
        id: row.id,
        timestamp: row.timestamp,
        userId: row.performed_by_id || 'SYSTEM',
        userEmail: det.username || row.performed_by_id || 'SYSTEM',
        userRole: det.role || 'System',
        action: row.action,
        module: row.entity_type,
        recordId: row.entity_id,
        details: typeof row.details === 'string' ? row.details : JSON.stringify(det),
        performedByName: row.performed_by_name,
      };
    });
    res.json(formatted);
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/settings', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  try {
    const r = await pool.query(`SELECT value FROM system_settings WHERE key = 'app_settings' LIMIT 1`);
    res.json({ success: true, settings: r.rows[0]?.value ? parseJsonSafe(r.rows[0].value, null) : null });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/settings', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  const s = req.body || {};
  const sanitized = {
    companyName: String(s.companyName || 'SQC').trim(),
    companySubtitle: String(s.companySubtitle || 'SQC').trim(),
    address: String(s.address || '').trim(),
    inspectionPrefix: String(s.inspectionPrefix || 'SQC/2026-27/').trim(),
    financialYear: String(s.financialYear || '2026-2027').trim(),
    requireDualApproval: Boolean(s.requireDualApproval),
    autoApprovePass: Boolean(s.autoApprovePass),
  };
  try {
    await pool.query(
      `INSERT INTO system_settings (key, value, updated_by, updated_at)
       VALUES ('app_settings', $1::jsonb, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET
         value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()`,
      [JSON.stringify(sanitized), req.user.display_name || req.user.username]
    );
    await logAuditEvent(pool, {
      entityType: 'SETTINGS',
      entityId: 'app_settings',
      action: 'SETTINGS',
      user: req.user,
      details: sanitized,
    });
    res.json({ success: true, settings: sanitized });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==============================================================================
// 11. INSPECTIONS API (Enforces Module, Form, Edit/Delete, & Data Scope RBAC)
// ==============================================================================

app.get(
  '/api/inspections/next-no',
  ensureDatabaseMiddleware,
  authenticateToken,
  requireModule('INSPECTIONS'),
  async (req, res) => {
    const formCode = String(req.query.formCode || 'FORM-01').trim();
    try {
      const hasFormPerm = await verifyFormPermission(req.user.id, req.user.role, formCode, req.user.permittedForms);
      if (!hasFormPerm) {
        return res.status(403).json({ success: false, message: `Permission Denied for ${formCode}.` });
      }
      const nextNo = await generateNextInspectionNo(pool, formCode);
      res.json({ success: true, formCode: canonicalizeFormCode(formCode), inspectionNo: nextNo });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

app.post(
  '/api/inspections/sync-form-tables',
  ensureDatabaseMiddleware,
  authenticateToken,
  requireAnyModule(['DASHBOARD', 'INSPECTIONS', 'APPROVALS', 'REPORTS', 'REPORTS_2']),
  async (req, res) => {
    try {
      const synced = await syncAllFormTablesToInspections(pool, { force: true });
      res.json({ success: true, synced, message: `Synced ${synced} row(s) from dedicated form tables.` });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

app.get(
  '/api/form-tables/:formCode',
  ensureDatabaseMiddleware,
  authenticateToken,
  requireAnyModule(['DASHBOARD', 'INSPECTIONS', 'APPROVALS', 'REPORTS', 'REPORTS_2']),
  async (req, res) => {
    const formCode = String(req.params.formCode || '').trim();
    const formTable = resolveFormTable(formCode);
    if (!formTable || !UNIQUE_FORM_TABLES.includes(formTable)) {
      return res.status(404).json({ success: false, message: `No dedicated table mapped for ${formCode}.` });
    }
    try {
      if (!isAdminRole(req.user.role) && !hasModuleAccess(req.user, 'APPROVALS')) {
        const canView = await verifyFormPermission(req.user.id, req.user.role, formCode, req.user.permittedForms);
        if (!canView) {
          return res.status(403).json({ success: false, message: `Access Denied for ${formCode}.` });
        }
      }

      // Sync any directly inserted rows from this dedicated table into `inspections` first
      await syncFormTableToInspections(pool, formTable);

      const params = [];
      let query = `SELECT * FROM ${formTable} WHERE 1=1`;
      query += buildInspectionScopeWhere(req.user, params);
      const limitNum = Math.min(parseInt(req.query.limit, 10) || 2000, 5000);
      params.push(limitNum);
      query += ` ORDER BY created_at DESC LIMIT $${params.length}`;

      const r = await pool.query(query, params);
      const meta = FORM_TABLE_DEFAULT_META[formTable];
      const rows = r.rows.map(row =>
        mapInspectionRow({
          ...row,
          form_id: row.form_id || canonicalizeFormCode(row.form_code || meta?.formCode || formCode),
          form_code: canonicalizeFormCode(row.form_code || meta?.formCode || formCode),
          form_title: row.form_title || meta?.formTitle || formCode,
        })
      );
      res.json({ success: true, formTable, count: rows.length, rows });
    } catch (err) {
      if (isPgConnectionError(err)) {
        isDatabaseConnected = false;
        lastDbError = err.message;
        return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
      }
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

app.get(
  '/api/inspections',
  ensureDatabaseMiddleware,
  authenticateToken,
  requireAnyModule(['DASHBOARD', 'INSPECTIONS', 'APPROVALS', 'REPORTS', 'REPORTS_2']),
  async (req, res) => {
    const { formCode, status, result, departmentId, fromDate, toDate, limit = 2000 } = req.query;
    try {
      if (formCode && !isAdminRole(req.user.role) && !hasModuleAccess(req.user, 'APPROVALS')) {
        const canViewForm = await verifyFormPermission(req.user.id, req.user.role, formCode, req.user.permittedForms);
        if (!canViewForm) {
          return res.status(403).json({
            success: false,
            message: `Access Denied: You are not permitted to view records for ${formCode}.`,
          });
        }
      }

      // Ensure directly inserted rows in dedicated form_* tables are visible in the frontend
      if (formCode) {
        const tbl = resolveFormTable(formCode);
        if (tbl) await syncFormTableToInspections(pool, tbl);
      } else {
        await syncAllFormTablesToInspections(pool);
      }

      let query = `SELECT * FROM inspections WHERE 1=1`;
      const params = [];

      // Enforce Data Scope + Permitted Forms at the SQL query layer
      query += buildInspectionScopeWhere(req.user, params);

      if (formCode) {
        const aliases = expandFormCodeAliases(formCode);
        params.push(aliases);
        query += ` AND UPPER(form_code) = ANY($${params.length}::text[])`;
      }
      if (status) {
        params.push(status);
        query += ` AND status = $${params.length}`;
      }
      if (result) {
        params.push(result);
        query += ` AND result = $${params.length}`;
      }
      if (departmentId) {
        params.push(departmentId);
        query += ` AND department_id = $${params.length}`;
      }
      if (fromDate) {
        params.push(fromDate);
        query += ` AND inspection_date >= $${params.length}`;
      }
      if (toDate) {
        params.push(toDate);
        query += ` AND inspection_date <= $${params.length}`;
      }

      query += ` ORDER BY created_at DESC LIMIT $${params.length + 1}`;
      params.push(Math.min(parseInt(limit, 10) || 2000, 5000));

      const r = await pool.query(query, params);
      res.json(r.rows.map(mapInspectionRow));
    } catch (err) {
      if (isPgConnectionError(err)) {
        isDatabaseConnected = false;
        lastDbError = err.message;
        return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
      }
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

app.get(
  '/api/inspections/:id',
  ensureDatabaseMiddleware,
  authenticateToken,
  requireAnyModule(['DASHBOARD', 'INSPECTIONS', 'APPROVALS', 'REPORTS', 'REPORTS_2']),
  async (req, res) => {
    const { id } = req.params;
    try {
      let r = await pool.query(`SELECT * FROM inspections WHERE id = $1 OR inspection_no = $1 LIMIT 1`, [id]);
      if (r.rows.length === 0) {
        await syncAllFormTablesToInspections(pool);
        r = await pool.query(`SELECT * FROM inspections WHERE id = $1 OR inspection_no = $1 LIMIT 1`, [id]);
      }
      if (r.rows.length === 0) return res.status(404).json({ success: false, message: 'Inspection not found' });
      const row = r.rows[0];
      if (!canAccessInspectionRow(req.user, row)) {
        return res.status(403).json({
          success: false,
          message: 'Access Denied: This inspection record is outside your authorized scope or form permissions.',
        });
      }
      res.json(mapInspectionRow(row));
    } catch (err) {
      if (isPgConnectionError(err)) {
        isDatabaseConnected = false;
        lastDbError = err.message;
        return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
      }
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

app.post('/api/inspections/truncate', ensureDatabaseMiddleware, authenticateToken, requireAdmin, async (req, res) => {
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`TRUNCATE TABLE inspections, audit_logs RESTART IDENTITY CASCADE`);
      for (const tbl of UNIQUE_FORM_TABLES) {
        await client.query(`TRUNCATE TABLE ${tbl} RESTART IDENTITY CASCADE`);
      }
      await logAuditEvent(client, {
        entityType: 'SYSTEM',
        entityId: 'inspections',
        action: 'TRUNCATE',
        user: req.user,
        details: { truncatedBy: req.user.username },
      });
      await client.query('COMMIT');
      res.json({ success: true, message: 'All inspections and 38 form tables truncated cleanly.' });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/inspections', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  const normalized = normalizeInspectionPayload(req.body);
  const isExplicitNew = req.body?.isNew === true;
  if (!normalized.formCode) {
    return res.status(400).json({ success: false, message: 'Form code is required.' });
  }

  const isWorkflowAction = ['Approved', 'Rejected', 'Returned'].includes(normalized.status);
  const actorName = req.user.display_name || req.user.username || 'SQC User';

  try {
    if (!normalized.inspectionNo && isExplicitNew && !isWorkflowAction) {
      normalized.inspectionNo = await generateNextInspectionNo(pool, normalized.formCode);
    }
    if (!normalized.inspectionNo) {
      return res.status(400).json({ success: false, message: 'Form code and inspection number are required.' });
    }

    let existingRow = null;
    if (!isExplicitNew || isWorkflowAction) {
      const existingIns = await pool.query(
        `SELECT * FROM inspections WHERE id = $1 OR inspection_no = $2 LIMIT 1`,
        [normalized.id, normalized.inspectionNo]
      );
      existingRow = existingIns.rows[0] || null;
    } else {
      // Explicit new submission: if client-generated inspectionNo or id collides with an existing row, allocate fresh unique values
      const collisionRes = await pool.query(
        `SELECT id, inspection_no FROM inspections WHERE id = $1 OR inspection_no = $2 LIMIT 1`,
        [normalized.id, normalized.inspectionNo]
      );
      if (collisionRes.rows.length > 0) {
        normalized.inspectionNo = await generateNextInspectionNo(pool, normalized.formCode);
        normalized.id = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      }
    }

    if (isWorkflowAction) {
      if (!existingRow) {
        return res.status(404).json({ success: false, message: 'Inspection record not found for workflow action.' });
      }
      if (!isAdminRole(req.user.role)) {
        if (!isHodRole(req.user.role) || !hasModuleAccess(req.user, 'APPROVALS')) {
          return res.status(403).json({
            success: false,
            message: 'Permission Denied: You are not authorized to approve, reject, or return inspections.',
          });
        }
        if (!canAccessInspectionRow(req.user, existingRow)) {
          return res.status(403).json({
            success: false,
            message: 'Access Denied: This record is outside your authorized data scope.',
          });
        }
      }
      // Preserve creator & inspector identity on approval transitions
      normalized.id = existingRow.id;
      normalized.inspectorId = existingRow.inspector_id;
      normalized.inspectorName = existingRow.inspector_name;
      normalized.createdBy = existingRow.created_by;
      normalized.updatedBy = actorName;
      if (normalized.status === 'Approved') {
        normalized.approvedBy = actorName;
        normalized.approvedAt = new Date().toISOString();
      }
    } else {
      if (!hasModuleAccess(req.user, 'INSPECTIONS')) {
        return res.status(403).json({
          success: false,
          message: 'Permission Denied: You do not have access to the Inspections & Quality Forms module.',
        });
      }

      const hasFormPerm = await verifyFormPermission(req.user.id, req.user.role, normalized.formCode, req.user.permittedForms);
      if (!hasFormPerm) {
        return res.status(403).json({
          success: false,
          message: `Permission Denied: You do not have permission to enter or save ${normalized.formCode}.`,
        });
      }

      if (existingRow) {
        if (!isAdminRole(req.user.role)) {
          if (!req.user.can_edit_entries) {
            return res.status(403).json({
              success: false,
              message: 'Permission Denied: Admin has not activated Edit permission for your account.',
            });
          }
          if (!canAccessInspectionRow(req.user, existingRow)) {
            return res.status(403).json({
              success: false,
              message: 'Access Denied: You can only edit inspection records within your authorized scope.',
            });
          }
        }
        normalized.id = existingRow.id;
        normalized.inspectorId = existingRow.inspector_id || req.user.id;
        normalized.inspectorName = existingRow.inspector_name || actorName;
        normalized.createdBy = existingRow.created_by || actorName;
        normalized.updatedBy = actorName;
        if (!isAdminRole(req.user.role)) {
          normalized.approvedBy = existingRow.approved_by || null;
          normalized.approvedAt = existingRow.approved_at || null;
        }
      } else {
        // Server-authoritative ownership on newly created inspections
        if (!isAdminRole(req.user.role)) {
          normalized.inspectorId = req.user.id;
          normalized.inspectorName = actorName;
          normalized.createdBy = actorName;
          normalized.approvedBy = null;
          normalized.approvedAt = null;
        } else {
          normalized.inspectorId = normalized.inspectorId || req.user.id;
          normalized.inspectorName = normalized.inspectorName || actorName;
          normalized.createdBy = normalized.createdBy || actorName;
        }
        normalized.updatedBy = actorName;
      }
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { inspection, formTable } = await upsertInspectionAndFormTable(client, normalized);

      await logAuditEvent(client, {
        entityType: 'INSPECTION',
        entityId: inspection.id,
        action: isWorkflowAction ? normalized.status.toUpperCase() : (inspection.status === 'Submitted' ? 'SUBMIT' : 'SAVE'),
        user: req.user,
        details: {
          inspectionNo: inspection.inspectionNo,
          formCode: inspection.formCode,
          formTable,
          status: inspection.status,
          result: inspection.result,
        },
      });

      await client.query('COMMIT');
      res.json({
        success: true,
        inspection,
        formTable,
        message: `Saved to PostgreSQL (inspections${formTable ? ` + ${formTable}` : ''})`,
      });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('❌ [POST /api/inspections] PostgreSQL Error:', err);
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/inspections/:id', ensureDatabaseMiddleware, authenticateToken, requireModule('INSPECTIONS'), async (req, res) => {
  const { id } = req.params;
  if (!isAdminRole(req.user.role) && !req.user.can_delete_entries) {
    return res.status(403).json({
      success: false,
      message: 'Permission Denied: Admin has not activated Delete permission for your account.',
    });
  }
  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query(
        `SELECT * FROM inspections WHERE id = $1 OR inspection_no = $1`,
        [id]
      );
      if (found.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Inspection not found.' });
      }
      for (const row of found.rows) {
        if (!isAdminRole(req.user.role)) {
          const hasFormPerm = await verifyFormPermission(req.user.id, req.user.role, row.form_code, req.user.permittedForms);
          if (!hasFormPerm || !canAccessInspectionRow(req.user, row)) {
            await client.query('ROLLBACK');
            return res.status(403).json({
              success: false,
              message: 'Access Denied: You can only delete permitted inspection records within your authorized scope.',
            });
          }
        }
        const formTable = resolveFormTable(row.form_code);
        if (formTable) {
          await client.query(`DELETE FROM ${formTable} WHERE id = $1 OR inspection_no = $2`, [row.id, row.inspection_no]);
        }
        await logAuditEvent(client, {
          entityType: 'INSPECTION',
          entityId: row.id,
          action: 'DELETE',
          user: req.user,
          details: { inspectionNo: row.inspection_no, formCode: row.form_code },
        });
      }
      await client.query(`DELETE FROM inspections WHERE id = $1 OR inspection_no = $1`, [id]);
      await client.query('COMMIT');
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
    res.json({ success: true, message: `Inspection ${id} deleted.` });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==============================================================================
// 12. MASTER DATA APIS (Departments, Sections, Machines, Looms, Qualities, Standards)
// ==============================================================================

async function upsertDepartment(client, d) {
  const r = await client.query(
    `INSERT INTO departments (id, code, name, description, hod_name, order_index, status, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
     ON CONFLICT (code) DO UPDATE SET
       name = EXCLUDED.name, description = EXCLUDED.description,
       hod_name = EXCLUDED.hod_name, order_index = EXCLUDED.order_index,
       status = EXCLUDED.status, is_active = EXCLUDED.is_active, updated_at = NOW()
     RETURNING *;`,
    [
      d.id || `dept-${Date.now()}`,
      d.code,
      d.name,
      d.description || '',
      d.hodName || d.hod || '',
      Number(d.orderIndex || 0),
      d.status || 'Active',
      d.isActive !== undefined ? d.isActive : true,
    ]
  );
  return mapDepartmentRow(r.rows[0]);
}

async function upsertSection(client, s) {
  const r = await client.query(
    `INSERT INTO sections (id, department_id, department_code, code, name, description, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (code) DO UPDATE SET
       department_id = EXCLUDED.department_id, department_code = EXCLUDED.department_code,
       name = EXCLUDED.name, description = EXCLUDED.description, is_active = EXCLUDED.is_active, updated_at = NOW()
     RETURNING *;`,
    [
      s.id || `sec-${Date.now()}`,
      s.departmentId || '',
      s.departmentCode || '',
      s.code,
      s.name,
      s.description || '',
      s.isActive !== undefined ? s.isActive : true,
    ]
  );
  return mapSectionRow(r.rows[0]);
}

async function upsertMachine(client, m) {
  const r = await client.query(
    `INSERT INTO machines (id, department_id, department_code, section_id, code, name, type, machine_type, capacity, speed_standard, speed_unit, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW())
     ON CONFLICT (code) DO UPDATE SET
       department_id = EXCLUDED.department_id, department_code = EXCLUDED.department_code,
       section_id = EXCLUDED.section_id, name = EXCLUDED.name, type = EXCLUDED.type,
       machine_type = EXCLUDED.machine_type, capacity = EXCLUDED.capacity,
       speed_standard = EXCLUDED.speed_standard, speed_unit = EXCLUDED.speed_unit,
       is_active = EXCLUDED.is_active, updated_at = NOW()
     RETURNING *;`,
    [
      m.id || `mac-${Date.now()}`,
      m.departmentId || '',
      m.departmentCode || '',
      m.sectionId || '',
      m.code,
      m.name,
      m.type || m.machineType || '',
      m.machineType || m.type || '',
      m.capacity || '',
      Number(m.speedStandard || 0),
      m.speedUnit || 'rpm',
      m.isActive !== undefined ? m.isActive : true,
    ]
  );
  return mapMachineRow(r.rows[0]);
}

async function upsertLoom(client, l) {
  const r = await client.query(
    `INSERT INTO looms (id, loom_no, code, name, shed, shed_type, loom_type, reed_space, rpm, standard_rpm, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
     ON CONFLICT (code) DO UPDATE SET
       loom_no = EXCLUDED.loom_no, name = EXCLUDED.name, shed = EXCLUDED.shed,
       shed_type = EXCLUDED.shed_type, loom_type = EXCLUDED.loom_type,
       reed_space = EXCLUDED.reed_space, rpm = EXCLUDED.rpm, standard_rpm = EXCLUDED.standard_rpm,
       is_active = EXCLUDED.is_active, updated_at = NOW()
     RETURNING *;`,
    [
      l.id || `loom-${Date.now()}`,
      l.loomNo || l.code,
      l.code,
      l.name,
      l.shed || '',
      l.shedType || '',
      l.loomType || '',
      l.reedSpace || '',
      Number(l.rpm || l.standardRpm || 140),
      Number(l.standardRpm || l.rpm || 140),
      l.isActive !== undefined ? l.isActive : true,
    ]
  );
  return mapLoomRow(r.rows[0]);
}

async function upsertQuality(client, q) {
  const r = await client.query(
    `INSERT INTO qualities (id, code, name, category, nominal_count, standard_mr, warp_count, weft_count, description, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW())
     ON CONFLICT (code) DO UPDATE SET
       name = EXCLUDED.name, category = EXCLUDED.category, nominal_count = EXCLUDED.nominal_count,
       standard_mr = EXCLUDED.standard_mr, warp_count = EXCLUDED.warp_count, weft_count = EXCLUDED.weft_count,
       description = EXCLUDED.description, is_active = EXCLUDED.is_active, updated_at = NOW()
     RETURNING *;`,
    [
      q.id || `qual-${Date.now()}`,
      q.code,
      q.name,
      q.category || '',
      q.nominalCount !== undefined && q.nominalCount !== '' ? Number(q.nominalCount) : null,
      q.standardMR !== undefined && q.standardMR !== '' ? Number(q.standardMR) : (q.standardMr ? Number(q.standardMr) : null),
      q.warpCount !== undefined && q.warpCount !== '' ? Number(q.warpCount) : null,
      q.weftCount !== undefined && q.weftCount !== '' ? Number(q.weftCount) : null,
      q.description || '',
      q.isActive !== undefined ? q.isActive : true,
    ]
  );
  return mapQualityRow(r.rows[0]);
}

async function upsertStandard(client, s) {
  const stdId = s.id || `std-${Date.now()}`;
  const r = await client.query(
    `INSERT INTO quality_standards (id, standard_code, form_code, department_id, quality_id, name, parameter_name, parameter, nominal_value, lower_limit, upper_limit, standard_value, tolerance, unit, is_active, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW())
     ON CONFLICT (id) DO UPDATE SET
       standard_code = EXCLUDED.standard_code, form_code = EXCLUDED.form_code,
       name = EXCLUDED.name, parameter_name = EXCLUDED.parameter_name, parameter = EXCLUDED.parameter,
       nominal_value = EXCLUDED.nominal_value, lower_limit = EXCLUDED.lower_limit,
       upper_limit = EXCLUDED.upper_limit, standard_value = EXCLUDED.standard_value,
       tolerance = EXCLUDED.tolerance, unit = EXCLUDED.unit, is_active = EXCLUDED.is_active, updated_at = NOW()
     RETURNING *;`,
    [
      stdId,
      s.code || s.standardCode || stdId,
      s.formCode,
      s.departmentId || '',
      s.qualityId || '',
      s.name || s.parameterName || s.parameter || '',
      s.parameterName || s.parameter || s.name || '',
      s.parameter || s.parameterName || s.name || '',
      s.nominalValue !== undefined && s.nominalValue !== '' ? Number(s.nominalValue) : null,
      s.lowerLimit !== undefined && s.lowerLimit !== '' ? Number(s.lowerLimit) : null,
      s.upperLimit !== undefined && s.upperLimit !== '' ? Number(s.upperLimit) : null,
      s.standardValue !== undefined && s.standardValue !== '' ? Number(s.standardValue) : null,
      s.tolerance || '',
      s.unit || '',
      s.isActive !== undefined ? s.isActive : true,
    ]
  );
  return mapStandardRow(r.rows[0]);
}

// Master Data Read & Write Authorization Guards
const requireMasterReadAccess = [ensureDatabaseMiddleware, authenticateToken, requireAnyModule(GRANTABLE_MODULES)];
const requireMasterWriteAccess = [ensureDatabaseMiddleware, authenticateToken, requireModule('MASTERS')];

// Departments
app.get('/api/departments', ...requireMasterReadAccess, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM departments ORDER BY order_index ASC, name ASC');
    res.json(r.rows.map(mapDepartmentRow));
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/departments', ...requireMasterWriteAccess, async (req, res) => {
  const d = req.body;
  if (!d.code || !d.name) return res.status(400).json({ success: false, message: 'code and name required' });
  try {
    const dept = await upsertDepartment(pool, d);
    res.json({ success: true, department: dept });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/departments/:id', ...requireMasterWriteAccess, async (req, res) => {
  try {
    await pool.query('DELETE FROM departments WHERE id = $1 OR code = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// Sections
app.get('/api/sections', ...requireMasterReadAccess, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM sections ORDER BY name ASC');
    res.json(r.rows.map(mapSectionRow));
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/sections', ...requireMasterWriteAccess, async (req, res) => {
  const s = req.body;
  if (!s.code || !s.name) return res.status(400).json({ success: false, message: 'code and name required' });
  try {
    const section = await upsertSection(pool, s);
    res.json({ success: true, section });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/sections/:id', ...requireMasterWriteAccess, async (req, res) => {
  try {
    await pool.query('DELETE FROM sections WHERE id = $1 OR code = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// Machines
app.get('/api/machines', ...requireMasterReadAccess, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM machines ORDER BY name ASC');
    res.json(r.rows.map(mapMachineRow));
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/machines', ...requireMasterWriteAccess, async (req, res) => {
  const m = req.body;
  if (!m.code || !m.name) return res.status(400).json({ success: false, message: 'code and name required' });
  try {
    const machine = await upsertMachine(pool, m);
    res.json({ success: true, machine });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/machines/:id', ...requireMasterWriteAccess, async (req, res) => {
  try {
    await pool.query('DELETE FROM machines WHERE id = $1 OR code = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// Looms
app.get('/api/looms', ...requireMasterReadAccess, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM looms ORDER BY loom_no ASC');
    res.json(r.rows.map(mapLoomRow));
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/looms', ...requireMasterWriteAccess, async (req, res) => {
  const l = req.body;
  if (!l.code || !l.name) return res.status(400).json({ success: false, message: 'code and name required' });
  try {
    const loom = await upsertLoom(pool, l);
    res.json({ success: true, loom });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/looms/:id', ...requireMasterWriteAccess, async (req, res) => {
  try {
    await pool.query('DELETE FROM looms WHERE id = $1 OR code = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// Qualities
app.get('/api/qualities', ...requireMasterReadAccess, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM qualities ORDER BY name ASC');
    res.json(r.rows.map(mapQualityRow));
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/qualities', ...requireMasterWriteAccess, async (req, res) => {
  const q = req.body;
  if (!q.code || !q.name) return res.status(400).json({ success: false, message: 'code and name required' });
  try {
    const quality = await upsertQuality(pool, q);
    res.json({ success: true, quality });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/qualities/:id', ...requireMasterWriteAccess, async (req, res) => {
  try {
    await pool.query('DELETE FROM qualities WHERE id = $1 OR code = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// Standards
app.get('/api/standards', ...requireMasterReadAccess, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM quality_standards ORDER BY form_code ASC, parameter_name ASC');
    res.json(r.rows.map(mapStandardRow));
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/standards', ...requireMasterWriteAccess, async (req, res) => {
  const s = req.body;
  if (!s.formCode) return res.status(400).json({ success: false, message: 'formCode required' });
  try {
    const standard = await upsertStandard(pool, s);
    res.json({ success: true, standard });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/standards/:id', ...requireMasterWriteAccess, async (req, res) => {
  try {
    await pool.query('DELETE FROM quality_standards WHERE id = $1 OR standard_code = $1', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==============================================================================
// 12B. REPORT 2 MULTI-USER REMARKS & THREADED RESPONSE CYCLE APIS
// ==============================================================================

app.get('/api/report-remarks', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  try {
    const remarks = await fetchReportRemarksWithResponses(pool, 200);
    res.json({ success: true, remarks });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post(
  '/api/report-remarks',
  ensureDatabaseMiddleware,
  authenticateToken,
  requireAnyModule(['REPORTS_2', 'REPORTS']),
  async (req, res) => {
    const { formCode = 'ALL', formTitle = '', fromDate = '', toDate = '', remarkText } = req.body || {};
    const cleanText = typeof remarkText === 'string' ? remarkText.trim() : '';
    if (!cleanText) {
      return res.status(400).json({ success: false, message: 'Remark text is required.' });
    }

    const cleanFormCode = String(formCode || 'ALL').trim() || 'ALL';
    const cleanFormTitle = String(formTitle || '').trim();
    const cleanFrom = String(fromDate || '').trim();
    const cleanTo = String(toDate || '').trim();
    const remarkId = `rem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const actorName = req.user.display_name || req.user.username || 'SQC User';
    const actorRole = req.user.role || '';

    try {
      const insRes = await pool.query(
        `INSERT INTO report_remarks (
           id, form_code, form_title, from_date, to_date, remark_text, status,
           created_by_id, created_by_name, created_by_role,
           last_activity_by_id, last_activity_by_name, created_at, updated_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, 'OPEN',
           $7, $8, $9,
           $7, $8, NOW(), NOW()
         )
         RETURNING *`,
        [
          remarkId,
          cleanFormCode,
          cleanFormTitle,
          cleanFrom,
          cleanTo,
          cleanText,
          req.user.id,
          actorName,
          actorRole,
        ]
      );

      await logAuditEvent(pool, {
        entityType: 'REPORT_REMARK',
        entityId: remarkId,
        action: 'CREATE_REMARK',
        user: req.user,
        details: { formCode: cleanFormCode, fromDate: cleanFrom, toDate: cleanTo },
      });

      res.json({ success: true, remark: mapReportRemarkRow(insRes.rows[0], []) });
    } catch (err) {
      if (isPgConnectionError(err)) {
        isDatabaseConnected = false;
        lastDbError = err.message;
        return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
      }
      res.status(500).json({ success: false, message: err.message });
    }
  }
);

app.post('/api/report-remarks/:id/responses', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  const { id } = req.params;
  const cleanText = typeof req.body?.responseText === 'string' ? req.body.responseText.trim() : '';
  if (!cleanText) {
    return res.status(400).json({ success: false, message: 'Response text is required.' });
  }

  const actorName = req.user.display_name || req.user.username || 'SQC User';
  const actorRole = req.user.role || '';
  const respId = `remr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const remRes = await client.query(`SELECT * FROM report_remarks WHERE id = $1 LIMIT 1`, [id]);
      if (remRes.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(404).json({ success: false, message: 'Report remark not found.' });
      }
      if (remRes.rows[0].status === 'CLOSED') {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'This remark has already been closed by its creator.' });
      }

      await client.query(
        `INSERT INTO report_remark_responses (id, remark_id, user_id, user_name, user_role, response_text, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
        [respId, id, req.user.id, actorName, actorRole, cleanText]
      );

      const updRem = await client.query(
        `UPDATE report_remarks
         SET updated_at = NOW(), last_activity_by_id = $2, last_activity_by_name = $3
         WHERE id = $1
         RETURNING *`,
        [id, req.user.id, actorName]
      );

      const allResp = await client.query(
        `SELECT * FROM report_remark_responses WHERE remark_id = $1 ORDER BY created_at ASC`,
        [id]
      );

      await logAuditEvent(client, {
        entityType: 'REPORT_REMARK',
        entityId: id,
        action: 'ADD_REMARK_RESPONSE',
        user: req.user,
        details: { responseId: respId, formCode: updRem.rows[0].form_code },
      });

      await client.query('COMMIT');
      res.json({
        success: true,
        remark: mapReportRemarkRow(updRem.rows[0], allResp.rows.map(mapReportRemarkResponseRow)),
      });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/report-remarks/:id/close', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  const { id } = req.params;
  const actorName = req.user.display_name || req.user.username || 'SQC User';

  try {
    const existingRes = await pool.query(`SELECT * FROM report_remarks WHERE id = $1 LIMIT 1`, [id]);
    if (existingRes.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Report remark not found.' });
    }
    const existing = existingRes.rows[0];
    const isCreator = existing.created_by_id === req.user.id;
    const isAdmin = isAdminRole(req.user.role);
    if (!isCreator && !isAdmin) {
      return res.status(403).json({
        success: false,
        message: 'Only the remark creator or an Admin can close this remark.',
      });
    }
    if (existing.status === 'CLOSED') {
      return res.status(409).json({
        success: false,
        message: 'This remark is already closed.',
      });
    }

    const upd = await pool.query(
      `UPDATE report_remarks
       SET status = 'CLOSED', closed_by_id = $2, closed_by_name = $3, closed_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND status = 'OPEN'
       RETURNING *`,
      [id, req.user.id, actorName]
    );
    if (upd.rows.length === 0) {
      return res.status(409).json({
        success: false,
        message: 'This remark is already closed.',
      });
    }
    const allResp = await pool.query(
      `SELECT * FROM report_remark_responses WHERE remark_id = $1 ORDER BY created_at ASC`,
      [id]
    );

    await logAuditEvent(pool, {
      entityType: 'REPORT_REMARK',
      entityId: id,
      action: 'CLOSE_REMARK',
      user: req.user,
      details: {
        formCode: existing.form_code,
        closedByRole: req.user.role,
        closedByAdminOverride: isAdmin && !isCreator,
      },
    });

    res.json({
      success: true,
      remark: mapReportRemarkRow(upd.rows[0], allResp.rows.map(mapReportRemarkResponseRow)),
    });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==============================================================================
// 12C. CELL-WISE HOD REMARKS, CORRECTION REQUEST & NOTIFICATION API ROUTES
// ==============================================================================
app.get('/api/cell-corrections', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  try {
    const [corrections, notifications] = await Promise.all([
      fetchCellCorrectionsForUser(pool, req.user, 500),
      fetchCellCorrectionNotificationsForUser(pool, req.user.id, 150),
    ]);
    const unreadCount = notifications.filter(n => !n.isRead && !n.isResolved).length;
    res.json({ success: true, corrections, notifications, unreadCount });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/cell-corrections/assignees', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  if (!isAdminRole(req.user.role) && !isHodRole(req.user.role)) {
    return res.status(403).json({ success: false, message: 'Only HOD or Admin can view assignee directory.' });
  }
  try {
    const uRes = await pool.query(
      `SELECT id, display_name, username, role, department_name
       FROM users
       WHERE is_active = TRUE
       ORDER BY display_name ASC`
    );
    res.json({
      success: true,
      users: uRes.rows.map(u => ({
        id: u.id,
        displayName: u.display_name || u.username,
        role: u.role,
        departmentName: u.department_name || '',
      })),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/cell-corrections', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  if (!isAdminRole(req.user.role) && !isHodRole(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Only authorized HOD or Admin users can raise cell-level correction requests.',
    });
  }
  const {
    recordId,
    fieldId,
    fieldPath,
    readingIndex,
    columnLabel,
    originalValue,
    suggestedValue,
    hodRemarks,
    priority,
    assignedToId,
    batchNo,
    selectorName,
    reportDate,
    shiftId,
    shiftName,
    isEditable,
  } = req.body || {};

  const cleanRemarks = String(hodRemarks || '').trim();
  if (!recordId || !fieldId || !fieldPath || !columnLabel || !cleanRemarks) {
    return res.status(400).json({
      success: false,
      message: 'Permanent record ID, column/field info, and HOD remarks are required.',
    });
  }

  const allowedPriorities = new Set(['NORMAL', 'HIGH', 'URGENT']);
  const safePriority = allowedPriorities.has(String(priority || '').toUpperCase())
    ? String(priority).toUpperCase()
    : 'NORMAL';

  const safeReadingIndex =
    readingIndex !== null && readingIndex !== undefined && Number.isInteger(Number(readingIndex)) && Number(readingIndex) >= 0
      ? Number(readingIndex)
      : null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const insRes = await client.query(`SELECT * FROM inspections WHERE id = $1 LIMIT 1`, [String(recordId)]);
    if (insRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Inspection record not found.' });
    }
    const insRow = insRes.rows[0];
    if (!canAccessInspectionRow(req.user, insRow)) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Access Denied: Record is outside your authorized scope.' });
    }

    // Duplicate double-click guard (within last 10 seconds for exact same record + field + remarks + actor)
    const dupKey = `${req.user.id}|${insRow.id}|${fieldId}|${cleanRemarks.toLowerCase().slice(0, 80)}`;
    const dupCheck = await client.query(
      `SELECT id FROM cell_correction_requests
       WHERE duplicate_key = $1 AND created_at > NOW() - INTERVAL '10 seconds'
       LIMIT 1`,
      [dupKey]
    );
    if (dupCheck.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: 'Duplicate correction request detected. Please wait a moment before submitting again.',
      });
    }

    // Auto-identify assignee from record if not explicitly provided
    let targetUserId = String(assignedToId || insRow.inspector_id || '').trim();
    let targetUserName = String(insRow.inspector_name || insRow.created_by || 'Data Entry User').trim();
    if (targetUserId) {
      const uRes = await client.query(`SELECT id, display_name, username FROM users WHERE id = $1 LIMIT 1`, [targetUserId]);
      if (uRes.rows[0]) {
        targetUserId = uRes.rows[0].id;
        targetUserName = uRes.rows[0].display_name || uRes.rows[0].username || targetUserName;
      }
    }

    const cntRes = await client.query(`SELECT COUNT(*)::int AS cnt FROM cell_correction_requests`);
    const nextNum = (cntRes.rows[0]?.cnt || 0) + 1;
    const year = new Date().getFullYear();
    const correctionCode = `COR-${year}-${String(nextNum).padStart(4, '0')}`;
    const id = `cc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const actorName = req.user.display_name || req.user.username || 'HOD';
    const formData = parseJsonSafe(insRow.form_data, {});

    const resolvedBatchNo = String(batchNo ?? formData.batchNo ?? '').trim();
    const resolvedSelector = String(selectorName ?? formData.selectorName ?? '').trim();
    const resolvedDate = String(reportDate || insRow.inspection_date || '').trim();
    const resolvedShiftId = String(shiftId || insRow.shift_id || '').trim();
    const resolvedShiftName = String(shiftName || insRow.shift_name || resolvedShiftId || '').trim();
    const cleanOrig = String(originalValue ?? '');
    const cleanSugg = String(suggestedValue ?? '');
    const editableFlag = isEditable !== false && fieldPath !== 'result' && !String(fieldPath).startsWith('summaryMetrics.');
    const dueIntervalHours = safePriority === 'URGENT' ? 4 : safePriority === 'HIGH' ? 12 : 24;

    await client.query(
      `INSERT INTO cell_correction_requests (
         id, correction_code, record_id, inspection_no, form_code, form_title,
         report_date, shift_id, shift_name, batch_no, selector_name,
         field_id, field_path, reading_index, column_label,
         original_value, suggested_value, hod_remarks, priority, status, is_editable,
         requested_by_id, requested_by_name, requested_by_role,
         assigned_to_id, assigned_to_name, due_at, duplicate_key, created_at, updated_at
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9, $10, $11,
         $12, $13, $14, $15,
         $16, $17, $18, $19, 'PENDING', $20,
         $21, $22, $23,
         $24, $25, NOW() + make_interval(hours => $26::int), $27, NOW(), NOW()
       )`,
      [
        id,
        correctionCode,
        insRow.id,
        insRow.inspection_no || '',
        insRow.form_code,
        insRow.form_title || insRow.form_code,
        resolvedDate,
        resolvedShiftId,
        resolvedShiftName,
        resolvedBatchNo,
        resolvedSelector,
        String(fieldId).slice(0, 120),
        String(fieldPath).slice(0, 180),
        safeReadingIndex,
        String(columnLabel).slice(0, 150),
        cleanOrig,
        cleanSugg,
        cleanRemarks,
        safePriority,
        editableFlag,
        req.user.id,
        actorName,
        req.user.role,
        targetUserId,
        targetUserName,
        dueIntervalHours,
        dupKey,
      ]
    );

    await client.query(
      `INSERT INTO cell_correction_history (id, correction_id, action, actor_id, actor_name, actor_role, previous_value, new_value, message, created_at)
       VALUES ($1, $2, 'CREATED', $3, $4, $5, $6, $7, $8, NOW())`,
      [
        `cch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        id,
        req.user.id,
        actorName,
        req.user.role,
        cleanOrig,
        cleanSugg || null,
        cleanRemarks,
      ]
    );

    if (targetUserId) {
      await client.query(
        `INSERT INTO cell_correction_notifications (id, correction_id, user_id, title, message, is_read, is_resolved, created_at)
         VALUES ($1, $2, $3, $4, $5, FALSE, FALSE, NOW())`,
        [
          `ccn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          targetUserId,
          `${safePriority === 'URGENT' ? 'Urgent ' : ''}Correction Required: ${insRow.form_code}`,
          `${actorName} flagged ${columnLabel}${resolvedBatchNo ? ` (Batch ${resolvedBatchNo})` : ''}: "${cleanRemarks.slice(0, 120)}"`,
        ]
      );
    }

    await logAuditEvent(client, {
      entityType: 'CELL_CORRECTION',
      entityId: id,
      action: 'CREATE_CORRECTION',
      user: req.user,
      details: {
        correctionCode,
        recordId: insRow.id,
        formCode: insRow.form_code,
        columnLabel,
        priority: safePriority,
        assignedToId: targetUserId,
      },
    });

    const created = await fetchSingleCellCorrection(client, id);
    await client.query('COMMIT');
    res.json({ success: true, correction: created });
  } catch (err) {
    await client.query('ROLLBACK');
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/cell-corrections/:id/remark', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  const { id } = req.params;
  const cleanMsg = String(req.body?.message || '').trim();
  if (!cleanMsg) {
    return res.status(400).json({ success: false, message: 'Remark message cannot be empty.' });
  }
  const actorName = req.user.display_name || req.user.username || 'SQC User';
  const admin = isAdminRole(req.user.role);
  const hod = isHodRole(req.user.role);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exRes = await client.query(`SELECT * FROM cell_correction_requests WHERE id = $1 LIMIT 1`, [id]);
    if (exRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Correction request not found.' });
    }
    const existing = exRes.rows[0];
    const isAssigned = existing.assigned_to_id === req.user.id;
    const isRequester = existing.requested_by_id === req.user.id;
    if (!admin && !hod && !isAssigned && !isRequester) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Not authorized to comment on this correction request.' });
    }

    await client.query(
      `INSERT INTO cell_correction_history (id, correction_id, action, actor_id, actor_name, actor_role, message, created_at)
       VALUES ($1, $2, 'REMARK', $3, $4, $5, $6, NOW())`,
      [
        `cch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        id,
        req.user.id,
        actorName,
        req.user.role,
        cleanMsg,
      ]
    );
    await client.query(`UPDATE cell_correction_requests SET updated_at = NOW() WHERE id = $1`, [id]);

    // Notify counterpart
    const notifyUserId = req.user.id === existing.assigned_to_id ? existing.requested_by_id : existing.assigned_to_id;
    if (notifyUserId && notifyUserId !== req.user.id) {
      await client.query(
        `INSERT INTO cell_correction_notifications (id, correction_id, user_id, title, message, is_read, is_resolved, created_at)
         VALUES ($1, $2, $3, $4, $5, FALSE, FALSE, NOW())`,
        [
          `ccn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          notifyUserId,
          `New Remark: ${existing.form_code} (${existing.column_label})`,
          `${actorName}: "${cleanMsg.slice(0, 120)}"`,
        ]
      );
    }

    const updated = await fetchSingleCellCorrection(client, id);
    await client.query('COMMIT');
    res.json({ success: true, correction: updated });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/cell-corrections/:id/submit', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  const { id } = req.params;
  const correctedValue = String(req.body?.correctedValue ?? '').trim();
  const userReply = String(req.body?.userReply || '').trim();
  if (correctedValue === '' && !userReply) {
    return res.status(400).json({ success: false, message: 'Please enter a corrected value or explanation.' });
  }
  const actorName = req.user.display_name || req.user.username || 'SQC User';
  const admin = isAdminRole(req.user.role);
  const hod = isHodRole(req.user.role);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exRes = await client.query(`SELECT * FROM cell_correction_requests WHERE id = $1 LIMIT 1`, [id]);
    if (exRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Correction request not found.' });
    }
    const existing = exRes.rows[0];
    const isAssigned = existing.assigned_to_id === req.user.id;
    const insOwnerRes = await client.query(`SELECT inspector_id FROM inspections WHERE id = $1 LIMIT 1`, [existing.record_id]);
    const isRecordOwner = insOwnerRes.rows[0]?.inspector_id === req.user.id;
    if (!admin && !hod && !isAssigned && !isRecordOwner) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'Only the assigned user can submit a correction for this request.' });
    }
    if (!existing.is_editable) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, message: 'This calculated/system cell cannot be edited directly.' });
    }
    if (existing.status === 'APPROVED') {
      await client.query('ROLLBACK');
      return res.status(409).json({ success: false, message: 'This correction is already approved and resolved.' });
    }

    await client.query(
      `UPDATE cell_correction_requests
       SET corrected_value = $2, user_reply = $3, status = 'CORRECTED', corrected_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [id, correctedValue, userReply]
    );

    await client.query(
      `INSERT INTO cell_correction_history (id, correction_id, action, actor_id, actor_name, actor_role, previous_value, new_value, message, created_at)
       VALUES ($1, $2, 'CORRECTED', $3, $4, $5, $6, $7, $8, NOW())`,
      [
        `cch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        id,
        req.user.id,
        actorName,
        req.user.role,
        existing.original_value,
        correctedValue,
        userReply || 'Submitted correction for HOD verification.',
      ]
    );

    // Mark user's previous pending notification read; notify requesting HOD
    await client.query(
      `UPDATE cell_correction_notifications SET is_read = TRUE, read_at = NOW() WHERE correction_id = $1 AND user_id = $2`,
      [id, req.user.id]
    );

    if (existing.requested_by_id && existing.requested_by_id !== req.user.id) {
      await client.query(
        `INSERT INTO cell_correction_notifications (id, correction_id, user_id, title, message, is_read, is_resolved, created_at)
         VALUES ($1, $2, $3, $4, $5, FALSE, FALSE, NOW())`,
        [
          `ccn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          existing.requested_by_id,
          `Awaiting Approval: ${existing.form_code} (${existing.column_label})`,
          `${actorName} corrected "${existing.original_value}" → "${correctedValue}" for review.`,
        ]
      );
    }

    await logAuditEvent(client, {
      entityType: 'CELL_CORRECTION',
      entityId: id,
      action: 'SUBMIT_CORRECTION',
      user: req.user,
      details: {
        correctionCode: existing.correction_code,
        originalValue: existing.original_value,
        correctedValue,
      },
    });

    const updated = await fetchSingleCellCorrection(client, id);
    await client.query('COMMIT');
    res.json({ success: true, correction: updated });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/cell-corrections/:id/verify', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  if (!isAdminRole(req.user.role) && !isHodRole(req.user.role)) {
    return res.status(403).json({
      success: false,
      message: 'Only authorized HOD or Admin users can approve, reject, or reopen corrections.',
    });
  }
  const { id } = req.params;
  const action = String(req.body?.action || '').toUpperCase();
  const message = String(req.body?.message || '').trim();
  const recalculatedMetrics = req.body?.recalculatedMetrics;
  const recalculatedResult = req.body?.recalculatedResult;

  if (!['APPROVE', 'REJECT', 'REQUEST_FURTHER', 'REOPEN'].includes(action)) {
    return res.status(400).json({ success: false, message: 'Invalid verification action.' });
  }

  const actorName = req.user.display_name || req.user.username || 'HOD';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exRes = await client.query(`SELECT * FROM cell_correction_requests WHERE id = $1 LIMIT 1`, [id]);
    if (exRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Correction request not found.' });
    }
    const existing = exRes.rows[0];
    if (!isAdminRole(req.user.role) && sanitizeDataScope(req.user.data_scope, req.user.role) !== 'ALL') {
      const scopeRes = await client.query(`SELECT * FROM inspections WHERE id = $1 LIMIT 1`, [existing.record_id]);
      if (scopeRes.rows[0] && !canAccessInspectionRow(req.user, scopeRes.rows[0]) && existing.requested_by_id !== req.user.id) {
        await client.query('ROLLBACK');
        return res.status(403).json({ success: false, message: 'Access Denied: Correction record is outside your authorized scope.' });
      }
    }
    let updatedInspection = null;

    if (action === 'APPROVE') {
      if (existing.status !== 'CORRECTED' && existing.status !== 'PENDING') {
        await client.query('ROLLBACK');
        return res.status(409).json({ success: false, message: 'Only pending or submitted corrections can be approved.' });
      }
      const valueToCommit =
        existing.corrected_value !== null && existing.corrected_value !== undefined && String(existing.corrected_value) !== ''
          ? existing.corrected_value
          : existing.suggested_value;

      if (valueToCommit === null || valueToCommit === undefined || String(valueToCommit) === '') {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, message: 'No corrected value available to approve.' });
      }

      const insRes = await client.query(`SELECT * FROM inspections WHERE id = $1 LIMIT 1`, [existing.record_id]);
      if (insRes.rows.length > 0) {
        const insRow = insRes.rows[0];
        const patched = applyCorrectionValueToInspection(
          insRow,
          existing.field_path,
          existing.reading_index,
          valueToCommit,
          existing.form_code,
          recalculatedMetrics,
          recalculatedResult
        );

        const nextPayload = normalizeInspectionPayload({
          ...mapInspectionRow(insRow),
          formData: patched.formData,
          readingRows: patched.readingRows,
          summaryMetrics: patched.summaryMetrics,
          result: patched.result,
          qualityName: patched.qualityName,
          correctionRemarks: message || existing.hod_remarks,
          version: Number(insRow.version || 1) + 1,
          updatedBy: actorName,
        });
        const saved = await upsertInspectionAndFormTable(client, nextPayload);
        updatedInspection = saved.inspection;
      }

      await client.query(
        `UPDATE cell_correction_requests
         SET status = 'APPROVED', corrected_value = $2, resolved_by_id = $3, resolved_by_name = $4, resolved_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [id, String(valueToCommit), req.user.id, actorName]
      );
      await client.query(
        `UPDATE cell_correction_notifications SET is_resolved = TRUE, is_read = TRUE, read_at = COALESCE(read_at, NOW()) WHERE correction_id = $1`,
        [id]
      );
      await client.query(
        `INSERT INTO cell_correction_history (id, correction_id, action, actor_id, actor_name, actor_role, previous_value, new_value, message, created_at)
         VALUES ($1, $2, 'APPROVED', $3, $4, $5, $6, $7, $8, NOW())`,
        [
          `cch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          req.user.id,
          actorName,
          req.user.role,
          existing.original_value,
          String(valueToCommit),
          message || 'Correction verified and approved. Report record updated.',
        ]
      );
    } else if (action === 'REJECT') {
      await client.query(
        `UPDATE cell_correction_requests SET status = 'REJECTED', updated_at = NOW() WHERE id = $1`,
        [id]
      );
      await client.query(
        `INSERT INTO cell_correction_history (id, correction_id, action, actor_id, actor_name, actor_role, message, created_at)
         VALUES ($1, $2, 'REJECTED', $3, $4, $5, $6, NOW())`,
        [
          `cch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          req.user.id,
          actorName,
          req.user.role,
          message || 'Correction rejected by HOD.',
        ]
      );
      if (existing.assigned_to_id) {
        await client.query(
          `INSERT INTO cell_correction_notifications (id, correction_id, user_id, title, message, is_read, is_resolved, created_at)
           VALUES ($1, $2, $3, $4, $5, FALSE, FALSE, NOW())`,
          [
            `ccn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            id,
            existing.assigned_to_id,
            `Correction Rejected: ${existing.form_code} (${existing.column_label})`,
            message || `${actorName} rejected your submitted correction.`,
          ]
        );
      }
    } else if (action === 'REQUEST_FURTHER') {
      const nextRemarks = message || existing.hod_remarks;
      await client.query(
        `UPDATE cell_correction_requests
         SET status = 'PENDING', hod_remarks = $2, due_at = NOW() + INTERVAL '24 hours', updated_at = NOW()
         WHERE id = $1`,
        [id, nextRemarks]
      );
      await client.query(
        `INSERT INTO cell_correction_history (id, correction_id, action, actor_id, actor_name, actor_role, message, created_at)
         VALUES ($1, $2, 'FURTHER_CORRECTION', $3, $4, $5, $6, NOW())`,
        [
          `cch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          req.user.id,
          actorName,
          req.user.role,
          message || 'Further correction requested by HOD.',
        ]
      );
      if (existing.assigned_to_id) {
        await client.query(
          `INSERT INTO cell_correction_notifications (id, correction_id, user_id, title, message, is_read, is_resolved, created_at)
           VALUES ($1, $2, $3, $4, $5, FALSE, FALSE, NOW())`,
          [
            `ccn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            id,
            existing.assigned_to_id,
            `Further Correction Requested: ${existing.form_code}`,
            message || `${actorName} requested an update on ${existing.column_label}.`,
          ]
        );
      }
    } else if (action === 'REOPEN') {
      await client.query(
        `UPDATE cell_correction_requests
         SET status = 'PENDING', resolved_by_id = NULL, resolved_by_name = NULL, resolved_at = NULL,
             reopened_count = COALESCE(reopened_count, 0) + 1, due_at = NOW() + INTERVAL '24 hours', updated_at = NOW()
         WHERE id = $1`,
        [id]
      );
      await client.query(
        `INSERT INTO cell_correction_history (id, correction_id, action, actor_id, actor_name, actor_role, message, created_at)
         VALUES ($1, $2, 'REOPENED', $3, $4, $5, $6, NOW())`,
        [
          `cch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          id,
          req.user.id,
          actorName,
          req.user.role,
          message || 'Correction request reopened by HOD.',
        ]
      );
      if (existing.assigned_to_id) {
        await client.query(
          `INSERT INTO cell_correction_notifications (id, correction_id, user_id, title, message, is_read, is_resolved, created_at)
           VALUES ($1, $2, $3, $4, $5, FALSE, FALSE, NOW())`,
          [
            `ccn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            id,
            existing.assigned_to_id,
            `Reopened Correction: ${existing.form_code} (${existing.column_label})`,
            message || `${actorName} reopened this correction request.`,
          ]
        );
      }
    }

    await logAuditEvent(client, {
      entityType: 'CELL_CORRECTION',
      entityId: id,
      action: `VERIFY_${action}`,
      user: req.user,
      details: { correctionCode: existing.correction_code, message },
    });

    const updated = await fetchSingleCellCorrection(client, id);
    await client.query('COMMIT');
    res.json({ success: true, correction: updated, updatedInspection });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/cell-corrections/:id/reassign', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  if (!isAdminRole(req.user.role) && !isHodRole(req.user.role)) {
    return res.status(403).json({ success: false, message: 'Only HOD or Admin can reassign correction requests.' });
  }
  const { id } = req.params;
  const targetUserId = String(req.body?.assignedToId || '').trim();
  if (!targetUserId) {
    return res.status(400).json({ success: false, message: 'Assignee user ID is required.' });
  }
  const actorName = req.user.display_name || req.user.username || 'HOD';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const uRes = await client.query(`SELECT id, display_name, username FROM users WHERE id = $1 AND is_active = TRUE LIMIT 1`, [targetUserId]);
    if (uRes.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Target user not found or inactive.' });
    }
    const targetName = uRes.rows[0].display_name || uRes.rows[0].username;
    const exCheck = await client.query(`SELECT * FROM cell_correction_requests WHERE id = $1 LIMIT 1`, [id]);
    if (exCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Correction request not found.' });
    }
    if (!isAdminRole(req.user.role) && sanitizeDataScope(req.user.data_scope, req.user.role) !== 'ALL') {
      const scopeRes = await client.query(`SELECT * FROM inspections WHERE id = $1 LIMIT 1`, [exCheck.rows[0].record_id]);
      if (scopeRes.rows[0] && !canAccessInspectionRow(req.user, scopeRes.rows[0]) && exCheck.rows[0].requested_by_id !== req.user.id) {
        await client.query('ROLLBACK');
        return res.status(403).json({ success: false, message: 'Access Denied: Correction record is outside your authorized scope.' });
      }
    }
    const upd = await client.query(
      `UPDATE cell_correction_requests SET assigned_to_id = $2, assigned_to_name = $3, updated_at = NOW() WHERE id = $1 RETURNING *`,
      [id, targetUserId, targetName]
    );
    if (upd.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, message: 'Correction request not found.' });
    }
    await client.query(
      `INSERT INTO cell_correction_history (id, correction_id, action, actor_id, actor_name, actor_role, message, created_at)
       VALUES ($1, $2, 'REASSIGNED', $3, $4, $5, $6, NOW())`,
      [
        `cch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        id,
        req.user.id,
        actorName,
        req.user.role,
        `Reassigned to ${targetName}.`,
      ]
    );
    await client.query(
      `INSERT INTO cell_correction_notifications (id, correction_id, user_id, title, message, is_read, is_resolved, created_at)
       VALUES ($1, $2, $3, $4, $5, FALSE, FALSE, NOW())`,
      [
        `ccn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        id,
        targetUserId,
        `Assigned Correction: ${upd.rows[0].form_code} (${upd.rows[0].column_label})`,
        `${actorName} assigned this correction request to you.`,
      ]
    );
    const updated = await fetchSingleCellCorrection(client, id);
    await client.query('COMMIT');
    res.json({ success: true, correction: updated });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ success: false, message: err.message });
  } finally {
    client.release();
  }
});

app.post('/api/cell-corrections/notifications/read', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  const notifId = req.body?.notificationId ? String(req.body.notificationId) : null;
  try {
    if (notifId) {
      await pool.query(
        `UPDATE cell_correction_notifications SET is_read = TRUE, read_at = NOW() WHERE id = $1 AND user_id = $2`,
        [notifId, req.user.id]
      );
    } else {
      await pool.query(
        `UPDATE cell_correction_notifications SET is_read = TRUE, read_at = NOW() WHERE user_id = $1 AND is_read = FALSE`,
        [req.user.id]
      );
    }
    const notifications = await fetchCellCorrectionNotificationsForUser(pool, req.user.id, 150);
    res.json({ success: true, notifications, unreadCount: notifications.filter(n => !n.isRead).length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Full Combined Snapshot Sync (/api/all-data) - Strictly Scoped Per Authenticated User
app.get('/api/all-data', ensureDatabaseMiddleware, authenticateToken, async (req, res) => {
  try {
    const admin = isAdminRole(req.user.role);
    const hasAnyGranted = admin || hasAnyModuleAccess(req.user, GRANTABLE_MODULES);
    const canViewInspections = admin || hasAnyModuleAccess(req.user, ['DASHBOARD', 'INSPECTIONS', 'APPROVALS', 'REPORTS', 'REPORTS_2']);

    if (canViewInspections) {
      await syncAllFormTablesToInspections(pool);
    }

    const insParams = [];
    const insScopeSql = canViewInspections ? buildInspectionScopeWhere(req.user, insParams) : ' AND 1=0';

    const [u, perms, d, s, m, l, q, std, ins, appSet, reportRemarks, cellCorrections, cellCorrectionNotifications] = await Promise.all([
      admin
        ? pool.query('SELECT id, username, employee_code, display_name, email, role, department_id, department_name, phone, is_active, can_edit_entries, can_delete_entries, permitted_modules, data_scope, connection_mode, token_version, created_at, updated_at FROM users ORDER BY display_name ASC')
        : Promise.resolve({ rows: [] }),
      admin
        ? pool.query('SELECT user_id, form_code FROM user_form_permissions')
        : Promise.resolve({ rows: [] }),
      hasAnyGranted ? pool.query('SELECT * FROM departments ORDER BY order_index ASC, name ASC') : Promise.resolve({ rows: [] }),
      hasAnyGranted ? pool.query('SELECT * FROM sections ORDER BY name ASC') : Promise.resolve({ rows: [] }),
      hasAnyGranted ? pool.query('SELECT * FROM machines ORDER BY name ASC') : Promise.resolve({ rows: [] }),
      hasAnyGranted ? pool.query('SELECT * FROM looms ORDER BY loom_no ASC') : Promise.resolve({ rows: [] }),
      hasAnyGranted ? pool.query('SELECT * FROM qualities ORDER BY name ASC') : Promise.resolve({ rows: [] }),
      hasAnyGranted ? pool.query('SELECT * FROM quality_standards ORDER BY form_code ASC') : Promise.resolve({ rows: [] }),
      canViewInspections
        ? pool.query(`SELECT * FROM inspections WHERE 1=1 ${insScopeSql} ORDER BY created_at DESC LIMIT 2000`, insParams)
        : Promise.resolve({ rows: [] }),
      pool.query(`SELECT value FROM system_settings WHERE key = 'app_settings' LIMIT 1`),
      fetchReportRemarksWithResponses(pool, 200),
      fetchCellCorrectionsForUser(pool, req.user, 500),
      fetchCellCorrectionNotificationsForUser(pool, req.user.id, 150),
    ]);

    const permsMap = {};
    perms.rows.forEach(p => {
      if (!permsMap[p.user_id]) permsMap[p.user_id] = [];
      permsMap[p.user_id].push(p.form_code);
    });

    const settingsVal = appSet.rows[0]?.value ? parseJsonSafe(appSet.rows[0].value, null) : null;

    const payload = {
      users: admin ? u.rows.map(row => mapUserRow(row, permsMap[row.id] || [])) : [],
      departments: d.rows.map(mapDepartmentRow),
      sections: s.rows.map(mapSectionRow),
      machines: m.rows.map(mapMachineRow),
      looms: l.rows.map(mapLoomRow),
      qualities: q.rows.map(mapQualityRow),
      standards: std.rows.map(mapStandardRow),
      inspections: ins.rows.map(mapInspectionRow),
      reportRemarks,
      cellCorrections,
      cellCorrectionNotifications,
      settings: settingsVal,
    };

    res.json({
      success: true,
      ...payload,
      data: payload,
      maintenanceMode: maintenanceState,
      serverTime: new Date().toISOString(),
    });
  } catch (err) {
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(500).json({ success: false, message: err.message });
  }
});

// Bulk Push Sync handler (Admin-only)
async function handleBulkSync(req, res) {
  const { users, departments, sections, machines, looms, qualities, standards, inspections } = req.body || {};
  try {
    const client = await pool.connect();
    const counts = {
      users: 0,
      departments: 0,
      sections: 0,
      machines: 0,
      looms: 0,
      qualities: 0,
      standards: 0,
      inspections: 0,
    };

    try {
      await client.query('BEGIN');

      if (Array.isArray(users)) {
        for (const u of users) {
          if (!u || (!u.displayName && !u.username)) continue;
          // Skip inserting new users via bulk sync if they don't carry a password/existing record
          const exists = await client.query(
            `SELECT id FROM users WHERE id = $1 OR LOWER(username) = LOWER($2) LIMIT 1`,
            [u.id || '', u.username || '']
          );
          if (exists.rows.length === 0 && !u.password) continue;
          await upsertUserRecord(client, u, req.user.id);
          counts.users++;
        }
      }
      if (Array.isArray(departments)) {
        for (const d of departments) {
          if (!d || !d.code || !d.name) continue;
          await upsertDepartment(client, d);
          counts.departments++;
        }
      }
      if (Array.isArray(sections)) {
        for (const s of sections) {
          if (!s || !s.code || !s.name) continue;
          await upsertSection(client, s);
          counts.sections++;
        }
      }
      if (Array.isArray(machines)) {
        for (const m of machines) {
          if (!m || !m.code || !m.name) continue;
          await upsertMachine(client, m);
          counts.machines++;
        }
      }
      if (Array.isArray(looms)) {
        for (const l of looms) {
          if (!l || !l.code || !l.name) continue;
          await upsertLoom(client, l);
          counts.looms++;
        }
      }
      if (Array.isArray(qualities)) {
        for (const q of qualities) {
          if (!q || !q.code || !q.name) continue;
          await upsertQuality(client, q);
          counts.qualities++;
        }
      }
      if (Array.isArray(standards)) {
        for (const st of standards) {
          if (!st || !st.formCode) continue;
          await upsertStandard(client, st);
          counts.standards++;
        }
      }
      if (Array.isArray(inspections)) {
        for (const ins of inspections) {
          const norm = normalizeInspectionPayload(ins);
          if (!norm.inspectionNo || !norm.formCode) continue;
          await upsertInspectionAndFormTable(client, norm);
          counts.inspections++;
        }
      }

      await client.query('COMMIT');
      res.json({
        success: true,
        counts,
        message: `Synchronized ${counts.inspections} inspections (with dedicated form tables), ${counts.users} users, and masters to PostgreSQL.`,
      });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('❌ [Bulk Sync] Error:', err);
    if (isPgConnectionError(err)) {
      isDatabaseConnected = false;
      lastDbError = err.message;
      return res.status(503).json({ success: false, dbUnavailable: true, message: `PostgreSQL error: ${err.message}` });
    }
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
}

app.post('/api/sync/all', ensureDatabaseMiddleware, authenticateToken, requireAdmin, handleBulkSync);
app.post('/api/sync-all', ensureDatabaseMiddleware, authenticateToken, requireAdmin, handleBulkSync);

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    const infoRes = await pool.query(`SELECT current_database() AS db, current_user AS usr, version() AS ver`);
    const countIns = await pool.query(`SELECT COUNT(*) AS cnt FROM inspections`);
    const countUsers = await pool.query(`SELECT COUNT(*) AS cnt FROM users`);
    isDatabaseConnected = true;

    res.json({
      status: 'online',
      appName: 'SQC',
      serverHost: DB_HOST,
      database: infoRes.rows[0]?.db || DB_NAME,
      user: infoRes.rows[0]?.usr || 'postgres',
      postgresVersion: infoRes.rows[0]?.ver || '',
      databaseConnected: true,
      maintenanceMode: maintenanceState,
      stats: {
        inspections_count: Number(countIns.rows[0]?.cnt || 0),
        users_count: Number(countUsers.rows[0]?.cnt || 0),
      },
      port: PORT,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    isDatabaseConnected = false;
    res.status(503).json({
      status: 'degraded',
      appName: 'SQC',
      serverHost: DB_HOST,
      database: DB_NAME,
      databaseConnected: false,
      error: err.message,
      port: PORT,
      timestamp: new Date().toISOString(),
    });
  }
});

// ==============================================================================
// 13. SERVE STATIC FRONTEND BUILD (Single Combined Port 3001)
// ==============================================================================
const distPath = path.join(__dirname, 'dist');
if (fs.existsSync(distPath)) {
  console.log(`📂 Serving static production frontend from: ${distPath}`);
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
      res.sendFile(path.join(distPath, 'index.html'));
    }
  });
} else {
  app.get('/', (req, res) => {
    res.json({
      name: 'SQC Production API Server',
      status: 'active',
      server: DB_HOST,
      database: DB_NAME,
      port: PORT,
      note: 'Run `npm run build` to generate and serve the frontend web client on this port.',
    });
  });
}

// 14. Start Server & Graceful Shutdown
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log('==================================================================');
  console.log(`🚀 SQC Management System running on http://0.0.0.0:${PORT}`);
  console.log(`🖥️  Host Server : ${DB_HOST}`);
  console.log(`📦 Database    : "${DB_NAME}"`);
  console.log(`🌐 Public Port : ${PORT}`);
  console.log('==================================================================');
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`❌ Port ${PORT} is already in use by another process. Change PORT in .env so SQC does not conflict with other applications.`);
  } else {
    console.error('❌ HTTP Server Error:', err);
  }
  process.exit(1);
});

let isShuttingDown = false;
async function gracefulShutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n🛑 Received ${signal}. Shutting down SQC server cleanly...`);
  const forceExitTimer = setTimeout(() => {
    console.warn('⚠️ Forced shutdown after timeout.');
    process.exit(1);
  }, 5000);
  forceExitTimer.unref();

  server.close(async () => {
    try {
      await pool.end();
      console.log('✅ PostgreSQL pool closed cleanly.');
    } catch (e) {
      console.error('⚠️ Error closing PostgreSQL pool:', e?.message || e);
    }
    clearTimeout(forceExitTimer);
    process.exit(0);
  });
}

process.on('SIGINT', () => void gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => void gracefulShutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error('❌ Unhandled Promise Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err);
  void gracefulShutdown('uncaughtException');
});
