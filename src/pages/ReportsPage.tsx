import React, { useState } from 'react';
import { FileSpreadsheet, Download, Printer } from 'lucide-react';
import { dataService } from '../services/dataService';
import { FORM_REGISTRY, normalizeFormKey } from '../constants/formsRegistry';
import { ResultBadge, StatusBadge } from '../components/common/Badges';
import { useRealtimeData } from '../hooks/useRealtimeSync';
import { useAuth } from '../context/AuthContext';

export const ReportsPage: React.FC = () => {
  const { isAdmin, canAccessModule, canAccessForm, canViewRecord } = useAuth();
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [selectedQuality, setSelectedQuality] = useState('ALL');
  const [selectedForm, setSelectedForm] = useState('ALL');
  const [selectedShift, setSelectedShift] = useState('ALL');
  
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [startDate, setStartDate] = useState(() => {const date = new Date();date.setDate(date.getDate() - 1);return date.toISOString().split('T')[0];});

  const rawInspections = useRealtimeData(() => dataService.getInspections());
  const inspections = rawInspections.filter(item => canViewRecord(item));
  const departments = useRealtimeData(() => dataService.getDepartments());
  const qualities = useRealtimeData(() => dataService.getQualities());

  const filtered = inspections.filter(item => {
    const matchDept = selectedDept === 'ALL' || item.departmentName === selectedDept;
    const matchQual = selectedQuality === 'ALL' || item.qualityId === selectedQuality;
    const matchForm =
      selectedForm === 'ALL' ||
      normalizeFormKey(item.formCode) === normalizeFormKey(selectedForm);
    const matchShift = selectedShift === 'ALL' || item.shiftId === selectedShift;
    const matchDate =
      (!startDate || item.inspectionDate >= startDate) &&
      (!endDate || item.inspectionDate <= endDate);
    return matchDept && matchQual && matchForm && matchDate && matchShift;
  });

  const total = filtered.length;
  const passed = filtered.filter(i => i.result === 'PASS').length;
  const warned = filtered.filter(i => i.result === 'WARNING').length;
  const failed = filtered.filter(i => i.result === 'FAIL').length;
  const passRate = total > 0 ? ((passed / total) * 100).toFixed(1) : '100.0';

  const formCriteria: Record<string, {
    averageLabel: string;
    minAverage: number;
    maxAverage: number;
    maxCv: number;
  }> = {
    'FORM-01': {
      averageLabel: 'Average Weight (GM)',
      minAverage: 1100,
      maxAverage: 1300,
      maxCv: 16,
    },

    'FORM-03': {
      averageLabel: 'Average Converted Lbs per 100 Yds',
      minAverage: 60,
      maxAverage: 70,
      maxCv: 14,
    },
    'FORM-05 A': {
      averageLabel: 'Pass / Fail decision should be made by the SQC Head for each inspection',
      minAverage: 0,
      maxAverage: 0,
      maxCv: 0,
    },
    'FORM-05 B': {
      averageLabel: 'Pass / Fail decision should be made by the SQC Head for each inspection',
      minAverage: 0,
      maxAverage: 0,
      maxCv: 0,
    },
    'FORM-06': {
      averageLabel: 'Average Converted Lbs per 100 Yds',
      minAverage: 18,
      maxAverage: 22,
      maxCv: 8,
    },

    'FORM-07': {
      averageLabel: 'Average Converted Lbs per 100 Yds',
      minAverage: 18,
      maxAverage: 22,
      maxCv: 8,
    },

    'FORM-08': {
      averageLabel: 'Average Converted Lbs per 100 Yds',
      minAverage: 13.5,
      maxAverage: 16.5,
      maxCv: 6,
    },
    'FORM-11': {
      averageLabel: 'Pass / Fail decision should be made by the SQC Head for each inspection',
      minAverage: 0,
      maxAverage: 0,
      maxCv: 0,
    },
  };

  
  const handleSummeryPrint = () => {
    console.log(filtered);
    
    if (!filtered || filtered.length === 0) {
      alert('No data present for generate report');
      return;
    }
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Please allow pop-ups to print the report.');
      return;
    }
    // Group records by form code
    const groupedForms = filtered.reduce((acc, item) => {
      if (!acc[item.formCode]) {
        acc[item.formCode] = [];
      }

      acc[item.formCode].push(item);
      return acc;
    }, {} as Record<string, typeof filtered>);

    // Safe HTML values
    const escapeHtml = (value: unknown): string => {
      if (value === null || value === undefined || value === '') {
        return '-';
      }
      return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    };
    const formatDate = (value: any): string => {
      if (!value) return '-';

      const date = new Date(value);

      if (isNaN(date.getTime())) return escapeHtml(value);

      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = String(date.getFullYear()).slice(-2);

      return `${day}-${month}-${year}`;
    };
    const formOrder = [
      'FORM-01',
      'FORM-03',
      'FORM-05 A',
      'FORM-05 B',
      'FORM-06',
      'FORM-08',
      'FORM-09 B',
      'FORM-10',
      'FORM-11',
      'FORM-13',
      'FORM-15',
      'FORM-17',
      'FORM-18',
      'FORM-20',
      'FORM-24',
      'FORM-25'
    ];
    // Generate form-wise report sections
    const formSections = Object.entries(groupedForms)
      .filter(([formCode]) => formOrder.includes(formCode))
      .sort(([formA], [formB]) => {
        return formOrder.indexOf(formA) - formOrder.indexOf(formB);
      })
      .map(([formCode, records]) => {
        const formTitle = records[0].formTitle;
        // FORM-01: SHIFT-WISE REPORT
        if (formCode === 'FORM-01') {

          // Get summary value using actual saved summaryMetrics property names
          const getSummaryValue = (item: any, key: string) => {
            const metrics = item.summaryMetrics || {};

            switch (key) {
              case 'avgWeight':
                return (
                  metrics.avgMorrahWeightGm ??
                  metrics.avgWeightGm ??
                  metrics.avgWeightKg ??
                  ''
                );

              case 'cvPercent':
                return metrics.cvPercent ?? '';

              default:
                return '';
            }
          };

          // Format value safely
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // Form criteria
          const criteria = formCriteria[formCode];

          // Remove Selection prefix from title
          const displayFormTitle = formTitle.replace(
            /^Selection\s*[–-]\s*/i,
            ''
          );

          // Group records by shiftId
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          return `
            <style>

              /* ==========================================
                FORM-01 REPORT
                COMPACT A4 PORTRAIT
              ========================================== */

              .form01-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* Form title and standard: equal 50% width */

              .form01-report .form01-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;

                /* ONLY BOTTOM BORDER */
                border: none;
                border-bottom: 1px solid #000;
              }

              .form01-report .form01-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
              }

              .form01-report .form01-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              /* Shift section */

              .form01-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              /* Shift heading */

              .form01-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
              }

              /* Main table */

              .form01-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 10px;
              }

              .form01-report thead {
                display: table-header-group;
              }

              .form01-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form01-report th,
              .form01-report td {
                border: 1px solid #000;
                padding: 5px 4px;
                text-align: center;
                vertical-align: middle;
                overflow-wrap: anywhere;
                box-sizing: border-box;
              }

              .form01-report th {
                font-size: 10px;
                font-weight: 800;
                color: #000;
              }

              .form01-report td {
                font-size: 10px;
                font-weight: 500;
                color: #000;
              }

              /* Column widths */

              .form01-report th.selector-column,
              .form01-report td.selector-column {
                width: 25%;
                text-align: left;
              }

              .form01-report th.quality-column,
              .form01-report td.quality-column {
                width: 16%;
                font-weight: bold;
              }

              .form01-report th.grade-column,
              .form01-report td.grade-column {
                width: 12%;
                font-weight: bold;
              }

              .form01-report th.avg-column,
              .form01-report td.avg-column {
                width: 17%;
              }

              .form01-report th.cv-column,
              .form01-report td.cv-column {
                width: 15%;
              }

              .form01-report th.result-column,
              .form01-report td.result-column {
                width: 15%;
                font-weight: bold;
              }

              /* ==========================================
                PRINT STYLING
              ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form01-report {
                  width: 100%;
                  margin: 0;
                  padding: 0;
                }

                .form01-report .form01-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px;
                  padding: 4px 6px;
                  box-sizing: border-box !important;

                  /* PRINT: ONLY BOTTOM BORDER */
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form01-report .form01-title {
                  width: 100% !important;
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form01-report .form01-standard {
                  width: 100% !important;
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form01-report .shift-heading {
                  font-size: 11px !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                }

                .form01-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                }

                .form01-report th,
                .form01-report td {
                  border: 1px solid #000 !important;
                  padding: 4px 3px !important;
                  font-size: 10px !important;
                  color: #000 !important;
                  line-height: 1.2 !important;
                }

                .form01-report th {
                  font-weight: 800 !important;
                }

                .form01-report td {
                  font-weight: 600 !important;
                }

                .form01-report .quality-column,
                .form01-report .grade-column,
                .form01-report .result-column {
                  font-weight: 800 !important;
                }

                /* Allow shift sections to continue on next page */

                .form01-report .shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* Keep heading with following content */

                .form01-report .shift-heading {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                /* Repeat table header on next page */

                .form01-report thead {
                  display: table-header-group !important;
                }

                /* Keep individual table rows together */

                .form01-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form01-report,
                .form01-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
              }

            </style>

            <div class="form-section form01-report">

              <!-- FORM TITLE + STANDARD ON SAME LINE -->

              <div class="form01-header">

                <h2 class="form01-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                ${
                  criteria
                    ? `
                      <div class="form01-standard">
                        Standard:
                        ${formatValue(criteria.averageLabel)}
                        ${formatValue(criteria.minAverage)}
                        -
                        ${formatValue(criteria.maxAverage)}
                        &nbsp; | &nbsp;
                        CV:
                        ${formatValue(criteria.maxCv)}%
                      </div>
                    `
                    : ''
                }

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <table>

                        <!-- TABLE HEADER -->

                        <thead>
                          <tr>
                            <th class="selector-column">
                              Selector Name
                            </th>

                            <th class="quality-column">
                              Quality
                            </th>

                            <th class="grade-column">
                              Grade
                            </th>

                            <th class="avg-column">
                              AVG Wt GM
                            </th>

                            <th class="cv-column">
                              CV Percent %
                            </th>

                            <th class="result-column">
                              Result
                            </th>
                          </tr>
                        </thead>

                        <!-- TABLE DATA -->

                        <tbody>

                          ${
                            shiftRecords
                              .map(item => `
                                <tr>

                                  <td class="selector-column">
                                    ${formatValue(item.formData?.selectorName)}
                                  </td>

                                  <td class="quality-column">
                                    ${formatValue(item.formData?.quality)}
                                  </td>

                                  <td class="grade-column">
                                    ${formatValue(item.formData?.grade)}
                                  </td>

                                  <td class="avg-column">
                                    ${formatValue(
                                      getSummaryValue(item, 'avgWeight')
                                    )}
                                  </td>

                                  <td class="cv-column">
                                    ${formatValue(
                                      getSummaryValue(item, 'cvPercent')
                                    )}
                                  </td>

                                  <td class="result-column">
                                    ${formatValue(item.result)}
                                  </td>

                                </tr>
                              `).join('')
                          }

                        </tbody>

                      </table>

                    </div>

                  `).join('')
              }

            </div>
          `;
        }
        // FORM-03: SHIFT-WISE REPORT       
        if (formCode === 'FORM-03') {

          // Find summary metric keys dynamically
          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          );

          // Find required summary metrics
          const observedWeightKey = allSummaryMetricKeys.find(key =>
            /avg.*observed.*weight|observed.*weight.*avg/i.test(key)
          );

          const convertedLbsKey = allSummaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg/i.test(key)
          );

          const cvKey = allSummaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          // Safe value formatting
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Report date
          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Remove prefixes from title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          // Display only Shift A, Shift B etc.
          const formatShiftName = (shiftId: string) => {
            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          return `
            <style>

              /* ==========================================
                FORM-03 REPORT
                RESPONSIVE A4 PORTRAIT
              ========================================== */

              .form03-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* HEADER */

              .form03-report .form03-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form03-report .form03-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form03-report .form03-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              /* DATE */

              .form03-report .form03-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
                color: #000;
              }

              /* SHIFT SECTION */

              .form03-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form03-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
              }

              /* MAIN TABLE */

              .form03-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 10px;
              }

              .form03-report thead {
                display: table-header-group;
              }

              .form03-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form03-report th,
              .form03-report td {
                font-size: 10px;
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.25;

                /* Responsive text wrapping */
                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                hyphens: auto;
              }

              .form03-report th {
                font-size: 10px;
                font-weight: 800;
                vertical-align: middle;
                text-align: center;
              }

              .form03-report td {
                font-size: 9px;
                font-weight: 600;
              }

              /* ==========================================
                COLUMN WIDTHS - 7 COLUMNS
                TOTAL = 100%
              ========================================== */

              .form03-report th.machine-column,
              .form03-report td.machine-column {
                width: 10%;
              }

              .form03-report th.quality-column,
              .form03-report td.quality-column {
                width: 12%;
                font-weight: bold;
              }

              .form03-report th.observed-column,
              .form03-report td.observed-column {
                width: 16%;
              }

              .form03-report th.mr-column,
              .form03-report td.mr-column {
                width: 13%;
              }

              .form03-report th.converted-column,
              .form03-report td.converted-column {
                width: 23%;
              }

              .form03-report th.cv-column,
              .form03-report td.cv-column {
                width: 11%;
              }

              .form03-report th.result-column,
              .form03-report td.result-column {
                width: 15%;
                font-weight: bold;
              }

              /* AVERAGE ROW */

              .form03-report .average-row {
                font-weight: bold;
                background-color: #f2f2f2;
                border-top: 2px solid #000;
              }

              .form03-report .average-row td {
                font-size: 9px;
                font-weight: bold;
                color: #000;
              }

              /* ==========================================
                PRINT SETTINGS
              ========================================== */

              
              .form03-report th.quality-column,
              .form03-report td.quality-column {
                font-weight: bold !important;
              }

              @media print {
                .form03-report th.quality-column,
                .form03-report td.quality-column {
                  font-weight: bold !important;
                }


                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form03-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form03-report .form03-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form03-report .form03-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form03-report .form03-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form03-report .form03-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  font-weight: bold !important;
                  margin: -2px 0 5px !important;
                }

                .form03-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                }

                .form03-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                }

                .form03-report th,
                .form03-report td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  font-size: 9px !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;

                  /* Ensure headings wrap in print */
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  hyphens: auto !important;
                }

                .form03-report th {
                  font-size: 9px !important;
                  font-weight: 800 !important;
                }

                .form03-report td {
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form03-report .quality-column,
                .form03-report .result-column {
                  font-weight: 800 !important;
                }

                .form03-report .average-row,
                .form03-report .average-row td {
                  font-size: 9px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                }

                .form03-report .shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form03-report .shift-heading {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form03-report,
                .form03-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
              }

            </style>

            <div class="form-section form03-report">

              <!-- HEADER -->

              <div class="form03-header">

                <h2 class="form03-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                ${
                  criteria
                    ? `
                      <div class="form03-standard">
                        Standard:
                        ${formatValue(criteria.averageLabel)}
                        ${formatValue(criteria.minAverage)}
                        -
                        ${formatValue(criteria.maxAverage)}
                        &nbsp; | &nbsp;
                        CV:
                        ${formatValue(criteria.maxCv)}%
                      </div>
                    `
                    : ''
                }

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // Group records by quality inside each shift
                    const qualityGroups = shiftRecords.reduce((acc, item) => {
                      const quality = item.formData?.quality || 'Unassigned';

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;
                    }, {} as Record<string, typeof records>);

                    return `
                      <div class="shift-section">

                        <table>

                          <thead>
                            <tr>

                              <th class="machine-column">
                                Machine No
                              </th>

                              <th class="quality-column">
                                Quality
                              </th>

                              <th class="mr-column">
                                Standard MR
                              </th>

                              <th class="converted-column">
                                Avg Converted Lbs Per 100 Yds
                              </th>

                              <th class="cv-column">
                                CV %
                              </th>

                              <th class="result-column">
                                Result
                              </th>

                            </tr>
                          </thead>

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // Data rows
                                  const dataRows = qualityRecords.map(item => `
                                    <tr>

                                      <td class="machine-column">
                                        ${formatValue(item.formData?.machineNo)}
                                      </td>

                                      <td class="quality-column">
                                        ${formatValue(item.formData?.quality)}
                                      </td>

                                      <td class="mr-column">
                                        ${formatValue(item.formData?.observedMR)}
                                      </td>

                                      <td class="converted-column">
                                        ${formatValue(
                                          convertedLbsKey
                                            ? item.summaryMetrics?.[convertedLbsKey]
                                            : undefined
                                        )}
                                      </td>

                                      <td class="cv-column">
                                        ${formatValue(
                                          cvKey
                                            ? item.summaryMetrics?.[cvKey]
                                            : undefined
                                        )}
                                      </td>

                                      <td class="result-column">
                                        ${formatValue(item.result)}
                                      </td>

                                    </tr>
                                  `).join('');

                                  // Average row for multiple records
                                  const averageRow = qualityRecords.length > 1
                                    ? `
                                      <tr class="average-row">

                                        <td colspan="2" style="text-align:right;">
                                          Average
                                        </td>

                                        <td>
                                          ${formatValue(
                                            calculateAverage(
                                              qualityRecords.map(item =>
                                                observedWeightKey
                                                  ? item.summaryMetrics?.[observedWeightKey]
                                                  : undefined
                                              )
                                            )
                                          )}
                                        </td>

                                        <td>
                                          ${formatValue(
                                            calculateAverage(
                                              qualityRecords.map(item =>
                                                item.formData?.observedMR
                                              )
                                            )
                                          )}
                                        </td>

                                        <td>
                                          ${formatValue(
                                            calculateAverage(
                                              qualityRecords.map(item =>
                                                convertedLbsKey
                                                  ? item.summaryMetrics?.[convertedLbsKey]
                                                  : undefined
                                              )
                                            )
                                          )}
                                        </td>

                                        <td>
                                          ${formatValue(
                                            calculateAverage(
                                              qualityRecords.map(item =>
                                                cvKey
                                                  ? item.summaryMetrics?.[cvKey]
                                                  : undefined
                                              )
                                            )
                                          )}
                                        </td>

                                        <td>-</td>

                                      </tr>
                                    `
                                    : '';

                                  return dataRows + averageRow;

                                }).join('')
                            }

                          </tbody>

                        </table>

                      </div>
                    `;
                  }).join('')
              }

            </div>
          `;
        }
        // FORM-5A: SHIFT-WISE REPORT
        if (formCode === 'FORM-05 A') {

          // ==========================================
          // HELPER FUNCTIONS
          // ==========================================

          // Safe value formatting
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // Normalize metric keys
          const normalizeMetricKey = (key: string) =>
            String(key)
              .replace(/[^a-zA-Z0-9]/g, '')
              .toLowerCase();

          // Convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Get unique reading values
          const getUniqueReadingValues = (
            item: any,
            fieldName: string
          ) => {

            const normalizedField = normalizeMetricKey(fieldName);

            const values = (item.readingRows || [])
              .map((reading: any) => {

                const actualKey = Object.keys(reading || {}).find(
                  key =>
                    normalizeMetricKey(key) === normalizedField
                );

                return actualKey
                  ? reading?.[actualKey]
                  : undefined;

              })
              .filter((value: any) =>
                value !== null &&
                value !== undefined &&
                value !== ''
              );

            return Array.from(new Set(values)).join(', ');
          };

          // Get remarks
          const getRemarks = (item: any) => {

            const readingRemarks = (item.readingRows || [])
              .map((reading: any) => reading?.remarks)
              .filter((value: any) =>
                value !== null &&
                value !== undefined &&
                value !== ''
              );

            const formRemarks = item.formData?.remarks;

            if (formRemarks) {
              readingRemarks.push(formRemarks);
            }

            return Array.from(
              new Set(readingRemarks)
            ).join(', ');
          };

          // Display only Shift A, Shift B etc.
          const formatShiftName = (shiftId: string) => {
            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          // ==========================================
          // FIND SUMMARY METRIC KEYS
          // ==========================================

          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          );

          // Average Emulsion Application %
          const emulsionApplicationKey = allSummaryMetricKeys.find(
            key => {

              const normalized = normalizeMetricKey(key);

              return (
                normalized.includes('application') &&
                (
                  normalized.includes('emulsion') ||
                  normalized.includes('eml')
                ) &&
                (
                  normalized.includes('pct') ||
                  normalized.includes('percent')
                )
              );
            }
          );

          // Average Chemical Application %
          const chemicalApplicationKey = allSummaryMetricKeys.find(
            key => {

              const normalized = normalizeMetricKey(key);

              return (
                normalized.includes('application') &&
                (
                  normalized.includes('chemical') ||
                  normalized.includes('chem')
                ) &&
                (
                  normalized.includes('pct') ||
                  normalized.includes('percent')
                )
              );
            }
          );

          // ==========================================
          // REPORT DATE
          // ==========================================

          const firstRecord = records[0];

          const reportDate = firstRecord?.inspectionDate || '';

          // ==========================================
          // GROUP RECORDS BY SHIFT
          // ==========================================

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // ==========================================
          // CLEAN FORM TITLE
          // ==========================================

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          // ==========================================
          // FORM-05 A REPORT HTML
          // ==========================================

          return `
            <style>

              /* ==========================================
                FORM-05 A REPORT
                RESPONSIVE A4 PORTRAIT
              ========================================== */

              .form05a-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* FORM HEADER */

              .form05a-report .form05a-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form05a-report .form05a-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form05a-report .form05a-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              /* SHIFT SECTION */

              .form05a-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form05a-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
              }

              /* ==========================================
                MAIN TABLE
              ========================================== */

              .form05a-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 10px;
              }

              .form05a-report thead {
                display: table-header-group;
              }

              .form05a-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form05a-report th,
              .form05a-report td {
                font-size: 10px;
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.25;

                /* Responsive text wrapping */
                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                hyphens: auto;
              }

              .form05a-report th {
                font-size: 10px;
                font-weight: 800;
                vertical-align: middle;
                text-align: center;
              }

              .form05a-report td {
                font-size: 9px;
                font-weight: 600;
              }

              /* ==========================================
                COLUMN WIDTHS - 8 COLUMNS
                TOTAL = 100%
              ========================================== */

              .form05a-report th.machine-column,
              .form05a-report td.machine-column {
                width: 9%;
              }

              .form05a-report th.quality-column,
              .form05a-report td.quality-column {
                width: 10%;
                font-weight: bold;
              }

              .form05a-report th.standard-column,
              .form05a-report td.standard-column {
                width: 11%;
              }

              .form05a-report th.nozzle-emulsion-column,
              .form05a-report td.nozzle-emulsion-column {
                width: 11%;
              }

              .form05a-report th.nozzle-chemical-column,
              .form05a-report td.nozzle-chemical-column {
                width: 11%;
              }

              .form05a-report th.emulsion-column,
              .form05a-report td.emulsion-column {
                width: 14%;
              }

              .form05a-report th.chemical-column,
              .form05a-report td.chemical-column {
                width: 14%;
              }

              .form05a-report th.remarks-column,
              .form05a-report td.remarks-column {
                width: 20%;
              }

              /* ==========================================
                AVERAGE ROW
              ========================================== */

              .form05a-report .average-row {
                font-weight: bold;
                background-color: #f2f2f2;
                border-top: 2px solid #000;
              }

              .form05a-report .average-row td {
                font-size: 9px;
                font-weight: bold;
                color: #000;
              }

              /* ==========================================
                PRINT SETTINGS
              ========================================== */

              
              .form05a-report th.quality-column,
              .form05a-report td.quality-column {
                font-weight: bold !important;
              }

              @media print {
                .form05a-report th.quality-column,
                .form05a-report td.quality-column {
                  font-weight: bold !important;
                }


                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form05a-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form05a-report .form05a-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form05a-report .form05a-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form05a-report .form05a-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form05a-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                }

                .form05a-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                }

                .form05a-report th,
                .form05a-report td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  font-size: 9px !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;

                  /* Responsive headings in print */
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  hyphens: auto !important;
                }

                .form05a-report th {
                  font-size: 9px !important;
                  font-weight: 800 !important;
                }

                .form05a-report td {
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form05a-report .quality-column {
                  font-weight: 800 !important;
                }

                .form05a-report .average-row,
                .form05a-report .average-row td {
                  font-size: 9px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                }

                .form05a-report .shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form05a-report .shift-heading {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form05a-report,
                .form05a-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form05a-report">

              <!-- FORM HEADER -->

              <div class="form05a-header">

                <h2 class="form05a-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                ${
                  criteria
                    ? `
                      <div class="form05a-standard">
                        Standard:${formatValue(criteria.averageLabel)}
                      </div>
                    `
                    : ''
                }

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // Group records by quality inside each shift
                    const qualityGroups = shiftRecords.reduce((acc, item) => {

                      const quality = item.formData?.quality || 'Unassigned';

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;

                    }, {} as Record<string, typeof records>);

                    return `
                      <div class="shift-section">
                        <table>

                          <!-- TABLE HEADER -->

                          <thead>
                            <tr>

                              <th class="machine-column">
                                Machine No
                              </th>

                              <th class="quality-column">
                                Quality
                              </th>

                              <th class="nozzle-emulsion-column">
                                Nozzle Size Emulsion
                              </th>

                              <th class="nozzle-chemical-column">
                                Nozzle Size Chemical
                              </th>

                              <th class="emulsion-column">
                                Avg Application Emulsion %
                              </th>

                              <th class="chemical-column">
                                Avg Application Chemical %
                              </th>

                              <th class="remarks-column">
                                Remarks
                              </th>

                            </tr>
                          </thead>

                          <!-- TABLE DATA -->

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // Individual data rows
                                  const dataRows = qualityRecords.map(item => `

                                    <tr>

                                      <td class="machine-column">
                                        ${formatValue(item.formData?.machineNo)}
                                      </td>

                                      <td class="quality-column">
                                        ${formatValue(item.formData?.quality)}
                                      </td>

                                      <td class="nozzle-emulsion-column">
                                        ${formatValue(
                                          getUniqueReadingValues(
                                            item,
                                            'nozzleSizeEmulsion'
                                          )
                                        )}
                                      </td>

                                      <td class="nozzle-chemical-column">
                                        ${formatValue(
                                          getUniqueReadingValues(
                                            item,
                                            'nozzleSizeChemical'
                                          )
                                        )}
                                      </td>

                                      <td class="emulsion-column">
                                        ${formatValue(
                                          emulsionApplicationKey
                                            ? item.summaryMetrics?.[emulsionApplicationKey]
                                            : undefined
                                        )}
                                      </td>

                                      <td class="chemical-column">
                                        ${formatValue(
                                          chemicalApplicationKey
                                            ? item.summaryMetrics?.[chemicalApplicationKey]
                                            : undefined
                                        )}
                                      </td>

                                      <td class="remarks-column">
                                        ${formatValue(getRemarks(item))}
                                      </td>

                                    </tr>

                                  `).join('');

                                  // Average row for multiple records
                                  const averageRow = qualityRecords.length > 1
                                    ? `

                                      <tr class="average-row">

                                        <td colspan="4" style="text-align:right;">
                                          Average
                                        </td>

                                        <td>
                                          ${formatValue(
                                            calculateAverage(
                                              qualityRecords.map(item =>
                                                emulsionApplicationKey
                                                  ? item.summaryMetrics?.[emulsionApplicationKey]
                                                  : undefined
                                              )
                                            )
                                          )}
                                        </td>

                                        <td>
                                          ${formatValue(
                                            calculateAverage(
                                              qualityRecords.map(item =>
                                                chemicalApplicationKey
                                                  ? item.summaryMetrics?.[chemicalApplicationKey]
                                                  : undefined
                                              )
                                            )
                                          )}
                                        </td>

                                        <td>-</td>

                                      </tr>

                                    `
                                    : '';

                                  return dataRows + averageRow;

                                }).join('')
                            }

                          </tbody>

                        </table>

                      </div>
                    `;

                  }).join('')
              }

            </div>
          `;
        }
        // FORM-5B: SHIFT-WISE REPORT    
        if (formCode === 'FORM-05 B') {

          // ==========================================
          // HELPER FUNCTIONS
          // ==========================================

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // Safe data handling
          const safeRecords = Array.isArray(records) ? records : [];

          const safeReadingRows = (item: any): any[] => {
            return Array.isArray(item?.readingRows)
              ? item.readingRows
              : [];
          };

          const safeSummaryMetrics = (item: any): Record<string, any> => {
            return (
              item?.summaryMetrics &&
              typeof item.summaryMetrics === 'object' &&
              !Array.isArray(item.summaryMetrics)
            )
              ? item.summaryMetrics
              : {};
          };

          // Normalize metric keys
          const normalizeMetricKey = (key: string) =>
            String(key)
              .replace(/[^a-zA-Z0-9]/g, '')
              .toLowerCase();

          // Get reading value using normalized key
          const getReadingValue = (
            reading: any,
            fieldName: string
          ) => {

            if (!reading || typeof reading !== 'object') {
              return undefined;
            }

            const normalizedField = normalizeMetricKey(fieldName);

            const actualKey = Object.keys(reading).find(
              key => normalizeMetricKey(key) === normalizedField
            );

            return actualKey !== undefined
              ? reading[actualKey]
              : undefined;
          };

          // ==========================================
          // READING FIELD LABELS
          // ==========================================

          const readingFieldLabels: Record<string, string> = {
            quality: 'Quality',
            standardoilinEmulsion: 'Standard Oil % in Emulsion',
            observedoilinEmulsion: 'Observed Oil % in Emulsion',
            remarks: 'Remarks'
          };

          // ONLY FOUR READING COLUMNS
          // ==========================================

          const readingFields = [
            {
              key: 'quality',
              label: 'Quality'
            },
            {
              key: 'standardoilinEmulsion',
              label: 'Standard Oil % in Emulsion'
            },
            {
              key: 'observedoilinEmulsion',
              label: 'Observed Oil % in Emulsion'
            },
            {
              key: 'remarks',
              label: 'Remarks'
            }
          ];

          // ==========================================
          // SUMMARY METRICS
          // ==========================================

          const summaryMetricKeys = Array.from(
            new Set(
              safeRecords.flatMap(item =>
                Object.keys(safeSummaryMetrics(item))
              )
            )
          ).filter(key => key !== 'sampleCount');

          // ==========================================
          // FORMAT METRIC NAMES
          // ==========================================

          const formatMetricName = (key: string) => {
            return readingFieldLabels[normalizeMetricKey(key)] ||
              key
                .replace(/([A-Z])/g, ' $1')
                .replace(/^./, char => char.toUpperCase());
          };

          // ==========================================
          // REPORT DATE
          // ==========================================

          const firstRecord = safeRecords[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // ==========================================
          // CRITERIA
          // ==========================================

          const criteriaText =
            'Pass / Fail decision should be made by the SQC Head for each inspection.';

          // ==========================================
          // GROUP RECORDS BY SHIFT
          // ==========================================

          const shiftGroups = safeRecords.reduce((acc, item) => {

            const shiftId = item?.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof safeRecords>);

          // Display only Shift A, Shift B etc.
          const formatShiftName = (shiftId: string) => {
            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          // ==========================================
          // CLEAN FORM TITLE
          // ==========================================

          const displayFormTitle = String(formTitle || '')
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          // ==========================================
          // FORM CRITERIA
          // ==========================================

          const criteria = formCriteria[formCode];

          // ==========================================
          // FORM-05 B REPORT HTML
          // ==========================================

          return `
            <style>

              /* ==========================================
                FORM-05 B REPORT
                SAME DESIGN AS FORM-05 A
              ========================================== */

              .form-05b-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* ==========================================
                FORM HEADER
              ========================================== */

              .form-05b-report .form05b-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form-05b-report .form05b-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form-05b-report .form05b-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              /* ==========================================
                CRITERIA
              ========================================== */

              .form-05b-report .criteria-heading {
                text-align: center;
                font-size: 9px;
                font-weight: bold;
                margin: 4px 0 8px;
                line-height: 1.4;
                color: #000;
              }

              /* ==========================================
                SHIFT SECTION
              ========================================== */

              .form-05b-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form-05b-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
                color: #000;
              }

              /* ==========================================
                MAIN TABLE
              ========================================== */

              .form-05b-report table {
                width: 100%;
                max-width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 10px;
                color: #000;
              }

              .form-05b-report thead {
                display: table-header-group;
              }

              .form-05b-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form-05b-report th,
              .form-05b-report td {
                font-size: 10px;
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.25;

                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                hyphens: auto;
              }

              .form-05b-report th {
                font-size: 10px;
                font-weight: 800;
                vertical-align: middle;
                text-align: center;
              }

              .form-05b-report td {
                font-size: 9px;
                font-weight: 600;
              }

              .form-05b-report .reading-cell,
              .form-05b-report .summary-cell {
                vertical-align: middle;
              }

              /* ==========================================
                COLUMN WIDTHS - READING COLUMNS
                4 READING COLUMNS
              ========================================== */

              .form-05b-report th.quality-column,
              .form-05b-report td.quality-column {
                width: 15%;
                font-weight: bold;
              }

              .form-05b-report th.standard-oil-column,
              .form-05b-report td.standard-oil-column {
                width: 25%;
              }

              .form-05b-report th.observed-oil-column,
              .form-05b-report td.observed-oil-column {
                width: 25%;
              }

              .form-05b-report th.remarks-column,
              .form-05b-report td.remarks-column {
                width: 35%;
              }

              /* SUMMARY HEADER */

              .form-05b-report .summary-heading {
                font-size: 9px;
                font-weight: 800;
                text-align: center;
                background: #f2f2f2;
              }

              /* ==========================================
                PRINT SETTINGS
              ========================================== */

              
              .form-05b-report th.quality-column,
              .form-05b-report td.quality-column {
                font-weight: bold !important;
              }

              @media print {
                .form-05b-report th.quality-column,
                .form-05b-report td.quality-column {
                  font-weight: bold !important;
                }


                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form-05b-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                /* FORM HEADER */

                .form-05b-report .form05b-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form-05b-report .form05b-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form-05b-report .form05b-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                /* CRITERIA */

                .form-05b-report .criteria-heading {
                  font-size: 8px !important;
                  font-weight: 700 !important;
                  margin: 4px 0 7px !important;
                  line-height: 1.3 !important;
                }

                /* SHIFT */

                .form-05b-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                }

                /* TABLE */

                .form-05b-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                }

                .form-05b-report th,
                .form-05b-report td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  font-size: 9px !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;

                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  hyphens: auto !important;
                }

                .form-05b-report th {
                  font-size: 9px !important;
                  font-weight: 800 !important;
                }

                .form-05b-report td {
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form-05b-report .summary-heading {
                  font-size: 8.5px !important;
                  font-weight: 800 !important;
                  background: #f2f2f2 !important;
                }

                .form-05b-report .shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form-05b-report .shift-heading {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form-05b-report thead {
                  display: table-header-group !important;
                }

                .form-05b-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* OUTER REPORT BORDER */

                .form-section.form-05b-report {
                  display: flow-root !important;
                  width: calc(100% - 10px) !important;
                  max-width: calc(100% - 10px) !important;
                  min-width: 0 !important;
                  box-sizing: border-box !important;

                  border: 1px solid #000 !important;
                  padding: 5px !important;
                  margin: 5px !important;

                  overflow: visible !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form-05b-report,
                .form-05b-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form-05b-report">

              <!-- FORM HEADER -->

              <div class="form05b-header">

                <h2 class="form05b-title">
                  ${formatValue(
                    `${displayFormTitle}`
                  )}
                </h2>

                <div class="form05b-standard">
                  ${
                    criteria
                      ? `Standard: ${formatValue(criteria.averageLabel)}`
                      : ''
                  }
                </div>

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <table class="form-05b-table">

                        <thead>

                          ${
                            summaryMetricKeys.length > 0
                              ? `
                                <tr>
                                  <th
                                    class="summary-heading"
                                    colspan="${summaryMetricKeys.length}"
                                  >
                                    Summary
                                  </th>
                                </tr>
                              `
                              : ''
                          }

                          <!-- READING AND SUMMARY HEADERS -->

                          <tr>

                            ${readingFields.map(field => `
                              <th class="${
                                field.key === 'quality'
                                  ? 'quality-column'
                                  : field.key === 'standardoilinEmulsion'
                                    ? 'standard-oil-column'
                                    : field.key === 'observedoilinEmulsion'
                                      ? 'observed-oil-column'
                                      : 'remarks-column'
                              }">
                                ${formatValue(field.label)}
                              </th>
                            `).join('')}

                            ${
                              summaryMetricKeys.map(key => `
                                <th>
                                  ${formatValue(formatMetricName(key))}
                                </th>
                              `).join('')
                            }

                          </tr>

                        </thead>

                        <tbody>

                          ${
                            shiftRecords.map(item => {

                              // Get ALL reading rows for this inspection
                              const itemReadingRows = safeReadingRows(item);

                              // Keep at least one row if readings are empty
                              const rowsToDisplay =
                                itemReadingRows.length > 0
                                  ? itemReadingRows
                                  : [{}];

                              const summary = safeSummaryMetrics(item);

                              return rowsToDisplay.map(
                                (reading, index) => {

                                  const safeReading =
                                    reading &&
                                    typeof reading === 'object'
                                      ? reading
                                      : {};

                                  return `
                                    <tr>

                                      <!-- ONLY FOUR READING COLUMNS -->

                                      <td class="reading-cell quality-column">
                                        ${formatValue(
                                          getReadingValue(safeReading, 'quality')
                                        )}
                                      </td>

                                      <td class="reading-cell standard-oil-column">
                                        ${formatValue(
                                          getReadingValue(
                                            safeReading,
                                            'standardoilinEmulsion'
                                          )
                                        )}
                                      </td>

                                      <td class="reading-cell observed-oil-column">
                                        ${formatValue(
                                          getReadingValue(
                                            safeReading,
                                            'observedoilinEmulsion'
                                          )
                                        )}
                                      </td>

                                      <td class="reading-cell remarks-column">
                                        ${formatValue(
                                          getReadingValue(safeReading, 'remarks')
                                        )}
                                      </td>

                                      <!-- SUMMARY: SHOW ONCE USING ROWSPAN -->

                                      ${
                                        index === 0
                                          ? summaryMetricKeys.map(key => `
                                              <td
                                                class="summary-cell"
                                                rowspan="${rowsToDisplay.length}"
                                              >
                                                ${formatValue(summary[key])}
                                              </td>
                                            `).join('')
                                          : ''
                                      }

                                    </tr>
                                  `;
                                }
                              ).join('');

                            }).join('')
                          }

                        </tbody>

                      </table>

                    </div>

                  `).join('')
              }

            </div>
          `;
        }
        // FORM-6: SHIFT-WISE REPORT
        if (formCode === 'FORM-06') {

          // Get all dynamic summary metric keys
          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          );

          // Find required summary keys dynamically
          const observedWeightKey = allSummaryMetricKeys.find(key =>
            /avg.*observed.*weight|observed.*weight.*avg/i.test(key)
          );

          const convertedLbsKey = allSummaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg/i.test(key)
          );

          const cvKey = allSummaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          // Safe value formatting
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Report date
          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Remove prefixes from title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          // Display only Shift A, Shift B etc.
          const formatShiftName = (shiftId: string) => {
            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          return `
            <style>

              .form06-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* HEADER */

              .form06-report .form06-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form06-report .form06-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                overflow-wrap: anywhere;
              }

              .form06-report .form06-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                overflow-wrap: anywhere;
                padding-left: 8px;
              }

              /* DATE */

              .form06-report .form06-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
              }

              /* SHIFT SECTION */

              .form06-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form06-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
              }

              /* MAIN TABLE */

              .form06-report table {
                width: 100%;
                max-width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 9px;
                margin-bottom: 5px;
              }

              .form06-report thead {
                display: table-header-group;
              }

              .form06-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form06-report th,
              .form06-report td {
                font-size: 10px;
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.25;
                white-space: normal;
                overflow-wrap: anywhere;
                word-wrap: break-word;
                word-break: normal;
              }

              .form06-report th {
                font-size: 10px;
                font-weight: 800;
              }

              .form06-report td {
                font-size: 9px;
                font-weight: 600;
              }

              /* COLUMN WIDTHS */

              .form06-report .machine-column {
                width: 11%;
              }

              .form06-report .quality-column {
                width: 12%;
                font-weight: bold;
              }

              .form06-report .mr-column {
                width: 9%;
              }

              .form06-report .observed-column {
                width: 15%;
              }

              .form06-report .converted-column {
                width: 21%;
              }

              .form06-report .cv-column {
                width: 12%;
              }

              .form06-report .result-column {
                width: 10%;
                font-weight: bold;
              }

              /* AVERAGE ROW */

              .form06-report .average-row {
                font-weight: bold;
                background-color: #f2f2f2;
                border-top: 2px solid #000;
              }

              .form06-report .average-row td {
                font-size: 9px;
                font-weight: bold;
                color: #000;
              }

              .form06-report .average-label {
                text-align: right;
                font-weight: bold;
              }

              /* PRINT SETTINGS */

              
              .form06-report th.quality-column,
              .form06-report td.quality-column {
                font-weight: bold !important;
              }

              @media print {
                .form06-report th.quality-column,
                .form06-report td.quality-column {
                  font-weight: bold !important;
                }


                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form06-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form06-report .form06-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form06-report .form06-title {
                  font-size: 11px !important;
                }

                .form06-report .form06-standard {
                  font-size: 8px !important;
                }

                .form06-report .form06-date {
                  font-size: 9px !important;
                  margin: -2px 0 5px !important;
                }

                .form06-report .shift-heading {
                  font-size: 11px !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form06-report table {
                  width: 100% !important;
                  max-width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin-bottom: 5px !important;
                }

                .form06-report th,
                .form06-report td {
                  border: 1px solid #000 !important;
                  padding: 5px 2px !important;
                  font-size: 9px !important;
                  color: #000 !important;
                  line-height: 1.2 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                }

                .form06-report th {
                  font-size: 9px !important;
                  font-weight: 800 !important;
                }

                .form06-report td {
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form06-report .quality-column,
                .form06-report .result-column {
                  font-weight: 800 !important;
                }

                .form06-report .average-row,
                .form06-report .average-row td {
                  font-size: 8px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                }

                .form06-report .average-label {
                  text-align: right !important;
                  font-weight: 800 !important;
                }

                .form06-report .shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form06-report,
                .form06-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
              }

            </style>

            <div class="form-section form06-report">

              <!-- HEADER -->

              <div class="form06-header">

                <h2 class="form06-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                ${
                  criteria
                    ? `
                      <div class="form06-standard">
                        Standard:
                        ${formatValue(criteria.averageLabel)}
                        ${formatValue(criteria.minAverage)}
                        -
                        ${formatValue(criteria.maxAverage)}
                        &nbsp; | &nbsp;
                        CV:
                        ${formatValue(criteria.maxCv)}%
                      </div>
                    `
                    : '<div class="form06-standard"></div>'
                }

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // Group records by quality inside each shift
                    const qualityGroups = shiftRecords.reduce((acc, item) => {
                      const quality = item.formData?.quality || 'Unassigned';

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;
                    }, {} as Record<string, typeof records>);

                    return `
                      <div class="shift-section">

                        <table>

                          <thead>
                            <tr>
                              <th class="machine-column">Machine No</th>
                              <th class="quality-column">Quality</th>
                              <th class="mr-column">MR %</th>
                              <th class="converted-column">
                                Avg Converted Lbs Per 100 Yds
                              </th>
                              <th class="cv-column">CV %</th>
                              <th class="result-column">Result</th>
                            </tr>
                          </thead>

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // Normal data rows
                                  const dataRows = qualityRecords.map(item => `
                                    <tr>

                                      <td class="machine-column">
                                        ${formatValue(item.formData?.machineNo)}
                                      </td>

                                      <td class="quality-column">
                                        ${formatValue(item.formData?.quality)}
                                      </td>

                                      <td class="mr-column">
                                        ${formatValue(item.formData?.observedMR)}
                                      </td>

                                      <td class="converted-column">
                                        ${formatValue(
                                          convertedLbsKey
                                            ? item.summaryMetrics?.[convertedLbsKey]
                                            : ''
                                        )}
                                      </td>

                                      <td class="cv-column">
                                        ${formatValue(
                                          cvKey
                                            ? item.summaryMetrics?.[cvKey]
                                            : ''
                                        )}
                                      </td>

                                      <td class="result-column">
                                        ${formatValue(item.result)}
                                      </td>

                                    </tr>
                                  `).join('');

                                  // Average row for multiple records
                                  const averageRow = qualityRecords.length > 1
                                    ? `
                                      <tr class="average-row">

                                        <td colspan="3" class="average-label">
                                          Average - ${formatValue(quality)}
                                        </td>

                                        <td>
                                          ${formatValue(
                                            observedWeightKey
                                              ? calculateAverage(
                                                  qualityRecords.map(item =>
                                                    item.summaryMetrics?.[observedWeightKey]
                                                  )
                                                )
                                              : ''
                                          )}
                                        </td>

                                        <td>
                                          ${formatValue(
                                            convertedLbsKey
                                              ? calculateAverage(
                                                  qualityRecords.map(item =>
                                                    item.summaryMetrics?.[convertedLbsKey]
                                                  )
                                                )
                                              : ''
                                          )}
                                        </td>

                                        <td>
                                          ${formatValue(
                                            cvKey
                                              ? calculateAverage(
                                                  qualityRecords.map(item =>
                                                    item.summaryMetrics?.[cvKey]
                                                  )
                                                )
                                              : ''
                                          )}
                                        </td>

                                        <td class="result-column">-</td>

                                      </tr>
                                    `
                                    : '';

                                  return dataRows + averageRow;

                                }).join('')
                            }

                          </tbody>

                        </table>

                      </div>
                    `;
                  }).join('')
              }

            </div>
          `;
        }
        // FORM-7: SHIFT-WISE REPORT
        if (formCode === 'FORM-07') {

          // Maximum reading count across all records
          const maxReadingCount = Math.max(
            0,
            ...records.map(item => item.readingRows?.length || 0)
          );

          // Required summary column order
          const summaryColumnOrder = [
            {
              label: 'Avg Observed Weight Lbs',
              pattern: /avg.*observed.*weight|observed.*weight.*avg/i
            },
            {
              label: 'Avg Converted Lbs',
              pattern: /avg.*converted.*lbs|converted.*lbs.*avg/i
            },
            {
              label: 'Converted Range',
              pattern: /converted.*range/i
            },
            {
              label: 'CV Percent',
              pattern: /cv/i
            },
            {
              label: 'Standard Sliver Weight',
              pattern: /standard.*sliver.*weight/i
            }
          ];

          // Get all dynamic summary metric keys
          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => key !== 'sampleCount');

          // Arrange summary columns in required order
          const summaryMetricKeys = [
            ...summaryColumnOrder
              .map(column =>
                allSummaryMetricKeys.find(key =>
                  column.pattern.test(key)
                )
              )
              .filter((key): key is string => Boolean(key)),

            // Keep additional summary columns after specified columns
            ...allSummaryMetricKeys.filter(key =>
              !summaryColumnOrder.some(column =>
                column.pattern.test(key)
              )
            )
          ];

          // Format summary metric names
          const formatMetricName = (key: string) => {
            const customNames: Record<string, string> = {
              avgObservedWeightLbs: 'Avg Observed Weight Lbs',
              avgConvertedLbs: 'Avg Converted Lbs',
              convertedRange: 'Converted Range',
              cvPercent: 'CV Percent',
              standardSliverWeight: 'Standard Sliver Weight'
            };

            if (customNames[key]) {
              return customNames[key];
            }

            return key
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, char => char.toUpperCase());
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Find CV and Converted Lbs summary keys dynamically
          const cvKey = summaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          const convertedLbsKey = summaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg|converted.*lbs/i.test(key)
          );

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Remove prefixes from title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          return `
            <div class="form-section">

              <h2 style="text-align: center;">
                ${escapeHtml(formCode)} - ${escapeHtml(displayFormTitle)}
              </h2>

              ${criteria ? `
                <p style="text-align: center; font-size: 12px; font-weight: bold;">
                  ${escapeHtml(criteria.averageLabel)}:
                  ${criteria.minAverage} - ${criteria.maxAverage}
                  &nbsp; | &nbsp;
                  Standard CV %: ${criteria.maxCv}
                </p>
              ` : ''}

              ${Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => {

                  // Group records by quality inside each shift
                  const qualityGroups = shiftRecords.reduce((acc, item) => {
                    const quality = item.formData?.quality || 'Unassigned';

                    if (!acc[quality]) {
                      acc[quality] = [];
                    }

                    acc[quality].push(item);

                    return acc;
                  }, {} as Record<string, typeof records>);

                  return `
                    <div class="shift-section">

                      <h3 class="shift-heading">
                        Shift: ${escapeHtml(shiftId)}
                      </h3>

                      <table style="table-layout: auto;">

                        <thead>
                          <tr>
                            <th rowspan="2">Machine No</th>
                            <th rowspan="2">Quality</th>
                            <th rowspan="2">MR %</th>

                            ${maxReadingCount > 0 ? `
                              <th colspan="${maxReadingCount}"
                                  style="white-space: nowrap;">
                                Observed Wt
                              </th>
                            ` : ''}

                            ${summaryMetricKeys.length > 0 ? `
                              <th colspan="${summaryMetricKeys.length}">
                                Summary
                              </th>
                            ` : ''}

                            <th rowspan="2">Result</th>
                          </tr>

                          <tr>
                            ${Array.from(
                              { length: maxReadingCount },
                              (_, index) => `
                                <th>(${index + 1})</th>
                              `
                            ).join('')}

                            ${summaryMetricKeys.map(key => `
                              <th>
                                ${escapeHtml(formatMetricName(key))}
                              </th>
                            `).join('')}
                          </tr>
                        </thead>

                        <tbody>

                          ${Object.entries(qualityGroups)
                            .map(([quality, qualityRecords]) => {

                              // Normal data rows
                              const dataRows = qualityRecords.map(item => `
                                <tr>

                                  <td>
                                    ${escapeHtml(item.formData?.machineNo)}
                                  </td>

                                  <td>
                                    ${escapeHtml(item.formData?.quality)}
                                  </td>

                                  <td>
                                    ${escapeHtml(item.formData?.observedMR)}
                                  </td>

                                  ${Array.from(
                                    { length: maxReadingCount },
                                    (_, index) => `
                                      <td style="white-space: nowrap;">
                                        ${escapeHtml(
                                          item.readingRows?.[index]?.observedWeightLbs
                                        )}
                                      </td>
                                    `
                                  ).join('')}

                                  ${summaryMetricKeys.map(key => `
                                    <td>
                                      ${escapeHtml(item.summaryMetrics?.[key])}
                                    </td>
                                  `).join('')}

                                  <td>
                                    ${escapeHtml(item.result)}
                                  </td>

                                </tr>
                              `).join('');

                              // Add average row only when multiple records exist
                              const averageRow = qualityRecords.length > 1 ? `
                                <tr style="
                                  font-weight: bold;
                                  background-color: #f2f2f2;
                                  border-top: 2px solid #555;
                                ">

                                  <td colspan="${3 + maxReadingCount}"
                                      style="text-align: right;">
                                    Average - ${escapeHtml(quality)}
                                  </td>

                                  ${summaryMetricKeys.map(key => {

                                    let averageValue = '';

                                    // Average CV Percent
                                    if (key === cvKey) {
                                      averageValue = calculateAverage(
                                        qualityRecords.map(item =>
                                          item.summaryMetrics?.[key]
                                        )
                                      );
                                    }

                                    // Average Converted Lbs
                                    if (key === convertedLbsKey) {
                                      averageValue = calculateAverage(
                                        qualityRecords.map(item =>
                                          item.summaryMetrics?.[key]
                                        )
                                      );
                                    }

                                    return `
                                      <td>
                                        ${escapeHtml(averageValue)}
                                      </td>
                                    `;
                                  }).join('')}

                                  <td></td>

                                </tr>
                              ` : '';

                              return dataRows + averageRow;

                            }).join('')}

                        </tbody>

                      </table>

                      <p class="total">
                        Total Records: ${shiftRecords.length}
                      </p>

                    </div>
                  `;
                }).join('')}

            </div>
          `;
        }
        // FORM-8: SHIFT-WISE REPORT
        if (formCode === 'FORM-08') {

          // ==========================================
          // BASIC REPORT DATA
          // ==========================================

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // ==========================================
          // FIND SUMMARY METRIC KEYS DYNAMICALLY
          // ==========================================

          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          );

          const findMetricKey = (pattern: RegExp) =>
            allSummaryMetricKeys.find(key => pattern.test(key));

          const observedWeightKey = findMetricKey(
            /avg.*observed.*weight|observed.*weight.*avg/i
          );

          const convertedLbsKey = findMetricKey(
            /avg.*converted.*lbs|converted.*lbs.*avg/i
          );

          const cvKey = findMetricKey(
            /cv/i
          );

          const standardSliverWeightKey = findMetricKey(
            /standard.*sliver.*weight|std.*sliver.*weight/i
          );

          // ==========================================
          // REQUIRED 7 COLUMNS
          // ==========================================

          const summaryColumns = [
            {
              key: observedWeightKey,
              label: 'Avg Observed Weight Gm',
              className: 'observed-column'
            },
            {
              key: convertedLbsKey,
              label: 'Avg Converted Lbs Per 100 Yds',
              className: 'converted-column'
            },
            {
              key: cvKey,
              label: 'CV %',
              className: 'cv-column'
            },
            {
              key: standardSliverWeightKey,
              label: 'Std. Sliver Wt',
              className: 'sliver-column'
            }
          ];

          // ==========================================
          // SAFE VALUE FORMATTING
          // ==========================================

          const formatValue = (value: any) => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {

            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // ==========================================
          // GROUP RECORDS BY SHIFT
          // ==========================================

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // ==========================================
          // FORM TITLE
          // ==========================================

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          // Display only Shift A, Shift B etc.
          const formatShiftName = (shiftId: string) => {

            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          // ==========================================
          // FORM-08 REPORT HTML
          // ==========================================

          return `

            <style>

              /* ==========================================
                FORM-08 REPORT
                RESPONSIVE A4 PORTRAIT
              ========================================== */

              .form08-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* HEADER */

              .form08-report .form08-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form08-report .form08-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form08-report .form08-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              /* DATE */

              .form08-report .form08-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
                color: #000;
              }

              /* SHIFT SECTION */

              .form08-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form08-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
                color: #000;
              }

              /* MAIN TABLE */

              .form08-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 9px;
              }

              .form08-report thead {
                display: table-header-group;
              }

              .form08-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form08-report th,
              .form08-report td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.25;
                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                hyphens: auto;
              }

              .form08-report th {
                font-size: 9px;
                font-weight: 800;
                vertical-align: middle;
                text-align: center;
              }

              .form08-report td {
                font-size: 9px;
                font-weight: 600;
              }

              /* COLUMN WIDTHS - TOTAL 100% */

              .form08-report th.machine-column,
              .form08-report td.machine-column {
                width: 10%;
              }

              .form08-report th.quality-column,
              .form08-report td.quality-column {
                width: 12%;
                font-weight: bold;
              }

              .form08-report th.observed-column,
              .form08-report td.observed-column {
                width: 15%;
              }

              .form08-report th.converted-column,
              .form08-report td.converted-column {
                width: 23%;
              }

              .form08-report th.cv-column,
              .form08-report td.cv-column {
                width: 10%;
              }

              .form08-report th.sliver-column,
              .form08-report td.sliver-column {
                width: 15%;
              }

              .form08-report th.result-column,
              .form08-report td.result-column {
                width: 15%;
                font-weight: bold;
              }

              /* AVERAGE ROW */

              .form08-report .average-row {
                font-weight: bold;
                background-color: #f2f2f2;
                border-top: 2px solid #000;
              }

              .form08-report .average-row td {
                font-size: 9px;
                font-weight: bold;
                color: #000;
              }

              /* ==========================================
                PRINT SETTINGS
              ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form08-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form08-report .form08-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form08-report .form08-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form08-report .form08-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form08-report .form08-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  font-weight: bold !important;
                  margin: -2px 0 5px !important;
                }

                .form08-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                }

                .form08-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                }

                .form08-report th,
                .form08-report td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  font-size: 8.5px !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  hyphens: auto !important;
                }

                .form08-report th {
                  font-size: 8.5px !important;
                  font-weight: 800 !important;
                }

                .form08-report td {
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form08-report .quality-column,
                .form08-report .result-column {
                  font-weight: 800 !important;
                }

                .form08-report .average-row,
                .form08-report .average-row td {
                  font-size: 9px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                }

                .form08-report .shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form08-report .shift-heading {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form08-report,
                .form08-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form08-report">

              <!-- HEADER -->

              <div class="form08-header">

                <h2 class="form08-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                ${
                  criteria
                    ? `
                      <div class="form08-standard">

                        Standard:
                        ${formatValue(criteria.averageLabel)}
                        ${formatValue(criteria.minAverage)}
                        -
                        ${formatValue(criteria.maxAverage)}

                        &nbsp; | &nbsp;

                        CV:
                        ${formatValue(criteria.maxCv)}%

                      </div>
                    `
                    : ''
                }

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // Group records by quality inside each shift
                    const qualityGroups = shiftRecords.reduce((acc, item) => {

                      const quality = item.formData?.quality || 'Unassigned';

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;

                    }, {} as Record<string, typeof records>);

                    return `

                      <div class="shift-section">

                        <table>

                          <thead>

                            <tr>

                              <th class="machine-column">
                                Machine No
                              </th>

                              <th class="quality-column">
                                Quality
                              </th>

                              <th class="converted-column">
                                Avg Converted Lbs Per 100 Yds
                              </th>

                              <th class="cv-column">
                                CV %
                              </th>

                              <th class="sliver-column">
                                Std. Sliver Wt
                              </th>

                              <th class="result-column">
                                Result
                              </th>

                            </tr>

                          </thead>

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // ==================================
                                  // DATA ROWS
                                  // ==================================

                                  const dataRows = qualityRecords.map(item => `

                                    <tr>

                                      <td class="machine-column">
                                        ${formatValue(item.formData?.machineNo)}
                                      </td>

                                      <td class="quality-column">
                                        ${formatValue(item.formData?.quality)}
                                      </td>

                                      <td class="converted-column">
                                        ${formatValue(
                                          convertedLbsKey
                                            ? item.summaryMetrics?.[convertedLbsKey]
                                            : undefined
                                        )}
                                      </td>

                                      <td class="cv-column">
                                        ${formatValue(
                                          cvKey
                                            ? item.summaryMetrics?.[cvKey]
                                            : undefined
                                        )}
                                      </td>

                                      <td class="sliver-column">
                                        ${formatValue(
                                          standardSliverWeightKey
                                            ? item.summaryMetrics?.[standardSliverWeightKey]
                                            : undefined
                                        )}
                                      </td>

                                      <td class="result-column">
                                        ${formatValue(item.result)}
                                      </td>

                                    </tr>

                                  `).join('');

                                  // ==================================
                                  // AVERAGE ROW
                                  // Only when multiple records exist
                                  // ==================================

                                  const averageRow = qualityRecords.length > 1
                                    ? `

                                      <tr class="average-row">

                                        <td colspan="2" style="text-align:right;">
                                          Average
                                        </td>

                                        <td>
                                          ${formatValue(
                                            calculateAverage(
                                              qualityRecords.map(item =>
                                                convertedLbsKey
                                                  ? item.summaryMetrics?.[convertedLbsKey]
                                                  : undefined
                                              )
                                            )
                                          )}
                                        </td>

                                        <td>
                                          ${formatValue(
                                            calculateAverage(
                                              qualityRecords.map(item =>
                                                cvKey
                                                  ? item.summaryMetrics?.[cvKey]
                                                  : undefined
                                              )
                                            )
                                          )}
                                        </td>

                                        <td>
                                          -
                                        </td>

                                        <td>
                                          -
                                        </td>

                                      </tr>

                                    `
                                    : '';

                                  return dataRows + averageRow;

                                }).join('')
                            }

                          </tbody>

                        </table>

                      </div>

                    `;

                  }).join('')
              }

            </div>

          `;
        }
        // FORM-9B: SHIFT-WISE REPORT
        if (
          formCode === 'FORM-9B' ||
          formCode === 'FORM-09 B' ||
          formCode === 'FORM-09B'
        ) {

          // --------------------------------------------------
          // FORM-09B: REPORT DATE
          // --------------------------------------------------

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // GET ALL DYNAMIC SUMMARY METRIC KEYS
          // --------------------------------------------------

          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => key !== 'sampleCount');

          // --------------------------------------------------
          // FIND REQUIRED SUMMARY METRIC KEYS
          // --------------------------------------------------

          const observedWeightKey = allSummaryMetricKeys.find(key =>
            /avg.*observed.*weight|observed.*weight.*avg/i.test(key)
          );

          const convertedLbsKey = allSummaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg/i.test(key)
          );

          const cvKey = allSummaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          const standardSliverWeightKey = allSummaryMetricKeys.find(key =>
            /standard.*sliver.*weight|std.*sliver.*weight/i.test(key)
          );

          // --------------------------------------------------
          // SAFELY CONVERT VALUES TO NUMBERS
          // --------------------------------------------------

          const toNumber = (value: any): number => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // --------------------------------------------------
          // CALCULATE AVERAGE
          // --------------------------------------------------

          const calculateAverage = (values: any[]) => {

            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // --------------------------------------------------
          // GET SUMMARY METRIC VALUE
          // --------------------------------------------------

          const getMetricValue = (item: any, key?: string) => {

            if (!key) return '';

            return item.summaryMetrics?.[key] ?? '';
          };

          // --------------------------------------------------
          // FORM-09B PASS / FAIL FUNCTION
          // --------------------------------------------------

          const getForm09BResult = (
            qualityValue: any,
            convertedValue: any,
            cvValue: any
          ): 'PASS' | 'FAIL' => {

            const quality = String(qualityValue || '')
              .trim()
              .toUpperCase();

            const avgConverted = toNumber(convertedValue);
            const cvPercent = toNumber(cvValue);

            let minAvg = 0;
            let maxAvg = 0;

            const maxCv = 5;

            if (['V/L', 'T BAG'].includes(quality)) {

              minAvg = 158;
              maxAvg = 162;

            } else if (
              ['12 LBS', '16 LBS', '10 LBS'].includes(quality)
            ) {

              minAvg = 160;
              maxAvg = 170;

            } else if (
              ['CUTTING', 'SKG WEFT', 'TOW', 'S-TWINE'].includes(quality)
            ) {

              minAvg = 165;
              maxAvg = 175;
            }

            let result: 'PASS' | 'FAIL' = 'FAIL';

            if (
              minAvg !== 0 &&
              Number.isFinite(avgConverted) &&
              Number.isFinite(cvPercent)
            ) {

              const roundedAvg = Number(avgConverted.toFixed(2));

              if (
                roundedAvg >= minAvg &&
                roundedAvg <= maxAvg &&
                cvPercent <= maxCv
              ) {
                result = 'PASS';
              }
            }

            return result;
          };

          // --------------------------------------------------
          // CALCULATE AVG OBSERVED WEIGHT LBS / 14400 YDS
          // --------------------------------------------------

          const calculateObservedWeightLbs = (
            averageObservedWeight: any,
            averageStandardTestLength: any
          ): string => {

            const observedWeight = toNumber(averageObservedWeight);
            const standardTestLength = toNumber(averageStandardTestLength);

            if (
              !Number.isFinite(observedWeight) ||
              !Number.isFinite(standardTestLength) ||
              standardTestLength <= 0
            ) {
              return '';
            }

            const result =
              (observedWeight * 14400) /
              (453.6 * standardTestLength);

            return Number.isFinite(result)
              ? result.toFixed(2)
              : '';
          };

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // CLEAN FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          // --------------------------------------------------
          // INSPECTION CRITERIA
          // --------------------------------------------------

          const passFailCriteria =
            `Avg Converted Lbs Per 14400 Yds must be 158–162 for V/L and T BAG, 160–170 for 12/16/10 LBS, and 165–175 for CUTTING, SKG WEFT, TOW and S-TWINE; CV Percent must be ≤ 5.`;

          // --------------------------------------------------
          // DISPLAY SHIFT NAME
          // --------------------------------------------------

          const formatShiftName = (shiftId: string) => {

            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          // --------------------------------------------------
          // SAFE VALUE FORMATTING
          // --------------------------------------------------

          const formatValue = (value: any) => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // RETURN COMPLETE REPORT
          // --------------------------------------------------

          return `

            <style>

              /* GENERAL REPORT */

              .form09b-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* HEADER */

              .form09b-report .form09b-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form09b-report .form09b-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                overflow-wrap: anywhere;
              }

              .form09b-report .form09b-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                overflow-wrap: anywhere;
                padding-left: 8px;
              }

              /* DATE */

              .form09b-report .form09b-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
              }

              /* SHIFT SECTION */

              .form09b-report .form09b-shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form09b-report .form09b-shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
              }

              /* MAIN TABLE */

              .form09b-report table {
                width: 100%;
                max-width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 9px;
                margin-bottom: 5px;
              }

              .form09b-report thead {
                display: table-header-group;
              }

              .form09b-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form09b-report th,
              .form09b-report td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.25;
                white-space: normal;
                overflow-wrap: anywhere;
                word-wrap: break-word;
                word-break: normal;
              }

              .form09b-report th {
                font-size: 9px;
                font-weight: 800;
              }

              .form09b-report td {
                font-size: 9px;
                font-weight: 600;
              }

              /* COLUMN WIDTHS */

              .form09b-report .quality-column {
                width: 12%;
                font-weight: bold;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form09b-report .observed-weight-column {
                width: 15%;
              }

              .form09b-report .observed-lbs-column {
                width: 17%;
              }

              .form09b-report .mr-column {
                width: 10%;
              }

              .form09b-report .converted-column {
                width: 19%;
              }

              .form09b-report .cv-column {
                width: 10%;
              }

              .form09b-report .sliver-column {
                width: 15%;
              }

              .form09b-report .result-column {
                width: 14%;
                font-weight: bold;
              }

              /* AVERAGE ROW */

              .form09b-report .average-row {
                font-weight: bold;
                background-color: #f2f2f2;
              }

              .form09b-report .average-row td {
                font-size: 9px;
                font-weight: 800;
                color: #000;
                border-top: 2px solid #000;
                border-bottom: 2px solid #000;
              }

              /* PRINT SETTINGS */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form09b-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form09b-report .form09b-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form09b-report .form09b-title {
                  font-size: 11px !important;
                }

                .form09b-report .form09b-standard {
                  font-size: 8px !important;
                }

                .form09b-report .form09b-date {
                  font-size: 9px !important;
                  margin: -2px 0 5px !important;
                }

                .form09b-report .form09b-shift-heading {
                  font-size: 11px !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form09b-report table {
                  width: 100% !important;
                  max-width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin-bottom: 5px !important;
                }

                .form09b-report th,
                .form09b-report td {
                  border: 1px solid #000 !important;
                  padding: 4px 2px !important;
                  font-size: 8px !important;
                  color: #000 !important;
                  line-height: 1.2 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                }

                .form09b-report th {
                  font-size: 8px !important;
                  font-weight: 800 !important;
                }

                .form09b-report td {
                  font-size: 8px !important;
                  font-weight: 600 !important;
                }

                .form09b-report .quality-column {
                  width: 12% !important;
                  font-weight: 800 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form09b-report .result-column {
                  font-weight: 800 !important;
                }

                .form09b-report .average-row,
                .form09b-report .average-row td {
                  font-size: 8px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                  border-bottom: 2px solid #000 !important;
                }

                .form09b-report .form09b-shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form09b-report,
                .form09b-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form09b-report">

              <!-- HEADER -->

              <div class="form09b-header">

                <h2 class="form09b-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                <div class="form09b-standard">
                  Standard:
                  ${formatValue(passFailCriteria)}
                </div>

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // ------------------------------------------
                    // GROUP RECORDS BY QUALITY
                    // ------------------------------------------

                    const qualityGroups = shiftRecords.reduce((acc, item) => {

                      const quality = String(
                        item.formData?.quality || 'Unassigned'
                      ).trim().toUpperCase();

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;

                    }, {} as Record<string, typeof records>);

                    // ------------------------------------------
                    // SHIFT REPORT
                    // ------------------------------------------

                    return `

                      <div class="form09b-shift-section">

                        <table>

                          <thead>

                            <tr>

                              <th class="quality-column">
                                Quality
                              </th>

                              <th class="observed-weight-column">
                                Avg Obs Wt (Gm)
                              </th>

                              <th class="observed-lbs-column">
                                Avg Obs Wt LBS/14400 YDS
                              </th>

                              <th class="mr-column">
                                MR%
                              </th>

                              <th class="converted-column">
                                Avg Converted LBS per 14400 Yds
                              </th>

                              <th class="cv-column">
                                CV%
                              </th>

                              <th class="sliver-column">
                                Std. Sliver Wt
                              </th>

                              <th class="result-column">
                                Result
                              </th>

                            </tr>

                          </thead>

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // --------------------------------
                                  // CALCULATE QUALITY AVERAGES
                                  // --------------------------------

                                  const averageObservedWeight =
                                    calculateAverage(
                                      qualityRecords.map(item =>
                                        getMetricValue(item, observedWeightKey)
                                      )
                                    );

                                  const averageMR =
                                    calculateAverage(
                                      qualityRecords.map(item =>
                                        item.formData?.observedMR
                                      )
                                    );

                                  const averageConverted =
                                    calculateAverage(
                                      qualityRecords.map(item =>
                                        getMetricValue(item, convertedLbsKey)
                                      )
                                    );

                                  const averageCv =
                                    calculateAverage(
                                      qualityRecords.map(item =>
                                        getMetricValue(item, cvKey)
                                      )
                                    );

                                  const averageSliverWeight =
                                    calculateAverage(
                                      qualityRecords.map(item =>
                                        getMetricValue(item, standardSliverWeightKey)
                                      )
                                    );

                                  // --------------------------------
                                  // AVERAGE STANDARD TEST LENGTH
                                  // FOR THE CURRENT QUALITY
                                  // --------------------------------

                                  const averageStandardTestLength =
                                    calculateAverage(
                                      qualityRecords.map(item =>
                                        item.formData?.standardTestLength
                                      )
                                    );

                                  // --------------------------------
                                  // CALCULATE AVG OBSERVED WEIGHT
                                  // LBS / 14400 YDS
                                  // --------------------------------

                                  const averageObservedWeightLbs =
                                    calculateObservedWeightLbs(
                                      averageObservedWeight,
                                      averageStandardTestLength
                                    );

                                  // --------------------------------
                                  // AVERAGE ROW PASS / FAIL RESULT
                                  // --------------------------------

                                  const averageResult =
                                    getForm09BResult(
                                      quality,
                                      averageConverted,
                                      averageCv
                                    );

                                  // --------------------------------
                                  // SHOW ONE AVERAGE ROW
                                  // FOR EACH QUALITY
                                  // --------------------------------

                                  const averageRow = qualityRecords.length >= 1 ? `

                                    <tr class="average-row">

                                      <td class="quality-column">
                                        ${formatValue(quality)}
                                      </td>

                                      <td class="observed-weight-column">
                                        ${formatValue(averageObservedWeight)}
                                      </td>

                                      <td class="observed-lbs-column">
                                        ${formatValue(averageObservedWeightLbs)}
                                      </td>

                                      <td class="mr-column">
                                        ${formatValue(averageMR)}
                                      </td>

                                      <td class="converted-column">
                                        ${formatValue(averageConverted)}
                                      </td>

                                      <td class="cv-column">
                                        ${formatValue(averageCv)}
                                      </td>

                                      <td class="sliver-column">
                                        ${formatValue(averageSliverWeight)}
                                      </td>

                                      <td class="result-column">
                                        ${formatValue(averageResult)}
                                      </td>

                                    </tr>

                                  ` : '';

                                  return averageRow;

                                }).join('')
                            }

                          </tbody>

                        </table>

                      </div>

                    `;

                  }).join('')
              }

            </div>

          `;
        }
        // FORM-10: SHIFT-WISE REPORT
        if (formCode === 'FORM-10') {

          // --------------------------------------------------
          // FORM-10: SPINNING – YARN COUNT CHECKING
          // SAME STRUCTURE AS FORM-09B
          // A4 PORTRAIT REPORT
          // --------------------------------------------------

          // REPORT DATE

          const firstRecord = records[0];

          const reportDate =
            firstRecord?.inspectionDate || '';

          const temperature =
            firstRecord?.formData?.temperature ?? '';

          const roomHumidity =
            firstRecord?.formData?.roomHumidity ?? '';

          // --------------------------------------------------
          // READING COLUMNS
          // --------------------------------------------------

          const readingColumns = [
            {
              key: 'quality',
              label: 'Quality',
              className: 'quality-column',
            },
            {
              key: 'nominalCountLbs',
              label: 'Nominal Yarn Count (lbs/spyndle)',
              className: 'nominal-column',
            },
            {
              key: 'observedCountLbs',
              label: 'Observed Count',
              className: 'count-column',
            },
            {
              key: 'observedMR',
              label: 'Observed MR (%)',
              className: 'mr-column',
            },
            {
              key: 'convertedWt',
              label: 'Converted WT in 14400 YDS (LBS)',
              className: 'converted-column',
            },
            {
              key: 'result',
              label: 'Result',
              className: 'result-column',
            },
          ];

          // --------------------------------------------------
          // SAFELY CONVERT VALUES TO NUMBERS
          // --------------------------------------------------

          const toNumber = (value: any): number => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;

          };

          // --------------------------------------------------
          // CALCULATE AVERAGE
          // --------------------------------------------------

          const calculateAverage = (values: any[]) => {

            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) {
              return '';
            }

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);

          };

          // --------------------------------------------------
          // FORM-10 PASS / FAIL
          // STANDARD: NOMINAL YARN COUNT ± 5%
          // --------------------------------------------------

          const getForm10Result = (
            nominalValue: any,
            convertedValue: any
          ): 'PASS' | 'FAIL' => {

            const nominalCount = toNumber(nominalValue);
            const convertedWeight = toNumber(convertedValue);

            if (
              !Number.isFinite(nominalCount) ||
              !Number.isFinite(convertedWeight) ||
              nominalCount <= 0
            ) {
              return 'FAIL';
            }

            const minimumWeight = nominalCount * 0.95;
            const maximumWeight = nominalCount * 1.05;

            if (
              convertedWeight >= minimumWeight &&
              convertedWeight <= maximumWeight
            ) {
              return 'PASS';
            }

            return 'FAIL';

          };

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // CLEAN FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '')
            .trim();

          // --------------------------------------------------
          // INSPECTION CRITERIA
          // --------------------------------------------------

          const passFailCriteria =
            'Standard Converted Weight Range: Nominal Yarn Count ± 5%.';

          // --------------------------------------------------
          // DISPLAY SHIFT NAME
          // --------------------------------------------------

          const formatShiftName = (shiftId: string) => {

            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();

          };

          // --------------------------------------------------
          // SAFE VALUE FORMATTING
          // --------------------------------------------------

          const formatValue = (value: any) => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);

          };

          // --------------------------------------------------
          // GET READING ROWS FROM RECORD
          // --------------------------------------------------

          const getReadingRows = (item: any) => {

            return Array.isArray(item.readingRows)
              ? item.readingRows
              : [];

          };

          // --------------------------------------------------
          // GET ALL READING ROWS FROM RECORDS
          // --------------------------------------------------

          const getAllReadingRows = (qualityRecords: any[]) => {

            return qualityRecords.flatMap(item =>
              getReadingRows(item)
            );

          };

          // --------------------------------------------------
          // GET QUALITY
          // --------------------------------------------------

          const getQuality = (item: any) => {

            const readingRows = getReadingRows(item);

            const quality =
              item.formData?.quality ||
              readingRows.find(row => row?.quality)?.quality ||
              'Unassigned';

            return String(quality).trim().toUpperCase();

          };

          // --------------------------------------------------
          // GET AVERAGE VALUE FROM READING ROWS
          // --------------------------------------------------

          const getAverageField = (
            readingRows: any[],
            field: string
          ) => {

            return calculateAverage(
              readingRows.map(row => row?.[field])
            );

          };

          // --------------------------------------------------
          // RETURN COMPLETE REPORT
          // --------------------------------------------------

          return `

            <style>

              /* GENERAL REPORT */

              .form10-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* HEADER */

              .form10-report .form10-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form10-report .form10-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                overflow-wrap: anywhere;
              }

              .form10-report .form10-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                overflow-wrap: anywhere;
                padding-left: 8px;
              }

              /* DATE AND ENVIRONMENT INFORMATION */

              .form10-report .form10-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
              }

              .form10-report .form10-environment {
                text-align: left;
                font-size: 9px;
                font-weight: bold;
                margin: 0 0 7px;
                padding: 4px 6px;
                border: 1px solid #000;
              }

              /* SHIFT SECTION */

              .form10-report .form10-shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form10-report .form10-shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
              }

              /* MAIN TABLE */

              .form10-report table {
                width: 100%;
                max-width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 9px;
                margin-bottom: 5px;
              }

              .form10-report thead {
                display: table-header-group;
              }

              .form10-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form10-report th,
              .form10-report td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.2;
                white-space: normal;
                overflow-wrap: anywhere;
                word-wrap: break-word;
                word-break: normal;
              }

              .form10-report th {
                font-size: 8px;
                font-weight: 800;
              }

              .form10-report td {
                font-size: 8px;
                font-weight: 600;
              }

              /* COLUMN WIDTHS - TOTAL 100% */

              .form10-report .quality-column {
                width: 17%;
                font-weight: bold;
              }

              .form10-report .nominal-column {
                width: 19%;
              }

              .form10-report .count-column {
                width: 15%;
              }

              .form10-report .mr-column {
                width: 14%;
              }

              .form10-report .converted-column {
                width: 23%;
              }

              .form10-report .result-column {
                width: 12%;
                font-weight: bold;
              }

              /* AVERAGE ROW */

              .form10-report .average-row {
                font-weight: bold;
                background-color: #f2f2f2;
              }

              .form10-report .average-row td {
                font-size: 8px;
                font-weight: 800;
                color: #000;
                border-top: 2px solid #000;
                border-bottom: 2px solid #000;
              }

              /* PRINT SETTINGS */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form10-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form10-report .form10-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form10-report .form10-title {
                  font-size: 11px !important;
                }

                .form10-report .form10-standard {
                  font-size: 8px !important;
                }

                .form10-report .form10-date {
                  font-size: 9px !important;
                  margin: -2px 0 5px !important;
                }

                .form10-report .form10-environment {
                  font-size: 8px !important;
                  margin-bottom: 6px !important;
                  padding: 3px 5px !important;
                }

                .form10-report .form10-shift-heading {
                  font-size: 11px !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form10-report table {
                  width: 100% !important;
                  max-width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin-bottom: 5px !important;
                }

                .form10-report th,
                .form10-report td {
                  border: 1px solid #000 !important;
                  padding: 4px 3px !important;
                  font-size: 8px !important;
                  color: #000 !important;
                  line-height: 1.2 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                }

                .form10-report th {
                  font-size: 8px !important;
                  font-weight: 800 !important;
                }

                .form10-report td {
                  font-size: 8px !important;
                  font-weight: 600 !important;
                }

                .form10-report .quality-column,
                .form10-report .result-column {
                  font-weight: 800 !important;
                }

                .form10-report .average-row,
                .form10-report .average-row td {
                  font-size: 8px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                  border-bottom: 2px solid #000 !important;
                }

                .form10-report .form10-shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form10-report,
                .form10-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form10-report">

              <!-- HEADER -->

              <div class="form10-header">

                <h2 class="form10-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                <div class="form10-standard">
                  Standard:
                  ${formatValue(passFailCriteria)}
                </div>

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // GROUP RECORDS BY QUALITY

                    const qualityGroups = shiftRecords.reduce((acc, item) => {

                      const quality = getQuality(item);

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;

                    }, {} as Record<string, typeof records>);

                    return `

                      <div class="form10-shift-section">

                        <table>

                          <thead>

                            <tr>

                              ${
                                readingColumns.map(column => `
                                  <th class="${column.className}">
                                    ${escapeHtml(column.label)}
                                  </th>
                                `).join('')
                              }

                            </tr>

                          </thead>

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // COMBINE ALL READING ROWS

                                  const allReadingRows =
                                    getAllReadingRows(qualityRecords);

                                  // CALCULATE AVERAGES

                                  const averageNominalCount =
                                    getAverageField(
                                      allReadingRows,
                                      'nominalCountLbs'
                                    );

                                  const averageObservedCount =
                                    getAverageField(
                                      allReadingRows,
                                      'observedCountLbs'
                                    );

                                  const averageMR =
                                    getAverageField(
                                      allReadingRows,
                                      'observedMR'
                                    );

                                  const averageConvertedWeight =
                                    getAverageField(
                                      allReadingRows,
                                      'convertedWt'
                                    );

                                  // CALCULATE PASS / FAIL

                                  const averageResult =
                                    getForm10Result(
                                      averageNominalCount,
                                      averageConvertedWeight
                                    );

                                  // ONE AVERAGE ROW PER QUALITY

                                  const averageRow =
                                    allReadingRows.length > 0 ? `

                                      <tr class="average-row">

                                        <td class="quality-column">
                                          ${formatValue(quality)}
                                        </td>

                                        <td class="nominal-column">
                                          ${formatValue(averageNominalCount)}
                                        </td>

                                        <td class="count-column">
                                          ${formatValue(averageObservedCount)}
                                        </td>

                                        <td class="mr-column">
                                          ${formatValue(averageMR)}
                                        </td>

                                        <td class="converted-column">
                                          ${formatValue(averageConvertedWeight)}
                                        </td>

                                        <td class="result-column">
                                          ${formatValue(averageResult)}
                                        </td>

                                      </tr>

                                    ` : '';

                                  return averageRow;

                                }).join('')
                            }

                          </tbody>

                        </table>

                      </div>

                    `;

                  }).join('')
              }

            </div>

          `;
        }
        // FORM-11: SHIFT-WISE REPORT
        if (formCode === 'FORM-11') {

          // --------------------------------------------------
          // FORM-11: SPINNING DAILY SUMMARY REPORT
          // STRUCTURE BASED ON FORM-03
          // A4 PORTRAIT REPORT
          // --------------------------------------------------

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // REPORT DATE
          // --------------------------------------------------

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^Spinning\s*[–-]\s*/i, '')
            .trim();

          // --------------------------------------------------
          // FORM CRITERIA
          // --------------------------------------------------

          const criteria = formCriteria[formCode];

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // FORMAT SHIFT NAME
          // --------------------------------------------------

          const formatShiftName = (shiftId: string) => {
            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          // --------------------------------------------------
          // GET SUMMARY METRIC
          // --------------------------------------------------

          const getMetric = (
            metrics: any,
            keys: string[]
          ) => {
            for (const key of keys) {
              const value = metrics?.[key];

              if (
                value !== undefined &&
                value !== null &&
                value !== ''
              ) {
                return value;
              }
            }

            return '';
          };

          // --------------------------------------------------
          // FORM-11 SUMMARY METRICS
          // --------------------------------------------------

          const getSummaryMetrics = (item: any) => {
            const sm = item.summaryMetrics || {};

            return [
              {
                label: 'Avg Obs Count',
                value: getMetric(sm, [
                  'avgObservedCount',
                  'avgObservedCount',
                  'avgObservedCount',
                ]),
              },
              {
                label: 'Avg MR',
                value: getMetric(sm, [
                  'avgMR',
                  'avgMr',
                  'averageMR',
                ]),
              },
              {
                label: 'Avg Converted Wt',
                value: getMetric(sm, [
                  'avgConvertedWt',
                  'averageConvertedWt',
                ]),
              },
              {
                label: 'Converted Wt Range',
                value: getMetric(sm, [
                  'convertedWtRange',
                  'convertedWeightRange',
                ]),
              },
              {
                label: 'Converted Wt CV Percent',
                value: getMetric(sm, [
                  'convertedWtCvPercent',
                  'convertedWeightCvPercent',
                  'convertedWtCVPercent',
                ]),
              },
              {
                label: 'Avg Quality Ratio',
                value: getMetric(sm, [
                  'avgQualityRatio',
                  'averageQualityRatio',
                ]),
              },
              {
                label: 'Avg Breaking Strength Lbs',
                value: getMetric(sm, [
                  'avgBreakingStrengthLbs',
                  'averageBreakingStrengthLbs',
                  'avgBreakingStrLbs',
                ]),
              },
              {
                label: 'Breaking Strength CV Percent',
                value: getMetric(sm, [
                  'breakingStrengthCvPercent',
                  'breakingStrengthCVPercent',
                  'breakingStrCvPercent',
                ]),
              },
              {
                label: 'Breaking Strength Range',
                value: getMetric(sm, [
                  'breakingStrengthRange',
                  'breakingStrRange',
                ]),
              },
              {
                label: 'Minimum Quality Ratio Percent',
                value: getMetric(sm, [
                  'minimumQualityRatioPercent',
                  'minQualityRatioPercent',
                  'minQualityRatio',
                ]),
              },
              {
                label: 'Maximum Quality Ratio Percent',
                value: getMetric(sm, [
                  'maxmumQualityRatioPercent',
                  'maximumQualityRatioPercent',
                  'maxQualityRatioPercent',
                  'maxQualityRatio',
                ]),
              },
              {
                label: 'Avg TPI',
                value: getMetric(sm, [
                  'avgTpi',
                  'avgTPI',
                  'averageTpi',
                ]),
              },
              {
                label: 'TPI CV Percent',
                value: getMetric(sm, [
                  'tpiCvPercent',
                  'tpiCVPercent',
                  'tpiCv',
                ]),
              },
              {
                label: 'TPI Range',
                value: getMetric(sm, [
                  'tpiRange',
                ]),
              },
            ];
          };

          // --------------------------------------------------
          // GET QUALITY
          // --------------------------------------------------

          const getQuality = (item: any) => {
            const formData = item.formData || {};

            return String(
              formData.quality ||
              item.qualityName ||
              'Unassigned'
            ).trim().toUpperCase();
          };

          // --------------------------------------------------
          // RETURN REPORT
          // --------------------------------------------------

          return `

            <style>

              .form11-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form11-report *,
              .form11-report *::before,
              .form11-report *::after {
                box-sizing: border-box;
                color: #000;
              }

              /* HEADER */

              .form11-report .form11-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                width: 100%;
                margin: 0 0 6px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form11-report .form11-title {
                min-width: 0;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                overflow-wrap: anywhere;
              }

              .form11-report .form11-standard {
                min-width: 0;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                overflow-wrap: anywhere;
                padding-left: 8px;
              }

              /* DATE */

              .form11-report .form11-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: 0 0 6px;
              }

              .form11-report .form11-note {
                text-align: left;
                font-size: 9px;
                font-weight: bold;
                margin: 0 0 6px;
              }

              /* SHIFT */

              .form11-report .shift-section {
                width: 100%;
                margin-bottom: 8px;
              }

              .form11-report .shift-heading {
                font-size: 11px;
                font-weight: bold;
                margin: 5px 0 4px;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
                page-break-after: avoid;
                break-after: avoid;
              }

              /* SUMMARY TABLE */

              .form11-report .summary-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                margin: 0 0 6px;
                font-size: 8px;
              }

              .form11-report .summary-table th,
              .form11-report .summary-table td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
              }

              .form11-report .summary-table th {
                background: #f2f2f2;
                font-size: 8px;
                font-weight: 900;
                line-height: 1.15;
              }

              .form11-report .summary-table td {
                background: #fff;
                font-size: 8px;
                font-weight: 700;
                line-height: 1.15;
              }

              .form11-report .summary-table .quality-column {
                width: 9%;
                font-weight: 900;
              }

              .form11-report .summary-table .metric-column {
                width: 6%;
              }

              .form11-report .summary-table .result-column {
                width: 7%;
                font-weight: 900;
              }

              /* PRINT */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                html,
                body {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form11-report,
                .form11-report * {
                  color: #000 !important;
                  -webkit-text-fill-color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

                .form11-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                /* HEADER */

                .form11-report .form11-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form11-report .form11-title {
                  font-size: 11px !important;
                }

                .form11-report .form11-standard {
                  font-size: 8px !important;
                  padding-left: 8px !important;
                }

                /* DATE */

                .form11-report .form11-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  margin: 0 0 5px !important;
                }

                .form11-report .form11-note {
                  font-size: 8px !important;
                  margin: 0 0 5px !important;
                }

                /* SHIFT */

                .form11-report .shift-section {
                  margin-bottom: 6px !important;
                }

                .form11-report .shift-heading {
                  font-size: 10px !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                /* TABLE */

                .form11-report .summary-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin: 0 0 5px !important;
                  page-break-inside: auto !important;
                }

                .form11-report .summary-table th,
                .form11-report .summary-table td {
                  border: 1px solid #000 !important;
                  padding: 4px 2px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                }

                .form11-report .summary-table th {
                  background: #f2f2f2 !important;
                  font-size: 7px !important;
                  font-weight: 900 !important;
                  line-height: 1.1 !important;
                }

                .form11-report .summary-table td {
                  background: #fff !important;
                  font-size: 7.5px !important;
                  font-weight: 800 !important;
                  line-height: 1.1 !important;
                }

                .form11-report .summary-table .quality-column {
                  width: 9% !important;
                }

                .form11-report .summary-table .metric-column {
                  width: 6% !important;
                }

                .form11-report .summary-table .result-column {
                  width: 7% !important;
                }

                .form11-report .summary-table thead {
                  display: table-header-group !important;
                }

                .form11-report .summary-table tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

              }

            </style>

            <div class="form-section form11-report">

              <!-- HEADER -->

              <div class="form11-header">

                <h2 class="form11-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                ${
                  criteria
                    ? `
                      <div class="form11-standard">
                        Standard: Pass / Fail decision should be made by the SQC Head for each inspection
                      </div>
                    `
                    : ''
                }

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // GROUP RECORDS BY QUALITY

                    const qualityGroups = shiftRecords.reduce((acc, item) => {
                      const quality = getQuality(item);

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;
                    }, {} as Record<string, typeof records>);

                    return `

                      <div class="shift-section">

                        <table class="summary-table">

                          <thead>

                            <tr>

                              <th class="quality-column">
                                Quality
                              </th>

                              <th class="metric-column">
                                Avg Obs Count
                              </th>

                              <th class="metric-column">
                                Avg MR
                              </th>

                              <th class="metric-column">
                                Avg Converted Wt
                              </th>

                              <th class="metric-column">
                                Converted Wt Range
                              </th>

                              <th class="metric-column">
                                Converted Wt CV Percent
                              </th>

                              <th class="metric-column">
                                Avg Quality Ratio
                              </th>

                              <th class="metric-column">
                                Avg Breaking Strength Lbs
                              </th>

                              <th class="metric-column">
                                Breaking Strength CV Percent
                              </th>

                              <th class="metric-column">
                                Breaking Strength Range
                              </th>

                              <th class="metric-column">
                                Minimum Quality Ratio Percent
                              </th>

                              <th class="metric-column">
                                Maximum Quality Ratio Percent
                              </th>

                              <th class="metric-column">
                                Avg TPI
                              </th>

                              <th class="metric-column">
                                TPI CV Percent
                              </th>

                              <th class="metric-column">
                                TPI Range
                              </th>

                              <th class="result-column">
                                Result
                              </th>

                            </tr>

                          </thead>

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  return qualityRecords
                                    .map((item: any) => {

                                      const summaryMetrics =
                                        getSummaryMetrics(item);

                                      return `

                                        <tr>

                                          <td class="quality-column">
                                            ${formatValue(quality)}
                                          </td>

                                          ${
                                            summaryMetrics
                                              .map(metric => `
                                                <td>
                                                  ${formatValue(metric.value)}
                                                </td>
                                              `)
                                              .join('')
                                          }

                                          <td class="result-column">
                                            ${formatValue(item.result)}
                                          </td>

                                        </tr>

                                      `;

                                    })
                                    .join('');

                                })
                                .join('')
                            }

                          </tbody>

                        </table>

                      </div>

                    `;

                  }).join('')
              }

            </div>

          `;
        }
        // FORM-13: SHIFT-WISE REPORT
        if (formCode === 'FORM-13') {

          // --------------------------------------------------
          // FORM-13: BEAMING – NO. OF ENDS CHECKING
          // FORM-14 AVERAGE MR% AND RESULT INTEGRATED BY BEAM NO.
          // FORM-03 MATCHING REPORT STRUCTURE
          // A4 PORTRAIT PRINT LAYOUT
          // --------------------------------------------------

          const readingColumns = [
            { key: 'quality', label: 'Quality' },
            { key: 'beamNo', label: 'Beam No.' },
            { key: 'zone', label: 'Zone' },
            { key: 'standard', label: 'Std No. of Ends' },
            { key: 'observed', label: 'Obs No. of Ends' },
            { key: 'actiontaken', label: 'Action Taken' },
            { key: 'averageMR', label: 'AVG MR%' },
            { key: 'result', label: 'Result' },
          ];

          // --------------------------------------------------
          // SAFE VALUE FORMATTING
          // --------------------------------------------------

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // REPORT DATE
          // --------------------------------------------------

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // DISPLAY FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^Beaming\s*[–-]\s*/i, '')
            .trim();

          // --------------------------------------------------
          // GET FORM-14 RECORDS FROM groupedForms
          // --------------------------------------------------

          const form14Records = Object.entries(groupedForms)
            .filter(([code]) =>
              code.trim().toUpperCase() === 'FORM-14'
            )
            .flatMap(([, form14Items]) => form14Items);

          // --------------------------------------------------
          // SAFELY CONVERT VALUES TO NUMBERS
          // --------------------------------------------------

          const toNumber = (value: any): number | null => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return null;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : null;
          };

          // --------------------------------------------------
          // GET FORM-14 AVERAGE MR
          // --------------------------------------------------

          const getAverageMR = (form14Item: any): number | null => {
            const summaryMR = toNumber(
              form14Item?.summaryMetrics?.avgBeamMR
            );

            if (summaryMR !== null) {
              return summaryMR;
            }

            const readingRows = Array.isArray(form14Item?.readingRows)
              ? form14Item.readingRows
              : [];

            const values = readingRows
              .map((row: any) => toNumber(row?.averageMR))
              .filter((value: number | null): value is number =>
                value !== null
              );

            if (values.length === 0) {
              return null;
            }

            return (
              values.reduce((total, value) => total + value, 0) /
              values.length
            );
          };

          // --------------------------------------------------
          // MATCH FORM-13 BEAM NO. WITH FORM-14 MACHINE NO.
          // --------------------------------------------------

          const getMatchedForm14Record = (form13Item: any): any | null => {
            const beamNo = String(
              form13Item?.formData?.beamNo ?? ''
            ).trim();

            if (!beamNo) {
              return null;
            }

            const matchedRecord = form14Records.find((form14Item: any) => {
              const machineNo = String(
                form14Item?.machineNo ??
                form14Item?.formData?.machineNo ??
                ''
              ).trim();

              const sameMachine = machineNo === beamNo;

              const sameDate =
                !form13Item?.inspectionDate ||
                !form14Item?.inspectionDate ||
                form13Item.inspectionDate === form14Item.inspectionDate;

              const sameShift =
                !form13Item?.shiftId ||
                !form14Item?.shiftId ||
                form13Item.shiftId === form14Item.shiftId;

              return sameMachine && sameDate && sameShift;
            });

            return matchedRecord || null;
          };

          // --------------------------------------------------
          // GET MATCHED FORM-14 AVERAGE MR
          // --------------------------------------------------

          const getMatchedAverageMR = (form13Item: any): string => {
            const matchedRecord = getMatchedForm14Record(form13Item);

            if (!matchedRecord) {
              return '-';
            }

            const averageMR = getAverageMR(matchedRecord);

            return averageMR === null
              ? '-'
              : averageMR.toFixed(2);
          };

          // --------------------------------------------------
          // GET MATCHED FORM-14 RESULT
          // --------------------------------------------------

          const getMatchedForm14Result = (form13Item: any): string => {
            const matchedRecord = getMatchedForm14Record(form13Item);

            if (!matchedRecord) {
              return '-';
            }

            const result =
              matchedRecord?.result ??
              matchedRecord?.formData?.result ??
              '';

            return formatValue(result);
          };

          // --------------------------------------------------
          // GROUP FORM-13 RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // DISPLAY ONLY SHIFT A, SHIFT B ETC.
          // --------------------------------------------------

          const formatShiftName = (shiftId: string) => {
            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          // --------------------------------------------------
          // FORM-13 REPORT STRUCTURE
          // --------------------------------------------------

          return `
            <style>

              /* ==========================================
                FORM-13 REPORT
                FORM-03 MATCHING STRUCTURE
                A4 PORTRAIT
              ========================================== */

              .form13-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* FIRST FORM SECTION - PAGE BREAK FIX */

              .form-section.first-form-section {
                page-break-before: auto !important;
                break-before: auto !important;
              }

              /* HEADER */

              .form13-report .form13-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form13-report .form13-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form13-report .form13-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              /* DATE */

              .form13-report .form13-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
                color: #000;
              }

              /* SHIFT SECTION */

              .form13-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form13-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
              }

              /* MAIN TABLE */

              .form13-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 10px;
              }

              .form13-report thead {
                display: table-header-group;
              }

              .form13-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form13-report th,
              .form13-report td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.25;
                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                hyphens: auto;
              }

              .form13-report th {
                font-size: 9px;
                font-weight: 800;
                vertical-align: middle;
                text-align: center;
              }

              .form13-report td {
                font-size: 9px;
                font-weight: 600;
              }

              /* COLUMN WIDTHS - 8 COLUMNS */

              .form13-report th.quality-column,
              .form13-report td.quality-column {
                width: 13%;
                font-weight: bold;
              }

              .form13-report th.beam-column,
              .form13-report td.beam-column {
                width: 8%;
              }

              .form13-report th.zone-column,
              .form13-report td.zone-column {
                width: 7%;
              }

              .form13-report th.standard-column,
              .form13-report td.standard-column {
                width: 12%;
              }

              .form13-report th.observed-column,
              .form13-report td.observed-column {
                width: 12%;
              }

              .form13-report th.action-column,
              .form13-report td.action-column {
                width: 18%;
              }

              .form13-report th.mr-column,
              .form13-report td.mr-column {
                width: 10%;
                font-weight: bold;
              }

              .form13-report th.result-column,
              .form13-report td.result-column {
                width: 20%;
                font-weight: bold;
              }

              /* PRINT SETTINGS */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form13-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form13-report .form13-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form13-report .form13-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form13-report .form13-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form13-report .form13-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  font-weight: bold !important;
                  margin: -2px 0 5px !important;
                }

                .form13-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                }

                .form13-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                }

                .form13-report th,
                .form13-report td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  font-size: 8.5px !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  hyphens: auto !important;
                }

                .form13-report th {
                  font-size: 8.5px !important;
                  font-weight: 800 !important;
                }

                .form13-report td {
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form13-report .quality-column,
                .form13-report .mr-column,
                .form13-report .result-column {
                  font-weight: 800 !important;
                }

                .form13-report .shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form13-report .shift-heading {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form13-report,
                .form13-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
              }

            </style>

            <div class="form-section form13-report">

              <!-- HEADER -->

              <div class="form13-header">

                <h2 class="form13-title">
                  No. of Ends & MR% Checking at Beaming
                </h2>

                <div class="form13-standard">
                  Standard:
                  -4 &lt;= Difference No. of Ends &lt;= +4
                </div>

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    const shiftReadingRows = shiftRecords.flatMap(item => {

                      const readingRows = Array.isArray(item.readingRows)
                        ? item.readingRows
                        : [];

                      return readingRows.map((row: any) => ({
                        item,
                        row,
                      }));

                    });

                    return `
                      <div class="shift-section">

                        <table>

                          <thead>
                            <tr>
                              <th class="quality-column">Quality</th>
                              <th class="beam-column">Beam No.</th>
                              <th class="zone-column">Zone</th>
                              <th class="standard-column">Std No. of Ends</th>
                              <th class="observed-column">Obs No. of Ends</th>
                              <th class="action-column">Action Taken</th>
                              <th class="mr-column">AVG MR%</th>
                              <th class="result-column">Result</th>
                            </tr>
                          </thead>

                          <tbody>

                            ${
                              shiftReadingRows.map(({ item, row }) => {

                                const formData = item.formData || {};

                                return `
                                  <tr>

                                    <td class="quality-column">
                                      ${formatValue(
                                        String(item.qualityName ?? '')
                                          .replace(/^\s*\d+\s*-\s*/, '')
                                      )}
                                    </td>

                                    <td class="beam-column">
                                      ${formatValue(formData.beamNo)}
                                    </td>

                                    <td class="zone-column">
                                      ${formatValue(formData.zone)}
                                    </td>

                                    <td class="standard-column">
                                      ${formatValue(row?.standard)}
                                    </td>

                                    <td class="observed-column">
                                      ${formatValue(row?.observed)}
                                    </td>

                                    <td class="action-column">
                                      ${formatValue(row?.actiontaken)}
                                    </td>

                                    <td class="mr-column">
                                      ${formatValue(getMatchedAverageMR(item))}
                                    </td>

                                    <td class="result-column">
                                      ${getMatchedForm14Result(item)}
                                    </td>

                                  </tr>
                                `;

                              }).join('')
                            }

                          </tbody>

                        </table>

                      </div>
                    `;

                  }).join('')
              }

            </div>
          `;
        }
        // FORM-15: SHIFT-WISE REPORT
        if (formCode === 'FORM-15') {

          // --------------------------------------------------
          // FORM-15: Weaving Inspection Report
          // ONE TABLE PER SHIFT
          // ALL QUALITIES AS TABLE ROWS
          // A4 PORTRAIT PRINT LAYOUT
          // STRUCTURE AND TEXT STYLE MATCHED WITH FORM-03
          // --------------------------------------------------

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // Reading Columns - EXACT ORDER
          // --------------------------------------------------

          const readingColumns = [
            { key: 'quality', label: 'Quality' },
            { key: 'avgWidth', label: 'Avg Width (CM)' },
            { key: 'avgEndsPerDm', label: 'Avg Ends / DM' },
            { key: 'avgPicksPerDm', label: 'Avg Picks / DM' },
            { key: 'shortWidthPer', label: 'Short Width (%)' },
            { key: 'lessPicksPer', label: 'Less Picks (%)' },
            { key: 'status', label: 'Status' }
          ];

          // --------------------------------------------------
          // Helper Functions
          // --------------------------------------------------

          const cleanQualityText = (value: any) => {
            if (value === null || value === undefined || value === '') {
              return '-';
            }

            const lines = String(value)
              .split(/\r?\n/)
              .map(line =>
                line.replace(/^\s*\d+\s*[-.)]\s*/, '').trim()
              )
              .filter(Boolean);

            return escapeHtml(Array.from(new Set(lines)).join(' '));
          };

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(String(value));
          };

          // --------------------------------------------------
          // Shift Name Formatting
          // --------------------------------------------------

          const formatShiftName = (shiftName: any) => {

            let name = String(shiftName || 'Unassigned').trim();

            name = name.replace(/^Shift\s*[:\-]?\s*/i, '');

            name = name.replace(
              /\s*\(\s*\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s*\)\s*$/i,
              ''
            );

            name = name.replace(
              /\s+\d{1,2}:\d{2}\s*-\s*\d{1,2}:\d{2}\s*$/i,
              ''
            );

            return `Shift ${name}`;
          };

          // --------------------------------------------------
          // Group Records by Shift
          // --------------------------------------------------

          const shiftGroups = records.reduce((groups: any, item: any) => {

            const shiftKey =
              item.shiftName ||
              item.shiftId ||
              'Unassigned';

            if (!groups[shiftKey]) {
              groups[shiftKey] = [];
            }

            groups[shiftKey].push(item);

            return groups;

          }, {});

          // --------------------------------------------------
          // Generate Shift Sections
          // --------------------------------------------------

          const shiftSections = Object.entries(shiftGroups)
            .map(([shiftName, shiftRecords]: [string, any]) => {

              // --------------------------------------------------
              // Collect All Reading Rows for This Shift
              // --------------------------------------------------

              const allReadingRows = shiftRecords.flatMap((item: any) => {

                const data = item.formData || {};

                const readingRows =
                  Array.isArray(item.readingRows)
                    ? item.readingRows
                    : Array.isArray(data.readingRows)
                      ? data.readingRows
                      : Array.isArray(data.readings)
                        ? data.readings
                        : [];

                const recordQuality =
                  item.qualityName ||
                  data.qualityName ||
                  data.quality ||
                  '-';

                return readingRows.map((reading: any) => ({
                  ...reading,
                  quality:
                    reading.qualityName ||
                    reading.quality ||
                    recordQuality
                }));

              });

              // --------------------------------------------------
              // Reading Table Rows
              // --------------------------------------------------

              const readingTableRows = allReadingRows.length
                ? allReadingRows.map((reading: any) => `
                    <tr>

                      ${readingColumns.map(column => `
                        <td class="${column.key}-column ${
                          column.key === 'status' ? 'status-column' : ''
                        }">

                          ${
                            column.key === 'quality'
                              ? cleanQualityText(reading.quality)
                              : formatValue(reading[column.key])
                          }

                        </td>
                      `).join('')}

                    </tr>
                  `).join('')
                : `
                    <tr>
                      <td colspan="${readingColumns.length}" class="no-data">
                        No reading records available
                      </td>
                    </tr>
                  `;

              // --------------------------------------------------
              // Collect Remarks
              // --------------------------------------------------

              const remarksSections = shiftRecords.flatMap((item: any) => {

                const data = item.formData || {};

                return [
                  {
                    label: 'Remarks',
                    value: data.remarks ?? item.remarks
                  },
                  {
                    label: 'Correction Remarks',
                    value: data.correctionRemarks ?? item.correctionRemarks
                  },
                  {
                    label: 'Approval Remarks',
                    value: data.approvalRemarks ?? item.approvalRemarks
                  }
                ];

              });

              // Remove duplicate remarks
              const uniqueRemarks = Array.from(
                new Map(
                  remarksSections
                    .filter(remark =>
                      remark.value !== null &&
                      remark.value !== undefined &&
                      String(remark.value).trim() !== ''
                    )
                    .map(remark => [
                      `${remark.label}-${String(remark.value).trim()}`,
                      remark
                    ])
                ).values()
              );

              const remarksHtml = uniqueRemarks
                .map(remark => `
                  <div class="remark-row">

                    <div class="remark-label">
                      ${remark.label}
                    </div>

                    <div class="remark-value">
                      ${formatValue(remark.value)}
                    </div>

                  </div>
                `)
                .join('');

              // --------------------------------------------------
              // Shift Section
              // --------------------------------------------------

              return `
                <div class="shift-section">

                  <table class="reading-table">

                    <thead>
                      <tr>
                        ${readingColumns.map(column => `
                          <th class="${column.key}-column ${
                            column.key === 'status' ? 'status-column' : ''
                          }">
                            ${column.label}
                          </th>
                        `).join('')}
                      </tr>
                    </thead>

                    <tbody>
                      ${readingTableRows}
                    </tbody>

                  </table>

                  ${remarksHtml ? `
                    <div class="remarks-container">
                      ${remarksHtml}
                    </div>
                  ` : ''}

                </div>
              `;

            })
            .join('');

          // --------------------------------------------------
          // Final Report HTML
          // --------------------------------------------------

          return `

            <style>

              /* ==========================================
                FORM-15 REPORT
                RESPONSIVE A4 PORTRAIT
                FORM-03 MATCHING STYLE
              ========================================== */

              .form15-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form15-report * {
                box-sizing: border-box;
              }

              /* HEADER */

              .form15-report .form15-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form15-report .form15-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form15-report .form15-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              /* DATE */

              .form15-report .form15-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
                color: #000;
              }

              /* SHIFT SECTION */

              .form15-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form15-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
                color: #000;
              }

              /* ==========================================
                MAIN READING TABLE
                7 COLUMNS
              ========================================== */

              .form15-report .reading-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 10px;
                margin-bottom: 5px;
              }

              .form15-report .reading-table thead {
                display: table-header-group;
              }

              .form15-report .reading-table tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form15-report .reading-table th,
              .form15-report .reading-table td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.25;

                /* Responsive text wrapping */
                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                hyphens: auto;
              }

              .form15-report .reading-table th {
                font-size: 9px;
                font-weight: 800;
                vertical-align: middle;
                text-align: center;
              }

              .form15-report .reading-table td {
                font-size: 9px;
                font-weight: 600;
              }

              /* ==========================================
                COLUMN WIDTHS - 7 COLUMNS
                TOTAL = 100%
              ========================================== */

              .form15-report th.quality-column,
              .form15-report td.quality-column {
                width: 22%;
                font-weight: bold;
              }

              .form15-report th.avgWidth-column,
              .form15-report td.avgWidth-column {
                width: 14%;
              }

              .form15-report th.avgEndsPerDm-column,
              .form15-report td.avgEndsPerDm-column {
                width: 14%;
              }

              .form15-report th.avgPicksPerDm-column,
              .form15-report td.avgPicksPerDm-column {
                width: 14%;
              }

              .form15-report th.shortWidthPer-column,
              .form15-report td.shortWidthPer-column {
                width: 12%;
              }

              .form15-report th.lessPicksPer-column,
              .form15-report td.lessPicksPer-column {
                width: 12%;
              }

              .form15-report th.status-column,
              .form15-report td.status-column {
                width: 12%;
                font-weight: bold;
              }

              /* NO DATA */

              .form15-report .no-data {
                padding: 7px;
                font-size: 9px;
                font-style: italic;
                font-weight: normal;
              }

              /* ==========================================
                REMARKS
              ========================================== */

              .form15-report .remarks-container {
                width: 100%;
                border: 1px solid #000;
                margin-top: 5px;
              }

              .form15-report .remark-row {
                display: grid;
                grid-template-columns: 130px minmax(0, 1fr);
                width: 100%;
                border-bottom: 1px solid #000;
                min-height: 20px;
              }

              .form15-report .remark-row:last-child {
                border-bottom: none;
              }

              .form15-report .remark-label,
              .form15-report .remark-value {
                padding: 4px 6px;
                font-size: 9px;
                line-height: 1.3;
                overflow-wrap: anywhere;
                word-break: normal;
              }

              .form15-report .remark-label {
                font-weight: bold;
                border-right: 1px solid #000;
                background: #f2f2f2;
              }

              .form15-report .remark-value {
                white-space: pre-wrap;
                font-weight: 600;
              }

              /* ==========================================
                PRINT SETTINGS
              ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form15-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form15-report .form15-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form15-report .form15-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form15-report .form15-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form15-report .form15-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  font-weight: bold !important;
                  margin: -2px 0 5px !important;
                }

                .form15-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                }

                .form15-report .reading-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                }

                .form15-report .reading-table th,
                .form15-report .reading-table td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  font-size: 8.5px !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                  vertical-align: middle !important;
                  text-align: center !important;
                  box-sizing: border-box !important;

                  /* Ensure headings wrap in print */
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  hyphens: auto !important;
                }

                .form15-report .reading-table th {
                  font-size: 8.5px !important;
                  font-weight: 800 !important;
                }

                .form15-report .reading-table td {
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form15-report .quality-column,
                .form15-report .status-column {
                  font-weight: 800 !important;
                }

                .form15-report .no-data {
                  font-size: 9px !important;
                  font-style: italic !important;
                }

                .form15-report .remarks-container {
                  border: 1px solid #000 !important;
                  margin-top: 5px !important;
                }

                .form15-report .remark-row {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form15-report .remark-label,
                .form15-report .remark-value {
                  font-size: 9px !important;
                  padding: 4px 5px !important;
                }

                .form15-report .shift-section {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form15-report .shift-heading {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form15-report,
                .form15-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form15-report">

              <!-- HEADER -->

              <div class="form15-header">

                <h2 class="form15-title">
                  ${formatValue(
                    `${String(formTitle || '').replace(/^Weaving\s*[–—-]\s*/i, '')}`
                  )}
                </h2>

                <div class="form15-standard">
                  Pass / Fail decision should be made by the SQC Head for each inspection
                </div>

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${shiftSections}

            </div>

          `;
        }
        // FORM-17: SHIFT-WISE REPORT
        if (formCode === 'FORM-17') {

          // --------------------------------------------------
          // FORM-17: CALENDER - FABRIC INSPECTION REPORT
          // FORM-03 MATCHING REPORT STRUCTURE
          // A4 PORTRAIT PRINT LAYOUT
          // --------------------------------------------------

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // REPORT DATE
          // --------------------------------------------------

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = formTitle
            .replace(/^Calender\s*[–-]\s*/i, '')
            .trim();

          // --------------------------------------------------
          // CLEAN QUALITY NAME
          // --------------------------------------------------

          const getQualityDisplay = (value: any) => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return String(value)
              .replace(/^\s*\d+\s*[-–]\s*/, '')
              .trim();
          };

          // --------------------------------------------------
          // FORMAT SHIFT NAME
          // --------------------------------------------------

          const formatShiftName = (shiftId: any) => {

            return String(shiftId || 'Unassigned')
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();

          };

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // GET SUMMARY METRIC
          // --------------------------------------------------

          const getMetric = (metrics: any, keys: string[]) => {

            for (const key of keys) {

              const value = metrics?.[key];

              if (
                value !== undefined &&
                value !== null &&
                value !== ''
              ) {
                return value;
              }

            }

            return '';

          };

          // --------------------------------------------------
          // FORM-17 REPORT COLUMNS
          // --------------------------------------------------

          const reportColumns = [
            {
              key: 'quality',
              label: 'Quality',
            },
            {
              key: 'majorFault100m',
              label: 'Major Fault/100m',
            },
            {
              key: 'minorFault100m',
              label: 'Minor Fault/100m',
            },
            {
              key: 'totalFault100m',
              label: 'Total Fault/100m',
            },
            {
              key: 'result',
              label: 'Result',
            },
          ];

          // --------------------------------------------------
          // GET REPORT ROW DATA
          // --------------------------------------------------

          const getReportRow = (item: any) => {

            const sm = item.summaryMetrics || {};

            return {
              quality: getQualityDisplay(item.qualityName),

              majorFault100m: getMetric(sm, [
                'totalMajorFault100m',
              ]),

              minorFault100m: getMetric(sm, [
                'totalMinorFault100m',
              ]),

              totalFault100m: getMetric(sm, [
                'totalFault100m',
              ]),

              result: item.result,
            };

          };

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `

            <style>

              /* ==============================================
                FORM-17 REPORT
              ============================================== */

              .form17-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form17-report *,
              .form17-report *::before,
              .form17-report *::after {
                box-sizing: border-box;
                color: #000;
              }

              /* ==============================================
                HEADER - FORM-03 MATCHING
              ============================================== */

              .form17-report .form17-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form17-report .form17-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form17-report .form17-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              .form17-report .form17-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
                color: #000;
              }

              /* ==============================================
                SHIFT SECTION
              ============================================== */

              .form17-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
              }

              .form17-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
                line-height: 1.2;
              }

              /* ==============================================
                REPORT TABLE
              ============================================== */

              .form17-report .report-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                margin: 0;
                font-size: 10px;
              }

              .form17-report .report-table thead {
                display: table-header-group;
              }

              .form17-report .report-table tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form17-report .report-table th,
              .form17-report .report-table td {
                border: 1px solid #000;
                padding: 6px 4px;
                text-align: center;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                color: #000;
                line-height: 1.2;
              }

              .form17-report .report-table th {
                background: #f2f2f2;
                font-size: 10px;
                font-weight: 900;
                line-height: 1.2;
              }

              .form17-report .report-table td {
                background: #fff;
                font-size: 10px;
                font-weight: 600;
              }

              .form17-report .report-table td:first-child {
                font-weight: 700;
              }

              /* ==============================================
                PRINT SETTINGS
              ============================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                html,
                body {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form17-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form17-report,
                .form17-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

                /* HEADER - FORM-03 PRINT STYLE */

                .form17-report .form17-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form17-report .form17-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form17-report .form17-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form17-report .form17-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  font-weight: bold !important;
                  margin: -2px 0 5px !important;
                }

                /* SHIFT */

                .form17-report .shift-section {
                  margin-bottom: 6px !important;
                }

                .form17-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  background: #f2f2f2 !important;
                }

                /* REPORT TABLE */

                .form17-report .report-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin: 0 !important;
                  font-size: 9px !important;
                }

                .form17-report .report-table th,
                .form17-report .report-table td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  line-height: 1.15 !important;
                  color: #000 !important;
                  box-sizing: border-box !important;
                }

                .form17-report .report-table th {
                  background: #f2f2f2 !important;
                  font-size: 9px !important;
                  font-weight: 900 !important;
                }

                .form17-report .report-table td {
                  background: #fff !important;
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form17-report .report-table td:first-child {
                  font-weight: 700 !important;
                }

                .form17-report .report-table thead {
                  display: table-header-group !important;
                }

                .form17-report .report-table tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

              }

            </style>


            <div class="form-section form17-report">

              <!-- ==========================================
                  HEADER
              ========================================== -->

              <div class="form17-header">

                <h2 class="form17-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                <div class="form17-standard">
                  Quality Inspection Report
                </div>

              </div>

            
              <!-- ==========================================
                  SHIFT-WISE REPORT
              ========================================== -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <table class="report-table">

                        <thead>

                          <tr>

                            ${
                              reportColumns
                                .map(column => `

                                  <th>
                                    ${escapeHtml(column.label)}
                                  </th>

                                `)
                                .join('')
                            }

                          </tr>

                        </thead>

                        <tbody>

                          ${
                            shiftRecords.length > 0

                              ? shiftRecords
                                  .map((item: any) => {

                                    const row = getReportRow(item);

                                    return `

                                      <tr>

                                        <td>
                                          ${formatValue(row.quality)}
                                        </td>

                                        <td>
                                          ${formatValue(row.majorFault100m)}
                                        </td>

                                        <td>
                                          ${formatValue(row.minorFault100m)}
                                        </td>

                                        <td>
                                          ${formatValue(row.totalFault100m)}
                                        </td>

                                        <td>
                                          ${formatValue(row.result)}
                                        </td>

                                      </tr>

                                    `;

                                  })
                                  .join('')

                              : `

                                <tr>
                                  <td colspan="5">
                                    No inspection records available
                                  </td>
                                </tr>

                              `
                          }

                        </tbody>

                      </table>

                    </div>

                  `)
                  .join('')
              }

            </div>

          `;
        }
        // FORM-18: SHIFT-WISE REPORT
        if (formCode === 'FORM-18') {

          // --------------------------------------------------
          // FORM-18: LAPPING INSPECTION REPORT
          // FORM-03 MATCHING REPORT STRUCTURE
          // A4 PORTRAIT PRINT LAYOUT
          // --------------------------------------------------

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // SAFE VALUE FORMAT
          // --------------------------------------------------

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // CLEAN QUALITY TEXT
          // --------------------------------------------------

          const cleanQualityText = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            const qualityText = String(value);

            const uniqueQualityLines = Array.from(
              new Set(
                qualityText
                  .split(/\r?\n/)
                  .map(line =>
                    line
                      .replace(/^\s*\d+\s*-\s*/, '')
                      .trim()
                  )
                  .filter(line => line !== '')
              )
            );

            return escapeHtml(uniqueQualityLines.join(' '));
          };

          // --------------------------------------------------
          // FORMAT SHIFT NAME
          // --------------------------------------------------

          const formatShiftName = (shiftId: string) => {
            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          // --------------------------------------------------
          // CALCULATE AVERAGE MOISTURE
          // Average of readingRows[].avgMois
          // --------------------------------------------------

          const calculateAverageMoisture = (item: any) => {
            const readingRows = item.readingRows || [];

            const moistureValues = readingRows
              .map((row: any) => Number(row.avgMois))
              .filter((value: number) =>
                Number.isFinite(value)
              );

            if (moistureValues.length === 0) {
              return '-';
            }

            const total = moistureValues.reduce(
              (sum: number, value: number) => sum + value,
              0
            );

            return (total / moistureValues.length).toFixed(2);
          };

          // --------------------------------------------------
          // GET SUMMARY VALUES
          // --------------------------------------------------

          const getSummaryValue = (
            item: any,
            key: string
          ) => {
            const summary = item.summaryMetrics || {};

            switch (key) {
              case 'avgObservedLength':
                return summary.avgObservedLength ??
                  item.avgObservedLength ??
                  '';

              case 'avgObservedHYlt':
                return summary.avgObservedHYlt ??
                  item.avgObservedHYlt ??
                  '';

              case 'avgConvertedHYlt':
                return summary.avgConvertedHYlt ??
                  item.avgConvertedHYlt ??
                  '';

              default:
                return '';
            }
          };

          // --------------------------------------------------
          // FORM TITLE
          // Remove department prefix like Lapping –
          // --------------------------------------------------

          const displayFormTitle = String(formTitle || '')
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '')
            .trim();

          // --------------------------------------------------
          // STANDARD TEXT
          // Use the standard configured for FORM-18
          // --------------------------------------------------

          const standardText =
            formCriteria?.[formCode]?.sourceStandardText ||
            firstRecord?.sourceStandardText ||
            firstRecord?.formData?.sourceStandardText ||
            '';

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `

            <style>

              /* ==========================================
                FORM-18 REPORT
                FORM-03 MATCHING STYLE
                A4 PORTRAIT
              ========================================== */

              .form18-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* HEADER */

              .form18-report .form18-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 7px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form18-report .form18-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: 900;
                text-align: center;
                margin: 0;
                padding: 0;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form18-report .form18-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                overflow-wrap: anywhere;
                margin: 0;
                padding: 0 0 0 8px;
                color: #000;
              }

              /* DATE */

              .form18-report .form18-date {
                text-align: right;
                font-size: 10px;
                font-weight: bold;
                margin: 0 0 6px;
                color: #000;
              }

              .form18-report .decision-note {
                text-align: center;
                font-size: 9px;
                font-weight: bold;
                margin: 0 0 6px;
              }

              /* SHIFT SECTION */

              .form18-report .shift-section {
                width: 100%;
                margin-bottom: 9px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form18-report .shift-heading {
                font-size: 11px;
                font-weight: 900;
                margin: 5px 0 4px;
                padding: 4px 6px;
                border: 1px solid #000;
                background: #f2f2f2;
              }

              /* SUMMARY TABLE */

              .form18-report .summary-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 9px;
                margin-bottom: 7px;
              }

              .form18-report .summary-table th,
              .form18-report .summary-table td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
              }

              .form18-report .summary-table th {
                font-size: 8.5px;
                font-weight: 900;
                line-height: 1.2;
                background: #eee;
              }

              .form18-report .summary-table td {
                font-size: 9px;
                font-weight: 700;
                line-height: 1.2;
              }

              .form18-report .summary-table th:nth-child(1),
              .form18-report .summary-table td:nth-child(1) {
                width: 19%;
              }

              .form18-report .summary-table th:nth-child(2),
              .form18-report .summary-table td:nth-child(2) {
                width: 12%;
              }

              .form18-report .summary-table th:nth-child(3),
              .form18-report .summary-table td:nth-child(3) {
                width: 15%;
              }

              .form18-report .summary-table th:nth-child(4),
              .form18-report .summary-table td:nth-child(4) {
                width: 14%;
              }

              .form18-report .summary-table th:nth-child(5),
              .form18-report .summary-table td:nth-child(5) {
                width: 14%;
              }

              .form18-report .summary-table th:nth-child(6),
              .form18-report .summary-table td:nth-child(6) {
                width: 10%;
              }

              .form18-report .summary-table th:nth-child(7),
              .form18-report .summary-table td:nth-child(7) {
                width: 16%;
              }

              /* RESULT */

              .form18-report .result-cell {
                font-weight: 900;
              }

              /* REMARKS */

              .form18-report .remarks-cell {
                text-align: left !important;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              /* PRINT SETTINGS */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 8mm;
                }

                .form18-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                  color: #000 !important;
                }

                .form18-report .form18-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                  box-sizing: border-box !important;
                }

                .form18-report .form18-title {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  text-align: center !important;
                }

                .form18-report .form18-standard {
                  font-size: 8px !important;
                  font-weight: 900 !important;
                  text-align: center !important;
                }

                .form18-report .form18-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  margin: 0 0 5px !important;
                }

                .form18-report .decision-note {
                  font-size: 8px !important;
                  font-weight: 900 !important;
                  margin-bottom: 5px !important;
                }

                .form18-report .shift-heading {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  border: 1px solid #000 !important;
                  background: #eee !important;
                  -webkit-print-color-adjust: exact;
                  print-color-adjust: exact;
                }

                .form18-report .summary-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin-bottom: 6px !important;
                  page-break-inside: auto !important;
                }

                .form18-report .summary-table th,
                .form18-report .summary-table td {
                  border: 1px solid #000 !important;
                  padding: 4px 2px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  color: #000 !important;
                }

                .form18-report .summary-table th {
                  font-size: 8px !important;
                  font-weight: 900 !important;
                  line-height: 1.15 !important;
                  background: #eee !important;
                  -webkit-print-color-adjust: exact;
                  print-color-adjust: exact;
                }

                .form18-report .summary-table td {
                  font-size: 8px !important;
                  font-weight: 700 !important;
                  line-height: 1.15 !important;
                }

                .form18-report .summary-table tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form18-report .result-cell {
                  font-weight: 900 !important;
                }

                .form18-report .remarks-cell {
                  text-align: left !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form18-report,
                .form18-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form18-report">

              <!-- HEADER -->

              <div class="form18-header">

                <h2 class="form18-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                <div class="form18-standard">
                  Standard: Pass / Fail decision should be made by the SQC Head for each inspection
                </div>

              </div>


              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <table class="summary-table">

                        <thead>
                          <tr>
                            <th>Quality</th>
                            <th>Avg Moisture</th>
                            <th>Avg Observed Length (M)</th>
                            <th>Avg Observed HY/LT</th>
                            <th>Avg Converted HY/LT</th>
                            <th>Result</th>
                            <th>Remarks</th>
                          </tr>
                        </thead>

                        <tbody>

                          ${
                            shiftRecords
                              .map((item: any) => {

                                const remarks = [
                                  item.remarks,
                                  item.correctionRemarks
                                    ? `Correction: ${item.correctionRemarks}`
                                    : '',
                                  item.approvalRemarks
                                    ? `Approval: ${item.approvalRemarks}`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' | ');

                                return `
                                  <tr>

                                    <td>
                                      ${cleanQualityText(item.qualityName)}
                                    </td>

                                    <td>
                                      ${formatValue(calculateAverageMoisture(item))}
                                    </td>

                                    <td>
                                      ${formatValue(
                                        getSummaryValue(item, 'avgObservedLength')
                                      )}
                                    </td>

                                    <td>
                                      ${formatValue(
                                        getSummaryValue(item, 'avgObservedHYlt')
                                      )}
                                    </td>

                                    <td>
                                      ${formatValue(
                                        getSummaryValue(item, 'avgConvertedHYlt')
                                      )}
                                    </td>

                                    <td class="result-cell">
                                      ${formatValue(item.result)}
                                    </td>

                                    <td class="remarks-cell">
                                      ${formatValue(remarks)}
                                    </td>

                                  </tr>
                                `;
                              })
                              .join('')
                          }

                        </tbody>

                      </table>

                    </div>

                  `)
                  .join('')
              }

            </div>

          `;
        }
        // FORM-20: SHIFT-WISE REPORT
        if (formCode === 'FORM-20') {

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // ==========================================
          // FORM-20
          // CUTTING LENGTH CHECKING AT CUTTING MACHINE
          // A4 PORTRAIT REPORT
          // ==========================================

          // NORMALIZE KEYS
          const normalizeKey = (key: string) =>
            String(key)
              .replace(/[^a-zA-Z0-9]/g, '')
              .toLowerCase();

          // SAFE VALUE FORMAT
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // CLEAN QUALITY TEXT
          const cleanQualityText = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            const qualityText = String(value);

            const uniqueQualityLines = Array.from(
              new Set(
                qualityText
                  .split(/\r?\n/)
                  .map(line =>
                    line
                      .replace(/^\s*\d+\s*-\s*/, '')
                      .trim()
                  )
                  .filter(line => line !== '')
              )
            );

            return escapeHtml(uniqueQualityLines.join(' '));
          };

          // GET VALUE BY POSSIBLE FIELD NAMES
          const getFieldValue = (
            source: any,
            possibleKeys: string[]
          ) => {
            if (
              !source ||
              typeof source !== 'object'
            ) {
              return '';
            }

            const actualKey = Object.keys(source).find(key =>
              possibleKeys.some(
                possibleKey =>
                  normalizeKey(key) === normalizeKey(possibleKey)
              )
            );

            return actualKey
              ? source[actualKey] ?? ''
              : '';
          };

          // GET STANDARD PLACE
          const getStandardPlace = (formData: any) => {
            return getFieldValue(formData, [
              'place',
              'standardPlace',
              'standard_place'
            ]);
          };

          // GET MACHINE NUMBER
          const getMachineNo = (item: any) => {
            return (
              getFieldValue(item.formData, [
                'machineNo',
                'machineNumber',
                'machine'
              ]) ||
              getFieldValue(item, [
                'machineNo',
                'machineNumber'
              ])
            );
          };

          // GET STANDARD CUTTING LENGTH
          const getStandardCuttingLength = (item: any) => {
            const summary = item.summaryMetrics || {};
            const formData = item.formData || {};

            return (
              getFieldValue(summary, [
                'standardCuttingLengthInch',
                'standardCuttingLength',
                'standardCutLength',
                'standardCutLengthInch'
              ]) ||
              getFieldValue(formData, [
                'standardCuttingLengthInch',
                'standardCuttingLength',
                'standardCutLength',
                'standardCutLengthInch'
              ])
            );
          };

          // GET SPECIFIED BAG LENGTH
          const getSpecifiedBagLength = (item: any) => {
            const summary = item.summaryMetrics || {};
            const formData = item.formData || {};

            return (
              getFieldValue(summary, [
                'specifiedBagLengthCm',
                'specifiedBagLength',
                'bagLengthCm'
              ]) ||
              getFieldValue(formData, [
                'specifiedBagLengthCm',
                'specifiedBagLength',
                'bagLengthCm'
              ])
            );
          };

          // GET AVERAGE OBSERVED LENGTH
          const getAverageObservedLength = (item: any) => {
            const summary = item.summaryMetrics || {};

            return getFieldValue(summary, [
              'averageObservedLengthInch',
              'averageObservedLength',
              'avgObservedLength',
              'averageCutLength'
            ]);
          };

          // GET OBSERVED CUT LENGTH RANGE
          const getObservedCutLengthRange = (item: any) => {
            const summary = item.summaryMetrics || {};

            const summaryValue = getFieldValue(summary, [
              'observedCutLengthRange',
              'cutLengthRange',
              'observedLengthRange'
            ]);

            if (
              summaryValue !== null &&
              summaryValue !== undefined &&
              summaryValue !== ''
            ) {
              return summaryValue;
            }

            // FALLBACK: CALCULATE RANGE FROM READING ROWS
            const readingRows = item.readingRows || [];

            const values = readingRows
              .map((row: any) =>
                getFieldValue(row, [
                  'observedCutLengthCm',
                  'observedCutLength',
                  'cutLength',
                  'cutLengthCm'
                ])
              )
              .map((value: any) => Number(value))
              .filter((value: number) => Number.isFinite(value));

            if (values.length === 0) {
              return '';
            }

            const minimum = Math.min(...values);
            const maximum = Math.max(...values);

            return minimum === maximum
              ? String(minimum)
              : `${minimum} - ${maximum}`;
          };

          // GROUP RECORDS BY SHIFT
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // FORM TITLE
          const displayFormTitle = String(formTitle || '')
            .replace(/^Cutting\s*[–—-]\s*/i, '')
            .trim();

          // FORMAT SHIFT NAME
          const formatShiftName = (shiftId: string) => {
            return String(shiftId)
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();
          };

          // ==========================================
          // REPORT HTML
          // ==========================================

          return `

            <style>

              /* ==========================================
                FORM-20 REPORT
                RESPONSIVE A4 PORTRAIT
              ========================================== */

              .form20-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                margin: 0;
                padding: 0;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              /* HEADER */

              .form20-report .form20-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form20-report .form20-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: 900;
                text-align: center;
                margin: 0;
                padding: 0;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form20-report .form20-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                margin: 0;
                padding: 0 0 0 8px;
                color: #000;
              }

              /* DATE */

              .form20-report .form20-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
                color: #000;
              }

              /* CRITERIA */

              .form20-report .form20-criteria {
                text-align: center;
                font-size: 10px;
                font-weight: 800;
                line-height: 1.4;
                margin: 5px 0 9px;
                color: #000;
              }

              /* SHIFT SECTION */

              .form20-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
                box-sizing: border-box;
                page-break-inside: auto;
                break-inside: auto;
              }

              /* SHIFT HEADING */

              .form20-report .shift-heading {
                font-size: 12px;
                font-weight: 900;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
                color: #000;
              }

              /* MAIN TABLE */

              .form20-report .report-table {
                width: 100%;
                max-width: 100%;
                table-layout: fixed;
                border-collapse: collapse;
                border-spacing: 0;
                font-size: 10px;
                box-sizing: border-box;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form20-report .report-table thead {
                display: table-header-group;
              }

              .form20-report .report-table tbody {
                display: table-row-group;
              }

              .form20-report .report-table tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form20-report .report-table th,
              .form20-report .report-table td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                line-height: 1.25;
                box-sizing: border-box;
                color: #000;
              }

              /* TABLE HEADER */

              .form20-report .report-table th {
                font-size: 10px;
                font-weight: 900;
                background: #fff;
              }

              /* TABLE DATA */

              .form20-report .report-table td {
                font-size: 9px;
                font-weight: 600;
              }

              /* QUALITY COLUMN */

              .form20-report .quality-column {
                font-weight: 900 !important;
              }

              /* RESULT COLUMN */

              .form20-report .result-column {
                font-weight: 900 !important;
              }

              /* COLUMN WIDTHS - 8 COLUMNS */

              .form20-report .report-table th:nth-child(1),
              .form20-report .report-table td:nth-child(1) {
                width: 13%;
              }

              .form20-report .report-table th:nth-child(2),
              .form20-report .report-table td:nth-child(2) {
                width: 8%;
              }

              .form20-report .report-table th:nth-child(3),
              .form20-report .report-table td:nth-child(3) {
                width: 9%;
              }

              .form20-report .report-table th:nth-child(4),
              .form20-report .report-table td:nth-child(4) {
                width: 13%;
              }

              .form20-report .report-table th:nth-child(5),
              .form20-report .report-table td:nth-child(5) {
                width: 14%;
              }

              .form20-report .report-table th:nth-child(6),
              .form20-report .report-table td:nth-child(6) {
                width: 14%;
              }

              .form20-report .report-table th:nth-child(7),
              .form20-report .report-table td:nth-child(7) {
                width: 19%;
              }

              .form20-report .report-table th:nth-child(8),
              .form20-report .report-table td:nth-child(8) {
                width: 10%;
              }

              /* ==========================================
                PRINT SETTINGS - A4 PORTRAIT
              ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                html,
                body {
                  width: 210mm !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form20-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  color: #000 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form20-report .form20-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form20-report .form20-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form20-report .form20-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form20-report .form20-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  font-weight: bold !important;
                  margin: -2px 0 5px !important;
                }

                .form20-report .form20-criteria {
                  font-size: 9px !important;
                  margin: 4px 0 7px !important;
                }

                .form20-report .shift-section {
                  width: 100% !important;
                  margin-bottom: 8px !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form20-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form20-report .report-table {
                  width: 100% !important;
                  max-width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  border-spacing: 0 !important;
                  font-size: 9px !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form20-report .report-table thead {
                  display: table-header-group !important;
                }

                .form20-report .report-table tbody {
                  display: table-row-group !important;
                }

                .form20-report .report-table tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form20-report .report-table th,
                .form20-report .report-table td {
                  border: 1px solid #000 !important;
                  padding: 5px 2px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  line-height: 1.2 !important;
                  box-sizing: border-box !important;
                  color: #000 !important;
                }

                .form20-report .report-table th {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  background: #fff !important;
                }

                .form20-report .report-table td {
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form20-report .quality-column,
                .form20-report .result-column {
                  font-weight: 900 !important;
                }

                .form20-report,
                .form20-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form20-report">

              <!-- HEADER -->

              <div class="form20-header">

                <h2 class="form20-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                <div class="form20-standard">
                  Pass / Fail should be determined based on whether
                  the Observed Cut Length is within ±0.5 inch of
                  the Standard Cut Length.
                </div>

              </div>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <!-- MAIN TABLE -->

                      <table class="report-table">

                        <thead>
                          <tr>

                            <th class="quality-column">
                              Quality
                            </th>

                            <th>
                              Place
                            </th>

                            <th>
                              Machine No
                            </th>

                            <th>
                              Standard Cutting Length
                            </th>

                            <th>
                              Specified Bag Length (cm)
                            </th>

                            <th>
                              Average Observed Length
                            </th>

                            <th>
                              Observed Cut Length Range
                            </th>

                            <th class="result-column">
                              Result
                            </th>

                          </tr>
                        </thead>

                        <tbody>

                          ${
                            shiftRecords.map((item: any) => {

                              const standardPlace =
                                getStandardPlace(item.formData);

                              return `

                                <tr>

                                  <td class="quality-column">
                                    ${cleanQualityText(
                                      item.qualityName || item.formData?.quality
                                    )}
                                  </td>

                                  <td>
                                    ${formatValue(standardPlace)}
                                  </td>

                                  <td>
                                    ${formatValue(getMachineNo(item))}
                                  </td>

                                  <td>
                                    ${formatValue(
                                      getStandardCuttingLength(item)
                                    )}
                                  </td>

                                  <td>
                                    ${formatValue(
                                      getSpecifiedBagLength(item)
                                    )}
                                  </td>

                                  <td>
                                    ${formatValue(
                                      getAverageObservedLength(item)
                                    )}
                                  </td>

                                  <td>
                                    ${formatValue(
                                      getObservedCutLengthRange(item)
                                    )}
                                  </td>

                                  <td class="result-column">
                                    ${formatValue(item.result)}
                                  </td>

                                </tr>

                              `;
                            }).join('')
                          }

                          ${
                            shiftRecords.length === 0
                              ? `
                                <tr>
                                  <td colspan="8">
                                    No inspection records available
                                  </td>
                                </tr>
                              `
                              : ''
                          }

                        </tbody>

                      </table>

                    </div>

                  `).join('')
              }

            </div>
          `;
        }
        // FORM-24: SHIFT-WISE REPORT
        if (formCode === 'FORM-24') {

          // --------------------------------------------------
          // FORM-24: FINISHED BAG CHECKING REPORT
          // FORM-17 MATCHING REPORT STRUCTURE
          // A4 PORTRAIT PRINT LAYOUT
          // --------------------------------------------------

          // --------------------------------------------------
          // SAFE VALUE FORMATTING
          // --------------------------------------------------

          const formatValue = (value: any) => {

            if (
              value === null ||
              value === undefined ||
              value === '' ||
              (typeof value === 'number' && !Number.isFinite(value))
            ) {
              return '-';
            }

            return escapeHtml(value);

          };

          // --------------------------------------------------
          // REPORT DATE
          // --------------------------------------------------

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = 'Finished Bag Checking Report';

          // --------------------------------------------------
          // FORMAT SHIFT NAME
          // --------------------------------------------------

          const formatShiftName = (shiftId: any) => {

            return String(shiftId || 'Unassigned')
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();

          };

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId =
              item.shiftName ||
              item.shiftId ||
              'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // GET SUMMARY METRIC
          // --------------------------------------------------

          const getMetric = (metrics: any, keys: string[]) => {

            for (const key of keys) {

              const value = metrics?.[key];

              if (
                value !== undefined &&
                value !== null &&
                value !== ''
              ) {
                return value;
              }

            }

            return '';

          };

          // --------------------------------------------------
          // FORM-24 REPORT COLUMNS
          // --------------------------------------------------

          const reportColumns = [
            {
              key: 'quality',
              label: 'Quality',
            },
            {
              key: 'avgObservedBagWt',
              label: 'Avg Obs Bag Wt (gm)',
            },
            {
              key: 'avgObservedMoisture',
              label: 'Avg Observed Moisture (%)',
            },
            {
              key: 'avgCorrectedBagWt',
              label: 'Avg Corrected Bag Wt (gm)',
            },
            {
              key: 'hyLTPercentage',
              label: 'HY/LT Percentage',
            },
            {
              key: 'result',
              label: 'Result',
            },
          ];

          // --------------------------------------------------
          // GET REPORT ROW DATA
          // --------------------------------------------------

          const getReportRow = (item: any) => {

            const sm = item.summaryMetrics || {};
            const fd = item.formData || {};

            return {

              quality: fd.quality,

              avgObservedBagWt: getMetric(sm, [
                'avgObservedBagWt',
              ]),

              avgObservedMoisture: getMetric(sm, [
                'avgObservedMoisture',
              ]),

              avgCorrectedBagWt: getMetric(sm, [
                'avgCorrectedBagWt',
              ]),

              hyLTPercentage: getMetric(sm, [
                'hyLTPercentage',
              ]),

              result: item.result,

            };

          };

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `

            <style>

              /* ==============================================
                FORM-24 REPORT
              ============================================== */

              .form24-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form24-report *,
              .form24-report *::before,
              .form24-report *::after {
                box-sizing: border-box;
                color: #000;
              }

              /* ==============================================
                HEADER - FORM-17 MATCHING
              ============================================== */

              .form24-report .form24-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form24-report .form24-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form24-report .form24-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              /* ==============================================
                SHIFT SECTION
              ============================================== */

              .form24-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
              }

              .form24-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
                line-height: 1.2;
              }

              /* ==============================================
                REPORT TABLE
              ============================================== */

              .form24-report .report-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                margin: 0;
                font-size: 10px;
              }

              .form24-report .report-table thead {
                display: table-header-group;
              }

              .form24-report .report-table tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form24-report .report-table th,
              .form24-report .report-table td {
                border: 1px solid #000;
                padding: 6px 4px;
                text-align: center;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                color: #000;
                line-height: 1.2;
              }

              .form24-report .report-table th {
                background: #f2f2f2;
                font-size: 9px;
                font-weight: 900;
                line-height: 1.2;
              }

              .form24-report .report-table td {
                background: #fff;
                font-size: 10px;
                font-weight: 600;
              }

              .form24-report .report-table td:first-child {
                font-weight: 700;
              }

              /* ==============================================
                REMARKS
              ============================================== */

              .form24-report .remarks-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                margin-top: 6px;
              }

              .form24-report .remarks-table td {
                border: 1px solid #000;
                text-align: left;
                padding: 5px;
                font-size: 9px;
                font-weight: 600;
                line-height: 1.2;
              }

              /* ==============================================
                PRINT SETTINGS
              ============================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                html,
                body {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form24-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form24-report,
                .form24-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

                /* HEADER - FORM-17 PRINT STYLE */

                .form24-report .form24-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form24-report .form24-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form24-report .form24-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                /* SHIFT */

                .form24-report .shift-section {
                  margin-bottom: 6px !important;
                }

                .form24-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  background: #f2f2f2 !important;
                }

                /* REPORT TABLE */

                .form24-report .report-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin: 0 !important;
                  font-size: 9px !important;
                }

                .form24-report .report-table th,
                .form24-report .report-table td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  line-height: 1.15 !important;
                  color: #000 !important;
                  box-sizing: border-box !important;
                }

                .form24-report .report-table th {
                  background: #f2f2f2 !important;
                  font-size: 8.5px !important;
                  font-weight: 900 !important;
                }

                .form24-report .report-table td {
                  background: #fff !important;
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form24-report .report-table td:first-child {
                  font-weight: 700 !important;
                }

                .form24-report .report-table thead {
                  display: table-header-group !important;
                }

                .form24-report .report-table tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* REMARKS */

                .form24-report .remarks-table {
                  margin-top: 5px !important;
                }

                .form24-report .remarks-table td {
                  font-size: 8.5px !important;
                  padding: 4px !important;
                  border: 1px solid #000 !important;
                }

              }

            </style>


            <div class="form-section form24-report">

              <!-- ==========================================
                  HEADER
              ========================================== -->

              <div class="form24-header">

                <h2 class="form24-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                <div class="form24-standard">
                  Quality Inspection Report
                </div>

              </div>


              <!-- ==========================================
                  SHIFT-WISE REPORT
              ========================================== -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <table class="report-table">

                        <thead>

                          <tr>

                            ${
                              reportColumns
                                .map(column => `

                                  <th>
                                    ${escapeHtml(column.label)}
                                  </th>

                                `)
                                .join('')
                            }

                          </tr>

                        </thead>

                        <tbody>

                          ${
                            shiftRecords.length > 0

                              ? shiftRecords
                                  .map((item: any) => {

                                    const row = getReportRow(item);

                                    return `

                                      <tr>

                                        <td>
                                          ${formatValue(row.quality)}
                                        </td>

                                        <td>
                                          ${formatValue(row.avgObservedBagWt)}
                                        </td>

                                        <td>
                                          ${formatValue(row.avgObservedMoisture)}
                                        </td>

                                        <td>
                                          ${formatValue(row.avgCorrectedBagWt)}
                                        </td>

                                        <td>
                                          ${formatValue(row.hyLTPercentage)}
                                        </td>

                                        <td>
                                          ${formatValue(row.result)}
                                        </td>

                                      </tr>

                                      ${
                                        (item.remarks?.trim() || item.correctionRemarks?.trim())
                                          ? `
                                            <tr>
                                              <td colspan="6" style="text-align:left; font-weight:600; padding:5px;">

                                                ${
                                                  item.remarks?.trim()
                                                    ? `<strong>Remarks:</strong> ${formatValue(item.remarks)}`
                                                    : ''
                                                }

                                                ${
                                                  item.correctionRemarks?.trim()
                                                    ? `<br/><strong>Correction Remarks:</strong> ${formatValue(item.correctionRemarks)}`
                                                    : ''
                                                }

                                              </td>
                                            </tr>
                                          `
                                          : ''
                                      }

                                    `;

                                  })
                                  .join('')

                              : `

                                <tr>
                                  <td colspan="6">
                                    No inspection records available
                                  </td>
                                </tr>

                              `
                          }

                        </tbody>

                      </table>

                    </div>

                  `)
                  .join('')
              }

            </div>

          `;
        }
        // FORM-25: SHIFT-WISE REPORT
        if (formCode === 'FORM-25') {

          // --------------------------------------------------
          // FORM-25: PRESS - HY/LT REPORT
          // FORM-17 MATCHING REPORT STRUCTURE
          // A4 PORTRAIT PRINT LAYOUT
          // HEADER SHOWN ONLY IN FIRST TABLE
          // --------------------------------------------------

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // REPORT DATE
          // --------------------------------------------------

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = formTitle
            .replace(/^Press\s*[–-]\s*/i, '')
            .trim();

          // --------------------------------------------------
          // CLEAN QUALITY NAME
          // --------------------------------------------------

          const getQualityDisplay = (value: any) => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return String(value)
              .replace(/^\s*\d+\s*[-–]\s*/, '')
              .trim();

          };

          // --------------------------------------------------
          // FORMAT SHIFT NAME
          // --------------------------------------------------

          const formatShiftName = (shiftId: any) => {

            return String(shiftId || 'Unassigned')
              .replace(/^Shift:\s*/i, '')
              .replace(/\s*\([^)]*\)\s*$/, '')
              .trim();

          };

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // FORM-25 REPORT COLUMNS
          // --------------------------------------------------

          const reportColumns = [
            {
              key: 'quality',
              label: 'Quality',
            },
            {
              key: 'avgNetWt',
              label: 'Avg. Net Wt (Kg)',
            },
            {
              key: 'avgMoisture',
              label: 'Avg Moisture (%)',
            },
            {
              key: 'avgConvertedNetWt',
              label: 'Avg. Converted Net Wt (Kg)',
            },
            {
              key: 'avgConvertedHYLT',
              label: 'Avg Converted HY/LT (%)',
            },
          ];

          // --------------------------------------------------
          // GET REPORT ROW DATA
          // --------------------------------------------------

          const getReportRow = (item: any) => {

            const reading = item.readingRows?.[0] || {};
            const summary = item.summaryMetrics || {};

            return {

              quality: getQualityDisplay(item.qualityName),

              avgNetWt: summary.avgNetWt,

              avgMoisture: reading.avgMoisture,

              avgConvertedNetWt: summary.avgConvertedNetWt,

              avgConvertedHYLT: summary.avgConvertedHYLT,

            };

          };

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          let isFirstTable = true;

          return `

            <style>

              /* ==============================================
                FORM-25 REPORT
              ============================================== */

              .form25-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form25-report *,
              .form25-report *::before,
              .form25-report *::after {
                box-sizing: border-box;
                color: #000;
              }

              /* ==============================================
                HEADER - FORM-17 MATCHING
              ============================================== */

              .form25-report .form25-header {
                display: grid;
                grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
                align-items: center;
                gap: 0;
                width: 100%;
                box-sizing: border-box;
                margin: 0 0 8px;
                padding: 5px 7px;
                border: none;
                border-bottom: 1px solid #000;
              }

              .form25-report .form25-title {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 12px;
                font-weight: bold;
                text-align: center;
                margin: 0;
                padding: 0;
                border: none;
                background: transparent;
                color: #000;
                overflow-wrap: anywhere;
              }

              .form25-report .form25-standard {
                width: 100%;
                min-width: 0;
                box-sizing: border-box;
                font-size: 9px;
                font-weight: bold;
                text-align: center;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                margin: 0;
                padding: 0 0 0 8px;
                border: none;
                background: transparent;
                color: #000;
              }

              .form25-report .form25-date {
                text-align: right;
                font-size: 9px;
                font-weight: bold;
                margin: -3px 0 6px;
                color: #000;
              }

              /* ==============================================
                SHIFT SECTION
              ============================================== */

              .form25-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
              }

              .form25-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 5px 0;
                padding: 4px 6px;
                border-left: 3px solid #000;
                background: #f2f2f2;
                line-height: 1.2;
              }

              /* ==============================================
                STANDARD MOISTURE SECTION
              ============================================== */

              .form25-report .moisture-section {
                width: 100%;
                margin-bottom: 8px;
              }

              /* ==============================================
                REPORT TABLE
              ============================================== */

              .form25-report .report-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                margin: 0;
                font-size: 10px;
              }

              .form25-report .report-table thead {
                display: table-header-group;
              }

              .form25-report .report-table tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form25-report .report-table th,
              .form25-report .report-table td {
                border: 1px solid #000;
                padding: 6px 4px;
                text-align: center;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: break-word;
                word-wrap: break-word;
                word-break: normal;
                color: #000;
                line-height: 1.2;
              }

              .form25-report .report-table th {
                background: #f2f2f2;
                font-size: 10px;
                font-weight: 900;
                line-height: 1.2;
              }

              .form25-report .report-table td {
                background: #fff;
                font-size: 10px;
                font-weight: 600;
              }

              .form25-report .report-table td:first-child {
                font-weight: 700;
              }

              /* ==============================================
                TABLE WITHOUT REPEATED HEADER
              ============================================== */

              .form25-report .report-table.no-header thead {
                display: none;
              }

              /* ==============================================
                PRINT SETTINGS
              ============================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                html,
                body {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form25-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form25-report,
                .form25-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

                /* HEADER - FORM-17 PRINT STYLE */

                .form25-report .form25-header {
                  display: grid !important;
                  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
                  gap: 0 !important;
                  width: 100% !important;
                  margin-bottom: 6px !important;
                  padding: 4px 6px !important;
                  box-sizing: border-box !important;
                  border: none !important;
                  border-bottom: 1px solid #000 !important;
                }

                .form25-report .form25-title {
                  font-size: 11px !important;
                  text-align: center !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  overflow-wrap: anywhere !important;
                }

                .form25-report .form25-standard {
                  font-size: 8px !important;
                  text-align: center !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  padding-left: 8px !important;
                  margin: 0 !important;
                }

                .form25-report .form25-date {
                  text-align: right !important;
                  font-size: 9px !important;
                  font-weight: bold !important;
                  margin: -2px 0 5px !important;
                }

                /* SHIFT */

                .form25-report .shift-section {
                  margin-bottom: 6px !important;
                }

                .form25-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: bold !important;
                  margin: 5px 0 4px !important;
                  padding: 3px 5px !important;
                  background: #f2f2f2 !important;
                }

                /* STANDARD MOISTURE */

                .form25-report .moisture-section {
                  margin-bottom: 6px !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* REPORT TABLE */

                .form25-report .report-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin: 0 !important;
                  font-size: 9px !important;
                }

                .form25-report .report-table th,
                .form25-report .report-table td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  line-height: 1.15 !important;
                  color: #000 !important;
                  box-sizing: border-box !important;
                }

                .form25-report .report-table th {
                  background: #f2f2f2 !important;
                  font-size: 9px !important;
                  font-weight: 900 !important;
                }

                .form25-report .report-table td {
                  background: #fff !important;
                  font-size: 9px !important;
                  font-weight: 600 !important;
                }

                .form25-report .report-table td:first-child {
                  font-weight: 700 !important;
                }

                .form25-report .report-table thead {
                  display: table-header-group !important;
                }

                /* HIDE HEADER IN ALL TABLES EXCEPT FIRST */

                .form25-report .report-table.no-header thead {
                  display: none !important;
                }

                .form25-report .report-table tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

              }

            </style>


            <div class="form-section form25-report">

              <!-- ==========================================
                  HEADER
              ========================================== -->

              <div class="form25-header">

                <h2 class="form25-title">
                  ${formatValue(displayFormTitle)}
                </h2>

                <div class="form25-standard">
                  Quality Inspection Report
                </div>

              </div>


              <!-- ==========================================
                  SHIFT-WISE REPORT
              ========================================== -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // ==================================
                    // GROUP RECORDS BY STANDARD MOISTURE
                    // ==================================

                    const moistureGroups = shiftRecords.reduce(
                      (acc, item) => {

                        const moistureValue =
                          item.formData?.standardMoisture;

                        const moistureKey =
                          moistureValue === null ||
                          moistureValue === undefined ||
                          moistureValue === ''
                            ? 'Unassigned'
                            : String(moistureValue);

                        if (!acc[moistureKey]) {
                          acc[moistureKey] = [];
                        }

                        acc[moistureKey].push(item);

                        return acc;

                      },
                      {} as Record<string, typeof records>
                    );

                    // ==================================
                    // GENERATE STANDARD MOISTURE TABLES
                    // ==================================

                    const moistureSections = Object.entries(moistureGroups)
                      .map(([moistureValue, moistureRecords]) => {

                        // ==================================
                        // INDIVIDUAL DATA ROWS
                        // ==================================

                        const dataRows = moistureRecords
                          .map((item: any) => {

                            const row = getReportRow(item);

                            return `

                              <tr>

                                <td>
                                  ${formatValue(row.quality)}
                                </td>

                                <td>
                                  ${formatValue(row.avgNetWt)}
                                </td>

                                <td>
                                  ${formatValue(row.avgMoisture)}
                                </td>

                                <td>
                                  ${formatValue(row.avgConvertedNetWt)}
                                </td>

                                <td>
                                  ${formatValue(row.avgConvertedHYLT)}
                                </td>

                              </tr>

                            `;

                          })
                          .join('');

                        // ==================================
                        // SHOW COLUMN HEADER ONLY FIRST TIME
                        // ==================================

                        const showTableHeader = isFirstTable;

                        isFirstTable = false;

                        const tableHeader = showTableHeader
                          ? `
                            <thead>
                              <tr>
                                <th>Quality</th>
                                <th>Avg. Net Wt (Kg)</th>
                                <th>Avg Moisture (%)</th>
                                <th>Avg. Converted Net Wt (Kg)</th>
                                <th>Avg Converted HY/LT (%)</th>
                              </tr>
                            </thead>
                          `
                          : '';

                        const tableClass = showTableHeader
                          ? 'report-table'
                          : 'report-table no-header';

                        // ==================================
                        // MOISTURE SECTION OUTPUT
                        // NO TOTAL ROW
                        // ==================================

                        return `

                          <div class="moisture-section">

                            <table class="${tableClass}">

                              ${tableHeader}

                              <tbody>

                                ${
                                  dataRows || `
                                    <tr>
                                      <td colspan="5">
                                        No inspection records available
                                      </td>
                                    </tr>
                                  `
                                }

                              </tbody>

                            </table>

                          </div>

                        `;

                      })
                      .join('');

                    // ==================================
                    // SHIFT SECTION OUTPUT
                    // ==================================

                    return `

                      <div class="shift-section">

                        ${moistureSections}

                      </div>

                    `;

                  })
                  .join('')
              }

            </div>

          `;
        }
        // ==========================================
        // OTHER FORMS: EXISTING REPORT STRUCTURE
        // ==========================================

        return `
          <div class="form-section">

            <h2 style="text-align: center;">
              ${escapeHtml(formCode)} - ${escapeHtml(formTitle)}
            </h2>

            <p class="total" style="text-align: center;">
              Total Records: ${records.length}
            </p>

          </div>
        `;
      })
      .join('');

    // ==========================================
    // COMMON PRINT HEADER
    // ==========================================

    printWindow.document.open();
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Bally Jute Company LTD.</title>
          <meta charset="UTF-8" />

          <style>
            * {
              box-sizing: border-box;
            }

            html,
            body {
              width: 100%;
              margin: 0;
              padding: 0;
              font-family: Arial, sans-serif;
              color: #333;
            }

            body {
              padding: 20px;
            }

            /* ==========================================
              COMMON REPORT HEADER
            ========================================== */

            .common-header {
              width: 100%;
              margin-bottom: 20px;
            }

            .common-header h1 {
              width: 100%;
              text-align: center;
              color: #393334;
              font-size: 30px;
              margin: 0;
              padding: 0;
            }

            .header-subtitle-row {
              position: relative;
              width: 100%;
              min-height: 22px;
              display: flex;
              align-items: center;
              justify-content: center;
              margin-top: 3px;
            }

            .header-subtitle {
              width: 100%;
              text-align: center;
              font-size: 13px;
              font-weight: bold;
              color: #393334;
              margin: 0;
            }

            .report-date {
              position: absolute;
              right: 0;
              top: 50%;
              transform: translateY(-50%);
              font-size: 11px;
              font-weight: bold;
              color: #333;
              white-space: nowrap;
            }

            /* ==========================================
              SUMMARY
            ========================================== */

            .summary {
              text-align: center;
              margin-bottom: 25px;
              font-size: 12px;
            }

            /* ==========================================
              UNIVERSAL FORM SECTION
              KEEP FORM TOGETHER WHEN POSSIBLE
            ========================================== */

            .form-section,
            .form-section[class*="form"] {
              display: flow-root !important;

              width: calc(100% - 10px) !important;
              max-width: calc(100% - 10px) !important;
              min-width: 0 !important;

              box-sizing: border-box !important;

              /* THICK OUTER FORM BORDER */
              border: 2px solid #393334 !important;

              /* EQUAL INNER GAP */
              padding: 6px !important;

              /* GAP BETWEEN FORMS */
              margin: 10px 5px !important;

              overflow: visible !important;

              /*
                KEEP COMPLETE FORM ON ONE PAGE
                IF IT CAN FIT ON THAT PAGE
              */
              page-break-inside: avoid !important;
              break-inside: avoid-page !important;

              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

            /* CONSISTENT FORM SPACING */

            .form-section + .form-section {
              margin-top: 10px !important;
            }

            /* ==========================================
              FORM TITLE
            ========================================== */

            .form-section > h2 {
              background: #FFF1EE;
              color: #D95F68;
              padding: 10px;
              font-size: 14px;
              border: 1px solid #F4C4C5;
              margin: 0 0 12px 0;
            }

            /* ==========================================
              SHIFT SECTION
            ========================================== */

            .shift-section {
              display: block;
              width: 100%;
              margin: 0;
              padding: 0;
              overflow: visible;
            }

            .shift-heading {
              background: #FCE7E6;
              color: #393334;
              padding: 9px;
              font-size: 13px;
              border-left: 4px solid #D95F68;
              margin: 0 0 10px 0;
            }

            /* ==========================================
              TABLE
            ========================================== */

            table {
              width: 100%;
              max-width: 100%;
              border-collapse: collapse;
              table-layout: auto;
              font-size: 10px;
              margin: 0;
            }

            th,
            td {
              border: 1px solid #ccc;
              padding: 7px;
              text-align: center;
              vertical-align: middle;
            }

            th {
              background: #FCE7E6;
              color: #393334;
              white-space: normal;
              overflow-wrap: anywhere;
              word-wrap: break-word;
            }

            td {
              overflow-wrap: anywhere;
              word-wrap: break-word;
            }

            /* ==========================================
              TOTAL
            ========================================== */

            .total {
              text-align: right;
              font-weight: bold;
              font-size: 11px;
            }

            /* ==========================================
              A4 LANDSCAPE
            ========================================== */

            @page {
              size: A4 landscape;
              margin: 10mm;
            }

            /* ==========================================
              PRINT STYLING
            ========================================== */

            @media print {

              html,
              body {
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                overflow: visible !important;

                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }

              /* ==========================================
                COMMON HEADER
              ========================================== */

              .common-header {
                width: 100% !important;
                margin-bottom: 18px !important;
              }

              .common-header h1 {
                width: 100% !important;
                text-align: center !important;
                font-size: 18px !important;
                margin: 0 !important;
              }

              .header-subtitle-row {
                position: relative !important;
                width: 100% !important;
                display: flex !important;
                align-items: center !important;
                justify-content: center !important;
                margin-top: 3px !important;
              }

              .header-subtitle {
                width: 100% !important;
                text-align: center !important;
                font-size: 13px !important;
                font-weight: bold !important;
                margin: 0 !important;
              }

              .report-date {
                position: absolute !important;
                right: 0 !important;
                top: 50% !important;
                transform: translateY(-50%) !important;
                font-size: 11px !important;
                font-weight: bold !important;
                white-space: nowrap !important;
              }

              /* ==========================================
                FORM SECTION
                KEEP EACH FORM TOGETHER WHEN POSSIBLE
              ========================================== */

              .form-section,
              .form-section[class*="form"] {
                display: flow-root !important;

                width: calc(100% - 10px) !important;
                max-width: calc(100% - 10px) !important;
                min-width: 0 !important;

                box-sizing: border-box !important;

                /* THICK OUTER BORDER */
                border: 2px solid #393334 !important;

                /* INNER SPACING */
                padding: 6px !important;

                /* GAP BETWEEN FORM BLOCKS */
                margin: 10px 5px !important;

                overflow: visible !important;

                /*
                  IMPORTANT:

                  If a complete form fits on one page,
                  don't split it between two pages.

                  If it is longer than one page,
                  browser can continue it naturally.
                */
                page-break-inside: avoid !important;
                break-inside: avoid-page !important;

                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }

              .form-section + .form-section {
                margin-top: 10px !important;
              }

              /* ==========================================
                FORM TITLE
              ========================================== */

              .form-section > h2 {
                margin-top: 0 !important;
                break-after: avoid-page !important;
                page-break-after: avoid !important;
              }

              /* ==========================================
                SHIFT SECTION
              ========================================== */

              .shift-section {
                display: block !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;

                /*
                  Allow long shift sections to continue
                  across pages.
                */
                break-inside: auto !important;
                page-break-inside: auto !important;

                overflow: visible !important;
              }

              /* ==========================================
                KEEP HEADINGS WITH CONTENT
              ========================================== */

              h2,
              .shift-heading {
                break-after: avoid-page !important;
                page-break-after: avoid !important;
              }

              /* ==========================================
                REPEAT TABLE HEADINGS
              ========================================== */

              thead {
                display: table-header-group !important;
              }

              tfoot {
                display: table-footer-group !important;
              }

              /* ==========================================
                PREVENT TABLE ROW SPLITTING
              ========================================== */

              tr {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }

              /* ==========================================
                ALLOW LONG TABLES TO CONTINUE
              ========================================== */

              table {
                width: 100% !important;
                max-width: 100% !important;

                border-collapse: collapse !important;
                margin: 0 !important;

                break-inside: auto !important;
                page-break-inside: auto !important;
              }

              /* ==========================================
                TABLE BORDERS
              ========================================== */

              th,
              td {
                border: 1px solid #ccc !important;
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }

              th {
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-wrap: break-word !important;
              }

              td {
                overflow-wrap: anywhere !important;
                word-wrap: break-word !important;
              }

              /* ==========================================
                TOTAL
              ========================================== */

              .total {
                break-before: avoid !important;
                page-break-before: avoid !important;
              }

            }

          </style>
        </head>

        <body>

          <!-- ==========================================
              COMMON HEADER FOR ALL FORMS
          ========================================== -->

          <div class="common-header">

            <h1>BALLY JUTE COMPANY LIMITED</h1>

            <div class="header-subtitle-row">

              <div class="header-subtitle">
                Daily Summary Report S.Q.C
              </div>

              <div class="report-date">
                Date: ${formatDate(startDate)}
              </div>

            </div>

          </div>

          <!-- ==========================================
              ALL SELECTED FORM REPORTS
          ========================================== -->

          ${formSections}

        </body>
      </html>
    `);

    printWindow.document.close();

    // ==========================================
    // PRINT AFTER POPUP DOCUMENT IS READY
    // ==========================================

    const openPrintDialog = () => {
      printWindow.focus();
      printWindow.print();
    };

    if (printWindow.document.readyState === 'complete') {
      openPrintDialog();
    } else {
      printWindow.addEventListener(
        'load',
        openPrintDialog,
        { once: true }
      );
    }
  };
  
  const handlePrint = () => {
    console.log(filtered);
    if (!selectedForm || selectedForm === 'ALL') {
      alert('Please select a form for generate report');
      return;
    }
    if (!filtered || filtered.length === 0) {
      alert('No data present for generate report');
      return;
    }

    const printWindow = window.open('', '_blank');

    if (!printWindow) {
      alert('Please allow pop-ups to print the report.');
      return;
    }

    // Group records by form code
    const groupedForms = filtered.reduce((acc, item) => {
      if (!acc[item.formCode]) {
        acc[item.formCode] = [];
      }

      acc[item.formCode].push(item);
      return acc;
    }, {} as Record<string, typeof filtered>);

    // Safe HTML values
    const escapeHtml = (value: unknown): string => {
      if (value === null || value === undefined || value === '') {
        return '-';
      }

      const str = String(value);

      // Convert YYYY-MM-DD to DD-MM-YYYY
      const dateMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);

      if (dateMatch) {
        return `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
      }

      return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    };

    // Generate form-wise report sections
    const formSections = Object.entries(groupedForms)
      .map(([formCode, records]) => {
        const formTitle = records[0].formTitle;

        // FORM-01: SHIFT-WISE REPORT
        if (formCode === 'FORM-01') {
          // Fixed summary columns in required sequence
          const summaryMetricKeys = [
            'avgWeight',
            'maxWeight',
            'minWeight',
            'cvPercent',
            'targetWeight',
          ];

          // Format summary metric column names
          const formatMetricName = (key: string) => {
            const customNames: Record<string, string> = {
              avgWeight: 'AVG Wt GM',
              maxWeight: 'Max Wt GM',
              minWeight: 'Min Wt GM',
              cvPercent: 'CV Percent %',
              targetWeight: 'Target Wt GM',
            };

            return customNames[key] || key;
          };

          // Get summary value using actual saved summaryMetrics property names
          const getSummaryValue = (item: any, key: string) => {
            const metrics = item.summaryMetrics || {};

            switch (key) {
              case 'avgWeight':
                return (
                  metrics.avgMorrahWeightGm ??
                  metrics.avgWeightGm ??
                  metrics.avgWeightKg ??
                  ''
                );

              case 'maxWeight':
                return (
                  metrics.maxMorrahWeightGm ??
                  metrics.maxWeightGm ??
                  metrics.maxWeightKg ??
                  ''
                );

              case 'minWeight':
                return (
                  metrics.miMorrahnWeightGm ??
                  metrics.minMorrahWeightGm ??
                  metrics.minWeightGm ??
                  metrics.minWeightKg ??
                  ''
                );

              case 'cvPercent':
                return metrics.cvPercent ?? '';

              case 'targetWeight':
                return (
                  metrics.targetMorrahWeightGm ??
                  metrics.targetWeightGm ??
                  metrics.targetWeightKg ??
                  ''
                );

              default:
                return '';
            }
          };

          // Format value safely
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '';
            }

            return escapeHtml(value);
          };

          // Date
          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // Group records by shiftId
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Form criteria
          const criteria = formCriteria[formCode];

          // Remove Selection prefix from title
          const displayFormTitle = formTitle.replace(
            /^Selection\s*[–-]\s*/i,
            ''
          );

          return `
            <style>

              /* --------------------------------------------------
                FORM-01 REPORT STYLING
                A4 PORTRAIT
                -------------------------------------------------- */

              .form01-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form01-report h2 {
                text-align: center;
                font-size: 16px;
                font-weight: bold;
                margin: 0 0 6px;
              }

              .form01-report .form01-date {
                text-align: center;
                font-size: 14px;
                font-weight: bold;
                margin: 0 0 10px;
              }

              .form01-report .criteria-heading {
                text-align: center;
                font-size: 12px;
                font-weight: bold;
                margin: 4px 0 8px;
              }

              .form01-report .shift-section {
                width: 100%;
                margin-bottom: 10px;

                /* Do not force the entire shift onto the next page */
                page-break-inside: auto;
                break-inside: auto;
              }

              .form01-report .shift-heading {
                font-size: 13px;
                font-weight: bold;
                margin: 6px 0;
              }

              /* Main table */
              .form01-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: auto;
                font-size: 12px;
              }

              .form01-report thead {
                display: table-header-group;
              }

              .form01-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form01-report th,
              .form01-report td {
                border: 1px solid #000;
                padding: 3px 2px;
                text-align: center;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                box-sizing: border-box;
              }

              .form01-report th {
                font-size: 12px !important;
                font-weight: 800 !important;
                color: #000 !important;
                line-height: 1.25;
              }

              .form01-report td {
                font-size: 12px;
                font-weight: 500;
                color: #000 !important;
                line-height: 1.25;
              }

              /* Batch No column */
              .form01-report th.batch-column,
              .form01-report td.batch-column {
                width: 6%;
                min-width: 28px;
              }

              /* Selector Name column: keep the complete name on one line */
              .form01-report th.selector-column,
              .form01-report td.selector-column {
                width: 9%;
                min-width: 55px;
                white-space: nowrap !important;
                overflow-wrap: normal !important;
                word-break: keep-all !important;
              }

              /* Quality column: keep its existing text size */
              .form01-report th.quality-column,
              .form01-report td.quality-column {
                width: 9%;
                min-width: 42px;
                font-size: 10px !important;
                font-weight: bold;
              }

              /* Grade column */
              .form01-report th.grade-column,
              .form01-report td.grade-column {
                width: 5%;
                min-width: 38px;
                white-space: nowrap !important;
                word-break: keep-all !important;
                overflow-wrap: normal !important;
              }

              /* Summary sub-column headings */
              .form01-report th.summary-column {
                width: 42px;
                min-width: 42px;
                max-width: 42px;
                font-size: 11px;
                padding: 2px 1px;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: break-word;
                line-height: 1.2;
              }

              /* Summary sub-column data: increase by 2px */
              .form01-report td.summary-column {
                width: 42px;
                min-width: 42px;
                max-width: 42px;
                font-size: 13px !important;
                padding: 2px 1px;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: break-word;
                line-height: 1.2;
              }

              /* Single Morrah Weight column: five readings per line */
              .form01-report th.reading-column,
              .form01-report td.reading-column {
                width: 25% !important;
                min-width: 150px !important;
                font-size: 11px !important;
                padding: 3px 4px !important;
                white-space: normal !important;
                overflow-wrap: normal !important;
                word-break: normal !important;
                line-height: 1.5 !important;
              }

              .form01-report .morrah-reading-line {
                display: block;
                white-space: nowrap;
              }

              /* Result column: increase by 2px */
              .form01-report th.result-column,
              .form01-report td.result-column {
                width: 8%;
                min-width: 40px;
                font-size: 10.5px;
                font-weight: bold;
                white-space: normal;
                overflow-wrap: anywhere;
              }

              /* Total records */
              .form01-report .total {
                text-align: right;
                font-size: 10px;
                font-weight: bold;
                margin: 4px 0 0;
              }

              /* --------------------------------------------------
                PRINT STYLING
                -------------------------------------------------- */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form01-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-size: 8px;
                  color: #000 !important;

                  /* Always begin report at normal document flow */
                  page-break-before: auto !important;
                  break-before: auto !important;

                  page-break-after: auto !important;
                  break-after: auto !important;
                }

                .form01-report h2 {
                  font-size: 15px !important;
                  margin: 0 0 5px 0 !important;
                }

                .form01-report .form01-date {
                  font-size: 11px !important;
                  margin: 0 0 7px 0 !important;
                }

                .form01-report .criteria-heading {
                  font-size: 10px !important;
                  margin: 0 0 7px 0 !important;
                }

                .form01-report .shift-heading {
                  font-size: 12px !important;
                  margin: 6px 0 4px !important;

                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form01-report table {
                  width: 100% !important;
                  table-layout: auto !important;
                  border-collapse: collapse !important;
                  font-size: 13px !important;
                }

                .form01-report thead {
                  display: table-header-group !important;
                }

                .form01-report th,
                .form01-report td {
                  padding: 3px 2px !important;
                  border: 1px solid #000 !important;
                  font-size: 13px !important;
                  font-weight: 600 !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form01-report th {
                  font-size: 13px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                }

                /* Keep Quality column text size unchanged */
                .form01-report th.quality-column,
                .form01-report td.quality-column {
                  font-size: 11px !important;
                  font-weight: 800 !important;
                }

                /* Selector Name must remain on one line */
                .form01-report th.selector-column,
                .form01-report td.selector-column {
                  white-space: nowrap !important;
                  overflow-wrap: normal !important;
                  word-break: keep-all !important;
                }

                /* Summary sub-column headings: preserve existing size */
                .form01-report th.summary-column {
                  width: 44px !important;
                  min-width: 44px !important;
                  max-width: 44px !important;
                  font-size: 11.5px !important;
                  padding: 3px 1px !important;
                  line-height: 1.2 !important;
                }

                /* Summary sub-column data: increase by 2px */
                .form01-report td.summary-column {
                  width: 44px !important;
                  min-width: 44px !important;
                  max-width: 44px !important;
                  font-size: 13.5px !important;
                  padding: 3px 1px !important;
                  line-height: 1.2 !important;
                }

                /* Single Morrah Weight column: increase by 1px */
                .form01-report th.reading-column,
                .form01-report td.reading-column {
                  width: 25% !important;
                  min-width: 150px !important;
                  max-width: none !important;
                  font-size: 11px !important;
                  padding: 3px 4px !important;
                  white-space: normal !important;
                  overflow-wrap: normal !important;
                  word-break: normal !important;
                  line-height: 1.5 !important;
                }

                .form01-report .morrah-reading-line {
                  display: block !important;
                  white-space: nowrap !important;
                }

                /* Result column: increase by 2px */
                .form01-report th.result-column,
                .form01-report td.result-column {
                  width: 8% !important;
                  min-width: 38px !important;
                  font-size: 12px !important;
                  font-weight: 800 !important;
                }

                /* IMPORTANT:
                  Allow shift sections to flow across pages.
                  Otherwise a large shift section may move
                  completely to page 2, leaving page 1 blank.
                */
                .form01-report .shift-section {
                  page-break-before: auto !important;
                  break-before: auto !important;

                  page-break-after: auto !important;
                  break-after: auto !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* Keep individual table rows together */
                .form01-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* Prevent heading separation */
                .form01-report .shift-heading {
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

              }

            </style>

            <div class="form-section form01-report">

              <!-- FORM TITLE -->
              <h2>
                ${formatValue(formCode)} -
                ${formatValue(displayFormTitle)}
              </h2>

              <!-- DATE -->
              <p class="form01-date">
                Date: ${formatValue(reportDate)}
              </p>

              <!-- STANDARD CRITERIA -->
              ${
                criteria
                  ? `
                    <p class="criteria-heading">
                      ${formatValue(criteria.averageLabel)}:
                      ${formatValue(criteria.minAverage)} -
                      ${formatValue(criteria.maxAverage)}
                      &nbsp; | &nbsp;
                      Standard CV %: ${formatValue(criteria.maxCv)}%
                    </p>
                  `
                  : ''
              }

              <!-- SHIFT-WISE REPORT -->
              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `
                    <div class="shift-section">

                      <!-- SHIFT HEADING -->
                      <h3 class="shift-heading">
                        Shift: ${formatValue(shiftId)}
                      </h3>

                      <table>

                        <!-- TABLE HEADER -->
                        <thead>
                          <tr>

                            <th
                              class="batch-column"
                              rowspan="2"
                            >
                              Batch No
                            </th>

                            <th
                              class="selector-column"
                              rowspan="2"
                            >
                              Selector Name
                            </th>

                            <th
                              class="quality-column"
                              rowspan="2"
                            >
                              Quality
                            </th>

                            <th
                              class="grade-column"
                              rowspan="2"
                            >
                              Grade
                            </th>

                            <th
                              class="reading-column"
                              rowspan="2"
                            >
                              Morrah Weight (gm/5y)
                            </th>

                            <th colspan="${summaryMetricKeys.length}">
                              Summary
                            </th>

                            <!-- RESULT AT THE FAR RIGHT -->
                            <th
                              class="result-column"
                              rowspan="2"
                            >
                              Result
                            </th>

                          </tr>

                          <tr>

                            ${
                              summaryMetricKeys
                                .map(key => `
                                  <th class="summary-column">
                                    ${formatValue(formatMetricName(key))}
                                  </th>
                                `).join('')
                            }

                          </tr>
                        </thead>

                        <!-- TABLE DATA -->
                        <tbody>
                          ${
                            shiftRecords
                              .map(item => `
                                <tr>

                                  <td class="batch-column">
                                    ${formatValue(item.formData?.batchNo)}
                                  </td>

                                  <td class="selector-column">
                                    ${formatValue(item.formData?.selectorName)}
                                  </td>

                                  <td class="quality-column">
                                    ${formatValue(item.formData?.quality)}
                                  </td>

                                  <td class="grade-column">
                                    ${formatValue(item.formData?.grade)}
                                  </td>

                                  <td class="reading-column">
                                    ${
                                      (item.readingRows || [])
                                        .reduce((lines: any[], reading: any, index: number) => {
                                          const lineIndex = Math.floor(index / 5);

                                          if (!lines[lineIndex]) {
                                            lines[lineIndex] = [];
                                          }

                                          lines[lineIndex].push(
                                            formatValue(reading?.morrahWeight)
                                          );

                                          return lines;
                                        }, [])
                                        .map((line: string[]) => `
                                          <span class="morrah-reading-line">
                                            ${line.join(', ')}
                                          </span>
                                        `)
                                        .join('')
                                    }
                                  </td>

                                  <!-- ALL FIVE SUMMARY VALUES -->
                                  ${
                                    summaryMetricKeys
                                      .map(key => `
                                        <td class="summary-column">
                                          ${formatValue(
                                            getSummaryValue(item, key)
                                          )}
                                        </td>
                                      `).join('')
                                  }

                                  <!-- RESULT VALUE -->
                                  <td class="result-column">
                                    ${formatValue(item.result)}
                                  </td>

                                </tr>
                              `).join('')
                          }
                        </tbody>

                      </table>
                    </div>
                  `).join('')
              }

            </div>
          `;
        }
        // FORM-03: SHIFT-WISE REPORT
        if (formCode === 'FORM-03') {
          const maxReadingCount = Math.max(
            0,
            ...records.map(item => item.readingRows?.length || 0)
          );

          // Required summary column order
          const summaryColumnOrder = [
            {
              label: 'Avg Observed Weight',
              pattern: /avg.*observed.*weight|observed.*weight.*avg/i
            },
            {
              label: 'Avg Converted Lbs',
              pattern: /avg.*converted.*lbs|converted.*lbs.*avg/i
            },
            {
              label: 'Converted Range',
              pattern: /converted.*range/i
            },
            {
              label: 'CV Percent',
              pattern: /cv/i
            },
            {
              label: 'Standard Sliver Weight',
              pattern: /standard.*sliver.*weight/i
            }
          ];

          // Get all dynamic summary metric keys
          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => key !== 'sampleCount');

          // Arrange summary columns in required order
          const summaryMetricKeys = [
            ...summaryColumnOrder
              .map(column =>
                allSummaryMetricKeys.find(key =>
                  column.pattern.test(key)
                )
              )
              .filter((key): key is string => Boolean(key)),

            // Keep additional summary columns after specified columns
            ...allSummaryMetricKeys.filter(key =>
              !summaryColumnOrder.some(column =>
                column.pattern.test(key)
              )
            )
          ];

          // Format summary metric names
          const formatMetricName = (key: string) => {
            const normalizedKey = String(key)
              .trim()
              .replace(/\s+/g, '')
              .toLowerCase();

            const customNames: Record<string, string> = {
              avgobservedweightgm: 'Avg Obs. Wt (Gm)',
              avgconvertedlbs: 'Avg Conv. Lbs',
              convertedrange: 'Conv. Range',
              cvpercent: 'CV %',
              standardsliverweight: 'Std. Sliver Wt'
            };

            if (customNames[normalizedKey]) {
              return customNames[normalizedKey];
            }

            return String(key)
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, char => char.toUpperCase());
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Find CV and Converted Lbs summary keys dynamically
          const cvKey = summaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          const convertedLbsKey = summaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg|converted.*lbs/i.test(key)
          );

          // Report date
          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Remove prefixes from title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          return `

            <style>

              /* ==========================================
                FORM-03 REPORT
                A4 PORTRAIT PRINT MODE
                ========================================== */

              .form03-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
                margin: 0;
                padding: 0;

                /* IMPORTANT: Never force this report onto page 2 */
                page-break-before: auto;
                break-before: auto;

                /* Allow natural page flow */
                page-break-inside: auto;
                break-inside: auto;
              }

              /* Report title */
              .form03-report h2 {
                text-align: center;
                font-size: 19px;
                font-weight: 900;
                margin: 0 0 8px;
                color: #000;
              }

              /* Report date */
              .form03-report .form03-date {
                text-align: center;
                font-size: 15px;
                font-weight: 800;
                margin: 0 0 12px;
                color: #000;
              }

              /* Inspection criteria heading */
              .form03-report .criteria-heading {
                text-align: center;
                font-size: 13px;
                font-weight: 900;
                margin: 5px 0 10px;
                color: #000;
              }

              /* ==========================================
                SHIFT SECTION
                IMPORTANT: Allow sections to continue
                naturally across multiple pages.
                ========================================== */

              .form03-report .shift-section {
                width: 100%;
                margin-bottom: 12px;

                page-break-inside: auto !important;
                break-inside: auto !important;

                page-break-before: auto;
                break-before: auto;
              }

              /* Shift heading */
              .form03-report .shift-heading {
                font-size: 15px;
                font-weight: 900;
                margin: 8px 0 6px;
                color: #000;

                /* Keep heading with the following table */
                page-break-after: avoid;
                break-after: avoid;
              }

              /* ==========================================
                MAIN TABLE
                ========================================== */

              .form03-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: auto;
                font-size: 12px;

                /* Allow table to flow across pages */
                page-break-inside: auto;
                break-inside: auto;
              }

              /* Repeat table header on subsequent pages */
              .form03-report thead {
                display: table-header-group;
              }

              .form03-report tbody {
                display: table-row-group;
              }

              /* Keep individual rows together */
              .form03-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form03-report th,
              .form03-report td {
                border: 1px solid #000;
                padding: 6px 4px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.3;
              }

              /* ==========================================
                TABLE HEADERS
                ========================================== */

              .form03-report th {
                font-size: 12px;
                font-weight: 900;
                color: #000;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
                line-height: 1.3;
              }

              /* ==========================================
                TABLE DATA
                ========================================== */

              .form03-report td {
                font-size: 12px;
                font-weight: 700;
                color: #000;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
                line-height: 1.3;
              }

              /* ==========================================
                QUALITY COLUMN
                ========================================== */

              .form03-report th:nth-child(2),
              .form03-report td:nth-child(2) {
                font-weight: 900;
              }

              /* ==========================================
                READING VALUES
                ========================================== */

              .form03-report .reading-column {
                white-space: nowrap;
                word-break: keep-all;
                overflow-wrap: normal;
              }

              /* ==========================================
                SUMMARY HEADERS
                ========================================== */

              .form03-report .summary-column {
                font-size: 11px;
                font-weight: 900;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
                line-height: 1.25;
                padding: 6px 3px;
              }

              /* ==========================================
                AVERAGE ROW
                ========================================== */

              .form03-report .average-row {
                font-weight: 900;
                background-color: #f2f2f2;
                border-top: 2px solid #000;
              }

              .form03-report .average-row td {
                font-size: 12px;
                font-weight: 900;
                color: #000;
              }

              /* ==========================================
                TOTAL RECORDS
                ========================================== */

              .form03-report .total {
                text-align: right;
                font-size: 13px;
                font-weight: 900;
                margin: 6px 0 0;
                color: #000;
              }

              /* ==========================================
                PRINT SETTINGS
                ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form03-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  color: #000 !important;
                  font-size: 12px !important;
                  font-family: Arial, Helvetica, sans-serif !important;

                  /* Critical pagination fix */
                  page-break-before: auto !important;
                  break-before: auto !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* Report title */
                .form03-report h2 {
                  font-size: 18px !important;
                  font-weight: 900 !important;
                  margin: 0 0 7px !important;
                  color: #000 !important;
                }

                /* Date */
                .form03-report .form03-date {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 0 0 9px !important;
                  color: #000 !important;
                }

                /* Criteria heading */
                .form03-report .criteria-heading {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  margin: 0 0 8px !important;
                  color: #000 !important;
                }

                /* Shift heading */
                .form03-report .shift-heading {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 7px 0 5px !important;
                  color: #000 !important;

                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                /* ======================================
                  IMPORTANT PAGINATION FIX
                  Do not keep the complete shift section
                  together on one page.
                  ====================================== */

                .form03-report .shift-section {
                  width: 100% !important;
                  margin-bottom: 12px !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                }

                /* Main table */
                .form03-report table {
                  width: 100% !important;
                  table-layout: auto !important;
                  border-collapse: collapse !important;
                  font-size: 11px !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* Repeat headers on every page */
                .form03-report thead {
                  display: table-header-group !important;
                }

                .form03-report tbody {
                  display: table-row-group !important;
                }

                /* Table rows */
                .form03-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* Table cells */
                .form03-report th,
                .form03-report td {
                  padding: 5px 3px !important;
                  border: 1px solid #000 !important;
                  color: #000 !important;
                  line-height: 1.3 !important;
                  vertical-align: middle !important;
                  box-sizing: border-box !important;
                }

                /* Table headers */
                .form03-report th {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-break: normal !important;
                  line-height: 1.3 !important;
                }

                /* Table data */
                .form03-report td {
                  font-size: 11px !important;
                  font-weight: 700 !important;
                  color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-break: normal !important;
                  line-height: 1.3 !important;
                }

                /* Keep numeric values together */
                .form03-report .reading-column {
                  white-space: nowrap !important;
                  word-break: keep-all !important;
                  overflow-wrap: normal !important;
                }

                /* Summary headers */
                .form03-report .summary-column {
                  font-size: 10.5px !important;
                  font-weight: 900 !important;
                  line-height: 1.25 !important;
                  padding: 5px 2px !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-break: normal !important;
                }

                /* Quality column bold */
                .form03-report th:nth-child(2),
                .form03-report td:nth-child(2) {
                  font-weight: 900 !important;
                }

                /* Average row */
                .form03-report .average-row,
                .form03-report .average-row td {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                }

                /* Total records */
                .form03-report .total {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  margin-top: 6px !important;
                }

                /* Ensure black text in saved PDF */
                .form03-report,
                .form03-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
              }

            </style>

            <div class="form-section form03-report">

              <!-- FORM TITLE -->
              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- REPORT DATE -->
              <p class="form03-date">
                Date: ${escapeHtml(reportDate)}
              </p>

              <!-- CRITERIA -->
              ${
                criteria
                  ? `
                    <p class="criteria-heading">
                      ${escapeHtml(criteria.averageLabel)}:
                      ${escapeHtml(criteria.minAverage)} -
                      ${escapeHtml(criteria.maxAverage)}
                      &nbsp; | &nbsp;
                      Standard CV %: ${escapeHtml(criteria.maxCv)}
                    </p>
                  `
                  : ''
              }

              <!-- SHIFT-WISE REPORT -->
              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // Group records by quality inside each shift
                    const qualityGroups = shiftRecords.reduce((acc, item) => {
                      const quality = item.formData?.quality || 'Unassigned';

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;
                    }, {} as Record<string, typeof records>);

                    return `
                      <div class="shift-section">

                        <h3 class="shift-heading">
                          Shift: ${escapeHtml(shiftId)}
                        </h3>

                        <table>

                          <thead>
                            <tr>
                              <th rowspan="2">Machine No</th>
                              <th rowspan="2">Quality</th>

                              ${
                                maxReadingCount > 0
                                  ? `
                                    <th colspan="${maxReadingCount}">
                                      Observed Wt (gm/5y)
                                    </th>
                                  `
                                  : ''
                              }

                              <th rowspan="2">MR %</th>

                              ${
                                summaryMetricKeys.length > 0
                                  ? `
                                    <th colspan="${summaryMetricKeys.length}">
                                      Summary
                                    </th>
                                  `
                                  : ''
                              }

                              <th rowspan="2">Result</th>
                            </tr>

                            <tr>
                              ${
                                Array.from(
                                  { length: maxReadingCount },
                                  (_, index) => `
                                    <th class="reading-column">
                                      (${index + 1})
                                    </th>
                                  `
                                ).join('')
                              }

                              ${
                                summaryMetricKeys.map(key => `
                                  <th class="summary-column">
                                    ${escapeHtml(formatMetricName(key))}
                                  </th>
                                `).join('')
                              }
                            </tr>
                          </thead>

                          <tbody>
                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // Normal data rows
                                  const dataRows = qualityRecords.map(item => `
                                    <tr>

                                      <td>
                                        ${escapeHtml(item.formData?.machineNo)}
                                      </td>

                                      <td>
                                        ${escapeHtml(item.formData?.quality)}
                                      </td>

                                      ${
                                        Array.from(
                                          { length: maxReadingCount },
                                          (_, index) => `
                                            <td class="reading-column">
                                              ${escapeHtml(
                                                item.readingRows?.[index]?.observedWeightLbs
                                              )}
                                            </td>
                                          `
                                        ).join('')
                                      }

                                      <td>
                                        ${escapeHtml(item.formData?.observedMR)}
                                      </td>

                                      ${
                                        summaryMetricKeys.map(key => `
                                          <td>
                                            ${escapeHtml(item.summaryMetrics?.[key])}
                                          </td>
                                        `).join('')
                                      }

                                      <td>
                                        ${escapeHtml(item.result)}
                                      </td>

                                    </tr>
                                  `).join('');

                                  // Average row only when multiple records exist
                                  const averageRow = qualityRecords.length > 1
                                    ? `
                                      <tr class="average-row">

                                        <td
                                          colspan="${3 + maxReadingCount}"
                                          style="text-align: right;"
                                        >
                                        </td>

                                        ${
                                          summaryMetricKeys.map(key => {

                                            let averageValue = '';

                                            // Average CV Percent
                                            if (key === cvKey) {
                                              averageValue = calculateAverage(
                                                qualityRecords.map(item =>
                                                  item.summaryMetrics?.[key]
                                                )
                                              );
                                            }

                                            // Average Converted Lbs
                                            if (key === convertedLbsKey) {
                                              averageValue = calculateAverage(
                                                qualityRecords.map(item =>
                                                  item.summaryMetrics?.[key]
                                                )
                                              );
                                            }

                                            return `
                                              <td>
                                                ${escapeHtml(averageValue)}
                                              </td>
                                            `;
                                          }).join('')
                                        }

                                        <td></td>

                                      </tr>
                                    `
                                    : '';

                                  return dataRows + averageRow;

                                }).join('')
                            }
                          </tbody>

                        </table>

                      </div>
                    `;
                  }).join('')
              }

            </div>
          `;
        }
        // FORM-4: SHIFT-WISE REPORT
        if (formCode === 'FORM-04') {

          // ==========================================
          // FORM-04 REPORT
          // A4 PORTRAIT PRINT MODE
          // ==========================================

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // ==========================================
          // NORMALIZE FIELD KEYS
          // ==========================================

          const normalizeKey = (key: string) =>
            String(key)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, '');

          // ==========================================
          // RECURSIVE FIELD SEARCH
          // ==========================================

          const findField = (
            source: any,
            aliases: string[],
            fuzzyCheck?: (key: string) => boolean
          ): any => {

            if (!source || typeof source !== 'object') {
              return undefined;
            }

            const normalizedAliases = aliases.map(normalizeKey);

            const foundEntries: Array<{
              key: string;
              value: any;
            }> = [];

            const scan = (obj: any, depth = 0) => {

              if (
                !obj ||
                typeof obj !== 'object' ||
                depth > 5 ||
                Array.isArray(obj)
              ) {
                return;
              }

              Object.entries(obj).forEach(([key, value]) => {

                foundEntries.push({
                  key: normalizeKey(key),
                  value
                });

                if (
                  value &&
                  typeof value === 'object' &&
                  !Array.isArray(value)
                ) {
                  scan(value, depth + 1);
                }

              });
            };

            scan(source);

            // Exact key match

            for (const alias of normalizedAliases) {

              const match = foundEntries.find(entry =>
                entry.key === alias
              );

              if (
                match &&
                match.value !== undefined &&
                match.value !== null &&
                match.value !== ''
              ) {
                return match.value;
              }
            }

            // Fuzzy key match

            if (fuzzyCheck) {

              const match = foundEntries.find(entry =>
                fuzzyCheck(entry.key) &&
                entry.value !== undefined &&
                entry.value !== null &&
                entry.value !== ''
              );

              if (match) {
                return match.value;
              }
            }

            return undefined;
          };

          // ==========================================
          // GET VALUE FROM MULTIPLE SOURCES
          // ==========================================

          const getFieldValue = (
            sources: any[],
            aliases: string[],
            fuzzyCheck?: (key: string) => boolean,
            fallback = ''
          ): any => {

            for (const source of sources) {

              const value = findField(
                source,
                aliases,
                fuzzyCheck
              );

              if (
                value !== undefined &&
                value !== null &&
                value !== ''
              ) {
                return value;
              }
            }

            return fallback;
          };

          // ==========================================
          // GENERAL FORM FIELDS
          // ==========================================

          const getMachineNo = (item: any) =>
            getFieldValue(
              [item?.formData, item],
              [
                'machineNo',
                'machineNumber',
                'machine',
                'machine_no'
              ],
              key =>
                key.includes('machine') &&
                (key.includes('no') || key.includes('number'))
            );

          const getQuality = (item: any) =>
            getFieldValue(
              [item?.formData, item],
              ['quality', 'qualityName'],
              key =>
                key === 'quality' ||
                key === 'qualityname'
            );

          const getFeeder = (item: any) =>
            getFieldValue(
              [item?.formData, item],
              ['feeder', 'feederName', 'feder'],
              key =>
                key.includes('feeder') ||
                key.includes('feder')
            );

          const getReceiver = (item: any) =>
            getFieldValue(
              [item?.formData, item],
              ['receiver', 'receiverName'],
              key => key.includes('receiver')
            );

          // ==========================================
          // ROLL BUILDING TIME (MIN)
          // ==========================================

          const getRollBuildingTime = (
            item: any,
            readingRow?: any
          ) =>
            getFieldValue(
              [
                item?.formData,
                item,
                readingRow?.formData,
                readingRow
              ],
              [
                'rollBuildingTimeMin',
                'rollBuildingTime',
                'rollBuildingTimeInMin',
                'rollBuildingTimeMinutes',
                'rollBuildingMin',
                'rollBuildingDuration',
                'roll_building_time_min',
                'roll_building_time'
              ],
              key =>
                key.includes('roll') &&
                key.includes('building') &&
                (
                  key.includes('time') ||
                  key.includes('min') ||
                  key.includes('duration')
                )
            );

          // ==========================================
          // TOTAL MORRAHS FED
          // ==========================================

          const getTotalMorrahsFed = (
            item: any,
            readingRow?: any
          ) =>
            getFieldValue(
              [
                item?.formData,
                item,
                readingRow?.formData,
                readingRow
              ],
              [
                'totalMorrahsFed',
                'totalMorrahFed',
                'totalMorrahFeed',
                'totalMorrahsFeed',
                'totalMorrahFeeding',
                'totalNoOfMorrahsFed',
                'totalNumberOfMorrahsFed',
                'morrahsFed',
                'morrahFed',
                'total_morrahs_fed',
                'total_morrah_fed'
              ],
              key =>
                key.includes('morrah') &&
                (
                  key.includes('total') ||
                  key.includes('fed') ||
                  key.includes('feed') ||
                  key.includes('feeding')
                )
            );

          // ==========================================
          // READING ROW FIELDS
          // ==========================================

          const getRollNo = (row: any) =>
            getFieldValue(
              [row?.formData, row],
              [
                'rollNo',
                'rollNumber',
                'roll_no',
                'roll'
              ],
              key =>
                key.includes('roll') &&
                (key.includes('no') || key.includes('number'))
            );

          const getMorrahFeedingRate = (row: any) =>
            getFieldValue(
              [row?.formData, row],
              [
                'morrahFeedingRate',
                'morrahFeedRate',
                'feedingRate',
                'morrah_feeding_rate'
              ],
              key =>
                key.includes('feedingrate') ||
                key.includes('feedrate')
            );

          const getDoffingLossTime = (row: any) =>
            getFieldValue(
              [row?.formData, row],
              [
                'doffingLossTimeSec',
                'doffingLossTime',
                'doffingLoss',
                'doffing_loss_time_sec'
              ],
              key =>
                key.includes('doffing') &&
                key.includes('loss')
            );

          // ==========================================
          // RESULT FIELD
          // Search reading row first, then main record.
          // ==========================================

          const getResult = (
            item: any,
            readingRow?: any
          ) =>
            getFieldValue(
              [
                readingRow?.formData,
                readingRow,
                item?.formData,
                item
              ],
              [
                'result',
                'status',
                'inspectionResult',
                'overallResult',
                'finalResult',
                'testResult',
                'passFail',
                'passFailResult'
              ],
              key =>
                key === 'result' ||
                key === 'status' ||
                key.includes('inspectionresult') ||
                key.includes('overallresult') ||
                key.includes('finalresult') ||
                key.includes('testresult') ||
                key.includes('passfail')
            );

          // ==========================================
          // SHIFT GROUPING
          // ==========================================

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // ==========================================
          // FORM TITLE
          // ==========================================

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          // ==========================================
          // REPORT HTML
          // ==========================================

          return `

            <style>

              .form04-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
                margin: 0;
                padding: 0;
                page-break-before: auto;
                break-before: auto;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form04-report h2 {
                text-align: center;
                font-size: 19px;
                font-weight: 900;
                margin: 0 0 8px;
                color: #000;
              }

              .form04-report .form04-date {
                text-align: center;
                font-size: 15px;
                font-weight: 800;
                margin: 0 0 12px;
                color: #000;
              }

              .form04-report .shift-section {
                width: 100%;
                margin-bottom: 12px;
                page-break-inside: auto !important;
                break-inside: auto !important;
                page-break-before: auto;
                break-before: auto;
              }

              .form04-report .shift-heading {
                font-size: 15px;
                font-weight: 900;
                margin: 8px 0 6px;
                color: #000;
                page-break-after: avoid;
                break-after: avoid;
              }

              .form04-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: auto;
                font-size: 11px;
                page-break-inside: auto;
                break-inside: auto;
              }

              .form04-report thead {
                display: table-header-group;
              }

              .form04-report tbody {
                display: table-row-group;
              }

              .form04-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form04-report th,
              .form04-report td {
                border: 1px solid #000;
                padding: 6px 4px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.3;
              }

              .form04-report th {
                font-size: 11px;
                font-weight: 900;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
                line-height: 1.3;
              }

              .form04-report td {
                font-size: 11px;
                font-weight: 700;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
                line-height: 1.3;
              }

              .form04-report th:nth-child(1),
              .form04-report td:nth-child(1),
              .form04-report th:nth-child(2),
              .form04-report td:nth-child(2) {
                font-weight: 900;
              }

              .form04-report .reading-column {
                white-space: nowrap;
                word-break: keep-all;
                overflow-wrap: normal;
              }
               /* Inspection criteria heading */
              .form04-report .criteria-heading {
                text-align: center;
                font-size: 13px;
                font-weight: 900;
                margin: 5px 0 10px;
                color: #000;
              }

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form04-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  color: #000 !important;
                  font-size: 11px !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form04-report h2 {
                  font-size: 18px !important;
                  font-weight: 900 !important;
                  margin: 0 0 7px !important;
                }

                .form04-report .form04-date {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 0 0 9px !important;
                }

                .form04-report .shift-heading {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 7px 0 5px !important;
                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form04-report .shift-section {
                  width: 100% !important;
                  margin-bottom: 12px !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                  page-break-before: auto !important;
                  break-before: auto !important;
                }

                .form04-report table {
                  width: 100% !important;
                  table-layout: auto !important;
                  border-collapse: collapse !important;
                  font-size: 10px !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form04-report thead {
                  display: table-header-group !important;
                }

                .form04-report tbody {
                  display: table-row-group !important;
                }

                .form04-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form04-report th,
                .form04-report td {
                  padding: 5px 3px !important;
                  border: 1px solid #000 !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                  vertical-align: middle !important;
                  box-sizing: border-box !important;
                }

                .form04-report th {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-break: normal !important;
                }

                .form04-report td {
                  font-size: 10px !important;
                  font-weight: 700 !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-break: normal !important;
                }

                .form04-report .reading-column {
                  white-space: nowrap !important;
                  word-break: keep-all !important;
                  overflow-wrap: normal !important;
                }

                .form04-report th:nth-child(1),
                .form04-report td:nth-child(1),
                .form04-report th:nth-child(2),
                .form04-report td:nth-child(2) {
                  font-weight: 900 !important;
                }

                .form04-report,
                .form04-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                .form04-report .criteria-heading {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  margin: 0 0 8px !important;
                  color: #000 !important;
                }

              }

            </style>

            <div class="form-section form04-report">

              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <p class="form04-date">
                Date: ${escapeHtml(reportDate)}
              </p>
              <p class="criteria-heading">
              Average Morrah Feeding Rate: 9.75–11 & Doffing Loss Time: < 60 seconds
              </p>

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // ==================================
                    // BUILD MAIN TABLE ROWS
                    // ==================================

                    const tableRows = shiftRecords
                      .map(item => {

                        const readingRows = Array.isArray(item.readingRows)
                          ? item.readingRows
                          : [];

                        // One row per roll

                        if (readingRows.length > 0) {

                          return readingRows.map((row: any) => `

                            <tr>

                              <td>
                                ${escapeHtml(getMachineNo(item))}
                              </td>

                              <td>
                                ${escapeHtml(getQuality(item))}
                              </td>

                              <td>
                                ${escapeHtml(getFeeder(item))}
                              </td>

                              <td>
                                ${escapeHtml(getReceiver(item))}
                              </td>

                              <td class="reading-column">
                                ${escapeHtml(getRollBuildingTime(item, row))}
                              </td>

                              <td class="reading-column">
                                ${escapeHtml(getTotalMorrahsFed(item, row))}
                              </td>

                              <td class="reading-column">
                                ${escapeHtml(getRollNo(row))}
                              </td>

                              <td class="reading-column">
                                ${escapeHtml(getMorrahFeedingRate(row))}
                              </td>

                              <td class="reading-column">
                                ${escapeHtml(getDoffingLossTime(row))}
                              </td>

                              <td>
                                ${escapeHtml(getResult(item, row))}
                              </td>

                            </tr>

                          `).join('');

                        }

                        // ==================================
                        // FALLBACK WHEN NO READING ROWS
                        // ==================================

                        return `

                          <tr>

                            <td>${escapeHtml(getMachineNo(item))}</td>

                            <td>${escapeHtml(getQuality(item))}</td>

                            <td>${escapeHtml(getFeeder(item))}</td>

                            <td>${escapeHtml(getReceiver(item))}</td>

                            <td>
                              ${escapeHtml(getRollBuildingTime(item))}
                            </td>

                            <td>
                              ${escapeHtml(getTotalMorrahsFed(item))}
                            </td>

                            <td></td>

                            <td></td>

                            <td></td>

                            <td>
                              ${escapeHtml(getResult(item))}
                            </td>

                          </tr>

                        `;

                      })
                      .join('');

                    // ==================================
                    // TOTAL ROLL COUNT
                    // ==================================

                    const totalRolls = shiftRecords.reduce(
                      (total, item) =>
                        total +
                        (
                          Array.isArray(item.readingRows)
                            ? item.readingRows.length
                            : 0
                        ),
                      0
                    );

                    // ==================================
                    // SHIFT REPORT HTML
                    // ==================================

                    return `

                      <div class="shift-section">

                        <h3 class="shift-heading">
                          Shift: ${escapeHtml(shiftId)}
                        </h3>

                        <table>

                          <thead>

                            <tr>

                              <th>Machine No</th>

                              <th>Quality</th>

                              <th>Feeder</th>

                              <th>Receiver</th>

                              <th>
                                Roll Building Time (Min)
                              </th>

                              <th>
                                Total Morrahs Feed
                              </th>

                              <th>Roll No</th>

                              <th>Morrah Feeding Rate</th>

                              <th>
                                Doffing Loss Time (Sec)
                              </th>

                              <th>Result</th>

                            </tr>

                          </thead>

                          <tbody>

                            ${
                              tableRows ||
                              `
                                <tr>
                                  <td colspan="10">
                                    No records available
                                  </td>
                                </tr>
                              `
                            }

                          </tbody>

                        </table>

                        <p style="
                          text-align: right;
                          font-size: 11px;
                          font-weight: 900;
                          margin: 6px 0 0;
                        ">

                        </p>

                      </div>

                    `;

                  })
                  .join('')
              }

            </div>

          `;
        }
        // FORM-5A: SHIFT-WISE REPORT
        if (formCode === 'FORM-05 A') {

          // Maximum reading count across all records
          const maxReadingCount = Math.max(
            0,
            ...records.map(item => item.readingRows?.length || 0)
          );

          // Reading field labels
          const readingFieldLabels: Record<string, string> = {
            nozzleSizeEmulsion: 'Nozzle Size Emulsion',
            nozzleSizeChemical: 'Nozzle Size Chemical',
            production: 'Production (kg/min)',
            flowRateEmulsion: 'Flow Rate Emulsion Kg',
            flowRateChemical: 'Flow Rate Chemical Kg',
            remarks: 'Remarks'
          };

          // Columns to exclude
          const excludedMetricKeys = [
            'machinedeliveryrpm',
            'avgproductionkgmin',
            'targetapplicationpct',
            'calapplicationchem',
            'calapplicationeml'
          ];

          // Normalize metric keys
          const normalizeMetricKey = (key: string) =>
            String(key)
              .replace(/[^a-zA-Z0-9]/g, '')
              .toLowerCase();

          // Dynamic reading metric columns
          const readingMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                (item.readingRows || []).flatMap(reading =>
                  Object.keys(reading || {})
                )
              )
            )
          ).filter(key => {
            const normalizedKey = normalizeMetricKey(key);

            return (
              normalizedKey !== 'sampleno' &&
              normalizedKey !== 'remarks' &&
              !excludedMetricKeys.includes(normalizedKey)
            );
          });

          // Fixed reading column order
          const preferredReadingOrder = [
            'nozzleSizeEmulsion',
            'nozzleSizeChemical',
            'production',
            'flowRateEmulsion',
            'flowRateChemical'
          ];

          const preferredReadingNormalized =
            preferredReadingOrder.map(normalizeMetricKey);

          const orderedReadingMetricKeys = [
            ...preferredReadingOrder.filter(key =>
              readingMetricKeys.some(
                actualKey =>
                  normalizeMetricKey(actualKey) ===
                  normalizeMetricKey(key)
              )
            ),

            ...readingMetricKeys.filter(
              actualKey =>
                !preferredReadingNormalized.includes(
                  normalizeMetricKey(actualKey)
                )
            )
          ];

          // Check whether Remarks exists
          const hasRemarksColumn = records.some(item =>
            (item.readingRows || []).some(reading =>
              Object.prototype.hasOwnProperty.call(
                reading || {},
                'remarks'
              )
            )
          );

          // Dynamic summary metric columns
          const summaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => {
            const normalizedKey = normalizeMetricKey(key);

            return (
              normalizedKey !== 'samplecount' &&
              !excludedMetricKeys.includes(normalizedKey)
            );
          });

          // Summary column order
          const getSummaryColumnPriority = (key: string) => {
            const normalizedKey = normalizeMetricKey(key);

            if (
              normalizedKey.includes('application') &&
              (
                normalizedKey.includes('emulsion') ||
                normalizedKey.includes('eml')
              ) &&
              normalizedKey.includes('pct')
            ) {
              return 1;
            }

            if (
              normalizedKey.includes('application') &&
              (
                normalizedKey.includes('chemical') ||
                normalizedKey.includes('chem')
              ) &&
              normalizedKey.includes('pct')
            ) {
              return 2;
            }

            return 3;
          };

          const orderedSummaryMetricKeys = [...summaryMetricKeys].sort(
            (a, b) =>
              getSummaryColumnPriority(a) -
              getSummaryColumnPriority(b)
          );

          // Format metric names
          const formatMetricName = (key: string) => {
            return readingFieldLabels[key] ||
              key
                .replace(/([A-Z])/g, ' $1')
                .replace(/^./, char => char.toUpperCase());
          };

          // Report date
          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // Criteria
          const criteriaText =
            'Pass / Fail decision should be made by the SQC Head for each inspection.';

          // ==========================================
          // GROUP RECORDS BY SHIFT
          // ==========================================

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Clean form title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          // ==========================================
          // HELPER: GET READING VALUE
          // ==========================================

          const getReadingValue = (
            reading: any,
            key: string
          ) => {
            const actualKey = Object.keys(reading || {}).find(
              readingKey =>
                normalizeMetricKey(readingKey) ===
                normalizeMetricKey(key)
            );

            return actualKey
              ? reading?.[actualKey] ?? ''
              : '';
          };

          // ==========================================
          // HELPER: GET SUMMARY VALUE
          // ==========================================

          const getSummaryValue = (
            summaryMetrics: any,
            key: string
          ) => {
            const actualKey = Object.keys(summaryMetrics || {}).find(
              summaryKey =>
                normalizeMetricKey(summaryKey) ===
                normalizeMetricKey(key)
            );

            return actualKey
              ? summaryMetrics?.[actualKey] ?? ''
              : '';
          };

          // ==========================================
          // HELPER: GET TEMPERATURE
          // ==========================================

          const getTemperature = (item: any) => {
            const formData = item?.formData || {};

            const temperatureKey = Object.keys(formData).find(
              key => [
                'temperature',
                'temp',
                'ambienttemperature'
              ].includes(normalizeMetricKey(key))
            );

            return temperatureKey
              ? formData[temperatureKey] ?? ''
              : '';
          };

          // ==========================================
          // HELPER: GET HUMIDITY
          // ==========================================

          const getHumidity = (item: any) => {
            const formData = item?.formData || {};

            const humidityKey = Object.keys(formData).find(
              key => [
                'relativehumidity',
                'humidity',
                'rh'
              ].includes(normalizeMetricKey(key))
            );

            return humidityKey
              ? formData[humidityKey] ?? ''
              : '';
          };

          // ==========================================
          // REPORT HTML
          // ==========================================

          return `

            <style>

              /* ==========================================
                FORM-05 A REPORT
                A4 PORTRAIT PRINT MODE
                ========================================== */

              .form-05a-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                margin: 0;
                padding: 0;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;

                page-break-before: auto;
                break-before: auto;

                page-break-inside: auto;
                break-inside: auto;
              }

              /* Report title */
              .form-05a-report h2 {
                text-align: center;
                font-size: 20px;
                font-weight: 900;
                margin: 0 0 8px;
                color: #000;
              }

              /* Date */
              .form-05a-report .form-05a-date {
                text-align: center;
                font-size: 15px;
                font-weight: 900;
                margin: 0 0 8px;
                color: #000;
              }

              /* Criteria */
              .form-05a-report .criteria-heading {
                text-align: center;
                font-size: 12px;
                font-weight: 900;
                margin: 5px 0 10px;
                line-height: 1.4;
                color: #000;
              }

              /* ==========================================
                SHIFT SECTION
                ========================================== */

              .form-05a-report .shift-section {
                width: 100%;
                max-width: 100%;
                margin-bottom: 12px;
                box-sizing: border-box;

                page-break-inside: auto !important;
                break-inside: auto !important;

                page-break-before: auto !important;
                break-before: auto !important;
              }

              /* ==========================================
                SHIFT HEADING + ENVIRONMENT DETAILS
                ========================================== */

              .form-05a-report .shift-info-row {
                display: flex;
                justify-content: space-between;
                align-items: center;
                width: 100%;
                gap: 12px;
                margin: 7px 0;
                color: #000;

                page-break-after: avoid;
                break-after: avoid;
              }

              .form-05a-report .shift-heading {
                font-size: 14px;
                font-weight: 900;
                margin: 0;
                color: #000;
                white-space: nowrap;
              }

              .form-05a-report .shift-environment {
                display: flex;
                align-items: center;
                justify-content: flex-end;
                gap: 18px;
                flex-wrap: wrap;
                font-size: 13px;
                font-weight: 900;
                color: #000;
              }

              .form-05a-report .shift-environment span {
                white-space: nowrap;
                color: #000;
              }

              /* ==========================================
                TABLE LAYOUT
                ========================================== */

              .form-05a-report table {
                width: 100%;
                max-width: 100%;
                table-layout: fixed;
                border-collapse: collapse;
                border-spacing: 0;
                font-size: 12px;
                box-sizing: border-box;

                page-break-inside: auto;
                break-inside: auto;
              }

              /* Repeat headers */
              .form-05a-report thead {
                display: table-header-group;
              }

              .form-05a-report tbody {
                display: table-row-group;
              }

              /* Keep individual rows together */
              .form-05a-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form-05a-report th,
              .form-05a-report td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                box-sizing: border-box;
                color: #000;
                line-height: 1.3;
              }

              /* Column headers */
              .form-05a-report th {
                font-size: 11px;
                font-weight: 900;
                color: #000;
                background: #fff;
              }

              /* Table data */
              .form-05a-report td {
                font-size: 12px;
                font-weight: 800;
                color: #000;
              }

              /* Total */
              .form-05a-report .total {
                text-align: right;
                font-size: 12px;
                font-weight: 900;
                margin: 7px 0 0;
                color: #000;
              }

              /* ==========================================
                A4 PORTRAIT PRINT SETTINGS
                ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                html,
                body {
                  width: 210mm !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form-05a-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                  color: #000 !important;

                  page-break-before: auto !important;
                  break-before: auto !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* Report title */
                .form-05a-report h2 {
                  font-size: 18px !important;
                  font-weight: 900 !important;
                  margin: 0 0 7px !important;
                  color: #000 !important;
                }

                /* Date */
                .form-05a-report .form-05a-date {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 0 0 7px !important;
                  color: #000 !important;
                }

                /* Criteria */
                .form-05a-report .criteria-heading {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  margin: 5px 0 8px !important;
                  line-height: 1.3 !important;
                  color: #000 !important;
                }

                /* Shift section */
                .form-05a-report .shift-section {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin-bottom: 9px !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                }

                /* Shift and environment on same line */
                .form-05a-report .shift-info-row {
                  display: flex !important;
                  justify-content: space-between !important;
                  align-items: center !important;
                  width: 100% !important;
                  gap: 8px !important;
                  margin: 6px 0 5px !important;

                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form-05a-report .shift-heading {
                  font-size: 13px !important;
                  font-weight: 900 !important;
                  margin: 0 !important;
                  white-space: nowrap !important;
                  color: #000 !important;
                }

                .form-05a-report .shift-environment {
                  display: flex !important;
                  justify-content: flex-end !important;
                  align-items: center !important;
                  gap: 15px !important;
                  flex-wrap: nowrap !important;
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                }

                .form-05a-report .shift-environment span {
                  white-space: nowrap !important;
                  color: #000 !important;
                }

                /* Table sizing */
                .form-05a-report table {
                  width: 100% !important;
                  max-width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  border-spacing: 0 !important;
                  font-size: 11px !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* Repeat headers */
                .form-05a-report thead {
                  display: table-header-group !important;
                }

                .form-05a-report tbody {
                  display: table-row-group !important;
                }

                /* Keep rows together */
                .form-05a-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* Table cells */
                .form-05a-report th,
                .form-05a-report td {
                  border: 1px solid #000 !important;
                  padding: 5px 3px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  line-height: 1.3 !important;
                  box-sizing: border-box !important;
                  color: #000 !important;
                }

                /* Column headers */
                .form-05a-report th {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  background: #fff !important;
                }

                /* Table data */
                .form-05a-report td {
                  font-size: 11px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                }

                /* Total */
                .form-05a-report .total {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                }

                /* Force black print output */
                .form-05a-report,
                .form-05a-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form-05a-report">

              <!-- FORM TITLE -->
              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- REPORT DATE -->
              <p class="form-05a-date">
                Date: ${escapeHtml(reportDate)}
              </p>

              <!-- CRITERIA -->
              <p class="criteria-heading">
                ${escapeHtml(criteriaText)}
              </p>

              <!-- SHIFT-WISE REPORT -->
              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // Get environment values from first record of shift
                    const shiftTemperature = getTemperature(
                      shiftRecords[0]
                    );

                    const shiftHumidity = getHumidity(
                      shiftRecords[0]
                    );

                    return `

                      <div class="shift-section">

                        <!-- SHIFT + TEMPERATURE + HUMIDITY -->
                        <div class="shift-info-row">

                          <h3 class="shift-heading">
                            Shift: ${escapeHtml(shiftId)}
                          </h3>

                          <div class="shift-environment">

                            <span>
                              Temperature:
                              ${escapeHtml(shiftTemperature)}
                            </span>

                            <span>
                              Humidity:
                              ${escapeHtml(shiftHumidity)}
                            </span>

                          </div>

                        </div>

                        <!-- SHIFT TABLE -->
                        <table class="form-05a-table">

                          <thead>

                            <!-- MAIN HEADER -->
                            <tr>

                              <th rowspan="2">
                                Machine No
                              </th>
                              <th rowspan="2">
                                Quality
                              </th>

                              ${
                                maxReadingCount > 0 &&
                                orderedReadingMetricKeys.length > 0
                                  ? `
                                    <th colspan="${
                                      maxReadingCount *
                                      orderedReadingMetricKeys.length
                                    }">
                                      Readings
                                    </th>
                                  `
                                  : ''
                              }

                              ${
                                orderedSummaryMetricKeys.length > 0
                                  ? `
                                    <th colspan="${orderedSummaryMetricKeys.length}">
                                      Summary
                                    </th>
                                  `
                                  : ''
                              }

                              ${
                                hasRemarksColumn
                                  ? `<th rowspan="2">Remarks</th>`
                                  : ''
                              }

                            </tr>

                            <!-- SECOND HEADER -->
                            <tr>

                              ${
                                Array.from(
                                  { length: maxReadingCount },
                                  () =>
                                    orderedReadingMetricKeys.map(key => `
                                      <th>
                                        ${escapeHtml(formatMetricName(key))}
                                      </th>
                                    `).join('')
                                ).join('')
                              }

                              ${
                                orderedSummaryMetricKeys.map(key => `
                                  <th>
                                    ${escapeHtml(formatMetricName(key))}
                                  </th>
                                `).join('')
                              }

                            </tr>

                          </thead>

                          <tbody>

                            ${
                              shiftRecords.map(item => `

                                <tr>

                                  <!-- MACHINE NUMBER -->
                                  <td>
                                    ${escapeHtml(
                                      item.formData?.machineNo ?? ''
                                    )}
                                  </td>
                                  <!-- MACHINE NUMBER -->
                                  <td>
                                    ${escapeHtml(
                                      item.formData?.quality ?? ''
                                    )}
                                  </td>

                                  <!-- READING VALUES -->
                                  ${
                                    Array.from(
                                      { length: maxReadingCount },
                                      (_, index) => {
                                        const reading =
                                          item.readingRows?.[index];

                                        return orderedReadingMetricKeys.map(key => `
                                          <td>
                                            ${escapeHtml(
                                              getReadingValue(reading, key)
                                            )}
                                          </td>
                                        `).join('');
                                      }
                                    ).join('')
                                  }

                                  <!-- SUMMARY VALUES -->
                                  ${
                                    orderedSummaryMetricKeys.map(key => `
                                      <td>
                                        ${escapeHtml(
                                          getSummaryValue(
                                            item.summaryMetrics,
                                            key
                                          )
                                        )}
                                      </td>
                                    `).join('')
                                  }

                                  <!-- REMARKS -->
                                  ${
                                    hasRemarksColumn
                                      ? `
                                        <td>
                                          ${escapeHtml(
                                            (item.readingRows || [])
                                              .map(reading =>
                                                reading?.remarks ?? ''
                                              )
                                              .filter(Boolean)
                                              .join(', ')
                                          )}
                                        </td>
                                      `
                                      : ''
                                  }

                                </tr>

                              `).join('')
                            }

                          </tbody>

                        </table>

                      </div>

                    `;
                  }).join('')
              }

            </div>
          `;
        }
        // FORM-5B: SHIFT-WISE REPORT    
        if (formCode === 'FORM-05 B') {

          // Safe data handling
          const safeRecords = Array.isArray(records) ? records : [];

          const safeReadingRows = (item: any): any[] => {
            return Array.isArray(item?.readingRows)
              ? item.readingRows
              : [];
          };

          const safeSummaryMetrics = (item: any): Record<string, any> => {
            return (
              item?.summaryMetrics &&
              typeof item.summaryMetrics === 'object' &&
              !Array.isArray(item.summaryMetrics)
            )
              ? item.summaryMetrics
              : {};
          };

          // --------------------------------------------------
          // READING FIELD LABELS
          // --------------------------------------------------

          const readingFieldLabels: Record<string, string> = {
            sampleNo: 'Sample No',
            quality: 'Quality',
            stability: 'Stability',
            'observedOil%inEmulsion': 'Observed Oil % in Emulsion',
            'standardoil%inEmulsion': 'Standard Oil % in Emulsion',
            observedOilinEmulsion: 'Observed Oil % in Emulsion',
            standardoilinEmulsion: 'Standard Oil % in Emulsion',
            remarks: 'Remarks'
          };

          // Preferred reading column order
          const preferredReadingKeys = [
            'sampleNo',
            'quality',
            'stability',
            'observedOil%inEmulsion',
            'standardoil%inEmulsion',
            'observedOilinEmulsion',
            'standardoilinEmulsion',
            'remarks'
          ];

          // --------------------------------------------------
          // COLLECT ALL READING KEYS
          // --------------------------------------------------

          const allAvailableReadingKeys = Array.from(
            new Set(
              safeRecords.flatMap(item =>
                safeReadingRows(item).flatMap(reading =>
                  Object.keys(
                    reading && typeof reading === 'object'
                      ? reading
                      : {}
                  )
                )
              )
            )
          );

          // Fixed columns first, followed by dynamic columns
          const readingKeys = [
            ...preferredReadingKeys.filter(key =>
              allAvailableReadingKeys.includes(key)
            ),
            ...allAvailableReadingKeys.filter(key =>
              !preferredReadingKeys.includes(key)
            )
          ];

          // --------------------------------------------------
          // SUMMARY METRICS
          // --------------------------------------------------

          const summaryMetricKeys = Array.from(
            new Set(
              safeRecords.flatMap(item =>
                Object.keys(safeSummaryMetrics(item))
              )
            )
          ).filter(key => key !== 'sampleCount');

          // --------------------------------------------------
          // FORMAT METRIC NAMES
          // --------------------------------------------------

          const formatMetricName = (key: string) => {
            return readingFieldLabels[key] ||
              key
                .replace(/([A-Z])/g, ' $1')
                .replace(/^./, char => char.toUpperCase());
          };

          // --------------------------------------------------
          // INSPECTION DATE
          // --------------------------------------------------

          const firstRecord = safeRecords[0];

          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // CRITERIA
          // --------------------------------------------------

          const criteriaText =
            'Pass / Fail decision should be made by the SQC Head for each inspection.';

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = safeRecords.reduce((acc, item) => {
            const shiftId = item?.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof safeRecords>);

          // --------------------------------------------------
          // CLEAN FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = String(formTitle || '')
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `

            <style>

              /* ==========================================
                FORM-05 B REPORT
                A4 PORTRAIT PRINT MODE
                ========================================== */

              .form-05b-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                margin: 0;
                padding: 0;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;

                /* Prevent unwanted first-page blank */
                page-break-before: auto;
                break-before: auto;

                /* Allow natural page flow */
                page-break-inside: auto;
                break-inside: auto;
              }

              /* Report title */
              .form-05b-report h2 {
                text-align: center;
                font-size: 16px;
                font-weight: 900;
                margin: 0 0 6px;
                color: #000;
              }

              /* Inspection date */
              .form-05b-report .form-05b-date {
                text-align: center;
                font-size: 13px;
                font-weight: 800;
                margin: 0 0 8px;
                color: #000;
              }

              /* Criteria */
              .form-05b-report .criteria-heading {
                text-align: center;
                font-size: 11px;
                font-weight: 800;
                margin: 4px 0 10px;
                line-height: 1.5;
                color: #000;
              }

              /* ==========================================
                SHIFT SECTION
                Allow natural page breaking
                ========================================== */

              .form-05b-report .shift-section {
                width: 100%;
                margin-bottom: 10px;

                page-break-inside: auto !important;
                break-inside: auto !important;

                page-break-before: auto !important;
                break-before: auto !important;
              }

              /* Shift heading */
              .form-05b-report .shift-heading {
                font-size: 12px;
                font-weight: 900;
                margin: 6px 0;

                page-break-after: avoid;
                break-after: avoid;

                color: #000;
              }

              /* ==========================================
                TABLE
                ========================================== */

              .form-05b-report table {
                width: 100%;
                max-width: 100%;
                table-layout: fixed;
                border-collapse: collapse;
                border-spacing: 0;
                font-size: 12px;
                color: #000;

                page-break-inside: auto;
                break-inside: auto;
              }

              /* Repeat headers on subsequent pages */
              .form-05b-report thead {
                display: table-header-group;
              }

              .form-05b-report tbody {
                display: table-row-group;
              }

              /* Keep individual rows together */
              .form-05b-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form-05b-report th,
              .form-05b-report td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                box-sizing: border-box;
                color: #000;
              }

              /* Column headers */
              .form-05b-report th {
                font-size: 12px;
                font-weight: 900;
                line-height: 1.3;
              }

              /* Table data */
              .form-05b-report td {
                font-size: 12px;
                font-weight: 800;
                line-height: 1.35;
              }

              .form-05b-report .reading-cell {
                vertical-align: middle;
              }

              .form-05b-report .summary-cell {
                vertical-align: middle;
              }

              /* Total */
              .form-05b-report .total {
                text-align: right;
                font-size: 11px;
                font-weight: 900;
                margin: 4px 0 0;
                color: #000;
              }

              /* ==========================================
                PRINT SETTINGS
                ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form-05b-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-size: 11px !important;
                  color: #000 !important;

                  /* Critical pagination fix */
                  page-break-before: auto !important;
                  break-before: auto !important;

                  page-break-inside: auto !important;
                  break-inside: auto !important;

                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

                /* Report title */
                .form-05b-report h2 {
                  font-size: 16px !important;
                  font-weight: 900 !important;
                  margin: 0 0 6px !important;
                  color: #000 !important;
                }

                /* Inspection date */
                .form-05b-report .form-05b-date {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  margin: 0 0 6px !important;
                  color: #000 !important;
                }

                /* Criteria */
                .form-05b-report .criteria-heading {
                  font-size: 10px !important;
                  font-weight: 800 !important;
                  margin: 0 0 7px !important;
                  color: #000 !important;
                }

                /* ======================================
                  SHIFT SECTION PAGINATION FIX
                  ====================================== */

                .form-05b-report .shift-section {
                  width: 100% !important;
                  margin-bottom: 10px !important;

                  /* Do not move complete shift to page 2 */
                  page-break-inside: auto !important;
                  break-inside: auto !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                }

                /* Shift heading */
                .form-05b-report .shift-heading {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  margin: 6px 0 4px !important;

                  page-break-after: avoid !important;
                  break-after: avoid !important;

                  color: #000 !important;
                }

                /* Table */
                .form-05b-report table {
                  width: 100% !important;
                  max-width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  font-size: 11px !important;
                  color: #000 !important;

                  /* Allow table to continue naturally */
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* Repeat table headers */
                .form-05b-report thead {
                  display: table-header-group !important;
                }

                .form-05b-report tbody {
                  display: table-row-group !important;
                }

                /* Keep individual reading rows together */
                .form-05b-report table tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* Table cells */
                .form-05b-report th,
                .form-05b-report td {
                  padding: 4px 2px !important;
                  border: 1px solid #000 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  color: #000 !important;
                  vertical-align: middle !important;
                  box-sizing: border-box !important;
                }

                /* Column headers */
                .form-05b-report th {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                  line-height: 1.3 !important;
                }

                /* Table data */
                .form-05b-report td {
                  font-size: 11px !important;
                  font-weight: 800 !important;
                  line-height: 1.35 !important;
                }

                /* Reading cells */
                .form-05b-report .reading-cell {
                  vertical-align: middle !important;
                }

                /* Summary cells */
                .form-05b-report .summary-cell {
                  vertical-align: middle !important;
                }

                /* Total */
                .form-05b-report .total {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                }

                /* Force black print output */
                .form-05b-report,
                .form-05b-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form-05b-report">

              <!-- FORM TITLE -->
              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- INSPECTION DATE -->
              <p class="form-05b-date">
                Date: ${escapeHtml(reportDate)}
              </p>

              <!-- CRITERIA -->
              <p class="criteria-heading">
                ${escapeHtml(criteriaText)}
              </p>

              <!-- SHIFT-WISE REPORT -->
              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <h3 class="shift-heading">
                        Shift: ${escapeHtml(shiftId)}
                      </h3>

                      <table class="form-05b-table">

                        <thead>

                          <!-- FIRST HEADER ROW -->
                          <tr>
                            ${
                              summaryMetricKeys.length > 0
                                ? `
                                  <th colspan="${summaryMetricKeys.length}">
                                    Summary
                                  </th>
                                `
                                : ''
                            }
                          </tr>

                          <!-- SECOND HEADER ROW -->
                          <tr>

                            ${
                              readingKeys.map(key => `
                                <th>
                                  ${escapeHtml(formatMetricName(key))}
                                </th>
                              `).join('')
                            }

                            ${
                              summaryMetricKeys.map(key => `
                                <th>
                                  ${escapeHtml(formatMetricName(key))}
                                </th>
                              `).join('')
                            }

                          </tr>

                        </thead>

                        <tbody>

                          ${
                            shiftRecords.map(item => {

                              // Get ALL reading rows for this inspection
                              const itemReadingRows = safeReadingRows(item);

                              // Keep at least one row if readings are empty
                              const rowsToDisplay =
                                itemReadingRows.length > 0
                                  ? itemReadingRows
                                  : [{}];

                              const summary = safeSummaryMetrics(item);

                              return rowsToDisplay.map(
                                (reading, index) => {

                                  const safeReading =
                                    reading &&
                                    typeof reading === 'object'
                                      ? reading
                                      : {};

                                  return `
                                    <tr>

                                      <!-- READING DATA -->
                                      ${
                                        readingKeys.map(key => `
                                          <td class="reading-cell">
                                            ${escapeHtml(
                                              safeReading[key] ?? ''
                                            )}
                                          </td>
                                        `).join('')
                                      }

                                      <!-- SUMMARY: SHOW ONCE USING ROWSPAN -->
                                      ${
                                        index === 0
                                          ? summaryMetricKeys.map(key => `
                                              <td
                                                class="summary-cell"
                                                rowspan="${rowsToDisplay.length}"
                                              >
                                                ${escapeHtml(
                                                  summary[key] ?? ''
                                                )}
                                              </td>
                                            `).join('')
                                          : ''
                                      }

                                    </tr>
                                  `;
                                }
                              ).join('');

                            }).join('')
                          }

                        </tbody>

                      </table>

                    </div>

                  `).join('')
              }

            </div>
          `;
        }
        // FORM-6: SHIFT-WISE REPORT
        if (formCode === 'FORM-06') {

          // Maximum reading count across all records
          const maxReadingCount = Math.max(
            0,
            ...records.map(item => item.readingRows?.length || 0)
          );

          // Required summary column order
          const summaryColumnOrder = [
            {
              label: 'Avg Observed Weight Lbs',
              pattern: /avg.*observed.*weight|observed.*weight.*avg/i
            },
            {
              label: 'Avg Converted Lbs',
              pattern: /avg.*converted.*lbs|converted.*lbs.*avg/i
            },
            {
              label: 'Converted Range',
              pattern: /converted.*range/i
            },
            {
              label: 'CV Percent',
              pattern: /cv/i
            },
            {
              label: 'Standard Sliver Weight',
              pattern: /standard.*sliver.*weight/i
            }
          ];

          // Get all dynamic summary metric keys
          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => key !== 'sampleCount');

          // Arrange summary columns in required order
          const summaryMetricKeys = [
            ...summaryColumnOrder
              .map(column =>
                allSummaryMetricKeys.find(key =>
                  column.pattern.test(key)
                )
              )
              .filter((key): key is string => Boolean(key)),

            ...allSummaryMetricKeys.filter(key =>
              !summaryColumnOrder.some(column =>
                column.pattern.test(key)
              )
            )
          ];

          // Format summary metric names
          const formatMetricName = (key: string) => {
            const normalizedKey = String(key)
              .trim()
              .replace(/\s+/g, '')
              .toLowerCase();

            const customNames: Record<string, string> = {
              avgobservedweightlbs: 'Avg Obs. Wt (Lbs)',
              avgconvertedlbs: 'Avg Conv. Lbs',
              convertedrange: 'Conv. Range',
              cvpercent: 'CV %',
              standardsliverweight: 'Std. Sliver Wt'
            };

            if (customNames[normalizedKey]) {
              return customNames[normalizedKey];
            }

            return String(key)
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, char => char.toUpperCase());
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Find CV and Converted Lbs summary keys dynamically
          const cvKey = summaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          const convertedLbsKey = summaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg|converted.*lbs/i.test(key)
          );

          // Date
          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Remove prefixes from title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          return `

            <style>

              /* ==========================================
                FORM-06 REPORT
                A4 PORTRAIT PRINT LAYOUT
                ========================================== */

              .form06-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;

                page-break-before: auto !important;
                break-before: auto !important;
                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              /* REPORT TITLE */

              .form06-report h2 {
                text-align: center;
                font-size: 19px;
                font-weight: 900;
                margin: 0 0 8px;
                color: #000;
              }

              /* DATE */

              .form06-report .form06-date {
                text-align: center;
                font-size: 15px;
                font-weight: 900;
                margin: 0 0 12px;
                color: #000;
              }

              /* CRITERIA */

              .form06-report .criteria-heading {
                text-align: center;
                font-size: 13px;
                font-weight: 900;
                margin: 5px 0 10px;
                color: #000;
              }

              /* SHIFT SECTION */

              .form06-report .shift-section {
                width: 100%;
                margin-bottom: 12px;

                page-break-before: auto !important;
                break-before: auto !important;
                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              .form06-report .shift-heading {
                font-size: 15px;
                font-weight: 900;
                margin: 8px 0 6px;
                color: #000;
              }

              /* ==========================================
                MAIN TABLE
                ========================================== */

              .form06-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: auto;
                font-size: 12px;

                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              .form06-report thead {
                display: table-header-group;
              }

              .form06-report tbody {
                display: table-row-group;
              }

              .form06-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form06-report th,
              .form06-report td {
                border: 1px solid #000;
                padding: 6px 4px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.3;
              }

              /* TABLE HEADERS */

              .form06-report th {
                font-size: 12px;
                font-weight: 900;
                color: #000;
                white-space: normal;
                overflow-wrap: normal;
                word-break: normal;
                line-height: 1.3;
              }

              /* TABLE DATA */

              .form06-report td {
                font-size: 12px;
                font-weight: 700;
                color: #000;
                white-space: normal;
                overflow-wrap: normal;
                word-break: normal;
                line-height: 1.3;
              }

              /* QUALITY COLUMN */

              .form06-report th:nth-child(2),
              .form06-report td:nth-child(2) {
                font-weight: 900;
              }

              /* READING VALUES */

              .form06-report .reading-column {
                white-space: nowrap;
                word-break: keep-all;
                overflow-wrap: normal;
              }

              /* SUMMARY HEADERS */

              .form06-report .summary-column {
                font-size: 11px;
                font-weight: 900;
                white-space: normal;
                overflow-wrap: normal;
                word-break: normal;
                line-height: 1.25;
                padding: 6px 3px;
              }

              /* AVERAGE ROW */

              .form06-report .average-row {
                font-weight: 900;
                background-color: #f2f2f2;
                border-top: 2px solid #000;
              }

              .form06-report .average-row td {
                font-size: 12px;
                font-weight: 900;
                color: #000;
              }

              .form06-report .average-label {
                text-align: right;
                font-weight: 900;
                white-space: nowrap;
              }

              /* ==========================================
                PRINT SETTINGS
                ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form06-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  color: #000 !important;
                  font-size: 12px !important;
                  font-family: Arial, Helvetica, sans-serif !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* REPORT TITLE */

                .form06-report h2 {
                  font-size: 18px !important;
                  font-weight: 900 !important;
                  margin: 0 0 7px !important;
                  color: #000 !important;
                }

                /* DATE */

                .form06-report .form06-date {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 0 0 9px !important;
                  color: #000 !important;
                }

                /* CRITERIA */

                .form06-report .criteria-heading {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  margin: 0 0 8px !important;
                  color: #000 !important;
                }

                /* SHIFT SECTION */

                .form06-report .shift-section {
                  width: 100% !important;
                  margin-bottom: 10px !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* SHIFT HEADING */

                .form06-report .shift-heading {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 7px 0 5px !important;
                  color: #000 !important;

                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                /* TABLE */

                .form06-report table {
                  width: 100% !important;
                  table-layout: auto !important;
                  border-collapse: collapse !important;
                  font-size: 11px !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* REPEAT TABLE HEADER ON NEW PAGES */

                .form06-report thead {
                  display: table-header-group !important;
                }

                .form06-report tbody {
                  display: table-row-group !important;
                }

                /* TABLE ROWS */

                .form06-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* CELLS */

                .form06-report th,
                .form06-report td {
                  padding: 5px 3px !important;
                  border: 1px solid #000 !important;
                  color: #000 !important;
                  line-height: 1.3 !important;
                  vertical-align: middle !important;
                  box-sizing: border-box !important;
                }

                /* HEADERS */

                .form06-report th {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: normal !important;
                  word-break: normal !important;
                  line-height: 1.3 !important;
                }

                /* DATA */

                .form06-report td {
                  font-size: 11px !important;
                  font-weight: 700 !important;
                  color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: normal !important;
                  word-break: normal !important;
                  line-height: 1.3 !important;
                }

                /* NUMERIC READING VALUES */

                .form06-report .reading-column {
                  white-space: nowrap !important;
                  word-break: keep-all !important;
                  overflow-wrap: normal !important;
                }

                /* SUMMARY HEADERS */

                .form06-report .summary-column {
                  font-size: 10.5px !important;
                  font-weight: 900 !important;
                  line-height: 1.25 !important;
                  padding: 5px 2px !important;
                  white-space: normal !important;
                  overflow-wrap: normal !important;
                  word-break: normal !important;
                }

                /* QUALITY COLUMN */

                .form06-report th:nth-child(2),
                .form06-report td:nth-child(2) {
                  font-weight: 900 !important;
                }

                /* AVERAGE ROW */

                .form06-report .average-row,
                .form06-report .average-row td {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                }

                .form06-report .average-label {
                  text-align: right !important;
                  font-weight: 900 !important;
                  white-space: nowrap !important;
                }

                /* BLACK TEXT IN SAVED PDF */

                .form06-report,
                .form06-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
              }

            </style>

            <div class="form-section form06-report">

              <!-- FORM TITLE -->

              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- DATE -->

              <p class="form06-date">
                Date: ${escapeHtml(reportDate)}
              </p>

              <!-- CRITERIA -->

              ${
                criteria ? `
                  <p class="criteria-heading">
                    ${escapeHtml(criteria.averageLabel)}:
                    ${escapeHtml(criteria.minAverage)} -
                    ${escapeHtml(criteria.maxAverage)}
                    &nbsp; | &nbsp;
                    Standard CV %:
                    ${escapeHtml(criteria.maxCv)}
                  </p>
                ` : ''
              }

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // Group records by quality inside each shift
                    const qualityGroups = shiftRecords.reduce((acc, item) => {
                      const quality = item.formData?.quality || 'Unassigned';

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;
                    }, {} as Record<string, typeof records>);

                    return `
                      <div class="shift-section">

                        <h3 class="shift-heading">
                          Shift: ${escapeHtml(shiftId)}
                        </h3>

                        <table>

                          <thead>

                            <tr>
                              <th rowspan="2">Machine No</th>
                              <th rowspan="2">Quality</th>

                              ${
                                maxReadingCount > 0 ? `
                                  <th colspan="${maxReadingCount}">
                                    Observed Wt(gm/5y)
                                  </th>
                                ` : ''
                              }

                              <th rowspan="2">MR %</th>

                              ${
                                summaryMetricKeys.length > 0 ? `
                                  <th colspan="${summaryMetricKeys.length}">
                                    Summary
                                  </th>
                                ` : ''
                              }

                              <th rowspan="2">Result</th>
                            </tr>

                            <tr>

                              ${
                                Array.from(
                                  { length: maxReadingCount },
                                  (_, index) => `
                                    <th class="reading-column">
                                      (${index + 1})
                                    </th>
                                  `
                                ).join('')
                              }

                              ${
                                summaryMetricKeys.map(key => `
                                  <th class="summary-column">
                                    ${escapeHtml(formatMetricName(key))}
                                  </th>
                                `).join('')
                              }

                            </tr>

                          </thead>

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // Normal data rows
                                  const dataRows = qualityRecords.map(item => `
                                    <tr>

                                      <td>
                                        ${escapeHtml(item.formData?.machineNo)}
                                      </td>

                                      <td>
                                        ${escapeHtml(item.formData?.quality)}
                                      </td>

                                      ${
                                        Array.from(
                                          { length: maxReadingCount },
                                          (_, index) => `
                                            <td class="reading-column">
                                              ${escapeHtml(
                                                item.readingRows?.[index]?.observedWeightLbs
                                              )}
                                            </td>
                                          `
                                        ).join('')
                                      }

                                      <td>
                                        ${escapeHtml(item.formData?.observedMR)}
                                      </td>

                                      ${
                                        summaryMetricKeys.map(key => `
                                          <td>
                                            ${escapeHtml(
                                              item.summaryMetrics?.[key]
                                            )}
                                          </td>
                                        `).join('')
                                      }

                                      <td>
                                        ${escapeHtml(item.result)}
                                      </td>

                                    </tr>
                                  `).join('');

                                  // Average row only when multiple records exist
                                  const averageRow = qualityRecords.length > 1 ? `
                                    <tr class="average-row">

                                      <td
                                        colspan="${3 + maxReadingCount}"
                                        class="average-label"
                                      >
                                        Average - ${escapeHtml(quality)}
                                      </td>

                                      ${
                                        summaryMetricKeys.map(key => {

                                          let averageValue = '';

                                          // Average CV Percent
                                          if (key === cvKey) {
                                            averageValue = calculateAverage(
                                              qualityRecords.map(item =>
                                                item.summaryMetrics?.[key]
                                              )
                                            );
                                          }

                                          // Average Converted Lbs
                                          if (key === convertedLbsKey) {
                                            averageValue = calculateAverage(
                                              qualityRecords.map(item =>
                                                item.summaryMetrics?.[key]
                                              )
                                            );
                                          }

                                          return `
                                            <td>
                                              ${escapeHtml(averageValue)}
                                            </td>
                                          `;
                                        }).join('')
                                      }

                                      <td></td>

                                    </tr>
                                  ` : '';

                                  return dataRows + averageRow;

                                }).join('')
                            }

                          </tbody>

                        </table>

                      </div>
                    `;
                  }).join('')
              }

            </div>
          `;
        }
        // FORM-7: SHIFT-WISE REPORT
        if (formCode === 'FORM-07') {

          // Maximum reading count across all records
          const maxReadingCount = Math.max(
            0,
            ...records.map(item => item.readingRows?.length || 0)
          );

          // Required summary column order
          const summaryColumnOrder = [
            {
              label: 'Avg Observed Weight Lbs',
              pattern: /avg.*observed.*weight|observed.*weight.*avg/i
            },
            {
              label: 'Avg Converted Lbs',
              pattern: /avg.*converted.*lbs|converted.*lbs.*avg/i
            },
            {
              label: 'Converted Range',
              pattern: /converted.*range/i
            },
            {
              label: 'CV Percent',
              pattern: /cv/i
            },
            {
              label: 'Standard Sliver Weight',
              pattern: /standard.*sliver.*weight/i
            }
          ];

          // Get all dynamic summary metric keys
          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => key !== 'sampleCount');

          // Arrange summary columns in required order
          const summaryMetricKeys = [
            ...summaryColumnOrder
              .map(column =>
                allSummaryMetricKeys.find(key =>
                  column.pattern.test(key)
                )
              )
              .filter((key): key is string => Boolean(key)),

            // Keep additional summary columns after specified columns
            ...allSummaryMetricKeys.filter(key =>
              !summaryColumnOrder.some(column =>
                column.pattern.test(key)
              )
            )
          ];

          // Format summary metric names
          const formatMetricName = (key: string) => {
            const customNames: Record<string, string> = {
              avgObservedWeightLbs: 'Avg Observed Weight Lbs',
              avgConvertedLbs: 'Avg Converted Lbs',
              convertedRange: 'Converted Range',
              cvPercent: 'CV Percent',
              standardSliverWeight: 'Standard Sliver Weight'
            };

            if (customNames[key]) {
              return customNames[key];
            }

            return key
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, char => char.toUpperCase());
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Find CV and Converted Lbs summary keys dynamically
          const cvKey = summaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          const convertedLbsKey = summaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg|converted.*lbs/i.test(key)
          );

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Remove prefixes from title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          return `
            <div class="form-section">

              <h2 style="text-align: center;">
                ${escapeHtml(formCode)} - ${escapeHtml(displayFormTitle)}
              </h2>

              ${criteria ? `
                <p style="text-align: center; font-size: 12px; font-weight: bold;">
                  ${escapeHtml(criteria.averageLabel)}:
                  ${criteria.minAverage} - ${criteria.maxAverage}
                  &nbsp; | &nbsp;
                  Standard CV %: ${criteria.maxCv}
                </p>
              ` : ''}

              ${Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => {

                  // Group records by quality inside each shift
                  const qualityGroups = shiftRecords.reduce((acc, item) => {
                    const quality = item.formData?.quality || 'Unassigned';

                    if (!acc[quality]) {
                      acc[quality] = [];
                    }

                    acc[quality].push(item);

                    return acc;
                  }, {} as Record<string, typeof records>);

                  return `
                    <div class="shift-section">

                      <h3 class="shift-heading">
                        Shift: ${escapeHtml(shiftId)}
                      </h3>

                      <table style="table-layout: auto;">

                        <thead>
                          <tr>
                            <th rowspan="2">Machine No</th>
                            <th rowspan="2">Quality</th>
                            <th rowspan="2">MR %</th>

                            ${maxReadingCount > 0 ? `
                              <th colspan="${maxReadingCount}"
                                  style="white-space: nowrap;">
                                Observed Wt
                              </th>
                            ` : ''}

                            ${summaryMetricKeys.length > 0 ? `
                              <th colspan="${summaryMetricKeys.length}">
                                Summary
                              </th>
                            ` : ''}

                            <th rowspan="2">Result</th>
                          </tr>

                          <tr>
                            ${Array.from(
                              { length: maxReadingCount },
                              (_, index) => `
                                <th>(${index + 1})</th>
                              `
                            ).join('')}

                            ${summaryMetricKeys.map(key => `
                              <th>
                                ${escapeHtml(formatMetricName(key))}
                              </th>
                            `).join('')}
                          </tr>
                        </thead>

                        <tbody>

                          ${Object.entries(qualityGroups)
                            .map(([quality, qualityRecords]) => {

                              // Normal data rows
                              const dataRows = qualityRecords.map(item => `
                                <tr>

                                  <td>
                                    ${escapeHtml(item.formData?.machineNo)}
                                  </td>

                                  <td>
                                    ${escapeHtml(item.formData?.quality)}
                                  </td>

                                  <td>
                                    ${escapeHtml(item.formData?.observedMR)}
                                  </td>

                                  ${Array.from(
                                    { length: maxReadingCount },
                                    (_, index) => `
                                      <td style="white-space: nowrap;">
                                        ${escapeHtml(
                                          item.readingRows?.[index]?.observedWeightLbs
                                        )}
                                      </td>
                                    `
                                  ).join('')}

                                  ${summaryMetricKeys.map(key => `
                                    <td>
                                      ${escapeHtml(item.summaryMetrics?.[key])}
                                    </td>
                                  `).join('')}

                                  <td>
                                    ${escapeHtml(item.result)}
                                  </td>

                                </tr>
                              `).join('');

                              // Add average row only when multiple records exist
                              const averageRow = qualityRecords.length > 1 ? `
                                <tr style="
                                  font-weight: bold;
                                  background-color: #f2f2f2;
                                  border-top: 2px solid #555;
                                ">

                                  <td colspan="${3 + maxReadingCount}"
                                      style="text-align: right;">
                                    Average - ${escapeHtml(quality)}
                                  </td>

                                  ${summaryMetricKeys.map(key => {

                                    let averageValue = '';

                                    // Average CV Percent
                                    if (key === cvKey) {
                                      averageValue = calculateAverage(
                                        qualityRecords.map(item =>
                                          item.summaryMetrics?.[key]
                                        )
                                      );
                                    }

                                    // Average Converted Lbs
                                    if (key === convertedLbsKey) {
                                      averageValue = calculateAverage(
                                        qualityRecords.map(item =>
                                          item.summaryMetrics?.[key]
                                        )
                                      );
                                    }

                                    return `
                                      <td>
                                        ${escapeHtml(averageValue)}
                                      </td>
                                    `;
                                  }).join('')}

                                  <td></td>

                                </tr>
                              ` : '';

                              return dataRows + averageRow;

                            }).join('')}

                        </tbody>

                      </table>

                      <p class="total">
                        Total Records: ${shiftRecords.length}
                      </p>

                    </div>
                  `;
                }).join('')}

            </div>
          `;
        }
        // FORM-8: SHIFT-WISE REPORT
        if (formCode === 'FORM-08') {

          // Inspection date
          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // Maximum reading count across all records
          const maxReadingCount = Math.max(
            0,
            ...records.map(item => item.readingRows?.length || 0)
          );

          // Required summary column order
          const summaryColumnOrder = [
            {
              label: 'Avg Observed Weight Lbs',
              pattern: /avg.*observed.*weight|observed.*weight.*avg/i
            },
            {
              label: 'Avg Converted Lbs',
              pattern: /avg.*converted.*lbs|converted.*lbs.*avg/i
            },
            {
              label: 'Converted Range',
              pattern: /converted.*range/i
            },
            {
              label: 'CV Percent',
              pattern: /cv/i
            },
            {
              label: 'Standard Sliver Weight',
              pattern: /standard.*sliver.*weight/i
            }
          ];

          // Get all dynamic summary metric keys
          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => key !== 'sampleCount');

          // Arrange summary columns in required order
          const summaryMetricKeys = [
            ...summaryColumnOrder
              .map(column =>
                allSummaryMetricKeys.find(key =>
                  column.pattern.test(key)
                )
              )
              .filter((key): key is string => Boolean(key)),

            ...allSummaryMetricKeys.filter(key =>
              !summaryColumnOrder.some(column =>
                column.pattern.test(key)
              )
            )
          ];

          // Format summary metric names
          const formatMetricName = (key: string) => {
            const normalizedKey = String(key)
              .trim()
              .replace(/\s+/g, '')
              .toLowerCase();

            const customNames: Record<string, string> = {
              avgobservedweightlbs: 'Avg Obs. Wt (gm)',
              avgconvertedlbs: 'Avg Conv. Lbs',
              convertedrange: 'Conv. Range',
              cvpercent: 'CV %',
              standardsliverweight: 'Std. Sliver Wt'
            };

            if (customNames[normalizedKey]) {
              return customNames[normalizedKey];
            }

            return String(key)
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, char => char.toUpperCase());
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Find CV and Converted Lbs summary keys dynamically
          const cvKey = summaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          const convertedLbsKey = summaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg|converted.*lbs/i.test(key)
          );

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Remove prefixes from title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          return `

            <style>

              /* ==========================================
                FORM-08 REPORT
                A4 PORTRAIT PRINT LAYOUT
                ========================================== */

              .form08-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;

                page-break-before: auto !important;
                break-before: auto !important;
                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              /* REPORT TITLE */

              .form08-report h2 {
                text-align: center;
                font-size: 19px;
                font-weight: 900;
                margin: 0 0 8px;
                color: #000;
              }

              /* DATE */

              .form08-report .form08-date {
                text-align: center;
                font-size: 15px;
                font-weight: 900;
                margin: 0 0 12px;
                color: #000;
              }

              /* CRITERIA */

              .form08-report .criteria-heading {
                text-align: center;
                font-size: 13px;
                font-weight: 900;
                margin: 5px 0 10px;
                color: #000;
              }

              /* SHIFT SECTION */

              .form08-report .shift-section {
                width: 100%;
                margin-bottom: 12px;

                page-break-before: auto !important;
                break-before: auto !important;
                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              /* SHIFT HEADING */

              .form08-report .shift-heading {
                font-size: 15px;
                font-weight: 900;
                margin: 8px 0 6px;
                color: #000;
              }

              /* ==========================================
                MAIN TABLE
                ========================================== */

              .form08-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: auto;
                font-size: 12px;

                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              .form08-report thead {
                display: table-header-group;
              }

              .form08-report tbody {
                display: table-row-group;
              }

              .form08-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form08-report th,
              .form08-report td {
                border: 1px solid #000;
                padding: 6px 4px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                color: #000;
                line-height: 1.3;
              }

              /* TABLE HEADERS */

              .form08-report th {
                font-size: 12px;
                font-weight: 900;
                color: #000;
                white-space: normal;
                overflow-wrap: normal;
                word-break: normal;
                line-height: 1.3;
              }

              /* TABLE DATA */

              .form08-report td {
                font-size: 12px;
                font-weight: 700;
                color: #000;
                white-space: normal;
                overflow-wrap: normal;
                word-break: normal;
                line-height: 1.3;
              }

              /* QUALITY COLUMN */

              .form08-report th:nth-child(2),
              .form08-report td:nth-child(2) {
                font-weight: 900;
              }

              /* READING VALUES */

              .form08-report .reading-column {
                white-space: nowrap;
                word-break: keep-all;
                overflow-wrap: normal;
              }

              /* SUMMARY HEADERS */

              .form08-report .summary-column {
                font-size: 11px;
                font-weight: 900;
                white-space: normal;
                overflow-wrap: normal;
                word-break: normal;
                line-height: 1.25;
                padding: 6px 3px;
              }

              /* AVERAGE ROW */

              .form08-report .average-row {
                font-weight: 900;
                background-color: #f2f2f2;
                border-top: 2px solid #000;
              }

              .form08-report .average-row td {
                font-size: 12px;
                font-weight: 900;
                color: #000;
              }

              .form08-report .average-label {
                text-align: right;
                font-weight: 900;
                white-space: nowrap;
              }

              /* TOTAL RECORDS */

              .form08-report .total {
                text-align: right;
                font-size: 13px;
                font-weight: 900;
                margin: 6px 0 0;
                color: #000;
              }

              /* ==========================================
                PRINT SETTINGS
                ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form08-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  color: #000 !important;
                  font-size: 12px !important;
                  font-family: Arial, Helvetica, sans-serif !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* REPORT TITLE */

                .form08-report h2 {
                  font-size: 18px !important;
                  font-weight: 900 !important;
                  margin: 0 0 7px !important;
                  color: #000 !important;
                }

                /* DATE */

                .form08-report .form08-date {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 0 0 9px !important;
                  color: #000 !important;
                }

                /* CRITERIA */

                .form08-report .criteria-heading {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  margin: 0 0 8px !important;
                  color: #000 !important;
                }

                /* SHIFT SECTION */

                .form08-report .shift-section {
                  width: 100% !important;
                  margin-bottom: 10px !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* SHIFT HEADING */

                .form08-report .shift-heading {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  margin: 7px 0 5px !important;
                  color: #000 !important;

                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                /* TABLE */

                .form08-report table {
                  width: 100% !important;
                  table-layout: auto !important;
                  border-collapse: collapse !important;
                  font-size: 11px !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* REPEAT TABLE HEADER ON NEW PAGES */

                .form08-report thead {
                  display: table-header-group !important;
                }

                .form08-report tbody {
                  display: table-row-group !important;
                }

                /* TABLE ROWS */

                .form08-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* TABLE CELLS */

                .form08-report th,
                .form08-report td {
                  padding: 5px 3px !important;
                  border: 1px solid #000 !important;
                  color: #000 !important;
                  line-height: 1.3 !important;
                  vertical-align: middle !important;
                  box-sizing: border-box !important;
                }

                /* TABLE HEADERS */

                .form08-report th {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: normal !important;
                  word-break: normal !important;
                  line-height: 1.3 !important;
                }

                /* TABLE DATA */

                .form08-report td {
                  font-size: 11px !important;
                  font-weight: 700 !important;
                  color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: normal !important;
                  word-break: normal !important;
                  line-height: 1.3 !important;
                }

                /* NUMERIC READING VALUES */

                .form08-report .reading-column {
                  white-space: nowrap !important;
                  word-break: keep-all !important;
                  overflow-wrap: normal !important;
                }

                /* SUMMARY HEADERS */

                .form08-report .summary-column {
                  font-size: 10.5px !important;
                  font-weight: 900 !important;
                  line-height: 1.25 !important;
                  padding: 5px 2px !important;
                  white-space: normal !important;
                  overflow-wrap: normal !important;
                  word-break: normal !important;
                }

                /* QUALITY COLUMN */

                .form08-report th:nth-child(2),
                .form08-report td:nth-child(2) {
                  font-weight: 900 !important;
                }

                /* AVERAGE ROW */

                .form08-report .average-row,
                .form08-report .average-row td {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  background-color: #f2f2f2 !important;
                  border-top: 2px solid #000 !important;
                }

                .form08-report .average-label {
                  text-align: right !important;
                  font-weight: 900 !important;
                  white-space: nowrap !important;
                }

                /* TOTAL RECORDS */

                .form08-report .total {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  margin-top: 6px !important;
                }

                /* BLACK TEXT IN SAVED PDF */

                .form08-report,
                .form08-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
              }

            </style>

            <div class="form-section form08-report">

              <!-- FORM TITLE -->

              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- DATE -->

              <p class="form08-date">
                Date: ${escapeHtml(reportDate)}
              </p>

              <!-- CRITERIA -->

              ${
                criteria ? `
                  <p class="criteria-heading">
                    ${escapeHtml(criteria.averageLabel)}:
                    ${escapeHtml(criteria.minAverage)} -
                    ${escapeHtml(criteria.maxAverage)}
                    &nbsp; | &nbsp;
                    Standard CV %:
                    ${escapeHtml(criteria.maxCv)}
                  </p>
                ` : ''
              }

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // Group records by quality inside each shift
                    const qualityGroups = shiftRecords.reduce((acc, item) => {
                      const quality = item.formData?.quality || 'Unassigned';

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;
                    }, {} as Record<string, typeof records>);

                    return `
                      <div class="shift-section">

                        <h3 class="shift-heading">
                          Shift: ${escapeHtml(shiftId)}
                        </h3>

                        <table>

                          <thead>

                            <tr>
                              <th rowspan="2">Machine No</th>
                              <th rowspan="2">Quality</th>

                              ${
                                maxReadingCount > 0 ? `
                                  <th colspan="${maxReadingCount}">
                                    Observed Wt (gm/5y)
                                  </th>
                                ` : ''
                              }

                              <th rowspan="2">MR %</th>

                              ${
                                summaryMetricKeys.length > 0 ? `
                                  <th colspan="${summaryMetricKeys.length}">
                                    Summary
                                  </th>
                                ` : ''
                              }

                              <th rowspan="2">Result</th>
                            </tr>

                            <tr>

                              ${
                                Array.from(
                                  { length: maxReadingCount },
                                  (_, index) => `
                                    <th class="reading-column">
                                      (${index + 1})
                                    </th>
                                  `
                                ).join('')
                              }

                              ${
                                summaryMetricKeys.map(key => `
                                  <th class="summary-column">
                                    ${escapeHtml(formatMetricName(key))}
                                  </th>
                                `).join('')
                              }

                            </tr>

                          </thead>

                          <tbody>

                            ${
                              Object.entries(qualityGroups)
                                .map(([quality, qualityRecords]) => {

                                  // Normal data rows
                                  const dataRows = qualityRecords.map(item => `
                                    <tr>

                                      <td>
                                        ${escapeHtml(item.formData?.machineNo)}
                                      </td>

                                      <td>
                                        ${escapeHtml(item.formData?.quality)}
                                      </td>

                                      ${
                                        Array.from(
                                          { length: maxReadingCount },
                                          (_, index) => `
                                            <td class="reading-column">
                                              ${escapeHtml(
                                                item.readingRows?.[index]?.observedWeightLbs
                                              )}
                                            </td>
                                          `
                                        ).join('')
                                      }

                                      <td>
                                        ${escapeHtml(item.formData?.observedMR)}
                                      </td>

                                      ${
                                        summaryMetricKeys.map(key => `
                                          <td>
                                            ${escapeHtml(
                                              item.summaryMetrics?.[key]
                                            )}
                                          </td>
                                        `).join('')
                                      }

                                      <td>
                                        ${escapeHtml(item.result)}
                                      </td>

                                    </tr>
                                  `).join('');

                                  // Average row only when multiple records exist
                                  const averageRow = qualityRecords.length > 1 ? `
                                    <tr class="average-row">

                                      <td
                                        colspan="${3 + maxReadingCount}"
                                        class="average-label"
                                      >
                                        Average
                                      </td>

                                      ${
                                        summaryMetricKeys.map(key => {

                                          let averageValue = '';

                                          // Average CV Percent
                                          if (key === cvKey) {
                                            averageValue = calculateAverage(
                                              qualityRecords.map(item =>
                                                item.summaryMetrics?.[key]
                                              )
                                            );
                                          }

                                          // Average Converted Lbs
                                          if (key === convertedLbsKey) {
                                            averageValue = calculateAverage(
                                              qualityRecords.map(item =>
                                                item.summaryMetrics?.[key]
                                              )
                                            );
                                          }

                                          return `
                                            <td>
                                              ${escapeHtml(averageValue)}
                                            </td>
                                          `;
                                        }).join('')
                                      }

                                      <td></td>

                                    </tr>
                                  ` : '';

                                  return dataRows + averageRow;

                                }).join('')
                            }

                          </tbody>

                        </table>

                        <p class="total">
                        </p>

                      </div>
                    `;
                  }).join('')
              }

            </div>
          `;
        }
        // FORM-9A: SHIFT-WISE REPORT
        if (formCode === 'FORM-9A') {

          // Maximum reading count across all records
          const maxReadingCount = Math.max(
            0,
            ...records.map(item => item.readingRows?.length || 0)
          );

          // Required summary column order
          const summaryColumnOrder = [
            {
              label: 'Avg Observed Weight Lbs',
              pattern: /avg.*observed.*weight|observed.*weight.*avg/i
            },
            {
              label: 'Avg Converted Lbs',
              pattern: /avg.*converted.*lbs|converted.*lbs.*avg/i
            },
            {
              label: 'Converted Range',
              pattern: /converted.*range/i
            },
            {
              label: 'CV Percent',
              pattern: /cv/i
            },
            {
              label: 'Standard Sliver Weight',
              pattern: /standard.*sliver.*weight/i
            }
          ];

          // Get all dynamic summary metric keys
          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => key !== 'sampleCount');

          // Arrange summary columns in required order
          const summaryMetricKeys = [
            ...summaryColumnOrder
              .map(column =>
                allSummaryMetricKeys.find(key =>
                  column.pattern.test(key)
                )
              )
              .filter((key): key is string => Boolean(key)),

            // Keep additional summary columns after specified columns
            ...allSummaryMetricKeys.filter(key =>
              !summaryColumnOrder.some(column =>
                column.pattern.test(key)
              )
            )
          ];

          // Format summary metric names
          const formatMetricName = (key: string) => {
            const customNames: Record<string, string> = {
              avgObservedWeightLbs: 'Avg Observed Weight Lbs',
              avgConvertedLbs: 'Avg Converted Lbs',
              convertedRange: 'Converted Range',
              cvPercent: 'CV Percent',
              standardSliverWeight: 'Standard Sliver Weight'
            };

            if (customNames[key]) {
              return customNames[key];
            }

            return key
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, char => char.toUpperCase());
          };

          // Safely convert values to numbers
          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // Calculate average
          const calculateAverage = (values: any[]) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          // Find CV and Converted Lbs summary keys dynamically
          const cvKey = summaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          const convertedLbsKey = summaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg|converted.*lbs/i.test(key)
          );

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Remove prefixes from title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const criteria = formCriteria[formCode];

          return `
            <div class="form-section">

              <h2 style="text-align: center;">
                ${escapeHtml(formCode)} - ${escapeHtml(displayFormTitle)}
              </h2>

              ${criteria ? `
                <p style="text-align: center; font-size: 12px; font-weight: bold;">
                  ${escapeHtml(criteria.averageLabel)}:
                  ${criteria.minAverage} - ${criteria.maxAverage}
                  &nbsp; | &nbsp;
                  Standard CV %: ${criteria.maxCv}
                </p>
              ` : ''}

              ${Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => {

                  // Group records by quality inside each shift
                  const qualityGroups = shiftRecords.reduce((acc, item) => {
                    const quality = item.formData?.quality || 'Unassigned';

                    if (!acc[quality]) {
                      acc[quality] = [];
                    }

                    acc[quality].push(item);

                    return acc;
                  }, {} as Record<string, typeof records>);

                  return `
                    <div class="shift-section">

                      <h3 class="shift-heading">
                        Shift: ${escapeHtml(shiftId)}
                      </h3>

                      <table style="table-layout: auto;">

                        <thead>
                          <tr>
                            <th rowspan="2">Machine No</th>
                            <th rowspan="2">Quality</th>
                            <th rowspan="2">MR %</th>

                            ${maxReadingCount > 0 ? `
                              <th colspan="${maxReadingCount}"
                                  style="white-space: nowrap;">
                                Observed Wt
                              </th>
                            ` : ''}

                            ${summaryMetricKeys.length > 0 ? `
                              <th colspan="${summaryMetricKeys.length}">
                                Summary
                              </th>
                            ` : ''}

                            <th rowspan="2">Result</th>
                          </tr>

                          <tr>
                            ${Array.from(
                              { length: maxReadingCount },
                              (_, index) => `
                                <th>(${index + 1})</th>
                              `
                            ).join('')}

                            ${summaryMetricKeys.map(key => `
                              <th>
                                ${escapeHtml(formatMetricName(key))}
                              </th>
                            `).join('')}
                          </tr>
                        </thead>

                        <tbody>

                          ${Object.entries(qualityGroups)
                            .map(([quality, qualityRecords]) => {

                              // Normal data rows
                              const dataRows = qualityRecords.map(item => `
                                <tr>

                                  <td>
                                    ${escapeHtml(item.formData?.machineNo)}
                                  </td>

                                  <td>
                                    ${escapeHtml(item.formData?.quality)}
                                  </td>

                                  <td>
                                    ${escapeHtml(item.formData?.observedMR)}
                                  </td>

                                  ${Array.from(
                                    { length: maxReadingCount },
                                    (_, index) => `
                                      <td style="white-space: nowrap;">
                                        ${escapeHtml(
                                          item.readingRows?.[index]?.observedWeightLbs
                                        )}
                                      </td>
                                    `
                                  ).join('')}

                                  ${summaryMetricKeys.map(key => `
                                    <td>
                                      ${escapeHtml(item.summaryMetrics?.[key])}
                                    </td>
                                  `).join('')}

                                  <td>
                                    ${escapeHtml(item.result)}
                                  </td>

                                </tr>
                              `).join('');

                              // Add average row only when multiple records exist
                              const averageRow = qualityRecords.length > 1 ? `
                                <tr style="
                                  font-weight: bold;
                                  background-color: #f2f2f2;
                                  border-top: 2px solid #555;
                                ">

                                  <td colspan="${3 + maxReadingCount}"
                                      style="text-align: right;">
                                    Average - ${escapeHtml(quality)}
                                  </td>

                                  ${summaryMetricKeys.map(key => {

                                    let averageValue = '';

                                    // Average CV Percent
                                    if (key === cvKey) {
                                      averageValue = calculateAverage(
                                        qualityRecords.map(item =>
                                          item.summaryMetrics?.[key]
                                        )
                                      );
                                    }

                                    // Average Converted Lbs
                                    if (key === convertedLbsKey) {
                                      averageValue = calculateAverage(
                                        qualityRecords.map(item =>
                                          item.summaryMetrics?.[key]
                                        )
                                      );
                                    }

                                    return `
                                      <td>
                                        ${escapeHtml(averageValue)}
                                      </td>
                                    `;
                                  }).join('')}

                                  <td></td>

                                </tr>
                              ` : '';

                              return dataRows + averageRow;

                            }).join('')}

                        </tbody>

                      </table>

                      <p class="total">
                        Total Records: ${shiftRecords.length}
                      </p>

                    </div>
                  `;
                }).join('')}

            </div>
          `;
        }
        // FORM-9B: SHIFT-WISE REPORT
        if (
          formCode === 'FORM-9B' ||
          formCode === 'FORM-09 B' ||
          formCode === 'FORM-09B'
        ) {

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          const maxReadingCount = Math.max(
            0,
            ...records.map(item => item.readingRows?.length || 0)
          );

          const summaryColumnOrder = [
            {
              label: 'Avg Obs Wt (Gm)',
              pattern: /avg.*observed.*weight|observed.*weight.*avg/i
            },
            {
              label: 'Avg Converted Lbs',
              pattern: /avg.*converted.*lbs|converted.*lbs.*avg/i
            },
            {
              label: 'Converted Range',
              pattern: /converted.*range/i
            },
            {
              label: 'CV Percent',
              pattern: /cv/i
            },
            {
              label: 'Standard Sliver Weight',
              pattern: /standard.*sliver.*weight/i
            }
          ];

          const allSummaryMetricKeys = Array.from(
            new Set(
              records.flatMap(item =>
                Object.keys(item.summaryMetrics || {})
              )
            )
          ).filter(key => key !== 'sampleCount');

          const summaryMetricKeys = [
            ...summaryColumnOrder
              .map(column =>
                allSummaryMetricKeys.find(key =>
                  column.pattern.test(key)
                )
              )
              .filter((key): key is string => Boolean(key)),

            ...allSummaryMetricKeys.filter(key =>
              !summaryColumnOrder.some(column =>
                column.pattern.test(key)
              )
            )
          ];

          const avgObservedWeightKey = summaryMetricKeys.find(key => {
            const normalized = key
              .replace(/([a-z])([A-Z])/g, '$1 $2')
              .replace(/[_-]/g, ' ')
              .toLowerCase();

            return (
              /avg.*observed.*weight/.test(normalized) ||
              /observed.*weight.*avg/.test(normalized)
            );
          });

          const formatMetricName = (key: string) => {

            const normalizedKey = key
              .replace(/([a-z])([A-Z])/g, '$1 $2')
              .replace(/[_-]/g, ' ')
              .toLowerCase()
              .replace(/\s+/g, ' ')
              .trim();

            const customNames: Record<string, string> = {
              'avg observed weight lbs': 'Avg Obs Wt (Gm)',
              'avg observed weight gm': 'Avg Obs Wt (Gm)',
              'avg observed weight g': 'Avg Obs Wt (Gm)',
              'avg converted lbs per100 yds': 'Avg Conv. Lbs',
              'avg converted lbs per 100 yds': 'Avg Conv. Lbs',
              'avg converted lbs': 'Avg Conv. Lbs',
              'converted weight range': 'Conv. Range',
              'converted range': 'Conv. Range',
              'cv percent': 'CV %',
              'standard sliver weight': 'Std. Sliver Wt'
            };

            return customNames[normalizedKey] ||
              key
                .replace(/([A-Z])/g, ' $1')
                .replace(/[_-]/g, ' ')
                .replace(/^./, char => char.toUpperCase());
          };

          const toNumber = (value: any): number => {

            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          const calculateAverage = (values: any[]) => {

            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (validValues.length === 0) return '';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(2);
          };

          const calculateAvgObservedLbs = (item: typeof records[number]) => {

            if (!avgObservedWeightKey) return '';

            const avgObservedWeight = toNumber(
              item.summaryMetrics?.[avgObservedWeightKey]
            );

            const standardTestLength = toNumber(
              item.formData?.standardTestLength
            );

            if (
              !Number.isFinite(avgObservedWeight) ||
              !Number.isFinite(standardTestLength) ||
              standardTestLength <= 0
            ) {
              return '';
            }

            const result =
              (avgObservedWeight * 14400) /
              (453.6 * standardTestLength);

            return Number.isFinite(result)
              ? result.toFixed(2)
              : '';
          };

          const cvKey = summaryMetricKeys.find(key =>
            /cv/i.test(key)
          );

          const convertedLbsKey = summaryMetricKeys.find(key =>
            /avg.*converted.*lbs|converted.*lbs.*avg/i.test(key)
          );

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^[^-–]+?\s*[–-]\s*/, '');

          const passFailCriteria =
            `Avg Converted Lbs Per 14400 Yds must be 158–162 for V/L and T BAG, 160–170 for 12/16/10 LBS, and 165–175 for CUTTING, SKG WEFT, TOW and S-TWINE; CV Percent must be ≤ 5.`;

          return `

            <style>

              /* =========================================
                FORM-09B GENERAL REPORT
              ========================================= */

              .form09b-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
                font-size: 11px;
                font-weight: 700;

                page-break-before: auto !important;
                break-before: auto !important;
                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              .form09b-title {
                text-align: center;
                margin: 0 0 6px;
                font-size: 18px;
                font-weight: 900;
                color: #000;
              }

              .form09b-date {
                text-align: center;
                font-size: 14px;
                font-weight: 800;
                color: #000;
                margin: 4px 0 8px;
              }

              .form09b-criteria {
                text-align: center;
                font-size: 11px;
                font-weight: 800;
                color: #000;
                margin: 6px 0 12px;
                line-height: 1.5;
                white-space: normal;
              }

              /* SHIFT SECTION */

              .form09b-shift-section {
                width: 100%;
                margin-bottom: 12px;

                page-break-before: auto !important;
                break-before: auto !important;
                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              .form09b-shift-heading {
                margin: 12px 0 6px;
                font-size: 14px;
                font-weight: 900;
                color: #000;
              }

              /* TABLE */

              .form09b-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                color: #000;
                margin-top: 4px;

                page-break-before: auto !important;
                break-before: auto !important;
                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              .form09b-table thead {
                display: table-header-group;
              }

              .form09b-table tbody {
                display: table-row-group;
              }

              .form09b-table tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form09b-table th,
              .form09b-table td {
                border: 1px solid #000;
                padding: 5px 3px;
                text-align: center;
                vertical-align: middle;
                color: #000;
                font-size: 11px;
                font-weight: 700;
                line-height: 1.3;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
                box-sizing: border-box;
              }

              .form09b-table th {
                font-size: 12px;
                font-weight: 900;
                color: #000;
                background: #f2f2f2;
                line-height: 1.25;
              }

              /* MACHINE COLUMN */

              .form09b-table .machine-heading,
              .form09b-table .machine-cell {
                width: 55px;
                min-width: 55px;
                max-width: 55px;
                font-weight: 800;
                white-space: nowrap;
                padding-left: 2px;
                padding-right: 2px;
              }

              /* QUALITY COLUMN */

              .form09b-table .quality-heading,
              .form09b-table .quality-cell {
                width: 65px;
                min-width: 65px;
                max-width: 65px;
                box-sizing: border-box;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
                line-height: 1.2;
                text-align: center;
                vertical-align: middle;
                padding-left: 2px;
                padding-right: 2px;
              }

              .form09b-table .quality-cell {
                font-weight: 900;
                color: #000;
              }

              /* RESULT COLUMN */

              .form09b-table .result-cell {
                font-weight: 900;
                white-space: nowrap;
              }

              .form09b-table .numeric-cell {
                white-space: nowrap;
                overflow-wrap: normal;
                word-break: keep-all;
                font-variant-numeric: tabular-nums;
              }

              /* MR% COLUMN */

              .form09b-table .mr-column {
                width: 38px;
                min-width: 38px;
                max-width: 38px;
                padding-left: 2px;
                padding-right: 2px;
                white-space: nowrap;
              }

              /* OBSERVED WEIGHT */

              .form09b-table .observed-weight-column,
              .form09b-table .observed-weight-heading {
                width: 120px;
                min-width: 120px;
                max-width: 120px;
                padding: 5px 2px;
                font-size: 12px;
                font-weight: 700;
                white-space: normal;
                overflow-wrap: normal;
                word-break: normal;
                line-height: 1.4;
                font-variant-numeric: tabular-nums;
              }

              .form09b-table .observed-weight-heading {
                font-weight: 900;
              }

              /* SUMMARY COLUMNS */

              .form09b-table .summary-column {
                width: 50px;
                min-width: 50px;
                max-width: 50px;
                padding: 5px 3px;
                font-size: 10px;
                font-weight: 800;
                line-height: 1.3;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
              }

              .form09b-table .summary-heading {
                font-size: 12px;
                font-weight: 900;
                white-space: normal;
              }

              .form09b-table .calculated-summary-column {
                width: 60px;
                min-width: 60px;
                max-width: 60px;
                padding: 5px 2px;
                font-size: 9px;
                font-weight: 800;
                line-height: 1.2;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
              }

              /* =========================================
                SCREEN DATA FONT SIZES
              ========================================= */

              /* Other columns: 12px */
              .form09b-table tbody td,
              .form09b-table tbody tr.form09b-average-row td {
                font-size: 12px !important;
              }

              /* Machine No: 11px (-2px) */
              .form09b-table tbody td.machine-cell {
                font-size: 11px !important;
              }

              /* Quality: unchanged */
              .form09b-table tbody td.quality-cell {
                font-size: 12px !important;
              }

              /* Observed Weight: 10px (-1px) */
              .form09b-table tbody td.observed-weight-column {
                font-size: 10px !important;
              }

              /* Conv. Range: 10px (-2px) */
              .form09b-table tbody td.summary-column.conv-range-cell {
                font-size: 10px !important;
              }

              /* Other summary columns: 12px */
              .form09b-table tbody td.summary-column:not(.conv-range-cell) {
                font-size: 12px !important;
              }

              /* Calculated summary: 12px */
              .form09b-table tbody td.calculated-summary-column {
                font-size: 12px !important;
              }

              /* Result: 12px */
              .form09b-table tbody td.result-cell {
                font-size: 12px !important;
              }

              /* AVERAGE ROW */

              .form09b-table .form09b-average-row td {
                background: #eeeeee;
                font-weight: 900;
                border-top: 2px solid #000;
                color: #000;
              }

              .form09b-table .form09b-average-label {
                text-align: right;
                font-weight: 900;
                white-space: normal;
              }

              /* SPACER ROW */

              .form09b-table .form09b-spacer-row td {
                height: 12px;
                padding: 0 !important;
                line-height: 1 !important;
                border-top: 0;
                border-bottom: 0;
                background: #fff;
              }

              /* TOTAL */

              .form09b-total {
                text-align: right;
                font-size: 11px;
                font-weight: 900;
                color: #000;
                margin: 6px 0 12px;
              }

              /* =========================================
                SCREEN COLUMN HEADERS
                NORMAL HEADERS MATCH QUALITY
              ========================================= */

              .form09b-table thead th:not(.summary-heading):not(.summary-column):not(.calculated-summary-column) {
                font-size: 12px !important;
                font-weight: 900 !important;
              }

              /* Summary parent header */
              .form09b-table thead th.summary-heading {
                font-size: 12px !important;
                font-weight: 900 !important;
              }

              /* Summary sub-column headers */
              .form09b-table thead th.summary-column,
              .form09b-table thead th.calculated-summary-column {
                font-size: 10px !important;
                font-weight: 900 !important;
              }

              /* =========================================
                PRINT SETTINGS
              ========================================= */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 7mm;
                }

                .form09b-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-size: 11px !important;
                  color: #000 !important;
                  font-family: Arial, Helvetica, sans-serif !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form09b-title {
                  font-size: 18px !important;
                  font-weight: 900 !important;
                  margin: 0 0 6px !important;
                  color: #000 !important;
                }

                .form09b-date {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  margin: 4px 0 8px !important;
                }

                .form09b-criteria {
                  font-size: 10.5px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                  line-height: 1.4 !important;
                  margin: 6px 0 10px !important;
                }

                .form09b-shift-section {
                  width: 100% !important;
                  margin-bottom: 10px !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form09b-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  margin-top: 4px !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form09b-table thead {
                  display: table-header-group !important;
                }

                .form09b-table tbody {
                  display: table-row-group !important;
                }

                .form09b-table tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* TABLE CELLS */

                .form09b-table th,
                .form09b-table td {
                  padding: 4px 2px !important;
                  font-size: 12.5px !important;
                  font-weight: 800 !important;
                  color: #000 !important;
                  border: 1px solid #000 !important;
                  line-height: 1.25 !important;
                  white-space: normal;
                  overflow-wrap: break-word;
                  word-break: normal;
                  box-sizing: border-box !important;
                }

                /* =========================================
                  PRINT NORMAL COLUMN HEADERS
                  MATCH QUALITY HEADER
                ========================================= */

                .form09b-table thead th:not(.summary-heading):not(.summary-column):not(.calculated-summary-column) {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  background: #eeeeee !important;
                  color: #000 !important;
                  line-height: 1.2 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  padding: 4px 2px !important;

                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

                /* MACHINE COLUMN */

                .form09b-table .machine-heading,
                .form09b-table .machine-cell {
                  width: 55px !important;
                  min-width: 55px !important;
                  max-width: 55px !important;
                  font-weight: 900 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  padding-left: 2px !important;
                  padding-right: 2px !important;
                }

                /* MACHINE DATA: 11.5PX */

                .form09b-table tbody td.machine-cell {
                  font-size: 11.5px !important;
                }

                /* QUALITY COLUMN */

                .form09b-table .quality-heading,
                .form09b-table .quality-cell {
                  width: 65px !important;
                  min-width: 65px !important;
                  max-width: 65px !important;
                  font-weight: 900 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                  line-height: 1.2 !important;
                  padding: 4px 2px !important;
                  box-sizing: border-box !important;
                }

                /* QUALITY DATA: 12.5PX */

                .form09b-table tbody td.quality-cell {
                  font-size: 12.5px !important;
                }

                /* MR% COLUMN */

                .form09b-table .mr-column {
                  width: 38px !important;
                  min-width: 38px !important;
                  max-width: 38px !important;
                  padding-left: 2px !important;
                  padding-right: 2px !important;
                  white-space: nowrap !important;
                }

                /* OBSERVED WEIGHT */

                .form09b-table .observed-weight-column,
                .form09b-table .observed-weight-heading {
                  width: 120px !important;
                  min-width: 120px !important;
                  max-width: 120px !important;
                  padding: 4px 2px !important;
                  font-weight: 800 !important;
                  white-space: normal !important;
                  overflow-wrap: normal !important;
                  word-break: normal !important;
                  line-height: 1.4 !important;
                  font-variant-numeric: tabular-nums;
                }

                /* OBSERVED WEIGHT DATA: 10PX */

                .form09b-table tbody td.observed-weight-column {
                  font-size: 10px !important;
                }

                /* SUMMARY COLUMNS */

                .form09b-table .summary-column {
                  width: 45px !important;
                  min-width: 45px !important;
                  max-width: 45px !important;
                  padding: 4px 2px !important;
                  font-weight: 800 !important;
                  line-height: 1.2 !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-break: normal !important;
                }

                /* SUMMARY SUB HEADINGS */

                .form09b-table thead th.summary-column,
                .form09b-table thead th.calculated-summary-column {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                }

                /* CONV. RANGE HEADING */

                .form09b-table thead th.summary-column.conv-range-heading {
                  font-size: 10px !important;
                  line-height: 1.15 !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                }

                /* CONV. RANGE DATA: 10.5PX */

                .form09b-table tbody td.summary-column.conv-range-cell {
                  font-size: 10.5px !important;
                }

                /* OTHER SUMMARY DATA: 12.5PX */

                .form09b-table tbody td.summary-column:not(.conv-range-cell) {
                  font-size: 12.5px !important;
                }

                /* CALCULATED SUMMARY COLUMN */

                .form09b-table .calculated-summary-column {
                  width: 55px !important;
                  min-width: 55px !important;
                  max-width: 55px !important;
                  padding: 4px 2px !important;
                  font-weight: 800 !important;
                  line-height: 1.2 !important;
                  white-space: normal !important;
                  overflow-wrap: break-word !important;
                  word-break: normal !important;
                }

                .form09b-table tbody td.calculated-summary-column {
                  font-size: 12.5px !important;
                }

                /* SUMMARY PARENT HEADING */

                .form09b-table thead th.summary-heading {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  white-space: normal !important;
                }

                /* RESULT DATA: 10.5PX */

                .form09b-table tbody td.result-cell {
                  font-size: 10.5px !important;
                  font-weight: 900 !important;
                  white-space: nowrap !important;
                }

                /* OTHER DATA COLUMNS: 12.5PX */

                .form09b-table tbody td:not(.machine-cell):not(.quality-cell):not(.observed-weight-column):not(.conv-range-cell):not(.result-cell):not(.calculated-summary-column) {
                  font-size: 12.5px !important;
                }

                /* AVERAGE ROW */

                .form09b-table .form09b-average-row td {
                  font-weight: 900 !important;
                  background: #eeeeee !important;
                  color: #000 !important;
                  border-top: 2px solid #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

                .form09b-table .form09b-average-label {
                  text-align: right !important;
                  font-weight: 900 !important;
                }

                /* SPACER ROW */

                .form09b-table .form09b-spacer-row td {
                  height: 12px !important;
                  min-height: 12px !important;
                  padding: 0 !important;
                  line-height: 1 !important;
                  border-top: 0 !important;
                  border-bottom: 0 !important;
                  background: #fff !important;
                }

                /* SHIFT HEADING */

                .form09b-shift-heading {
                  font-size: 14px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  margin: 7px 0 5px !important;

                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

                .form09b-total {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                }

                .form09b-report,
                .form09b-report * {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
              }

            </style>

            <div class="form-section form09b-report">

              <h2 class="form09b-title">
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <p class="form09b-date">
                Date: ${escapeHtml(reportDate)}
              </p>

              <p class="form09b-criteria">
                ${escapeHtml(passFailCriteria)}
              </p>

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    /* GROUP RECORDS BY QUALITY */

                    const qualityGroups = shiftRecords.reduce((acc, item) => {

                      const quality = item.formData?.quality || 'Unassigned';

                      if (!acc[quality]) {
                        acc[quality] = [];
                      }

                      acc[quality].push(item);

                      return acc;

                    }, {} as Record<string, typeof records>);

                    const qualityEntries = Object.entries(qualityGroups);

                    const standardTestLength =
                      shiftRecords[0]?.formData?.standardTestLength || '-';

                    const totalSummaryColumns =
                      summaryMetricKeys.length + 1;

                    /* SUMMARY HEADERS */

                    const summaryHeaders = summaryMetricKeys.map(key => {

                      const isConvertedRange =
                        /converted.*range/i.test(key);

                      const originalHeader = `
                        <th class="summary-column ${isConvertedRange ? 'conv-range-heading' : ''}">
                          ${escapeHtml(formatMetricName(key))}
                        </th>
                      `;

                      if (key === avgObservedWeightKey) {
                        return originalHeader + `
                          <th class="calculated-summary-column">
                            Avg Obs Wt LBS/14400 YDS
                          </th>
                        `;
                      }

                      return originalHeader;

                    }).join('');

                    const extraCalculatedHeader = !avgObservedWeightKey
                      ? `
                        <th class="calculated-summary-column">
                          Avg Obs Wt LBS/14400 YDS
                        </th>
                      `
                      : '';

                    /* DATA ROWS */

                    const qualityRows = qualityEntries
                      .map(([quality, qualityRecords], qualityIndex) => {

                        const dataRows = qualityRecords.map(item => {

                          const observedWeightReadings = (item.readingRows || [])
                            .map((reading: any) => reading?.observedWeightLbs)
                            .filter((value: any) =>
                              value !== null &&
                              value !== undefined &&
                              String(value).trim() !== ''
                            )
                            .map((value: any) => String(value).trim());

                          /*
                          * THREE READINGS PER LINE
                          */

                          const observedWeightValues = Array.from(
                            {
                              length: Math.ceil(
                                observedWeightReadings.length / 3
                              )
                            },
                            (_, lineIndex) =>
                              observedWeightReadings
                                .slice(lineIndex * 3, lineIndex * 3 + 3)
                                .map((value: string) => escapeHtml(value))
                                .join(', ')
                          ).join('<br>');

                          const summaryCells = summaryMetricKeys.map(key => {

                            const isConvertedRange =
                              /converted.*range/i.test(key);

                            const originalCell = `
                              <td class="summary-column numeric-cell ${isConvertedRange ? 'conv-range-cell' : ''}">
                                ${escapeHtml(item.summaryMetrics?.[key])}
                              </td>
                            `;

                            if (key === avgObservedWeightKey) {

                              const calculatedValue =
                                calculateAvgObservedLbs(item);

                              return originalCell + `
                                <td class="calculated-summary-column numeric-cell">
                                  ${escapeHtml(calculatedValue)}
                                </td>
                              `;
                            }

                            return originalCell;

                          }).join('');

                          const extraCalculatedCell = !avgObservedWeightKey
                            ? `
                              <td class="calculated-summary-column numeric-cell">
                                ${escapeHtml(calculateAvgObservedLbs(item))}
                              </td>
                            `
                            : '';

                          return `

                            <tr>

                              <td class="machine-cell">
                                ${escapeHtml(item.formData?.machineNo)}
                              </td>

                              <td class="quality-cell">
                                ${escapeHtml(item.formData?.quality || quality)}
                              </td>

                              <td class="observed-weight-column">
                                ${observedWeightValues}
                              </td>

                              <td class="numeric-cell mr-column">
                                ${escapeHtml(item.formData?.observedMR)}
                              </td>

                              ${summaryCells}

                              ${extraCalculatedCell}

                              <td class="result-cell">
                                ${escapeHtml(item.result)}
                              </td>

                            </tr>

                          `;

                        }).join('');

                        /* AVERAGE ROW */

                        const averageRow = qualityRecords.length > 1 ? `

                          <tr class="form09b-average-row">

                            <td
                              colspan="4"
                              class="form09b-average-label"
                            >
                              Average
                            </td>

                            ${
                              summaryMetricKeys.map(key => {

                                let averageValue = '';

                                if (
                                  key === cvKey ||
                                  key === convertedLbsKey ||
                                  key === avgObservedWeightKey
                                ) {

                                  averageValue = calculateAverage(
                                    qualityRecords.map(item =>
                                      item.summaryMetrics?.[key]
                                    )
                                  );

                                }

                                const isConvertedRange =
                                  /converted.*range/i.test(key);

                                const originalCell = `
                                  <td class="summary-column numeric-cell ${isConvertedRange ? 'conv-range-cell' : ''}">
                                    ${escapeHtml(averageValue)}
                                  </td>
                                `;

                                if (key === avgObservedWeightKey) {

                                  const calculatedAverage = calculateAverage(
                                    qualityRecords.map(item =>
                                      calculateAvgObservedLbs(item)
                                    )
                                  );

                                  return originalCell + `
                                    <td class="calculated-summary-column numeric-cell">
                                      ${escapeHtml(calculatedAverage)}
                                    </td>
                                  `;
                                }

                                return originalCell;

                              }).join('')
                            }

                            ${
                              !avgObservedWeightKey
                                ? `
                                  <td class="calculated-summary-column numeric-cell">
                                    ${escapeHtml(
                                      calculateAverage(
                                        qualityRecords.map(item =>
                                          calculateAvgObservedLbs(item)
                                        )
                                      )
                                    )}
                                  </td>
                                `
                                : ''
                            }

                            <td></td>

                          </tr>

                        ` : '';

                        /* SPACER ROW */

                        const spacerRow =
                          qualityRecords.length === 1 &&
                          qualityIndex < qualityEntries.length - 1
                            ? `
                              <tr class="form09b-spacer-row">
                                <td colspan="${5 + totalSummaryColumns}"></td>
                              </tr>
                            `
                            : '';

                        return dataRows + averageRow + spacerRow;

                      }).join('');

                    /* RETURN SHIFT SECTION */

                    return `

                      <div class="form09b-shift-section">

                        <h3 class="form09b-shift-heading">
                          Shift: ${escapeHtml(shiftId)}
                        </h3>

                        <table class="form09b-table">

                          <thead>

                            <tr>

                              <th rowspan="2" class="machine-heading">
                                Machine No
                              </th>

                              <th rowspan="2" class="quality-heading">
                                Quality
                              </th>

                              <th rowspan="2" class="observed-weight-heading">
                                Obs Wt (Gm/${escapeHtml(standardTestLength)})
                              </th>

                              <th rowspan="2" class="mr-column">
                                MR %
                              </th>

                              ${
                                totalSummaryColumns > 0 ? `
                                  <th
                                    colspan="${totalSummaryColumns}"
                                    class="summary-heading"
                                  >
                                    Summary
                                  </th>
                                ` : ''
                              }

                              <th rowspan="2" class="result-heading">
                                Result
                              </th>

                            </tr>

                            <tr>

                              ${summaryHeaders}

                              ${extraCalculatedHeader}

                            </tr>

                          </thead>

                          <tbody>

                            ${qualityRows}

                          </tbody>

                        </table>

                      </div>

                    `;

                  }).join('')
              }

            </div>
          `;
        }
        // FORM-10: SHIFT-WISE REPORT
        if (formCode === 'FORM-10') {

          // --------------------------------------------------
          // FORM-10: Spinning – Yarn Count Checking
          // A4 PORTRAIT PRINT LAYOUT
          // --------------------------------------------------

          const readingColumns = [
            { key: 'frameNo', label: 'Frame No.' },
            { key: 'DP', label: 'DP' },
            { key: 'TP', label: 'TP' },
            {
              key: 'nominalCountLbs',
              label: 'Nominal Yarn Count (lbs/spyndle)',
            },
            { key: 'quality', label: 'Quality' },
            {
              key: 'observedMR',
              label: 'Observed MR (%)',
            },
            { key: 'observedWt', label: 'Observed WT (gm)' },
            { key: 'observedCountLbs', label: 'Observed Count' },
            {
              key: 'convertedWt',
              label: 'Converted Weight in 14400 YDS (LBS)',
            },
            { key: 'result', label: 'Result' },
          ];

          // Safely format values for HTML
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '';
            }

            return escapeHtml(value);
          };

          // Calculate average
          const calculateAverage = (
            readingRows: any[],
            field: string
          ) => {
            const values = readingRows
              .map(row => Number(row?.[field]))
              .filter(value => Number.isFinite(value));

            if (values.length === 0) {
              return '';
            }

            const average =
              values.reduce((total, value) => total + value, 0) /
              values.length;

            return average.toFixed(2);
          };

          // Group records by shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // Clean form title
          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^Spinning\s*[–-]\s*/i, '')
            .trim();

          // Top-level information
          const firstRecord = records[0];

          const reportDate =
            firstRecord?.inspectionDate || '';

          const temperature =
            firstRecord?.formData?.temperature ?? '';

          const roomHumidity =
            firstRecord?.formData?.roomHumidity ?? '';

          return `

            <style>

              .form10-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000 !important;
              }

              .form10-report * {
                box-sizing: border-box !important;
                color: #000 !important;
              }

              .form10-report h2 {
                text-align: center;
                font-size: 17px;
                font-weight: 900;
                margin: 0 0 8px;
              }

              .form10-report p {
                font-size: 11px;
                font-weight: 700;
                text-align: center;
                line-height: 1.5;
              }

              /* TABLE */

              .form10-report table {
                width: 100% !important;
                border-collapse: collapse !important;
                table-layout: fixed !important;
                margin: 0 !important;
              }

              /* PORTRAIT COLUMN WIDTHS - TOTAL 100% */

              .form10-report th:nth-child(1),
              .form10-report td:nth-child(1) {
                width: 8%;
              }

              .form10-report th:nth-child(2),
              .form10-report td:nth-child(2) {
                width: 5%;
              }

              .form10-report th:nth-child(3),
              .form10-report td:nth-child(3) {
                width: 5%;
              }

              .form10-report th:nth-child(4),
              .form10-report td:nth-child(4) {
                width: 12%;
              }

              .form10-report th:nth-child(5),
              .form10-report td:nth-child(5) {
                width: 9%;
              }

              .form10-report th:nth-child(6),
              .form10-report td:nth-child(6) {
                width: 10%;
              }

              .form10-report th:nth-child(7),
              .form10-report td:nth-child(7) {
                width: 10%;
              }

              .form10-report th:nth-child(8),
              .form10-report td:nth-child(8) {
                width: 10%;
              }

              .form10-report th:nth-child(9),
              .form10-report td:nth-child(9) {
                width: 21%;
              }

              .form10-report th:nth-child(10),
              .form10-report td:nth-child(10) {
                width: 10%;
              }

              /* ALL TABLE CELLS */

              .form10-report th,
              .form10-report td {
                border: 1px solid #000 !important;
                padding: 4px 2px !important;
                text-align: center !important;
                vertical-align: middle !important;
                color: #000 !important;
              }

              /* TABLE HEADER */

              .form10-report th {
                font-size: 9px !important;
                font-weight: 900 !important;
                line-height: 1.25 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-wrap: break-word !important;
                word-break: normal !important;
                padding: 5px 2px !important;
                background: #fff !important;
              }

              /* TABLE DATA */

              .form10-report td {
                font-size: 10px !important;
                font-weight: 600 !important;
                line-height: 1.3 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: normal !important;
              }

              /* FRAME NO. AND QUALITY */

              .form10-report tbody td:first-child,
              .form10-report tbody td:nth-child(5) {
                font-size: 10px !important;
                font-weight: 900 !important;
              }

              /* AVERAGE ROW */

              .form10-report tbody tr[style*="font-weight"] td {
                font-weight: 900 !important;
                border-top: 2px solid #000 !important;
              }

              /* SHIFT HEADING */

              .form10-report .shift-heading {
                margin: 9px 0 5px;
                font-size: 12px;
                font-weight: 900;
                color: #000;
              }

              .form10-report .inspection-block {
                margin-bottom: 12px;
                width: 100%;
              }

              /* PRINT SETTINGS */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 6mm 5mm;
                }

                html,
                body {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form10-report,
                .form10-report * {
                  color: #000 !important;
                  -webkit-text-fill-color: #000 !important;
                  text-shadow: none !important;
                }

                .form10-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                /* PRINT FORM TITLE */

                .form10-report h2 {
                  font-size: 18px !important;
                  font-weight: 900 !important;
                  margin-bottom: 7px !important;
                }

                /* PRINT DESCRIPTION */

                .form10-report p {
                  font-size: 12px !important;
                  font-weight: 800 !important;
                  line-height: 1.4 !important;
                  margin: 4px 0 8px !important;
                }

                /* PRINT TABLE */

                .form10-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  page-break-inside: auto !important;
                }

                .form10-report th,
                .form10-report td {
                  border: 1px solid #000 !important;
                  padding: 4px 2px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  color: #000 !important;
                  -webkit-text-fill-color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  line-height: 1.25 !important;
                }

                /* PRINT COLUMN HEADERS: 11px */

                .form10-report th {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  line-height: 1.25 !important;
                  padding: 5px 2px !important;
                }

                /* PRINT TABLE DATA: 12px → 14px */

                .form10-report td {
                  font-size: 14px !important;
                  font-weight: 600 !important;
                  line-height: 1.3 !important;
                }

                /* QUALITY COLUMN: KEEP AT 12px */

                .form10-report tbody td:nth-child(5) {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                }

                /* AVERAGE ROW: 14px → 13px */

                .form10-report tbody tr[style*="font-weight"] td {
                  font-size: 13px !important;
                  font-weight: 900 !important;
                  border-top: 2px solid #000 !important;
                }

                /* REPEATED TABLE HEADER */

                .form10-report thead {
                  display: table-header-group !important;
                }

                .form10-report tfoot {
                  display: table-footer-group !important;
                }

                /* AVOID ROW BREAKING */

                .form10-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form10-report .inspection-block {
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                  margin-bottom: 10px !important;
                }

                /* SHIFT HEADING */

                .form10-report .shift-heading {
                  font-size: 13px !important;
                  font-weight: 900 !important;
                  margin: 8px 0 5px !important;
                }

              }

            </style>

            <div class="form-section form10-report">

              <!-- FORM TITLE -->

              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- DATE, TEMPERATURE AND HUMIDITY -->

              <p>
                Date: ${formatValue(reportDate)}
                &nbsp; | &nbsp;
                Temperature (°C): ${formatValue(temperature)}
                &nbsp; | &nbsp;
                Room Humidity (%): ${formatValue(roomHumidity)}
              </p>

              <!-- STANDARD CONVERTED WEIGHT RANGE -->

              <p style="margin-bottom: 12px;">
                Standard Converted Weight Range:
                Nominal Yarn Count ± 5%
              </p>

              <!-- SHIFT GROUPS -->

              ${Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => `

                  <div class="shift-section">

                    <h3 class="shift-heading">
                      Shift: ${formatValue(shiftId)}
                    </h3>

                    <!-- EACH INSPECTION ENTRY -->

                    ${shiftRecords.map(item => {

                      const readingRows = Array.isArray(item.readingRows)
                        ? item.readingRows
                        : [];

                      return `

                        <div class="inspection-block">

                          <table>

                            <thead>
                              <tr>
                                ${readingColumns.map(column => `
                                  <th>
                                    ${escapeHtml(column.label)}
                                  </th>
                                `).join('')}
                              </tr>
                            </thead>

                            <tbody>

                              <!-- ALL READING ROWS -->

                              ${readingRows.map((row: any) => `
                                <tr>
                                  ${readingColumns.map(column => `
                                    <td>
                                      ${formatValue(row[column.key])}
                                    </td>
                                  `).join('')}
                                </tr>
                              `).join('')}

                              <!-- AVERAGE ROW -->

                              ${readingRows.length > 1 ? `
                                <tr style="
                                  font-weight: 900;
                                  border-top: 2px solid #000;
                                ">

                                  ${readingColumns.map(column => {

                                    let averageValue = '';

                                    if (column.key === 'observedMR') {

                                      averageValue = calculateAverage(
                                        readingRows,
                                        'observedMR'
                                      );

                                    } else if (
                                      column.key === 'observedCountLbs'
                                    ) {

                                      averageValue = calculateAverage(
                                        readingRows,
                                        'observedCountLbs'
                                      );

                                    } else if (
                                      column.key === 'convertedWt'
                                    ) {

                                      averageValue = calculateAverage(
                                        readingRows,
                                        'convertedWt'
                                      );

                                    } else if (column.key === 'frameNo') {

                                      averageValue = 'AVG';
                                    }

                                    return `
                                      <td style="font-weight:900;">
                                        ${formatValue(averageValue)}
                                      </td>
                                    `;

                                  }).join('')}

                                </tr>
                              ` : ''}

                            </tbody>

                          </table>

                        </div>

                      `;
                    }).join('')}

                  </div>

                `).join('')}

            </div>
          `;
        }
        // FORM-11: SHIFT-WISE REPORT
        if (formCode === 'FORM-11') {

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          const displayFormTitle = formTitle
            .replace(/^Spinning\s*[–-]\s*/i, '')
            .trim();

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // GET SUMMARY METRICS
          // --------------------------------------------------

          const getMetric = (
            metrics: any,
            keys: string[]
          ) => {
            for (const key of keys) {
              const value = metrics?.[key];

              if (
                value !== undefined &&
                value !== null &&
                value !== ''
              ) {
                return value;
              }
            }

            return '';
          };

          // --------------------------------------------------
          // FORM-11 SUMMARY METRICS
          // --------------------------------------------------

          const getSummaryMetrics = (item: any) => {
            const sm = item.summaryMetrics || {};

            return [
              {
                label: 'Avg Obs Count',
                value: getMetric(sm, [
                  'avgObservedCount',
                  'avgObservedCount',
                  'avgObservedCount',
                ]),
              },
              {
                label: 'Avg MR',
                value: getMetric(sm, [
                  'avgMR',
                  'avgMr',
                  'averageMR',
                ]),
              },
              {
                label: 'Avg Converted Wt',
                value: getMetric(sm, [
                  'avgConvertedWt',
                  'averageConvertedWt',
                ]),
              },
              {
                label: 'Converted Wt Range',
                value: getMetric(sm, [
                  'convertedWtRange',
                  'convertedWeightRange',
                ]),
              },
              {
                label: 'Converted Wt CV Percent',
                value: getMetric(sm, [
                  'convertedWtCvPercent',
                  'convertedWeightCvPercent',
                  'convertedWtCVPercent',
                ]),
              },
              {
                label: 'Avg Quality Ratio',
                value: getMetric(sm, [
                  'avgQualityRatio',
                  'averageQualityRatio',
                ]),
              },
              {
                label: 'Avg Breaking Strength Lbs',
                value: getMetric(sm, [
                  'avgBreakingStrengthLbs',
                  'averageBreakingStrengthLbs',
                  'avgBreakingStrLbs',
                ]),
              },
              {
                label: 'Breaking Strength CV Percent',
                value: getMetric(sm, [
                  'breakingStrengthCvPercent',
                  'breakingStrengthCVPercent',
                  'breakingStrCvPercent',
                ]),
              },
              {
                label: 'Breaking Strength Range',
                value: getMetric(sm, [
                  'breakingStrengthRange',
                  'breakingStrRange',
                ]),
              },
              {
                label: 'Minimum Quality Ratio Percent',
                value: getMetric(sm, [
                  'minimumQualityRatioPercent',
                  'minQualityRatioPercent',
                  'minQualityRatio',
                ]),
              },
              {
                label: 'Maximum Quality Ratio Percent',
                value: getMetric(sm, [
                  'maxmumQualityRatioPercent',
                  'maximumQualityRatioPercent',
                  'maxQualityRatioPercent',
                  'maxQualityRatio',
                ]),
              },
              {
                label: 'Avg TPI',
                value: getMetric(sm, [
                  'avgTpi',
                  'avgTPI',
                  'averageTpi',
                ]),
              },
              {
                label: 'TPI CV Percent',
                value: getMetric(sm, [
                  'tpiCvPercent',
                  'tpiCVPercent',
                  'tpiCv',
                ]),
              },
              {
                label: 'TPI Range',
                value: getMetric(sm, [
                  'tpiRange',
                ]),
              }
            ];
          };

          // --------------------------------------------------
          // READING COLUMNS
          // --------------------------------------------------

          const readingColumns = [
            {
              key: 'sampleNo',
              label: 'Sample No.',
            },
            {
              key: 'observedWt',
              label: 'Observed WT (gm)',
            },
            {
              key: 'observedCountLbs',
              label: 'Obs Wt in LBS/1400Y',
            },
            {
              key: 'observedMoisture',
              label: 'Observed Moisture (%)',
            },
            {
              key: 'convertedWeightYds',
              label: 'Converted Wt in LBS/14400 YDS',
            },
            {
              key: 'tpi',
              label: 'TPI',
            },
          ];

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `

          <style>

          .form11-report {
            width: 100%;
            box-sizing: border-box;
            font-family: Arial, Helvetica, sans-serif;
            color: #000;
            --form11-shift-bg: #FFF1EE;
          }

          .form11-report *,
          .form11-report *::before,
          .form11-report *::after {
            box-sizing: border-box;
            color: #000;
          }

          /* REPORT TITLE */

          .form11-report h2 {
            text-align: center;
            font-size: 16px;
            font-weight: 900;
            margin: 0 0 4px;
          }

          .form11-report .form11-date {
            text-align: center;
            font-size: 10px;
            font-weight: 800;
            margin: 0 0 3px;
            line-height: 1.1;
          }

          /* SHIFT SECTION */

          .form11-report .shift-section {
            width: 100%;
            margin-bottom: 8px;
          }

          .form11-report .shift-heading {
            font-size: 11px;
            font-weight: 900;
            margin: 6px 0;
            padding: 3px 5px;
            background: var(--form11-shift-bg);
            border: none;
            color: #000;
          }

          /* INSPECTION BLOCK */

          .form11-report .inspection-section {
            width: 100%;
            border: 3px solid #000;
            padding: 4px;
            margin-bottom: 12px;
            box-sizing: border-box;
            page-break-inside: avoid;
            break-inside: avoid;
          }

          /* INSPECTION INFORMATION */

          .form11-report .inspection-info {
            display: grid;
            grid-template-columns: repeat(4, minmax(0, 1fr));
            gap: 6px;
            margin-bottom: 7px;
            width: 100%;
          }

          .form11-report .info-card {
            border: 2.5px solid #000;
            padding: 3px;
            min-width: 0;
            background: #FFFFFF;
            display: flex;
            flex-direction: row;
            align-items: flex-start;
            gap: 3px;
          }

          .form11-report .info-label {
            font-size: 9px;
            font-weight: 900;
            margin-bottom: 0;
            line-height: 1.1;
            flex-shrink: 0;
          }

          .form11-report .info-value {
            font-size: 10px;
            font-weight: 800;
            line-height: 1.15;
            overflow-wrap: anywhere;
            word-break: break-word;
            min-width: 0;
          }

          /* READING TABLE */

          .form11-report .reading-heading {
            font-size: 11px;
            font-weight: 900;
            margin: 7px 0;
          }

          .form11-report .reading-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            margin: 0;
            font-size: 8.5px;
          }

          .form11-report .reading-table th,
          .form11-report .reading-table td {
            border: 1.5px solid #000;
            padding: 2px 1px;
            text-align: center;
            vertical-align: middle;
            white-space: normal;
            overflow-wrap: anywhere;
            word-break: normal;
            color: #000;
          }

          /* TABLE HEADER */

          .form11-report .reading-table th {
            background: var(--form11-shift-bg);
            font-size: 8.5px;
            font-weight: 900;
            line-height: 1.15;
            padding: 3px 2px;
          }

          /* TABLE DATA */

          .form11-report .reading-table td {
            background: #FFFFFF;
            font-size: 8.5px;
            font-weight: 800;
            line-height: 1.15;
          }

          .form11-report .reading-table .sample-column {
            width: 6%;
          }

          .form11-report .reading-table .reading-column {
            width: 11%;
          }

          .form11-report .reading-table .bs-column {
            width: 5%;
          }

          /* GROUP AND SUB HEADERS */

          .form11-report .reading-table .group-header,
          .form11-report .reading-table .sub-header {
            background: var(--form11-shift-bg);
            font-size: 8.5px;
            font-weight: 900;
            text-align: center;
            vertical-align: middle;
          }

          /* SUMMARY SECTION */

          .form11-report .summary-container {
            width: 100%;
            min-width: 0;
            margin-top: 7px;
          }

          /* SUMMARY HEADING */

          .form11-report .summary-heading {
            font-size: 11px;
            font-weight: 900;
            margin: 7px 0;
            border: 2.5px solid #000;
            padding: 3px 5px;
            background: var(--form11-shift-bg);
            color: #000;
          }

          .form11-report .summary-grid {
            display: grid;
            grid-template-columns: repeat(5, minmax(0, 1fr));
            gap: 6px;
            width: 100%;
          }

          /* SUMMARY CARDS */

          .form11-report .summary-card {
            border: 2.5px solid #000;
            background: var(--form11-shift-bg);
            padding: 3px 2px;
            min-height: 30px;
            text-align: center;
            display: flex;
            flex-direction: column;
            justify-content: center;
            overflow: hidden;
            break-inside: avoid;
          }

          .form11-report .summary-label {
            font-size: 8.5px;
            font-weight: 900;
            line-height: 1.1;
            margin-bottom: 2px;
            color: #000;
            overflow-wrap: anywhere;
            word-break: break-word;
          }

          .form11-report .summary-value {
            font-size: 10px;
            font-weight: 900;
            line-height: 1.1;
            color: #000;
            overflow-wrap: anywhere;
            word-break: break-word;
          }

          /* AVG CONVERTED WT */

          .form11-report .summary-card:nth-child(6) .summary-value {
            font-size: 12px;
            font-weight: 900;
            line-height: 1.15;
          }

          /* RESULT */

          .form11-report .result-row {
            width: 100%;
            border: 3px solid #000;
            padding: 4px;
            margin-top: 7px;
            background: #FFFFFF;
            font-size: 10px;
            font-weight: 900;
          }

          .form11-report .result-label,
          .form11-report .result-value {
            font-weight: 900;
          }

          /* REMARKS */

          .form11-report .remarks-section {
            margin-top: 7px;
            font-size: 9px;
            font-weight: 800;
            line-height: 1.15;
            overflow-wrap: anywhere;
          }

          .form11-report .remarks-label {
            font-weight: 900;
          }

          /* PRINT SETTINGS */

          @media print {

            @page {
              size: A4 portrait;
              margin: 4mm 5mm;
            }

            html,
            body {
              width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
            }

            .form11-report,
            .form11-report * {
              color: #000 !important;
              -webkit-text-fill-color: #000 !important;
              text-shadow: none !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

            .form11-report {
              width: 100% !important;
              max-width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
              font-family: Arial, Helvetica, sans-serif !important;
            }

            /* TITLE */

            .form11-report h2 {
              font-size: 14px !important;
              font-weight: 900 !important;
              margin: 0 0 2px !important;
            }

            .form11-report .form11-date {
              font-size: 9px !important;
              font-weight: 900 !important;
              margin: 0 0 2px !important;
              line-height: 1.05 !important;
            }

            /* SHIFT HEADING */

            .form11-report .shift-section {
              margin-bottom: 7px !important;
            }

            .form11-report .shift-heading {
              font-size: 10px !important;
              font-weight: 900 !important;
              margin: 5px 0 !important;
              padding: 2px 5px !important;
              background: var(--form11-shift-bg) !important;
              border: none !important;
            }

            /* INSPECTION BLOCK */

            .form11-report .inspection-section {
              border: 3px solid #000 !important;
              padding: 4px !important;
              margin-bottom: 12px !important;

              page-break-inside: avoid !important;
              break-inside: avoid !important;

              page-break-after: auto !important;
              break-after: auto !important;
            }

            /* INFORMATION CARDS */

            .form11-report .inspection-info {
              display: grid !important;
              grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
              gap: 6px !important;
              margin-bottom: 6px !important;
            }

            .form11-report .info-card {
              border: 2.5px solid #000 !important;
              padding: 2px 3px !important;
              background: #FFFFFF !important;
              min-width: 0 !important;
              display: flex !important;
              flex-direction: row !important;
              align-items: flex-start !important;
              gap: 3px !important;
            }

            .form11-report .info-label {
              font-size: 8.5px !important;
              font-weight: 900 !important;
              margin-bottom: 0 !important;
              line-height: 1.05 !important;
              flex-shrink: 0 !important;
            }

            .form11-report .info-value {
              font-size: 9.5px !important;
              font-weight: 900 !important;
              line-height: 1.1 !important;
              overflow-wrap: anywhere !important;
              word-break: break-word !important;
              min-width: 0 !important;
            }

            /* READING TABLE */

            .form11-report .reading-heading {
              font-size: 10px !important;
              font-weight: 900 !important;
              margin: 7px 0 !important;
            }

            .form11-report .reading-table {
              width: 100% !important;
              table-layout: fixed !important;
              border-collapse: collapse !important;
              margin: 0 !important;
              font-size: 8px !important;
            }

            .form11-report .reading-table th,
            .form11-report .reading-table td {
              border: 1.5px solid #000 !important;
              padding: 2px 1px !important;
              text-align: center !important;
              vertical-align: middle !important;
              white-space: normal !important;
              overflow-wrap: anywhere !important;
              word-break: normal !important;
              line-height: 1.1 !important;
              color: #000 !important;
            }

            /* TABLE HEADERS */

            .form11-report .reading-table th,
            .form11-report .reading-table .group-header,
            .form11-report .reading-table .sub-header {
              background: var(--form11-shift-bg) !important;
              font-size: 8px !important;
              font-weight: 900 !important;
              line-height: 1.1 !important;
              padding: 3px 1px !important;
            }

            /* TABLE DATA */

            .form11-report .reading-table td {
              background: #FFFFFF !important;
              font-size: 8px !important;
              font-weight: 900 !important;
            }

            .form11-report .reading-table .sample-column {
              width: 6% !important;
            }

            .form11-report .reading-table .reading-column {
              width: 11% !important;
            }

            .form11-report .reading-table .bs-column {
              width: 5% !important;
            }

            /* REPEAT TABLE HEADERS */

            .form11-report thead {
              display: table-header-group !important;
            }

            .form11-report tfoot {
              display: table-footer-group !important;
            }

            .form11-report .reading-table tr {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }

            /* SUMMARY */

            .form11-report .summary-container {
              width: 100% !important;
              margin-top: 7px !important;
            }

            /* SUMMARY HEADING */

            .form11-report .summary-heading {
              font-size: 10px !important;
              font-weight: 900 !important;
              margin: 7px 0 !important;
              padding: 2px 5px !important;
              background: var(--form11-shift-bg) !important;
              border: 2.5px solid #000 !important;
            }

            .form11-report .summary-grid {
              display: grid !important;
              grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
              gap: 6px !important;
              width: 100% !important;
            }

            /* SUMMARY CARDS */

            .form11-report .summary-card {
              border: 2.5px solid #000 !important;
              background: var(--form11-shift-bg) !important;
              min-height: 26px !important;
              padding: 2px !important;
              text-align: center !important;
              display: flex !important;
              flex-direction: column !important;
              justify-content: center !important;
              overflow: hidden !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }

            .form11-report .summary-label {
              font-size: 8px !important;
              font-weight: 900 !important;
              line-height: 1.05 !important;
              margin-bottom: 2px !important;
              color: #000 !important;
              overflow-wrap: anywhere !important;
              word-break: break-word !important;
            }

            .form11-report .summary-value {
              font-size: 9.5px !important;
              font-weight: 900 !important;
              line-height: 1.05 !important;
              color: #000 !important;
              overflow-wrap: anywhere !important;
              word-break: break-word !important;
            }

            /* AVG CONVERTED WT */

            .form11-report .summary-card:nth-child(6) .summary-value {
              font-size: 11.5px !important;
              font-weight: 900 !important;
              line-height: 1.1 !important;
            }

            /* RESULT */

            .form11-report .result-row {
              border: 3px solid #000 !important;
              padding: 4px !important;
              margin-top: 7px !important;
              background: #FFFFFF !important;
              font-size: 9px !important;
              font-weight: 900 !important;
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }

            .form11-report .result-label,
            .form11-report .result-value {
              font-size: 9px !important;
              font-weight: 900 !important;
            }

            /* REMARKS */

            .form11-report .remarks-section {
              font-size: 9px !important;
              font-weight: 800 !important;
              margin-top: 7px !important;
              line-height: 1.1 !important;
            }

            .form11-report .remarks-label {
              font-weight: 900 !important;
            }

            /* KEEP EACH INSPECTION BLOCK TOGETHER */

            .form11-report .inspection-section {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }

            /* NO FORCED PAGE BREAK AFTER TWO BLOCKS */

            .form11-report .inspection-section:nth-of-type(2n):not(:last-of-type) {
              page-break-after: auto !important;
              break-after: auto !important;
            }

          }

          </style>

          <div class="form-section form11-report">

            <!-- FORM TITLE -->

            <h2>
              ${formatValue(formCode)} -
              ${formatValue(displayFormTitle)}
            </h2>

            <!-- DATE -->

            <p class="form11-date">
              Date: ${formatValue(reportDate)}
            </p>

            <p class="form11-date">
              Pass / Fail decision should be made by the SQC Head for each inspection
            </p>

            <!-- SHIFT-WISE REPORT -->

            ${
              Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => `

                  <div class="shift-section">

                    <h3 class="shift-heading">
                      Shift: ${formatValue(
                        shiftRecords[0]?.shiftId || shiftId
                      )}
                    </h3>

                    ${
                      shiftRecords
                        .map((item: any) => {

                          const formData = item.formData || {};

                          const readingRows = Array.isArray(item.readingRows)
                            ? item.readingRows
                            : [];

                          const summaryMetrics =
                            getSummaryMetrics(item);

                          const validReadingRows = readingRows.filter(
                            (reading: any) =>
                              reading?.breakingStrengthLbs !== null &&
                              reading?.breakingStrengthLbs !== undefined &&
                              reading?.breakingStrengthLbs !== ''
                          );

                          const totalTableRows = Math.ceil(
                            validReadingRows.length / 5
                          );

                          const inspectionInfo = [
                            {
                              label: 'Frame No.',
                              value: formData.frameNo,
                            },
                            {
                              label: 'Frame Type',
                              value: formData.frameType,
                            },
                            {
                              label: 'Quality',
                              value: formData.quality || item.qualityName,
                            },
                            {
                              label: 'Nominal Count',
                              value: formData.nominalCountLbs,
                            },
                            {
                              label: 'DP',
                              value: formData.DP,
                            },
                            {
                              label: 'TP',
                              value: formData.TP,
                            },
                            {
                              label: 'Temperature',
                              value:
                                formData.temperature !== '' &&
                                formData.temperature !== null &&
                                formData.temperature !== undefined
                                  ? `${formData.temperature} °C`
                                  : '',
                            },
                            {
                              label: 'Humidity',
                              value:
                                formData.roomHumidity !== '' &&
                                formData.roomHumidity !== null &&
                                formData.roomHumidity !== undefined
                                  ? `${formData.roomHumidity} %`
                                  : '',
                            },
                            {
                              label: 'Standard Test Length',
                              value:
                                formData.standardTestLength !== '' &&
                                formData.standardTestLength !== null &&
                                formData.standardTestLength !== undefined
                                  ? `${formData.standardTestLength}Y`
                                  : '',
                            },
                          ];

                          return `

                            <div class="inspection-section">

                              <!-- INSPECTION INFORMATION CARDS -->

                              <div class="inspection-info">

                                ${
                                  inspectionInfo
                                    .map(info => `
                                      <div class="info-card">

                                        <span class="info-label">
                                          ${formatValue(info.label)} :
                                        </span>

                                        <span class="info-value">
                                          ${formatValue(info.value)}
                                        </span>

                                      </div>
                                    `)
                                    .join('')
                                }

                              </div>

                              <!-- READING TABLE -->

                              <div class="reading-heading">
                                Inspection Readings
                              </div>

                              <table class="reading-table">

                                <thead>

                                  <tr>

                                    ${readingColumns.map((column, index) => `
                                      <th
                                        rowspan="2"
                                        class="${
                                          index === 0
                                            ? 'sample-column'
                                            : 'reading-column'
                                        }"
                                      >
                                        ${escapeHtml(column.label)}
                                      </th>
                                    `).join('')}

                                    <th
                                      colspan="5"
                                      class="group-header"
                                    >
                                      Breaking Strength (lbs)
                                    </th>

                                  </tr>

                                  <tr>
                                    <th class="bs-column sub-header">1</th>
                                    <th class="bs-column sub-header">2</th>
                                    <th class="bs-column sub-header">3</th>
                                    <th class="bs-column sub-header">4</th>
                                    <th class="bs-column sub-header">5</th>
                                  </tr>

                                </thead>

                                <tbody>

                                  ${
                                    totalTableRows > 0
                                      ? Array.from(
                                          { length: totalTableRows },
                                          (_, rowIndex) => {

                                            const reading =
                                              validReadingRows[rowIndex];

                                            const firstBsIndex =
                                              rowIndex * 5;

                                            return `
                                              <tr>

                                                <td>
                                                  ${rowIndex + 1}
                                                </td>

                                                <td>
                                                  ${formatValue(
                                                    reading?.observedWt
                                                  )}
                                                </td>

                                                <td>
                                                  ${formatValue(
                                                    reading?.observedCountLbs
                                                  )}
                                                </td>

                                                <td>
                                                  ${formatValue(
                                                    reading?.observedMoisture
                                                  )}
                                                </td>

                                                <td>
                                                  ${formatValue(
                                                    reading?.convertedWeightYds
                                                  )}
                                                </td>

                                                <td>
                                                  ${formatValue(
                                                    reading?.tpi
                                                  )}
                                                </td>

                                                ${
                                                  Array.from(
                                                    { length: 5 },
                                                    (_, index) => `
                                                      <td>
                                                        ${formatValue(
                                                          validReadingRows[
                                                            firstBsIndex + index
                                                          ]?.breakingStrengthLbs
                                                        )}
                                                      </td>
                                                    `
                                                  ).join('')
                                                }

                                              </tr>
                                            `;
                                          }
                                        ).join('')
                                      : `
                                        <tr>
                                          <td colspan="${
                                            readingColumns.length + 5
                                          }">
                                            No reading data available
                                          </td>
                                        </tr>
                                      `
                                  }

                                </tbody>

                              </table>

                              <!-- SUMMARY CARDS -->

                              <div class="summary-container">

                                <div class="summary-heading">
                                  Summary
                                </div>

                                <div class="summary-grid">

                                  ${
                                    summaryMetrics
                                      .map(metric => `
                                        <div class="summary-card">

                                          <div class="summary-label">
                                            ${escapeHtml(metric.label)}
                                          </div>

                                          <div class="summary-value">
                                            ${formatValue(metric.value)}
                                          </div>

                                        </div>
                                      `)
                                      .join('')
                                  }

                                  <div class="summary-card">

                                    <div class="summary-label">
                                      Result
                                    </div>

                                    <div class="summary-value">
                                      ${formatValue(item.result)}
                                    </div>

                                  </div>

                                </div>

                              </div>

                              <!-- REMARKS -->

                              ${
                                item.remarks ||
                                item.correctionRemarks ||
                                item.approvalRemarks
                                  ? `
                                    <div class="remarks-section">

                                      ${
                                        item.remarks
                                          ? `
                                            <div>
                                              <span class="remarks-label">
                                                Remarks:
                                              </span>
                                              ${formatValue(item.remarks)}
                                            </div>
                                          `
                                          : ''
                                      }

                                      ${
                                        item.correctionRemarks
                                          ? `
                                            <div>
                                              <span class="remarks-label">
                                                Correction Remarks:
                                              </span>
                                              ${formatValue(item.correctionRemarks)}
                                            </div>
                                          `
                                          : ''
                                      }

                                      ${
                                        item.approvalRemarks
                                          ? `
                                            <div>
                                              <span class="remarks-label">
                                                Approval Remarks:
                                              </span>
                                              ${formatValue(item.approvalRemarks)}
                                            </div>
                                          `
                                          : ''
                                      }

                                    </div>
                                  `
                                  : ''
                              }

                            </div>

                          `;
                        })
                        .join('')
                    }

                  </div>

                `)
                .join('')
            }

          </div>
          `;
        }
        // FORM-13: SHIFT-WISE REPORT
        if (formCode === 'FORM-13') {

          // --------------------------------------------------
          // FORM-13: Beaming – No. of Ends Checking at Beaming
          // A4 Portrait Print Layout
          // Pagination updated to prevent blank first pages
          // --------------------------------------------------

          const readingColumns = [
            { key: 'sampleNo', label: 'Sl. No.' },
            { key: 'quality', label: 'Quality' },
            { key: 'zone', label: 'Zone' },
            { key: 'beamNo', label: 'Beam No.' },
            { key: 'laidLength', label: 'Laid Length (M)' },
            { key: 'spoolMark', label: 'Spool Mark' },
            { key: 'standard', label: 'Standard No. of Ends' },
            { key: 'observed', label: 'Observed No. of Ends' },
            { key: 'diffends', label: 'Difference in Ends' },
            { key: 'actiontaken', label: 'Action Taken' },
          ];

          // Safely format values for HTML
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '';
            }

            return escapeHtml(value);
          };

          // Calculate average from reading rows
          const calculateAverage = (
            readingRows: any[],
            field: string
          ) => {
            const values = readingRows
              .filter(row =>
                row?.[field] !== null &&
                row?.[field] !== undefined &&
                row?.[field] !== ''
              )
              .map(row => Number(row[field]))
              .filter(value => Number.isFinite(value));

            if (values.length === 0) {
              return '';
            }

            const average =
              values.reduce((total, value) => total + value, 0) /
              values.length;

            return average.toFixed(2);
          };

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          const displayFormTitle = formTitle
            .replace(/^Selection\s*[–-]\s*/i, '')
            .replace(/^Beaming\s*[–-]\s*/i, '')
            .trim();

          // Group records by Shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          return `

            <style>

              .form13-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000 !important;
              }

              .form13-report * {
                box-sizing: border-box !important;
                color: #000 !important;
              }

              /* FORM TITLE */

              .form13-report h2 {
                text-align: center;
                font-size: 17px;
                font-weight: 900;
                margin: 0 0 8px;
              }

              .form13-report p {
                font-size: 11px;
                font-weight: 700;
                text-align: center;
                line-height: 1.5;
              }

              /* TABLE */

              .form13-report table {
                width: 100% !important;
                border-collapse: collapse !important;
                table-layout: fixed !important;
                margin: 0 !important;
              }

              /*
              * UPDATED COLUMN WIDTHS
              * Quality increased
              * Beam No. decreased
              * Laid Length decreased
              * Difference in Ends decreased
              * Total = 100%
              */

              /* Sl. No. */
              .form13-report th:nth-child(1),
              .form13-report td:nth-child(1) {
                width: 6%;
              }

              /* Quality - increased */
              .form13-report th:nth-child(2),
              .form13-report td:nth-child(2) {
                width: 14%;
              }

              /* Zone */
              .form13-report th:nth-child(3),
              .form13-report td:nth-child(3) {
                width: 7%;
              }

              /* Beam No. - decreased */
              .form13-report th:nth-child(4),
              .form13-report td:nth-child(4) {
                width: 6%;
              }

              /* Laid Length (M) - decreased */
              .form13-report th:nth-child(5),
              .form13-report td:nth-child(5) {
                width: 7%;
              }

              /* Spool Mark */
              .form13-report th:nth-child(6),
              .form13-report td:nth-child(6) {
                width: 9%;
              }

              /* Standard No. of Ends */
              .form13-report th:nth-child(7),
              .form13-report td:nth-child(7) {
                width: 12%;
              }

              /* Observed No. of Ends */
              .form13-report th:nth-child(8),
              .form13-report td:nth-child(8) {
                width: 12%;
              }

              /* Difference in Ends - decreased */
              .form13-report th:nth-child(9),
              .form13-report td:nth-child(9) {
                width: 10%;
              }

              /* Action Taken */
              .form13-report th:nth-child(10),
              .form13-report td:nth-child(10) {
                width: 17%;
              }

              /* ALL TABLE CELLS */

              .form13-report th,
              .form13-report td {
                border: 1px solid #000 !important;
                padding: 4px 2px !important;
                text-align: center !important;
                vertical-align: middle !important;
                color: #000 !important;
              }

              /* TABLE HEADER */

              .form13-report th {
                font-size: 9px !important;
                font-weight: 900 !important;
                line-height: 1.25 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-wrap: break-word !important;
                word-break: normal !important;
                padding: 5px 2px !important;
                background: #fff !important;
              }

              /* TABLE DATA */

              .form13-report td {
                font-size: 10px !important;
                font-weight: 600 !important;
                line-height: 1.3 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-wrap: break-word !important;
                word-break: normal !important;
              }

              /* SERIAL NUMBER AND QUALITY */

              .form13-report tbody td:nth-child(1),
              .form13-report tbody td:nth-child(2) {
                font-size: 10px !important;
                font-weight: 900 !important;
              }

              /* SHIFT HEADING */

              .form13-report .shift-heading {
                margin: 9px 0 5px;
                font-size: 12px;
                font-weight: 900;
                color: #000;
              }

              .form13-report .shift-section {
                width: 100%;
              }

              /* PRINT SETTINGS */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 6mm 5mm;
                }

                html,
                body {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form13-report,
                .form13-report * {
                  color: #000 !important;
                  -webkit-text-fill-color: #000 !important;
                  text-shadow: none !important;
                }

                /* REPORT CONTAINER PAGINATION */

                .form13-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* FORM TITLE */

                .form13-report h2 {
                  font-size: 16px !important;
                  font-weight: 900 !important;
                  margin-bottom: 7px !important;
                }

                .form13-report p {
                  font-size: 10px !important;
                  font-weight: 800 !important;
                  line-height: 1.4 !important;
                  margin: 4px 0 8px !important;
                }

                /* PRINT TABLE */

                .form13-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                .form13-report th,
                .form13-report td {
                  border: 1px solid #000 !important;
                  padding: 4px 2px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  color: #000 !important;
                  -webkit-text-fill-color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  line-height: 1.25 !important;
                }

                /* PRINT COLUMN HEADERS */

                .form13-report th {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  line-height: 1.25 !important;
                  padding: 5px 2px !important;
                }

                /* PRINT DATA */

                .form13-report td {
                  font-size: 10px !important;
                  font-weight: 600 !important;
                  line-height: 1.3 !important;
                }

                /* SERIAL NUMBER AND QUALITY */

                .form13-report tbody td:nth-child(1),
                .form13-report tbody td:nth-child(2) {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                }

                /* REPEAT TABLE HEADER */

                .form13-report thead {
                  display: table-header-group !important;
                }

                .form13-report tbody {
                  display: table-row-group !important;
                }

                .form13-report tfoot {
                  display: table-footer-group !important;
                }

                /* PREVENT INDIVIDUAL ROW BREAKING */

                .form13-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                /* SHIFT SECTION PAGINATION */

                .form13-report .shift-section {
                  width: 100% !important;

                  page-break-before: auto !important;
                  break-before: auto !important;
                  page-break-inside: auto !important;
                  break-inside: auto !important;
                }

                /* KEEP SHIFT HEADING WITH TABLE */

                .form13-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  margin: 8px 0 5px !important;

                  page-break-after: avoid !important;
                  break-after: avoid !important;
                }

              }

            </style>

            <div class="form-section form13-report">

              <!-- FORM TITLE -->

              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- DATE -->

              <p style="margin-bottom: 12px;">
                Date: ${formatValue(reportDate)}
              </p>

              <!-- STANDARD RANGE -->

              <p style="margin-bottom: 12px;">
                -4 &lt;= Difference No. of Ends &lt;= +4
              </p>

              <!-- SHIFT GROUPS -->

              ${Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => {

                  /*
                  * Flatten all reading rows for this shift.
                  * Serial numbers start at 1 and continue
                  * sequentially for each row in the shift.
                  */

                  let serialNumber = 0;

                  const shiftReadingRows = shiftRecords.flatMap(item => {

                    const readingRows = Array.isArray(item.readingRows)
                      ? item.readingRows
                      : [];

                    return readingRows.map((row: any) => ({
                      item,
                      row,
                      serialNo: ++serialNumber,
                    }));

                  });

                  return `

                    <div class="shift-section">

                      <!-- SHIFT HEADING -->

                      <h3 class="shift-heading">
                        Shift: ${formatValue(shiftId)}
                      </h3>

                      <!-- TABLE FOR THIS SHIFT -->

                      <table>

                        <!-- COLUMN HEADER -->

                        <thead>
                          <tr>
                            ${readingColumns.map(column => `
                              <th>
                                ${escapeHtml(column.label)}
                              </th>
                            `).join('')}
                          </tr>
                        </thead>

                        <tbody>

                          <!-- INSPECTION READING ROWS -->

                          ${shiftReadingRows.map(({ item, row, serialNo }) => {

                            const formData = item.formData || {};

                            return `
                              <tr>
                                ${readingColumns.map(column => {

                                  let value: string | number = '';

                                  switch (column.key) {

                                    case 'sampleNo':
                                      // Automatically generated serial number
                                      value = serialNo;
                                      break;

                                    case 'quality':
                                      value = String(item.qualityName ?? '')
                                        .replace(/^\s*\d+\s*-\s*/, '');
                                      break;

                                    case 'zone':
                                      value = formData.zone ?? '';
                                      break;

                                    case 'beamNo':
                                      value = formData.beamNo ?? '';
                                      break;

                                    case 'laidLength':
                                      value = formData.laidLength ?? '';
                                      break;

                                    case 'spoolMark':
                                      value = formData.spoolMark ?? '';
                                      break;

                                    case 'standard':
                                      value = row?.standard ?? '';
                                      break;

                                    case 'observed':
                                      value = row?.observed ?? '';
                                      break;

                                    case 'diffends':
                                      value = row?.diffends ?? '';
                                      break;

                                    case 'actiontaken':
                                      value = row?.actiontaken ?? '';
                                      break;

                                    default:
                                      value = row?.[column.key] ?? '';
                                      break;
                                  }

                                  return `
                                    <td>
                                      ${formatValue(value)}
                                    </td>
                                  `;

                                }).join('')}
                              </tr>
                            `;

                          }).join('')}

                        </tbody>

                      </table>

                    </div>

                  `;
                }).join('')}

            </div>
          `;
        }
        // FORM-14: SHIFT-WISE REPORT
        if (formCode === 'FORM-14') {

          // --------------------------------------------------
          // FORM-14: Beaming – %MR Checking at Beam
          // Group records by Shift
          // A4 Portrait Print Layout
          // FORM-13 / FORM-10 MATCHING TEXT SIZE
          // Updated Sl. No. and column widths
          // --------------------------------------------------

          const readingColumns = [
            { key: 'sampleNo', label: 'Sl. No.' },
            { key: 'machineNo', label: 'Machine No.' },
            { key: 'qualityName', label: 'Quality' },
            { key: 'minMR', label: 'Min Standard MR (%)' },
            { key: 'maxMR', label: 'Max Standard MR (%)' },
            { key: 'fabricType', label: 'Fabric Type' },
            { key: 'beamVolume', label: 'Beam Volume' },
            { key: 'middle1', label: 'Middle 1' },
            { key: 'middle2', label: 'Middle 2' },
            { key: 'leftSideMoisture', label: 'Left Side Moisture (%)' },
            { key: 'rightSideMoisture', label: 'Right Side Moisture (%)' },
            { key: 'averageMR', label: 'Average MR (%)' },
            { key: 'result', label: 'Result' },
          ];

          // Safely format values for HTML
          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '';
            }

            return escapeHtml(value);
          };

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          const displayFormTitle = formTitle
            .replace(/^Beaming\s*[–-]\s*/i, '')
            .trim();

          // Group records by Shift
          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          return `

            <style>

              .form14-report {
                width: 100%;
                max-width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000 !important;
              }

              .form14-report * {
                box-sizing: border-box !important;
                color: #000 !important;
              }

              /* FORM TITLE */

              .form14-report h2 {
                text-align: center;
                font-size: 17px;
                font-weight: 900;
                margin: 0 0 8px;
              }

              .form14-report p {
                font-size: 11px;
                font-weight: 700;
                text-align: center;
                line-height: 1.5;
              }

              /* TABLE */

              .form14-report table {
                width: 100% !important;
                border-collapse: collapse !important;
                table-layout: fixed !important;
                margin: 0 !important;
              }

              /*
              * A4 PORTRAIT COLUMN WIDTHS
              * Quality column increased
              * All columns total 100%
              */

              /* Sl. No. */
              .form14-report th:nth-child(1),
              .form14-report td:nth-child(1) {
                width: 5%;
              }

              /* Machine No. */
              .form14-report th:nth-child(2),
              .form14-report td:nth-child(2) {
                width: 8%;
              }

              /* Quality - increased */
              .form14-report th:nth-child(3),
              .form14-report td:nth-child(3) {
                width: 12%;
              }

              /* Min Standard MR */
              .form14-report th:nth-child(4),
              .form14-report td:nth-child(4) {
                width: 8%;
              }

              /* Max Standard MR */
              .form14-report th:nth-child(5),
              .form14-report td:nth-child(5) {
                width: 8%;
              }

              /* Fabric Type */
              .form14-report th:nth-child(6),
              .form14-report td:nth-child(6) {
                width: 8%;
              }

              /* Beam Volume */
              .form14-report th:nth-child(7),
              .form14-report td:nth-child(7) {
                width: 7%;
              }

              /* Middle 1 */
              .form14-report th:nth-child(8),
              .form14-report td:nth-child(8) {
                width: 6%;
              }

              /* Middle 2 */
              .form14-report th:nth-child(9),
              .form14-report td:nth-child(9) {
                width: 6%;
              }

              /* Left Side Moisture */
              .form14-report th:nth-child(10),
              .form14-report td:nth-child(10) {
                width: 9%;
              }

              /* Right Side Moisture */
              .form14-report th:nth-child(11),
              .form14-report td:nth-child(11) {
                width: 9%;
              }

              /* Average MR */
              .form14-report th:nth-child(12),
              .form14-report td:nth-child(12) {
                width: 7%;
              }

              /* Result */
              .form14-report th:nth-child(13),
              .form14-report td:nth-child(13) {
                width: 7%;
              }

              /* ALL TABLE CELLS */

              .form14-report th,
              .form14-report td {
                border: 1px solid #000 !important;
                padding: 4px 2px !important;
                text-align: center !important;
                vertical-align: middle !important;
                color: #000 !important;
              }

              /* TABLE HEADER */

              .form14-report th {
                font-size: 9px !important;
                font-weight: 900 !important;
                line-height: 1.25 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-wrap: break-word !important;
                word-break: normal !important;
                padding: 5px 2px !important;
                background: #fff !important;
              }

              /* TABLE DATA */

              .form14-report td {
                font-size: 10px !important;
                font-weight: 600 !important;
                line-height: 1.3 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-wrap: break-word !important;
                word-break: normal !important;
              }

              /* Highlight only Machine No. and Average MR (%) values */

              .form14-report tbody td:nth-child(2),
              .form14-report tbody td:nth-child(12) {
                font-size: 10px !important;
                font-weight: 900 !important;
              }

              /* SHIFT HEADING */

              .form14-report .shift-heading {
                margin: 9px 0 5px;
                font-size: 12px;
                font-weight: 900;
                color: #000;
              }

              .form14-report .shift-section {
                width: 100%;
              }

              /* PRINT SETTINGS */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 6mm 5mm;
                }

                html,
                body {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .form14-report,
                .form14-report * {
                  color: #000 !important;
                  -webkit-text-fill-color: #000 !important;
                  text-shadow: none !important;
                }

                .form14-report {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                /* FORM TITLE */

                .form14-report h2 {
                  font-size: 16px !important;
                  font-weight: 900 !important;
                  margin-bottom: 7px !important;
                }

                .form14-report p {
                  font-size: 10px !important;
                  font-weight: 800 !important;
                  line-height: 1.4 !important;
                  margin: 4px 0 8px !important;
                }

                /* PRINT TABLE */

                .form14-report table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  page-break-inside: auto !important;
                }

                .form14-report th,
                .form14-report td {
                  border: 1px solid #000 !important;
                  padding: 4px 2px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  color: #000 !important;
                  -webkit-text-fill-color: #000 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-wrap: break-word !important;
                  word-break: normal !important;
                  line-height: 1.25 !important;
                }

                /* PRINT COLUMN HEADERS */

                .form14-report th {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  line-height: 1.25 !important;
                  padding: 5px 2px !important;
                }

                /* PRINT DATA */

                .form14-report td {
                  font-size: 10px !important;
                  font-weight: 600 !important;
                  line-height: 1.3 !important;
                }

                /* Highlight only Machine No. and Average MR (%) values */

                .form14-report tbody td:nth-child(2),
                .form14-report tbody td:nth-child(12) {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                }

                /* REPEAT TABLE HEADER */

                .form14-report thead {
                  display: table-header-group !important;
                }

                .form14-report tfoot {
                  display: table-footer-group !important;
                }

                /* PREVENT ROW BREAKING */

                .form14-report tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form14-report .shift-heading {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  margin: 8px 0 5px !important;
                }

              }

            </style>

            <div class="form-section form14-report">

              <!-- FORM TITLE -->

              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- DATE -->

              <p style="margin-bottom: 12px;">
                Date: ${formatValue(reportDate)}
              </p>

              <!-- STANDARD RANGE -->

              <p style="margin-bottom: 12px;">
                Min Standard %MR &lt;= Avg Beam MR &lt;= Max Standard %MR
              </p>

              <!-- SHIFT GROUPS -->

              ${Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => {

                  /*
                  * Generate serial numbers for every reading row.
                  * Serial numbering restarts at 1 for each shift.
                  */

                  let serialNumber = 0;

                  const shiftReadingRows = shiftRecords.flatMap(item => {

                    const readingRows = Array.isArray(item.readingRows)
                      ? item.readingRows
                      : [];

                    return readingRows.map((row: any) => ({
                      item,
                      row,
                      serialNo: ++serialNumber,
                    }));

                  });

                  return `

                    <div class="shift-section">

                      <!-- SHIFT HEADING -->

                      <h3 class="shift-heading">
                        Shift: ${formatValue(shiftId)}
                      </h3>

                      <!-- TABLE FOR THIS SHIFT -->

                      <table>

                        <!-- HEADER -->

                        <thead>
                          <tr>
                            ${readingColumns.map(column => `
                              <th>
                                ${escapeHtml(column.label)}
                              </th>
                            `).join('')}
                          </tr>
                        </thead>

                        <tbody>

                          <!-- INSPECTION READING ROWS -->

                          ${shiftReadingRows.map(({ item, row, serialNo }) => {

                            const formData = item.formData || {};

                            return `
                              <tr>
                                ${readingColumns.map(column => {

                                  let value: string | number = '';

                                  switch (column.key) {

                                    case 'sampleNo':
                                      value = serialNo;
                                      break;

                                    case 'machineNo':
                                      value = item.machineNo ?? '';
                                      break;

                                    case 'qualityName':
                                      value = String(item.qualityName ?? '')
                                        .replace(/^\s*\d+\s*-\s*/, '');
                                      break;

                                    case 'minMR':
                                      value = formData.minMR ?? '';
                                      break;

                                    case 'maxMR':
                                      value = formData.maxMR ?? '';
                                      break;

                                    case 'fabricType':
                                      value = formData.fabricType ?? '';
                                      break;

                                    case 'beamVolume':
                                      value = formData.beamVolume ?? '';
                                      break;

                                    case 'result':
                                      value =
                                        row?.result ??
                                        item.result ??
                                        '';
                                      break;

                                    default:
                                      value = row?.[column.key] ?? '';
                                      break;
                                  }

                                  return `
                                    <td>
                                      ${formatValue(value)}
                                    </td>
                                  `;

                                }).join('')}
                              </tr>
                            `;

                          }).join('')}

                        </tbody>

                      </table>

                    </div>

                  `;
                }).join('')}

            </div>
          `;
        }
        // FORM-15: SHIFT-WISE REPORT
        if (formCode === 'FORM-15') {

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftName || item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // FORM-15 READING COLUMNS
          // --------------------------------------------------

          const readingColumns = [
            { key: 'loomShortWidth', label: 'No of Loom Short Width' },
            { key: 'shortWidthPer', label: 'Short Width (%)' },
            { key: 'shortLoomNos', label: 'Short Width Loom Nos' },
            { key: 'loomAboveWidth', label: 'No of Loom Above Width' },
            { key: 'aboveWidthPer', label: 'Above Width (%)' },
            { key: 'aboveLoomNos', label: 'Above Width Loom Nos' },
            { key: 'loomLessPicks', label: 'No of Loom Less Picks' },
            { key: 'lessPicksPer', label: 'Less Picks (%)' },
            { key: 'lessPicksNos', label: 'Less Picks Loom Nos' },
            { key: 'loomAbovePicks', label: 'No of Loom Above Picks' },
            { key: 'abovePicksPer', label: 'Above Picks (%)' },
            { key: 'abovePicksNos', label: 'Above Picks Loom Nos' },
            { key: 'avgWidth', label: 'Avg Width (CM)' },
            { key: 'avgEndsPerDm', label: 'Avg Ends / DM' },
            { key: 'avgPicksPerDm', label: 'Avg Picks / DM' },
            { key: 'status', label: 'Status' },
          ];

          // --------------------------------------------------
          // CLEAN QUALITY TEXT
          // --------------------------------------------------

          const cleanQualityText = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            const qualityText = String(value);

            const uniqueQualityLines = Array.from(
              new Set(
                qualityText
                  .split(/\r?\n/)
                  .map(line =>
                    line
                      .replace(/^\s*\d+\s*-\s*/, '')
                      .trim()
                  )
                  .filter(line => line !== '')
              )
            );

            return escapeHtml(uniqueQualityLines.join(' '));
          };

          // --------------------------------------------------
          // SAFE VALUE FORMAT
          // --------------------------------------------------

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(String(value));
          };

          // --------------------------------------------------
          // CRITERIA CARD DATA
          // --------------------------------------------------

          const getCriteriaCards = (item: any) => {
            const data = item.formData || {};

            return [
              {
                label: 'Zone',
                value: data.zone,
              },
              {
                label: 'No. of Loom Run',
                value: data.noofLoomRun,
              },
              {
                label: 'No. of Loom Checked',
                value: data.noofLoomChecked,
              },
              {
                label: 'Standard Min Ends / DM',
                value: data.stnadardMin,
              },
              {
                label: 'Standard Max Ends / DM',
                value: data.stnadardMax,
              },
              {
                label: 'Standard Min Picks / DM',
                value: data.stnadardMinRange,
              },
              {
                label: 'Standard Max Picks / DM',
                value: data.stnadardMaxRange,
              },
              {
                label: 'Standard Min Width (CM)',
                value: data.stnadardMinWidth,
              },
              {
                label: 'Standard Max Width (CM)',
                value: data.stnadardMaxWidth,
              },
            ];
          };

          // --------------------------------------------------
          // RESULT DISPLAY
          // --------------------------------------------------

          const getResultClass = (result: any) => {
            const value = String(result || '').toUpperCase();

            if (value === 'PASS') {
              return 'pass';
            }

            if (value === 'FAIL') {
              return 'fail';
            }

            if (value === 'WARNING') {
              return 'warning';
            }

            return 'unknown';
          };

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `
            <style>

              /* ================================================
                FORM-15 REPORT
              ================================================ */

              .form15-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form15-report h2 {
                text-align: center;
                font-size: 16px;
                font-weight: 900;
                margin: 0 0 6px;
                color: #000;
              }

              .form15-report .form15-date {
                text-align: center;
                font-size: 11px;
                font-weight: bold;
                margin: 0 0 6px;
                color: #000;
              }

              .form15-report .decision-note {
                text-align: center;
                font-size: 10px;
                font-weight: bold;
                margin: 0 0 8px;
                color: #000;
              }

              .form15-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
              }

              .form15-report .shift-heading {
                font-size: 13px;
                font-weight: 900;
                margin: 7px 0 5px;
                color: #000;
              }

              /* ================================================
                INSPECTION BLOCK
              ================================================ */

              .form15-report .inspection-section {
                width: 100%;
                border: 1px solid #000;
                padding: 5px;
                margin-bottom: 10px;
                box-sizing: border-box;
                page-break-inside: avoid;
                break-inside: avoid;
              }

              /* ================================================
                INSPECTION INFORMATION
              ================================================ */

              .form15-report .inspection-info {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 3px;
                margin-bottom: 5px;
              }

              .form15-report .info-card {
                border: 1px solid #000;
                padding: 4px;
                text-align: center;
                box-sizing: border-box;
              }

              .form15-report .info-label {
                font-size: 10px;
                font-weight: 900;
                margin-bottom: 2px;
                color: #000;
              }

              .form15-report .info-value {
                font-size: 10px;
                font-weight: bold;
                overflow-wrap: anywhere;
                color: #000;
              }

              /* ================================================
                QUALITY
              ================================================ */

              .form15-report .quality-row {
                width: 100%;
                border: 1px solid #000;
                padding: 6px 8px;
                margin-bottom: 5px;
                box-sizing: border-box;
              }

              .form15-report .quality-label {
                font-size: 11px;
                font-weight: 900;
                margin-bottom: 3px;
                color: #000;
              }

              .form15-report .quality-value {
                font-size: 13px;
                font-weight: 900;
                line-height: 1.35;
                overflow-wrap: anywhere;
                word-break: break-word;
                color: #000;
              }

              /* ================================================
                CRITERIA GRID
              ================================================ */

              .form15-report .criteria-grid {
                display: grid;
                grid-template-columns: repeat(5, minmax(0, 1fr));
                gap: 3px;
                width: 100%;
                margin-bottom: 6px;
              }

              .form15-report .criteria-card {
                border: 1px solid #000;
                padding: 4px 5px;
                min-height: 28px;
                box-sizing: border-box;
                text-align: center;
                display: flex;
                flex-direction: column;
                justify-content: center;
                overflow: hidden;
              }

              .form15-report .criteria-label {
                font-size: 9px;
                font-weight: 900;
                line-height: 1.2;
                margin-bottom: 2px;
                overflow-wrap: anywhere;
                color: #000;
              }

              .form15-report .criteria-value {
                font-size: 10px;
                font-weight: bold;
                line-height: 1.2;
                overflow-wrap: anywhere;
                word-break: break-word;
                color: #000;
              }

              /* ================================================
                RESULT
              ================================================ */

              .form15-report .result-row {
                border: 1px solid #000;
                padding: 5px 7px;
                margin-bottom: 6px;
                font-size: 11px;
                font-weight: 900;
                color: #000;
              }

              .form15-report .result-value {
                font-size: 12px;
                font-weight: 900;
                color: #000;
              }

              /* ================================================
                READING TABLE
              ================================================ */

              .form15-report .reading-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 9px;
                color: #000;
              }

              .form15-report .reading-table th,
              .form15-report .reading-table td {
                border: 1px solid #000;
                padding: 4px 2px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                color: #000;
              }

              /* TABLE HEADERS */

              .form15-report .reading-table th {
                font-size: 10px;
                font-weight: 900;
                line-height: 1.25;
                padding: 5px 2px;
                vertical-align: middle;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                hyphens: auto;
                color: #000;
              }

              /* TABLE DATA */

              .form15-report .reading-table td {
                font-size: 10px;
                font-weight: bold;
                line-height: 1.25;
                padding: 4px 2px;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                color: #000;
              }

              /* STATUS COLUMN */

              .form15-report .reading-table th:last-child,
              .form15-report .reading-table td:last-child {
                font-weight: 900;
              }

              /* REMARKS */

              .form15-report .remarks-section {
                margin-top: 5px;
                font-size: 10px;
                font-weight: bold;
                line-height: 1.35;
                overflow-wrap: anywhere;
                color: #000;
              }

              .form15-report .remarks-label {
                font-weight: 900;
              }

              /* ================================================
                A4 PRINT
              ================================================ */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 8mm;
                }

                .form15-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  color: #000 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form15-report h2 {
                  font-size: 15px !important;
                  font-weight: 900 !important;
                  margin-bottom: 4px !important;
                  color: #000 !important;
                }

                .form15-report .form15-date {
                  font-size: 10px !important;
                  font-weight: bold !important;
                  color: #000 !important;
                }

                .form15-report .decision-note {
                  font-size: 9px !important;
                  font-weight: bold !important;
                  color: #000 !important;
                }

                .form15-report .shift-heading {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  margin: 5px 0 4px !important;
                  color: #000 !important;
                }

                .form15-report .inspection-section {
                  border: 1px solid #000 !important;
                  padding: 4px !important;
                  margin-bottom: 8px !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form15-report .inspection-info {
                  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
                  gap: 2px !important;
                }

                .form15-report .info-card {
                  padding: 3px !important;
                  border: 1px solid #000 !important;
                }

                .form15-report .info-label {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                }

                .form15-report .info-value {
                  font-size: 10px !important;
                  font-weight: bold !important;
                  color: #000 !important;
                }

                .form15-report .quality-row {
                  padding: 5px 6px !important;
                  margin-bottom: 4px !important;
                  border: 1px solid #000 !important;
                }

                .form15-report .quality-label {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                }

                .form15-report .quality-value {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  line-height: 1.3 !important;
                  color: #000 !important;
                }

                .form15-report .criteria-grid {
                  grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
                  gap: 2px !important;
                  margin-bottom: 5px !important;
                }

                .form15-report .criteria-card {
                  min-height: 24px !important;
                  padding: 3px 2px !important;
                  border: 1px solid #000 !important;
                }

                .form15-report .criteria-label {
                  font-size: 8px !important;
                  font-weight: 900 !important;
                  line-height: 1.2 !important;
                  color: #000 !important;
                }

                .form15-report .criteria-value {
                  font-size: 9px !important;
                  font-weight: bold !important;
                  line-height: 1.2 !important;
                  color: #000 !important;
                }

                .form15-report .result-row {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                  padding: 4px 6px !important;
                  color: #000 !important;
                }

                .form15-report .result-value {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                }

                /* FIXED A4 TABLE LAYOUT */

                .form15-report .reading-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  font-size: 9px !important;
                  color: #000 !important;
                }

                .form15-report .reading-table th,
                .form15-report .reading-table td {
                  border: 1px solid #000 !important;
                  padding: 3px 1px !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  box-sizing: border-box !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  color: #000 !important;
                }

                /* PRINT TABLE HEADER:
                  Bold, readable and wrapped within columns */

                .form15-report .reading-table th {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  line-height: 1.25 !important;
                  padding: 4px 1px !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  hyphens: auto !important;
                  color: #000 !important;
                }

                /* PRINT TABLE DATA */

                .form15-report .reading-table td {
                  font-size: 9px !important;
                  font-weight: bold !important;
                  line-height: 1.25 !important;
                  padding: 3px 1px !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  color: #000 !important;
                }

                .form15-report .reading-table th:last-child,
                .form15-report .reading-table td:last-child {
                  font-weight: 900 !important;
                }

                .form15-report .remarks-section {
                  font-size: 9px !important;
                  font-weight: bold !important;
                  margin-top: 4px !important;
                  line-height: 1.3 !important;
                  color: #000 !important;
                }

              }

            </style>

            <div class="form-section form15-report">

              <!-- REPORT TITLE -->

              <h2>
                ${formatValue(formCode)} -
                ${formatValue(
                  String(formTitle || '').replace(/^Weaving\s*[–—-]\s*/i, '')
                )}
              </h2>

              <!-- REPORT DATE -->

              <p class="form15-date">
                Date: ${formatValue(reportDate)}
              </p>

              <p class="decision-note">
                Pass / Fail decision should be made by the SQC Head for each inspection
              </p>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftName, shiftRecords]) => `
                    <div class="shift-section">

                      <h3 class="shift-heading">
                        ${formatValue(
                          String(shiftName || '').replace(
                            /\s*\(\d{2}:\d{2}\s*-\s*\d{2}:\d{2}\)\s*$/,
                            ''
                          )
                        )}
                      </h3>

                      ${
                        shiftRecords
                          .map((item: any) => {

                            const readingRows =
                              item.readingRows || [];

                            const criteriaCards =
                              getCriteriaCards(item);

                            const result =
                              String(item.result || 'WARNING').toUpperCase();

                            const resultClass =
                              getResultClass(result);

                            return `
                              <div class="inspection-section">

                                <!-- QUALITY -->

                                <div class="quality-row">

                                  <div class="quality-label">
                                    Quality
                                  </div>

                                  <div class="quality-value">
                                    ${cleanQualityText(item.qualityName)}
                                  </div>

                                </div>

                                <!-- CRITERIA -->

                                <div class="criteria-grid">

                                  ${
                                    criteriaCards
                                      .map(card => `
                                        <div class="criteria-card">

                                          <div class="criteria-label">
                                            ${formatValue(card.label)}
                                          </div>

                                          <div class="criteria-value">
                                            ${formatValue(card.value)}
                                          </div>

                                        </div>
                                      `)
                                      .join('')
                                  }

                                </div>

                                <!-- READING TABLE -->

                                <table class="reading-table">

                                  <thead>
                                    <tr>
                                      ${
                                        readingColumns
                                          .map(column => `
                                            <th>
                                              ${formatValue(column.label)}
                                            </th>
                                          `)
                                          .join('')
                                      }
                                    </tr>
                                  </thead>

                                  <tbody>

                                    ${
                                      readingRows.length > 0
                                        ? readingRows
                                            .map((row: any, index: number) => `
                                              <tr>

                                                ${
                                                  readingColumns
                                                    .map(column => {

                                                      const value =
                                                        column.key === 'sampleNo'
                                                          ? (
                                                              row.sampleNo ??
                                                              index + 1
                                                            )
                                                          : row[column.key];

                                                      return `
                                                        <td>
                                                          ${formatValue(value)}
                                                        </td>
                                                      `;
                                                    })
                                                    .join('')
                                                }

                                              </tr>
                                            `)
                                            .join('')
                                        : `
                                          <tr>
                                            <td colspan="${readingColumns.length}">
                                              No reading data available
                                            </td>
                                          </tr>
                                        `
                                    }

                                  </tbody>

                                </table>

                                <!-- REMARKS -->

                                ${
                                  item.remarks ||
                                  item.correctionRemarks ||
                                  item.approvalRemarks
                                    ? `
                                      <div class="remarks-section">

                                        ${
                                          item.remarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Remarks:
                                                </span>
                                                ${formatValue(item.remarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                        ${
                                          item.correctionRemarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Correction Remarks:
                                                </span>
                                                ${formatValue(item.correctionRemarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                        ${
                                          item.approvalRemarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Approval Remarks:
                                                </span>
                                                ${formatValue(item.approvalRemarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                      </div>
                                    `
                                    : ''
                                }

                              </div>
                            `;
                          })
                          .join('')
                      }

                    </div>
                  `)
                  .join('')
              }

            </div>
          `;
        }
        // FORM-17: SHIFT-WISE REPORT
        if (formCode === 'FORM-17') {

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          const displayFormTitle = formTitle
            .replace(/^Calender\s*[–-]\s*/i, '')
            .trim();

          // --------------------------------------------------
          // CLEAN QUALITY NAME
          // --------------------------------------------------

          const getQualityDisplay = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return String(value)
              .replace(/^\s*\d+\s*[-–]\s*/, '')
              .trim();
          };

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // GET SUMMARY METRICS
          // --------------------------------------------------

          const getMetric = (metrics: any, keys: string[]) => {
            for (const key of keys) {
              const value = metrics?.[key];

              if (
                value !== undefined &&
                value !== null &&
                value !== ''
              ) {
                return value;
              }
            }

            return '';
          };

          // --------------------------------------------------
          // FORM-17 SUMMARY METRICS
          // --------------------------------------------------

          const getSummaryMetrics = (item: any) => {
            const sm = item.summaryMetrics || {};

            return [
              {
                label: 'Total Major Fault',
                value: getMetric(sm, ['totalMajorFault']),
              },
              {
                label: 'Major Fault / 100m',
                value: getMetric(sm, ['totalMajorFault100m']),
              },
              {
                label: 'Total Minor Fault',
                value: getMetric(sm, ['totalMinorFault']),
              },
              {
                label: 'Minor Fault / 100m',
                value: getMetric(sm, ['totalMinorFault100m']),
              },
              {
                label: 'Total Fault',
                value: getMetric(sm, ['totalFault']),
              },
              {
                label: 'Total Fault / 100m',
                value: getMetric(sm, ['totalFault100m']),
              },
            ];
        };

          // --------------------------------------------------
          // SAMPLE INFORMATION COLUMNS
          // --------------------------------------------------

          const basicColumns = [
            { key: 'sampleNo', label: 'Sample No.' },
            { key: 'loomNo', label: 'Loom No.' },
            { key: 'shiftTime', label: 'Shift Time' },
          ];

          // --------------------------------------------------
          // MAJOR FAULTS
          // --------------------------------------------------

          const majorColumns = [
            { key: 'majorGaw', label: 'Major Gaw' },
            { key: 'multipilewpBkg', label: 'Multiple WP BKG' },
            { key: 'majorFloat', label: 'Float' },
            { key: 'snarl', label: 'Snarl' },
            { key: 'majorWftBkg', label: 'Weft BKG' },
            { key: 'defecteiveSelves', label: 'Defective Selves' },
            { key: 'majorBlackOilSpot', label: 'Black/OIL Spot' },
            { key: 'majorOther', label: 'Other' },
          ];

          // --------------------------------------------------
          // MINOR FAULTS
          // --------------------------------------------------

          const minorColumns = [
            { key: 'minorGaw', label: 'Minor Gaw' },
            { key: 'pickGap', label: 'Pick Gap' },
            { key: 'slackBeat', label: 'Slack Beat' },
            { key: 'minorFloat', label: 'Float' },
            { key: 'singleWPBkg', label: 'Single WP BKG' },
            { key: 'minorWeftBkg', label: 'Weft BKG' },
            { key: 'minorBlackOilSpot', label: 'Black/OIL Spot' },
            { key: 'hardBeat', label: 'Hard Beat' },
            { key: 'loop', label: 'Loop' },
            { key: 'minorOther', label: 'Others' },
          ];

          // --------------------------------------------------
          // ALL READING COLUMNS
          // --------------------------------------------------

          const allReadingColumns = [
            ...basicColumns,
            ...majorColumns,
            ...minorColumns,
          ];

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `

          <style>

            .form17-report {
              width: 100%;
              box-sizing: border-box;
              font-family: Arial, Helvetica, sans-serif;
              color: #000;
              --form17-shift-bg: #FFF1EE;
            }

            .form17-report *,
            .form17-report *::before,
            .form17-report *::after {
              box-sizing: border-box;
              color: #000;
            }

            /* REPORT TITLE */

            .form17-report h2 {
              text-align: center;
              font-size: 18px;
              font-weight: 900;
              margin: 0 0 5px;
              line-height: 1.2;
            }

            .form17-report .form17-date {
              text-align: center;
              font-size: 12px;
              font-weight: 900;
              margin: 0 0 5px;
              line-height: 1.2;
            }

            /* SHIFT SECTION */

            .form17-report .shift-section {
              width: 100%;
              margin-bottom: 5px;
            }

            .form17-report .shift-heading {
              font-size: 13px;
              font-weight: 900;
              margin: 3px 0;
              padding: 4px 6px;
              background: var(--form17-shift-bg);
              border: 1px solid #000;
            }

            /* INSPECTION SECTION */

            .form17-report .inspection-section {
              width: 100%;
              border: 2px solid #000;
              padding: 5px;
              margin-bottom: 5px;
              box-sizing: border-box;
              page-break-inside: auto;
              break-inside: auto;
            }

            /* QUALITY INFORMATION */

            .form17-report .inspection-info {
              display: block;
              width: 100%;
              margin-bottom: 3px;
            }

            .form17-report .info-card {
              width: 100%;
              border: 1.5px solid #000;
              padding: 5px 7px;
              background: #FFFFFF;
              display: flex;
              flex-direction: row;
              align-items: flex-start;
              gap: 4px;
            }

            .form17-report .info-label {
              font-size: 13px;
              font-weight: 900;
              line-height: 1.2;
              flex-shrink: 0;
            }

            .form17-report .info-value {
              font-size: 13px;
              font-weight: 900;
              line-height: 1.2;
              overflow-wrap: anywhere;
              word-break: break-word;
              min-width: 0;
            }

            /* STANDARD SECTION */

            .form17-report .standard-grid {
              display: grid;
              grid-template-columns: repeat(3, minmax(0, 1fr));
              gap: 3px;
              margin-bottom: 3px;
            }

            .form17-report .standard-card {
              border: 1.5px solid #000;
              background: #FFFFFF;
              padding: 4px 3px;
              text-align: center;
              min-width: 0;
            }

            .form17-report .standard-label {
              font-size: 11px;
              font-weight: 900;
              line-height: 1.15;
              margin-bottom: 2px;
            }

            .form17-report .standard-value {
              font-size: 13px;
              font-weight: 900;
              line-height: 1.15;
              overflow-wrap: anywhere;
            }

            /* READING HEADING */

            .form17-report .reading-heading {
              font-size: 13px;
              font-weight: 900;
              margin: 3px 0;
            }

            /* READING TABLE */

            .form17-report .reading-table {
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed;
              margin: 0;
              font-size: 9px;
            }

            .form17-report .reading-table th,
            .form17-report .reading-table td {
              border: 1px solid #000;
              padding: 4px 2px;
              text-align: center;
              vertical-align: middle;
              white-space: normal;
              overflow-wrap: anywhere;
              word-break: normal;
              color: #000;
              line-height: 1.15;
            }

            /* TABLE HEADERS */

            .form17-report .reading-table th {
              background: var(--form17-shift-bg);
              font-size: 9px;
              font-weight: 900;
              line-height: 1.15;
              padding: 5px 2px;
            }

            /* GROUP HEADERS */

            .form17-report .reading-table .group-header {
              background: var(--form17-shift-bg);
              font-size: 11px;
              font-weight: 900;
              text-align: center;
              border: 1.5px solid #000;
            }

            /* TABLE DATA */

            .form17-report .reading-table td {
              background: #FFFFFF;
              font-size: 9px;
              font-weight: 900;
              line-height: 1.15;
            }

            .form17-report .reading-table .basic-column {
              font-weight: 900;
            }

            /* SUMMARY SECTION */

            .form17-report .summary-container {
              width: 100%;
              min-width: 0;
              margin-top: 4px;
            }

            .form17-report .summary-heading {
              font-size: 13px;
              font-weight: 900;
              margin: 3px 0;
              border: 1.5px solid #000;
              padding: 4px 6px;
              background: var(--form17-shift-bg);
            }

            .form17-report .summary-grid {
              display: grid;
              grid-template-columns: repeat(3, minmax(0, 1fr));
              gap: 3px;
              width: 100%;
            }

            .form17-report .summary-card {
              border: 1.5px solid #000;
              background: var(--form17-shift-bg);
              padding: 5px 3px;
              min-height: 36px;
              text-align: center;
              display: flex;
              flex-direction: column;
              justify-content: center;
              overflow: hidden;
              break-inside: avoid;
            }

            .form17-report .summary-label {
              font-size: 11px;
              font-weight: 900;
              line-height: 1.15;
              margin-bottom: 3px;
              overflow-wrap: anywhere;
            }

            .form17-report .summary-value {
              font-size: 14px;
              font-weight: 900;
              line-height: 1.15;
              overflow-wrap: anywhere;
              word-break: break-word;
            }

            .form17-report .summary-card:nth-child(1) .summary-value,
            .form17-report .summary-card:nth-child(2) .summary-value {
              font-size: 15px;
              font-weight: 900;
            }

            /* RESULT */

            .form17-report .result-row {
              width: 100%;
              border: 2px solid #000;
              padding: 5px;
              margin-top: 4px;
              background: #FFFFFF;
              font-size: 13px;
              font-weight: 900;
            }

            .form17-report .result-label,
            .form17-report .result-value {
              font-weight: 900;
            }

            /* REMARKS */

            .form17-report .remarks-section {
              margin-top: 4px;
              font-size: 12px;
              font-weight: 800;
              line-height: 1.2;
              overflow-wrap: anywhere;
            }

            .form17-report .remarks-label {
              font-weight: 900;
            }

            /* PRINT SETTINGS - A4 PORTRAIT */

            @media print {

              @page {
                size: A4 portrait;
                margin: 5mm;
              }

              html,
              body {
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
              }

              .form17-report,
              .form17-report * {
                color: #000 !important;
                -webkit-text-fill-color: #000 !important;
                text-shadow: none !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }

              .form17-report {
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                font-family: Arial, Helvetica, sans-serif !important;
              }

              /* TITLE */

              .form17-report h2 {
                font-size: 15px !important;
                font-weight: 900 !important;
                margin: 0 0 2px !important;
              }

              .form17-report .form17-date {
                font-size: 10px !important;
                font-weight: 900 !important;
                margin: 0 0 3px !important;
              }

              /* SHIFT */

              .form17-report .shift-section {
                margin-bottom: 3px !important;
              }

              .form17-report .shift-heading {
                font-size: 11px !important;
                font-weight: 900 !important;
                margin: 2px 0 !important;
                padding: 3px 5px !important;
                background: var(--form17-shift-bg) !important;
              }

              /* INSPECTION BLOCK */

              .form17-report .inspection-section {
                border: 1.5px solid #000 !important;
                padding: 4px !important;
                margin-bottom: 4px !important;

                /* Allow blocks to flow naturally.
                  Avoid wasting the remaining page space. */
                page-break-inside: auto !important;
                break-inside: auto !important;
              }

              /* QUALITY */

              .form17-report .inspection-info {
                display: block !important;
                width: 100% !important;
                margin-bottom: 2px !important;
              }

              .form17-report .info-card {
                width: 100% !important;
                border: 1px solid #000 !important;
                padding: 3px 5px !important;
                background: #FFFFFF !important;
                display: flex !important;
                flex-direction: row !important;
                align-items: flex-start !important;
                gap: 3px !important;
              }

              .form17-report .info-label {
                font-size: 10px !important;
                font-weight: 900 !important;
                line-height: 1.15 !important;
                flex-shrink: 0 !important;
              }

              .form17-report .info-value {
                font-size: 10px !important;
                font-weight: 900 !important;
                line-height: 1.15 !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
                min-width: 0 !important;
              }

              /* STANDARDS */

              .form17-report .standard-grid {
                grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
                gap: 2px !important;
                margin-bottom: 2px !important;
              }

              .form17-report .standard-card {
                border: 1px solid #000 !important;
                padding: 3px 2px !important;
                background: #FFFFFF !important;
              }

              .form17-report .standard-label {
                font-size: 8px !important;
                font-weight: 900 !important;
                margin-bottom: 2px !important;
              }

              .form17-report .standard-value {
                font-size: 10px !important;
                font-weight: 900 !important;
                line-height: 1.1 !important;
              }

              /* READING TABLE */

              .form17-report .reading-heading {
                font-size: 10px !important;
                font-weight: 900 !important;
                margin: 2px 0 !important;
              }

              .form17-report .reading-table {
                width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
                margin: 0 !important;
                font-size: 8px !important;
              }

              .form17-report .reading-table th,
              .form17-report .reading-table td {
                border: 1px solid #000 !important;
                padding: 3px 1px !important;
                text-align: center !important;
                vertical-align: middle !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: normal !important;
                line-height: 1.1 !important;
                color: #000 !important;
              }

              /* TABLE HEADERS */

              .form17-report .reading-table th,
              .form17-report .reading-table .group-header {
                background: var(--form17-shift-bg) !important;
                font-size: 8px !important;
                font-weight: 900 !important;
                line-height: 1.1 !important;
                padding: 3px 1px !important;
              }

              /* TABLE DATA */

              .form17-report .reading-table td {
                background: #FFFFFF !important;
                font-size: 9px !important;
                font-weight: 900 !important;
                line-height: 1.1 !important;
              }

              .form17-report .reading-table .basic-column {
                font-weight: 900 !important;
              }

              /* REPEAT TABLE HEADERS */

              .form17-report .reading-table thead {
                display: table-header-group !important;
              }

              .form17-report .reading-table tfoot {
                display: table-footer-group !important;
              }

              .form17-report .reading-table tr {
                page-break-inside: avoid !important;
                break-inside: avoid !important;
              }

              /* SUMMARY */

              .form17-report .summary-container {
                width: 100% !important;
                margin-top: 3px !important;
              }

              .form17-report .summary-heading {
                font-size: 10px !important;
                font-weight: 900 !important;
                margin: 2px 0 !important;
                padding: 3px 5px !important;
                background: var(--form17-shift-bg) !important;
                border: 1px solid #000 !important;
              }

              .form17-report .summary-grid {
                display: grid !important;
                grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
                gap: 2px !important;
                width: 100% !important;
              }

              .form17-report .summary-card {
                border: 1px solid #000 !important;
                background: var(--form17-shift-bg) !important;
                min-height: 29px !important;
                padding: 3px 2px !important;
                text-align: center !important;
                display: flex !important;
                flex-direction: column !important;
                justify-content: center !important;
                overflow: hidden !important;
                page-break-inside: avoid !important;
                break-inside: avoid !important;
              }

              .form17-report .summary-label {
                font-size: 8px !important;
                font-weight: 900 !important;
                line-height: 1.1 !important;
                margin-bottom: 2px !important;
                overflow-wrap: anywhere !important;
              }

              .form17-report .summary-value {
                font-size: 10px !important;
                font-weight: 900 !important;
                line-height: 1.1 !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form17-report .summary-card:nth-child(1) .summary-value,
              .form17-report .summary-card:nth-child(2) .summary-value {
                font-size: 11px !important;
                font-weight: 900 !important;
              }

              /* RESULT */

              .form17-report .result-row {
                border: 1.5px solid #000 !important;
                padding: 3px 5px !important;
                margin-top: 3px !important;
                background: #FFFFFF !important;
                font-size: 10px !important;
                font-weight: 900 !important;
              }

              .form17-report .result-label,
              .form17-report .result-value {
                font-size: 10px !important;
                font-weight: 900 !important;
              }

              /* REMARKS */

              .form17-report .remarks-section {
                font-size: 9px !important;
                font-weight: 900 !important;
                margin-top: 3px !important;
                line-height: 1.15 !important;
              }

              .form17-report .remarks-label {
                font-weight: 900 !important;
              }

            }

          </style>


          <div class="form-section form17-report">

            <!-- REPORT TITLE -->

            <h2>
              ${formatValue(formCode)} -
              ${formatValue(displayFormTitle)}
            </h2>

            <!-- REPORT DATE -->

            <p class="form17-date">
              Date: ${formatValue(reportDate)}
            </p>

            <!-- SHIFT-WISE REPORT -->

            ${
              Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => `

                  <div class="shift-section">

                    <h3 class="shift-heading">
                      Shift:
                      ${formatValue(
                        shiftRecords[0]?.shiftId || shiftId
                      )}
                    </h3>

                    ${
                      shiftRecords
                        .map((item: any) => {

                          const formData = item.formData || {};

                          const readingRows = Array.isArray(item.readingRows)
                            ? item.readingRows
                            : [];

                          const summaryMetrics =
                            getSummaryMetrics(item);

                          // QUALITY INFORMATION

                          const qualityDisplay =
                            getQualityDisplay(item.qualityName);

                          // STANDARD VALUES

                          const standardInfo = [
                            {
                              label: 'Standard Major Fault',
                              value: formData.standardMajorFault,
                            },
                            {
                              label: 'Standard Minor Fault',
                              value: formData.standardMinorFault,
                            },
                            {
                              label: 'Standard Fabric Length',
                              value:
                                formData.standardLengthfabric !== '' &&
                                formData.standardLengthfabric !== null &&
                                formData.standardLengthfabric !== undefined
                                  ? `${formData.standardLengthfabric} m`
                                  : '',
                            },
                          ];

                          // TABLE GROUP SPANS

                          const majorColSpan = majorColumns.length;
                          const minorColSpan = minorColumns.length;

                          return `

                            <div class="inspection-section">

                              <!-- QUALITY INFORMATION -->

                              <div class="inspection-info">

                                <div class="info-card">

                                  <span class="info-label">
                                    Quality :
                                  </span>

                                  <span class="info-value">
                                    ${formatValue(qualityDisplay)}
                                  </span>

                                </div>

                              </div>


                              <!-- STANDARD SECTION -->

                              <div class="standard-grid">

                                ${
                                  standardInfo
                                    .map(info => `

                                      <div class="standard-card">

                                        <div class="standard-label">
                                          ${formatValue(info.label)}
                                        </div>

                                        <div class="standard-value">
                                          ${formatValue(info.value)}
                                        </div>

                                      </div>

                                    `)
                                    .join('')
                                }

                              </div>


                              <!-- READING TABLE -->

                              <div class="reading-heading">
                                Readings
                              </div>

                              <table class="reading-table">

                                <thead>

                                  <tr>

                                    <th
                                      colspan="${basicColumns.length}"
                                      class="group-header"
                                    >
                                      Sample Information
                                    </th>

                                    <th
                                      colspan="${majorColSpan}"
                                      class="group-header"
                                    >
                                      Major Faults
                                    </th>

                                    <th
                                      colspan="${minorColSpan}"
                                      class="group-header"
                                    >
                                      Minor Faults
                                    </th>

                                  </tr>

                                  <tr>

                                    ${
                                      allReadingColumns
                                        .map(column => `

                                          <th>
                                            ${escapeHtml(column.label)}
                                          </th>

                                        `)
                                        .join('')
                                    }

                                  </tr>

                                </thead>

                                <tbody>

                                  ${
                                    readingRows.length > 0

                                      ? readingRows
                                          .map((reading: any) => `

                                            <tr>

                                              ${
                                                allReadingColumns
                                                  .map((column, columnIndex) => `

                                                    <td class="${
                                                      columnIndex < basicColumns.length
                                                        ? 'basic-column'
                                                        : ''
                                                    }">

                                                      ${formatValue(
                                                        reading?.[column.key]
                                                      )}

                                                    </td>

                                                  `)
                                                  .join('')
                                              }

                                            </tr>

                                          `)
                                          .join('')

                                      : `

                                        <tr>
                                          <td colspan="${allReadingColumns.length}">
                                            No reading data available
                                          </td>
                                        </tr>

                                      `
                                  }

                                </tbody>

                              </table>


                              <!-- SUMMARY -->

                              <div class="summary-container">

                                <div class="summary-heading">
                                  Summary
                                </div>

                                <div class="summary-grid">

                                  ${
                                    summaryMetrics
                                      .map(metric => `

                                        <div class="summary-card">

                                          <div class="summary-label">
                                            ${escapeHtml(metric.label)}
                                          </div>

                                          <div class="summary-value">
                                            ${formatValue(metric.value)}
                                          </div>

                                        </div>

                                      `)
                                      .join('')
                                  }

                                </div>

                              </div>


                              <!-- RESULT -->

                              <div class="result-row">

                                <span class="result-label">
                                  Result:
                                </span>

                                <span class="result-value">
                                  ${formatValue(item.result)}
                                </span>

                              </div>


                              <!-- REMARKS -->

                              ${
                                item.remarks ||
                                item.correctionRemarks ||
                                item.approvalRemarks

                                  ? `

                                    <div class="remarks-section">

                                      ${
                                        item.remarks
                                          ? `

                                            <div>
                                              <span class="remarks-label">
                                                Remarks:
                                              </span>

                                              ${formatValue(item.remarks)}
                                            </div>

                                          `
                                          : ''
                                      }

                                      ${
                                        item.correctionRemarks
                                          ? `

                                            <div>
                                              <span class="remarks-label">
                                                Correction Remarks:
                                              </span>

                                              ${formatValue(item.correctionRemarks)}
                                            </div>

                                          `
                                          : ''
                                      }

                                      ${
                                        item.approvalRemarks
                                          ? `

                                            <div>
                                              <span class="remarks-label">
                                                Approval Remarks:
                                              </span>

                                              ${formatValue(item.approvalRemarks)}
                                            </div>

                                          `
                                          : ''
                                      }

                                    </div>

                                  `

                                  : ''
                              }

                            </div>

                          `;

                        })
                        .join('')
                    }

                  </div>

                `)
                .join('')
            }

          </div>

          `;
        }
        // FORM-18: SHIFT-WISE REPORT
        if (formCode === 'FORM-18') {

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // FORM-18 READING COLUMNS - GROUPED ORDER
          // --------------------------------------------------

          const readingColumns = [
            { key: 'sampleNo', label: '#' },
            { key: 'observedLength', label: 'Observed Length (M)' },

            { key: 'observedMois1', label: '1' },
            { key: 'observedMois2', label: '2' },
            { key: 'observedMois3', label: '3' },
            { key: 'observedMois4', label: '4' },

            { key: 'avgMois', label: 'AVG Moisture' },
            { key: 'observedCutWeight', label: 'Observed Cut Weight' },

            { key: 'observedGsm', label: 'Observed GSM' },
            { key: 'convertedGsm', label: 'Converted GSM' },

            { key: 'observedHYlt', label: 'Observed H/Y lt' },
            { key: 'convertedHYlt', label: 'Converted H/Y lt' },

            { key: 'width1', label: '1' },
            { key: 'width2', label: '2' },
            { key: 'width3', label: '3' },
            { key: 'width4', label: '4' },

            { key: 'endsDm', label: 'Ends/DM' },

            { key: 'picksDm1', label: '1' },
            { key: 'picksDm2', label: '2' },
          ];

          // --------------------------------------------------
          // CLEAN QUALITY TEXT
          // --------------------------------------------------

          const cleanQualityText = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            const qualityText = String(value);

            const uniqueQualityLines = Array.from(
              new Set(
                qualityText
                  .split(/\r?\n/)
                  .map(line =>
                    line
                      .replace(/^\s*\d+\s*-\s*/, '')
                      .trim()
                  )
                  .filter(line => line !== '')
              )
            );

            return escapeHtml(uniqueQualityLines.join(' '));
          };

          // --------------------------------------------------
          // SAFE VALUE FORMAT
          // --------------------------------------------------

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // FORM-18 SUMMARY METRICS
          // --------------------------------------------------

          const getSummaryMetrics = (item: any) => {
            const summary = item.summaryMetrics || {};

            return [
              {
                label: 'Average Width',
                value: summary.avgWidth,
              },
              {
                label: 'Average Moisture',
                value: summary.AvgMoisture,
              },
              {
                label: 'Average Ends / DM',
                value: summary.avgEndsDm,
              },
              {
                label: 'Average Picks / DM',
                value: summary.avgPicksDm,
              },
              {
                label: 'Width Range',
                value: summary.widthRange,
              },
              {
                label: 'Ends Range',
                value: summary.endsDmRange,
              },
              {
                label: 'Picks Range',
                value: summary.picksDmRange,
              },
              {
                label: 'Avg. Converted GSM',
                value: summary.avgConvertedGsm,
              },
              {
                label: 'Avg. Observed HY/LT',
                value: summary.avgObservedHYlt,
              },
              {
                label: 'Avg. Converted HY/LT',
                value: summary.avgConvertedHYlt,
              },
              {
                label: 'Avg. Observed Length',
                value: summary.avgObservedLength,
              },
            ];
          };

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `
            
            <style>

              .form18-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form18-report h2 {
                text-align: center;
                font-size: 17px;
                font-weight: 900;
                margin: 0 0 7px;
              }

              .form18-report .form18-date {
                text-align: center;
                font-size: 12px;
                font-weight: bold;
                margin: 0 0 7px;
              }

              .form18-report .shift-section {
                width: 100%;
                margin-bottom: 8px;
              }

              .form18-report .shift-heading {
                font-size: 13px;
                font-weight: 900;
                margin: 6px 0 5px;
              }

              .form18-report .inspection-section {
                width: 100%;
                border: 1px solid #000;
                padding: 5px;
                margin-bottom: 8px;
                box-sizing: border-box;
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form18-report .inspection-info {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 4px;
                margin-bottom: 5px;
              }

              .form18-report .info-card {
                border: 1px solid #000;
                padding: 4px;
                box-sizing: border-box;
                min-width: 0;
              }

              .form18-report .info-label {
                font-size: 10px;
                font-weight: 900;
                margin-bottom: 3px;
              }

              .form18-report .info-value {
                font-size: 11px;
                font-weight: 600;
                line-height: 1.3;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              /* ----------------------------------------------
                QUALITY SECTION
              ---------------------------------------------- */

              .form18-report .quality-row {
                width: 100%;
                border: 1px solid #000;
                padding: 3px 6px;
                margin-bottom: 5px;
                box-sizing: border-box;
                display: flex;
                align-items: center;
                gap: 8px;
              }

              .form18-report .quality-label {
                font-size: 10px;
                font-weight: 900;
                margin: 0;
                white-space: nowrap;
              }

              .form18-report .quality-value {
                font-size: 11px;
                font-weight: 800;
                line-height: 1.2;
                overflow-wrap: anywhere;
                word-break: break-word;
                white-space: normal;
              }

              .form18-report .reading-heading {
                font-size: 12px;
                font-weight: 900;
                margin: 6px 0 4px;
              }

              /* ----------------------------------------------
                READING TABLE
              ---------------------------------------------- */

              .form18-report .reading-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 9px;
              }

              .form18-report .reading-table th,
              .form18-report .reading-table td {
                border: 1px solid #000;
                padding: 4px 2px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                hyphens: auto;
              }

              .form18-report .reading-table th {
                font-size: 9px;
                font-weight: 900;
                line-height: 1.2;
                vertical-align: middle;
                overflow-wrap: anywhere;
                word-break: normal;
                hyphens: auto;
              }

              .form18-report .reading-table td {
                font-size: 9px;
                font-weight: 600;
                line-height: 1.2;
                overflow-wrap: anywhere;
                word-break: normal;
              }

              .form18-report .reading-table th:first-child,
              .form18-report .reading-table td:first-child {
                width: 4%;
                font-weight: 900;
              }

              .form18-report .reading-table .group-header {
                font-size: 9px;
                font-weight: 900;
                text-align: center;
                vertical-align: middle;
                background: #eee;
              }

              .form18-report .reading-table .sub-header {
                font-size: 9px;
                font-weight: 900;
                text-align: center;
                vertical-align: middle;
              }

              /* ----------------------------------------------
                SUMMARY CARDS - RESULT IS THE LAST CARD
              ---------------------------------------------- */

              .form18-report .summary-result-row {
                display: block;
                width: 100%;
                margin-top: 5px;
                margin-bottom: 5px;
                box-sizing: border-box;
              }

              .form18-report .summary-container {
                min-width: 0;
                width: 100%;
              }

              .form18-report .summary-heading {
                font-size: 11px;
                font-weight: 900;
                margin: 5px 0 4px;
                border-bottom: 1px solid #000;
                padding-bottom: 3px;
              }

              .form18-report .summary-grid {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 3px;
                width: 100%;
              }

              .form18-report .summary-card {
                border: 1px solid #000;
                padding: 4px 3px;
                min-height: 30px;
                box-sizing: border-box;
                text-align: center;
                display: flex;
                flex-direction: column;
                justify-content: center;
                overflow: hidden;
              }

              .form18-report .summary-label {
                font-size: 9px;
                font-weight: 900;
                line-height: 1.2;
                margin-bottom: 3px;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              .form18-report .summary-value {
                font-size: 10px;
                font-weight: 900;
                line-height: 1.2;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              .form18-report .result-summary-card {
                border: 2px solid #000;
              }

              .form18-report .result-summary-card .summary-label,
              .form18-report .result-summary-card .summary-value {
                font-weight: 900;
              }

              /* ----------------------------------------------
                REMARKS
              ---------------------------------------------- */

              .form18-report .remarks-section {
                margin-top: 5px;
                font-size: 10px;
                font-weight: 600;
                line-height: 1.3;
                overflow-wrap: anywhere;
              }

              .form18-report .remarks-label {
                font-weight: 900;
              }

              /* ----------------------------------------------
                PRINT: A4 PORTRAIT
              ---------------------------------------------- */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 8mm;
                }

                .form18-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  color: #000 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                  -webkit-print-color-adjust: exact;
                  print-color-adjust: exact;
                }

                .form18-report h2 {
                  font-size: 15px !important;
                  font-weight: 900 !important;
                  margin: 0 0 4px !important;
                }

                .form18-report .form18-date {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  margin: 0 0 4px !important;
                }

                .form18-report .shift-heading {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  margin: 5px 0 4px !important;
                }

                .form18-report .inspection-section {
                  border: 1px solid #000 !important;
                  padding: 4px !important;
                  margin-bottom: 7px !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form18-report .inspection-info {
                  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
                  gap: 3px !important;
                  margin-bottom: 4px !important;
                }

                .form18-report .info-card {
                  padding: 3px !important;
                  border: 1px solid #000 !important;
                }

                .form18-report .info-label {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                }

                .form18-report .info-value {
                  font-size: 10px !important;
                  font-weight: 700 !important;
                  line-height: 1.2 !important;
                }

                /* QUALITY SECTION */

                .form18-report .quality-row {
                  width: 100% !important;
                  border: 1px solid #000 !important;
                  padding: 2px 5px !important;
                  margin-bottom: 4px !important;
                  gap: 6px !important;
                }

                .form18-report .quality-label {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                  margin: 0 !important;
                }

                .form18-report .quality-value {
                  font-size: 11px !important;
                  font-weight: 800 !important;
                  line-height: 1.15 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form18-report .reading-heading {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  margin: 4px 0 3px !important;
                }

                /* READING TABLE */

                .form18-report .reading-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  font-size: 9px !important;
                }

                .form18-report .reading-table th,
                .form18-report .reading-table td {
                  border: 1px solid #000 !important;
                  padding: 3px 1px !important;
                  font-size: 9px !important;
                  line-height: 1.15 !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  box-sizing: border-box !important;
                  color: #000 !important;
                }

                .form18-report .reading-table th {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  line-height: 1.15 !important;
                  padding: 4px 1px !important;
                  word-break: normal !important;
                  overflow-wrap: anywhere !important;
                  hyphens: auto !important;
                }

                .form18-report .reading-table td {
                  font-size: 9px !important;
                  font-weight: 700 !important;
                  line-height: 1.15 !important;
                  word-break: normal !important;
                  overflow-wrap: anywhere !important;
                }

                .form18-report .reading-table th:first-child,
                .form18-report .reading-table td:first-child {
                  width: 4% !important;
                  font-weight: 900 !important;
                }

                .form18-report .reading-table .group-header {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  background: #eee !important;
                  -webkit-print-color-adjust: exact;
                  print-color-adjust: exact;
                }

                .form18-report .reading-table .sub-header {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                }

                /* SUMMARY CARDS - RESULT IS THE LAST CARD */

                .form18-report .summary-result-row {
                  display: block !important;
                  width: 100% !important;
                  margin-top: 4px !important;
                  margin-bottom: 4px !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form18-report .summary-container {
                  width: 100% !important;
                  min-width: 0 !important;
                }

                .form18-report .summary-heading {
                  font-size: 11px !important;
                  font-weight: 900 !important;
                  margin: 4px 0 3px !important;
                  padding-bottom: 2px !important;
                }

                .form18-report .summary-grid {
                  display: grid !important;
                  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
                  gap: 2px !important;
                  width: 100% !important;
                  margin-bottom: 0 !important;
                }

                .form18-report .summary-card {
                  min-width: 0 !important;
                  min-height: 26px !important;
                  padding: 3px 2px !important;
                  border: 1px solid #000 !important;
                }

                .form18-report .summary-label {
                  font-size: 9px !important;
                  font-weight: 900 !important;
                  line-height: 1.1 !important;
                  margin-bottom: 2px !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                }

                .form18-report .summary-value {
                  font-size: 10px !important;
                  font-weight: 900 !important;
                  line-height: 1.1 !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form18-report .result-summary-card {
                  border: 2px solid #000 !important;
                }

                .form18-report .result-summary-card .summary-label,
                .form18-report .result-summary-card .summary-value {
                  font-weight: 900 !important;
                }

                                /* REMARKS */

                .form18-report .remarks-section {
                  font-size: 10px !important;
                  font-weight: 700 !important;
                  margin-top: 4px !important;
                  line-height: 1.2 !important;
                }

                .form18-report .remarks-label {
                  font-weight: 900 !important;
                }

                /*
                 * PAGINATION FIX
                 * Do not force a page break based on inspection position.
                 * This allows every newly selected date/report to begin at
                 * the top of the first printed page and prevents blank pages.
                 */

                .form18-report,
                .form18-report .shift-section {
                  page-break-before: auto !important;
                  break-before: auto !important;
                }

                .form18-report .inspection-section {
                  page-break-before: auto !important;
                  page-break-after: auto !important;
                  break-before: auto !important;
                  break-after: auto !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

              }

            </style>


            <div class="form-section form18-report">

              <!-- FORM TITLE -->

              <h2>
                ${formatValue(formCode)} -
                ${formatValue(
                  String(formTitle || '').replace(/^Lapping\s*[–—-]\s*/i, '')
                )}
              </h2>

              <!-- DATE -->

              <p class="form18-date">
                Date: ${formatValue(reportDate)}
              </p>

              <p class="form18-date">
                Pass / Fail decision should be made by the SQC Head for each inspection
              </p>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <h3 class="shift-heading">
                        Shift: ${formatValue(shiftId)}
                      </h3>

                      ${
                        shiftRecords
                          .map((item: any) => {

                            const readingRows =
                              item.readingRows || [];

                            const summaryMetrics =
                              getSummaryMetrics(item);

                            const inspectionInfo = [
                              {
                                label: 'Inspection No.',
                                value: item.inspectionNo,
                              },
                              {
                                label: 'Inspection Time',
                                value: item.inspectionTime,
                              },
                              {
                                label: 'Inspector',
                                value: item.inspectorName,
                              },
                              {
                                label: 'Status',
                                value: item.status,
                              },
                            ];

                            return `

                              <div class="inspection-section">

                                <!-- QUALITY -->

                                <div class="quality-row">

                                  <div class="quality-label">
                                    Quality:
                                  </div>

                                  <div class="quality-value">
                                    ${cleanQualityText(item.qualityName)}
                                  </div>

                                </div>

                                <!-- READING TABLE -->

                                <table class="reading-table">

                                  <thead>

                                    <tr>

                                      <th rowspan="2">#</th>

                                      <th rowspan="2">
                                        Observed Length (M)
                                      </th>

                                      <th colspan="4" class="group-header">
                                        Obs Moisture
                                      </th>

                                      <th rowspan="2">
                                        AVG Moisture
                                      </th>

                                      <th rowspan="2">
                                        Observed Cut Weight
                                      </th>

                                      <th rowspan="2">
                                        Observed GSM
                                      </th>

                                      <th rowspan="2">
                                        Converted GSM
                                      </th>

                                      <th rowspan="2">
                                        Observed H/Y lt
                                      </th>

                                      <th rowspan="2">
                                        Converted H/Y lt
                                      </th>

                                      <th colspan="4" class="group-header">
                                        Width (CM)
                                      </th>

                                      <th rowspan="2">
                                        Ends/DM
                                      </th>

                                      <th colspan="2" class="group-header">
                                        Picks/DM
                                      </th>

                                    </tr>

                                    <tr>

                                      <th class="sub-header">1</th>
                                      <th class="sub-header">2</th>
                                      <th class="sub-header">3</th>
                                      <th class="sub-header">4</th>

                                      <th class="sub-header">1</th>
                                      <th class="sub-header">2</th>
                                      <th class="sub-header">3</th>
                                      <th class="sub-header">4</th>

                                      <th class="sub-header">1</th>
                                      <th class="sub-header">2</th>

                                    </tr>

                                  </thead>

                                  <tbody>

                                    ${
                                      readingRows.length > 0
                                        ? readingRows
                                            .map((row: any, index: number) => `

                                              <tr>

                                                ${
                                                  readingColumns
                                                    .map(column => {

                                                      const value =
                                                        column.key === 'sampleNo'
                                                          ? (
                                                              row.sampleNo ??
                                                              index + 1
                                                            )
                                                          : row[column.key];

                                                      return `
                                                        <td>
                                                          ${formatValue(value)}
                                                        </td>
                                                      `;
                                                    })
                                                    .join('')
                                                }

                                              </tr>

                                            `)
                                            .join('')
                                        : `
                                          <tr>
                                            <td colspan="${readingColumns.length}">
                                              No reading data available
                                            </td>
                                          </tr>
                                        `
                                    }

                                  </tbody>

                                </table>

                                <!-- SUMMARY + RESULT -->

                                <div class="summary-result-row">

                                  <div class="summary-container">

                                    <div class="summary-heading">
                                      Summary
                                    </div>

                                    <div class="summary-grid">

                                      ${
                                        summaryMetrics
                                          .map(metric => `

                                            <div class="summary-card">

                                              <div class="summary-label">
                                                ${formatValue(metric.label)}
                                              </div>

                                              <div class="summary-value">
                                                ${formatValue(metric.value)}
                                              </div>

                                            </div>

                                          `)
                                          .join('')
                                      }

                                      <div class="summary-card result-summary-card">

                                        <div class="summary-label">
                                          RESULT
                                        </div>

                                        <div class="summary-value">
                                          ${formatValue(item.result)}
                                        </div>

                                      </div>

                                    </div>

                                  </div>

                                </div>

                                <!-- REMARKS -->

                                ${
                                  item.remarks ||
                                  item.correctionRemarks ||
                                  item.approvalRemarks
                                    ? `

                                      <div class="remarks-section">

                                        ${
                                          item.remarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Remarks:
                                                </span>
                                                ${formatValue(item.remarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                        ${
                                          item.correctionRemarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Correction Remarks:
                                                </span>
                                                ${formatValue(item.correctionRemarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                        ${
                                          item.approvalRemarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Approval Remarks:
                                                </span>
                                                ${formatValue(item.approvalRemarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                      </div>

                                    `
                                    : ''
                                }

                              </div>

                            `;
                          })
                          .join('')
                      }

                    </div>

                  `)
                  .join('')
              }

            </div>
          `;
        }
        // FORM-20: SHIFT-WISE REPORT
        if (formCode === 'FORM-20') {

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          // --------------------------------------------------
          // FORM-20
          // Cutting - Cutting Length Checking at Cutting Machine
          // A4 Portrait Print Layout
          // Group records by Shift
          // --------------------------------------------------

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // READING TABLE SUB-COLUMNS
          // --------------------------------------------------

          const cutLengthSubColumns = [
            { key: 'cutLength1', label: '1' },
            { key: 'cutLength2', label: '2' },
            { key: 'cutLength3', label: '3' },
            { key: 'cutLength4', label: '4' },
            { key: 'cutLength5', label: '5' },
          ];

          // --------------------------------------------------
          // CLEAN QUALITY TEXT
          // --------------------------------------------------

          const cleanQualityText = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            const qualityText = String(value);

            const uniqueQualityLines = Array.from(
              new Set(
                qualityText
                  .split(/\r?\n/)
                  .map(line =>
                    line
                      .replace(/^\s*\d+\s*-\s*/, '')
                      .trim()
                  )
                  .filter(line => line !== '')
              )
            );

            return escapeHtml(uniqueQualityLines.join(' '));
          };

          // --------------------------------------------------
          // SAFE VALUE FORMAT
          // --------------------------------------------------

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // GET STANDARD PLACE
          // Place column displays only Standard Place
          // --------------------------------------------------

          const getStandardPlace = (formData: any) => {
            if (
              !formData ||
              typeof formData !== 'object'
            ) {
              return '-';
            }

            const placeValue =
              formData.place ??
              formData.Place ??
              formData.standardPlace ??
              formData.standard_place ??
              formData['Standard Place'] ??
              formData['Place'];

            if (
              placeValue === null ||
              placeValue === undefined ||
              placeValue === ''
            ) {
              return '-';
            }

            return formatValue(placeValue);
          };

          // --------------------------------------------------
          // FORM DATA DISPLAY
          // --------------------------------------------------

          const renderFormData = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            if (typeof value === 'object') {
              try {
                return escapeHtml(
                  JSON.stringify(value, null, 2)
                )
                  .replace(/\n/g, '<br>')
                  .replace(/  /g, '&nbsp;&nbsp;');
              } catch {
                return escapeHtml(String(value));
              }
            }

            return escapeHtml(value);
          };

          // --------------------------------------------------
          // STANDARD VALUE LABEL FORMAT
          // --------------------------------------------------

          const formatStandardLabel = (key: string) => {
            const labels: Record<string, string> = {
              place: 'Place',
              toleranceCm: 'Tolerance (cm)',
              standardCutLength: 'Standard Cutting Length',
              specifiedBagLengthCm: 'Specified Bag Length (cm)',
            };

            if (labels[key]) {
              return labels[key];
            }

            return key
              .replace(/([A-Z])/g, ' $1')
              .replace(/[\_-]/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .replace(/^./, char => char.toUpperCase());
          };

          // --------------------------------------------------
          // STANDARD VALUE CARDS
          // --------------------------------------------------

          const renderStandardValueCards = (formData: any) => {
            if (
              formData === null ||
              formData === undefined ||
              formData === ''
            ) {
              return `
                <div class="standard-card">
                  <div class="standard-card-value">-</div>
                </div>
              `;
            }

            if (
              typeof formData === 'object' &&
              !Array.isArray(formData)
            ) {
              const entries = Object.entries(formData);

              if (entries.length === 0) {
                return `
                  <div class="standard-card">
                    <div class="standard-card-value">-</div>
                  </div>
                `;
              }

              return entries
                .map(([key, value]) => `
                  <div class="standard-card">

                    <div class="standard-card-label">
                      ${formatValue(formatStandardLabel(key))}
                    </div>

                    <div class="standard-card-value">
                      ${renderFormData(value)}
                    </div>

                  </div>
                `)
                .join('');
            }

            if (Array.isArray(formData)) {
              if (formData.length === 0) {
                return `
                  <div class="standard-card">
                    <div class="standard-card-value">-</div>
                  </div>
                `;
              }

              return formData
                .map((value: any, index: number) => `
                  <div class="standard-card">

                    <div class="standard-card-label">
                      ${index + 1}
                    </div>

                    <div class="standard-card-value">
                      ${renderFormData(value)}
                    </div>

                  </div>
                `)
                .join('');
            }

            return `
              <div class="standard-card">
                <div class="standard-card-value">
                  ${renderFormData(formData)}
                </div>
              </div>
            `;
          };

          // --------------------------------------------------
          // FORM-20 SUMMARY METRICS
          // --------------------------------------------------

          const getSummaryMetrics = (item: any) => {
            const summary = item.summaryMetrics || {};

            return [
              {
                label: 'Specified Bag Length (cm)',
                value: summary.specifiedBagLengthCm,
              },
              {
                label: 'Observed Cut Length Range',
                value: summary.observedCutLengthRange,
              },
              {
                label: 'Average Observed Length',
                value: summary.averageObservedLengthInch,
              },
              {
                label: 'Standard Cutting Length',
                value: summary.standardCuttingLengthInch,
              },
            ];
          };

          // --------------------------------------------------
          // FORM TITLE
          // --------------------------------------------------

          const displayFormTitle = formTitle
            .replace(/^Beaming\s*[–-]\s*/i, '')
            .trim();

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `
            <style>

              .form20-report {
                width: 100%;
                box-sizing: border-box;
                font-family: Arial, Helvetica, sans-serif;
                color: #000;
              }

              .form20-report h2 {
                text-align: center;
                font-size: 15px;
                font-weight: bold;
                margin: 0 0 5px;
              }

              .form20-report .form20-date {
                text-align: center;
                font-size: 11px;
                font-weight: bold;
                margin: 0 0 8px;
              }

              .form20-report .shift-section {
                width: 100%;
                margin-bottom: 10px;
              }

              .form20-report .shift-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 7px 0 5px;
              }

              .form20-report .inspection-section {
                width: 100%;
                border: 1px solid #000;
                padding: 5px;
                margin-bottom: 10px;
                box-sizing: border-box;
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form20-report .quality-row {
                width: 100%;
                border: 1px solid #000;
                padding: 6px 8px;
                margin-bottom: 5px;
                box-sizing: border-box;
                text-align: left;
              }

              .form20-report .quality-label {
                font-size: 11px;
                font-weight: bold;
                margin-bottom: 3px;
              }

              .form20-report .quality-value {
                font-size: 14px;
                font-weight: bold;
                line-height: 1.35;
                overflow-wrap: anywhere;
                word-break: break-word;
                white-space: normal;
              }

              .form20-report .standard-label {
                font-size: 11px;
                font-weight: bold;
                margin-top: 6px;
                margin-bottom: 4px;
              }

              .form20-report .standard-value {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 4px;
                width: 100%;
                box-sizing: border-box;
              }

              .form20-report .standard-card {
                border: 1px solid #000;
                padding: 5px 4px;
                min-width: 0;
                box-sizing: border-box;
                text-align: center;
                display: flex;
                flex-direction: column;
                justify-content: center;
                overflow: hidden;
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form20-report .standard-card-label {
                font-size: 9px;
                font-weight: bold;
                line-height: 1.2;
                margin-bottom: 3px;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              .form20-report .standard-card-value {
                font-size: 11px;
                font-weight: normal;
                line-height: 1.3;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              /* ----------------------------------------------
                READING TABLE
              ---------------------------------------------- */

              .form20-report .reading-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 6px 0 4px;
              }

              .form20-report .reading-table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                font-size: 11px;
              }

              .form20-report .reading-table th,
              .form20-report .reading-table td {
                border: 1px solid #000;
                padding: 6px 4px;
                text-align: center;
                vertical-align: middle;
                box-sizing: border-box;
                white-space: normal;
                overflow-wrap: anywhere;
                word-break: normal;
                line-height: 1.35;
              }

              .form20-report .reading-table th {
                font-size: 12px;
                font-weight: 900;
                line-height: 1.3;
              }

              .form20-report .reading-table td {
                font-size: 11px;
                font-weight: 600;
                line-height: 1.3;
              }

              /* Place column */
              .form20-report .reading-table th:first-child,
              .form20-report .reading-table td:first-child {
                width: 20%;
              }

              /* Five observed cut-length columns */
              .form20-report .reading-table th:not(:first-child),
              .form20-report .reading-table td:not(:first-child) {
                width: 16%;
              }

              .form20-report .summary-heading {
                font-size: 11px;
                font-weight: bold;
                margin: 7px 0 4px;
                border-bottom: 1px solid #000;
                padding-bottom: 3px;
              }

              .form20-report .summary-grid {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 4px;
                width: 100%;
                margin-bottom: 6px;
              }

              .form20-report .summary-card {
                border: 1px solid #000;
                padding: 5px 3px;
                min-height: 32px;
                box-sizing: border-box;
                text-align: center;
                display: flex;
                flex-direction: column;
                justify-content: center;
                overflow: hidden;
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form20-report .summary-label {
                font-size: 9px;
                font-weight: bold;
                line-height: 1.2;
                margin-bottom: 3px;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              .form20-report .summary-value {
                font-size: 11px;
                font-weight: bold;
                line-height: 1.2;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              .form20-report .remarks-section {
                margin-top: 5px;
                font-size: 9px;
                line-height: 1.35;
                overflow-wrap: anywhere;
              }

              .form20-report .remarks-label {
                font-weight: bold;
              }

              /* ----------------------------------------------
                PRINT: A4 PORTRAIT
              ---------------------------------------------- */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 8mm;
                }

                .form20-report {
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  color: #000 !important;
                  font-family: Arial, Helvetica, sans-serif !important;
                }

                .form20-report h2 {
                  font-size: 15px !important;
                  margin: 0 0 5px !important;
                }

                .form20-report .form20-date {
                  font-size: 11px !important;
                  margin: 0 0 6px !important;
                }

                .form20-report .shift-heading {
                  font-size: 12px !important;
                  margin: 5px 0 4px !important;
                }

                .form20-report .inspection-section {
                  border: 1px solid #000 !important;
                  padding: 4px !important;
                  margin-bottom: 8px !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form20-report .quality-row {
                  width: 100% !important;
                  border: 1px solid #000 !important;
                  padding: 5px 6px !important;
                  margin-bottom: 4px !important;
                }

                .form20-report .quality-label {
                  font-size: 11px !important;
                  margin-bottom: 2px !important;
                }

                .form20-report .quality-value {
                  font-size: 13px !important;
                  font-weight: bold !important;
                  line-height: 1.35 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form20-report .standard-label {
                  font-size: 11px !important;
                  margin-top: 5px !important;
                  margin-bottom: 3px !important;
                }

                .form20-report .standard-value {
                  display: grid !important;
                  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
                  gap: 2px !important;
                  width: 100% !important;
                }

                .form20-report .standard-card {
                  border: 1px solid #000 !important;
                  padding: 4px 2px !important;
                  min-width: 0 !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }

                .form20-report .standard-card-label {
                  font-size: 9px !important;
                  font-weight: bold !important;
                  line-height: 1.2 !important;
                  margin-bottom: 2px !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form20-report .standard-card-value {
                  font-size: 10px !important;
                  font-weight: normal !important;
                  line-height: 1.3 !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                /* Reading table - larger print text */

                .form20-report .reading-heading {
                  font-size: 12px !important;
                  margin: 5px 0 4px !important;
                }

                .form20-report .reading-table {
                  width: 100% !important;
                  table-layout: fixed !important;
                  border-collapse: collapse !important;
                  font-size: 11px !important;
                }

                .form20-report .reading-table th,
                .form20-report .reading-table td {
                  border: 1px solid #000 !important;
                  padding: 6px 4px !important;
                  font-size: 11px !important;
                  line-height: 1.35 !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: normal !important;
                  box-sizing: border-box !important;
                }

                .form20-report .reading-table th {
                  font-size: 12px !important;
                  font-weight: 900 !important;
                  color: #000 !important;
                  line-height: 1.3 !important;
                }

                .form20-report .reading-table td {
                  font-size: 11px !important;
                  font-weight: 600 !important;
                  color: #000 !important;
                  line-height: 1.3 !important;
                }

                .form20-report .reading-table th:first-child,
                .form20-report .reading-table td:first-child {
                  width: 20% !important;
                }

                .form20-report .reading-table th:not(:first-child),
                .form20-report .reading-table td:not(:first-child) {
                  width: 16% !important;
                }

                .form20-report .summary-heading {
                  font-size: 11px !important;
                  margin: 5px 0 3px !important;
                  padding-bottom: 2px !important;
                }

                .form20-report .summary-grid {
                  grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
                  gap: 2px !important;
                  margin-bottom: 5px !important;
                }

                .form20-report .summary-card {
                  min-height: 30px !important;
                  padding: 4px 2px !important;
                  border: 1px solid #000 !important;
                }

                .form20-report .summary-label {
                  font-size: 9px !important;
                  line-height: 1.2 !important;
                  margin-bottom: 2px !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form20-report .summary-value {
                  font-size: 10px !important;
                  line-height: 1.3 !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                }

                .form20-report .remarks-section {
                  font-size: 9px !important;
                  margin-top: 4px !important;
                  line-height: 1.35 !important;
                }

              }

            </style>

            <div class="form-section form20-report">

              <!-- FORM TITLE -->

              <h2>
                ${formatValue(formCode)} -
                ${formatValue(
                  String(formTitle || '').replace(/^Lapping\s*[–—-]\s*/i, '')
                )}
              </h2>

              <!-- DATE -->

              <p class="form20-date">
                Date: ${formatValue(reportDate)}
              </p>

              <p class="form20-date">
                Pass / Fail should be determined based on whether the Observed Cut Length is within ±0.5 inch of the Standard Cut Length (cm).
              </p>

              <!-- SHIFT-WISE REPORT -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => `

                    <div class="shift-section">

                      <h3 class="shift-heading">
                        Shift: ${formatValue(shiftId)}
                      </h3>

                      ${
                        shiftRecords
                          .map((item: any) => {

                            const readingRows =
                              item.readingRows || [];

                            const summaryMetrics =
                              getSummaryMetrics(item);

                            // --------------------------------------
                            // OBSERVED CUT LENGTH VALUES
                            // --------------------------------------

                            const cutLengthValues =
                              readingRows.map((row: any) =>
                                row.observedCutLengthCm ??
                                row.observedCutLength ??
                                row.cutLength ??
                                ''
                              );

                            // --------------------------------------
                            // GROUP 5 VALUES PER TABLE ROW
                            // --------------------------------------

                            const totalReadingRows =
                              Math.ceil(cutLengthValues.length / 5);

                            // Only Standard Place is displayed
                            const standardPlace =
                              getStandardPlace(item.formData);

                            return `

                              <div class="inspection-section">

                                <!-- QUALITY -->

                                <div class="quality-row">

                                  <div class="quality-label">
                                    Quality
                                  </div>

                                  <div class="quality-value">
                                    ${cleanQualityText(item.qualityName)}
                                  </div>

                                  <!-- STANDARD VALUE -->

                                  <div class="standard-value">
                                    ${renderStandardValueCards(item.formData)}
                                  </div>

                                </div>
                                <table class="reading-table">

                                  <thead>

                                    <tr>

                                      <th colspan="5">
                                        Observed Cut Length (cm)
                                      </th>

                                    </tr>

                                    <tr>

                                      ${cutLengthSubColumns
                                        .map(column => `
                                          <th>
                                            ${formatValue(column.label)}
                                          </th>
                                        `)
                                        .join('')}

                                    </tr>

                                  </thead>

                                  <tbody>

                                    ${
                                      cutLengthValues.length > 0
                                        ? Array.from(
                                            { length: totalReadingRows },
                                            (_, rowIndex) => {

                                              const startIndex =
                                                rowIndex * 5;

                                              const values =
                                                cutLengthValues.slice(
                                                  startIndex,
                                                  startIndex + 5
                                                );

                                              return `

                                                <tr>
                                                  ${
                                                    cutLengthSubColumns
                                                      .map((_, columnIndex) => `
                                                        <td>
                                                          ${formatValue(
                                                            values[columnIndex] ?? ''
                                                          )}
                                                        </td>
                                                      `)
                                                      .join('')
                                                  }

                                                </tr>

                                              `;
                                            }
                                          ).join('')
                                        : `
                                          <tr>
                                            <td colspan="6">
                                              No reading data available
                                            </td>
                                          </tr>
                                        `
                                    }

                                  </tbody>

                                </table>

                                <!-- SUMMARY METRICS -->

                                <div class="summary-heading">
                                  Summary
                                </div>

                                <div class="summary-grid">

                                  ${
                                    summaryMetrics
                                      .map(metric => `
                                        <div class="summary-card">

                                          <div class="summary-label">
                                            ${formatValue(metric.label)}
                                          </div>

                                          <div class="summary-value">
                                            ${formatValue(metric.value)}
                                          </div>

                                        </div>
                                      `)
                                      .join('')
                                  }

                                </div>

                                <!-- REMARKS -->

                                ${
                                  item.remarks ||
                                  item.correctionRemarks ||
                                  item.approvalRemarks
                                    ? `

                                      <div class="remarks-section">

                                        ${
                                          item.remarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Remarks:
                                                </span>
                                                ${formatValue(item.remarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                        ${
                                          item.correctionRemarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Correction Remarks:
                                                </span>
                                                ${formatValue(item.correctionRemarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                        ${
                                          item.approvalRemarks
                                            ? `
                                              <div>
                                                <span class="remarks-label">
                                                  Approval Remarks:
                                                </span>
                                                ${formatValue(item.approvalRemarks)}
                                              </div>
                                            `
                                            : ''
                                        }

                                      </div>

                                    `
                                    : ''
                                }

                              </div>

                            `;
                          })
                          .join('')
                      }

                    </div>

                  `)
                  .join('')
              }

            </div>
          `;
        }
        // FORM-24: SHIFT-WISE REPORT
        if (formCode === 'FORM-24') {

          const readingColumns = [
            { key: 'sampleNo', label: '#' },
            { key: 'observedLength', label: 'Observed Length (cm)' },
            { key: 'observedWidth', label: 'Observed Width (cm)' },
            { key: 'observedEnds', label: 'Observed Ends/DM' },
            { key: 'observedPicks', label: 'Observed Picks/DM' },
            { key: 'observedHerakle', label: 'Observed Herakle' },
            { key: 'observedHemmin', label: 'Observed Hemmin' },
            { key: 'observedSafety', label: 'Observed Safety' },
            { key: 'observedMoisture', label: 'Observed Moisture (%)' },
            { key: 'observedBagWt', label: 'Observed Bag Wt (gm)' },
            {
              key: 'observedCorrectedBagWt',
              label: 'Observed Corrected Bag Wt (gm)',
            },
          ];

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === '' ||
              (typeof value === 'number' && !Number.isFinite(value))
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          const firstRecord = records[0];

          const reportDate = firstRecord?.inspectionDate || '';
          const inspectionNo = firstRecord?.inspectionNo || '';

          const displayFormTitle =
            firstRecord?.formTitle ||
            formTitle ||
            'Sacksewing / Bale Point – Finished Bag Checking Report';

          // --------------------------------------------------
          // GROUP RECORDS BY SHIFT
          // --------------------------------------------------

          const shiftGroups = records.reduce((acc, item) => {
            const shiftId =
              item.shiftName ||
              item.shiftId ||
              'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;
          }, {} as Record<string, typeof records>);

          // --------------------------------------------------
          // FORM-24 STANDARD CRITERIA
          // --------------------------------------------------

          const criteriaColumns = [
            { key: 'quality', label: 'Quality' },
            { key: 'zone', label: 'Zone' },
            {
              key: 'standardminLength',
              label: 'Standard Min Length (cm)',
            },
            {
              key: 'standardmaxLength',
              label: 'Standard Max Length (cm)',
            },
            {
              key: 'standardbelowminLength',
              label: 'Standard Below Min Length (cm)',
            },
            {
              key: 'standardminWidth',
              label: 'Standard Min Width (cm)',
            },
            {
              key: 'standardmaxWidth',
              label: 'Standard Max Width (cm)',
            },
            {
              key: 'standardbelowminWidth',
              label: 'Standard Below Min Width (cm)',
            },
            {
              key: 'standardEndsDm',
              label: 'Standard Ends/DM',
            },
            {
              key: 'standardPicksDm',
              label: 'Standard Picks/DM',
            },
            {
              key: 'standardHerakle',
              label: 'Standard Herakle',
            },
            {
              key: 'standardHemmin',
              label: 'Standard Hemmin',
            },
            {
              key: 'standardSafety',
              label: 'Standard Safety',
            },
            {
              key: 'standardMoisture',
              label: 'Standard Moisture (%)',
            },
            {
              key: 'standardminCorrectedBagWt',
              label: 'Standard Min Corrected Bag Wt (gm)',
            },
            {
              key: 'standardmaxCorrectedBagWt',
              label: 'Standard Max Corrected Bag Wt (gm)',
            },
            {
              key: 'standardBelowminCorrectedBagWt',
              label: 'Standard Below Min Corrected Bag Wt (gm)',
            },
          ];

          // --------------------------------------------------
          // SUMMARY METRICS
          // --------------------------------------------------

          const summaryColumns = [
            {
              key: 'totalNoOfBagCheck',
              label: 'Total No. Of Bag Check',
            },
            {
              key: 'avgObservedLength',
              label: 'Avg Observed Length',
            },
            {
              key: 'avgObservedWidth',
              label: 'Avg Observed Width',
            },
            {
              key: 'avgObservedEnds',
              label: 'Avg Observed Ends',
            },
            {
              key: 'avgObservedPicks',
              label: 'Avg Observed Picks',
            },
            {
              key: 'avgObservedHerakle',
              label: 'Avg Observed Herakle',
            },
            {
              key: 'avgObservedHemmin',
              label: 'Avg Observed Hemmin',
            },
            {
              key: 'avgObservedSafety',
              label: 'Avg Observed Safety',
            },
            {
              key: 'avgObservedMoisture',
              label: 'Avg Observed Moisture (%)',
            },
            {
              key: 'avgObservedBagWt',
              label: 'Avg Observed Bag Wt (gm)',
            },
            {
              key: 'avgCorrectedBagWt',
              label: 'Avg Corrected Bag Wt (gm)',
            },
            {
              key: 'hyLTPercentage',
              label: 'HY/LT Percentage',
            },
            {
              key: 'rangeObservedLength',
              label: 'Range Observed Length',
            },
            {
              key: 'rangeObservedWidth',
              label: 'Range Observed Width',
            },
            {
              key: 'rangeObservedEnds',
              label: 'Range Observed Ends',
            },
            {
              key: 'rangeObservedPicks',
              label: 'Range Observed Picks',
            },
            {
              key: 'rangeCorrectedBagWt',
              label: 'Range Corrected Bag Wt',
            },
            {
              key: 'belowStdDimensionPrecent',
              label: 'Below Std Dimension Percent',
            },
            {
              key: 'belowStdEndsPicksStichPerDm',
              label: 'Below Std Ends Picks Stitch Per DM',
            },
            {
              key: 'belowMinimumDimension',
              label: 'Below Minimum Dimension',
            },
            {
              key: 'belowBagWtPercent',
              label: 'Below Bag Wt Percent',
            },
            {
              key: 'aboveBagWtPercent',
              label: 'Above Bag Wt Percent',
            },
            {
              key: 'result',
              label: 'Result',
            },
          ];

          // --------------------------------------------------
          // REPORT HTML
          // --------------------------------------------------

          return `
            <style>

              /* ==========================================
                FORM-24 REPORT
                A4 PORTRAIT PRINT
                ========================================== */

              .form24-report {
                width: 100%;
                max-width: 100%;
                color: #000;
                font-family: Arial, Helvetica, sans-serif;
                box-sizing: border-box;
              }

              /* REPORT TITLE */

              .form24-report h2 {
                text-align: center;
                font-size: 16px;
                margin: 0 0 5px;
                color: #000;
                font-weight: bold;
              }

              .form24-report .form24-date {
                text-align: center;
                font-size: 12px;
                font-weight: bold;
                margin: 0 0 8px;
                color: #000;
              }

              /* GENERAL TABLE */

              .form24-report table {
                width: 100%;
                border-collapse: collapse;
                table-layout: fixed;
                box-sizing: border-box;
              }

              .form24-report th,
              .form24-report td {
                border: 1px solid #000;
                padding: 4px 3px;
                font-size: 9px;
                text-align: center;
                vertical-align: middle;
                overflow-wrap: anywhere;
                word-break: break-word;
                color: #000;
              }

              .form24-report th {
                font-weight: bold;
                background: #f2f2f2;
                color: #000;
              }

              .form24-report .shift-heading {
                font-size: 12px;
                margin: 10px 0 6px;
                color: #000;
                font-weight: bold;
              }

              .form24-report .section-heading {
                font-size: 12px;
                font-weight: bold;
                margin: 8px 0 5px;
                color: #000;
              }

              /* ==========================================
                STANDARD CRITERIA CARDS
                ========================================== */

              .form24-report .criteria-grid {
                display: grid;
                grid-template-columns: repeat(5, minmax(0, 1fr));
                gap: 2px;
                margin-bottom: 5px;
              }

              .form24-report .criteria-card {
                border: 1px solid #000;
                border-radius: 4px;
                padding: 2px 3px;
                min-height: 20px;
                box-sizing: border-box;
                overflow-wrap: anywhere;
                background: #fff;
                color: #000;
                break-inside: avoid;
              }

              .form24-report .criteria-label {
                font-size: 8px;
                font-weight: bold;
                color: #000;
                text-align: left;
                margin-bottom: 1px;
                line-height: 1.15;
              }

              .form24-report .criteria-value {
                font-size: 11px;
                font-weight: bold;
                color: #000;
                text-align: left;
                line-height: 1.15;
                overflow-wrap: anywhere;
              }

              /* QUALITY CARD */

              .form24-report .criteria-card.quality-card {
                grid-column: auto;
                min-height: 20px;
                padding: 2px 3px;
                border: 1px solid #000;
                border-radius: 0;
                background: #fff;
                color: #000;
              }

              .form24-report .quality-card .criteria-label {
                font-size: 8px;
                font-weight: bold;
                color: #000;
                text-align: left;
                margin-bottom: 2px;
              }

              .form24-report .quality-card .criteria-value {
                font-size: 10px;
                font-weight: bold;
                color: #000;
                text-align: left;
                line-height: 1.25;
                overflow-wrap: anywhere;
              }

              /* READING TITLE */

              .form24-report .reading-title {
                color: #000;
                font-size: 12px;
                font-weight: bold;
                margin: 7px 0 4px;
              }

              /* SUMMARY TABLE */

              .form24-report .summary-table {
                width: 100%;
                table-layout: fixed;
              }

              .form24-report .summary-table td {
                font-size: 10px;
                padding: 5px 3px;
                color: #000;
                font-weight: bold;
                vertical-align: middle;
                overflow-wrap: anywhere;
                word-break: break-word;
              }

              .form24-report .summary-table td strong {
                display: block;
                font-size: 10px;
                font-weight: bold;
                line-height: 1.2;
                margin-bottom: 3px;
              }

              .form24-report .summary-table .summary-value {
                display: block;
                font-size: 11px;
                font-weight: bold;
                line-height: 1.2;
                color: #000;
              }

              .form24-report .decision-section {
                margin-top: 8px;
              }

              .form24-report .decision-section td {
                text-align: left;
                padding: 6px;
              }

              /* ==========================================
                INSPECTION BLOCK
                REAL FOUR-SIDE BORDER
                ALLOW NATURAL PAGE FLOW
                ========================================== */

              .form24-report .inspection-block {
                position: relative;
                width: 100%;
                max-width: 100%;
                padding: 6px;
                margin: 0 0 8px 0;
                box-sizing: border-box;
                border: 1.5px solid #000;

                break-inside: auto;
                page-break-inside: auto;

                overflow: visible;
              }

              /* ==========================================
                PRINT SETTINGS
                ========================================== */

              @media print {

                @page {
                  size: A4 portrait;
                  margin: 8mm;
                }

                .form24-report {
                  width: 100%;
                  max-width: 100%;
                  margin: 0;
                  padding: 0;
                  color: #000 !important;
                  box-sizing: border-box !important;
                }

                .form24-report h2 {
                  font-size: 14px !important;
                  margin: 0 0 4px !important;
                  color: #000 !important;
                  font-weight: bold !important;
                }

                .form24-report .form24-date {
                  font-size: 10px !important;
                  margin: 0 0 5px !important;
                  color: #000 !important;
                  font-weight: bold !important;
                }

                .form24-report .shift-heading {
                  font-size: 11px !important;
                  margin: 4px 0 3px !important;
                  color: #000 !important;
                  font-weight: bold !important;
                }

                .form24-report .section-heading {
                  font-size: 11px !important;
                  margin: 5px 0 4px !important;
                  color: #000 !important;
                  font-weight: bold !important;
                }

                /* COMPACT STANDARD SECTION */

                .form24-report .criteria-grid {
                  grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
                  gap: 2px !important;
                  margin-bottom: 3px !important;
                }

                .form24-report .criteria-card {
                  padding: 1.5px 2px !important;
                  min-height: 18px !important;
                  border: 1px solid #000 !important;
                  border-radius: 0 !important;
                  background: #fff !important;
                  color: #000 !important;
                  break-inside: avoid !important;
                  box-sizing: border-box !important;
                }

                .form24-report .criteria-label {
                  font-size: 7.5pt !important;
                  font-weight: bold !important;
                  color: #000 !important;
                  margin-bottom: 2px !important;
                  line-height: 1.2 !important;
                }

                .form24-report .criteria-value {
                  font-size: 8.5pt !important;
                  font-weight: bold !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                }

                .form24-report .criteria-card.quality-card {
                  grid-column: auto !important;
                  min-height: 18px !important;
                  padding: 1.5px 2px !important;
                  border: 1px solid #000 !important;
                  border-radius: 0 !important;
                  background: #fff !important;
                  color: #000 !important;
                  break-inside: avoid !important;
                  box-sizing: border-box !important;
                }

                .form24-report .quality-card .criteria-label {
                  font-size: 7.5pt !important;
                  font-weight: bold !important;
                  color: #000 !important;
                  margin-bottom: 2px !important;
                }

                .form24-report .quality-card .criteria-value {
                  font-size: 8.5pt !important;
                  font-weight: bold !important;
                  color: #000 !important;
                  line-height: 1.25 !important;
                }

                /* READING TITLE */

                .form24-report .reading-title {
                  font-size: 9px !important;
                  margin: 4px 0 3px !important;
                  color: #000 !important;
                  font-weight: bold !important;
                }

                /* READING / DATA TABLE */

                .form24-report table:not(.summary-table) th,
                .form24-report table:not(.summary-table) td {
                  font-size: 9.5px !important;
                  font-weight: 700 !important;
                  padding: 2.5px 1px !important;
                  border: 1px solid #000 !important;
                  color: #000 !important;
                  text-align: center !important;
                  vertical-align: middle !important;
                  white-space: normal !important;
                  overflow-wrap: anywhere !important;
                  word-break: break-word !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

                .form24-report table:not(.summary-table) th {
                  font-size: 9.5px !important;
                  font-weight: 900 !important;
                }

                .form24-report table:not(.summary-table) tbody td {
                  font-size: 9.5px !important;
                  font-weight: 700 !important;
                }

                .form24-report thead {
                  display: table-header-group;
                }

                .form24-report tr {
                  page-break-inside: avoid;
                  break-inside: avoid;
                }

                .form24-report table {
                  page-break-inside: auto;
                  break-inside: auto;
                }

                /* SUMMARY TABLE */

                .form24-report .summary-table td {
                  font-size: 9px !important;
                  padding: 4px 2px !important;
                  font-weight: bold !important;
                }

                .form24-report .summary-table td strong {
                  font-size: 9px !important;
                  font-weight: bold !important;
                  line-height: 1.15 !important;
                }

                .form24-report .summary-table .summary-value {
                  font-size: 10px !important;
                  font-weight: bold !important;
                  line-height: 1.2 !important;
                }

                /* ==========================================
                  INSPECTION BLOCK BORDER - PRINT
                  ALLOW NATURAL PAGE FLOW
                  ========================================== */

                .form24-report .inspection-block {
                  position: relative !important;
                  width: 100% !important;
                  max-width: 100% !important;
                  padding: 6px !important;
                  margin: 0 0 7px 0 !important;
                  box-sizing: border-box !important;

                  border: 1.5px solid #000 !important;

                  break-inside: auto !important;
                  page-break-inside: auto !important;

                  overflow: visible !important;
                }

                .form24-report .decision-section {
                  page-break-inside: avoid;
                  break-inside: avoid;
                }

                /* FORCE BLACK TEXT IN PRINT */

                .form24-report .criteria-card,
                .form24-report .criteria-label,
                .form24-report .criteria-value {
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }

              }

            </style>

            <div class="form-section form24-report">

              <!-- FORM TITLE -->

              <h2>
                ${formatValue(formCode)} -
                ${formatValue('Finished Bag Checking Report')}
              </h2>

              <!-- DATE -->

              <p class="form24-date">
                Date: ${formatValue(reportDate)}
              </p>

              <p style="
                text-align: center;
                font-size: 10px;
                font-weight: bold;
                margin-bottom: 12px;
              ">
                Pass / Fail decision should be made by the SQC Head for each inspection
              </p>

              <!-- SHIFT-WISE REPORT -->

              ${Object.entries(shiftGroups)
                .map(([shiftId, shiftRecords]) => {

                  return `
                    <div class="shift-section">

                      <h3 class="shift-heading">
                        Shift: ${formatValue(
                          String(shiftId).replace(/\s*\([^)]*\)/g, '')
                        )}
                      </h3>

                      ${shiftRecords.map(item => {

                        const readingRows =
                          Array.isArray(item.readingRows)
                            ? item.readingRows
                            : [];

                        const formData =
                          item.formData || {};

                        const summary =
                          item.summaryMetrics || {};

                        return `
                          <div class="inspection-block">

                            <!-- CRITERIA -->

                            <div class="criteria-grid">

                              ${criteriaColumns
                                .filter(column => {

                                  if (column.key === 'quality') {
                                    return true;
                                  }

                                  return (
                                    formData[column.key] !== '' &&
                                    formData[column.key] !== null &&
                                    formData[column.key] !== undefined
                                  );
                                })
                                .map(column => {

                                  const criteriaValue =
                                    column.key === 'quality'
                                      ? '94 X 57 CM - 46 X50 / DM 580 GM/BAG'
                                      : formData[column.key];

                                  return `
                                    <div class="criteria-card ${
                                      column.key === 'quality'
                                        ? 'quality-card'
                                        : ''
                                    }">

                                      <div class="criteria-label">
                                        ${formatValue(column.label)}
                                      </div>

                                      <div class="criteria-value">
                                        ${formatValue(criteriaValue)}
                                      </div>

                                    </div>
                                  `;
                                })
                                .join('')}

                            </div>

                            <!-- READING TABLE -->

                            <table>

                              <thead>
                                <tr>
                                  ${readingColumns.map(column => `
                                    <th>
                                      ${formatValue(column.label)}
                                    </th>
                                  `).join('')}
                                </tr>
                              </thead>

                              <tbody>

                                ${readingRows.map((row: any) => `
                                  <tr>
                                    ${readingColumns.map(column => `
                                      <td>
                                        ${formatValue(
                                          row?.[column.key] ?? ''
                                        )}
                                      </td>
                                    `).join('')}
                                  </tr>
                                `).join('')}

                              </tbody>

                            </table>

                            <!-- SUMMARY -->

                            <div class="section-heading">
                              Summary
                            </div>

                            <table class="summary-table">

                              <tbody>

                                ${Array.from(
                                  {
                                    length: Math.ceil(summaryColumns.length / 5)
                                  },
                                  (_, rowIndex) => {

                                    const rowColumns =
                                      summaryColumns.slice(
                                        rowIndex * 5,
                                        rowIndex * 5 + 5
                                      );

                                    return `
                                      <tr>

                                        ${rowColumns.map(column => {

                                          const value =
                                            column.key === 'result'
                                              ? item.result
                                              : summary[column.key];

                                          return `
                                            <td>

                                              <strong>
                                                ${formatValue(column.label)}
                                              </strong>

                                              <span class="summary-value">
                                                ${formatValue(value)}
                                              </span>

                                            </td>
                                          `;
                                        }).join('')}

                                        ${Array.from(
                                          {
                                            length: 5 - rowColumns.length
                                          },
                                          () => '<td></td>'
                                        ).join('')}

                                      </tr>
                                    `;
                                  }
                                ).join('')}

                              </tbody>

                            </table>

                            <!-- REMARKS -->

                            ${
                              (item.remarks?.trim() || item.correctionRemarks?.trim())
                                ? `
                                  <table style="margin-top: 8px;">
                                    <tbody>

                                      ${
                                        item.remarks?.trim()
                                          ? `
                                            <tr>
                                              <td style="text-align: left;">
                                                <strong>Remarks:</strong>
                                                ${formatValue(item.remarks)}
                                              </td>
                                            </tr>
                                          `
                                          : ''
                                      }

                                      ${
                                        item.correctionRemarks?.trim()
                                          ? `
                                            <tr>
                                              <td style="text-align: left;">
                                                <strong>Correction Remarks:</strong>
                                                ${formatValue(item.correctionRemarks)}
                                              </td>
                                            </tr>
                                          `
                                          : ''
                                      }

                                    </tbody>
                                  </table>
                                `
                                : ''
                            }

                          </div>
                        `;

                      }).join('')}

                    </div>
                  `;

                }).join('')}

            </div>
          `;
        }
        // FORM-25: SHIFT-WISE REPORT
        if (formCode === 'FORM-25') {

          const firstRecord = records[0];
          const reportDate = firstRecord?.inspectionDate || '';

          const formatValue = (value: any) => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return '-';
            }

            return escapeHtml(value);
          };

          const toNumber = (value: any): number => {
            if (
              value === null ||
              value === undefined ||
              value === ''
            ) {
              return NaN;
            }

            const number = Number(value);

            return Number.isFinite(number) ? number : NaN;
          };

          // ==========================================
          // CALCULATE AVERAGE
          // ==========================================

          const calculateAverage = (
            values: any[],
            decimals = 2
          ) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (!validValues.length) return '-';

            return (
              validValues.reduce((sum, value) => sum + value, 0) /
              validValues.length
            ).toFixed(decimals);
          };

          // ==========================================
          // CALCULATE TOTAL
          // ==========================================

          const calculateTotal = (
            values: any[],
            decimals = 2
          ) => {
            const validValues = values
              .map(toNumber)
              .filter(value => Number.isFinite(value));

            if (!validValues.length) return '-';

            return validValues
              .reduce((sum, value) => sum + value, 0)
              .toFixed(decimals);
          };

          // ==========================================
          // CALCULATE CONVERTED HY/LT %
          // STANDARD MOISTURE GROUP
          // ==========================================

          const calculateConvertedHYLT = (
            moistureRecords: typeof records
          ) => {

            // c = Sum of (Standard Net Weight × Total Bales) / 1000

            const c = moistureRecords.reduce(
              (sum, item) => {

                const standardNetWeight = toNumber(
                  item.formData?.standardNetWeight
                );

                const totalBales = toNumber(
                  item.formData?.totalNoOfBales
                );

                if (
                  !Number.isFinite(standardNetWeight) ||
                  !Number.isFinite(totalBales)
                ) {
                  return sum;
                }

                const a = (standardNetWeight * totalBales) / 1000;

                return sum + a;
              },
              0
            );

            // b = Total Production Weight (MT)

            const b = moistureRecords.reduce(
              (sum, item) => {

                const productionWeight = toNumber(
                  item.summaryMetrics?.totalProductionWt
                );

                if (!Number.isFinite(productionWeight)) {
                  return sum;
                }

                return sum + productionWeight;
              },
              0
            );

            // Avoid division by zero

            if (c === 0) {
              return '-';
            }

            // d = ((b - c) / c) × 100

            const d = ((b - c) / c) * 100;

            if (!Number.isFinite(d)) {
              return '-';
            }

            return d.toFixed(2);
          };

          // ==========================================
          // GROUP RECORDS BY SHIFT
          // ==========================================

          const shiftGroups = records.reduce((acc, item) => {

            const shiftId = item.shiftId || 'Unassigned';

            if (!acc[shiftId]) {
              acc[shiftId] = [];
            }

            acc[shiftId].push(item);

            return acc;

          }, {} as Record<string, typeof records>);

          // ==========================================
          // REPORT TITLE
          // ==========================================

          const displayFormTitle = formTitle
            .replace(/^Press\s*[–-]\s*/i, '')
            .trim();

          return `
            
        <style>
          /* ==========================================
            FORM-25 REPORT
            A4 LANDSCAPE PRINT
            COMPACT LAYOUT FOR 7+ DATA ROWS
            ========================================== */

          .form25-report {
            width: 100%;
            box-sizing: border-box;
            font-family: Arial, Helvetica, sans-serif;
            color: #000;
          }

          /* REPORT TITLE */

          .form25-report h2 {
            text-align: center;
            font-size: 20px;
            font-weight: 900;
            margin: 0 0 5px;
            color: #000;
          }

          /* DATE */

          .form25-report .form25-date {
            text-align: center;
            font-size: 15px;
            font-weight: 900;
            margin: 0 0 7px;
            color: #000;
          }

          /* SHIFT SECTION */

          .form25-report .shift-section {
            width: 100%;
            margin-bottom: 10px;
          }

          /* SHIFT HEADING */

          .form25-report .shift-heading {
            font-size: 16px;
            font-weight: 900;
            margin: 7px 0 5px;
            color: #000;
          }

          /* STANDARD MOISTURE SECTION */

          .form25-report .moisture-section {
            width: 100%;
            margin-bottom: 8px;
          }

          .form25-report .moisture-heading {
            font-size: 14px;
            font-weight: 900;
            margin: 5px 0 4px;
            padding: 4px 7px;
            background: #FFF1EE;
            border: 1.5px solid #000;
            color: #000;
          }

          /* TABLE */

          .form25-report table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            font-size: 12px;
            border: 1.5px solid #000;
            border-right: 2px solid #000;
            overflow: visible;
          }

          .form25-report thead {
            display: table-header-group;
          }

          .form25-report tr {
            page-break-inside: avoid;
            break-inside: avoid;
          }

          /* TABLE CELLS */

          .form25-report th,
          .form25-report td {
            border: 1.5px solid #000;
            padding: 5px 4px;
            text-align: center;
            vertical-align: middle;
            box-sizing: border-box;
            color: #000;
            line-height: 1.2;
          }

          /* LAST COLUMN RIGHT BORDER */

          .form25-report th:last-child,
          .form25-report td:last-child {
            border-right: 2px solid #000 !important;
          }

          /* TABLE HEADER */

          .form25-report th {
            font-size: 12px;
            font-weight: 900;
            background: #eaeaea;
            white-space: normal;
            overflow-wrap: anywhere;
            word-break: normal;
            line-height: 1.2;
          }

          /* TABLE DATA */

          .form25-report td {
            font-size: 12px;
            font-weight: 800;
            white-space: normal;
            overflow-wrap: anywhere;
            word-break: normal;
            line-height: 1.2;
          }

          /* QUALITY COLUMN */

          .form25-report th:first-child,
          .form25-report td:first-child {
            width: 24%;
            text-align: left;
            font-weight: 900;
            padding-left: 7px;
          }

          /* AVERAGE ROW */

          .form25-report .average-row {
            background: #eaeaea;
            border-top: 2px solid #000;
          }

          .form25-report .average-row td {
            font-size: 12px;
            font-weight: 900;
            color: #000;
          }

          .form25-report .average-label {
            text-align: left !important;
            font-weight: 900;
          }

          /* RESULT SUMMARY */

          .form25-report .total {
            text-align: right;
            font-size: 13px;
            font-weight: 900;
            margin: 5px 0 0;
            color: #000;
          }

          /* ==========================================
            PRINT SETTINGS
            ========================================== */

          @media print {

            @page {
              size: A4 landscape;
              margin: 6mm;
            }

            .form25-report {
              width: 100% !important;
              margin: 0 !important;
              padding: 0 !important;
              font-family: Arial, Helvetica, sans-serif !important;
              color: #000 !important;
              box-sizing: border-box !important;
            }

            /* TITLE */

            .form25-report h2 {
              font-size: 18px !important;
              font-weight: 900 !important;
              margin: 0 0 4px !important;
              color: #000 !important;
            }

            /* DATE */

            .form25-report .form25-date {
              font-size: 13px !important;
              font-weight: 900 !important;
              margin: 0 0 6px !important;
            }

            /* SHIFT */

            .form25-report .shift-heading {
              font-size: 14px !important;
              font-weight: 900 !important;
              margin: 5px 0 4px !important;
              page-break-after: avoid !important;
              break-after: avoid !important;
            }

            .form25-report .shift-section {
              margin-bottom: 7px !important;
            }

            /* STANDARD MOISTURE */

            .form25-report .moisture-section {
              margin-bottom: 6px !important;
              page-break-inside: auto !important;
              break-inside: auto !important;
            }

            .form25-report .moisture-heading {
              font-size: 12px !important;
              font-weight: 900 !important;
              margin: 4px 0 3px !important;
              padding: 4px 6px !important;
              background: #FFF1EE !important;
              border: 1.5px solid #000 !important;
              color: #000 !important;
              page-break-after: avoid !important;
              break-after: avoid !important;
            }

            /* TABLE */

            .form25-report table {
              width: 100% !important;
              table-layout: fixed !important;
              border-collapse: collapse !important;
              font-size: 11px !important;
              border: 1.5px solid #000 !important;
              border-right: 2px solid #000 !important;
              overflow: visible !important;
              page-break-inside: auto !important;
              break-inside: auto !important;
            }

            /* CELLS */

            .form25-report th,
            .form25-report td {
              border: 1.5px solid #000 !important;
              padding: 4px 3px !important;
              color: #000 !important;
              vertical-align: middle !important;
              line-height: 1.15 !important;
              box-sizing: border-box !important;
            }

            /* LAST COLUMN RIGHT BORDER IN PRINT */

            .form25-report th:last-child,
            .form25-report td:last-child {
              border-right: 2px solid #000 !important;
            }

            /* HEADER */

            .form25-report th {
              font-size: 11px !important;
              font-weight: 900 !important;
              background: #eaeaea !important;
              white-space: normal !important;
              overflow-wrap: anywhere !important;
              word-break: normal !important;
              line-height: 1.15 !important;
            }

            /* DATA */

            .form25-report td {
              font-size: 11px !important;
              font-weight: 800 !important;
              white-space: normal !important;
              overflow-wrap: anywhere !important;
              word-break: normal !important;
              line-height: 1.15 !important;
            }

            /* QUALITY */

            .form25-report th:first-child,
            .form25-report td:first-child {
              width: 24% !important;
              text-align: left !important;
              font-weight: 900 !important;
              padding-left: 6px !important;
            }

            /* AVERAGE */

            .form25-report .average-row,
            .form25-report .average-row td {
              font-size: 11px !important;
              font-weight: 900 !important;
              background: #eaeaea !important;
              border-top: 2px solid #000 !important;
              color: #000 !important;
            }

            .form25-report .average-label {
              text-align: left !important;
              font-weight: 900 !important;
            }

            /* TOTAL */

            .form25-report .total {
              font-size: 12px !important;
              font-weight: 900 !important;
              margin-top: 4px !important;
            }

            /* KEEP TABLE HEADER WITH TABLE */

            .form25-report thead {
              display: table-header-group !important;
            }

            /* KEEP INDIVIDUAL ROWS TOGETHER */

            .form25-report tr {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }

            /* BLACK TEXT AND PRINT COLORS */

            .form25-report,
            .form25-report * {
              color: #000 !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }

          }
        </style>

            <div class="form-section form25-report">

              <!-- REPORT TITLE -->

              <h2>
                ${escapeHtml(formCode)} -
                ${escapeHtml(displayFormTitle)}
              </h2>

              <!-- DATE -->

              <p class="form25-date">
                Date: ${formatValue(reportDate)}
              </p>

              <!-- ======================================
                  SHIFT-WISE GROUPING
                  ====================================== -->

              ${
                Object.entries(shiftGroups)
                  .map(([shiftId, shiftRecords]) => {

                    // ==================================
                    // GROUP RECORDS BY STANDARD MOISTURE
                    // ==================================

                    const moistureGroups = shiftRecords.reduce(
                      (acc, item) => {

                        const moistureValue =
                          item.formData?.standardMoisture;

                        const moistureKey =
                          moistureValue === null ||
                          moistureValue === undefined ||
                          moistureValue === ''
                            ? 'Unassigned'
                            : String(moistureValue);

                        if (!acc[moistureKey]) {
                          acc[moistureKey] = [];
                        }

                        acc[moistureKey].push(item);

                        return acc;

                      },
                      {} as Record<string, typeof records>
                    );

                    // ==================================
                    // GENERATE STANDARD MOISTURE TABLES
                    // ==================================

                    const moistureSections = Object.entries(moistureGroups)
                      .map(([moistureValue, moistureRecords]) => {

                        // ==================================
                        // INDIVIDUAL DATA ROWS
                        // ==================================

                        const dataRows = moistureRecords
                          .map(item => {

                            const reading = item.readingRows?.[0] || {};
                            const summary = item.summaryMetrics || {};
                            const form = item.formData || {};

                            return `
                              <tr>

                                <td>
                                  ${formatValue(
                                    String(item.qualityName || '').replace(/^\d+\s*-\s*/, '')
                                  )}
                                </td>

                                <td>
                                  ${formatValue(form.standardNetWeight)}
                                </td>

                                <td>
                                  ${formatValue(form.totalNoOfBales)}
                                </td>

                                <td>
                                  ${formatValue(reading.avgObservedGrossWt)}
                                </td>

                                <td>
                                  ${formatValue(summary.avgNetWt)}
                                </td>

                                <td>
                                  ${formatValue(reading.avgMoisture)}
                                </td>

                                <td>
                                  ${formatValue(summary.avgConvertedNetWt)}
                                </td>

                                <td>
                                  ${formatValue(summary.avgConvertedHYLT)}
                                </td>

                                <td>
                                  ${formatValue(summary.totalProductionWt)}
                                </td>

                                <td>
                                  ${formatValue(summary.lossGainWt)}
                                </td>

                              </tr>
                            `;

                          }).join('');

                        // ==================================
                        // STANDARD MOISTURE GROUP SUMMARY
                        // ==================================

                        const averageRow =
                          moistureRecords.length > 1 ? `

                            <tr class="average-row">

                              <td class="average-label">
                                (Standard Moisture: ${formatValue(moistureValue)}) Total
                              </td>

                              <!-- AVG STANDARD NET WEIGHT -->

                              <td>
                              </td>

                              <!-- TOTAL BALES: SUM -->

                              <td>
                                ${calculateTotal(
                                  moistureRecords.map(item =>
                                    item.formData?.totalNoOfBales
                                  ), 0
                                )}
                              </td>

                              <!-- AVG GROSS WEIGHT -->

                              <td>
                              </td>

                              <!-- AVG NET WEIGHT -->

                              <td>
                              </td>

                              <!-- AVG MOISTURE -->

                              <td>
                              </td>

                              <!-- AVG CONVERTED NET WEIGHT -->

                              <td>
                              </td>

                              <!-- CALCULATED CONVERTED HY/LT -->

                              <td>
                                ${calculateConvertedHYLT(
                                  moistureRecords
                                )}
                              </td>

                              <!-- TOTAL PRODUCTION: SUM -->

                              <td>
                                ${calculateTotal(
                                  moistureRecords.map(item =>
                                    item.summaryMetrics?.totalProductionWt
                                  )
                                )}
                              </td>

                              <!-- LOSS / GAIN TOTAL -->

                              <td>
                                ${calculateTotal(
                                  moistureRecords.map(item =>
                                    item.summaryMetrics?.lossGainWt
                                  )
                                )}
                              </td>

                            </tr>

                          ` : '';

                        // ==================================
                        // MOISTURE SECTION OUTPUT
                        // ==================================

                        return `

                          <div class="moisture-section">

                            <table>

                              <thead>
                                <tr>

                                  <th>Quality</th>

                                  <th>Std. Net Wt (Kg)</th>

                                  <th>Total No. of Bales</th>

                                  <th>Avg. Gross Wt (Kg)</th>

                                  <th>Avg. Net Wt (Kg)</th>

                                  <th>Avg. Moisture (%)</th>

                                  <th>Avg. Converted Net Wt (Kg)</th>

                                  <th>Avg. Converted HY/LT (%)</th>

                                  <th>Total Production Wt (MT)</th>

                                  <th>Loss / Gain Wt (Kg)</th>

                                </tr>
                              </thead>

                              <tbody>

                                ${dataRows}

                                ${averageRow}

                              </tbody>

                            </table>

                          </div>

                        `;

                      }).join('');

                    // ==================================
                    // SHIFT TOTAL BALES
                    // ==================================

                    const totalBales = shiftRecords.reduce(
                      (sum, item) =>
                        sum +
                        (
                          toNumber(
                            item.formData?.totalNoOfBales
                          ) || 0
                        ),
                      0
                    );

                    // ==================================
                    // SHIFT SECTION OUTPUT
                    // ==================================

                    return `

                      <div class="shift-section">

                        <h3 class="shift-heading">
                          Shift: ${formatValue(shiftId)}
                        </h3>

                        ${moistureSections}

                      </div>

                    `;

                  }).join('')
              }

            </div>

          `;
        }

        // ==========================================
        // OTHER FORMS: EXISTING REPORT STRUCTURE
        // ==========================================

        return `
          <div class="form-section">

            <h2 style="text-align: center;">
              ${escapeHtml(formCode)} - ${escapeHtml(formTitle)}
            </h2>

            <p class="total" style="text-align: center;">
              Total Records: ${records.length}
            </p>

          </div>
        `;
      })
      .join('');

    // ==========================================
    // COMMON PRINT HEADER
    // ==========================================

    
printWindow.document.open();

printWindow.document.write(`
  <!DOCTYPE html>
  <html>
    <head>
      <title>Bally Jute SQC Report</title>

      <meta charset="UTF-8" />

      <style>

        * {
          box-sizing: border-box;
        }

        html,
        body {
          width: 100%;
          margin: 0;
          padding: 0;
          font-family: Arial, sans-serif;
          color: #333;
        }

        body {
          padding: 20px;
        }

        h1 {
          text-align: center;
          color: #393334;
          margin-bottom: 10px;
        }

        .summary {
          text-align: center;
          margin-bottom: 25px;
          font-size: 12px;
        }

        .form-section {
          width: 100%;
          margin-bottom: 30px;
          overflow: visible;
        }

        h2 {
          background: #FFF1EE;
          color: #D95F68;
          padding: 10px;
          font-size: 14px;
          border: 1px solid #F4C4C5;
          margin-bottom: 12px;
        }

        .shift-section {
          width: 100%;
          margin-bottom: 25px;
          overflow: visible;
        }

        .shift-heading {
          background: #FCE7E6;
          color: #393334;
          padding: 9px;
          font-size: 13px;
          border-left: 4px solid #D95F68;
          margin-top: 15px;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          table-layout: auto;
          font-size: 10px;
          margin-bottom: 10px;
        }

        th,
        td {
          border: 1px solid #ccc;
          padding: 7px;
          text-align: center;
          vertical-align: middle;
        }

        th {
          background: #FCE7E6;
          color: #393334;
          white-space: nowrap;
        }

        td {
          overflow-wrap: anywhere;
        }

        .total {
          text-align: right;
          font-weight: bold;
          font-size: 11px;
        }

        /* A4 LANDSCAPE */

        @page {
          size: A4 landscape;
          margin: 10mm;
        }

        @media print {

          html,
          body {
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;

            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          /*
            FIRST FORM:
            Starts naturally on page 1.

            SUBSEQUENT FORMS:
            Start on a new page.

            LONG FORMS:
            Can continue onto following pages.
          */

          .form-section {
            break-before: auto !important;
            page-break-before: auto !important;

            break-inside: auto !important;
            page-break-inside: auto !important;

            overflow: visible !important;
            margin-bottom: 30px !important;
          }

          /*
            Force a new page only for subsequent
            form sections, not the first form.
          */

          .form-section ~ .form-section {
            break-before: page !important;
            page-break-before: always !important;
          }

          /*
            Keep form headings with their content.
          */

          h2,
          .shift-heading {
            break-after: avoid !important;
            page-break-after: avoid !important;
          }

          /*
            Shift sections can continue across pages.
          */

          .shift-section {
            width: 100% !important;

            break-before: auto !important;
            page-break-before: auto !important;

            break-inside: auto !important;
            page-break-inside: auto !important;

            overflow: visible !important;
          }

          /*
            Repeat table headers on every page.
          */

          thead {
            display: table-header-group !important;
          }

          tbody {
            display: table-row-group !important;
          }

          tfoot {
            display: table-footer-group !important;
          }

          /*
            Allow tables to continue across pages.
          */

          table {
            width: 100% !important;

            break-before: auto !important;
            page-break-before: auto !important;

            break-inside: auto !important;
            page-break-inside: auto !important;
          }

          /*
            Prevent individual rows from splitting.
          */

          tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          th,
          td {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          /*
            Keep total rows together with content.
          */

          .total {
            break-before: avoid !important;
            page-break-before: avoid !important;
          }

        }

      </style>
    </head>

    <body>

      <!-- COMMON HEADER FOR ALL FORMS -->

      <h1>Bally Jute S.Q.C. Report</h1>

      <!-- FORM-WISE TITLE AND REPORT BODY -->

      ${formSections}

    </body>
  </html>
`);

printWindow.document.close();

// ==========================================
// PRINT AFTER POPUP DOCUMENT IS FULLY READY
// ==========================================

let printStarted = false;

const openPrintDialog = async () => {

  if (printStarted || printWindow.closed) {
    return;
  }

  printStarted = true;

  try {

    // Wait until fonts are ready
    if (printWindow.document.fonts?.ready) {
      await printWindow.document.fonts.ready;
    }

    // Wait for browser layout and rendering
    await new Promise<void>(resolve => {

      printWindow.requestAnimationFrame(() => {

        printWindow.requestAnimationFrame(() => {
          resolve();
        });

      });

    });

    if (printWindow.closed) {
      return;
    }

    // Focus the print popup
    printWindow.focus();

    // Close popup after print dialog finishes
    printWindow.onafterprint = () => {

      if (!printWindow.closed) {
        printWindow.close();
      }

    };

    // Open print dialog
    printWindow.print();

  } catch (error) {

    console.error('Report printing failed:', error);

    printStarted = false;

  }

};

// Wait until popup document is completely loaded
if (printWindow.document.readyState === 'complete') {

  void openPrintDialog();

} else {

  printWindow.addEventListener(
    'load',
    () => {
      void openPrintDialog();
    },
    { once: true }
  );

}

  };

  const handleExportCSV = () => {
    const headers = [
      'Inspection No',
      'Date',
      'Form Code',
      'Form Title',
      'Department',
      'Inspector',
      'Quality',
      'Status',
      'Result',
    ];
    const rows = filtered.map(i => [
      i.inspectionNo,
      i.inspectionDate,
      i.formCode,
      `"${i.formTitle.replace(/"/g, '""')}"`,
      `"${i.departmentName}"`,
      `"${i.inspectorName}"`,
      `"${i.qualityName}"`,
      i.status,
      i.result,
    ]);

    const csv =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const link = document.createElement('a');
    link.href = encodeURI(csv);
    link.download = `Bally_Jute_SQC_Report_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-[#FFFFFF] rounded-xl p-4 border border-[#F5D0CB] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#393334] flex items-center gap-2">
            <FileSpreadsheet size={18} className="text-[#EA5551]" />
            <span>SQC Department Quality &amp; Statistical Reports</span>
          </h2>
          <p className="text-xs text-[#806B68] mt-0.5">
            Statistical aggregation of floor inspections, count variations, moisture, and bag specs
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handlePrint}
            className="px-3 py-1.5 border border-gray-400 bg-gray-200 hover:bg-gray-300 text-black text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer size={14} />
            <span>Print From Report</span>
          </button>
          <button
            onClick={handleSummeryPrint}
            className="px-3 py-1.5 border border-gray-400 bg-gray-200 hover:bg-gray-300 text-black text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer size={14} />
            <span>Print Summery Report</span>
          </button>
        </div>
      </div>

      {/* Filter Parameters */}
      <div className="bg-[#FFFFFF] rounded-xl p-3.5 border border-[#F5D0CB] shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        {/* <div>
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">From Date</label>
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334] tabular-nums"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">To Date</label>
          <input
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334] tabular-nums"
          />
        </div> */}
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

        {/* <div>
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">Department</label>
          <select
            value={selectedDept}
            onChange={e => setSelectedDept(e.target.value)}
            aria-label="Filter by Department"
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Departments</option>
            {departments.map(d => (
              <option key={d.id} value={d.name}>
                {d.name}
              </option>
            ))}
          </select>
        </div> */}

       {/*  <div>
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">Quality</label>
          <select
            value={selectedQuality}
            onChange={e => setSelectedQuality(e.target.value)}
            aria-label="Filter by Quality"
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Qualities</option>
            {qualities.map(q => (
              <option key={q.id} value={q.id}>
                {q.code} - {q.name}
              </option>
            ))}
          </select>
        </div> */}

        <div>
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">Form Format</label>
          <select
            value={selectedForm}
            onChange={e => setSelectedForm(e.target.value)}
            aria-label="Filter by Form Format"
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Authorized Forms</option>
            {Object.values(FORM_REGISTRY)
              .filter(f => isAdmin || canAccessModule('APPROVALS') || canAccessForm(f.code))
              .map(f => (
                <option key={f.code} value={f.code}>
                  {f.code}: {f.title.split('–')[1]?.trim() || f.title}
                </option>
              ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#EA5551] mb-1">Shift</label>
          <select
            value={selectedShift}
            onChange={e => setSelectedShift(e.target.value)}
            aria-label="Filter by Form Format"
            className="w-full bg-[#FFFFFF] border border-[#F5D0CB] rounded px-2 py-1.5 text-xs text-[#393334]"
          >
            <option value="ALL">All Shift</option>
            <option key='Shift-A' value='Shift-A'>Shift-A</option>
            <option key='Shift-B' value='Shift-B'>Shift-B</option>
            '<option key='Shift-C' value='Shift-C'>Shift-C</option>
          </select>
        </div>
      </div>

      {/* Aggregate KPI Summary for Report */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-[#FFFFFF] p-4 rounded-xl border border-[#F5D0CB]">
          <span className="text-xs text-[#806B68] font-semibold uppercase">Total Inspections</span>
          <p className="text-2xl font-bold text-[#393334] mt-1 font-mono tabular-nums">{total}</p>
        </div>
        <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200">
          <span className="text-xs text-emerald-800 font-semibold uppercase">
            Pass Compliance Rate
          </span>
          <p className="text-2xl font-bold text-emerald-900 mt-1 font-mono tabular-nums">
            {passRate}%
          </p>
          <span className="text-[10px] text-emerald-700 tabular-nums">{passed} Passed</span>
        </div>
        <div className="bg-[#FFFFFF] p-4 rounded-xl border border-[#F5D0CB]">
          <span className="text-xs text-[#EA5551] font-semibold uppercase">Borderline Warnings</span>
          <p className="text-2xl font-bold text-[#EA5551] mt-1 font-mono tabular-nums">{warned}</p>
          <span className="text-[10px] text-[#EA5551]">Near Tolerance Limit</span>
        </div>
        <div className="bg-rose-50/80 p-4 rounded-xl border border-rose-200">
          <span className="text-xs text-[#EA5551] font-semibold uppercase">
            Out of Standard Fails
          </span>
          <p className="text-2xl font-bold text-[#EA5551] mt-1 font-mono tabular-nums">{failed}</p>
          <span className="text-[10px] text-[#EA5551]">Defect Occurrences</span>
        </div>
      </div>

      {/* Report Data Table */}
      <div className="bg-[#FFFFFF] rounded-xl border border-[#F5D0CB] shadow-xs overflow-hidden">
        <div className="p-3.5 bg-[#FFF1EE] border-b border-[#F5D0CB] flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-xs font-bold text-[#EA5551] uppercase tracking-wider">
            Report Data Rows ({filtered.length})
          </h3>
          <span className="text-[11px] text-[#806B68] font-mono">
            Bally Jute S.Q.C. Internal Audit Copy
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-[#FFF1EE] border-b border-[#F5D0CB] text-[#EA5551] font-semibold">
                <th className="py-2.5 px-3">Inspection #</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Form Description</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Quality</th>
                <th className="py-2.5 px-3">Shift</th>
                <th className="py-2.5 px-3">Inspector</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#FDE8E4]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-[#806B68]">
                    No inspection records found for the selected filter criteria.
                  </td>
                </tr>
              ) : (
                filtered.map(item => (
                  <tr key={item.id} className="hover:bg-[#FFEAE6] transition-colors">
                    <td className="py-2.5 px-3 font-mono font-bold text-[#EA5551] tabular-nums">
                      {item.inspectionNo}
                    </td>
                    <td className="py-2.5 px-3 text-[#393334] tabular-nums">
                      {item.inspectionDate}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono text-[#EA5551] font-bold mr-1 tabular-nums">
                        {item.formCode}
                      </span>
                      <span className="text-[#393334] font-medium">
                        {item.formTitle.split('–')[1]?.trim() || item.formTitle}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-[#393334]">{item.departmentName}</td>
                    <td className="py-2.5 px-3 text-[#393334]">{item.qualityName}</td>
                    <td className="py-2.5 px-3 text-[#393334]">{item.shiftName.split(' ')[0]}</td>
                    <td className="py-2.5 px-3 text-[#393334]">{item.inspectorName}</td>
                    <td className="py-2.5 px-3">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="py-2.5 px-3">
                      <ResultBadge result={item.result} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
