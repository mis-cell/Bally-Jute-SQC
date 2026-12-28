import { CellCorrectionRequest, InspectionRecord } from '../types';

export interface SelectedReportCell {
  recordId: string;
  inspectionNo: string;
  formCode: string;
  formTitle: string;
  reportDate: string;
  shiftId: string;
  shiftName: string;
  batchNo: string;
  selectorName: string;
  inspectorId: string;
  inspectorName: string;
  columnLabel: string;
  fieldId: string;
  fieldPath: string;
  readingIndex: number | null;
  currentValue: string;
  isEditable: boolean;
}

const STATUS_PRIORITY_ORDER: Record<string, number> = {
  REJECTED: 5,
  URGENT_OPEN: 4,
  CORRECTED: 3,
  HIGH_OPEN: 2,
  NORMAL_OPEN: 1,
  APPROVED: 0,
};

function getVisualBucket(req: CellCorrectionRequest): {
  cls: string;
  rank: number;
  label: string;
  indicatorColor: string;
} {
  if (req.status === 'REJECTED') {
    return { cls: 'sqc-cell-rejected', rank: STATUS_PRIORITY_ORDER.REJECTED, label: 'Rejected', indicatorColor: '#DC2626' };
  }
  if (req.status === 'PENDING' && req.priority === 'URGENT') {
    return { cls: 'sqc-cell-urgent', rank: STATUS_PRIORITY_ORDER.URGENT_OPEN, label: 'Urgent Pending', indicatorColor: '#DC2626' };
  }
  if (req.status === 'CORRECTED') {
    return { cls: 'sqc-cell-corrected', rank: STATUS_PRIORITY_ORDER.CORRECTED, label: 'Awaiting HOD Approval', indicatorColor: '#2563EB' };
  }
  if (req.status === 'PENDING' && req.priority === 'HIGH') {
    return { cls: 'sqc-cell-high', rank: STATUS_PRIORITY_ORDER.HIGH_OPEN, label: 'High Priority Pending', indicatorColor: '#F97316' };
  }
  if (req.status === 'PENDING') {
    return { cls: 'sqc-cell-pending', rank: STATUS_PRIORITY_ORDER.NORMAL_OPEN, label: 'Pending Correction', indicatorColor: '#EAB308' };
  }
  return { cls: 'sqc-cell-approved', rank: STATUS_PRIORITY_ORDER.APPROVED, label: 'Approved & Resolved', indicatorColor: '#16A34A' };
}

function slugify(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'col';
}

