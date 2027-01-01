export type UserRole =
  | 'Admin'
  | 'HOD / Approver'
  | 'SQC Inspector / User'
  | 'Viewer / Auditor';

export type AppModule =
  | 'DASHBOARD'
  | 'INSPECTIONS'
  | 'APPROVALS'
  | 'REPORTS'
  | 'REPORTS_2'
  | 'MASTERS'
  | 'USERS'
  | 'AUDIT_LOGS'
  | 'SETTINGS';

export type DataScope = 'OWN' | 'DEPARTMENT' | 'ALL';

export type ConnectionMode = 'ONLINE' | 'OFFLINE';

export const CONNECTION_MODE_URLS: Record<ConnectionMode, string> = {
  ONLINE: 'http://115.187.60.183:3001/',
  OFFLINE: 'http://10.42.0.1:3001/',
};

export const GRANTABLE_MODULES: AppModule[] = [
  'DASHBOARD',
  'INSPECTIONS',
  'APPROVALS',
  'REPORTS',
  'REPORTS_2',
  'MASTERS',
];

export const ADMIN_ONLY_MODULES: AppModule[] = ['USERS', 'AUDIT_LOGS', 'SETTINGS'];

export const ALL_MODULES: AppModule[] = [...GRANTABLE_MODULES, ...ADMIN_ONLY_MODULES];

export const MODULE_DEFINITIONS: Array<{
  id: AppModule;
  label: string;
  description: string;
  adminOnly: boolean;
}> = [
  {
    id: 'DASHBOARD',
    label: 'Floor Dashboard',
    description: 'View live SQC KPIs, pass/fail status, and quick-launch permitted forms.',
    adminOnly: false,
  },
  {
    id: 'INSPECTIONS',
    label: 'Quality Forms & Inspections',
    description: 'Open inspection registry and enter data for explicitly granted quality forms.',
    adminOnly: false,
  },
  {
    id: 'APPROVALS',
    label: 'Approvals Workflow',
    description: 'Review, approve, return, or reject submitted floor inspections within scope.',
    adminOnly: false,
  },
  {
    id: 'REPORTS',
    label: 'Reports & Analytics',
    description: 'View SQC analytics, summary trends, and export authorized inspection data.',
    adminOnly: false,
  },
  {
    id: 'REPORTS_2',
    label: 'Report 2',
    description: 'View date & form printable SQC preview reports directly with collaborative team remarks.',
    adminOnly: false,
  },
  {
    id: 'MASTERS',
    label: 'Master Data',
    description: 'Access and manage departments, sections, machines, looms, qualities, and standards.',
    adminOnly: false,
  },
  {
    id: 'USERS',
    label: 'Users & Form Permissions',
    description: 'Admin-only: manage user accounts, module permissions, data scopes, and password resets.',
    adminOnly: true,
  },
  {
    id: 'AUDIT_LOGS',
    label: 'Audit Trail',
    description: 'Admin-only: inspect immutable authentication, permission, and inspection audit logs.',
    adminOnly: true,
  },
  {
    id: 'SETTINGS',
    label: 'System Settings',
    description: 'Admin-only: configure system parameters and toggle Maintenance Mode.',
    adminOnly: true,
  },
];

export type InspectionStatus = 'Draft' | 'Submitted' | 'Under Review' | 'Approved' | 'Rejected' | 'Returned';

export type InspectionResult = 'PASS' | 'WARNING' | 'FAIL';

export interface UserProfile {
  id: string;
  email: string;
  username?: string;
  passwordHash?: string;
  displayName: string;
  role: UserRole;
  departmentId?: string;
  departmentName?: string;
  employeeCode?: string;
  phone?: string;
  isActive: boolean;
  canEditEntries?: boolean;
  canDeleteEntries?: boolean;
  permittedModules?: AppModule[];
  permittedForms?: string[]; // Array of form codes e.g. ['FORM-01', 'FORM-02']. Empty by default for standard users.
  dataScope?: DataScope; // Explicit record visibility scope: 'OWN' (default), 'DEPARTMENT', or 'ALL'
  connectionMode?: ConnectionMode; // Android App server routing: 'ONLINE' or 'OFFLINE'
  serverUrl?: string; // Resolved Android App URL based on connectionMode
  tokenVersion?: number;
  createdAt: string;
  lastLoginAt?: string;
}

