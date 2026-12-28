import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Send,
  History,
  MessageSquarePlus,
  UserCheck,
  Clock,
  Lock,
  ArrowRight,
  Calculator,
  Plus,
} from 'lucide-react';
import {
  CellCorrectionAssignee,
  CellCorrectionPriority,
  CellCorrectionRequest,
  InspectionRecord,
} from '../types';
import { SelectedReportCell } from '../utils/report2CellEnhancer';
import { dataService } from '../services/dataService';
import { postgresService } from '../services/postgresService';
import { useAuth } from '../context/AuthContext';
import { FORM_REGISTRY } from '../constants/formsRegistry';

interface CellCorrectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  cell?: SelectedReportCell | null;
  corrections: CellCorrectionRequest[];
  initialRequestId?: string | null;
  initialMode?: 'auto' | 'new' | 'history';
  inspectionRecord?: InspectionRecord | null;
  onSuccess?: (message: string, updated?: CellCorrectionRequest) => void;
}

const formatDateDDMMYYYY = (raw?: string): string => {
  if (!raw) return '-';
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return String(raw);
};

const formatDateTime = (iso?: string): string => {
  if (!iso) return '-';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-amber-100 text-amber-900 border-amber-300',
  CORRECTED: 'bg-blue-100 text-blue-900 border-blue-300',
  APPROVED: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  REJECTED: 'bg-red-100 text-red-900 border-red-300',
};

const PRIORITY_BADGE: Record<string, string> = {
  NORMAL: 'bg-yellow-50 text-yellow-800 border-yellow-300',
  HIGH: 'bg-orange-100 text-orange-900 border-orange-300',
  URGENT: 'bg-red-100 text-red-900 border-red-400',
};

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending Correction',
  CORRECTED: 'Awaiting HOD Approval',
  APPROVED: 'Approved & Resolved',
  REJECTED: 'Rejected',
};

const ACTION_LABEL: Record<string, string> = {
  CREATED: 'Correction Requested',
  REMARK: 'Additional Remark',
  SUBMITTED_CORRECTION: 'Correction Submitted',
  APPROVED: 'Approved & Committed',
  REJECTED: 'Rejected',
  REQUEST_FURTHER: 'Further Correction Requested',
  REOPENED: 'Request Reopened',
  REASSIGNED: 'Reassigned',
};

function applyPreviewValue(
  rec: InspectionRecord,
  req: CellCorrectionRequest,
  proposedValue: string
): { formData: Record<string, any>; readingRows: Record<string, any>[]; metrics: Record<string, any>; result?: string } | null {
  const path = req.fieldPath || req.fieldId || '';
  if (!path || proposedValue === undefined || proposedValue === null) return null;

  const formData: Record<string, any> = JSON.parse(JSON.stringify(rec.formData || {}));
  const readingRows: Record<string, any>[] = JSON.parse(JSON.stringify(Array.isArray(rec.readingRows) ? rec.readingRows : []));

  const asMaybeNum = (orig: any, val: string) => {
    const trimmed = String(val).trim();
    if (trimmed === '') return '';
    if (typeof orig === 'number' || (trimmed !== '' && !Number.isNaN(Number(trimmed)) && orig !== undefined && orig !== '' && !Number.isNaN(Number(orig)))) {
      const n = Number(trimmed);
      return Number.isFinite(n) ? n : val;
    }
    return val;
  };

  if (path.startsWith('readingRows.') || path.startsWith('reading.')) {
    const parts = path.split('.');
    const idx = parseInt(parts[1], 10);
    const key = parts.slice(2).join('.');
    if (Number.isNaN(idx) || !key) return null;
    while (readingRows.length <= idx) readingRows.push({});
    readingRows[idx] = { ...readingRows[idx], [key]: asMaybeNum(readingRows[idx]?.[key], proposedValue) };
  } else if (path.startsWith('formData.')) {
    const key = path.slice('formData.'.length);
    if (!key) return null;
    formData[key] = asMaybeNum(formData[key], proposedValue);
  } else if (path === 'qualityName') {
    formData.quality = proposedValue;
  } else {
    return null;
  }

  const meta = FORM_REGISTRY[req.formCode];
  if (!meta?.calculate) {
    return { formData, readingRows, metrics: rec.summaryMetrics || {}, result: rec.result };
  }
  try {
    const calc = meta.calculate(formData, readingRows);
    return {
      formData,
      readingRows,
      metrics: calc?.metrics || {},
      result: calc?.result,
    };
  } catch {
    return null;
  }
}