function formatDateTimeShort(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} ${hh}:${min}`;
}

function formatDisplayDate(raw?: string): string {
  if (!raw) return '';
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return String(raw);
}

/**
 * Expands a table's <thead> rows (accounting for rowspan/colspan) into column labels.
 */
function extractColumnHeaders(table: HTMLTableElement): string[] {
  const thead = table.querySelector('thead');
  if (!thead) return [];
  const rows = Array.from(thead.querySelectorAll('tr'));
  if (rows.length === 0) return [];

  const grid: string[][] = [];
  for (let r = 0; r < rows.length; r++) {
    grid[r] = grid[r] || [];
    let col = 0;
    const cells = Array.from(rows[r].querySelectorAll('th, td'));
    for (const cell of cells) {
      while (grid[r][col] !== undefined) col++;
      const rowspan = Math.max(1, parseInt(cell.getAttribute('rowspan') || '1', 10) || 1);
      const colspan = Math.max(1, parseInt(cell.getAttribute('colspan') || '1', 10) || 1);
      const text = (cell.textContent || '').replace(/\s+/g, ' ').trim();
      for (let rr = 0; rr < rowspan; rr++) {
        grid[r + rr] = grid[r + rr] || [];
        for (let cc = 0; cc < colspan; cc++) {
          grid[r + rr][col + cc] = text;
        }
      }
      col += colspan;
    }
  }

  const maxCols = Math.max(0, ...grid.map(r => r.length));
  const labels: string[] = [];
  for (let c = 0; c < maxCols; c++) {
    const parts: string[] = [];
    for (let r = 0; r < rows.length; r++) {
      const part = (grid[r]?.[c] || '').trim();
      if (part && parts[parts.length - 1] !== part) {
        parts.push(part);
      }
    }
    labels.push(parts.join(' - ') || `Column ${c + 1}`);
  }
  return labels;
}

const READONLY_HEADER_RE =
  /\b(avg|average|min\b|max\b|range|cv\s*%?|cv\s*percent|converted|result|status|sl\.?\s*no|sample\s*no|#\b|std\.?\s*sliver|target\s*wt)\b/i;

function normalizeCompare(v: unknown): string {
  return String(v ?? '').trim().toLowerCase();
}

/**
 * Resolves a table cell's backing InspectionRecord field path when explicit data-field-id is absent.
 */
function inferFieldMapping(
  rec: InspectionRecord | undefined,
  headerLabel: string,
  cellText: string,
  readingIndex: number | null
): { fieldId: string; fieldPath: string; isEditable: boolean } {
  const cleanLabel = headerLabel.replace(/\s+/g, ' ').trim();
  const displayVal = cellText === '-' ? '' : cellText.trim();
  const isReadonlyByHeader = READONLY_HEADER_RE.test(cleanLabel);

  if (!rec) {
    return {
      fieldId: `col.${slugify(cleanLabel)}${readingIndex !== null ? `.${readingIndex}` : ''}`,
      fieldPath: '',
      isEditable: false,
    };
  }

  const normText = normalizeCompare(displayVal);
  const labelLower = cleanLabel.toLowerCase();

  // Check exact known common mappings first
  if (/\bresult\b/i.test(cleanLabel) && !/\baction\b/i.test(cleanLabel)) {
    return { fieldId: 'result', fieldPath: 'result', isEditable: false };
  }
  if (/^quality$/i.test(cleanLabel) || labelLower.endsWith('- quality')) {
    if (rec.formData && 'quality' in rec.formData) {
      return { fieldId: 'formData.quality', fieldPath: 'formData.quality', isEditable: true };
    }
    if (rec.qualityName) {
      return { fieldId: 'qualityName', fieldPath: 'qualityName', isEditable: true };
    }
  }

  // Match reading row property when readingIndex is present
  if (readingIndex !== null && Array.isArray(rec.readingRows) && rec.readingRows[readingIndex]) {
    const rowObj = rec.readingRows[readingIndex];
    const rowEntries = Object.entries(rowObj);
    if (normText) {
      // Prefer key whose name shares tokens with the header
      const headerTokens = labelLower.split(/[^a-z0-9]+/).filter(t => t.length >= 2);
      let bestKey: string | null = null;
      let bestScore = -1;
      for (const [k, v] of rowEntries) {
        if (normalizeCompare(v) !== normText) continue;
        const kLower = k.toLowerCase();
        const score = headerTokens.reduce((acc, tok) => acc + (kLower.includes(tok) ? 2 : 0), 0);
        if (score > bestScore) {
          bestScore = score;
          bestKey = k;
        }
      }
      if (bestKey) {
        return {
          fieldId: `reading.${readingIndex}.${bestKey}`,
          fieldPath: `readingRows.${readingIndex}.${bestKey}`,
          isEditable: !isReadonlyByHeader && bestKey !== 'sampleNo',
        };
      }
    }
  }

  // Check numeric column header like "(1)" .. "(10)" -> readingRows[idx]
  const readingNumMatch = cleanLabel.match(/\((\d+)\)\s*$/);
  if (readingNumMatch && Array.isArray(rec.readingRows)) {
    const idx = parseInt(readingNumMatch[1], 10) - 1;
    const rowObj = rec.readingRows[idx];
    if (idx >= 0 && rowObj && typeof rowObj === 'object') {
      const candidateKeys = Object.keys(rowObj).filter(k =>
        /(observed|weight|mr|moisture|length|cut|width|ends|picks|tpi|strength|gsm|value|reading)/i.test(k)
      );
      const exactValKey =
        candidateKeys.find(k => normalizeCompare(rowObj[k]) === normText) ||
        candidateKeys[0];
      if (exactValKey) {
        return {
          fieldId: `reading.${idx}.${exactValKey}`,
          fieldPath: `readingRows.${idx}.${exactValKey}`,
          isEditable: true,
        };
      }
    }
  }

  // Match formData property
  if (rec.formData && typeof rec.formData === 'object') {
    const fdEntries = Object.entries(rec.formData);
    const headerTokens = labelLower.split(/[^a-z0-9]+/).filter(t => t.length >= 2);
    let bestKey: string | null = null;
    let bestScore = -1;
    for (const [k, v] of fdEntries) {
      if (v !== null && v !== undefined && typeof v === 'object') continue;
      if (normText && normalizeCompare(v) !== normText) continue;
      const kLower = k.toLowerCase();
      const score = headerTokens.reduce((acc, tok) => acc + (kLower.includes(tok) ? 2 : 0), 0);
      if (score > bestScore && score > 0) {
        bestScore = score;
        bestKey = k;
      }
    }
    if (bestKey) {
      return {
        fieldId: `formData.${bestKey}`,
        fieldPath: `formData.${bestKey}`,
        isEditable: !isReadonlyByHeader,
      };
    }
  }

  // Match summaryMetrics (always read-only calculated)
  if (rec.summaryMetrics && typeof rec.summaryMetrics === 'object') {
    const headerTokens = labelLower.split(/[^a-z0-9]+/).filter(t => t.length >= 2);
    for (const [k, v] of Object.entries(rec.summaryMetrics)) {
      if (normText && normalizeCompare(v) === normText) {
        const kLower = k.toLowerCase();
        if (headerTokens.some(tok => kLower.includes(tok))) {
          return {
            fieldId: `summary.${k}`,
            fieldPath: `summaryMetrics.${k}`,
            isEditable: false,
          };
        }
      }
    }
  }

  return {
    fieldId: `col.${slugify(cleanLabel)}${readingIndex !== null ? `.${readingIndex}` : ''}`,
    fieldPath: '',
    isEditable: false,
  };
}

const ENHANCER_CSS = `
/* ================================================================
   REPORT 2 CELL-WISE REMARKS & CORRECTION HIGHLIGHTS (SCREEN ONLY)
   ================================================================ */