export interface MasterRecord {
  id: string;
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  [key: string]: any;
}

export interface Department extends MasterRecord {
  hodName?: string;
}

export interface Section extends MasterRecord {
  departmentId: string;
  departmentCode?: string;
}

export interface Machine extends MasterRecord {
  departmentId: string;
  sectionId?: string;
  machineType: string;
  speedStandard?: number;
  speedUnit?: string;
}

export interface Loom extends MasterRecord {
  loomType: 'Broad Loom' | 'Narrow Loom' | 'Circular' | 'STB' | 'Ordinary';
  shed?: string;
  standardRpm?: number;
}

export interface QualityMaster extends MasterRecord {
  nominalCount?: number;
  standardMR?: number;
  warpCount?: number;
  weftCount?: number;
  category?: string;
}

export interface ProductSpecification extends MasterRecord {
  qualityId: string;
  specifiedLengthCm?: number;
  specifiedWidthCm?: number;
  specifiedWeightGms?: number;
  specifiedPicks?: number;
  specifiedEnds?: number;
  nominalBaleWeightKg?: number;
}

export interface StandardDefinition extends MasterRecord {
  standardCode: string;
  formCode: string;
  departmentId: string;
  qualityId?: string;
  parameter: string;
  nominalValue: number;
  lowerLimit: number;
  upperLimit: number;
  tolerance: string;
  unit: string;
  effectiveFrom: string;
  effectiveTo?: string;
  revisionNumber: number;
  approvedBy: string;
}

export interface InspectionRecord {
  id: string;
  inspectionNo: string;
  formId: string;
  formCode: string; // e.g. "FORM-01" to "FORM-36"
  formTitle: string;
  departmentId: string;
  departmentName: string;
  sectionId?: string;
  shiftId: string;
  shiftName: string;
  qualityId: string;
  qualityName: string;
  productSpecId?: string;
  productSpecName?: string;
  machineId?: string;
  machineNo?: string;
  loomId?: string;
  loomNo?: string;
  godownId?: string;
  godownName?: string;
  inspectorId: string;
  inspectorName: string;
  inspectionDate: string;
  inspectionTime: string;
  status: InspectionStatus;
  result: InspectionResult;
  standardVersionId?: string;
  summaryMetrics?: Record<string, any>;
  formData: Record<string, any>;
  readingRows: Record<string, any>[];
  remarks?: string;
  correctionRemarks?: string;
  approvalRemarks?: string;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  submittedBy?: string;
  submittedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
}

export interface AuditLogItem {
  id: string;
  timestamp: string;
  userId: string;
  userEmail: string;
  userRole: string;
  action: 'LOGIN' | 'LOGOUT' | 'CREATE' | 'UPDATE' | 'SUBMIT' | 'APPROVE' | 'REJECT' | 'RETURN' | 'DELETE' | 'EXPORT' | 'SETTINGS';
  module: string;
  recordId?: string;
  details: string;
  previousState?: any;
  newState?: any;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  timestamp: string;
  read: boolean;
  linkUrl?: string;
  recipientRole?: UserRole;
  recipientUserId?: string;
}

export interface CustomerRecord {
  id?: number | string;
  name: string;
  email: string;
  phone?: string;
  created_at?: string;
}

export interface ApplicationSettings {
  companyName: string;
  companySubtitle: string;
  address: string;
  inspectionPrefix: string;
  financialYear: string;
  enableOfflineCache: boolean;
  requireDualApproval: boolean;
  autoApprovePass: boolean;
  // Local PostgreSQL & Cloudflare Tunnel Settings
  postgresApiUrl?: string;
  postgresApiKey?: string;
  enablePostgresSync?: boolean;
}

