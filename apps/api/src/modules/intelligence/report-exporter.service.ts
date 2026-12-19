import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  IntelligenceReportFormat,
  IntelligenceReportNarrative,
  IntelligenceReportType,
} from '@tracemind/shared-types';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';

const CRIMSON_HEX = '#98272A';
const CRIMSON_ARGB = 'FF98272A';
const TEXT_DARK = '#1E242B';
const TEXT_MUTED = '#5C6773';
const BORDER_HEX = '#E2E6EA';
const BG_TINT = '#F8F9FA';
const ROSE_TINT = '#FBEAEA';

export interface RenderReportFileInput {
  reportId: string;
  reportType: IntelligenceReportType;
  title: string;
  scopeLabel: string;
  periodStartKey: string;
  periodEndKey: string;
  timezone: string;
  generatedAt: string;
  isSystemFallback: boolean;
  provider: string | null;
  model: string | null;
  snapshot: Record<string, unknown>;
  narrative: IntelligenceReportNarrative;
  limitations: string[];
}

export interface RenderedReportArtifact {
  format: IntelligenceReportFormat;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

/**
 * Neutralizes spreadsheet formula injection characters (`=`, `+`, `-`, `@`, `\t`, `\r`)
 * across both CSV cells and Excel XLSX string cells.
 */
export function sanitizeSpreadsheetText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw = String(value);
  return /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
}

export function escapeCsvValue(value: unknown): string {
  if (value === null || value === undefined) return '""';
  const raw = typeof value === 'number' ? String(value) : sanitizeSpreadsheetText(value);
  return `"${raw.replaceAll('"', '""')}"`;
}

/**
 * Normalizes non-WinAnsi Unicode glyphs (combining diacritics, rupee symbol, etc.)
 * into clean printable characters for built-in PDFKit standard Helvetica fonts.
 */
function toPdfSafeText(value: unknown): string {
  if (value === null || value === undefined) return '—';
  return String(value)
    .replace(/₹/g, 'INR ')
    .replace(/€/g, 'EUR ')
    .replace(/£/g, 'GBP ')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\t\n\r \u0020-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, '?');
}

@Injectable()
export class ReportExporterService {
  constructor(private readonly configService: ConfigService) {}

  async renderFormat(
    format: IntelligenceReportFormat,
    input: RenderReportFileInput,
  ): Promise<RenderedReportArtifact> {
    const slug = input.reportType.toLowerCase().replace(/_/g, '-');
    const baseName = `tracemind-${slug}-${input.periodStartKey}-to-${input.periodEndKey}`;

    if (format === 'PDF') {
      const buffer = await this.renderPdfBuffer(input);
      return {
        format: 'PDF',
        fileName: `${baseName}.pdf`,
        mimeType: 'application/pdf',
        buffer,
      };
    }

    if (format === 'XLSX') {
      const buffer = await this.renderXlsxBuffer(input);
      return {
        format: 'XLSX',
        fileName: `${baseName}.xlsx`,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer,
      };
    }

    const buffer = this.renderCsvBuffer(input);
    return {
      format: 'CSV',
      fileName: `${baseName}.csv`,
      mimeType: 'text/csv',
      buffer,
    };
  }

  // ==========================================================================
  // PDF RENDERER (pdfkit — multi-page branded layouts, repeated table headers)
  // ==========================================================================