@media screen {
  td[data-record-id] {
    position: relative;
    cursor: pointer;
    transition: background-color 0.15s ease, box-shadow 0.15s ease;
  }
  td[data-record-id]:hover {
    box-shadow: inset 0 0 0 1.5px rgba(234, 85, 81, 0.55);
  }
  td.sqc-cell-selected {
    box-shadow: inset 0 0 0 2px #EA5551 !important;
  }
  td.sqc-cell-pending {
    background-color: #FEF9C3 !important;
    box-shadow: inset 0 0 0 1.5px #EAB308 !important;
  }
  td.sqc-cell-high {
    background-color: #FFEDD5 !important;
    box-shadow: inset 0 0 0 1.5px #F97316 !important;
  }
  td.sqc-cell-urgent,
  td.sqc-cell-rejected {
    background-color: #FEE2E2 !important;
    box-shadow: inset 0 0 0 1.5px #DC2626 !important;
  }
  td.sqc-cell-corrected {
    background-color: #DBEAFE !important;
    box-shadow: inset 0 0 0 1.5px #2563EB !important;
  }
  td.sqc-cell-approved {
    /* Restore normal background; green indicator shows resolved */
    box-shadow: inset 0 0 0 1px rgba(22, 163, 74, 0.35);
  }
  @keyframes sqcPulseCell {
    0% { box-shadow: inset 0 0 0 2px #EA5551, 0 0 0 0 rgba(234, 85, 81, 0.7); }
    50% { box-shadow: inset 0 0 0 3px #EA5551, 0 0 0 7px rgba(234, 85, 81, 0); }
    100% { box-shadow: inset 0 0 0 2px #EA5551, 0 0 0 0 rgba(234, 85, 81, 0); }
  }
  td.sqc-cell-pulse {
    animation: sqcPulseCell 1.1s ease-in-out 4;
    z-index: 5;
  }
  .sqc-comment-indicator {
    position: absolute;
    top: 0;
    right: 0;
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 0 10px 10px 0;
    border-color: transparent #DC2626 transparent transparent;
    cursor: pointer;
    z-index: 4;
  }
  .sqc-comment-indicator.is-pending { border-right-color: #EAB308; }
  .sqc-comment-indicator.is-high { border-right-color: #F97316; }
  .sqc-comment-indicator.is-urgent,
  .sqc-comment-indicator.is-rejected { border-right-color: #DC2626; }
  .sqc-comment-indicator.is-corrected { border-right-color: #2563EB; }
  .sqc-comment-indicator.is-approved { border-right-color: #16A34A; }
  .sqc-comment-count {
    position: absolute;
    bottom: 1px;
    right: 2px;
    font-size: 8px;
    font-weight: 800;
    line-height: 1;
    padding: 1px 3px;
    border-radius: 3px;
    background: #393334;
    color: #ffffff;
    pointer-events: none;
    z-index: 4;
  }
  #sqc-cell-tooltip {
    position: fixed;
    display: none;
    max-width: 280px;
    z-index: 99999;
    background: #393334;
    color: #FFF8F6;
    border: 1px solid #EA5551;
    border-radius: 6px;
    padding: 8px 10px;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 11px;
    line-height: 1.4;
    box-shadow: 0 8px 24px rgba(57, 51, 52, 0.35);
    pointer-events: none;
  }
  #sqc-cell-tooltip .sqc-tt-head {
    font-weight: 700;
    color: #F5D0CB;
    margin-bottom: 3px;
    font-size: 11px;
  }
  #sqc-cell-tooltip .sqc-tt-body {
    color: #FFFFFF;
    white-space: pre-wrap;
    word-break: break-word;
    margin-bottom: 4px;
  }
  #sqc-cell-tooltip .sqc-tt-meta {
    color: #E7D2CE;
    font-size: 10px;
    border-top: 1px solid rgba(245, 208, 203, 0.25);
    padding-top: 3px;
  }
}
@media print {
  .sqc-comment-indicator,
  .sqc-comment-count,
  #sqc-cell-tooltip {
    display: none !important;
  }
  td.sqc-cell-pending,
  td.sqc-cell-high,
  td.sqc-cell-urgent,
  td.sqc-cell-rejected,
  td.sqc-cell-corrected,
  td.sqc-cell-approved,
  td.sqc-cell-selected,
  td.sqc-cell-pulse {
    background-color: transparent !important;
    box-shadow: none !important;
    animation: none !important;
  }
}
`;

// Injected safely at runtime into the Report 2 preview iframe.
// Uses strictly textContent for tooltip fields (zero raw HTML interpolation).
const ENHANCER_SCRIPT = `
(function() {
  if (window.__sqcCellEnhancerReady) return;
  window.__sqcCellEnhancerReady = true;

  var tooltip = document.createElement('div');
  tooltip.id = 'sqc-cell-tooltip';
  document.body.appendChild(tooltip);

  function extractPayload(td) {
    var rIdx = td.getAttribute('data-reading-index');
    return {
      recordId: td.getAttribute('data-record-id') || '',
      inspectionNo: td.getAttribute('data-inspection-no') || '',
      formCode: td.getAttribute('data-form-code') || '',
      formTitle: td.getAttribute('data-form-title') || '',
      reportDate: td.getAttribute('data-report-date') || '',
      shiftId: td.getAttribute('data-shift-id') || '',
      shiftName: td.getAttribute('data-shift-name') || '',
      batchNo: td.getAttribute('data-batch-no') || '',
      selectorName: td.getAttribute('data-selector-name') || '',
      inspectorId: td.getAttribute('data-inspector-id') || '',
      inspectorName: td.getAttribute('data-inspector-name') || '',
      columnLabel: td.getAttribute('data-column-label') || '',
      fieldId: td.getAttribute('data-field-id') || '',
      fieldPath: td.getAttribute('data-field-path') || '',
      readingIndex: rIdx !== null && rIdx !== '' ? Number(rIdx) : null,
      currentValue: td.getAttribute('data-raw-value') !== null ? td.getAttribute('data-raw-value') : '',
      isEditable: td.getAttribute('data-editable') === 'true'
    };
  }

  function clearSelection() {
    var prev = document.querySelectorAll('td.sqc-cell-selected');
    for (var i = 0; i < prev.length; i++) prev[i].classList.remove('sqc-cell-selected');
  }

  function showTooltip(td, clientX, clientY) {
    var head = td.getAttribute('data-tt-head');
    if (!head) return;
    while (tooltip.firstChild) tooltip.removeChild(tooltip.firstChild);

    var headEl = document.createElement('div');
    headEl.className = 'sqc-tt-head';
    headEl.textContent = head;
    tooltip.appendChild(headEl);

    var bodyText = td.getAttribute('data-tt-body') || '';
    if (bodyText) {
      var bodyEl = document.createElement('div');
      bodyEl.className = 'sqc-tt-body';
      bodyEl.textContent = bodyText;
      tooltip.appendChild(bodyEl);
    }

    var metaText = td.getAttribute('data-tt-meta') || '';
    if (metaText) {
      var metaEl = document.createElement('div');
      metaEl.className = 'sqc-tt-meta';
      metaEl.textContent = metaText;
      tooltip.appendChild(metaEl);
    }

    tooltip.style.display = 'block';
    var pad = 12;
    var rect = tooltip.getBoundingClientRect();
    var x = clientX + pad;
    var y = clientY + pad;
    if (x + rect.width > window.innerWidth - 8) x = Math.max(8, clientX - rect.width - pad);
    if (y + rect.height > window.innerHeight - 8) y = Math.max(8, clientY - rect.height - pad);
    tooltip.style.left = x + 'px';
    tooltip.style.top = y + 'px';
  }

  function hideTooltip() {
    tooltip.style.display = 'none';
  }

  document.addEventListener('mouseover', function(e) {
    var td = e.target && e.target.closest ? e.target.closest('td[data-tt-head]') : null;
    if (td) showTooltip(td, e.clientX, e.clientY);
  });

  document.addEventListener('mousemove', function(e) {
    if (tooltip.style.display !== 'block') return;
    var td = e.target && e.target.closest ? e.target.closest('td[data-tt-head]') : null;
    if (td) showTooltip(td, e.clientX, e.clientY);
    else hideTooltip();
  });

  document.addEventListener('mouseout', function(e) {
    var fromTd = e.target && e.target.closest ? e.target.closest('td[data-tt-head]') : null;
    var toTd = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('td[data-tt-head]') : null;
    if (fromTd && fromTd !== toTd) hideTooltip();
  });

  document.addEventListener('click', function(e) {
    var indicator = e.target && e.target.closest ? e.target.closest('.sqc-comment-indicator') : null;
    if (indicator) {
      e.preventDefault();
      e.stopPropagation();
      var tdInd = indicator.closest('td[data-record-id]');
      if (tdInd) {
        clearSelection();
        tdInd.classList.add('sqc-cell-selected');
        window.parent.postMessage({ type: 'SQC_CELL_OPEN_HISTORY', payload: extractPayload(tdInd) }, '*');
      }
      return;
    }

    var td = e.target && e.target.closest ? e.target.closest('td[data-record-id]') : null;
    if (!td) return;
    clearSelection();
    td.classList.add('sqc-cell-selected');
    window.parent.postMessage({ type: 'SQC_CELL_SELECT', payload: extractPayload(td) }, '*');
  });

  document.addEventListener('dblclick', function(e) {
    var td = e.target && e.target.closest ? e.target.closest('td[data-record-id]') : null;
    if (!td) return;
    e.preventDefault();
    clearSelection();
    td.classList.add('sqc-cell-selected');
    window.parent.postMessage({ type: 'SQC_CELL_DBLCLICK', payload: extractPayload(td) }, '*');
  });

  window.addEventListener('message', function(event) {
    var data = event && event.data;
    if (!data || data.type !== 'SQC_HIGHLIGHT_CELL') return;
    var recordId = data.recordId || '';
    var fieldId = data.fieldId || '';
    var columnLabel = (data.columnLabel || '').toLowerCase();
    var target = null;
    if (recordId && fieldId) {
      var byRec = document.querySelectorAll('td[data-record-id]');
      for (var i = 0; i < byRec.length; i++) {
        if (byRec[i].getAttribute('data-record-id') === recordId && byRec[i].getAttribute('data-field-id') === fieldId) {
          target = byRec[i];
          break;
        }
      }
    }
    if (!target && recordId && columnLabel) {
      var candidates = document.querySelectorAll('td[data-record-id]');
      for (var j = 0; j < candidates.length; j++) {
        if (
          candidates[j].getAttribute('data-record-id') === recordId &&
          (candidates[j].getAttribute('data-column-label') || '').toLowerCase() === columnLabel
        ) {
          target = candidates[j];
          break;
        }
      }
    }
    if (!target && recordId) {
      var rowTds = document.querySelectorAll('td[data-record-id]');
      for (var k = 0; k < rowTds.length; k++) {
        if (rowTds[k].getAttribute('data-record-id') === recordId) {
          target = rowTds[k];
          break;
        }
      }
    }
    if (target) {
      clearSelection();
      target.classList.remove('sqc-cell-pulse');
      target.classList.add('sqc-cell-selected');
      try { target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }); } catch(_) { target.scrollIntoView(); }
      void target.offsetWidth;
      target.classList.add('sqc-cell-pulse');
    }
  });
})();
`;

export function enhanceReport2Html(
  rawHtml: string,
  inspections: InspectionRecord[],
  corrections: CellCorrectionRequest[],
  options?: { enableInteractivity?: boolean }
): string {
  if (!rawHtml || typeof DOMParser === 'undefined') return rawHtml;
  const enableInteractivity = options?.enableInteractivity !== false;

  const inspectionById = new Map<string, InspectionRecord>();
  for (const rec of inspections) {
    if (rec?.id) inspectionById.set(rec.id, rec);
  }

  // Group corrections by recordId|fieldId and also by recordId|columnLabel (fallback)
  const byRecordField = new Map<string, CellCorrectionRequest[]>();
  const byRecordLabel = new Map<string, CellCorrectionRequest[]>();
  for (const c of corrections) {
    const k1 = `${c.recordId}||${c.fieldId}`;
    const arr1 = byRecordField.get(k1) || [];
    arr1.push(c);
    byRecordField.set(k1, arr1);

    const k2 = `${c.recordId}||${(c.columnLabel || '').trim().toLowerCase()}`;
    const arr2 = byRecordLabel.get(k2) || [];
    arr2.push(c);
    byRecordLabel.set(k2, arr2);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const tables = Array.from(doc.querySelectorAll('table'));
  for (const table of tables) {
    const headers = extractColumnHeaders(table);
    const dataRows = Array.from(table.querySelectorAll('tbody tr[data-record-id]'));
    for (const tr of dataRows) {
      const recordId = tr.getAttribute('data-record-id') || '';
      if (!recordId) continue;
      const rec = inspectionById.get(recordId);
      const readingIndexAttr = tr.getAttribute('data-reading-index');
      const rowReadingIndex =
        readingIndexAttr !== null && readingIndexAttr !== '' && Number.isFinite(Number(readingIndexAttr))
          ? Number(readingIndexAttr)
          : null;

      const rowAttrs = {
        inspectionNo: tr.getAttribute('data-inspection-no') || rec?.inspectionNo || '',
        formCode: tr.getAttribute('data-form-code') || rec?.formCode || '',
        formTitle: tr.getAttribute('data-form-title') || rec?.formTitle || '',
        reportDate: tr.getAttribute('data-report-date') || rec?.inspectionDate || '',
        shiftId: tr.getAttribute('data-shift-id') || rec?.shiftId || '',
        shiftName: tr.getAttribute('data-shift-name') || rec?.shiftName || rec?.shiftId || '',
        batchNo: tr.getAttribute('data-batch-no') || '',
        selectorName: tr.getAttribute('data-selector-name') || '',
        inspectorId: tr.getAttribute('data-inspector-id') || rec?.inspectorId || '',
        inspectorName: tr.getAttribute('data-inspector-name') || rec?.inspectorName || '',
      };

      let visualColIdx = 0;
      const cells = Array.from(tr.querySelectorAll('td'));
      for (const td of cells) {
        const colspan = Math.max(1, parseInt(td.getAttribute('colspan') || '1', 10) || 1);
        const headerLabel = td.getAttribute('data-column-label') || headers[visualColIdx] || `Column ${visualColIdx + 1}`;
        const cellText = (td.textContent || '').replace(/\s+/g, ' ').trim();

        let fieldId = td.getAttribute('data-field-id') || '';
        let fieldPath = td.getAttribute('data-field-path') || '';
        let isEditable = td.getAttribute('data-editable') === 'true';
        const tdReadingIdxAttr = td.getAttribute('data-reading-index');
        const effectiveReadingIdx =
          tdReadingIdxAttr !== null && tdReadingIdxAttr !== '' && Number.isFinite(Number(tdReadingIdxAttr))
            ? Number(tdReadingIdxAttr)
            : rowReadingIndex;

        if (!fieldId) {
          const inferred = inferFieldMapping(rec, headerLabel, cellText, effectiveReadingIdx);
          fieldId = inferred.fieldId;
          fieldPath = inferred.fieldPath;
          isEditable = inferred.isEditable;
        }

        const rawValue =
          td.getAttribute('data-raw-value') !== null
            ? td.getAttribute('data-raw-value') || ''
            : cellText === '-'
              ? ''
              : cellText;

        td.setAttribute('data-record-id', recordId);
        td.setAttribute('data-inspection-no', rowAttrs.inspectionNo);
        td.setAttribute('data-form-code', rowAttrs.formCode);
        td.setAttribute('data-form-title', rowAttrs.formTitle);
        td.setAttribute('data-report-date', rowAttrs.reportDate);
        td.setAttribute('data-shift-id', rowAttrs.shiftId);
        td.setAttribute('data-shift-name', rowAttrs.shiftName);
        td.setAttribute('data-batch-no', rowAttrs.batchNo);
        td.setAttribute('data-selector-name', rowAttrs.selectorName);
        td.setAttribute('data-inspector-id', rowAttrs.inspectorId);
        td.setAttribute('data-inspector-name', rowAttrs.inspectorName);
        td.setAttribute('data-column-label', headerLabel);
        td.setAttribute('data-field-id', fieldId);
        td.setAttribute('data-field-path', fieldPath);
        td.setAttribute('data-raw-value', rawValue);
        td.setAttribute('data-editable', isEditable ? 'true' : 'false');
        if (effectiveReadingIdx !== null) {
          td.setAttribute('data-reading-index', String(effectiveReadingIdx));
        }

        // Match correction requests for this exact cell
        const matches =
          byRecordField.get(`${recordId}||${fieldId}`) ||
          byRecordLabel.get(`${recordId}||${headerLabel.trim().toLowerCase()}`) ||
          [];

        if (matches.length > 0) {
          // Pick highest-severity / most recent correction for visual styling
          const sorted = [...matches].sort((a, b) => {
            const ra = getVisualBucket(a).rank;
            const rb = getVisualBucket(b).rank;
            if (ra !== rb) return rb - ra;
            return new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime();
          });
          const primary = sorted[0];
          const bucket = getVisualBucket(primary);
          td.classList.add(bucket.cls);

          // Tooltip text (safe plain strings only; rendered with textContent inside iframe)
          const latestHistory =
            Array.isArray(primary.history) && primary.history.length > 0
              ? primary.history[primary.history.length - 1]
              : null;
          const statusPart = `${bucket.label} · ${primary.priority}`;
          const multiPart = matches.length > 1 ? ` (${matches.length} remarks)` : '';
          td.setAttribute('data-tt-head', `${statusPart}${multiPart}`);
          td.setAttribute(
            'data-tt-body',
            primary.hodRemarks || latestHistory?.message || ''
          );
          td.setAttribute(
            'data-tt-meta',
            `By: ${primary.requestedByName || 'HOD'} · ${formatDisplayDate(primary.reportDate)} ${formatDateTimeShort(primary.updatedAt || primary.createdAt)}`
          );

          // Excel-style top-right corner indicator
          const indicator = doc.createElement('span');
          const statusCls =
            primary.status === 'REJECTED'
              ? 'is-rejected'
              : primary.status === 'CORRECTED'
                ? 'is-corrected'
                : primary.status === 'APPROVED'
                  ? 'is-approved'
                  : primary.priority === 'URGENT'
                    ? 'is-urgent'
                    : primary.priority === 'HIGH'
                      ? 'is-high'
                      : 'is-pending';
          indicator.className = `sqc-comment-indicator ${statusCls}`;
          indicator.setAttribute('title', 'Click to view full remarks conversation & history');
          td.appendChild(indicator);

          if (matches.length > 1) {
            const countBadge = doc.createElement('span');
            countBadge.className = 'sqc-comment-count';
            countBadge.textContent = String(matches.length);
            td.appendChild(countBadge);
          }
        }

        visualColIdx += colspan;
      }
    }
  }

  // Inject styles into <head>
  const styleEl = doc.createElement('style');
  styleEl.setAttribute('data-sqc-enhancer', 'true');
  styleEl.textContent = ENHANCER_CSS;
  doc.head.appendChild(styleEl);

  // Inject interactivity script into <body>
  if (enableInteractivity) {
    const scriptEl = doc.createElement('script');
    scriptEl.setAttribute('data-sqc-enhancer', 'true');
    scriptEl.textContent = ENHANCER_SCRIPT;
    doc.body.appendChild(scriptEl);
  }

  return `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`;
}