export interface ReportRemarkResponse {
  id: string;
  remarkId: string;
  userId: string;
  userName: string;
  userRole: string;
  responseText: string;
  createdAt: string;
}

export interface ReportRemark {
  id: string;
  formCode: string;
  formTitle: string;
  fromDate: string;
  toDate: string;
  remarkText: string;
  status: 'OPEN' | 'CLOSED';
  createdById: string;
  createdByName: string;
  createdByRole: string;
  lastActivityById: string;
  lastActivityByName: string;
  createdAt: string;
  updatedAt: string;
  closedById?: string;
  closedByName?: string;
  closedAt?: string;
  responses: ReportRemarkResponse[];
}

export type CellCorrectionPriority = 'NORMAL' | 'HIGH' | 'URGENT';

export type CellCorrectionStatus = 'PENDING' | 'CORRECTED' | 'APPROVED' | 'REJECTED';

export interface CellCorrectionHistoryItem {
  id: string;
  requestId: string;
  action:
    | 'CREATED'
    | 'REMARK'
    | 'SUBMITTED_CORRECTION'
    | 'APPROVED'
    | 'REJECTED'
    | 'REQUEST_FURTHER'
    | 'REOPENED'
    | 'REASSIGNED';
  actorId: string;
  actorName: string;
  actorRole: string;
  previousStatus?: CellCorrectionStatus | '';
  newStatus?: CellCorrectionStatus | '';
  previousValue?: string;
  newValue?: string;
  message: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface CellCorrectionRequest {
  id: string;
  requestCode: string;
  recordId: string;
  inspectionNo?: string;
  formCode: string;
  formTitle: string;
  departmentId?: string;
  departmentName?: string;
  reportDate: string;
  shiftId?: string;
  shiftName?: string;
  batchNo?: string;
  selectorName?: string;
  columnLabel: string;
  fieldId: string;
  fieldPath?: string;
  readingIndex?: number | null;
  isEditable: boolean;
  originalValue: string;
  suggestedValue?: string;
  correctedValue?: string;
  currentCommittedValue?: string;
  hodRemarks: string;
  userReply?: string;
  priority: CellCorrectionPriority;
  status: CellCorrectionStatus;
  requestedById: string;
  requestedByName: string;
  requestedByRole: string;
  assignedToId: string;
  assignedToName: string;
  assignedToRole?: string;
  correctedById?: string;
  correctedByName?: string;
  correctedAt?: string;
  resolvedById?: string;
  resolvedByName?: string;
  resolvedAt?: string;
  dueDate?: string;
  isOverdue: boolean;
  reopenedCount: number;
  createdAt: string;
  updatedAt: string;
  history: CellCorrectionHistoryItem[];
}

export interface CellCorrectionNotification {
  id: string;
  requestId: string;
  recipientUserId: string;
  title: string;
  message: string;
  notificationType:
    | 'CORRECTION_REQUESTED'
    | 'CORRECTION_SUBMITTED'
    | 'CORRECTION_APPROVED'
    | 'CORRECTION_REJECTED'
    | 'CORRECTION_FURTHER'
    | 'CORRECTION_REOPENED'
    | 'CORRECTION_REMARK'
    | 'CORRECTION_REASSIGNED';
  formCode: string;
  reportDate: string;
  shiftId?: string;
  shiftName?: string;
  recordId: string;
  fieldId: string;
  batchNo?: string;
  columnLabel: string;
  isRead: boolean;
  isResolved: boolean;
  createdAt: string;
  readAt?: string;
}

export interface CellCorrectionAssignee {
  id: string;
  displayName: string;
  email: string;
  role: UserRole;
  departmentId?: string;
  departmentName?: string;
}
