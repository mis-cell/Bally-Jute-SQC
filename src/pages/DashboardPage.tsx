import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClipboardCheck,
  Clock,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  PlusCircle,
  ArrowUpRight,
  TrendingUp,
  Building,
  Layers,
  FileSpreadsheet,
  MessageSquare,
  Send,
  Lock,
} from 'lucide-react';
import { dataService } from '../services/dataService';
import { useAuth } from '../context/AuthContext';
import { StatCard, StatusBadge, ResultBadge } from '../components/common/Badges';
import { FORM_REGISTRY } from '../constants/formsRegistry';
import { useRealtimeData } from '../hooks/useRealtimeSync';
import { ReportRemarksPopupModal } from '../components/ReportRemarksPopupModal';

export const DashboardPage: React.FC = () => {
  const {
    currentUser,
    isAdmin,
    permittedForms,
    canAccessModule,
    canAccessForm,
    canViewRecord,
    hasPermission,
  } = useAuth();
  const navigate = useNavigate();
  const rawInspections = useRealtimeData(() => dataService.getInspections());
  const inspections = rawInspections.filter(rec => canViewRecord(rec));
  const reportRemarks = useRealtimeData(() => dataService.getReportRemarks());
  const cellCorrections = useRealtimeData(() => dataService.getCellCorrections());

  useEffect(() => {
    void dataService.refreshCellCorrections();
  }, [currentUser.id]);

  const cellStats = useMemo(() => {
    const open = cellCorrections.filter(c => c.status !== 'APPROVED');
    return {
      pending: cellCorrections.filter(c => c.status === 'PENDING').length,
      urgent: open.filter(c => c.priority === 'URGENT' || c.status === 'REJECTED').length,
      awaitingApproval: cellCorrections.filter(c => c.status === 'CORRECTED').length,
      overdue: open.filter(c => c.isOverdue).length,
      openList: open.slice(0, 5),
      totalOpen: open.length,
    };
  }, [cellCorrections]);

  const seenStorageKey = `sqc_remark_popup_seen_${currentUser.id}`;
  const [seenRemarksMap, setSeenRemarksMap] = useState<Record<string, string>>({});
  const [remarkTab, setRemarkTab] = useState<'OPEN' | 'CLOSED' | 'ALL'>('OPEN');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [busyRemarkId, setBusyRemarkId] = useState<string | null>(null);
  const [remarkFeedback, setRemarkFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(seenStorageKey);
      setSeenRemarksMap(raw ? (JSON.parse(raw) as Record<string, string>) : {});
    } catch {
      setSeenRemarksMap({});
    }
  }, [seenStorageKey]);

  const pendingPopupRemarks = useMemo(
    () =>
      reportRemarks.filter(r => {
        if (r.status !== 'OPEN') return false;
        const latestActorId = r.lastActivityById || r.createdById;
        if (latestActorId === currentUser.id) return false;
        return seenRemarksMap[r.id] !== r.updatedAt;
      }),
    [reportRemarks, currentUser.id, seenRemarksMap]
  );

  const visibleDashboardRemarks = useMemo(() => {
    if (remarkTab === 'ALL') return reportRemarks;
    return reportRemarks.filter(r => r.status === remarkTab);
  }, [reportRemarks, remarkTab]);

  const openRemarkCount = useMemo(
    () => reportRemarks.filter(r => r.status === 'OPEN').length,
    [reportRemarks]
  );
  const closedRemarkCount = useMemo(
    () => reportRemarks.filter(r => r.status === 'CLOSED').length,
    [reportRemarks]
  );

  const markRemarksSeen = (remarksToMark: typeof reportRemarks) => {
    setSeenRemarksMap(prev => {
      const next = { ...prev };
      remarksToMark.forEach(r => {
        next[r.id] = r.updatedAt;
      });
      try {
        localStorage.setItem(seenStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota issues
      }
      return next;
    });
  };

  const handlePopupDismiss = () => {
    markRemarksSeen(pendingPopupRemarks);
  };

  const handleRespondToRemark = async (remarkId: string, responseText: string) => {
    setBusyRemarkId(remarkId);
    setRemarkFeedback(null);
    try {
      const res = await dataService.addReportRemarkResponse(remarkId, responseText);
      if (!res.success) {
        setRemarkFeedback({ type: 'error', text: res.message || 'Unable to save response.' });
        return { success: false, message: res.message };
      }
      setReplyDrafts(prev => ({ ...prev, [remarkId]: '' }));
      setRemarkFeedback({
        type: 'success',
        text: 'Response recorded and broadcast to all team dashboards.',
      });
      return { success: true };
    } finally {
      setBusyRemarkId(null);
    }
  };

  const handleCloseRemark = async (remarkId: string) => {
    setBusyRemarkId(remarkId);
    setRemarkFeedback(null);
    try {
      const res = await dataService.closeReportRemark(remarkId);
      if (!res.success) {
        setRemarkFeedback({
          type: 'error',
          text: res.message || 'Only the remark creator or an Admin can close this remark.',
        });
        return { success: false, message: res.message };
      }
      setRemarkFeedback({ type: 'success', text: 'Remark closed. Notification cycle completed.' });
      return { success: true };
    } finally {
      setBusyRemarkId(null);
    }
  };

  const formatRemarkTime = (iso?: string) => {
    if (!iso) return '';
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString(undefined, {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Metric aggregates
  const total = inspections.length;
  const drafts = inspections.filter(i => i.status === 'Draft').length;
  const submitted = inspections.filter(i => i.status === 'Submitted').length;
  const approved = inspections.filter(i => i.status === 'Approved').length;
  const rejected = inspections.filter(i => i.status === 'Rejected').length;
  const returned = inspections.filter(i => i.status === 'Returned').length;
  const outOfStandard = inspections.filter(i => i.result === 'FAIL').length;

  // Department counts
  const deptMap: Record<string, number> = {};
  inspections.forEach(i => {
    deptMap[i.departmentName] = (deptMap[i.departmentName] || 0) + 1;
  });

  // Recent inspections
  const recentList = [...inspections]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 7);

  // Quick form shortcuts filtered to forms the user may access
  const candidateForms = ['FORM-01', 'FORM-10', 'FORM-16', 'FORM-20', 'FORM-23', 'FORM-29'];
  const popularForms = candidateForms.filter(f => canAccessForm(f));
  const fallbackForms =
    popularForms.length > 0 ? popularForms : permittedForms.slice(0, 6).filter(f => canAccessForm(f));
  const canCreateEntry = hasPermission('CREATE') && permittedForms.length > 0;
  const scopeLabel = isAdmin ? 'ALL (Admin)' : currentUser.dataScope || 'OWN';

  return (
    <div className="space-y-6">
      {/* Top Banner / Welcome */}
      <div className="bg-[#FFFFFF] rounded-xl p-5 border border-[#F5D0CB] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold text-[#EA5551] uppercase tracking-wider">
            SQC Mill Floor System · Bally Jute Co. Ltd.
          </p>
          <h2 className="text-xl font-bold text-[#393334] mt-1">SQC Dashboard</h2>
          <p className="text-xs text-[#806B68] mt-0.5 flex items-center gap-2 flex-wrap">
            <span>
              Logged in as <strong className="text-[#EA5551]">{currentUser.displayName}</strong> (
              {currentUser.role})
            </span>
            <span className="px-2 py-0.5 rounded bg-[#FFFFFF] text-[#EA5551] border border-[#F5D0CB] text-[10px] font-bold font-mono">
              Scope: {scopeLabel}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* {canCreateEntry && (
            <button
              id="dash-new-inspection-btn"
              onClick={() => navigate(`/new-inspection?form=${encodeURIComponent(permittedForms[0])}`)}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-gradient-to-r from-[#EA5551] to-[#D46764] text-[#FFFFFF] rounded-lg text-xs font-bold hover:from-[#D46764] hover:to-[#EA5551] border border-[#FFE0DA]/40 transition-colors shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PlusCircle size={15} />
              <span>New Inspection Entry</span>
            </button>
          )} */}
          {canAccessModule('REPORTS') && (
            <button
              id="dash-view-all-reports-btn"
              onClick={() => navigate('/reports')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FFF1EE] border border-[#F5D0CB] text-[#EA5551] rounded-lg text-xs font-semibold hover:bg-[#FFFFFF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet size={15} />
              <span>Generate Reports</span>
            </button>
          )}
          {canAccessModule('REPORTS_2') && (
            <button
              id="dash-view-report2-btn"
              onClick={() => navigate('/reports-2')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#EA5551] border border-[#FFE0DA]/40 text-[#FFFFFF] rounded-lg text-xs font-bold hover:bg-[#D46764] transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-2xs"
            >
              <FileSpreadsheet size={15} />
              <span>Report 2</span>
            </button>
          )}
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <StatCard
          id="stat-total"
          title="Total Inspections"
          value={total}
          subtitle="All recorded formats"
          icon={<ClipboardCheck size={18} />}
          color="slate"
        />
        <StatCard
          id="stat-drafts"
          title="Draft Records"
          value={drafts}
          subtitle="Pending inspector submit"
          icon={<Clock size={18} />}
          color="amber"
        />
        <StatCard
          id="stat-pending"
          title="Pending Approval"
          value={submitted}
          subtitle="Awaiting HOD review"
          icon={<TrendingUp size={18} />}
          color="blue"
        />
        <StatCard
          id="stat-approved"
          title="Approved (Locked)"
          value={approved}
          subtitle="Quality verified"
          icon={<CheckCircle2 size={18} />}
          color="emerald"
        />
        <StatCard
          id="stat-rejected"
          title="Rejected / Ret."
          value={rejected + returned}
          subtitle="Action required"
          icon={<RotateCcw size={18} />}
          color="rose"
        />
        <StatCard
          id="stat-failures"
          title="Out of Standard"
          value={outOfStandard}
          subtitle="Defect / Tolerance Fail"
          icon={<AlertTriangle size={18} />}
          color="rose"
        />
      </div>

      {/* Cell-Wise Pending Corrections Summary Card (Visible to All Users) */}
      <div
        id="dash-pending-cell-corrections-card"
        className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold text-[#EA5551] uppercase tracking-wider flex items-center gap-1.5">
              <AlertTriangle size={15} />
              <span>Pending Cell-Wise Corrections ({cellStats.totalOpen})</span>
            </h3>
            <p className="text-[11px] text-[#806B68] mt-0.5">
              HOD cell remarks requiring correction, reply, or verification in Report 2
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-[#FEF9C3] border border-[#EAB308] text-amber-900 font-bold">
              Pending: {cellStats.pending}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#DBEAFE] border border-[#2563EB] text-blue-900 font-bold">
              Awaiting Approval: {cellStats.awaitingApproval}
            </span>
            <span className="px-2 py-0.5 rounded bg-[#FEE2E2] border border-[#DC2626] text-red-900 font-bold">
              Urgent/Rejected: {cellStats.urgent}
            </span>
            {cellStats.overdue > 0 && (
              <span className="px-2 py-0.5 rounded bg-red-600 text-white font-bold">
                Overdue: {cellStats.overdue}
              </span>
            )}
            <button
              type="button"
              onClick={() => navigate('/remarks-management')}
              className="px-2.5 py-1 rounded-lg bg-[#EA5551] hover:bg-[#D46764] text-white font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Open Remarks Dashboard</span>
              <ArrowUpRight size={12} />
            </button>
          </div>
        </div>

        {cellStats.openList.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#F5D0CB] text-[#EA5551] font-semibold bg-[#FFF1EE]">
                  <th className="py-1.5 px-2.5">Ref #</th>
                  <th className="py-1.5 px-2.5">Form / Date</th>
                  <th className="py-1.5 px-2.5">Batch / Column</th>
                  <th className="py-1.5 px-2.5">Value</th>
                  <th className="py-1.5 px-2.5">Status</th>
                  <th className="py-1.5 px-2.5">Assigned To</th>
                  <th className="py-1.5 px-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#FDE8E4]">
                {cellStats.openList.map(c => {
                  const targetUrl = `/reports-2?correctionId=${encodeURIComponent(
                    c.id
                  )}&form=${encodeURIComponent(c.formCode)}&date=${encodeURIComponent(
                    c.reportDate
                  )}&shift=${encodeURIComponent(c.shiftId || '')}&recordId=${encodeURIComponent(
                    c.recordId
                  )}&fieldId=${encodeURIComponent(c.fieldId)}`;
                  return (
                    <tr key={c.id} className="hover:bg-[#FFF8F6]">
                      <td className="py-2 px-2.5 font-mono font-bold text-[#393334] whitespace-nowrap">
                        {c.requestCode}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        <span className="font-mono font-bold text-[#EA5551] mr-1">{c.formCode}</span>
                        <span className="text-[#806B68]">{c.reportDate}</span>
                      </td>
                      <td className="py-2 px-2.5">
                        {c.batchNo ? `Batch ${c.batchNo} · ` : ''}
                        <strong>{c.columnLabel}</strong>
                      </td>
                      <td className="py-2 px-2.5 font-mono text-[11px]">
                        <span>{c.originalValue || '-'}</span>
                        {c.correctedValue && (
                          <span className="text-blue-700 font-bold"> → {c.correctedValue}</span>
                        )}
                      </td>
                      <td className="py-2 px-2.5">
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${
                            c.status === 'REJECTED'
                              ? 'bg-[#FEE2E2] border-[#DC2626] text-red-900'
                              : c.status === 'CORRECTED'
                                ? 'bg-[#DBEAFE] border-[#2563EB] text-blue-900'
                                : c.priority === 'URGENT'
                                  ? 'bg-[#FEE2E2] border-[#DC2626] text-red-900'
                                  : c.priority === 'HIGH'
                                    ? 'bg-[#FFEDD5] border-[#F97316] text-orange-900'
                                    : 'bg-[#FEF9C3] border-[#EAB308] text-amber-900'
                          }`}
                        >
                          {c.status === 'CORRECTED' ? 'Awaiting Approval' : c.status}
                        </span>
                      </td>
                      <td className="py-2 px-2.5 text-[#393334] whitespace-nowrap">
                        {c.assignedToName}
                      </td>
                      <td className="py-2 px-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(targetUrl)}
                          className="px-2.5 py-1 rounded bg-[#EA5551] hover:bg-[#D46764] text-white text-[11px] font-bold cursor-pointer"
                        >
                          View Correction
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p-3 rounded-lg bg-[#FFF8F6] border border-[#FDE8E4] text-xs text-[#806B68] text-center">
            All cell-wise corrections are resolved and up to date.
          </div>
        )}
      </div>

      {/* Report 2 Collaborative Remarks Panel (Visible to All Users) */}
      <div
        id="dash-report-remarks-panel"
        className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold text-[#EA5551] uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare size={15} />
              <span>Report 2 Remarks &amp; Team Response Cycle</span>
            </h3>
            <p className="text-[11px] text-[#806B68] mt-0.5">
              Shared across all users; new remarks or replies notify teammates until closed by the creator or an Admin
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-[#F5D0CB] bg-[#FFF8F6] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setRemarkTab('OPEN')}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  remarkTab === 'OPEN' ? 'bg-[#EA5551] text-[#FFFFFF]' : 'text-[#806B68] hover:text-[#393334]'
                }`}
              >
                Open ({openRemarkCount})
              </button>
              <button
                type="button"
                onClick={() => setRemarkTab('CLOSED')}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  remarkTab === 'CLOSED' ? 'bg-[#EA5551] text-[#FFFFFF]' : 'text-[#806B68] hover:text-[#393334]'
                }`}
              >
                Closed ({closedRemarkCount})
              </button>
              <button
                type="button"
                onClick={() => setRemarkTab('ALL')}
                className={`px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                  remarkTab === 'ALL' ? 'bg-[#EA5551] text-[#FFFFFF]' : 'text-[#806B68] hover:text-[#393334]'
                }`}
              >
                All ({reportRemarks.length})
              </button>
            </div>

            {canAccessModule('REPORTS_2') && (
              <button
                type="button"
                onClick={() => navigate('/reports-2')}
                className="px-2.5 py-1 rounded-lg bg-[#FFF1EE] border border-[#F5D0CB] text-[#EA5551] hover:bg-[#EA5551] hover:text-[#FFFFFF] text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Open Report 2</span>
                <ArrowUpRight size={12} />
              </button>
            )}
          </div>
        </div>

        {remarkFeedback && (
          <div
            className={`px-3 py-2 rounded-lg border text-xs font-semibold ${
              remarkFeedback.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-[#EA5551]'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {remarkFeedback.text}
          </div>
        )}

        {visibleDashboardRemarks.length === 0 ? (
          <div className="p-4 rounded-lg bg-[#FFF8F6] border border-[#FDE8E4] text-xs text-[#806B68] text-center">
            {remarkTab === 'OPEN'
              ? 'No open report remarks right now.'
              : 'No remarks recorded in this category.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {visibleDashboardRemarks.map(remark => {
              const isCreator = remark.createdById === currentUser.id;
              const canClose = isCreator || isAdmin;
              const isBusy = busyRemarkId === remark.id;
              return (
                <div
                  key={remark.id}
                  className="rounded-xl border border-[#F5D0CB] bg-[#FFF8F6] p-3.5 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-[#EA5551] text-[#FFFFFF] text-[10px] font-mono font-bold">
                            {remark.formCode}
                          </span>
                          <span className="text-xs font-bold text-[#393334]">{remark.formTitle}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              remark.status === 'OPEN'
                                ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {remark.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#806B68] mt-1">
                          By <strong className="text-[#393334]">{remark.createdByName}</strong> ({remark.createdByRole}) ·{' '}
                          {formatRemarkTime(remark.createdAt)}
                          {(remark.fromDate || remark.toDate) && (
                            <span className="ml-1 font-mono">
                              · {remark.fromDate || '-'} to {remark.toDate || '-'}
                            </span>
                          )}
                        </p>
                      </div>

                      {remark.status === 'OPEN' && canClose && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleCloseRemark(remark.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-[#FFFFFF] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <CheckCircle2 size={12} />
                          <span>Close Remark</span>
                        </button>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#F5D0CB] text-xs text-[#393334] font-medium whitespace-pre-wrap">
                      {remark.remarkText}
                    </div>

                    {remark.responses.length > 0 && (
                      <div className="space-y-1.5 pl-2.5 border-l-2 border-[#F5D0CB] max-h-48 overflow-y-auto">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA5551]">
                          All Team Responses ({remark.responses.length})
                        </div>
                        {remark.responses.map(resp => (
                          <div
                            key={resp.id}
                            className="p-2 rounded-lg bg-[#FFFFFF] border border-[#FDE8E4] text-xs space-y-0.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                              <span className="font-bold text-[#393334]">
                                {resp.userName}{' '}
                                <span className="font-normal text-[#806B68]">({resp.userRole})</span>
                              </span>
                              <span className="text-[#806B68]">{formatRemarkTime(resp.createdAt)}</span>
                            </div>
                            <p className="text-[#393334] whitespace-pre-wrap">{resp.responseText}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {remark.status === 'OPEN' ? (
                    <div className="space-y-1 pt-1">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={replyDrafts[remark.id] || ''}
                          onChange={e =>
                            setReplyDrafts(prev => ({ ...prev, [remark.id]: e.target.value }))
                          }
                          onKeyDown={e => {
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              const val = (replyDrafts[remark.id] || '').trim();
                              if (val) void handleRespondToRemark(remark.id, val);
                            }
                          }}
                          placeholder="Write your response to this remark..."
                          className="flex-1 bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-2.5 py-1.5 text-xs text-[#393334] focus:outline-none focus:ring-1 focus:ring-[#EA5551]"
                        />
                        <button
                          type="button"
                          disabled={isBusy || !(replyDrafts[remark.id] || '').trim()}
                          onClick={() =>
                            handleRespondToRemark(remark.id, (replyDrafts[remark.id] || '').trim())
                          }
                          className="px-3 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] disabled:opacity-50 text-[#FFFFFF] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Send size={12} />
                          <span>Respond</span>
                        </button>
                      </div>
                      {!canClose && (
                        <p className="text-[10px] text-[#806B68]">
                          Only creator ({remark.createdByName}) or an Admin can close this remark.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 font-semibold pt-1">
                      <Lock size={12} />
                      <span>
                        Closed by {remark.closedByName || remark.createdByName} ({formatRemarkTime(remark.closedAt)})
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Grid: Pending Approval Alert + Quick Form launcher */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Recent Activity & Pending Approvals */}
        <div className="lg:col-span-2 space-y-6">
          {/* Pending Approval Table if any */}
          {submitted > 0 && (
            <div className="bg-[#FFFFFF]/75 border border-[#F5D0CB] rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold text-[#EA5551] uppercase tracking-wider">
                  Attention Required: Pending Inspection Approvals ({submitted})
                </h3>
                {canAccessModule('APPROVALS') && (
                  <button
                    id="dash-view-approvals-link"
                    onClick={() => navigate('/approvals')}
                    className="text-xs text-[#EA5551] hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Review Workflow</span>
                    <ArrowUpRight size={13} />
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-[#F5D0CB] text-[#EA5551] font-semibold">
                      <th className="py-2 px-2">Inspection #</th>
                      <th className="py-2 px-2">Form</th>
                      <th className="py-2 px-2">Department</th>
                      <th className="py-2 px-2">Submitted By</th>
                      <th className="py-2 px-2">Result</th>
                      <th className="py-2 px-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FDE8E4]">
                    {inspections
                      .filter(i => i.status === 'Submitted')
                      .slice(0, 4)
                      .map(item => (
                        <tr key={item.id} className="hover:bg-[#FFF1EE]">
                          <td className="py-2 px-2 font-mono font-bold text-[#EA5551] tabular-nums">
                            {item.inspectionNo}
                          </td>
                          <td className="py-2 px-2 text-[#393334] font-mono">{item.formCode}</td>
                          <td className="py-2 px-2 text-[#393334]">{item.departmentName}</td>
                          <td className="py-2 px-2 text-[#393334]">
                            {item.submittedBy || item.inspectorName}
                          </td>
                          <td className="py-2 px-2">
                            <ResultBadge result={item.result} />
                          </td>
                          <td className="py-2 px-2 text-right">
                            <button
                              id={`dash-review-btn-${item.id}`}
                              onClick={() => navigate(`/inspection/${item.id}`)}
                              className="px-2.5 py-1 bg-[#EA5551] text-[#FFFFFF] rounded text-[11px] font-semibold hover:bg-[#D46764] cursor-pointer whitespace-nowrap"
                            >
                              Open &amp; Review
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Recent Inspection Log */}
          <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-bold text-[#393334]">Recent Inspection Activities</h3>
                <p className="text-xs text-[#806B68]">
                  Authorized records matching your assigned module &amp; data scope
                </p>
              </div>
              {canAccessModule('INSPECTIONS') && (
                <button
                  id="dash-view-all-inspections"
                  onClick={() => navigate('/inspections')}
                  className="text-xs text-[#EA5551] hover:underline font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>View Full Registry</span>
                  <ArrowUpRight size={13} />
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#F5D0CB] text-[#EA5551] font-semibold bg-[#FFF1EE]">
                    <th className="py-2.5 px-3">Inspection #</th>
                    <th className="py-2.5 px-3">Date / Time</th>
                    <th className="py-2.5 px-3">Form Description</th>
                    <th className="py-2.5 px-3">Department</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Result</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#FDE8E4]">
                  {recentList.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#806B68]">
                        No inspection records found. Start live production entries using &quot;New Inspection Entry&quot;.
                      </td>
                    </tr>
                  ) : (
                    recentList.map(rec => (
                      <tr key={rec.id} className="hover:bg-[#FFEAE6] transition-colors">
                        <td className="py-2.5 px-3 font-mono font-bold text-[#EA5551] tabular-nums">
                          {rec.inspectionNo}
                        </td>
                        <td className="py-2.5 px-3 text-[#393334] tabular-nums whitespace-nowrap">
                          {rec.inspectionDate}{' '}
                          <span className="text-[10px] text-[#806B68]">{rec.inspectionTime}</span>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[#393334]">
                          <span className="font-mono text-[#EA5551] font-bold mr-1.5 tabular-nums">
                            {rec.formCode}
                          </span>
                          {rec.formTitle.split('–')[1]?.trim() || rec.formTitle}
                        </td>
                        <td className="py-2.5 px-3 text-[#393334]">{rec.departmentName}</td>
                        <td className="py-2.5 px-3">
                          <StatusBadge status={rec.status} />
                        </td>
                        <td className="py-2.5 px-3">
                          <ResultBadge result={rec.result} />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            id={`dash-open-record-${rec.id}`}
                            onClick={() => navigate(`/inspection/${rec.id}`)}
                            className="text-xs font-semibold text-[#EA5551] hover:bg-[#FFFFFF] px-2 py-1 rounded whitespace-nowrap cursor-pointer"
                          >
                            View / Check
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right 1 Col: Quick Launch & Department Statistics */}
        <div className="space-y-6">
          {/* Quick Form Launchpad */}
          <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-xs">
            <h3 className="text-xs font-bold text-[#EA5551] uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
              <Layers size={14} className="text-[#EA5551]" />
              <span>Permitted Form Quick Launch</span>
            </h3>
            <p className="text-[11px] text-[#806B68] mb-3">
              Direct access to digital quality forms granted to your account
            </p>

            {fallbackForms.length === 0 ? (
              <div className="p-3 rounded-lg bg-[#FFF8F6] border border-[#F5D0CB] text-[11px] text-[#806B68]">
                No inspection forms are assigned to your account.
              </div>
            ) : (
              <div className="space-y-2">
                {fallbackForms.map(fCode => {
                  const meta = FORM_REGISTRY[fCode];
                  if (!meta) return null;
                  return (
                    <button
                      key={fCode}
                      id={`quick-launch-${fCode.toLowerCase()}`}
                      onClick={() => navigate(`/new-inspection?form=${fCode}`)}
                      className="w-full text-left p-2.5 rounded-lg border border-[#FDE8E4] hover:border-[#F5D0CB] hover:bg-[#FFF1EE] transition-colors flex items-center justify-between group cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#393334] flex items-center gap-1.5">
                          <span className="font-mono text-[#FFFFFF] bg-[#EA5551] px-1.5 py-0.5 rounded text-[10px] tabular-nums shrink-0">
                            {meta.code}
                          </span>
                          <span className="group-hover:text-[#EA5551] truncate">{meta.title}</span>
                        </div>
                        <p className="text-[10px] text-[#806B68] mt-0.5 truncate">
                          {meta.department} · {meta.sampleUnit}
                        </p>
                      </div>
                      <ArrowUpRight size={14} className="text-[#EA5551] group-hover:text-[#EA5551] shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}

            {canCreateEntry && (
              <button
                id="dash-browse-all-forms-btn"
                onClick={() => navigate(`/new-inspection?form=${encodeURIComponent(permittedForms[0])}`)}
                className="w-full mt-3 py-2 text-center text-xs font-bold text-[#EA5551] hover:text-[#EA5551] bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg hover:bg-[#FFFFFF] transition-colors cursor-pointer"
              >
                Open Permitted Forms ({permittedForms.length}) →
              </button>
            )}
          </div>

          {/* Department Breakdown */}
          {/* <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-xs">
            <h3 className="text-xs font-bold text-[#EA5551] uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Building size={14} className="text-[#EA5551]" />
              <span>Department Inspection Volume</span>
            </h3>

            <div className="space-y-2.5 text-xs">
              {Object.entries(deptMap).length === 0 ? (
                <p className="text-[11px] text-[#806B68]">No inspection data recorded yet.</p>
              ) : (
                Object.entries(deptMap).map(([dept, count]) => {
                  const pct = total > 0 ? (count / total) * 100 : 0;
                  return (
                    <div key={dept} className="space-y-1">
                      <div className="flex justify-between text-[#393334] font-medium">
                        <span>{dept}</span>
                        <span className="font-mono font-bold text-[#EA5551] tabular-nums">
                          {count}
                        </span>
                      </div>
                      <div className="w-full bg-[#FFF1EE] rounded-full h-1.5 overflow-hidden border border-[#FDE8E4]">
                        <div
                          className="bg-gradient-to-r from-[#EA5551] to-[#D46764] h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(5, pct)}%` }}
                        ></div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div> */}
        </div>
      </div>

      {/* Automatic Popup for New / Updated Report Remarks from Other Users */}
      <ReportRemarksPopupModal
        remarks={pendingPopupRemarks}
        currentUserId={currentUser.id}
        isAdmin={isAdmin}
        onRespond={handleRespondToRemark}
        onCloseRemark={handleCloseRemark}
        onDismiss={handlePopupDismiss}
      />
    </div>
  );
};