export const CellCorrectionModal: React.FC<CellCorrectionModalProps> = ({
  isOpen,
  onClose,
  cell,
  corrections,
  initialRequestId,
  initialMode = 'auto',
  inspectionRecord,
  onSuccess,
}) => {
  const { currentUser, isAdmin } = useAuth();
  const isHodOrAdmin = isAdmin || currentUser?.role === 'HOD / Approver';

  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create form state
  const [hodRemarks, setHodRemarks] = useState('');
  const [suggestedValue, setSuggestedValue] = useState('');
  const [priority, setPriority] = useState<CellCorrectionPriority>('NORMAL');
  const [dueDate, setDueDate] = useState('');
  const [assignedToId, setAssignedToId] = useState('');
  const [assignees, setAssignees] = useState<CellCorrectionAssignee[]>([]);

  // User correction form state
  const [correctedValue, setCorrectedValue] = useState('');
  const [userReply, setUserReply] = useState('');

  // HOD verification / remark / reassign state
  const [actionNote, setActionNote] = useState('');
  const [additionalRemark, setAdditionalRemark] = useState('');
  const [reassignToId, setReassignToId] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowDisplay, setNowDisplay] = useState('');

  const activeCorrection = useMemo(
    () => corrections.find(c => c.id === activeRequestId) || null,
    [corrections, activeRequestId]
  );

  // Initialize modal state whenever opened or target changes
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setActionNote('');
    setAdditionalRemark('');
    setHodRemarks('');
    setSuggestedValue('');
    setPriority('NORMAL');
    setDueDate('');
    setNowDisplay(
      new Date().toLocaleString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    );

    const pickId =
      initialRequestId && corrections.some(c => c.id === initialRequestId)
        ? initialRequestId
        : corrections[0]?.id || null;

    if (initialMode === 'new' && isHodOrAdmin) {
      setShowCreateForm(true);
      setActiveRequestId(pickId);
    } else if (pickId) {
      setShowCreateForm(false);
      setActiveRequestId(pickId);
    } else {
      setShowCreateForm(isHodOrAdmin);
      setActiveRequestId(null);
    }

    setAssignedToId(cell?.inspectorId || inspectionRecord?.inspectorId || '');
  }, [isOpen, initialRequestId, initialMode, cell?.recordId, cell?.fieldId]);

  // Sync user correction draft when switching active request
  useEffect(() => {
    if (activeCorrection) {
      setCorrectedValue(
        activeCorrection.correctedValue !== undefined && activeCorrection.correctedValue !== ''
          ? activeCorrection.correctedValue
          : activeCorrection.suggestedValue || activeCorrection.originalValue || ''
      );
      setUserReply(activeCorrection.userReply || '');
      setReassignToId(activeCorrection.assignedToId || '');
    }
  }, [activeCorrection?.id]);

  // Load assignees for HOD / Admin
  useEffect(() => {
    if (!isOpen || !isHodOrAdmin) return;
    let alive = true;
    void postgresService.fetchCorrectionAssignees().then(res => {
      if (alive && res.success) {
        setAssignees(res.assignees);
      }
    });
    return () => {
      alive = false;
    };
  }, [isOpen, isHodOrAdmin]);

  const effectiveRecord = useMemo(() => {
    if (inspectionRecord) return inspectionRecord;
    const recId = activeCorrection?.recordId || cell?.recordId;
    return recId ? dataService.getInspectionById(recId) || null : null;
  }, [inspectionRecord, activeCorrection?.recordId, cell?.recordId]);

  const recalcPreview = useMemo(() => {
    if (!activeCorrection || !effectiveRecord) return null;
    if (activeCorrection.status !== 'CORRECTED' || !activeCorrection.correctedValue) return null;
    return applyPreviewValue(effectiveRecord, activeCorrection, activeCorrection.correctedValue);
  }, [activeCorrection, effectiveRecord]);

  if (!isOpen) return null;

  const displayMeta = {
    formCode: activeCorrection?.formCode || cell?.formCode || effectiveRecord?.formCode || '',
    formTitle:
      activeCorrection?.formTitle ||
      cell?.formTitle ||
      effectiveRecord?.formTitle ||
      FORM_REGISTRY[activeCorrection?.formCode || cell?.formCode || '']?.title ||
      '',
    reportDate: activeCorrection?.reportDate || cell?.reportDate || effectiveRecord?.inspectionDate || '',
    shiftName: activeCorrection?.shiftName || cell?.shiftName || effectiveRecord?.shiftName || effectiveRecord?.shiftId || '-',
    batchNo: activeCorrection?.batchNo || cell?.batchNo || String(effectiveRecord?.formData?.batchNo || '-'),
    selectorName:
      activeCorrection?.selectorName ||
      cell?.selectorName ||
      String(effectiveRecord?.formData?.selectorName || effectiveRecord?.inspectorName || '-'),
    columnLabel: activeCorrection?.columnLabel || cell?.columnLabel || '-',
    currentValue:
      activeCorrection?.originalValue ?? cell?.currentValue ?? '-',
    assignedToName:
      activeCorrection?.assignedToName ||
      cell?.inspectorName ||
      effectiveRecord?.inspectorName ||
      'Unassigned',
    isEditable: activeCorrection ? activeCorrection.isEditable : Boolean(cell?.isEditable),
  };

  const canSubmitUserCorrection = Boolean(
    activeCorrection &&
      activeCorrection.status !== 'APPROVED' &&
      activeCorrection.status !== 'CORRECTED' &&
      (isHodOrAdmin ||
        activeCorrection.assignedToId === currentUser.id ||
        effectiveRecord?.inspectorId === currentUser.id)
  );

  const canAddRemark = Boolean(
    activeCorrection &&
      (isHodOrAdmin ||
        activeCorrection.assignedToId === currentUser.id ||
        activeCorrection.requestedById === currentUser.id)
  );

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cell) {
      setError('No report cell selected.');
      return;
    }
    const trimmed = hodRemarks.trim();
    if (!trimmed) {
      setError('Please enter Correction Required / HOD Remarks.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await dataService.createCellCorrection({
        recordId: cell.recordId,
        formCode: cell.formCode,
        formTitle: cell.formTitle,
        reportDate: cell.reportDate,
        shiftId: cell.shiftId,
        shiftName: cell.shiftName,
        batchNo: cell.batchNo,
        selectorName: cell.selectorName,
        columnLabel: cell.columnLabel,
        fieldId: cell.fieldId,
        fieldPath: cell.fieldPath,
        readingIndex: cell.readingIndex,
        isEditable: cell.isEditable,
        originalValue: cell.currentValue,
        suggestedValue: suggestedValue.trim() || undefined,
        hodRemarks: trimmed,
        priority,
        assignedToId: assignedToId || undefined,
        dueDate: dueDate || undefined,
      });
      if (!res.success || !res.correction) {
        setError(res.message || 'Failed to submit correction request.');
        return;
      }
      onSuccess?.(
        res.message || 'Correction request submitted and assigned user notified.',
        res.correction
      );
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleUserCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCorrection) return;
    if (!activeCorrection.isEditable) {
      setError('Calculated or system fields cannot be edited directly. Add a remark instead.');
      return;
    }
    if (!String(correctedValue).trim()) {
      setError('Please enter the corrected value.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await dataService.submitCellCorrection(activeCorrection.id, {
        correctedValue: String(correctedValue).trim(),
        userReply: userReply.trim(),
      });
      if (!res.success || !res.correction) {
        setError(res.message || 'Failed to submit correction.');
        return;
      }
      onSuccess?.('Correction submitted and sent to HOD for verification.', res.correction);
      setActionNote('');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (action: 'APPROVE' | 'REJECT' | 'REQUEST_FURTHER' | 'REOPEN') => {
    if (!activeCorrection) return;
    if ((action === 'REJECT' || action === 'REQUEST_FURTHER' || action === 'REOPEN') && !actionNote.trim()) {
      setError(
        action === 'REJECT'
          ? 'Please enter a reason before rejecting this correction.'
          : action === 'REQUEST_FURTHER'
            ? 'Please explain what further correction is required.'
            : 'Please enter a note explaining why this request is being reopened.'
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload: {
        action: 'APPROVE' | 'REJECT' | 'REQUEST_FURTHER' | 'REOPEN';
        message?: string;
        recalculatedMetrics?: Record<string, any>;
        recalculatedResult?: string;
      } = {
        action,
        message: actionNote.trim() || undefined,
      };
      if (action === 'APPROVE' && recalcPreview) {
        payload.recalculatedMetrics = recalcPreview.metrics;
        if (recalcPreview.result) payload.recalculatedResult = recalcPreview.result;
      }
      const res = await dataService.verifyCellCorrection(activeCorrection.id, payload);
      if (!res.success || !res.correction) {
        setError(res.message || 'Verification action failed.');
        return;
      }
      setActionNote('');
      const msgMap = {
        APPROVE: 'Correction approved and committed to the inspection record.',
        REJECT: 'Correction rejected and user notified.',
        REQUEST_FURTHER: 'Further correction requested and user notified.',
        REOPEN: 'Correction request reopened and user notified.',
      };
      onSuccess?.(msgMap[action], res.correction);
    } finally {
      setBusy(false);
    }
  };

  const handleAddRemark = async () => {
    if (!activeCorrection) return;
    const msg = additionalRemark.trim();
    if (!msg) {
      setError('Please enter a remark message.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await dataService.addCellCorrectionRemark(activeCorrection.id, msg);
      if (!res.success || !res.correction) {
        setError(res.message || 'Failed to add remark.');
        return;
      }
      setAdditionalRemark('');
      onSuccess?.('Remark added to conversation history.', res.correction);
    } finally {
      setBusy(false);
    }
  };

  const handleReassign = async () => {
    if (!activeCorrection || !reassignToId || reassignToId === activeCorrection.assignedToId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await dataService.reassignCellCorrection(activeCorrection.id, {
        assignedToId: reassignToId,
        message: actionNote.trim() || undefined,
      });
      if (!res.success || !res.correction) {
        setError(res.message || 'Failed to reassign request.');
        return;
      }
      setActionNote('');
      onSuccess?.('Correction request reassigned.', res.correction);
    } finally {
      setBusy(false);
    }
  };

  const headerSubtitle = showCreateForm
    ? 'Raise a cell-level correction request without modifying original data'
    : activeCorrection
      ? `${activeCorrection.requestCode} · ${STATUS_LABEL[activeCorrection.status] || activeCorrection.status}`
      : 'Cell details & correction history';

  return (
    <div
      id="cell-correction-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cell-correction-modal-title"
      className="fixed inset-0 z-[100] bg-[#393334]/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5"
    >
      <div className="bg-[#FFFFFF] rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl border-2 border-[#F5D0CB] overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-[#EA5551] to-[#D46764] px-5 py-3.5 text-[#FFFFFF] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3
              id="cell-correction-modal-title"
              className="text-sm sm:text-base font-black tracking-tight flex items-center gap-2 truncate"
            >
              <MessageSquarePlus size={18} className="shrink-0" />
              <span>
                {showCreateForm
                  ? 'HOD Cell Correction Request'
                  : 'Cell Remarks, Correction & Verification'}
              </span>
            </h3>
            <p className="text-[11px] text-white/90 mt-0.5 truncate">{headerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#FFF8F6]">
          {error && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-xs font-semibold text-[#B93E3A] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => setError(null)} className="cursor-pointer">
                <X size={14} />
              </button>
            </div>
          )}

          {/* Switcher when multiple remarks exist on same cell (or HOD wants to add a new one) */}
          {(corrections.length > 0 || (cell && isHodOrAdmin)) && (
            <div className="flex flex-wrap items-center gap-2">
              {corrections.map(c => {
                const isSelected = !showCreateForm && activeRequestId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setShowCreateForm(false);
                      setActiveRequestId(c.id);
                      setError(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EA5551] text-white border-[#EA5551] shadow-2xs'
                        : 'bg-[#FFFFFF] text-[#393334] border-[#F5D0CB] hover:bg-[#FFF1EE]'
                    }`}
                  >
                    <span className="font-mono">{c.requestCode}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[9px] uppercase border ${isSelected ? 'bg-white/20 text-white border-white/30' : STATUS_BADGE[c.status] || ''}`}>
                      {c.status}
                    </span>
                  </button>
                );
              })}

              {cell && isHodOrAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(true);
                    setError(null);
                  }}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    showCreateForm
                      ? 'bg-[#393334] text-white border-[#393334]'
                      : 'bg-[#FFF1EE] text-[#EA5551] border-[#F5D0CB] hover:bg-[#FFE4DF]'
                  }`}
                >
                  <Plus size={12} />
                  <span>New Request on Cell</span>
                </button>
              )}
            </div>
          )}

          {/* Auto-populated Cell Context Card */}
          <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-3.5 shadow-2xs">
            <div className="text-[10px] font-black uppercase tracking-wider text-[#EA5551] mb-2">
              Report Cell Details (Auto-Captured)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2 text-xs">
              <div className="col-span-2">
                <div className="text-[10px] text-[#806B68] font-semibold">Report Name</div>
                <div className="font-bold text-[#393334]">
                  {displayMeta.formCode} - {displayMeta.formTitle.replace(/^[^-–]+?\s*[–-]\s*/, '')}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#806B68] font-semibold">Report Date</div>
                <div className="font-bold text-[#393334] tabular-nums">
                  {formatDateDDMMYYYY(displayMeta.reportDate)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[#806B68] font-semibold">Shift</div>
                <div className="font-bold text-[#393334]">{displayMeta.shiftName || '-'}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#806B68] font-semibold">Batch / Machine No.</div>
                <div className="font-bold text-[#393334]">{displayMeta.batchNo || '-'}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#806B68] font-semibold">Selector / Operator</div>
                <div className="font-bold text-[#393334]">{displayMeta.selectorName || '-'}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#806B68] font-semibold">Column Name</div>
                <div className="font-bold text-[#EA5551]">{displayMeta.columnLabel}</div>
              </div>
              <div>
                <div className="text-[10px] text-[#806B68] font-semibold">Current / Original Value</div>
                <div className="font-black text-[#393334] bg-[#FFF1EE] border border-[#F5D0CB] px-2 py-0.5 rounded inline-block">
                  {displayMeta.currentValue === '' ? '(Empty)' : displayMeta.currentValue}
                </div>
              </div>
            </div>

            {!displayMeta.isEditable && (
              <div className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 flex items-center gap-1.5">
                <Lock size={12} className="shrink-0" />
                <span>
                  Calculated / read-only field: remarks can be logged for discussion, but the value itself updates automatically when source readings are corrected.
                </span>
              </div>
            )}
          </div>

          {/* MODE 1: CREATE NEW CORRECTION REQUEST (HOD / ADMIN) */}
          {showCreateForm && cell && isHodOrAdmin && (
            <form
              onSubmit={handleCreateSubmit}
              className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-2xs space-y-3.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pb-2 border-b border-[#FDE8E4]">
                <div>
                  <span className="text-[10px] text-[#806B68] font-semibold block">Remarks By</span>
                  <span className="font-bold text-[#393334]">
                    {currentUser.displayName} ({currentUser.role})
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-[#806B68] font-semibold block">Remarks Date &amp; Time</span>
                  <span className="font-bold text-[#393334] tabular-nums">{nowDisplay}</span>
                </div>
                <div>
                  <label className="text-[10px] text-[#806B68] font-semibold block mb-0.5">
                    Assigned To (Auto-Detected)
                  </label>
                  <select
                    value={assignedToId}
                    onChange={e => setAssignedToId(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1 text-xs text-[#393334]"
                  >
                    <option value="">Auto ({cell.inspectorName || 'Record Owner'})</option>
                    {assignees.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.displayName} ({a.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#EA5551] mb-1">
                  Correction Required / HOD Remarks *
                </label>
                <textarea
                  id="cell-correction-remarks-input"
                  rows={3}
                  value={hodRemarks}
                  onChange={e => setHodRemarks(e.target.value)}
                  placeholder="Describe the issue and exact correction required..."
                  required
                  className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-3 py-2 text-xs text-[#393334] focus:outline-none focus:ring-2 focus:ring-[#EA5551]/40"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-[#806B68] mb-1">
                    Suggested New Value (Optional)
                  </label>
                  <input
                    type="text"
                    value={suggestedValue}
                    onChange={e => setSuggestedValue(e.target.value)}
                    disabled={!cell.isEditable}
                    placeholder={cell.isEditable ? 'e.g. VICTOR' : 'Read-only field'}
                    className="w-full bg-[#FFFFFF] disabled:bg-slate-50 border border-[#F5D0CB] rounded-lg px-2.5 py-1.5 text-xs text-[#393334]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#806B68] mb-1">
                    Priority
                  </label>
                  <select
                    id="cell-correction-priority-select"
                    value={priority}
                    onChange={e => setPriority(e.target.value as CellCorrectionPriority)}
                    className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#393334]"
                  >
                    <option value="NORMAL">Normal (Yellow)</option>
                    <option value="HIGH">High (Orange)</option>
                    <option value="URGENT">Urgent (Red)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-[#806B68] mb-1">
                    Due Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={e => setDueDate(e.target.value)}
                    className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2.5 py-1.5 text-xs text-[#393334]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#FDE8E4]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-1.5 rounded-lg border border-[#F5D0CB] bg-[#FFFFFF] hover:bg-[#FFF1EE] text-[#393334] text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="cell-correction-submit-btn"
                  disabled={busy}
                  className="px-4 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send size={13} />
                  <span>{busy ? 'Submitting...' : 'Submit Correction Request'}</span>
                </button>
              </div>
            </form>
          )}

          {/* MODE 2 & 3: EXISTING REQUEST DETAILS, USER CORRECTION, HOD VERIFICATION & HISTORY */}
          {!showCreateForm && activeCorrection && (
            <div className="space-y-4">
              {/* Status Overview & Original vs Corrected Comparison */}
              <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-black text-[#393334]">
                      {activeCorrection.requestCode}
                    </span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${PRIORITY_BADGE[activeCorrection.priority] || ''}`}>
                      {activeCorrection.priority}
                    </span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${STATUS_BADGE[activeCorrection.status] || ''}`}>
                      {STATUS_LABEL[activeCorrection.status] || activeCorrection.status}
                    </span>
                    {activeCorrection.isOverdue && (
                      <span className="px-2 py-0.5 rounded border border-red-400 bg-red-600 text-white text-[10px] font-bold uppercase">
                        Overdue
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[#806B68] inline-flex items-center gap-1">
                    <Clock size={12} />
                    <span>{formatDateTime(activeCorrection.createdAt)}</span>
                  </div>
                </div>

                {/* HOD Remarks box */}
                <div className="p-3 rounded-lg bg-[#FFF1EE] border border-[#FDE8E4] space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA5551]">
                    HOD Remarks — {activeCorrection.requestedByName} ({activeCorrection.requestedByRole})
                  </div>
                  <p className="text-xs font-semibold text-[#393334] whitespace-pre-wrap">
                    {activeCorrection.hodRemarks}
                  </p>
                  <div className="text-[11px] text-[#806B68] pt-1 flex flex-wrap gap-4">
                    <span>
                      Assigned To: <strong className="text-[#393334]">{activeCorrection.assignedToName}</strong>
                    </span>
                    {activeCorrection.dueDate && (
                      <span>
                        Due: <strong className="text-[#393334]">{formatDateDDMMYYYY(activeCorrection.dueDate)}</strong>
                      </span>
                    )}
                  </div>
                </div>

                {/* Side-by-side Original vs Suggested vs Corrected */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg border border-[#F5D0CB] bg-[#FFF8F6]">
                    <div className="text-[10px] font-bold text-[#806B68] uppercase">Original Value</div>
                    <div className="text-sm font-black text-[#393334] mt-0.5">
                      {activeCorrection.originalValue || '(Empty)'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50">
                    <div className="text-[10px] font-bold text-amber-800 uppercase">HOD Suggested</div>
                    <div className="text-sm font-black text-amber-900 mt-0.5">
                      {activeCorrection.suggestedValue || '-'}
                    </div>
                  </div>
                  <div className={`p-2.5 rounded-lg border ${activeCorrection.correctedValue ? 'border-blue-300 bg-blue-50' : 'border-[#F5D0CB] bg-slate-50'}`}>
                    <div className={`text-[10px] font-bold uppercase flex items-center gap-1 ${activeCorrection.correctedValue ? 'text-blue-800' : 'text-[#806B68]'}`}>
                      <ArrowRight size={11} />
                      <span>Proposed / Corrected Value</span>
                    </div>
                    <div className={`text-sm font-black mt-0.5 ${activeCorrection.correctedValue ? 'text-blue-950' : 'text-[#806B68]'}`}>
                      {activeCorrection.correctedValue || 'Not submitted yet'}
                    </div>
                    {activeCorrection.correctedByName && (
                      <div className="text-[10px] text-blue-700 mt-0.5">
                        By {activeCorrection.correctedByName} · {formatDateTime(activeCorrection.correctedAt)}
                      </div>
                    )}
                  </div>
                </div>

                {activeCorrection.userReply && (
                  <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 text-xs">
                    <span className="text-[10px] font-bold uppercase text-blue-800 block">
                      User Explanation
                    </span>
                    <p className="text-[#393334] mt-0.5 whitespace-pre-wrap">{activeCorrection.userReply}</p>
                  </div>
                )}

                {/* Recalculated Metric Preview before HOD Approval */}
                {recalcPreview && activeCorrection.status === 'CORRECTED' && Object.keys(recalcPreview.metrics).length > 0 && (
                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                      <Calculator size={12} />
                      <span>Recalculated Report Preview (Committed on Approval)</span>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px]">
                      {Object.entries(recalcPreview.metrics)
                        .filter(([k]) => k !== 'sampleCount')
                        .slice(0, 6)
                        .map(([k, v]) => (
                          <span key={k} className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-emerald-950 font-semibold">
                            {k}: <strong className="font-mono">{String(v)}</strong>
                          </span>
                        ))}
                      {recalcPreview.result && (
                        <span className="px-2 py-0.5 rounded bg-emerald-700 text-white font-bold">
                          Result: {recalcPreview.result}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* END-USER CORRECTION SUBMISSION PANEL */}
              {canSubmitUserCorrection && (
                <form
                  onSubmit={handleUserCorrectionSubmit}
                  className="bg-[#FFFFFF] rounded-xl border-2 border-blue-200 p-4 shadow-2xs space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-blue-800">
                      Submit Corrected Value
                    </h4>
                    <span className="text-[10px] text-[#806B68] font-semibold">
                      Only this requested field can be edited
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-[#393334] mb-1">
                        Corrected Value ({activeCorrection.columnLabel}) *
                      </label>
                      <input
                        id="cell-correction-user-value-input"
                        type="text"
                        value={correctedValue}
                        onChange={e => setCorrectedValue(e.target.value)}
                        disabled={!activeCorrection.isEditable}
                        required={activeCorrection.isEditable}
                        className="w-full bg-[#FFFFFF] disabled:bg-slate-100 border border-blue-300 rounded-lg px-3 py-1.5 text-xs font-bold text-[#393334] focus:outline-none focus:ring-2 focus:ring-blue-400/50"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#806B68] mb-1">
                        Correction Date &amp; Time
                      </label>
                      <div className="px-3 py-1.5 rounded-lg border border-[#F5D0CB] bg-[#FFF8F6] text-xs font-semibold text-[#393334]">
                        {nowDisplay}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-[#393334] mb-1">
                      User Reply / Explanation
                    </label>
                    <textarea
                      rows={2}
                      value={userReply}
                      onChange={e => setUserReply(e.target.value)}
                      placeholder="Explain why the correction was made..."
                      className="w-full bg-[#FFFFFF] border border-blue-200 rounded-lg px-3 py-2 text-xs text-[#393334] focus:outline-none focus:ring-2 focus:ring-blue-400/40"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      id="cell-correction-user-submit-btn"
                      disabled={busy || !activeCorrection.isEditable}
                      className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send size={13} />
                      <span>{busy ? 'Submitting...' : 'Submit Correction'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* HOD / ADMIN VERIFICATION & APPROVAL CONTROLS */}
              {isHodOrAdmin && (
                <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-2xs space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#EA5551] flex items-center gap-1.5">
                    <UserCheck size={14} />
                    <span>HOD / Admin Verification Actions</span>
                  </h4>

                  <textarea
                    rows={2}
                    value={actionNote}
                    onChange={e => setActionNote(e.target.value)}
                    placeholder="Optional note for approval, or required reason for reject / request further / reopen..."
                    className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-3 py-2 text-xs text-[#393334] focus:outline-none focus:ring-1 focus:ring-[#EA5551]"
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    {activeCorrection.status === 'CORRECTED' && (
                      <button
                        type="button"
                        id="cell-correction-approve-btn"
                        disabled={busy}
                        onClick={() => handleVerify('APPROVE')}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 size={14} />
                        <span>Approve Correction</span>
                      </button>
                    )}

                    {activeCorrection.status !== 'APPROVED' && (
                      <>
                        <button
                          type="button"
                          id="cell-correction-reject-btn"
                          disabled={busy}
                          onClick={() => handleVerify('REJECT')}
                          className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <XCircle size={14} />
                          <span>Reject Correction</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleVerify('REQUEST_FURTHER')}
                          className="px-3.5 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <AlertTriangle size={14} />
                          <span>Request Further Correction</span>
                        </button>
                      </>
                    )}

                    {activeCorrection.status === 'APPROVED' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleVerify('REOPEN')}
                        className="px-3.5 py-1.5 rounded-lg bg-[#393334] hover:bg-[#52494a] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw size={14} />
                        <span>Reopen Previously Resolved Request</span>
                      </button>
                    )}
                  </div>

                  {/* Reassign */}
                  {activeCorrection.status !== 'APPROVED' && assignees.length > 0 && (
                    <div className="pt-2 border-t border-[#FDE8E4] flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-[11px] text-[#806B68] font-semibold">Reassign To:</span>
                      <select
                        value={reassignToId}
                        onChange={e => setReassignToId(e.target.value)}
                        className="bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1 text-xs text-[#393334]"
                      >
                        {assignees.map(a => (
                          <option key={a.id} value={a.id}>
                            {a.displayName} ({a.role})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy || !reassignToId || reassignToId === activeCorrection.assignedToId}
                        onClick={handleReassign}
                        className="px-3 py-1 rounded border border-[#F5D0CB] bg-[#FFF1EE] hover:bg-[#FFE4DF] disabled:opacity-50 text-[#EA5551] font-bold text-[11px] cursor-pointer"
                      >
                        Update Assignee
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* COMPLETE CONVERSATION & AUDIT HISTORY */}
              <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-2xs space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#393334] flex items-center gap-1.5">
                  <History size={14} className="text-[#EA5551]" />
                  <span>Conversation &amp; Correction Audit History ({activeCorrection.history.length})</span>
                </h4>

                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {activeCorrection.history.length === 0 ? (
                    <p className="text-xs text-[#806B68] italic">No history entries recorded yet.</p>
                  ) : (
                    activeCorrection.history.map(item => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-lg bg-[#FFF8F6] border border-[#FDE8E4] text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[#393334]">{item.actorName}</span>
                            <span className="text-[10px] text-[#806B68]">({item.actorRole})</span>
                            <span className="px-1.5 py-0.5 rounded bg-[#FFF1EE] border border-[#F5D0CB] text-[9px] font-bold text-[#EA5551] uppercase">
                              {ACTION_LABEL[item.action] || item.action}
                            </span>
                          </div>
                          <span className="text-[10px] text-[#806B68] tabular-nums">
                            {formatDateTime(item.createdAt)}
                          </span>
                        </div>
                        {(item.previousValue !== undefined && item.newValue !== undefined && item.previousValue !== item.newValue) && (
                          <div className="text-[11px] font-mono text-[#393334]">
                            Value: <span className="line-through text-[#806B68]">{item.previousValue || '(empty)'}</span>{' '}
                            → <strong className="text-blue-700">{item.newValue || '(empty)'}</strong>
                          </div>
                        )}
                        {item.message && (
                          <p className="text-[#393334] whitespace-pre-wrap">{item.message}</p>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {canAddRemark && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#FDE8E4]">
                    <input
                      type="text"
                      value={additionalRemark}
                      onChange={e => setAdditionalRemark(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleAddRemark();
                        }
                      }}
                      placeholder="Add additional remark or reply to this cell thread..."
                      className="flex-1 bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-3 py-1.5 text-xs text-[#393334] focus:outline-none focus:ring-1 focus:ring-[#EA5551]"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleAddRemark}
                      className="px-3.5 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Send size={13} />
                      <span>Add Remark</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Empty state for non-HOD clicking a clean cell */}
          {!showCreateForm && !activeCorrection && (
            <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-6 text-center text-xs text-[#806B68]">
              No HOD remarks or correction requests have been raised on this cell yet.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