  private renderPdfBuffer(input: RenderReportFileInput): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 44,
        bufferPages: true,
        info: {
          Title: input.title,
          Author: 'TraceMind Field Operations Intelligence',
          Subject: `${input.reportType} (${input.periodStartKey} to ${input.periodEndKey})`,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('error', reject);
      doc.on('end', () => resolve(Buffer.concat(chunks)));

      const left = doc.page.margins.left;
      const right = doc.page.width - doc.page.margins.right;
      const width = right - left;
      const bottomLimit = doc.page.height - doc.page.margins.bottom - 36;

      const ensureSpace = (needed: number) => {
        if (doc.y + needed > bottomLimit) {
          doc.addPage();
        }
      };

      const drawSectionTitle = (label: string) => {
        ensureSpace(34);
        doc.moveDown(0.5);
        doc.rect(left, doc.y, 4, 14).fill(CRIMSON_HEX);
        doc
          .fillColor(TEXT_DARK)
          .font('Helvetica-Bold')
          .fontSize(12)
          .text(label, left + 10, doc.y + 1, { width: width - 10 });
        doc.moveDown(0.4);
      };

      const drawBulletList = (items: string[]) => {
        if (!items || items.length === 0) return;
        for (const item of items.slice(0, 10)) {
          const text = toPdfSafeText(item);
          const h = doc.heightOfString(text, { width: width - 16 });
          ensureSpace(h + 8);
          const y = doc.y;
          doc.fillColor(CRIMSON_HEX).font('Helvetica-Bold').fontSize(9.5).text('•', left + 4, y);
          doc.fillColor(TEXT_DARK).font('Helvetica').fontSize(9.5).text(text, left + 16, y, {
            width: width - 16,
          });
          doc.moveDown(0.25);
        }
      };

      const drawTable = (
        headers: string[],
        rows: Array<Array<string | number>>,
        colWidths: number[],
      ) => {
        const headerHeight = 22;
        const renderHeaderRow = () => {
          const y = doc.y;
          doc.rect(left, y, width, headerHeight).fill(CRIMSON_HEX);
          let cx = left;
          headers.forEach((hText, idx) => {
            doc
              .fillColor('#FFFFFF')
              .font('Helvetica-Bold')
              .fontSize(8.5)
              .text(hText, cx + 5, y + 6, {
                width: (colWidths[idx] ?? 80) - 10,
                ellipsis: true,
                lineBreak: false,
              });
            cx += colWidths[idx] ?? 80;
          });
          doc.y = y + headerHeight;
        };

        ensureSpace(headerHeight + 24);
        renderHeaderRow();

        rows.forEach((row, rIdx) => {
          doc.font('Helvetica').fontSize(8.5);
          let maxH = 18;
          row.forEach((cell, idx) => {
            const h = doc.heightOfString(cell === undefined || cell === null ? '—' : toPdfSafeText(cell), {
              width: (colWidths[idx] ?? 80) - 10,
            });
            if (h + 8 > maxH) maxH = h + 8;
          });

          if (doc.y + maxH > bottomLimit) {
            doc.addPage();
            renderHeaderRow();
          }

          const y = doc.y;
          if (rIdx % 2 === 1) {
            doc.rect(left, y, width, maxH).fill(BG_TINT);
          }
          doc.rect(left, y, width, maxH).strokeColor(BORDER_HEX).lineWidth(0.5).stroke();

          let cx = left;
          row.forEach((cell, idx) => {
            doc
              .fillColor(TEXT_DARK)
              .font('Helvetica')
              .fontSize(8.5)
              .text(cell === undefined || cell === null ? '—' : toPdfSafeText(cell), cx + 5, y + 4, {
                width: (colWidths[idx] ?? 80) - 10,
              });
            cx += colWidths[idx] ?? 80;
          });
          doc.y = y + maxH;
        });
        doc.moveDown(0.5);
      };

      // Top Deep Crimson Header Banner
      doc.rect(0, 0, doc.page.width, 76).fill(CRIMSON_HEX);
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(16)
        .text('TRACEMIND', left, 18);
      doc
        .fillColor('#FDE8E8')
        .font('Helvetica')
        .fontSize(9.5)
        .text('Field Operations Intelligence Report', left, 38);
      doc
        .fillColor('#FFFFFF')
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(
          input.isSystemFallback
            ? 'SYSTEM-GENERATED NARRATIVE'
            : `AI-ASSISTED (${(input.model ?? input.provider ?? 'gemini').toUpperCase()})`,
          left,
          24,
          { width, align: 'right' },
        );

      doc.y = 92;
      doc
        .fillColor(TEXT_DARK)
        .font('Helvetica-Bold')
        .fontSize(15)
        .text(toPdfSafeText(input.title), left, doc.y, {
          width,
        });
      doc.moveDown(0.25);
      doc
        .fillColor(TEXT_MUTED)
        .font('Helvetica')
        .fontSize(9)
        .text(
          toPdfSafeText(
            `Scope: ${input.scopeLabel}   |   Period: ${input.periodStartKey} to ${input.periodEndKey} (${input.timezone})   |   Generated: ${input.generatedAt.slice(0, 19).replace('T', ' ')} UTC`,
          ),
          left,
          doc.y,
          { width },
        );

      // Executive Summary Callout
      drawSectionTitle('Executive Summary');
      const execText = toPdfSafeText(input.narrative.executiveSummary);
      const execH = doc.heightOfString(execText, { width: width - 20 }) + 16;
      ensureSpace(execH + 8);
      const execY = doc.y;
      doc.rect(left, execY, width, execH).fill(ROSE_TINT);
      doc.rect(left, execY, 3, execH).fill(CRIMSON_HEX);
      doc
        .fillColor(TEXT_DARK)
        .font('Helvetica')
        .fontSize(9.5)
        .text(execText, left + 12, execY + 8, { width: width - 22 });
      doc.y = execY + execH + 8;

      if (input.narrative.periodComparisonSummary) {
        doc
          .fillColor(TEXT_MUTED)
          .font('Helvetica-Oblique')
          .fontSize(9)
          .text(toPdfSafeText(input.narrative.periodComparisonSummary), left, doc.y, { width });
        doc.moveDown(0.4);
      }

      // KPI Cards Grid (from authoritative snapshot)
      const kpis = (input.snapshot.kpis ?? {}) as Record<
        string,
        { current?: number; previous?: number | null; deltaPercent?: number | null }
      >;
      const kpiCards = [
        { label: 'Total Employees', value: `${kpis.totalEmployees?.current ?? 0}` },
        { label: 'Attendance Rate', value: `${kpis.attendanceRate?.current ?? 0}%` },
        { label: 'Completed Visits', value: `${kpis.completedVisits?.current ?? 0}` },
        { label: 'Visit Verification Rate', value: `${kpis.visitVerificationRate?.current ?? 0}%` },
        { label: 'Assignment Completion', value: `${kpis.assignmentCompletionRate?.current ?? 0}%` },
        { label: 'Overdue Assignments', value: `${kpis.overdueAssignments?.current ?? 0}` },
      ];

      drawSectionTitle('Authoritative Operational KPIs');
      ensureSpace(95);
      const cardGap = 10;
      const cardW = (width - cardGap * 2) / 3;
      const cardH = 42;
      const gridStartY = doc.y;
      kpiCards.forEach((card, idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const cx = left + col * (cardW + cardGap);
        const cy = gridStartY + row * (cardH + 8);
        doc.rect(cx, cy, cardW, cardH).fill('#FFFFFF').strokeColor(BORDER_HEX).lineWidth(0.75).stroke();
        doc.rect(cx, cy, cardW, 3).fill(CRIMSON_HEX);
        doc
          .fillColor(TEXT_MUTED)
          .font('Helvetica')
          .fontSize(8)
          .text(card.label, cx + 8, cy + 8, { width: cardW - 16, ellipsis: true });
        doc
          .fillColor(TEXT_DARK)
          .font('Helvetica-Bold')
          .fontSize(13)
          .text(card.value, cx + 8, cy + 20, { width: cardW - 16 });
      });
      doc.y = gridStartY + Math.ceil(kpiCards.length / 3) * (cardH + 8) + 6;

      // Visual Bar Distribution if visit or attendance distribution exists
      const visitDist = (input.snapshot.visits as { verificationDistribution?: Array<{ status: string; count: number }> } | undefined)?.verificationDistribution;
      const attDist = (input.snapshot.attendance as { statusDistribution?: Array<{ status: string; count: number }> } | undefined)?.statusDistribution;
      const bars = visitDist ?? attDist;
      if (bars && bars.some((b) => b.count > 0)) {
        drawSectionTitle(visitDist ? 'Visit Verification Distribution' : 'Attendance Status Distribution');
        const maxVal = Math.max(1, ...bars.map((b) => b.count));
        for (const item of bars) {
          ensureSpace(18);
          const y = doc.y;
          doc.fillColor(TEXT_DARK).font('Helvetica').fontSize(8.5).text(item.status, left, y + 2, { width: 110 });
          const trackW = width - 170;
          const barW = Math.max(2, Math.round((item.count / maxVal) * trackW));
          doc.rect(left + 115, y + 3, trackW, 9).fill(BG_TINT);
          doc.rect(left + 115, y + 3, barW, 9).fill(CRIMSON_HEX);
          doc
            .fillColor(TEXT_DARK)
            .font('Helvetica-Bold')
            .fontSize(8.5)
            .text(String(item.count), left + 122 + trackW, y + 2, { width: 45, align: 'right' });
          doc.y = y + 16;
        }
      }

      // Narrative Sections
      if (input.narrative.keyFindings.length > 0) {
        drawSectionTitle('Key Operational Findings');
        drawBulletList(input.narrative.keyFindings);
      }
      if (input.narrative.positiveObservations.length > 0) {
        drawSectionTitle('Positive Operational Observations');
        drawBulletList(input.narrative.positiveObservations);
      }
      if (input.narrative.attentionRequired.length > 0) {
        drawSectionTitle('Areas Requiring Attention');
        drawBulletList(input.narrative.attentionRequired);
      }

      // Section Tables grounded directly from snapshot
      const maxTableRows = Math.min(
        40,
        this.configService.get<number>('intelligence.reportMaxExportRows', 1000),
      );

      const attendanceSection = input.snapshot.attendance as {
        employeeBreakdown?: Array<{
          name: string;
          teamName: string;
          presentDays: number;
          lateDays: number;
          absentDays: number;
          attendanceRate: number;
        }>;
      } | undefined;
      if (attendanceSection?.employeeBreakdown && attendanceSection.employeeBreakdown.length > 0) {
        drawSectionTitle('Attendance Breakdown');
        drawTable(
          ['Employee', 'Team', 'Present', 'Late', 'Absent', 'Rate %'],
          attendanceSection.employeeBreakdown.slice(0, maxTableRows).map((r) => [
            r.name,
            r.teamName,
            r.presentDays,
            r.lateDays,
            r.absentDays,
            `${r.attendanceRate}%`,
          ]),
          [width * 0.28, width * 0.24, width * 0.12, width * 0.12, width * 0.12, width * 0.12],
        );
      }

      const visitsSection = input.snapshot.visits as {
        employeeBreakdown?: Array<{
          name: string;
          teamName: string;
          totalVisits: number;
          completedVisits: number;
          verifiedVisits: number;
          flaggedVisits: number;
        }>;
      } | undefined;
      if (visitsSection?.employeeBreakdown && visitsSection.employeeBreakdown.length > 0) {
        drawSectionTitle('Visit Execution Breakdown');
        drawTable(
          ['Employee', 'Team', 'Total', 'Completed', 'Verified', 'Flagged'],
          visitsSection.employeeBreakdown.slice(0, maxTableRows).map((r) => [
            r.name,
            r.teamName,
            r.totalVisits,
            r.completedVisits,
            r.verifiedVisits,
            r.flaggedVisits,
          ]),
          [width * 0.28, width * 0.24, width * 0.12, width * 0.12, width * 0.12, width * 0.12],
        );
      }

      const customerSection = input.snapshot.customers as {
        customerBreakdown?: Array<{
          name: string;
          city: string | null;
          totalVisits: number;
          verifiedVisits: number;
          totalAssignments: number;
        }>;
      } | undefined;
      if (customerSection?.customerBreakdown && customerSection.customerBreakdown.length > 0) {
        drawSectionTitle('Customer Engagement Summary');
        drawTable(
          ['Customer', 'City', 'Total Visits', 'Verified', 'Assignments'],
          customerSection.customerBreakdown.slice(0, maxTableRows).map((c) => [
            c.name,
            c.city ?? '—',
            c.totalVisits,
            c.verifiedVisits,
            c.totalAssignments,
          ]),
          [width * 0.34, width * 0.24, width * 0.14, width * 0.14, width * 0.14],
        );
      }

      const anomaliesSection = input.snapshot.anomalies as {
        items?: Array<{
          ruleCode: string;
          severity: string;
          status: string;
          title: string;
          occurrenceCount: number;
        }>;
      } | undefined;
      if (anomaliesSection?.items && anomaliesSection.items.length > 0) {
        drawSectionTitle('Detected Operational Anomalies');
        drawTable(
          ['Severity', 'Status', 'Title', 'Occ.'],
          anomaliesSection.items.slice(0, 25).map((a) => [
            a.severity,
            a.status,
            a.title,
            a.occurrenceCount,
          ]),
          [width * 0.14, width * 0.16, width * 0.58, width * 0.12],
        );
      }

      const recsSection = input.snapshot.recommendations as {
        items?: Array<{
          priority: string;
          status: string;
          title: string;
        }>;
      } | undefined;
      if (recsSection?.items && recsSection.items.length > 0) {
        drawSectionTitle('Smart Management Recommendations');
        drawTable(
          ['Priority', 'Status', 'Recommendation'],
          recsSection.items.slice(0, 25).map((r) => [r.priority, r.status, r.title]),
          [width * 0.15, width * 0.18, width * 0.67],
        );
      }

      if (input.narrative.managementReviewSuggestions.length > 0) {
        drawSectionTitle('Suggested Management Review Steps');
        drawBulletList(input.narrative.managementReviewSuggestions);
      }

      const allLimits = Array.from(
        new Set([...(input.limitations ?? []), ...(input.narrative.dataLimitations ?? [])]),
      );
      if (allLimits.length > 0) {
        drawSectionTitle('Data Sources & Limitations');
        drawBulletList(allLimits);
      }

      // Consistent Footer & Page X of Y on all pages
      const pageRange = doc.bufferedPageRange();
      for (let i = 0; i < pageRange.count; i += 1) {
        doc.switchToPage(i);
        const origBottomMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0;
        const footerY = doc.page.height - 30;
        doc
          .moveTo(left, footerY - 6)
          .lineTo(right, footerY - 6)
          .strokeColor(BORDER_HEX)
          .lineWidth(0.5)
          .stroke();
        doc
          .fillColor(TEXT_MUTED)
          .font('Helvetica')
          .fontSize(8)
          .text(
            'TraceMind Field Operations Intelligence — Advisory Management Report',
            left,
            footerY,
            { width: width * 0.7, lineBreak: false },
          );
        doc
          .fillColor(TEXT_MUTED)
          .font('Helvetica')
          .fontSize(8)
          .text(`Page ${i + 1} of ${pageRange.count}`, left, footerY, {
            width,
            align: 'right',
            lineBreak: false,
          });
        doc.page.margins.bottom = origBottomMargin;
      }

      doc.end();
    });
  }

  // ==========================================================================
  // EXCEL XLSX RENDERER (exceljs — structured sheets, numeric/date/% formats)
  // ==========================================================================

  private async renderXlsxBuffer(input: RenderReportFileInput): Promise<Buffer> {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'TraceMind Operations Intelligence';
    workbook.created = new Date(input.generatedAt);

    const maxRows = this.configService.get<number>('intelligence.reportMaxExportRows', 1000);

    const styleHeaderRow = (sheet: ExcelJS.Worksheet, headers: string[]) => {
      const row = sheet.addRow(headers.map((h) => sanitizeSpreadsheetText(h)));
      row.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: CRIMSON_ARGB },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      });
      row.height = 22;
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      if (headers.length > 0) {
        sheet.autoFilter = {
          from: { row: 1, column: 1 },
          to: { row: 1, column: headers.length },
        };
      }
    };

    const appendSafeRow = (sheet: ExcelJS.Worksheet, cells: unknown[]) =>
      sheet.addRow(
        cells.map((v) =>
          v === null || v === undefined
            ? 'N/A'
            : typeof v === 'number' || typeof v === 'boolean' || v instanceof Date
              ? v
              : sanitizeSpreadsheetText(v),
        ),
      );

    const autoFitColumns = (sheet: ExcelJS.Worksheet) => {
      sheet.columns?.forEach((col) => {
        let maxLen = 12;
        col.eachCell?.({ includeEmpty: false }, (cell) => {
          const valLen = String(cell.value ?? '').length;
          if (valLen + 3 > maxLen) maxLen = Math.min(48, valLen + 3);
        });
        col.width = maxLen;
      });
    };

    // 1. Summary Worksheet (always present)
    const summarySheet = workbook.addWorksheet('Summary');
    styleHeaderRow(summarySheet, ['Field / Metric', 'Value', 'Unit / Notes']);
    appendSafeRow(summarySheet, ['Report Title', input.title, input.reportType]);
    appendSafeRow(summarySheet, ['Authorized Scope', input.scopeLabel, '']);
    appendSafeRow(summarySheet, [
      'Reporting Period',
      `${input.periodStartKey} to ${input.periodEndKey}`,
      input.timezone,
    ]);
    appendSafeRow(summarySheet, ['Generated At', new Date(input.generatedAt), 'UTC']);
    summarySheet.getCell(`B${summarySheet.rowCount}`).numFmt = 'yyyy-mm-dd hh:mm';
    appendSafeRow(summarySheet, [
      'Narrative Source',
      input.isSystemFallback ? 'System-Generated Fallback' : `Gemini (${input.model ?? 'gemini'})`,
      '',
    ]);

    const kpis = (input.snapshot.kpis ?? {}) as Record<
      string,
      { current?: number; previous?: number | null }
    >;
    const pctEntries: Array<[string, number | undefined]> = [
      ['Attendance Rate', kpis.attendanceRate?.current],
      ['Visit Verification Rate', kpis.visitVerificationRate?.current],
      ['Assignment Completion Rate', kpis.assignmentCompletionRate?.current],
    ];
    for (const [label, val] of pctEntries) {
      const r = appendSafeRow(summarySheet, [label, val !== undefined ? val / 100 : 'N/A', '%']);
      if (val !== undefined) r.getCell(2).numFmt = '0.0%';
    }
    const countEntries: Array<[string, number | undefined]> = [
      ['Total Employees', kpis.totalEmployees?.current],
      ['Completed Visits', kpis.completedVisits?.current],
      ['Overdue Assignments', kpis.overdueAssignments?.current],
    ];
    for (const [label, val] of countEntries) {
      const r = appendSafeRow(summarySheet, [label, val ?? 'N/A', 'count']);
      if (val !== undefined) r.getCell(2).numFmt = '#,##0';
    }
    appendSafeRow(summarySheet, ['Executive Summary', input.narrative.executiveSummary, '']);
    autoFitColumns(summarySheet);

    // 2. Attendance Worksheet (if selected)
    const attendanceSection = input.snapshot.attendance as {
      employeeBreakdown?: Array<{
        employeeCode: string;
        name: string;
        teamName: string;
        recordedDays: number;
        presentDays: number;
        lateDays: number;
        halfDays: number;
        absentDays: number;
        avgWorkingMinutes: number;
        attendanceRate: number;
      }>;
    } | undefined;
    if (attendanceSection?.employeeBreakdown) {
      const sh = workbook.addWorksheet('Attendance');
      styleHeaderRow(sh, [
        'Employee Code',
        'Employee Name',
        'Team',
        'Recorded Days',
        'Present Days',
        'Late Days',
        'Half Days',
        'Absent Days',
        'Avg Working Min',
        'Attendance Rate',
      ]);
      for (const row of attendanceSection.employeeBreakdown.slice(0, maxRows)) {
        const added = appendSafeRow(sh, [
          row.employeeCode,
          row.name,
          row.teamName,
          row.recordedDays,
          row.presentDays,
          row.lateDays,
          row.halfDays,
          row.absentDays,
          row.avgWorkingMinutes,
          row.attendanceRate / 100,
        ]);
        added.getCell(10).numFmt = '0.0%';
      }
      autoFitColumns(sh);
    }

    // 3. Visits Worksheet
    const visitsSection = input.snapshot.visits as {
      employeeBreakdown?: Array<{
        employeeCode: string;
        name: string;
        teamName: string;
        totalVisits: number;
        completedVisits: number;
        verifiedVisits: number;
        flaggedVisits: number;
        withinGeofence: number;
      }>;
    } | undefined;
    if (visitsSection?.employeeBreakdown) {
      const sh = workbook.addWorksheet('Visits');
      styleHeaderRow(sh, [
        'Employee Code',
        'Employee Name',
        'Team',
        'Total Visits',
        'Completed Visits',
        'Verified Visits',
        'Flagged Visits',
        'Within Geofence',
      ]);
      for (const row of visitsSection.employeeBreakdown.slice(0, maxRows)) {
        appendSafeRow(sh, [
          row.employeeCode,
          row.name,
          row.teamName,
          row.totalVisits,
          row.completedVisits,
          row.verifiedVisits,
          row.flaggedVisits,
          row.withinGeofence,
        ]);
      }
      autoFitColumns(sh);
    }

    // 4. Assignments Worksheet
    const assignSection = input.snapshot.assignments as {
      employeeBreakdown?: Array<{
        employeeCode?: string;
        name: string;
        teamName?: string;
        totalAssignments: number;
        completedAssignments: number;
        overdueAssignments?: number;
        completionRate?: number;
      }>;
    } | undefined;
    if (assignSection?.employeeBreakdown) {
      const sh = workbook.addWorksheet('Assignments');
      styleHeaderRow(sh, [
        'Employee',
        'Team',
        'Total Assignments',
        'Completed',
        'Overdue',
        'Completion Rate',
      ]);
      for (const row of assignSection.employeeBreakdown.slice(0, maxRows)) {
        const added = appendSafeRow(sh, [
          row.name,
          row.teamName ?? '—',
          row.totalAssignments,
          row.completedAssignments,
          row.overdueAssignments ?? 0,
          (row.completionRate ?? 0) / 100,
        ]);
        added.getCell(6).numFmt = '0.0%';
      }
      autoFitColumns(sh);
    }

    // 5. Workforce Worksheet
    const workforceSection = input.snapshot.workforce as {
      employeeScorecards?: Array<{
        employeeCode: string;
        name: string;
        teamName: string;
        attendanceRate: number;
        completedVisits: number;
        verificationRate: number;
        completedAssignments: number;
        assignmentCompletionRate: number;
      }>;
    } | undefined;
    if (workforceSection?.employeeScorecards) {
      const sh = workbook.addWorksheet('Workforce');
      styleHeaderRow(sh, [
        'Code',
        'Employee',
        'Team',
        'Attendance %',
        'Completed Visits',
        'Verification %',
        'Completed Tasks',
        'Task Completion %',
      ]);
      for (const row of workforceSection.employeeScorecards.slice(0, maxRows)) {
        const added = appendSafeRow(sh, [
          row.employeeCode,
          row.name,
          row.teamName,
          row.attendanceRate / 100,
          row.completedVisits,
          row.verificationRate / 100,
          row.completedAssignments,
          row.assignmentCompletionRate / 100,
        ]);
        added.getCell(4).numFmt = '0.0%';
        added.getCell(6).numFmt = '0.0%';
        added.getCell(8).numFmt = '0.0%';
      }
      autoFitColumns(sh);
    }

    // 6. Customers Worksheet
    const customerSection = input.snapshot.customers as {
      customerBreakdown?: Array<{
        name: string;
        city: string | null;
        totalVisits: number;
        verifiedVisits: number;
        totalAssignments: number;
      }>;
    } | undefined;
    if (customerSection?.customerBreakdown) {
      const sh = workbook.addWorksheet('Customers');
      styleHeaderRow(sh, ['Customer Name', 'City', 'Total Visits', 'Verified Visits', 'Assignments']);
      for (const c of customerSection.customerBreakdown.slice(0, maxRows)) {
        appendSafeRow(sh, [c.name, c.city ?? 'N/A', c.totalVisits, c.verifiedVisits, c.totalAssignments]);
      }
      autoFitColumns(sh);
    }

    // 7. Anomalies Worksheet
    const anomaliesSection = input.snapshot.anomalies as {
      items?: Array<{
        ruleCode: string;
        category: string;
        severity: string;
        status: string;
        title: string;
        occurrenceCount: number;
        lastDetectedAt: string;
      }>;
    } | undefined;
    if (anomaliesSection?.items) {
      const sh = workbook.addWorksheet('Anomalies');
      styleHeaderRow(sh, ['Rule Code', 'Category', 'Severity', 'Status', 'Title', 'Occurrences', 'Last Detected']);
      for (const a of anomaliesSection.items.slice(0, maxRows)) {
        appendSafeRow(sh, [
          a.ruleCode,
          a.category,
          a.severity,
          a.status,
          a.title,
          a.occurrenceCount,
          new Date(a.lastDetectedAt),
        ]);
        sh.getCell(`G${sh.rowCount}`).numFmt = 'yyyy-mm-dd hh:mm';
      }
      autoFitColumns(sh);
    }

    // 8. Recommendations Worksheet
    const recSection = input.snapshot.recommendations as {
      items?: Array<{
        ruleCode: string;
        category: string;
        priority: string;
        status: string;
        title: string;
        summary: string;
      }>;
    } | undefined;
    if (recSection?.items) {
      const sh = workbook.addWorksheet('Recommendations');
      styleHeaderRow(sh, ['Rule Code', 'Category', 'Priority', 'Status', 'Title', 'Summary']);
      for (const r of recSection.items.slice(0, maxRows)) {
        appendSafeRow(sh, [r.ruleCode, r.category, r.priority, r.status, r.title, r.summary]);
      }
      autoFitColumns(sh);
    }

    // 9. Data Definitions & Limitations Worksheet (always present)
    const defSheet = workbook.addWorksheet('Data Definitions');
    styleHeaderRow(defSheet, ['Metric Key', 'Metric Label', 'Authoritative Formula']);
    const defs = Array.isArray(input.snapshot.metricDefinitions)
      ? (input.snapshot.metricDefinitions as Array<{ key: string; label: string; formula: string }>)
      : [];
    for (const d of defs) {
      appendSafeRow(defSheet, [d.key, d.label, d.formula]);
    }
    for (const lim of input.limitations) {
      appendSafeRow(defSheet, ['LIMITATION', 'Data Limitation', lim]);
    }
    autoFitColumns(defSheet);

    const arrBuf = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrBuf);
  }

  // ==========================================================================
  // FORMULA-SAFE CSV RENDERER
  // ==========================================================================

  private renderCsvBuffer(input: RenderReportFileInput): Buffer {
    const rows: Array<Array<unknown>> = [
      ['Report Title', input.title],
      ['Report Type', input.reportType],
      ['Scope', input.scopeLabel],
      ['Period', `${input.periodStartKey} to ${input.periodEndKey} (${input.timezone})`],
      ['Generated At', input.generatedAt],
      ['Executive Summary', input.narrative.executiveSummary],
      [],
    ];

    const kpis = (input.snapshot.kpis ?? {}) as Record<string, { current?: number }>;
    rows.push(['Metric', 'Current Value']);
    rows.push(['Total Employees', kpis.totalEmployees?.current ?? 'N/A']);
    rows.push(['Attendance Rate (%)', kpis.attendanceRate?.current ?? 'N/A']);
    rows.push(['Completed Visits', kpis.completedVisits?.current ?? 'N/A']);
    rows.push(['Visit Verification Rate (%)', kpis.visitVerificationRate?.current ?? 'N/A']);
    rows.push(['Assignment Completion Rate (%)', kpis.assignmentCompletionRate?.current ?? 'N/A']);
    rows.push(['Overdue Assignments', kpis.overdueAssignments?.current ?? 'N/A']);

    const maxRows = this.configService.get<number>('intelligence.reportMaxExportRows', 1000);
    const attSection = input.snapshot.attendance as {
      employeeBreakdown?: Array<{ name: string; teamName: string; presentDays: number; lateDays: number; absentDays: number; attendanceRate: number }>;
    } | undefined;
    if (attSection?.employeeBreakdown?.length) {
      rows.push([], ['Employee', 'Team', 'Present', 'Late', 'Absent', 'Attendance %']);
      for (const r of attSection.employeeBreakdown.slice(0, maxRows)) {
        rows.push([r.name, r.teamName, r.presentDays, r.lateDays, r.absentDays, r.attendanceRate]);
      }
    }
    const visSection = input.snapshot.visits as {
      employeeBreakdown?: Array<{ name: string; teamName: string; totalVisits: number; completedVisits: number; verifiedVisits: number }>;
    } | undefined;
    if (visSection?.employeeBreakdown?.length) {
      rows.push([], ['Employee', 'Team', 'Total Visits', 'Completed Visits', 'Verified Visits']);
      for (const r of visSection.employeeBreakdown.slice(0, maxRows)) {
        rows.push([r.name, r.teamName, r.totalVisits, r.completedVisits, r.verifiedVisits]);
      }
    }
    const custSection = input.snapshot.customers as {
      customerBreakdown?: Array<{ name: string; city: string | null; totalVisits: number; verifiedVisits: number; totalAssignments: number }>;
    } | undefined;
    if (custSection?.customerBreakdown?.length) {
      rows.push([], ['Customer', 'City', 'Total Visits', 'Verified Visits', 'Assignments']);
      for (const c of custSection.customerBreakdown.slice(0, maxRows)) {
        rows.push([c.name, c.city ?? 'N/A', c.totalVisits, c.verifiedVisits, c.totalAssignments]);
      }
    }

    const anomaliesSection = input.snapshot.anomalies as {
      items?: Array<{ ruleCode: string; severity: string; status: string; title: string }>;
    } | undefined;
    if (anomaliesSection?.items && anomaliesSection.items.length > 0) {
      rows.push([], ['Anomaly Rule', 'Severity', 'Status', 'Title']);
      for (const a of anomaliesSection.items.slice(0, maxRows)) {
        rows.push([a.ruleCode, a.severity, a.status, a.title]);
      }
    }

    const recSection = input.snapshot.recommendations as {
      items?: Array<{ ruleCode: string; priority: string; status: string; title: string }>;
    } | undefined;
    if (recSection?.items && recSection.items.length > 0) {
      rows.push([], ['Recommendation Rule', 'Priority', 'Status', 'Title']);
      for (const r of recSection.items.slice(0, maxRows)) {
        rows.push([r.ruleCode, r.priority, r.status, r.title]);
      }
    }

    const csvString = rows
      .map((line) => line.map((cell) => escapeCsvValue(cell)).join(','))
      .join('\n');

    return Buffer.from(csvString, 'utf8');
  }
}
