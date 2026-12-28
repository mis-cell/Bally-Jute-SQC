import React, { useState } from 'react';
import { MessageSquareWarning, Send, CheckCircle2, X, Clock } from 'lucide-react';
import { ReportRemark } from '../types';

interface ReportRemarksPopupModalProps {
  remarks: ReportRemark[];
  currentUserId: string;
  isAdmin?: boolean;
  onRespond: (remarkId: string, responseText: string) => Promise<{ success: boolean; message?: string }>;
  onCloseRemark: (remarkId: string) => Promise<{ success: boolean; message?: string }>;
  onDismiss: () => void;
}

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

export const ReportRemarksPopupModal: React.FC<ReportRemarksPopupModalProps> = ({
  remarks,
  currentUserId,
  isAdmin = false,
  onRespond,
  onCloseRemark,
  onDismiss,
}) => {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (remarks.length === 0) return null;

  const handleReply = async (remarkId: string) => {
    const text = (drafts[remarkId] || '').trim();
    if (!text) {
      setErrorMsg('Please write your response before submitting.');
      return;
    }
    setBusyId(remarkId);
    setErrorMsg(null);
    try {
      const res = await onRespond(remarkId, text);
      if (!res.success) {
        setErrorMsg(res.message || 'Unable to submit response.');
        return;
      }
      setDrafts(prev => ({ ...prev, [remarkId]: '' }));
    } finally {
      setBusyId(null);
    }
  };

  const handleClose = async (remarkId: string) => {
    setBusyId(remarkId);
    setErrorMsg(null);
    try {
      const res = await onCloseRemark(remarkId);
      if (!res.success) {
        setErrorMsg(res.message || 'Only the remark creator or an Admin can close this remark.');
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      id="dashboard-remarks-popup-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dashboard-remarks-popup-title"
      className="fixed inset-0 z-[95] bg-[#393334]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
    >
      <div className="bg-[#FFFFFF] rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col shadow-2xl border-2 border-[#F5D0CB] overflow-hidden">
        {/* Top Coral Banner */}
        <div className="bg-gradient-to-r from-[#EA5551] to-[#D46764] px-5 py-4 text-[#FFFFFF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-[#FFE0DA]/40 flex items-center justify-center shrink-0">
              <MessageSquareWarning size={20} className="text-[#FFFFFF]" />
            </div>
            <div>
              <h3 id="dashboard-remarks-popup-title" className="text-sm font-black tracking-tight">
                Please Update &amp; Respond to Report Remarks ({remarks.length})
              </h3>
              <p className="text-[11px] text-white/90 mt-0.5">
                Active remarks from Report 2 require team review until closed by the creator or an Admin
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            aria-label="Dismiss popup for now"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Remarks Stack */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-[#FFF8F6]">
          {errorMsg && (
            <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-[#EA5551]">
              {errorMsg}
            </div>
          )}

          {remarks.map(remark => {
            const isCreator = remark.createdById === currentUserId;
            const canClose = isCreator || isAdmin;
            const isBusy = busyId === remark.id;

            return (
              <div
                key={remark.id}
                className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] p-4 shadow-2xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#EA5551] text-[#FFFFFF] text-[10px] font-mono font-bold">
                        {remark.formCode}
                      </span>
                      <span className="text-xs font-bold text-[#393334]">{remark.formTitle}</span>
                    </div>
                    <p className="text-[11px] text-[#806B68] mt-1 flex flex-wrap items-center gap-2">
                      <span>
                        Creator: <strong className="text-[#393334]">{remark.createdByName}</strong> (
                        {remark.createdByRole})
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} />
                        {formatDateTime(remark.createdAt)}
                      </span>
                    </p>
                  </div>

                  {canClose && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleClose(remark.id)}
                      className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-[#FFFFFF] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <CheckCircle2 size={13} />
                      <span>{isCreator ? 'Close My Remark' : 'Close Remark'}</span>
                    </button>
                  )}
                </div>

                <div className="p-3 rounded-lg bg-[#FFF1EE] border border-[#FDE8E4] text-xs text-[#393334] font-medium whitespace-pre-wrap">
                  {remark.remarkText}
                </div>

                {remark.responses.length > 0 && (
                  <div className="space-y-2 pl-3 border-l-2 border-[#F5D0CB]">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA5551]">
                      Team Responses ({remark.responses.length})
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

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={drafts[remark.id] || ''}
                    onChange={e =>
                      setDrafts(prev => ({ ...prev, [remark.id]: e.target.value }))
                    }
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleReply(remark.id);
                      }
                    }}
                    placeholder="Enter your response or action update..."
                    className="flex-1 bg-[#FFFFFF] border border-[#F5D0CB] rounded-lg px-3 py-1.5 text-xs text-[#393334] focus:outline-none focus:ring-1 focus:ring-[#EA5551]"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleReply(remark.id)}
                    className="px-3.5 py-1.5 rounded-lg bg-[#EA5551] hover:bg-[#D46764] disabled:opacity-60 text-[#FFFFFF] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Send size={13} />
                    <span>Update Response</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#FFFFFF] border-t border-[#F5D0CB] flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-[#806B68]">
            You will be notified again whenever another user updates a remark.
          </span>
          <button
            type="button"
            onClick={onDismiss}
            className="px-4 py-1.5 rounded-lg border border-[#F5D0CB] bg-[#FFF1EE] hover:bg-[#FFE4DF] text-[#EA5551] text-xs font-bold cursor-pointer"
          >
            Dismiss for Now
          </button>
        </div>
      </div>
    </div>
  );
};
