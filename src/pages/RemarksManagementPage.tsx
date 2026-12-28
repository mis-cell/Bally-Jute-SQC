import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  Search,
  Download,
  FileSpreadsheet,
  Printer,
  ArrowUpRight,
  RefreshCw,
  ArrowUpDown,
  X,
  RotateCcw,
} from 'lucide-react';
import { dataService } from '../services/dataService';
import { useRealtimeData } from '../hooks/useRealtimeSync';
import { useAuth } from '../context/AuthContext';
import { FORM_REGISTRY } from '../constants/formsRegistry';
import { CellCorrectionRequest } from '../types';
import { CellCorrectionModal } from '../components/CellCorrectionModal';

const formatDateDDMMYYYY = (raw?: string): string => {
  if (!raw) return '-';
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return String(raw);
};

const formatDateTime = (iso?: string): string => {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const escapeCsv = (val: unknown): string => {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
};

const escapeHtml = (val: unknown): string =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const STATUS_BADGE: Record<string, string> = {
  PENDING: 'bg-[#FEF9C3] border-[#EAB308] text-amber-900',
  CORRECTED: 'bg-[#DBEAFE] border-[#2563EB] text-blue-900',
  APPROVED: 'bg-emerald-50 border-emerald-400 text-emerald-900',
  REJECTED: 'bg-[#FEE2E2] border-[#DC2626] text-red-900',
};

const PRIORITY_BADGE: Record<string, string> = {
  NORMAL: 'bg-yellow-50 border-yellow-300 text-yellow-800',
  HIGH: 'bg-[#FFEDD5] border-[#F97316] text-orange-900',
  URGENT: 'bg-[#FEE2E2] border-[#DC2626] text-red-900',
};

type SortKey = 'createdAt' | 'reportDate' | 'priority' | 'status' | 'formCode';

const PRIORITY_RANK: Record<string, number> = { URGENT: 3, HIGH: 2, NORMAL: 1 };
const STATUS_RANK: Record<string, number> = { REJECTED: 4, PENDING: 3, CORRECTED: 2, APPROVED: 1 };

export const RemarksManagementPage: React.FC = () => {
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const printIframeRef = useRef<HTMLIFrameElement | null>(null);

  const corrections = useRealtimeData(() => dataService.getCellCorrections());

  const [search, setSearch] = useState('');
  const [formFilter, setFormFilter] = useState('ALL');
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [batchFilter, setBatchFilter] = useState('');
  const [assignedFilter, setAssignedFilter] = useState('ALL');
  const [hodFilter, setHodFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [refreshing, setRefreshing] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [activeRequest, setActiveRequest] = useState<CellCorrectionRequest | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    void dataService.refreshCellCorrections();
  }, [currentUser?.id]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await dataService.refreshCellCorrections();
    } finally {
      setRefreshing(false);
    }
  };

  // Dynamic dropdown lists from accessible records
  const filterOptions = useMemo(() => {
    const forms = new Set<string>();
    const shifts = new Set<string>();
    const assignees = new Map<string, string>();
    const hods = new Map<string, string>();
    corrections.forEach(c => {
      if (c.formCode) forms.add(c.formCode);
      if (c.shiftId) shifts.add(c.shiftId);
      if (c.assignedToId) assignees.set(c.assignedToId, c.assignedToName || c.assignedToId);
      if (c.requestedById) hods.set(c.requestedById, c.requestedByName || c.requestedById);
    });
    return {
      forms: Array.from(forms).sort(),
      shifts: Array.from(shifts).sort(),
      assignees: Array.from(assignees.entries()).sort((a, b) => a[1].localeCompare(b[1])),
      hods: Array.from(hods.entries()).sort((a, b) => a[1].localeCompare(b[1])),
    };
  }, [corrections]);

  // 7 KPI metrics computed across all accessible requests
  const kpis = useMemo(() => {
    const total = corrections.length;
    const pending = corrections.filter(c => c.status === 'PENDING').length;
    const urgent = corrections.filter(c => c.priority === 'URGENT' && c.status !== 'APPROVED').length;
    const awaiting = corrections.filter(c => c.status === 'CORRECTED').length;
    const approved = corrections.filter(c => c.status === 'APPROVED').length;
    const rejected = corrections.filter(c => c.status === 'REJECTED').length;
    const overdue = corrections.filter(c => c.isOverdue).length;
    return { total, pending, urgent, awaiting, approved, rejected, overdue };
  }, [corrections]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const batchQ = batchFilter.trim().toLowerCase();

    const list = corrections.filter(c => {
      if (formFilter !== 'ALL' && c.formCode !== formFilter) return false;
      if (shiftFilter !== 'ALL' && c.shiftId !== shiftFilter && c.shiftName !== shiftFilter) return false;
      if (priorityFilter !== 'ALL' && c.priority !== priorityFilter) return false;
      if (statusFilter === 'OVERDUE' && !c.isOverdue) return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'OVERDUE' && c.status !== statusFilter) return false;
      if (assignedFilter !== 'ALL' && c.assignedToId !== assignedFilter) return false;
      if (hodFilter !== 'ALL' && c.requestedById !== hodFilter) return false;
      if (fromDate && c.reportDate < fromDate) return false;
      if (toDate && c.reportDate > toDate) return false;
      if (batchQ && !(c.batchNo || '').toLowerCase().includes(batchQ)) return false;
      if (q) {
        const hay = [
          c.requestCode,
          c.formCode,
          c.formTitle,
          c.batchNo,
          c.selectorName,
          c.columnLabel,
          c.originalValue,
          c.correctedValue,
          c.hodRemarks,
          c.userReply,
          c.requestedByName,
          c.assignedToName,
          c.inspectionNo,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'createdAt') {
        cmp = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      } else if (sortKey === 'reportDate') {
        cmp = (a.reportDate || '').localeCompare(b.reportDate || '');
      } else if (sortKey === 'priority') {
        cmp = (PRIORITY_RANK[a.priority] || 0) - (PRIORITY_RANK[b.priority] || 0);
      } else if (sortKey === 'status') {
        cmp = (STATUS_RANK[a.status] || 0) - (STATUS_RANK[b.status] || 0);
      } else if (sortKey === 'formCode') {
        cmp = (a.formCode || '').localeCompare(b.formCode || '');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [
    corrections,
    search,
    formFilter,
    shiftFilter,
    batchFilter,
    assignedFilter,
    hodFilter,
    priorityFilter,
    statusFilter,
    fromDate,
    toDate,
    sortKey,
    sortDir,
  ]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const resetFilters = () => {
    setSearch('');
    setFormFilter('ALL');
    setShiftFilter('ALL');
    setBatchFilter('');
    setAssignedFilter('ALL');
    setHodFilter('ALL');
    setPriorityFilter('ALL');
    setStatusFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  const buildExportRows = () =>
    filtered.map(c => ({
      'Ref Code': c.requestCode,
      'Inspection No': c.inspectionNo || '',
      Form: c.formCode,
      'Report Title': c.formTitle,
      'Report Date': formatDateDDMMYYYY(c.reportDate),
      Shift: c.shiftName || c.shiftId || '',
      'Batch No': c.batchNo || '',
      Selector: c.selectorName || '',
      Column: c.columnLabel,
      'Original Value': c.originalValue,
      'Suggested Value': c.suggestedValue || '',
      'Corrected Value': c.correctedValue || '',
      'HOD Remarks': c.hodRemarks,
      'User Reply': c.userReply || '',
      Priority: c.priority,
      Status: c.status,
      Overdue: c.isOverdue ? 'YES' : 'NO',
      'Requested By': c.requestedByName,
      'Assigned To': c.assignedToName,
      'Resolved By': c.resolvedByName || '',
      'Due Date': c.dueDate ? formatDateDDMMYYYY(c.dueDate) : '',
      'Created At': formatDateTime(c.createdAt),
      'Updated At': formatDateTime(c.updatedAt),
    }));

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      setFeedback({ type: 'error', text: 'No records match current filters to export.' });
      return;
    }
    const headers = Object.keys(rows[0]);
    const csv = [
      headers.map(escapeCsv).join(','),
      ...rows.map(r => headers.map(h => escapeCsv((r as Record<string, any>)[h])).join(',')),
    ].join('\r\n');
    triggerDownload(
      new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }),
      `sqc_cell_corrections_${new Date().toISOString().split('T')[0]}.csv`
    );
    setFeedback({ type: 'success', text: `Exported ${rows.length} record(s) to CSV.` });
  };

  const handleExportExcel = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      setFeedback({ type: 'error', text: 'No records match current filters to export.' });
      return;
    }
    const headers = Object.keys(rows[0]);
    const headHtml = headers.map(h => `<th style="background:#EA5551;color:#fff;font-weight:bold;border:1px solid #ccc;padding:6px;">${escapeHtml(h)}</th>`).join('');
    const bodyHtml = rows
      .map(
        r =>
          `<tr>${headers
            .map(h => `<td style="border:1px solid #ccc;padding:5px;">${escapeHtml((r as Record<string, any>)[h])}</td>`)
            .join('')}</tr>`
      )
      .join('');
    const xls = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8" /></head><body><table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table></body></html>`;
    triggerDownload(
      new Blob(['\uFEFF' + xls], { type: 'application/vnd.ms-excel;charset=utf-8;' }),
      `sqc_cell_corrections_${new Date().toISOString().split('T')[0]}.xls`
    );
    setFeedback({ type: 'success', text: `Exported ${rows.length} record(s) to Excel.` });
  };

  const handleExportPdf = () => {
    const rows = buildExportRows();
    if (rows.length === 0) {
      setFeedback({ type: 'error', text: 'No records match current filters to export.' });
      return;
    }
    const cols = [
      'Ref Code',
      'Form',
      'Report Date',
      'Shift',
      'Batch No',
      'Column',
      'Original Value',
      'Corrected Value',
      'Priority',
      'Status',
      'Requested By',
      'Assigned To',
      'HOD Remarks',
    ];
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>SQC Remarks & Correction Report</title>
<style>
  @page { size: A4 landscape; margin: 8mm; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 9.5px; color: #000; }
  h1 { font-size: 15px; margin: 0 0 4px; text-align: center; }
  p.meta { font-size: 10px; margin: 0 0 10px; text-align: center; color: #333; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; }
  th, td { border: 1px solid #000; padding: 4px 3px; text-align: left; vertical-align: top; word-break: break-word; }
  th { background: #f3e3e1; font-weight: 700; font-size: 9px; }
</style></head><body>
<h1>Bally Jute S.Q.C. — Remarks &amp; Cell Correction Management Report</h1>
<p class="meta">Generated: ${escapeHtml(new Date().toLocaleString())} &nbsp;|&nbsp; Records: ${rows.length} &nbsp;|&nbsp; Pending: ${kpis.pending} &nbsp;|&nbsp; Awaiting Approval: ${kpis.awaiting} &nbsp;|&nbsp; Urgent: ${kpis.urgent} &nbsp;|&nbsp; Overdue: ${kpis.overdue}</p>
<table><thead><tr>${cols.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>
<tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${escapeHtml((r as Record<string, any>)[c])}</td>`).join('')}</tr>`).join('')}</tbody></table>
</body></html>`;

    const iframe = printIframeRef.current;
    if (!iframe) return;
    iframe.srcdoc = html;
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        setFeedback({ type: 'error', text: 'Unable to open print preview for PDF export.' });
      }
    }, 250);
  };

  const openCorrectionInReport2 = (c: CellCorrectionRequest) => {
    navigate(
      `/reports-2?correctionId=${encodeURIComponent(c.id)}&form=${encodeURIComponent(
        c.formCode
      )}&date=${encodeURIComponent(c.reportDate)}&shift=${encodeURIComponent(
        c.shiftId || ''
      )}&recordId=${encodeURIComponent(c.recordId)}&fieldId=${encodeURIComponent(c.fieldId)}`
    );
  };

  const modalCorrections = useMemo(() => {
    if (!activeRequest) return [];
    return corrections.filter(
      c => c.recordId === activeRequest.recordId && c.fieldId === activeRequest.fieldId
    );
  }, [activeRequest, corrections]);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="bg-[#FFFFFF] rounded-xl p-4 border border-[#F5D0CB] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#393334] flex items-center gap-2">
            <ClipboardCheck size={19} className="text-[#EA5551]" />
            <span>Remarks &amp; Cell Correction Management Dashboard</span>
          </h2>
          <p className="text-xs text-[#806B68] mt-0.5">
            Track, filter, verify, audit, and export all Report 2 cell-wise HOD remarks and correction requests
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="px-3 py-1.5 rounded-lg border border-[#F5D0CB] bg-[#FFF8F6] hover:bg-[#FFF1EE] text-[#393334] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            id="remarks-export-csv-btn"
            onClick={handleExportCsv}
            className="px-3 py-1.5 rounded-lg border border-[#F5D0CB] bg-[#FFF1EE] hover:bg-[#FFE4DF] text-[#EA5551] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            id="remarks-export-excel-btn"
            onClick={handleExportExcel}
            className="px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet size={13} />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            id="remarks-export-pdf-btn"
            onClick={handleExportPdf}
            className="px-3 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <Printer size={13} />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`px-4 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-[#EA5551]'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X size={14} />
          </button>
        </div>
      )}

      {/* 7 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {[
          { label: 'Total', value: kpis.total, filter: 'ALL', cls: 'border-[#F5D0CB] bg-[#FFFFFF] text-[#393334]' },
          { label: 'Pending', value: kpis.pending, filter: 'PENDING', cls: 'border-[#EAB308] bg-[#FEF9C3]/60 text-amber-900' },
          { label: 'Urgent', value: kpis.urgent, filter: 'URGENT', cls: 'border-[#DC2626] bg-[#FEE2E2]/70 text-red-900' },
          { label: 'Awaiting Approval', value: kpis.awaiting, filter: 'CORRECTED', cls: 'border-[#2563EB] bg-[#DBEAFE]/70 text-blue-900' },
          { label: 'Approved', value: kpis.approved, filter: 'APPROVED', cls: 'border-emerald-400 bg-emerald-50 text-emerald-900' },
          { label: 'Rejected', value: kpis.rejected, filter: 'REJECTED', cls: 'border-rose-400 bg-rose-50 text-rose-900' },
          { label: 'Overdue', value: kpis.overdue, filter: 'OVERDUE', cls: 'border-red-600 bg-red-600 text-white' },
        ].map(card => (
          <button
            key={card.label}
            type="button"
            onClick={() => {
              if (card.filter === 'URGENT') {
                setPriorityFilter('URGENT');
                setStatusFilter('ALL');
              } else {
                setPriorityFilter('ALL');
                setStatusFilter(card.filter);
              }
            }}
            className={`rounded-xl border p-3 text-left shadow-2xs transition-transform hover:-translate-y-0.5 cursor-pointer ${card.cls}`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-85 truncate">
              {card.label}
            </div>
            <div className="text-xl font-black tabular-nums mt-0.5">{card.value}</div>
          </button>
        ))}
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-3.5 shadow-xs space-y-3 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <div className="lg:col-span-2 relative">
            <Search size={14} className="absolute left-2.5 top-2 text-[#806B68]" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search ref #, batch, selector, remark, user..."
              className="w-full pl-8 pr-3 py-1.5 bg-[#FFF8F6] border border-[#F5D0CB] rounded-lg text-xs text-[#393334]"
            />
          </div>

          <select
            value={formFilter}
            onChange={e => setFormFilter(e.target.value)}
            aria-label="Filter by Form"
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Forms</option>
            {(filterOptions.forms.length > 0
              ? filterOptions.forms
              : Object.keys(FORM_REGISTRY).slice(0, 20)
            ).map(code => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>

          <select
            value={shiftFilter}
            onChange={e => setShiftFilter(e.target.value)}
            aria-label="Filter by Shift"
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Shifts</option>
            {filterOptions.shifts.map(s => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <input
            type="date"
            value={fromDate}
            onChange={e => setFromDate(e.target.value)}
            aria-label="From Date"
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2 py-1.5 text-xs text-[#393334]"
          />

          <input
            type="date"
            value={toDate}
            onChange={e => setToDate(e.target.value)}
            aria-label="To Date"
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2 py-1.5 text-xs text-[#393334]"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 items-center">
          <input
            type="text"
            value={batchFilter}
            onChange={e => setBatchFilter(e.target.value)}
            placeholder="Batch / Machine No."
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2.5 py-1.5 text-xs text-[#393334]"
          />

          <select
            value={assignedFilter}
            onChange={e => setAssignedFilter(e.target.value)}
            aria-label="Filter by Assigned User"
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Assigned Users</option>
            {filterOptions.assignees.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={hodFilter}
            onChange={e => setHodFilter(e.target.value)}
            aria-label="Filter by HOD"
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All HOD / Requesters</option>
            {filterOptions.hods.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={e => setPriorityFilter(e.target.value)}
            aria-label="Filter by Priority"
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Priorities</option>
            <option value="NORMAL">Normal</option>
            <option value="HIGH">High</option>
            <option value="URGENT">Urgent</option>
          </select>

          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            aria-label="Filter by Status"
            className="bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="CORRECTED">Awaiting HOD Approval</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="OVERDUE">Overdue Only</option>
          </select>

          <button
            type="button"
            onClick={resetFilters}
            className="px-3 py-1.5 rounded-lg border border-[#F5D0CB] bg-[#FFF8F6] hover:bg-[#FFF1EE] text-[#806B68] hover:text-[#EA5551] font-bold text-xs inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>Reset Filters</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 bg-[#FFF1EE] border-b border-[#F5D0CB] flex items-center justify-between text-xs">
          <span className="font-bold text-[#EA5551] uppercase tracking-wider">
            Correction Requests ({filtered.length})
          </span>
          <span className="text-[11px] text-[#806B68]">Click any row to view conversation or verify</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#F5D0CB] bg-[#FFF8F6] text-[#EA5551] font-bold">
                <th className="py-2.5 px-3">Ref #</th>
                <th className="py-2.5 px-3 cursor-pointer" onClick={() => toggleSort('formCode')}>
                  <span className="inline-flex items-center gap-1">Form <ArrowUpDown size={11} /></span>
                </th>
                <th className="py-2.5 px-3 cursor-pointer" onClick={() => toggleSort('reportDate')}>
                  <span className="inline-flex items-center gap-1">Date / Shift <ArrowUpDown size={11} /></span>
                </th>
                <th className="py-2.5 px-3">Batch / Selector</th>
                <th className="py-2.5 px-3">Column &amp; Values</th>
                <th className="py-2.5 px-3 cursor-pointer" onClick={() => toggleSort('priority')}>
                  <span className="inline-flex items-center gap-1">Priority <ArrowUpDown size={11} /></span>
                </th>
                <th className="py-2.5 px-3 cursor-pointer" onClick={() => toggleSort('status')}>
                  <span className="inline-flex items-center gap-1">Status <ArrowUpDown size={11} /></span>
                </th>
                <th className="py-2.5 px-3">Assigned / HOD</th>
                <th className="py-2.5 px-3 cursor-pointer" onClick={() => toggleSort('createdAt')}>
                  <span className="inline-flex items-center gap-1">Created <ArrowUpDown size={11} /></span>
                </th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FDE8E4]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 px-4 text-center text-[#806B68]">
                    No cell-wise correction requests found for the selected filters.
                  </td>
                </tr>
              ) : (
                filtered.map(c => (
                  <tr
                    key={c.id}
                    onClick={() => {
                      setActiveRequest(c);
                      setModalOpen(true);
                    }}
                    className="hover:bg-[#FFF1EE]/60 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-3 font-mono font-bold text-[#393334] whitespace-nowrap">
                      {c.requestCode}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-1.5 py-0.5 rounded bg-[#EA5551] text-white font-mono text-[10px] font-bold">
                        {c.formCode}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-semibold text-[#393334] tabular-nums">
                        {formatDateDDMMYYYY(c.reportDate)}
                      </div>
                      <div className="text-[10px] text-[#806B68]">{c.shiftName || c.shiftId || '-'}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-[#393334]">{c.batchNo || '-'}</div>
                      <div className="text-[10px] text-[#806B68]">{c.selectorName || '-'}</div>
                    </td>
                    <td className="py-2.5 px-3 max-w-[240px]">
                      <div className="font-bold text-[#EA5551]">{c.columnLabel}</div>
                      <div className="font-mono text-[11px] text-[#393334]">
                        {c.originalValue || '(empty)'}
                        {c.correctedValue && (
                          <span className="text-blue-700 font-bold"> → {c.correctedValue}</span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#806B68] truncate">{c.hodRemarks}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${PRIORITY_BADGE[c.priority] || ''}`}>
                        {c.priority}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="flex flex-col gap-1 items-start">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${STATUS_BADGE[c.status] || ''}`}>
                          {c.status === 'CORRECTED' ? 'Awaiting Approval' : c.status}
                        </span>
                        {c.isOverdue && (
                          <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-bold uppercase">
                            Overdue
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className="font-semibold text-[#393334]">{c.assignedToName}</div>
                      <div className="text-[10px] text-[#806B68]">By: {c.requestedByName}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[11px] text-[#806B68] tabular-nums">
                      {formatDateTime(c.createdAt)}
                    </td>
                    <td
                      className="py-2.5 px-3 text-right whitespace-nowrap"
                      onClick={e => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openCorrectionInReport2(c)}
                          className="px-2 py-1 rounded border border-[#F5D0CB] bg-[#FFF1EE] hover:bg-[#FFE4DF] text-[#EA5551] font-bold text-[10px] inline-flex items-center gap-0.5 cursor-pointer"
                          title="Jump directly to this cell in Report 2"
                        >
                          <span>Report 2</span>
                          <ArrowUpRight size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRequest(c);
                            setModalOpen(true);
                          }}
                          className="px-2 py-1 rounded bg-[#EA5551] hover:bg-[#D46764] text-white font-bold text-[10px] cursor-pointer"
                        >
                          Details
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Hidden iframe strictly for PDF print export */}
      <iframe
        ref={printIframeRef}
        title="Remarks PDF Export Frame"
        className="w-0 h-0 border-0 fixed -left-[9999px] -top-[9999px]"
      />

      {/* Detail / Verification Modal */}
      <CellCorrectionModal
        isOpen={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setActiveRequest(null);
        }}
        corrections={modalCorrections}
        initialRequestId={activeRequest?.id || null}
        initialMode="history"
        onSuccess={msg => {
          setFeedback({ type: 'success', text: msg });
        }}
      />
    </div>
  );
};
