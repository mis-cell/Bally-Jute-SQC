import React, { useState } from 'react';
import { FileSpreadsheet, Download, Printer } from 'lucide-react';
import { dataService } from '../services/dataService';
import { FORM_REGISTRY } from '../constants/formsRegistry';
import { ResultBadge, StatusBadge } from '../components/common/Badges';
import { useRealtimeData } from '../hooks/useRealtimeSync';
import { useAuth } from '../context/AuthContext';

export const ReportsPage: React.FC = () => {
  const { isAdmin, canAccessModule, canAccessForm, canViewRecord } = useAuth();
  const [selectedDept, setSelectedDept] = useState('ALL');
  const [selectedQuality, setSelectedQuality] = useState('ALL');
  const [selectedForm, setSelectedForm] = useState('ALL');
  
  const [endDate, setEndDate] = useState(new Date().toISOString().split('T')[0]);
  const [startDate, setStartDate] = useState(() => {const date = new Date();date.setDate(date.getDate() - 1);return date.toISOString().split('T')[0];});

  const rawInspections = useRealtimeData(() => dataService.getInspections());
  const inspections = rawInspections.filter(item => canViewRecord(item));
  const departments = useRealtimeData(() => dataService.getDepartments());
  const qualities = useRealtimeData(() => dataService.getQualities());

  const filtered = inspections.filter(item => {
    const matchDept = selectedDept === 'ALL' || item.departmentName === selectedDept;
    const matchQual = selectedQuality === 'ALL' || item.qualityId === selectedQuality;
    const matchForm = selectedForm === 'ALL' || item.formCode === selectedForm;
    const matchDate =
      (!startDate || item.inspectionDate >= startDate) &&
      (!endDate || item.inspectionDate <= endDate);
    return matchDept && matchQual && matchForm && matchDate;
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
  };

  

  
const handlePrint = () => {
  console.log(filtered);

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

  // Generate form-wise report sections
  const formSections = Object.entries(groupedForms)
    .map(([formCode, records]) => {
      const formTitle = records[0].formTitle;

      // ==========================================
      // FORM-01: SHIFT-WISE REPORT
      // ==========================================

      if (formCode === 'FORM-01') {

        // --------------------------------------------------
        // FORM-01: Selection – Morrah Weight Checking
        // Group records by Shift
        // A4 Portrait Print Layout
        // Result column added at the right end
        // --------------------------------------------------

        // Maximum reading count across all records
        const maxReadingCount = Math.max(
          0,
          ...records.map(item => item.readingRows?.length || 0)
        );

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
            avgWeight: 'AVG Weight GM',
            maxWeight: 'Max Weight GM',
            minWeight: 'Min Weight GM',
            cvPercent: 'CV Percent %',
            targetWeight: 'Target Wt GM',
          };

          return customNames[key] || key;
        };

        // Get summary value with Gm / Kg fallback
        const getSummaryValue = (item: any, key: string) => {
          const metrics = item.summaryMetrics || {};

          switch (key) {
            case 'avgWeight':
              return metrics.avgWeightKg ?? metrics.avgWeightGm ?? '';

            case 'maxWeight':
              return metrics.maxWeightKg ?? metrics.maxWeightGm ?? '';

            case 'minWeight':
              return metrics.minWeightKg ?? metrics.minWeightGm ?? '';

            case 'cvPercent':
              return metrics.cvPercent ?? '';

            case 'targetWeight':
              return metrics.targetWeightKg ?? metrics.targetWeightGm ?? '';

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

        // Date like FORM-14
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
              font-size: 14px;
              font-weight: bold;
              margin: 0 0 6px;
            }

            /* Date like FORM-14 */
            .form01-report .form01-date {
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin: 0 0 10px;
            }

            .form01-report .criteria-heading {
              text-align: center;
              font-size: 10px;
              font-weight: bold;
              margin: 4px 0 8px;
            }

            .form01-report .shift-section {
              width: 100%;
              margin-bottom: 10px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .form01-report .shift-heading {
              font-size: 11px;
              font-weight: bold;
              margin: 6px 0;
            }

            /* Main table */
            .form01-report table {
              width: 100%;
              border-collapse: collapse;
              table-layout: auto;
              font-size: 8px;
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
              font-weight: bold;
            }

            /* Batch No column */
            .form01-report th.batch-column,
            .form01-report td.batch-column {
              width: 5%;
              min-width: 28px;
            }

            /* Selector Name column */
            .form01-report th.selector-column,
            .form01-report td.selector-column {
              width: 11%;
              min-width: 55px;
            }

            /* Quality column */
            .form01-report th.quality-column,
            .form01-report td.quality-column {
              width: 9%;
              min-width: 42px;
            }

            /* Grade column */
            .form01-report th.grade-column,
            .form01-report td.grade-column {
              width: 5%;
              min-width: 28px;
            }

            /* Summary columns */
            .form01-report th.summary-column,
            .form01-report td.summary-column {
              width: 46px;
              min-width: 46px;
              max-width: 46px;
              font-size: 7px;
              padding: 2px 1px;
              white-space: normal;
              overflow-wrap: anywhere;
              word-break: break-word;
              line-height: 1.2;
            }

            /* Morrah Weight reading columns */
            .form01-report th.reading-column,
            .form01-report td.reading-column {
              width: 26px;
              min-width: 26px;
              max-width: 26px;
              font-size: 7px;
              padding: 2px 1px;
              white-space: normal;
              overflow-wrap: anywhere;
            }

            /* Result column at the right end */
            .form01-report th.result-column,
            .form01-report td.result-column {
              width: 8%;
              min-width: 40px;
              font-size: 7px;
              font-weight: bold;
              white-space: normal;
              overflow-wrap: anywhere;
            }

            /* Total records */
            .form01-report .total {
              text-align: right;
              font-size: 9px;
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
                width: 100%;
                margin: 0;
                padding: 0;
                font-size: 8px;
              }

              .form01-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px 0 !important;
              }

              .form01-report .form01-date {
                font-size: 9px !important;
                margin: 0 0 7px 0 !important;
              }

              .form01-report .criteria-heading {
                font-size: 8px !important;
                margin: 0 0 7px 0 !important;
              }

              .form01-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
              }

              .form01-report table {
                width: 100% !important;
                table-layout: auto !important;
                border-collapse: collapse !important;
                font-size: 7px !important;
              }

              .form01-report th,
              .form01-report td {
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form01-report th.summary-column,
              .form01-report td.summary-column {
                width: 44px !important;
                min-width: 44px !important;
                max-width: 44px !important;
                font-size: 6.5px !important;
                padding: 2px 1px !important;
                line-height: 1.15 !important;
              }

              .form01-report th.reading-column,
              .form01-report td.reading-column {
                width: 25px !important;
                min-width: 25px !important;
                max-width: 25px !important;
                font-size: 6.5px !important;
                padding: 2px 1px !important;
              }

              .form01-report th.result-column,
              .form01-report td.result-column {
                width: 8% !important;
                min-width: 38px !important;
                font-size: 7px !important;
                font-weight: bold !important;
              }

              .form01-report .shift-section {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form01-report .shift-heading {
                page-break-after: avoid;
                break-after: avoid;
              }
            }
          </style>

          <div class="form-section form01-report">

            <!-- FORM TITLE -->
            <h2>
              ${formatValue(formCode)} -
              ${formatValue(displayFormTitle)}
            </h2>

            <!-- DATE: SAME STYLE AS FORM-14 -->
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

                          ${
                            maxReadingCount > 0
                              ? `
                                <th colspan="${maxReadingCount}">
                                  Morrah Weight
                                </th>
                              `
                              : ''
                          }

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

                                ${
                                  Array.from(
                                    { length: maxReadingCount },
                                    (_, index) => `
                                      <td class="reading-column">
                                        ${formatValue(
                                          item.readingRows?.[index]?.morrahWeight
                                        )}
                                      </td>
                                    `
                                  ).join('')
                                }

                                ${
                                  summaryMetricKeys
                                    .map(key => `
                                      <td class="summary-column">
                                        ${formatValue(getSummaryValue(item, key))}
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

                    <!-- TOTAL RECORDS -->
                    <p class="total">
                      Total Records: ${shiftRecords.length}
                    </p>

                  </div>
                `).join('')
            }

          </div>
        `;
      }
      // FORM-03: SHIFT-WISE REPORT
      if (formCode === 'FORM-03') {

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
            avgObservedWeightGm: 'Avg Observed Weight Gm',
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

        // Date like FORM-01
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
            /* -----------------------------------------------
              FORM-03 REPORT
              A4 PORTRAIT PRINT MODE
              ----------------------------------------------- */

            .form03-report {
              width: 100%;
              box-sizing: border-box;
              font-family: Arial, Helvetica, sans-serif;
              color: #000;
            }

            .form03-report h2 {
              text-align: center;
              font-size: 14px;
              font-weight: bold;
              margin: 0 0 6px;
            }

            .form03-report .form03-date {
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin: 0 0 10px;
            }

            .form03-report .criteria-heading {
              text-align: center;
              font-size: 10px;
              font-weight: bold;
              margin: 4px 0 8px;
            }

            .form03-report .shift-section {
              width: 100%;
              margin-bottom: 10px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .form03-report .shift-heading {
              font-size: 11px;
              font-weight: bold;
              margin: 6px 0;
            }

            .form03-report table {
              width: 100%;
              border-collapse: collapse;
              table-layout: auto;
              font-size: 8px;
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
              border: 1px solid #000;
              padding: 3px 2px;
              text-align: center;
              vertical-align: middle;
              white-space: normal;
              overflow-wrap: anywhere;
              word-break: break-word;
              box-sizing: border-box;
            }

            .form03-report th {
              font-weight: bold;
            }

            .form03-report .total {
              text-align: right;
              font-size: 9px;
              font-weight: bold;
              margin: 4px 0 0;
            }

            /* -----------------------------------------------
              PRINT SETTINGS
              ----------------------------------------------- */

            @media print {
              @page {
                size: A4 portrait;
                margin: 7mm;
              }

              .form03-report {
                width: 100%;
                margin: 0;
                padding: 0;
                font-size: 8px;
              }

              .form03-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px !important;
              }

              .form03-report .form03-date {
                font-size: 9px !important;
                margin: 0 0 7px !important;
              }

              .form03-report .criteria-heading {
                font-size: 8px !important;
                margin: 0 0 7px !important;
              }

              .form03-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
              }

              .form03-report table {
                width: 100% !important;
                table-layout: auto !important;
                border-collapse: collapse !important;
                font-size: 7px !important;
              }

              .form03-report th,
              .form03-report td {
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form03-report .shift-section {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form03-report .shift-heading {
                page-break-after: avoid;
                break-after: avoid;
              }
            }
          </style>

          <div class="form-section form03-report">

            <!-- FORM TITLE -->
            <h2>
              ${escapeHtml(formCode)} -
              ${escapeHtml(displayFormTitle)}
            </h2>

            <!-- DATE LIKE FORM-01 -->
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
                            <th rowspan="2">MR %</th>

                            ${
                              maxReadingCount > 0
                                ? `
                                  <th colspan="${maxReadingCount}">
                                    Observed Wt
                                  </th>
                                `
                                : ''
                            }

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
                                  <th>(${index + 1})</th>
                                `
                              ).join('')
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

                                    <td>
                                      ${escapeHtml(item.formData?.observedMR)}
                                    </td>

                                    ${
                                      Array.from(
                                        { length: maxReadingCount },
                                        (_, index) => `
                                          <td style="white-space: nowrap;">
                                            ${escapeHtml(
                                              item.readingRows?.[index]?.observedWeightLbs
                                            )}
                                          </td>
                                        `
                                      ).join('')
                                    }

                                    ${
                                      summaryMetricKeys.map(key => `
                                        <td>
                                          ${escapeHtml(item.summaryMetrics?.[key])}
                                        </td>
                                      `).join('')
                                    }

                                    <!-- RESULT COLUMN -->
                                    <td>
                                      ${escapeHtml(item.result)}
                                    </td>

                                  </tr>
                                `).join('');

                                // Average row only when multiple records exist
                                const averageRow = qualityRecords.length > 1
                                  ? `
                                    <tr style="
                                      font-weight: bold;
                                      background-color: #f2f2f2;
                                      border-top: 2px solid #555;
                                    ">

                                      <td
                                        colspan="${3 + maxReadingCount}"
                                        style="text-align: right;"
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

                                      <!-- Keep result column aligned -->
                                      <td></td>

                                    </tr>
                                  `
                                  : '';

                                return dataRows + averageRow;

                              }).join('')
                          }
                        </tbody>

                      </table>

                      <p class="total">
                        Total Records: ${shiftRecords.length}
                      </p>

                    </div>
                  `;
                }).join('')
            }

          </div>
        `;
      }
      if (formCode === 'FORM-05 A') {

        // --------------------------------------------------
        // FORM-05 A: Chemical / Emulsion Flow Rate Checking
        // Add Inspection Date and Criteria
        // A4 Portrait Print Layout
        // --------------------------------------------------

        // Maximum reading count across all records
        const maxReadingCount = Math.max(
          0,
          ...records.map(item => item.readingRows?.length || 0)
        );

        // Reading field labels
        const readingFieldLabels: Record<string, string> = {
          flowRateChemical: 'Flow Rate Chemical Kg',
          flowRateEmulsion: 'Flow Rate Emulsion kg',
          calApplicationEml: 'Cal Application Eml %',
          calApplicationChem: 'Cal Application Chem %',
          nozzleSizeChemical: 'Nozzle Size Chemical',
          nozzleSizeEmulsion: 'Nozzle Size Emulsion',
          remarks: 'Remarks'
        };

        // Columns to exclude from the report
        const excludedMetricKeys = [
          'production',
          'machinedeliveryrpm',
          'avgproductionkgmin'
        ];

        // Normalize metric keys for matching
        const normalizeMetricKey = (key: string) =>
          key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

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
            key !== 'sampleNo' &&
            key !== 'remarks' &&
            !excludedMetricKeys.includes(normalizedKey)
          );
        });

        // Check whether Remarks exists in reading data
        const hasRemarksColumn = records.some(item =>
          (item.readingRows || []).some(reading =>
            Object.prototype.hasOwnProperty.call(reading || {}, 'remarks')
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
            key !== 'sampleCount' &&
            !excludedMetricKeys.includes(normalizedKey)
          );
        });

        // Format metric names
        const formatMetricName = (key: string) => {
          return readingFieldLabels[key] ||
            key
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, char => char.toUpperCase());
        };

        // --------------------------------------------------
        // DATE LIKE FORM-03
        // --------------------------------------------------

        const firstRecord = records[0];

        const reportDate = firstRecord?.inspectionDate || '';

        // --------------------------------------------------
        // CRITERIA
        // SQC Head makes Pass / Fail decision
        // --------------------------------------------------

        const criteriaText =
          'Pass / Fail decision should be made by the SQC Head for each inspection.';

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

        // Remove Selection and department prefixes from title
        const displayFormTitle = formTitle
          .replace(/^Selection\s*[–-]\s*/i, '')
          .replace(/^[^-–]+?\s*[–-]\s*/, '');

        return `
          <style>
            /* -----------------------------------------------
              FORM-05 A REPORT
              A4 PORTRAIT PRINT MODE
              ----------------------------------------------- */

            .form-05a-report {
              width: 100%;
              box-sizing: border-box;
              font-family: Arial, Helvetica, sans-serif;
              color: #000;
            }

            .form-05a-report h2 {
              text-align: center;
              font-size: 14px;
              font-weight: bold;
              margin: 0 0 6px;
            }

            .form-05a-report .form-05a-date {
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin: 0 0 8px;
            }

            .form-05a-report .criteria-heading {
              text-align: center;
              font-size: 10px;
              font-weight: bold;
              margin: 4px 0 10px;
              line-height: 1.5;
            }

            .form-05a-report .shift-section {
              width: 100%;
              margin-bottom: 10px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .form-05a-report .shift-heading {
              font-size: 11px;
              font-weight: bold;
              margin: 6px 0;
            }

            .form-05a-report table {
              width: 100%;
              max-width: 100%;
              table-layout: fixed;
              border-collapse: collapse;
              border-spacing: 0;
              font-size: 9px;
            }

            .form-05a-report thead {
              display: table-header-group;
            }

            .form-05a-report tr {
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .form-05a-report th,
            .form-05a-report td {
              border: 1px solid #000;
              padding: 3px 2px;
              text-align: center;
              vertical-align: middle;
              white-space: normal;
              overflow-wrap: anywhere;
              word-break: break-word;
              box-sizing: border-box;
              font-weight: bold;
            }

            .form-05a-report th {
              font-size: 9px;
              line-height: 1.3;
            }

            .form-05a-report td {
              font-size: 9px;
              line-height: 1.35;
            }

            .form-05a-report .total {
              text-align: right;
              font-size: 9px;
              font-weight: bold;
              margin: 4px 0 0;
            }

            /* -----------------------------------------------
              PRINT SETTINGS
              ----------------------------------------------- */

            @media print {
              @page {
                size: A4 portrait;
                margin: 7mm;
              }

              .form-05a-report {
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                font-size: 8px !important;
              }

              .form-05a-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px !important;
              }

              .form-05a-report .form-05a-date {
                font-size: 9px !important;
                margin: 0 0 6px !important;
              }

              .form-05a-report .criteria-heading {
                font-size: 8px !important;
                margin: 0 0 7px !important;
              }

              .form-05a-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
                page-break-after: avoid;
                break-after: avoid;
              }

              .form-05a-report table {
                width: 100% !important;
                max-width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
                font-size: 7px !important;
              }

              .form-05a-report th,
              .form-05a-report td {
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form-05a-report th {
                font-size: 7px !important;
              }

              .form-05a-report td {
                font-size: 7px !important;
              }

              .form-05a-report .shift-section {
                page-break-inside: avoid;
                break-inside: avoid;
              }
            }
          </style>

          <div class="form-section form-05a-report">

            <!-- FORM TITLE -->
            <h2>
              ${escapeHtml(formCode)} -
              ${escapeHtml(displayFormTitle)}
            </h2>

            <!-- INSPECTION DATE -->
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
                .map(([shiftId, shiftRecords]) => `

                  <div class="shift-section">

                    <h3 class="shift-heading">
                      Shift: ${escapeHtml(shiftId)}
                    </h3>

                    <table class="form-05a-table">

                      <thead>
                        <tr>

                          <th rowspan="2">
                            Machine No
                          </th>

                          <th rowspan="2">
                            Temperature
                          </th>

                          <th rowspan="2">
                            Room Humidity
                          </th>

                          <th rowspan="2">
                            Standard Emulsion %
                          </th>

                          ${
                            maxReadingCount > 0 &&
                            readingMetricKeys.length > 0
                              ? `
                                <th colspan="${
                                  maxReadingCount *
                                  readingMetricKeys.length
                                }">
                                  Sample Readings
                                </th>
                              `
                              : ''
                          }

                          ${
                            summaryMetricKeys.length > 0
                              ? `
                                <th colspan="${summaryMetricKeys.length}">
                                  Summary
                                </th>
                              `
                              : ''
                          }

                          ${
                            hasRemarksColumn
                              ? `
                                <th rowspan="2">
                                  Remarks
                                </th>
                              `
                              : ''
                          }

                        </tr>

                        <tr>

                          ${
                            Array.from(
                              { length: maxReadingCount },
                              () =>
                                readingMetricKeys.map(key => `
                                  <th>
                                    ${escapeHtml(formatMetricName(key))}
                                  </th>
                                `).join('')
                            ).join('')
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
                          shiftRecords.map(item => `

                            <tr>

                              <td>
                                ${escapeHtml(
                                  item.formData?.machineNo ?? ''
                                )}
                              </td>

                              <td>
                                ${escapeHtml(
                                  item.formData?.temperature ?? ''
                                )}
                              </td>

                              <td>
                                ${escapeHtml(
                                  item.formData?.roomHumidity ?? ''
                                )}
                              </td>

                              <td>
                                ${escapeHtml(
                                  item.formData?.standardEmulsionPct ?? ''
                                )}
                              </td>

                              ${
                                Array.from(
                                  { length: maxReadingCount },
                                  (_, index) => {

                                    const reading =
                                      item.readingRows?.[index];

                                    return readingMetricKeys.map(key => `
                                      <td>
                                        ${escapeHtml(
                                          reading?.[key] ?? ''
                                        )}
                                      </td>
                                    `).join('');

                                  }
                                ).join('')
                              }

                              ${
                                summaryMetricKeys.map(key => `
                                  <td>
                                    ${escapeHtml(
                                      item.summaryMetrics?.[key] ?? ''
                                    )}
                                  </td>
                                `).join('')
                              }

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

                    <p class="total">
                      Total Records: ${shiftRecords.length}
                    </p>

                  </div>

                `).join('')
            }

          </div>
        `;
      }
      if (formCode === 'FORM-05 B') {

        // --------------------------------------------------
        // FORM-05 B
        // Date + Criteria like FORM-05 A
        // A4 Portrait Print Layout
        // --------------------------------------------------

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
          observedOilinEmulsion: 'Observed Oil % in Emulsion',
          standardoilinEmulsion: 'Standard Oil % in Emulsion',
          remarks: 'Remarks'
        };

        // Fixed reading columns
        const basicReadingKeys = [
          'quality',
          'stability',
          'observedOilinEmulsion',
          'standardoilinEmulsion'
        ];

        // --------------------------------------------------
        // MAXIMUM READING COUNT
        // --------------------------------------------------

        const maxReadingCount = Math.max(
          0,
          ...safeRecords.map(item =>
            safeReadingRows(item).length
          )
        );

        // --------------------------------------------------
        // DYNAMIC READING METRIC COLUMNS
        // --------------------------------------------------

        const readingMetricKeys = Array.from(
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
        ).filter(key =>
          key !== 'sampleNo' &&
          key !== 'remarks' &&
          !basicReadingKeys.includes(key)
        );

        // Include standard fields when present
        const allReadingKeys = [
          ...basicReadingKeys.filter(key =>
            safeRecords.some(item =>
              safeReadingRows(item).some(reading =>
                Object.prototype.hasOwnProperty.call(
                  reading && typeof reading === 'object'
                    ? reading
                    : {},
                  key
                )
              )
            )
          ),
          ...readingMetricKeys
        ];

        // --------------------------------------------------
        // REMARKS COLUMN
        // --------------------------------------------------

        const hasRemarksColumn = safeRecords.some(item =>
          safeReadingRows(item).some(reading =>
            Object.prototype.hasOwnProperty.call(
              reading && typeof reading === 'object'
                ? reading
                : {},
              'remarks'
            )
          )
        );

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
        // INSPECTION DATE LIKE FORM-05 A
        // --------------------------------------------------

        const firstRecord = safeRecords[0];

        const reportDate = firstRecord?.inspectionDate || '';

        // --------------------------------------------------
        // CRITERIA LIKE FORM-05 A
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

            /* -----------------------------------------------
              FORM-05 B REPORT
              A4 PORTRAIT PRINT MODE
              ----------------------------------------------- */

            .form-05b-report {
              width: 100%;
              max-width: 100%;
              box-sizing: border-box;
              font-family: Arial, Helvetica, sans-serif;
              color: #000;
            }

            .form-05b-report h2 {
              text-align: center;
              font-size: 14px;
              font-weight: bold;
              margin: 0 0 6px;
            }

            .form-05b-report .form-05b-date {
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin: 0 0 8px;
            }

            .form-05b-report .criteria-heading {
              text-align: center;
              font-size: 10px;
              font-weight: bold;
              margin: 4px 0 10px;
              line-height: 1.5;
            }

            .form-05b-report .shift-section {
              width: 100%;
              margin-bottom: 10px;
            }

            .form-05b-report .shift-heading {
              font-size: 11px;
              font-weight: bold;
              margin: 6px 0;
            }

            .form-05b-report table {
              width: 100%;
              max-width: 100%;
              table-layout: fixed;
              border-collapse: collapse;
              border-spacing: 0;
              font-size: 9px;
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
              border: 1px solid #000;
              padding: 3px 2px;
              text-align: center;
              vertical-align: middle;
              white-space: normal;
              overflow-wrap: anywhere;
              word-break: break-word;
              box-sizing: border-box;
              font-weight: bold;
            }

            .form-05b-report th {
              font-size: 9px;
              line-height: 1.3;
            }

            .form-05b-report td {
              font-size: 9px;
              line-height: 1.35;
            }

            .form-05b-report .remarks-cell {
              min-width: 55px;
            }

            .form-05b-report .total {
              text-align: right;
              font-size: 9px;
              font-weight: bold;
              margin: 4px 0 0;
            }

            /* -----------------------------------------------
              PRINT SETTINGS
              ----------------------------------------------- */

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
                font-size: 8px !important;
              }

              .form-05b-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px !important;
              }

              .form-05b-report .form-05b-date {
                font-size: 9px !important;
                margin: 0 0 6px !important;
              }

              .form-05b-report .criteria-heading {
                font-size: 8px !important;
                margin: 0 0 7px !important;
              }

              .form-05b-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
                page-break-after: avoid;
                break-after: avoid;
              }

              .form-05b-report table {
                width: 100% !important;
                max-width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
                font-size: 7px !important;
              }

              .form-05b-report th,
              .form-05b-report td {
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form-05b-report th {
                font-size: 7px !important;
              }

              .form-05b-report td {
                font-size: 7px !important;
              }

              .form-05b-report .shift-section {
                page-break-inside: auto;
                break-inside: auto;
              }

              .form-05b-report table tr {
                page-break-inside: avoid !important;
                break-inside: avoid !important;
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
                            maxReadingCount > 0 &&
                            allReadingKeys.length > 0
                              ? `
                                <th colspan="${
                                  maxReadingCount *
                                  allReadingKeys.length
                                }">
                                  Readings
                                </th>
                              `
                              : ''
                          }

                          ${
                            summaryMetricKeys.length > 0
                              ? `
                                <th rowspan="2"
                                    colspan="${summaryMetricKeys.length}">
                                  Summary
                                </th>
                              `
                              : ''
                          }

                          ${
                            hasRemarksColumn
                              ? `
                                <th rowspan="2">
                                  Remarks
                                </th>
                              `
                              : ''
                          }

                        </tr>

                        <!-- SECOND HEADER ROW -->
                        <tr>

                          ${
                            Array.from(
                              { length: maxReadingCount },
                              (_, index) =>
                                allReadingKeys.map(key => `
                                  <th>
                                    ${escapeHtml(formatMetricName(key))}
                                  </th>
                                `).join('')
                            ).join('')
                          }

                        </tr>

                      </thead>

                      <tbody>

                        ${
                          shiftRecords.map(item => `

                            <tr>

                              ${
                                Array.from(
                                  { length: maxReadingCount },
                                  (_, index) => {

                                    const reading =
                                      safeReadingRows(item)[index];

                                    const safeReading =
                                      reading &&
                                      typeof reading === 'object'
                                        ? reading
                                        : {};

                                    return allReadingKeys.map(key => `
                                      <td class="reading-cell">
                                        ${escapeHtml(
                                          safeReading[key] ?? ''
                                        )}
                                      </td>
                                    `).join('');

                                  }
                                ).join('')
                              }

                              ${
                                summaryMetricKeys.map(key => `
                                  <td class="summary-cell">
                                    ${escapeHtml(
                                      safeSummaryMetrics(item)[key] ?? ''
                                    )}
                                  </td>
                                `).join('')
                              }

                              ${
                                hasRemarksColumn
                                  ? `
                                    <td class="remarks-cell">
                                      ${escapeHtml(
                                        safeReadingRows(item)
                                          .map(reading =>
                                            reading?.remarks ?? ''
                                          )
                                          .filter(value =>
                                            value !== null &&
                                            value !== undefined &&
                                            String(value).trim() !== ''
                                          )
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

                    <p class="total">
                      Total Records: ${shiftRecords.length}
                    </p>

                  </div>

                `).join('')
            }

          </div>
        `;
      }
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

        // --------------------------------------------------
        // DATE LIKE FORM-03
        // --------------------------------------------------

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
            /* -----------------------------------------------
              FORM-06 REPORT
              A4 PORTRAIT PRINT MODE
              ----------------------------------------------- */

            .form06-report {
              width: 100%;
              max-width: 100%;
              box-sizing: border-box;
              font-family: Arial, Helvetica, sans-serif;
              color: #000;
            }

            .form06-report h2 {
              text-align: center;
              font-size: 14px;
              font-weight: bold;
              margin: 0 0 6px;
            }

            .form06-report .form06-date {
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin: 0 0 8px;
            }

            .form06-report .criteria-heading {
              text-align: center;
              font-size: 10px;
              font-weight: bold;
              margin: 4px 0 10px;
              line-height: 1.5;
            }

            .form06-report .shift-section {
              width: 100%;
              margin-bottom: 10px;
              page-break-inside: avoid;
              break-inside: avoid;
            }

            .form06-report .shift-heading {
              font-size: 11px;
              font-weight: bold;
              margin: 6px 0;
            }

            .form06-report table {
              width: 100%;
              max-width: 100%;
              border-collapse: collapse;
              table-layout: auto;
              font-size: 8px;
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
              border: 1px solid #000;
              padding: 3px 2px;
              text-align: center;
              vertical-align: middle;
              white-space: normal;
              overflow-wrap: anywhere;
              word-break: break-word;
              box-sizing: border-box;
            }

            .form06-report th {
              font-weight: bold;
            }

            .form06-report .total {
              text-align: right;
              font-size: 9px;
              font-weight: bold;
              margin: 4px 0 0;
            }

            /* -----------------------------------------------
              PRINT SETTINGS
              ----------------------------------------------- */

            @media print {
              @page {
                size: A4 portrait;
                margin: 7mm;
              }

              .form06-report {
                width: 100% !important;
                max-width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                font-size: 8px !important;
              }

              .form06-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px !important;
              }

              .form06-report .form06-date {
                font-size: 9px !important;
                margin: 0 0 6px !important;
              }

              .form06-report .criteria-heading {
                font-size: 8px !important;
                margin: 0 0 7px !important;
              }

              .form06-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
                page-break-after: avoid;
                break-after: avoid;
              }

              .form06-report table {
                width: 100% !important;
                max-width: 100% !important;
                table-layout: auto !important;
                border-collapse: collapse !important;
                font-size: 7px !important;
              }

              .form06-report th,
              .form06-report td {
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form06-report .shift-section {
                page-break-inside: avoid;
                break-inside: avoid;
              }
            }
          </style>

          <div class="form-section form06-report">

            <!-- FORM TITLE -->
            <h2>
              ${escapeHtml(formCode)} -
              ${escapeHtml(displayFormTitle)}
            </h2>

            <!-- INSPECTION DATE LIKE FORM-03 -->
            <p class="form06-date">
              Date: ${escapeHtml(reportDate)}
            </p>

            <!-- EXISTING CRITERIA -->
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
                            <th rowspan="2">MR %</th>

                            ${
                              maxReadingCount > 0 ? `
                                <th colspan="${maxReadingCount}">
                                  Observed Wt
                                </th>
                              ` : ''
                            }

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
                                  <th>(${index + 1})</th>
                                `
                              ).join('')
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

                                    <td>
                                      ${escapeHtml(item.formData?.observedMR)}
                                    </td>

                                    ${
                                      Array.from(
                                        { length: maxReadingCount },
                                        (_, index) => `
                                          <td>
                                            ${escapeHtml(
                                              item.readingRows?.[index]?.observedWeightLbs
                                            )}
                                          </td>
                                        `
                                      ).join('')
                                    }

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
                                  <tr style="
                                    font-weight: bold;
                                    background-color: #f2f2f2;
                                    border-top: 2px solid #555;
                                  ">

                                    <td
                                      colspan="${3 + maxReadingCount}"
                                      style="text-align: right;"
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

                      <p class="total">
                        Total Records: ${shiftRecords.length}
                      </p>

                    </div>
                  `;
                }).join('')
            }

          </div>
        `;
      }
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
      if (formCode === 'FORM-08') {

        // Inspection date like FORM-03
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
          <div class="form-section form08-report">

            <h2 class="form08-title">
              ${escapeHtml(formCode)} - ${escapeHtml(displayFormTitle)}
            </h2>

            <p class="form08-date">
              Date: ${escapeHtml(reportDate)}
            </p>

            ${criteria ? `
              <p class="form08-criteria">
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

          <style>
            .form08-report {
              width: 100%;
              box-sizing: border-box;
              font-size: 11px;
            }

            .form08-title {
              text-align: center;
              margin: 0 0 4px;
              font-size: 16px;
            }

            .form08-date {
              text-align: center;
              font-size: 12px;
              margin: 4px 0 8px;
            }

            .form08-criteria {
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin: 6px 0 12px;
            }

            .form08-report table {
              width: 100%;
              border-collapse: collapse;
            }

            .form08-report th,
            .form08-report td {
              border: 1px solid #000;
              padding: 4px;
              text-align: center;
              vertical-align: middle;
            }

            .form08-report th {
              font-weight: bold;
            }

            .form08-report .shift-heading {
              margin: 12px 0 6px;
              font-size: 13px;
            }

            .form08-report .total {
              text-align: right;
              font-weight: bold;
              margin: 5px 0 10px;
            }

            @media print {
              @page {
                size: A4 portrait;
                margin: 7mm;
              }

              .form08-report {
                width: 100%;
                font-size: 9px;
              }

              .form08-report table {
                width: 100%;
                table-layout: auto;
              }

              .form08-report th,
              .form08-report td {
                padding: 3px;
                font-size: 9px;
                overflow-wrap: anywhere;
              }

              .form08-report .shift-section {
                page-break-inside: avoid;
              }

              .form08-report .shift-heading {
                page-break-after: avoid;
              }
            }
          </style>
        `;
      }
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
      if (
        formCode === 'FORM-9B' ||
        formCode === 'FORM-09 B' ||
        formCode === 'FORM-09B'
      ) {

        // Inspection date like FORM-03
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
            avgobservedWeightLbs: 'Avg Observed Weight Lbs',
            avgConvertedLbsPer100Yds: 'Avg Converted Lbs',
            convertedWeightRange: 'Converted Range',
            ConvertedWeightRange: 'Converted Range',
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
          /avg.*converted.*lbs|converted.*lbs.*avg/i.test(key)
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
        const passFailCriteria = `Avg Converted Lbs Per 100 Yds must be 158–162 for V/L and T BAG, 160–170 for 12/16/10 LBS, and 165–175 for CUTTING, SKG WEFT, TOW and S-TWINE; CV Percent must be ≤ 5.`;

        return `
          <div class="form-section form09b-report">

            <h2 class="form09b-title">
              ${escapeHtml(formCode)} - ${escapeHtml(displayFormTitle)}
            </h2>

            <p class="form09b-date">
              Date: ${escapeHtml(reportDate)}
            </p>

            ${passFailCriteria ? `
              <p class="form09b-criteria">
                ${escapeHtml(passFailCriteria)}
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

                    <table class="form09b-table">

                      <thead>
                        <tr>
                          <th rowspan="2">Machine No</th>
                          <th rowspan="2">Quality</th>
                          <th rowspan="2">MR %</th>

                          ${maxReadingCount > 0 ? `
                            <th colspan="${maxReadingCount}"
                                class="observed-weight-heading">
                              Observed Wt
                            </th>
                          ` : ''}

                          ${summaryMetricKeys.length > 0 ? `
                            <th colspan="${summaryMetricKeys.length}"
                                class="summary-heading">
                              Summary
                            </th>
                          ` : ''}

                          <th rowspan="2">Result</th>
                        </tr>

                        <tr>
                          ${Array.from(
                            { length: maxReadingCount },
                            (_, index) => `
                              <th class="observed-weight-column">
                                (${index + 1})
                              </th>
                            `
                          ).join('')}

                          ${summaryMetricKeys.map(key => `
                            <th class="summary-column">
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
                                  ${escapeHtml(item.formData?.quality || quality)}
                                </td>

                                <td>
                                  ${escapeHtml(item.formData?.observedMR)}
                                </td>

                                ${Array.from(
                                  { length: maxReadingCount },
                                  (_, index) => `
                                    <td class="observed-weight-column">
                                      ${escapeHtml(
                                        item.readingRows?.[index]?.observedWeightLbs
                                      )}
                                    </td>
                                  `
                                ).join('')}

                                ${summaryMetricKeys.map(key => `
                                  <td class="summary-column">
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
                                    <td class="summary-column">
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

          <style>
            .form09b-report {
              width: 100%;
              box-sizing: border-box;
              font-size: 10px;
            }

            .form09b-title {
              text-align: center;
              margin: 0 0 4px;
              font-size: 16px;
            }

            .form09b-date {
              text-align: center;
              font-size: 12px;
              margin: 4px 0 8px;
            }

            .form09b-criteria {
              text-align: center;
              font-size: 10px;
              font-weight: bold;
              margin: 6px 0 12px;
              line-height: 1.5;
              white-space: pre-line;
            }

            .form09b-table {
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed;
            }

            .form09b-table th,
            .form09b-table td {
              border: 1px solid #000;
              padding: 4px 3px;
              text-align: center;
              vertical-align: middle;
              white-space: normal;
              overflow-wrap: break-word;
              word-break: normal;
              line-height: 1.25;
            }

            .form09b-table th {
              font-weight: bold;
            }

            /* Observed weight columns remain wider */
            .form09b-table .observed-weight-column {
              width: 48px;
              min-width: 48px;
              white-space: nowrap;
              overflow-wrap: normal;
            }

            /* Increased summary column width */
            .form09b-table .summary-column {
              width: 55px;
              min-width: 55px;
              max-width: 55px;
              font-size: 9px;
              padding: 4px 3px;
              white-space: normal;
              overflow-wrap: break-word;
              word-break: normal;
              line-height: 1.3;
            }

            /* Summary heading */
            .form09b-table .summary-heading {
              font-size: 10px;
              white-space: normal;
            }

            .form09b-report .shift-heading {
              margin: 12px 0 6px;
              font-size: 13px;
            }

            .form09b-report .total {
              text-align: right;
              font-weight: bold;
              margin: 5px 0 10px;
            }

            @media print {

              @page {
                size: A4 portrait;
                margin: 7mm;
              }

              .form09b-report {
                width: 100%;
                font-size: 8px;
              }

              .form09b-table {
                width: 100%;
                table-layout: fixed;
              }

              .form09b-table th,
              .form09b-table td {
                padding: 2px;
                font-size: 8px;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
                line-height: 1.2;
              }

              /* Observed weight columns */
              .form09b-table .observed-weight-column {
                width: 48px;
                min-width: 48px;
                white-space: nowrap;
              }

              /* Summary columns slightly wider in print */
              .form09b-table .summary-column {
                width: 50px;
                min-width: 50px;
                max-width: 50px;
                font-size: 7px;
                padding: 3px 2px;
                white-space: normal;
                overflow-wrap: break-word;
                word-break: normal;
                line-height: 1.25;
              }

              .form09b-table .summary-heading {
                font-size: 8px;
                white-space: normal;
              }

              .form09b-report .shift-section {
                page-break-inside: avoid;
              }

              .form09b-report .shift-heading {
                page-break-after: avoid;
              }
            }
          </style>
        `;
      }

      if (formCode === 'FORM-10') {

        // --------------------------------------------------
        // FORM-10: Spinning – Yarn Count Checking
        // A4 Portrait Print Layout
        // --------------------------------------------------

        // Fixed reading columns in the required sequence
        const readingColumns = [
          { key: 'frameNo', label: 'Frame No.' },
          { key: 'frameType', label: 'Frame Type' },
          { key: 'DP', label: 'DP' },
          { key: 'TP', label: 'TP' },
          {
            key: 'nominalCountLbs',
            label: 'Nominal Yarn Count (lbs/spyndle)',
          },
          { key: 'quality', label: 'Quality' },
          {
            key: 'observedMR',
            label: 'Observed MR at Delivery (%)',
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

        // Calculate average from readingRows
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

        // Standard Converted Weight Range:
        // Nominal Yarn Count ± 5%
        const getNominalRange = (nominalCount: any) => {
          const nominal = Number(nominalCount);

          if (!Number.isFinite(nominal)) {
            return '';
          }

          const min = nominal * 0.95;
          const max = nominal * 1.05;

          return `${min.toFixed(2)} - ${max.toFixed(2)}`;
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

        // Remove Selection prefix from form title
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
            /* FORM-10 report layout */
            .form10-report {
              width: 100%;
            }

            .form10-report table {
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed;
            }

            .form10-report th,
            .form10-report td {
              border: 1px solid #000;
              padding: 4px 3px;
              font-size: 9px;
              text-align: center;
              vertical-align: middle;
              overflow-wrap: anywhere;
            }

            .form10-report th {
              font-weight: bold;
            }

            .form10-report .shift-heading {
              margin: 10px 0 6px;
              font-size: 12px;
            }

            .form10-report .inspection-block {
              margin-bottom: 12px !important;
            }

            .form10-report .total {
              font-size: 10px;
              font-weight: bold;
              margin: 5px 0 10px;
            }

            /* A4 PORTRAIT PRINT SETTINGS */
            @media print {
              @page {
                size: A4 portrait;
                margin: 8mm;
              }

              .form10-report {
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
              }

              .form10-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px 0 !important;
              }

              .form10-report p {
                font-size: 8px !important;
                line-height: 1.3 !important;
                margin-top: 3px !important;
                margin-bottom: 5px !important;
              }

              .form10-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
              }

              .form10-report .inspection-block {
                margin-bottom: 7px !important;
              }

              .form10-report table {
                width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
              }

              .form10-report th,
              .form10-report td {
                font-size: 6.5px !important;
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form10-report thead {
                display: table-header-group;
              }

              .form10-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form10-report .shift-section {
                page-break-inside: auto;
                break-inside: auto;
              }

              .form10-report .total {
                font-size: 7px !important;
                margin: 3px 0 5px !important;
              }
            }
          </style>

          <div class="form-section form10-report">

            <!-- FORM TITLE -->
            <h2 style="text-align: center;">
              ${escapeHtml(formCode)} -
              ${escapeHtml(displayFormTitle)}
            </h2>

            <!-- DATE, TEMPERATURE AND HUMIDITY ONLY AT TOP -->
            <p style="
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin-bottom: 8px;
            ">
              Date: ${formatValue(reportDate)}
              &nbsp; | &nbsp;
              Temperature (°C): ${formatValue(temperature)}
              &nbsp; | &nbsp;
              Room Humidity (%): ${formatValue(roomHumidity)}
            </p>

            <!-- STANDARD CONVERTED WEIGHT RANGE -->
            <p style="
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin-bottom: 12px;
            ">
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

                            <!-- AVERAGE ROW: SHOW ONLY WHEN MORE THAN 1 READING ROW -->
                            ${readingRows.length > 1 ? `
                              <tr style="
                                font-weight: bold;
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
                                    averageValue = 'AVERAGE';
                                  }

                                  return `
                                    <td style="font-weight: bold;">
                                      ${formatValue(averageValue)}
                                    </td>
                                  `;

                                }).join('')}

                              </tr>
                            ` : ''}

                          </tbody>
                        </table>

                        <p class="total">
                          Total Reading Rows: ${readingRows.length}
                        </p>

                      </div>

                    `;
                  }).join('')}

                  <p class="total">
                    Total Inspection Entries: ${shiftRecords.length}
                  </p>

                </div>

              `).join('')}

          </div>
        `;
      }
      if (formCode === 'FORM-11') {

        // --------------------------------------------------
        // FORM-11: Spinning – Yarn Parameter Checking
        // Group by Shift
        // Separate table for every inspection
        // One reading per row
        // Five Breaking Strength readings across each row
        // Summary after every inspection
        // A4 Portrait Print Layout
        // --------------------------------------------------

        const formatValue = (value: any) => {
          if (value === null || value === undefined || value === '') {
            return '';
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

            if (value !== undefined && value !== null && value !== '') {
              return value;
            }
          }

          return '';
        };

        // --------------------------------------------------
        // SUMMARY ROW GENERATOR
        // Only summaryMetrics data
        // Exactly two rows
        // Five parameter/value pairs per row
        // --------------------------------------------------

        const getSummaryRows = (item: any) => {
          const sm = item.summaryMetrics || {};

          return [
            [
              {
                label: 'Average MR (%)',
                value: getMetric(sm, ['avgMR']),
              },
              {
                label: 'Average TPI',
                value: getMetric(sm, ['avgTpi']),
              },
              {
                label: 'TPI Range',
                value: getMetric(sm, ['tpiRange']),
              },
              {
                label: 'TPI CV (%)',
                value: getMetric(sm, ['tpiCvPercent']),
              },
              {
                label: 'Average Observed Weight',
                value: getMetric(sm, ['avgObsWt']),
              },
            ],
            [
              {
                label: 'Average Converted Weight (yds)',
                value: getMetric(sm, ['avgConvertedWt']),
              },
              {
                label: 'Converted Weight Range',
                value: getMetric(sm, ['convertedWtRange']),
              },
              {
                label: 'Converted Weight CV (%)',
                value: getMetric(sm, ['convertedWtCvPercent']),
              },
              {
                label: 'Breaking Strength Range (lbs)',
                value: getMetric(sm, ['breakingStrengthRange']),
              },
              {
                label: 'Average Breaking Strength (lbs)',
                value: getMetric(sm, ['avgBreakingStrengthLbs']),
              },
            ],
          ];
        };

        // --------------------------------------------------
        // READING COLUMNS
        // --------------------------------------------------

        const readingColumns = [
          { key: 'sampleNo', label: 'Sample No.' },
          { key: 'observedWt', label: 'Observed WT (gm)' },
          { key: 'observedCountLbs', label: 'Observed Count' },
          { key: 'observedMoisture', label: 'Observed Moisture (%)' },
          { key: 'convertedWeightYds', label: 'Converted Weight in 14400 YDS (LBS)' },
          { key: 'tpi', label: 'TPI' },
        ];

        // --------------------------------------------------
        // REPORT HTML
        // --------------------------------------------------

        return `
          <style>

            .form11-report {
              width: 100%;
            }

            .form11-report table {
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed;
            }

            .form11-report th,
            .form11-report td {
              border: 1px solid #000;
              padding: 4px 3px;
              font-size: 9px;
              text-align: center;
              vertical-align: middle;
              overflow-wrap: anywhere;
            }

            .form11-report th {
              font-weight: bold;
            }

            .form11-report .shift-heading {
              font-size: 12px;
              margin: 12px 0 6px;
            }

            .form11-report .inspection-heading {
              font-size: 10px;
              margin: 8px 0 5px;
              font-weight: bold;
            }

            .form11-report .inspection-info {
              width: 100%;
              margin-bottom: 5px;
            }

            .form11-report .inspection-info td {
              text-align: left;
              padding: 4px;
              white-space: nowrap;
            }

            .form11-report .reading-table th,
            .form11-report .reading-table td {
              font-size: 8px;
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

            .form11-report .summary-table {
              margin-bottom: 14px;
              table-layout: fixed;
            }

            .form11-report .summary-table th {
              text-align: center;
              font-weight: bold;
            }

            .form11-report .summary-table td {
              text-align: center;
            }

            .form11-report .summary-table th,
            .form11-report .summary-table td {
              width: 10%;
            }

            /* ----------------------------------------------
              OUTER BORDER FOR EACH INSPECTION ENTRY
            ---------------------------------------------- */

            .form11-report .inspection-section {
              border: 1px solid #000;
              padding: 6px;
              margin-bottom: 12px;
              box-sizing: border-box;
              page-break-inside: auto;
            }

            .form11-report .result-pass,
            .form11-report .result-fail {
              font-weight: bold;
            }

            /* ----------------------------------------------
              A4 PORTRAIT PRINT
            ---------------------------------------------- */

            @media print {

              @page {
                size: A4 portrait;
                margin: 8mm;
              }

              .form11-report {
                width: 100%;
                margin: 0;
                padding: 0;
              }

              .form11-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px 0 !important;
              }

              .form11-report .form11-date {
                font-size: 9px !important;
                margin: 0 0 7px 0 !important;
              }

              .form11-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
              }

              .form11-report .inspection-heading {
                font-size: 8px !important;
                margin: 5px 0 3px !important;
              }

              .form11-report table {
                width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
              }

              .form11-report th,
              .form11-report td {
                font-size: 6px !important;
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form11-report .inspection-info td {
                white-space: nowrap !important;
                font-size: 7px !important;
              }

              .form11-report .reading-table th,
              .form11-report .reading-table td {
                font-size: 6px !important;
                padding: 2px 1px !important;
              }

              .form11-report thead {
                display: table-header-group;
              }

              .form11-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form11-report .inspection-section {
                border: 1px solid #000 !important;
                padding: 4px !important;
                margin-bottom: 8px !important;
                box-sizing: border-box !important;
                page-break-inside: auto !important;
              }

              .form11-report .summary-table {
                margin-bottom: 8px;
              }
            }

          </style>

          <div class="form-section form11-report">

            <!-- FORM TITLE -->

            <h2 style="
              text-align: center;
              margin-bottom: 8px;
            ">
              ${escapeHtml(formCode)} -
              ${escapeHtml(displayFormTitle)}
            </h2>

            <!-- DATE -->

            <p class="form11-date" style="
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin-bottom: 12px;
            ">
              Date: ${formatValue(reportDate)}
            </p>
            <p class="form11-date" style="
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin-bottom: 12px;
            ">
              Pass / Fail decision should be made by the SQC Head for each inspection
            </p>

            <!-- SHIFT GROUPS -->

            ${Object.entries(shiftGroups)
              .map(([shiftId, shiftRecords]) => {

                return `
                  <div class="shift-section">

                    <h3 class="shift-heading">
                      Shift: ${formatValue(
                        shiftRecords[0]?.shiftId || shiftId
                      )}
                    </h3>

                    ${shiftRecords.map((item: any) => {

                      const formData = item.formData || {};

                      const readingRows = Array.isArray(item.readingRows)
                        ? item.readingRows
                        : [];

                      const summaryRows = getSummaryRows(item);

                      // --------------------------------------------------
                      // FILTER VALID BREAKING STRENGTH READINGS
                      // --------------------------------------------------

                      const validReadingRows = readingRows.filter(
                        (reading: any) =>
                          reading?.breakingStrengthLbs !== null &&
                          reading?.breakingStrengthLbs !== undefined &&
                          reading?.breakingStrengthLbs !== ''
                      );

                      // --------------------------------------------------
                      // ONE READING PER TABLE ROW
                      // FIVE BS VALUES PER ROW
                      // --------------------------------------------------

                      const totalTableRows = Math.ceil(
                        validReadingRows.length / 5
                      );

                      return `
                        <div class="inspection-section">

                          <!-- INSPECTION INFORMATION -->

                          <table class="inspection-info">
                            <tbody>

                              <tr>
                                <td>
                                  <strong>Frame No.:</strong>
                                  ${formatValue(formData.frameNo)}
                                </td>

                                <td>
                                  <strong>Frame Type:</strong>
                                  ${formatValue(formData.frameType)}
                                </td>

                                <td>
                                  <strong>Quality:</strong>
                                  ${formatValue(formData.quality || item.qualityName)}
                                </td>

                                <td>
                                  <strong>Nominal Count:</strong>
                                  ${formatValue(formData.nominalCountLbs)}
                                </td>

                                <td>
                                  <strong>DP:</strong>
                                  ${formatValue(formData.DP)}
                                </td>

                                <td>
                                  <strong>TP:</strong>
                                  ${formatValue(formData.TP)}
                                </td>

                                <td>
                                  <strong>Temperature:</strong>
                                  ${formatValue(formData.temperature)} °C
                                </td>

                                <td>
                                  <strong>Room Humidity:</strong>
                                  ${formatValue(formData.roomHumidity)} %
                                </td>

                                <td>
                                  <strong>Standard Test Length:</strong>
                                  ${formatValue(formData.standardTestLength)}
                                </td>
                              </tr>

                            </tbody>
                          </table>

                          <!-- READING TABLE -->

                          <table class="reading-table">

                            <thead>

                              <tr>

                                ${readingColumns.map((column, index) => `
                                  <th
                                    rowspan="2"
                                    class="${index === 0 ? 'sample-column' : 'reading-column'}"
                                  >
                                    ${escapeHtml(column.label)}
                                  </th>
                                `).join('')}

                                <th colspan="5">
                                  Breaking Strength (lbs)
                                </th>

                              </tr>

                              <tr>
                                <th class="bs-column">1</th>
                                <th class="bs-column">2</th>
                                <th class="bs-column">3</th>
                                <th class="bs-column">4</th>
                                <th class="bs-column">5</th>
                              </tr>

                            </thead>

                            <tbody>

                              ${totalTableRows > 0
                                ? Array.from(
                                    { length: totalTableRows },
                                    (_, rowIndex) => {

                                      const reading = validReadingRows[rowIndex];

                                      const firstBsIndex = rowIndex * 5;

                                      return `
                                        <tr>

                                          <!-- SAMPLE NUMBER -->

                                          <td>
                                            ${rowIndex + 1}
                                          </td>

                                          <!-- OBSERVED WEIGHT -->

                                          <td>
                                            ${formatValue(reading?.observedWt)}
                                          </td>

                                          <!-- OBSERVED COUNT -->

                                          <td>
                                            ${formatValue(reading?.observedCountLbs)}
                                          </td>

                                          <!-- OBSERVED MOISTURE -->

                                          <td>
                                            ${formatValue(reading?.observedMoisture)}
                                          </td>

                                          <!-- CONVERTED WEIGHT -->

                                          <td>
                                            ${formatValue(reading?.convertedWeightYds)}
                                          </td>

                                          <!-- TPI -->

                                          <td>
                                            ${formatValue(reading?.tpi)}
                                          </td>

                                          <!-- BREAKING STRENGTH 1-5 -->

                                          ${Array.from(
                                            { length: 5 },
                                            (_, index) => `
                                              <td>
                                                ${formatValue(
                                                  validReadingRows[
                                                    firstBsIndex + index
                                                  ]?.breakingStrengthLbs ?? ''
                                                )}
                                              </td>
                                            `
                                          ).join('')}

                                        </tr>
                                      `;
                                    }
                                  ).join('')
                                : `
                                  <tr>
                                    <td colspan="${readingColumns.length + 5}">
                                      No reading data available
                                    </td>
                                  </tr>
                                `
                              }

                            </tbody>

                          </table>

                          <!-- SUMMARY DATA TABLE (HEADING REMOVED) -->

                          <table class="summary-table">
                            <tbody>

                              ${summaryRows.map((summaryRow: any[]) => `
                                <tr>
                                  ${summaryRow.map(summary => `
                                    <th>
                                      ${escapeHtml(summary.label)}
                                    </th>

                                    <td>
                                      ${formatValue(summary.value)}
                                    </td>
                                  `).join('')}
                                </tr>
                              `).join('')}

                            </tbody>
                          </table>

                        </div>
                      `;

                    }).join('')}

                  </div>
                `;

              }).join('')}

          </div>
        `;
      }     
      if (formCode === 'FORM-13') {

        // --------------------------------------------------
        // FORM-13: Beaming – No. of Ends Checking at Beaming
        // Group records by Shift
        // A4 Portrait Print Layout
        // --------------------------------------------------

        const readingColumns = [
          { key: 'sampleNo', label: 'Sample No.' },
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
            /* FORM-13 screen layout */
            .form13-report {
              width: 100%;
            }

            .form13-report table {
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed;
            }

            .form13-report th,
            .form13-report td {
              border: 1px solid #000;
              padding: 4px 3px;
              font-size: 9px;
              text-align: center;
              vertical-align: middle;
              overflow-wrap: anywhere;
            }

            .form13-report th {
              font-weight: bold;
            }

            /* Shift heading - same as FORM-14 */
            .form13-report .shift-heading {
              font-size: 12px;
              margin: 10px 0 6px;
            }

            /* A4 Portrait print layout */
            @media print {
              @page {
                size: A4 portrait;
                margin: 8mm;
              }

              .form13-report {
                width: 100%;
                margin: 0;
                padding: 0;
              }

              .form13-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px 0 !important;
              }

              .form13-report .form13-date {
                font-size: 9px !important;
                margin: 0 0 7px 0 !important;
              }

              /* Shift heading print style */
              .form13-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
              }

              .form13-report table {
                width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
                page-break-inside: auto;
              }

              .form13-report th,
              .form13-report td {
                font-size: 6.5px !important;
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form13-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }
            }
          </style>

          <div class="form-section form13-report">

            <!-- FORM TITLE -->
            <h2 style="
              text-align: center;
              margin-bottom: 8px;
            ">
              ${escapeHtml(formCode)} -
              ${escapeHtml(displayFormTitle)}
            </h2>

            <!-- DATE -->
            <p class="form13-date" style="
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin-bottom: 12px;
            ">
              Date: ${formatValue(reportDate)}
            </p>

            <!-- STANDARD RANGE -->
            <p style="
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin-bottom: 12px;
            ">
              -4 <= Difference No. of Ends <= +4
            </p>

            <!-- SHIFT GROUPS -->
            ${Object.entries(shiftGroups)
              .map(([shiftId, shiftRecords]) => {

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
                        ${shiftRecords.map(item => {

                          const readingRows = Array.isArray(item.readingRows)
                            ? item.readingRows
                            : [];

                          const formData = item.formData || {};

                          return readingRows.map((row: any) => `
                            <tr>
                              ${readingColumns.map(column => {

                                let value = '';

                                switch (column.key) {

                                  case 'sampleNo':
                                    value = row?.sampleNo ?? '';
                                    break;

                                  case 'quality':
                                    value = item.qualityName ?? '';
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
                          `).join('');

                        }).join('')}

                      </tbody>
                    </table>

                  </div>
                `;
              }).join('')}

          </div>
        `;
      }
      if (formCode === 'FORM-14') {

        // --------------------------------------------------
        // FORM-14: Beaming – %MR Checking at Beam
        // Group records by Shift
        // A4 Portrait Print Layout
        // --------------------------------------------------

        const readingColumns = [
          { key: 'sampleNo', label: 'Sample No.' },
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

        // ADDED: Group records by Shift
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
            /* FORM-14 screen layout */
            .form14-report {
              width: 100%;
            }

            .form14-report table {
              width: 100%;
              border-collapse: collapse;
              table-layout: fixed;
            }

            .form14-report th,
            .form14-report td {
              border: 1px solid #000;
              padding: 4px 3px;
              font-size: 9px;
              text-align: center;
              vertical-align: middle;
              overflow-wrap: anywhere;
            }

            .form14-report th {
              font-weight: bold;
            }

            /* ADDED: Shift heading */
            .form14-report .shift-heading {
              font-size: 12px;
              margin: 10px 0 6px;
            }

            /* A4 Portrait print layout */
            @media print {
              @page {
                size: A4 portrait;
                margin: 8mm;
              }

              .form14-report {
                width: 100%;
                margin: 0;
                padding: 0;
              }

              .form14-report h2 {
                font-size: 13px !important;
                margin: 0 0 5px 0 !important;
              }

              .form14-report .form14-date {
                font-size: 9px !important;
                margin: 0 0 7px 0 !important;
              }

              /* ADDED: Shift heading print style */
              .form14-report .shift-heading {
                font-size: 10px !important;
                margin: 6px 0 4px !important;
              }

              .form14-report table {
                width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
              }

              .form14-report th,
              .form14-report td {
                font-size: 7px !important;
                padding: 2px 1px !important;
                border: 1px solid #000 !important;
                white-space: normal !important;
                overflow-wrap: anywhere !important;
                word-break: break-word !important;
              }

              .form14-report thead {
                display: table-header-group;
              }

              .form14-report tr {
                page-break-inside: avoid;
                break-inside: avoid;
              }

              .form14-report table {
                page-break-inside: auto;
              }
            }
          </style>

          <div class="form-section form14-report">

            <!-- FORM TITLE -->
            <h2 style="
              text-align: center;
              margin-bottom: 8px;
            ">
              ${escapeHtml(formCode)} -
              ${escapeHtml(displayFormTitle)}
            </h2>

            <!-- DATE -->
            <p class="form14-date" style="
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin-bottom: 12px;
            ">
              Date: ${formatValue(reportDate)}
            </p>

            <!-- STANDARD RANGE -->
            <p style="
              text-align: center;
              font-size: 12px;
              font-weight: bold;
              margin-bottom: 12px;
            ">
              Min Standard %MR ≤ Avg Beam MR ≤ Max Standard %MR
            </p>

            <!-- ADDED: SHIFT GROUPS -->
            ${Object.entries(shiftGroups)
              .map(([shiftId, shiftRecords]) => {

                return `
                  <div class="shift-section">

                    <!-- SHIFT HEADING -->
                    <h3 class="shift-heading">
                      Shift: ${formatValue(shiftId)}
                    </h3>

                    <!-- ORIGINAL TABLE FOR THIS SHIFT -->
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
                        ${shiftRecords.map(item => {

                          const readingRows = Array.isArray(item.readingRows)
                            ? item.readingRows
                            : [];

                          const formData = item.formData || {};

                          return readingRows.map((row: any) => `
                            <tr>
                              ${readingColumns.map(column => {

                                let value = '';

                                switch (column.key) {

                                  case 'machineNo':
                                    value = item.machineNo ?? '';
                                    break;

                                  case 'qualityName':
                                    value = item.qualityName ?? '';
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
                          `).join('');

                        }).join('')}

                      </tbody>
                    </table>

                  </div>
                `;
              }).join('')}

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

          /* A4 Landscape */
          @page {
            size: A4 landscape;
            margin: 10mm;
          }

          @media print {

            html,
            body {
              width: 100%;
              margin: 0 !important;
              padding: 0 !important;
              overflow: visible !important;

              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }

            /* Allow sections to continue on next page */
            .form-section {
              break-inside: auto;
              page-break-inside: auto;
              overflow: visible !important;
            }

            .shift-section {
              break-inside: auto;
              page-break-inside: auto;
              overflow: visible !important;
            }

            /* Keep headings with their content */
            h2,
            .shift-heading {
              break-after: avoid;
              page-break-after: avoid;
            }

            /* Repeat table headings on every page */
            thead {
              display: table-header-group;
            }

            tfoot {
              display: table-footer-group;
            }

            /* Prevent individual rows from being cut */
            tr {
              break-inside: avoid;
              page-break-inside: avoid;
            }

            /* Allow long tables to continue across pages */
            table {
              break-inside: auto;
              page-break-inside: auto;
            }

            th,
            td {
              break-inside: avoid;
              page-break-inside: avoid;
            }

            .total {
              break-before: avoid;
              page-break-before: avoid;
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
            className="px-3 py-1.5 border border-[#F5D0CB] bg-[#FFFFFF] hover:bg-[#FFF1EE] text-[#EA5551] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-2xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer size={14} />
            <span>Print Report</span>
          </button>
          {/* <button
            onClick={handleExportCSV}
            className="px-3.5 py-1.5 bg-gradient-to-r from-[#EA5551] to-[#D46764] hover:from-[#D46764] hover:to-[#EA5551] text-[#FFFFFF] text-xs font-bold rounded-lg inline-flex items-center gap-1.5 shadow-xs border border-[#FFE0DA]/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button> */}
        </div>
      </div>

      {/* Filter Parameters */}
      <div className="bg-[#FFFFFF] rounded-xl p-3.5 border border-[#F5D0CB] shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div>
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
