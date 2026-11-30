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
        // Maximum reading count across all records
        const maxReadingCount = Math.max(
          0,
          ...records.map(item => item.readingRows?.length || 0)
        );

        // Dynamic summary metric columns
        const summaryMetricKeys = Array.from(
          new Set(
            records.flatMap(item =>
              Object.keys(item.summaryMetrics || {})
            )
          )
        ).filter(key => key !== 'sampleCount');

        // Format summary metric column names
        const formatMetricName = (key: string) => {
          const customNames: Record<string, string> = {
            targetWeightKg: 'Target Wt Kg',
          };

          return (
            customNames[key] ||
            key
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, char => char.toUpperCase())
          );
        };

        // Group records by shiftId
        const shiftGroups = records.reduce((acc, item) => {
          const shiftId = item.shiftId || 'Unassigned';

          if (!acc[shiftId]) {
            acc[shiftId] = [];
          }

          acc[shiftId].push(item);
          return acc;
        }, {} as Record<string, typeof records>);

        const criteria = formCriteria[formCode];

        const displayFormTitle = formTitle.replace(
          /^Selection\s*[–-]\s*/i,
          ''
        );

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
                Standard CV %: ${criteria.maxCv}%
              </p>
            ` : ''}

            ${Object.entries(shiftGroups)
              .map(([shiftId, shiftRecords]) => `
                <div class="shift-section">

                  <h3 class="shift-heading">
                    Shift: ${escapeHtml(shiftId)}
                  </h3>

                  <table style="table-layout: auto;">

                    <thead>
                      <tr>
                        <th rowspan="2">Batch No</th>

                        <th rowspan="2"
                            style="width: 10%; white-space: nowrap;">
                          Selector Name
                        </th>

                        <th rowspan="2">Quality</th>
                        <th rowspan="2">Grade</th>

                        ${maxReadingCount > 0 ? `
                          <th colspan="${maxReadingCount}"
                              style="white-space: nowrap;">
                            Morrah Weight
                          </th>
                        ` : ''}

                        ${summaryMetricKeys.length > 0 ? `
                          <th colspan="${summaryMetricKeys.length}">
                            Summary
                          </th>
                        ` : ''}
                      </tr>

                      <tr>
                        ${Array.from(
                          { length: maxReadingCount },
                          (_, index) => `
                            <th>(${index + 1})</th>
                          `
                        ).join('')}

                        ${summaryMetricKeys.map(key => `
                          <th>${escapeHtml(formatMetricName(key))}</th>
                        `).join('')}
                      </tr>
                    </thead>

                    <tbody>
                      ${shiftRecords.map(item => `
                        <tr>
                          <td>${escapeHtml(item.formData?.batchNo)}</td>

                          <td style="width: 10%; white-space: nowrap;">
                            ${escapeHtml(item.formData?.selectorName)}
                          </td>

                          <td>${escapeHtml(item.formData?.quality)}</td>
                          <td>${escapeHtml(item.formData?.grade)}</td>

                          ${Array.from(
                            { length: maxReadingCount },
                            (_, index) => `
                              <td style="white-space: nowrap;">
                                ${escapeHtml(
                                  item.readingRows?.[index]?.morrahWeight
                                )}
                              </td>
                            `
                          ).join('')}

                          ${summaryMetricKeys.map(key => `
                            <td>
                              ${escapeHtml(item.summaryMetrics?.[key])}
                            </td>
                          `).join('')}
                        </tr>
                      `).join('')}
                    </tbody>

                  </table>

                  <p class="total">
                    Total Records: ${shiftRecords.length}
                  </p>

                </div>
              `).join('')}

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

        // Dynamic summary metric columns
        const summaryMetricKeys = Array.from(
          new Set(
            records.flatMap(item =>
              Object.keys(item.summaryMetrics || {})
            )
          )
        ).filter(key => key !== 'sampleCount');

        // Format summary metric names
        const formatMetricName = (key: string) => {
          return key
            .replace(/([A-Z])/g, ' $1')
            .replace(/^./, char => char.toUpperCase());
        };

        // Group records by shiftId
        const shiftGroups = records.reduce((acc, item) => {
          const shiftId = item.shiftId || 'Unassigned';

          if (!acc[shiftId]) {
            acc[shiftId] = [];
          }

          acc[shiftId].push(item);
          return acc;
        }, {} as Record<string, typeof records>);

        // Remove Selection prefix from title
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
              .map(([shiftId, shiftRecords]) => `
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
                      ${shiftRecords.map(item => `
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

                        </tr>
                      `).join('')}
                    </tbody>

                  </table>

                  <p class="total">
                    Total Records: ${shiftRecords.length}
                  </p>

                </div>
              `).join('')}

          </div>
        `;
      }
      if (formCode === 'FORM-06') {

        // Maximum reading count across all records
        const maxReadingCount = Math.max(
          0,
          ...records.map(item => item.readingRows?.length || 0)
        );

        // Dynamic summary metric columns
        const summaryMetricKeys = Array.from(
          new Set(
            records.flatMap(item =>
              Object.keys(item.summaryMetrics || {})
            )
          )
        ).filter(key => key !== 'sampleCount');

        // Format summary metric names
        const formatMetricName = (key: string) => {
          return key
            .replace(/([A-Z])/g, ' $1')
            .replace(/^./, char => char.toUpperCase());
        };

        // Group records by shiftId
        const shiftGroups = records.reduce((acc, item) => {
          const shiftId = item.shiftId || 'Unassigned';

          if (!acc[shiftId]) {
            acc[shiftId] = [];
          }

          acc[shiftId].push(item);
          return acc;
        }, {} as Record<string, typeof records>);

        // Remove Selection prefix from title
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
              .map(([shiftId, shiftRecords]) => `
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
                      ${shiftRecords.map(item => `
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

                        </tr>
                      `).join('')}
                    </tbody>

                  </table>

                  <p class="total">
                    Total Records: ${shiftRecords.length}
                  </p>

                </div>
              `).join('')}

          </div>
        `;
      }
      if (formCode === 'FORM-07') {

        // Maximum reading count across all records
        const maxReadingCount = Math.max(
          0,
          ...records.map(item => item.readingRows?.length || 0)
        );

        // Dynamic summary metric columns
        const summaryMetricKeys = Array.from(
          new Set(
            records.flatMap(item =>
              Object.keys(item.summaryMetrics || {})
            )
          )
        ).filter(key => key !== 'sampleCount');

        // Format summary metric names
        const formatMetricName = (key: string) => {
          return key
            .replace(/([A-Z])/g, ' $1')
            .replace(/^./, char => char.toUpperCase());
        };

        // Group records by shiftId
        const shiftGroups = records.reduce((acc, item) => {
          const shiftId = item.shiftId || 'Unassigned';

          if (!acc[shiftId]) {
            acc[shiftId] = [];
          }

          acc[shiftId].push(item);
          return acc;
        }, {} as Record<string, typeof records>);

        // Remove Selection prefix from title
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
              .map(([shiftId, shiftRecords]) => `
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
                      ${shiftRecords.map(item => `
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

                        </tr>
                      `).join('')}
                    </tbody>

                  </table>

                  <p class="total">
                    Total Records: ${shiftRecords.length}
                  </p>

                </div>
              `).join('')}

          </div>
        `;
      }
      if (formCode === 'FORM-08') {

        // Maximum reading count across all records
        const maxReadingCount = Math.max(
          0,
          ...records.map(item => item.readingRows?.length || 0)
        );

        // Dynamic summary metric columns
        const summaryMetricKeys = Array.from(
          new Set(
            records.flatMap(item =>
              Object.keys(item.summaryMetrics || {})
            )
          )
        ).filter(key => key !== 'sampleCount');

        // Format summary metric names
        const formatMetricName = (key: string) => {
          return key
            .replace(/([A-Z])/g, ' $1')
            .replace(/^./, char => char.toUpperCase());
        };

        // Group records by shiftId
        const shiftGroups = records.reduce((acc, item) => {
          const shiftId = item.shiftId || 'Unassigned';

          if (!acc[shiftId]) {
            acc[shiftId] = [];
          }

          acc[shiftId].push(item);
          return acc;
        }, {} as Record<string, typeof records>);

        // Remove Selection prefix from title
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
              .map(([shiftId, shiftRecords]) => `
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
                      ${shiftRecords.map(item => `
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

                        </tr>
                      `).join('')}
                    </tbody>

                  </table>

                  <p class="total">
                    Total Records: ${shiftRecords.length}
                  </p>

                </div>
              `).join('')}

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

        <div class="summary">
          <p>
            From: ${escapeHtml(startDate)}
            &nbsp;&nbsp;
            To: ${escapeHtml(endDate)}
          </p>

          <p>
            Total Inspections: ${filtered.length}
          </p>
        </div>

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
