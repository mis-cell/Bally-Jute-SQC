import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FileSpreadsheet,
  MessageSquarePlus,
  Printer,
  Send,
  CheckCircle2,
  X,
  Lock,
  Clock,
  AlertCircle,
  ClipboardCheck,
  MousePointerClick,
} from 'lucide-react';
import { dataService } from '../services/dataService';
import { FORM_REGISTRY, normalizeFormKey } from '../constants/formsRegistry';
import { useRealtimeData } from '../hooks/useRealtimeSync';
import { useAuth } from '../context/AuthContext';
import { buildFormReportHtml, buildSummaryReportHtml } from '../utils/reportPrintBuilders';
import { enhanceReport2Html, SelectedReportCell } from '../utils/report2CellEnhancer';
import { CellCorrectionModal } from '../components/CellCorrectionModal';
import { CellCorrectionRequest, ReportRemark } from '../types';

const formatDateTime = (iso?: string): string => {
  if (!iso) return '';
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

export const Report2Page: React.FC = () => {
  const { currentUser, isAdmin, canAccessModule, canAccessForm, canViewRecord } = useAuth();
  const isHodOrAdmin = isAdmin || currentUser?.role === 'HOD / Approver';
  const [searchParams, setSearchParams] = useSearchParams();

  const [selectedForm, setSelectedForm] = useState(() => searchParams.get('form') || 'ALL');
  const [selectedShift, setSelectedShift] = useState(() => searchParams.get('shift') || 'ALL');
  const [previewMode, setPreviewMode] = useState<'form' | 'summary'>('form');

  const [endDate, setEndDate] = useState(
    () => searchParams.get('date') || new Date().toISOString().split('T')[0]
  );
  const [startDate, setStartDate] = useState(() => {
    const qDate = searchParams.get('date');
    if (qDate) return qDate;
    const date = new Date();
    date.setDate(date.getDate() - 1);
    return date.toISOString().split('T')[0];
  });

  const [remarksModalOpen, setRemarksModalOpen] = useState(false);
  const [remarkFormCode, setRemarkFormCode] = useState('ALL');
  const [newRemarkText, setNewRemarkText] = useState('');
  const [remarkTab, setRemarkTab] = useState<'OPEN' | 'CLOSED' | 'ALL'>('OPEN');
  const [filterRemarksBySelectedForm, setFilterRemarksBySelectedForm] = useState(true);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingRemark, setSavingRemark] = useState(false);
  const [busyRemarkId, setBusyRemarkId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Cell-wise correction modal state
  const [selectedCell, setSelectedCell] = useState<SelectedReportCell | null>(null);
  const [cellModalOpen, setCellModalOpen] = useState(false);
  const [cellModalMode, setCellModalMode] = useState<'auto' | 'new' | 'history'>('auto');
  const [cellModalRequestId, setCellModalRequestId] = useState<string | null>(null);
  const [pendingHighlight, setPendingHighlight] = useState<{
    recordId: string;
    fieldId: string;
    columnLabel?: string;
    correctionId?: string;
  } | null>(null);
  const consumedDeepLinkRef = useRef<string | null>(null);

  const previewIframeRef = useRef<HTMLIFrameElement | null>(null);

  const rawInspections = useRealtimeData(() => dataService.getInspections());
  const inspections = rawInspections.filter(item => canViewRecord(item));
  const reportRemarks = useRealtimeData(() => dataService.getReportRemarks());
  const cellCorrections = useRealtimeData(() => dataService.getCellCorrections());

  // Poll cell corrections periodically for live updates without full page reload
  useEffect(() => {
    void dataService.refreshCellCorrections();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void dataService.refreshCellCorrections();
      }
    }, 20000);
    return () => clearInterval(timer);
  }, []);

  const authorizedForms = useMemo(
    () =>
      Object.values(FORM_REGISTRY).filter(
        f => isAdmin || canAccessModule('APPROVALS') || canAccessForm(f.code)
      ),
    [isAdmin, canAccessModule, canAccessForm]
  );

  const shiftOptions = useMemo(() => {
    const set = new Set<string>(['Shift-A', 'Shift-B', 'Shift-C']);
    inspections.forEach(item => {
      if (item.shiftId) set.add(item.shiftId);
    });
    return Array.from(set).sort();
  }, [inspections]);

  const filtered = useMemo(
    () =>
      inspections.filter(item => {
        const matchForm =
          selectedForm === 'ALL' ||
          normalizeFormKey(item.formCode) === normalizeFormKey(selectedForm);
        const matchShift =
          selectedShift === 'ALL' ||
          item.shiftId === selectedShift ||
          item.shiftName === selectedShift;
        const matchDate =
          (!startDate || item.inspectionDate >= startDate) &&
          (!endDate || item.inspectionDate <= endDate);
        return matchForm && matchShift && matchDate;
      }),
    [inspections, selectedForm, selectedShift, startDate, endDate]
  );

  const previewHtml = useMemo(() => {
    if (filtered.length === 0) return '';
    if (previewMode === 'summary') {
      return buildSummaryReportHtml(filtered, startDate);
    }
    const rawHtml = buildFormReportHtml(filtered);
    return enhanceReport2Html(rawHtml, filtered, cellCorrections, {
      enableInteractivity: true,
    });
  }, [filtered, previewMode, startDate, cellCorrections]);

  const pendingCellCorrectionsCount = useMemo(
    () =>
      cellCorrections.filter(
        c =>
          c.status !== 'APPROVED' &&
          (selectedForm === 'ALL' ||
            normalizeFormKey(c.formCode) === normalizeFormKey(selectedForm))
      ).length,
    [cellCorrections, selectedForm]
  );

  const getCorrectionsForCell = (cell: SelectedReportCell | null): CellCorrectionRequest[] => {
    if (!cell) return [];
    const exact = cellCorrections.filter(
      c => c.recordId === cell.recordId && c.fieldId === cell.fieldId
    );
    if (exact.length > 0) return exact;
    return cellCorrections.filter(
      c =>
        c.recordId === cell.recordId &&
        (c.columnLabel || '').trim().toLowerCase() === (cell.columnLabel || '').trim().toLowerCase()
    );
  };

  const activeCellCorrections = useMemo(() => {
    if (cellModalRequestId && !selectedCell) {
      const target = cellCorrections.find(c => c.id === cellModalRequestId);
      if (!target) return [];
      return cellCorrections.filter(
        c => c.recordId === target.recordId && c.fieldId === target.fieldId
      );
    }
    return getCorrectionsForCell(selectedCell);
  }, [selectedCell, cellModalRequestId, cellCorrections]);

  // Handle deep-links from Notification Bell / Dashboard / Remarks Management
  useEffect(() => {
    const correctionId = searchParams.get('correctionId') || '';
    const recordId = searchParams.get('recordId') || '';
    const fieldId = searchParams.get('fieldId') || '';
    const qForm = searchParams.get('form') || '';
    const qDate = searchParams.get('date') || '';
    const qShift = searchParams.get('shift') || '';
    const key = `${correctionId}|${recordId}|${fieldId}|${qForm}|${qDate}|${qShift}`;
    if ((!correctionId && !recordId) || consumedDeepLinkRef.current === key) return;

    const matched = correctionId
      ? cellCorrections.find(c => c.id === correctionId)
      : undefined;

    if (qForm || matched?.formCode) setSelectedForm(qForm || matched!.formCode);
    if (qDate || matched?.reportDate) {
      const d = qDate || matched!.reportDate;
      setStartDate(d);
      setEndDate(d);
    }
    if (qShift || matched?.shiftId) {
      setSelectedShift(qShift || matched!.shiftId || 'ALL');
    }
    setPreviewMode('form');
    setPendingHighlight({
      recordId: recordId || matched?.recordId || '',
      fieldId: fieldId || matched?.fieldId || '',
      columnLabel: matched?.columnLabel || '',
      correctionId: correctionId || matched?.id || '',
    });
    if (matched) {
      setCellModalRequestId(matched.id);
      setCellModalMode('history');
      setCellModalOpen(true);
      consumedDeepLinkRef.current = key;
    } else if (!correctionId && recordId) {
      consumedDeepLinkRef.current = key;
    }
  }, [searchParams, cellCorrections]);

  // Securely listen for cell interactions posted from the preview iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== previewIframeRef.current?.contentWindow) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      const payload = data.payload as SelectedReportCell | undefined;
      if (!payload || !payload.recordId) return;

      if (data.type === 'SQC_CELL_SELECT') {
        setSelectedCell(payload);
        return;
      }

      if (data.type === 'SQC_CELL_OPEN_HISTORY') {
        setSelectedCell(payload);
        const matches = cellCorrections.filter(
          c =>
            c.recordId === payload.recordId &&
            (c.fieldId === payload.fieldId ||
              (c.columnLabel || '').trim().toLowerCase() === (payload.columnLabel || '').trim().toLowerCase())
        );
        setCellModalRequestId(matches[0]?.id || null);
        setCellModalMode('history');
        setCellModalOpen(true);
        return;
      }

      if (data.type === 'SQC_CELL_DBLCLICK') {
        setSelectedCell(payload);
        const matches = cellCorrections.filter(
          c =>
            c.recordId === payload.recordId &&
            (c.fieldId === payload.fieldId ||
              (c.columnLabel || '').trim().toLowerCase() === (payload.columnLabel || '').trim().toLowerCase())
        );
        if (matches.length > 0) {
          setCellModalRequestId(matches[0].id);
          setCellModalMode('history');
          setCellModalOpen(true);
        } else if (isHodOrAdmin) {
          setCellModalRequestId(null);
          setCellModalMode('new');
          setCellModalOpen(true);
        } else {
          setFeedback({
            type: 'error',
            text: 'No correction request is open for this cell. Only authorized HOD/Admin users can raise new cell remarks.',
          });
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [cellCorrections, isHodOrAdmin]);

  const openRemarksCount = useMemo(
    () =>
      reportRemarks.filter(
        r => r.status === 'OPEN' && (selectedForm === 'ALL' || r.formCode === selectedForm)
      ).length,
    [reportRemarks, selectedForm]
  );

  const activeBannerRemarks = useMemo(
    () =>
      reportRemarks.filter(
        r => r.status === 'OPEN' && (selectedForm === 'ALL' || r.formCode === selectedForm)
      ),
    [reportRemarks, selectedForm]
  );

  const modalRemarks = useMemo(() => {
    return reportRemarks.filter(r => {
      if (remarkTab !== 'ALL' && r.status !== remarkTab) return false;
      if (filterRemarksBySelectedForm && selectedForm !== 'ALL' && r.formCode !== selectedForm) {
        return false;
      }
      return true;
    });
  }, [reportRemarks, remarkTab, filterRemarksBySelectedForm, selectedForm]);

  const handleOpenRemarksModal = () => {
    setRemarkFormCode(selectedForm);
    setFeedback(null);
    setRemarksModalOpen(true);
  };

  const handleIframeLoad = () => {
    const iframe = previewIframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc) return;
      const measured = Math.max(
        doc.documentElement?.scrollHeight || 0,
        doc.body?.scrollHeight || 0,
        760
      );
      iframe.style.height = `${measured + 32}px`;
      if (pendingHighlight?.recordId && iframe.contentWindow) {
        setTimeout(() => {
          iframe.contentWindow?.postMessage(
            {
              type: 'SQC_HIGHLIGHT_CELL',
              recordId: pendingHighlight.recordId,
              fieldId: pendingHighlight.fieldId,
              columnLabel: pendingHighlight.columnLabel,
            },
            '*'
          );
        }, 120);
      }
    } catch {
      iframe.style.height = '880px';
    }
  };

  const handlePrintPreview = () => {
    const iframe = previewIframeRef.current;
    if (!iframe?.contentWindow || filtered.length === 0) {
      setFeedback({ type: 'error', text: 'No inspection records available to print for the selected criteria.' });
      return;
    }
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  };

  const handleCreateRemark = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newRemarkText.trim();
    if (!trimmed) {
      setFeedback({ type: 'error', text: 'Please enter remark text before saving.' });
      return;
    }

    const chosenCode = remarkFormCode || selectedForm || 'ALL';
    const formMeta = chosenCode !== 'ALL' ? FORM_REGISTRY[chosenCode] : undefined;
    const formTitle = formMeta ? formMeta.title : 'All Authorized Forms';

    setSavingRemark(true);
    setFeedback(null);
    try {
      const res = await dataService.createReportRemark({
        formCode: chosenCode,
        formTitle,
        fromDate: startDate,
        toDate: endDate,
        remarkText: trimmed,
      });
      if (!res.success) {
        setFeedback({ type: 'error', text: res.message || 'Unable to save remark.' });
        return;
      }
      setNewRemarkText('');
      setRemarkTab('OPEN');
      setFeedback({
        type: 'success',
        text: 'Remark saved and broadcast to all user dashboards.',
      });
    } finally {
      setSavingRemark(false);
    }
  };

  const handleSendReply = async (remark: ReportRemark) => {
    const text = (replyDrafts[remark.id] || '').trim();
    if (!text) {
      setFeedback({ type: 'error', text: 'Please enter a response message before sending.' });
      return;
    }
    setBusyRemarkId(remark.id);
    setFeedback(null);
    try {
      const res = await dataService.addReportRemarkResponse(remark.id, text);
      if (!res.success) {
        setFeedback({ type: 'error', text: res.message || 'Failed to save response.' });
        return;
      }
      setReplyDrafts(prev => ({ ...prev, [remark.id]: '' }));
      setFeedback({ type: 'success', text: 'Your response has been added and shared with the team.' });
    } finally {
      setBusyRemarkId(null);
    }
  };

  const handleCloseRemark = async (remarkId: string) => {
    setBusyRemarkId(remarkId);
    setFeedback(null);
    try {
      const res = await dataService.closeReportRemark(remarkId);
      if (!res.success) {
        setFeedback({ type: 'error', text: res.message || 'Only the remark creator or an Admin can close this remark.' });
        return;
      }
      setFeedback({ type: 'success', text: 'Remark closed. Notification cycle completed.' });
    } finally {
      setBusyRemarkId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner */}
      <div className="bg-[#FFFFFF] rounded-xl p-4 border border-[#F5D0CB] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#393334] flex items-center gap-2">
            <FileSpreadsheet size={18} className="text-[#EA5551]" />
            <span>Report 2 — Printable SQC Format &amp; Team Remarks</span>
          </h2>
          <p className="text-xs text-[#806B68] mt-0.5">
            Direct date-wise &amp; form-wise PDF printable SQC layout with live team remarks
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#F5D0CB] bg-[#FFF8F6] p-0.5 text-xs">
            <button
              type="button"
              id="report2-mode-form-btn"
              onClick={() => setPreviewMode('form')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                previewMode === 'form'
                  ? 'bg-[#EA5551] text-[#FFFFFF] shadow-2xs'
                  : 'text-[#806B68] hover:text-[#393334]'
              }`}
            >
              Form Format Preview
            </button>
            <button
              type="button"
              id="report2-mode-summary-btn"
              onClick={() => setPreviewMode('summary')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                previewMode === 'summary'
                  ? 'bg-[#EA5551] text-[#FFFFFF] shadow-2xs'
                  : 'text-[#806B68] hover:text-[#393334]'
              }`}
            >
              Summary Preview
            </button>
          </div>

          <button
            type="button"
            id="report2-print-btn"
            onClick={handlePrintPreview}
            disabled={filtered.length === 0}
            className="px-3 py-1.5 border border-[#F5D0CB] bg-[#FFF1EE] hover:bg-[#FFE4DF] disabled:opacity-50 text-[#EA5551] text-xs font-bold rounded-lg inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer size={14} />
            <span>Print Preview</span>
          </button>
        </div>
      </div>

      {/* Filter Parameters + Remarks Button Beside Form Format */}
      {/* <div className="bg-[#FFFFFF] rounded-xl p-3.5 border border-[#F5D0CB] shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs items-end">
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">From Date</label>
          <input
            id="report2-from-date"
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334] tabular-nums"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">To Date</label>
          <input
            id="report2-to-date"
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334] tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">
            Report Date
          </label>
          <input
            type="date"
            value={startDate}
            onChange={e => {
              setStartDate(e.target.value);
              setEndDate(e.target.value);
            }}
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334] tabular-nums"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">Shift</label>
          <select
            id="report2-shift-select"
            value={selectedShift}
            onChange={e => setSelectedShift(e.target.value)}
            aria-label="Filter by Shift"
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Shifts</option>
            {shiftOptions.map(s => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">Form Format</label>
          <select
            id="report2-form-select"
            value={selectedForm}
            onChange={e => setSelectedForm(e.target.value)}
            aria-label="Filter by Form Format"
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Authorized Forms</option>
            {authorizedForms.map(f => (
              <option key={f.code} value={f.code}>
                {f.code}: {f.title.split('–')[1]?.trim() || f.title}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3 flex flex-wrap items-center justify-start lg:justify-end gap-2">
          <Link
            to="/remarks-management"
            id="report2-remarks-dashboard-link"
            className="px-3 py-1.5 rounded-lg border border-[#F5D0CB] bg-[#FFF1EE] hover:bg-[#FFE4DF] text-[#EA5551] text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
            title="Open Remarks & Correction Management Dashboard"
          >
            <ClipboardCheck size={14} />
            <span>Corrections</span>
            {pendingCellCorrectionsCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#EA5551] text-white text-[10px] font-mono tabular-nums">
                {pendingCellCorrectionsCount}
              </span>
            )}
          </Link>
          <button
            type="button"
            id="report2-open-remarks-btn"
            onClick={handleOpenRemarksModal}
            className="px-3.5 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] text-[#FFFFFF] text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs border border-[#FFE0DA]/40 transition-colors cursor-pointer"
          >
            <MessageSquarePlus size={14} />
            <span>Remarks</span>
            <span className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-mono tabular-nums">
              {openRemarksCount} Open
            </span>
          </button>
        </div>
      </div> */}
      <div className="bg-[#FFFFFF] rounded-xl p-3.5 border border-[#F5D0CB] shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs items-end">

        {/* Report Date */}
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">
            Report Date
          </label>
          <input
            id="report2-date"
            type="date"
            value={startDate}
            onChange={e => {
              const date = e.target.value;
              setStartDate(date);
              setEndDate(date);
            }}
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334] tabular-nums"
          />
        </div>

        {/* Shift */}
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">
            Shift
          </label>
          <select
            value={selectedShift}
            onChange={e => setSelectedShift(e.target.value)}
            aria-label="Filter by Shift"
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Shift</option>
            <option value="Shift-A">Shift-A</option>
            <option value="Shift-B">Shift-B</option>
            <option value="Shift-C">Shift-C</option>
          </select>
        </div>

        {/* Form Format */}
        <div className="lg:col-span-4">
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">
            Form Format
          </label>
          <select
            id="report2-form-select"
            value={selectedForm}
            onChange={e => setSelectedForm(e.target.value)}
            aria-label="Filter by Form Format"
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Authorized Forms</option>
            {authorizedForms.map(f => (
              <option key={f.code} value={f.code}>
                {f.code}: {f.title.split('–')[1]?.trim() || f.title}
              </option>
            ))}
          </select>
        </div>

        {/* Remarks */}
        <div className="lg:col-span-4 flex items-center justify-end">
          <button
            type="button"
            id="report2-open-remarks-btn"
            onClick={handleOpenRemarksModal}
            className="w-full sm:w-auto px-4 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] text-[#FFFFFF] text-xs font-bold inline-flex items-center justify-center gap-2 shadow-xs border border-[#FFE0DA]/40 transition-colors cursor-pointer"
          >
            <MessageSquarePlus size={15} />
            <span>Remarks</span>
            <span className="px-1.5 py-0.5 rounded bg-white/20 text-[10px] font-mono tabular-nums">
              {openRemarksCount} Open
            </span>
          </button>
        </div>

      </div>

      {/* Inline Feedback if not inside modal */}
      {feedback && !remarksModalOpen && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-[#EA5551]'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 hover:opacity-70 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Active Open Remarks Strip */}
      {activeBannerRemarks.length > 0 && (
        <div className="bg-[#FFF1EE] rounded-xl px-4 py-2.5 border border-[#F5D0CB] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={15} className="text-[#EA5551] shrink-0" />
            <span className="font-bold text-[#EA5551] shrink-0">
              {activeBannerRemarks.length} Active Remark{activeBannerRemarks.length > 1 ? 's' : ''}:
            </span>
            <span className="text-[#393334] truncate">
              <strong className="font-mono text-[#EA5551]">{activeBannerRemarks[0].formCode}</strong>{' '}
              — &ldquo;{activeBannerRemarks[0].remarkText}&rdquo; ({activeBannerRemarks[0].createdByName})
            </span>
          </div>
          <button
            type="button"
            onClick={handleOpenRemarksModal}
            className="px-2.5 py-1 rounded-md bg-[#FFFFFF] border border-[#F5D0CB] text-[#EA5551] hover:bg-[#EA5551] hover:text-[#FFFFFF] font-bold text-[11px] transition-colors cursor-pointer shrink-0"
          >
            View &amp; Respond
          </button>
        </div>
      )}

      {/* Inline Printable Format Container (Replaces Report Data Rows Table & KPI Cards) */}
      <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] shadow-xs overflow-hidden">
        {/* <div className="px-4 py-3 bg-[#FFF1EE] border-b border-[#F5D0CB] flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold text-[#EA5551] uppercase tracking-wider">
              Printable Format Preview ({filtered.length} Record{filtered.length === 1 ? '' : 's'})
            </h3>
            <span className="px-2 py-0.5 rounded bg-[#FFFFFF] border border-[#F5D0CB] text-[10px] font-mono font-bold text-[#393334]">
              {selectedForm === 'ALL' ? 'All Authorized Forms' : selectedForm}
            </span>
          </div>
          <span className="text-[11px] text-[#806B68] font-mono">
            {startDate || '...'} to {endDate || '...'} · Bally Jute S.Q.C. Report
          </span>
        </div> */}

        {/* Cell-Wise Correction Legend & Touch Hint (screen only, outside print iframe) */}
        {previewMode === 'form' && filtered.length > 0 && (
          <div className="px-4 py-2 bg-[#FFF8F6] border-b border-[#F5D0CB] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-[#393334] font-semibold">
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded-xs bg-[#FEF9C3] border border-[#EAB308]" />
                Pending
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded-xs bg-[#FFEDD5] border border-[#F97316]" />
                High
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded-xs bg-[#FEE2E2] border border-[#DC2626]" />
                Urgent / Rejected
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded-xs bg-[#DBEAFE] border border-[#2563EB]" />
                Awaiting Approval
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-3 h-3 rounded-xs bg-white border border-[#16A34A] relative overflow-hidden">
                  <span className="absolute top-0 right-0 w-0 h-0 border-t-[6px] border-t-[#16A34A] border-l-[6px] border-l-transparent" />
                </span>
                Approved
              </span>
            </div>
            <span className="text-[10px] text-[#806B68] inline-flex items-center gap-1">
              <MousePointerClick size={12} className="text-[#EA5551]" />
              {isHodOrAdmin
                ? 'Double-click any cell (or tap & use bar below) to raise remarks · Click corner indicator for history'
                : 'Tap or click corner indicator on highlighted cells to view/submit corrections'}
            </span>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center space-y-2">
            <p className="text-sm font-bold text-[#393334]">
              No inspection data found for the selected Date &amp; Form Format
            </p>
            <p className="text-xs text-[#806B68]">
              Adjust From Date, To Date, or Form Format above to display the printable SQC report layout.
            </p>
          </div>
        ) : (
          <div className="w-full bg-white overflow-x-auto">
            <iframe
              ref={previewIframeRef}
              title="Report 2 Print Preview"
              srcDoc={previewHtml}
              onLoad={handleIframeLoad}
              className="w-full min-h-[760px] border-0 bg-white block"
            />
          </div>
        )}
      </div>

      {/* Report 2 Collaborative Remarks Modal */}
      {remarksModalOpen && (
        <div
          id="report2-remarks-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report2-remarks-modal-title"
          className="fixed inset-0 z-[90] bg-[#393334]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
        >
          <div className="bg-[#FFFFFF] rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl border-2 border-[#F5D0CB] overflow-hidden">
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-[#EA5551] to-[#D46764] px-5 py-4 text-[#FFFFFF] flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 id="report2-remarks-modal-title" className="text-sm font-black tracking-tight flex items-center gap-2">
                  <MessageSquarePlus size={18} />
                  <span>Report 2 Remarks &amp; Multi-User Response Thread</span>
                </h3>
                <p className="text-[11px] text-white/90 mt-0.5">
                  Remarks posted here appear on every user&apos;s Floor Dashboard until closed by the creator or an Admin
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRemarksModalOpen(false)}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                aria-label="Close Remarks Window"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#FFF8F6]">
              {feedback && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                    feedback.type === 'error'
                      ? 'bg-rose-50 border-rose-200 text-[#EA5551]'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  <span>{feedback.text}</span>
                  <button
                    type="button"
                    onClick={() => setFeedback(null)}
                    className="p-0.5 hover:opacity-70 cursor-pointer"
                    aria-label="Dismiss feedback"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {/* New Remark Form */}
              <form
                onSubmit={handleCreateRemark}
                className="bg-[#FFFFFF] rounded-xl p-4 border border-[#F5D0CB] shadow-2xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-[#EA5551] uppercase tracking-wider">
                    Post New Report Remark
                  </h4>
                  <span className="text-[11px] text-[#806B68] font-mono">
                    Dates: {startDate || '-'} to {endDate || '-'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-semibold text-[#806B68] mb-1">
                      Form Reference
                    </label>
                    <select
                      value={remarkFormCode}
                      onChange={e => setRemarkFormCode(e.target.value)}
                      className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
                    >
                      <option value="ALL">All Authorized Forms</option>
                      {authorizedForms.map(f => (
                        <option key={f.code} value={f.code}>
                          {f.code}: {f.title.split('–')[1]?.trim() || f.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#806B68] mb-1">
                      Remark Details
                    </label>
                    <textarea
                      id="report2-new-remark-input"
                      rows={2}
                      value={newRemarkText}
                      onChange={e => setNewRemarkText(e.target.value)}
                      placeholder="Enter observation, corrective action request, or shift instruction..."
                      className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-3 py-2 text-xs text-[#393334] focus:outline-none focus:ring-1 focus:ring-[#EA5551]"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-[#806B68]">
                    Posting as <strong className="text-[#393334]">{currentUser.displayName}</strong> ({currentUser.role})
                  </span>
                  <button
                    type="submit"
                    id="report2-submit-remark-btn"
                    disabled={savingRemark}
                    className="px-4 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] disabled:opacity-60 text-[#FFFFFF] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send size={13} />
                    <span>{savingRemark ? 'Saving...' : 'Save Remark'}</span>
                  </button>
                </div>
              </form>

              {/* Thread Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-[#F5D0CB] bg-[#FFFFFF] p-0.5 text-xs">
                  {(['OPEN', 'CLOSED', 'ALL'] as const).map(tab => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setRemarkTab(tab)}
                      className={`px-3 py-1 rounded-md font-bold transition-colors cursor-pointer ${
                        remarkTab === tab
                          ? 'bg-[#EA5551] text-[#FFFFFF]'
                          : 'text-[#806B68] hover:text-[#393334]'
                      }`}
                    >
                      {tab === 'OPEN' ? 'Open' : tab === 'CLOSED' ? 'Closed' : 'All'}
                    </button>
                  ))}
                </div>

                {selectedForm !== 'ALL' && (
                  <label className="inline-flex items-center gap-2 text-xs text-[#393334] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={filterRemarksBySelectedForm}
                      onChange={e => setFilterRemarksBySelectedForm(e.target.checked)}
                      className="accent-[#EA5551]"
                    />
                    <span>Only {selectedForm} remarks</span>
                  </label>
                )}
              </div>

              {/* Remarks List */}
              {modalRemarks.length === 0 ? (
                <div className="bg-[#FFFFFF] rounded-xl p-8 border border-[#F5D0CB] text-center text-xs text-[#806B68]">
                  No remarks found for the current filter.
                </div>
              ) : (
                <div className="space-y-3">
                  {modalRemarks.map(remark => {
                    const isCreator = remark.createdById === currentUser.id;
                    const canClose = isCreator || isAdmin;
                    const isBusy = busyRemarkId === remark.id;
                    return (
                      <div
                        key={remark.id}
                        className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-2xs space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-[#EA5551] text-[#FFFFFF] text-[10px] font-mono font-bold">
                                {remark.formCode}
                              </span>
                              <span className="text-xs font-bold text-[#393334]">
                                {remark.formTitle}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  remark.status === 'OPEN'
                                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                }`}
                              >
                                {remark.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#806B68] flex flex-wrap items-center gap-2">
                              <span>
                                By <strong className="text-[#393334]">{remark.createdByName}</strong> ({remark.createdByRole})
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock size={11} />
                                {formatDateTime(remark.createdAt)}
                              </span>
                              {(remark.fromDate || remark.toDate) && (
                                <>
                                  <span>·</span>
                                  <span className="font-mono">
                                    Period: {remark.fromDate || '-'} to {remark.toDate || '-'}
                                  </span>
                                </>
                              )}
                            </p>
                          </div>

                          {remark.status === 'OPEN' && canClose && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCloseRemark(remark.id)}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-[#FFFFFF] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <CheckCircle2 size={13} />
                              <span>Close Remark</span>
                            </button>
                          )}
                        </div>

                        <div className="p-3 rounded-lg bg-[#FFF1EE] border border-[#FDE8E4] text-xs text-[#393334] font-medium whitespace-pre-wrap">
                          {remark.remarkText}
                        </div>

                        {/* Responses Thread */}
                        {remark.responses.length > 0 && (
                          <div className="space-y-2 pl-3 border-l-2 border-[#F5D0CB]">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA5551]">
                              User Responses ({remark.responses.length})
                            </div>
                            {remark.responses.map(resp => (
                              <div
                                key={resp.id}
                                className="p-2.5 rounded-lg bg-[#FFF8F6] border border-[#FDE8E4] text-xs space-y-1"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <span className="font-bold text-[#393334]">
                                    {resp.userName}{' '}
                                    <span className="font-normal text-[#806B68]">({resp.userRole})</span>
                                  </span>
                                  <span className="text-[#806B68] text-[10px]">
                                    {formatDateTime(resp.createdAt)}
                                  </span>
                                </div>
                                <p className="text-[#393334] whitespace-pre-wrap">{resp.responseText}</p>
                              </div>
                            ))}
                          </div>
                        )}

                        {remark.status === 'OPEN' ? (
                          <div className="flex flex-col sm:flex-row gap-2 pt-1">
                            <input
                              type="text"
                              value={replyDrafts[remark.id] || ''}
                              onChange={e =>
                                setReplyDrafts(prev => ({ ...prev, [remark.id]: e.target.value }))
                              }
                              onKeyDown={e => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleSendReply(remark);
                                }
                              }}
                              placeholder="Write your response or update..."
                              className="flex-1 bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-3 py-1.5 text-xs text-[#393334] focus:outline-none focus:ring-1 focus:ring-[#EA5551]"
                            />
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSendReply(remark)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] disabled:opacity-60 text-[#FFFFFF] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                            >
                              <Send size={13} />
                              <span>Respond</span>
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 font-semibold pt-1">
                            <Lock size={12} />
                            <span>
                              Closed by {remark.closedByName || remark.createdByName} on{' '}
                              {formatDateTime(remark.closedAt)}
                            </span>
                          </div>
                        )}

                        {remark.status === 'OPEN' && !canClose && (
                          <p className="text-[10px] text-[#806B68] italic">
                            Active cycle: only creator ({remark.createdByName}) or an Admin can close this remark.
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compact Touch-Friendly Cell Action Bar */}
      {selectedCell && !cellModalOpen && previewMode === 'form' && (
        <div
          id="report2-touch-cell-bar"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[75] max-w-[95vw] bg-[#393334] text-white border border-[#EA5551] rounded-xl px-3.5 py-2 shadow-xl flex flex-wrap items-center gap-2.5 text-xs"
        >
          <div className="min-w-0 truncate max-w-[55vw]">
            <span className="text-[#F5D0CB] font-mono font-bold mr-1.5">{selectedCell.formCode}</span>
            {selectedCell.batchNo && (
              <span className="mr-1.5">Batch <strong>{selectedCell.batchNo}</strong> ·</span>
            )}
            <span className="font-semibold">{selectedCell.columnLabel}</span>
            <span className="mx-1 text-[#F5D0CB]">=</span>
            <span className="font-mono font-bold">{selectedCell.currentValue || '(empty)'}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              const matches = getCorrectionsForCell(selectedCell);
              if (matches.length > 0) {
                setCellModalRequestId(matches[0].id);
                setCellModalMode('history');
              } else {
                setCellModalRequestId(null);
                setCellModalMode('new');
              }
              setCellModalOpen(true);
            }}
            disabled={!isHodOrAdmin && getCorrectionsForCell(selectedCell).length === 0}
            className="px-3 py-1 rounded-lg bg-[#EA5551] hover:bg-[#D46764] disabled:opacity-50 text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <MessageSquarePlus size={13} />
            <span>
              {getCorrectionsForCell(selectedCell).length > 0
                ? `View / Respond (${getCorrectionsForCell(selectedCell).length})`
                : isHodOrAdmin
                  ? 'Add Cell Remark'
                  : 'No Remarks'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSelectedCell(null)}
            className="p-1 text-white/70 hover:text-white cursor-pointer"
            aria-label="Dismiss selected cell bar"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Cell-Wise HOD Remarks & Correction Modal */}
      <CellCorrectionModal
        isOpen={cellModalOpen}
        onClose={() => {
          setCellModalOpen(false);
          if (searchParams.get('correctionId')) {
            const next = new URLSearchParams(searchParams);
            next.delete('correctionId');
            setSearchParams(next, { replace: true });
          }
        }}
        cell={selectedCell}
        corrections={activeCellCorrections}
        initialRequestId={cellModalRequestId}
        initialMode={cellModalMode}
        onSuccess={(message, updated) => {
          setFeedback({ type: 'success', text: message });
          if (updated) {
            setCellModalRequestId(updated.id);
            setCellModalMode('history');
            setPendingHighlight({
              recordId: updated.recordId,
              fieldId: updated.fieldId,
              columnLabel: updated.columnLabel,
              correctionId: updated.id,
            });
          }
        }}
      />
    </div>
  );
};
