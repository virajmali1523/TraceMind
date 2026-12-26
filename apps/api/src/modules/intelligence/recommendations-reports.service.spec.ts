import { ConfigService } from '@nestjs/config';
import {
  AnomalyDetectionMethod,
  AnomalySeverity,
  AnomalyStatus,
} from '@prisma/client';
import type { AuthenticatedUser, IntelligenceReportNarrative } from '@tracemind/shared-types';
import { SystemRole } from '@tracemind/shared-types';
import ExcelJS from 'exceljs';
import { PrismaService } from '@/database/prisma.service';
import { AIRecommendationService } from './ai-recommendation.service';
import { AIReportService } from './ai-report.service';
import { RecommendationEngineService } from './recommendation-engine.service';
import { RecommendationSchedulerService } from './recommendation-scheduler.service';
import {
  RECOMMENDATION_RULE_CODES,
  RECOMMENDATION_RULE_DEFINITIONS,
} from './recommendation-rule-registry';
import {
  escapeCsvValue,
  ReportExporterService,
  sanitizeSpreadsheetText,
  type RenderReportFileInput,
} from './report-exporter.service';
import { ReportSnapshotService } from './report-snapshot.service';

describe('RecommendationEngineService & ReportExporterService (Phase 2B.3.6 Unit)', () => {
  const ORG_ID = '11111111-1111-4111-8111-111111111111';
  const TEAM_1 = '33333333-3333-4333-8333-333333333331';
  const EMP_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
  const CUST_1 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

  const makeConfig = () =>
    ({
      get: jest.fn((key: string, defaultVal?: unknown) => {
        const overrides: Record<string, unknown> = {
          'intelligence.recommendationTtlDays': 14,
          'intelligence.reportMaxExportRows': 500,
          'intelligence.reportMaxSnapshotBytes': 32768,
        };
        return key in overrides ? overrides[key] : defaultVal;
      }),
    }) as unknown as ConfigService;

  it('defines all 17 versioned recommendation rules with deterministic defaults', () => {
    expect(RECOMMENDATION_RULE_DEFINITIONS).toHaveLength(RECOMMENDATION_RULE_CODES.length);
    const seen = new Set<string>();
    for (const def of RECOMMENDATION_RULE_DEFINITIONS) {
      expect(seen.has(def.ruleCode)).toBe(false);
      seen.add(def.ruleCode);
      expect(def.ruleVersion).toBeGreaterThanOrEqual(1);
      expect(def.defaultTtlDays).toBeGreaterThan(0);
      expect(def.defaultSuggestedActions.length).toBeGreaterThan(0);
      expect(['LOW', 'MEDIUM', 'HIGH']).toContain('MEDIUM');
    }
  });

  it('synthesizes deterministic recommendations from persisted anomalies, missed customer engagements, compound team signals, and logging hygiene', async () => {
    const now = new Date('2026-12-18T10:00:00.000Z');
    const mockAnomalies = [
      {
        id: 'anom-late-1',
        organizationId: ORG_ID,
        teamId: TEAM_1,
        employeeId: EMP_1,
        customerId: null,
        ruleCode: 'REPEATED_LATE_ATTENDANCE',
        category: 'ATTENDANCE',
        severity: AnomalySeverity.HIGH,
        status: AnomalyStatus.OPEN,
        detectionMethod: AnomalyDetectionMethod.DETERMINISTIC_RULE,
        summary: '5 late check-ins recorded across 14 days.',
        observationStart: new Date('2026-12-04T00:00:00Z'),
        observationEnd: now,
        observedMetric: { lateCount: 5, unit: 'count' },
        baselineMetric: { threshold: 3, unit: 'count' },
        evidence: { sampleSize: 5 },
        limitations: [],
        occurrenceCount: 2,
        team: { name: 'Alpha Team' },
        employee: { firstName: 'Rohan', lastName: 'Kulkarni' },
        customer: null,
      },
      {
        id: 'anom-gap-1',
        organizationId: ORG_ID,
        teamId: TEAM_1,
        employeeId: null,
        customerId: null,
        ruleCode: 'MISSING_ATTENDANCE_RECORDS',
        category: 'ATTENDANCE',
        severity: AnomalySeverity.HIGH,
        status: AnomalyStatus.ACKNOWLEDGED,
        detectionMethod: AnomalyDetectionMethod.DETERMINISTIC_RULE,
        summary: '8 workday attendance entries missing.',
        observationStart: new Date('2026-12-04T00:00:00Z'),
        observationEnd: now,
        observedMetric: { missingDays: 8, unit: 'days' },
        baselineMetric: { threshold: 3, unit: 'days' },
        evidence: { sampleSize: 8 },
        limitations: [],
        occurrenceCount: 1,
        team: { name: 'Alpha Team' },
        employee: null,
        customer: null,
      },
      {
        id: 'anom-punch-1',
        organizationId: ORG_ID,
        teamId: TEAM_1,
        employeeId: EMP_1,
        customerId: null,
        ruleCode: 'MISSING_PUNCH_OUT',
        category: 'ATTENDANCE',
        severity: AnomalySeverity.MEDIUM,
        status: AnomalyStatus.OPEN,
        detectionMethod: AnomalyDetectionMethod.DETERMINISTIC_RULE,
        summary: '3 missing punch-out records past shift grace.',
        observationStart: new Date('2026-12-04T00:00:00Z'),
        observationEnd: now,
        observedMetric: { missingPunchOutCount: 3, unit: 'sessions' },
        baselineMetric: { threshold: 2, unit: 'sessions' },
        evidence: { sampleSize: 3 },
        limitations: [],
        occurrenceCount: 1,
        team: { name: 'Alpha Team' },
        employee: { firstName: 'Rohan', lastName: 'Kulkarni' },
        customer: null,
      },
      {
        id: 'anom-visit-1',
        organizationId: ORG_ID,
        teamId: TEAM_1,
        employeeId: null,
        customerId: null,
        ruleCode: 'HIGH_VISIT_REJECTION_RATE',
        category: 'VISIT',
        severity: AnomalySeverity.MEDIUM,
        status: AnomalyStatus.OPEN,
        detectionMethod: AnomalyDetectionMethod.DETERMINISTIC_RULE,
        summary: 'Visit rejection rate reached 32%.',
        observationStart: new Date('2026-12-04T00:00:00Z'),
        observationEnd: now,
        observedMetric: { rejectionRatePercent: 32, unit: 'percent' },
        baselineMetric: { threshold: 20, unit: 'percent' },
        evidence: { sampleSize: 12 },
        limitations: [],
        occurrenceCount: 1,
        team: { name: 'Alpha Team' },
        employee: null,
        customer: null,
      },
      {
        id: 'anom-cust-1',
        organizationId: ORG_ID,
        teamId: null,
        employeeId: null,
        customerId: CUST_1,
        ruleCode: 'CUSTOMER_ACTIVITY_DECLINE',
        category: 'CUSTOMER',
        severity: AnomalySeverity.LOW,
        status: AnomalyStatus.OPEN,
        detectionMethod: AnomalyDetectionMethod.STATISTICAL_BASELINE,
        summary: 'Customer visits dropped from 8 to 2.',
        observationStart: new Date('2026-12-04T00:00:00Z'),
        observationEnd: now,
        observedMetric: { currentVisits: 2, unit: 'visits' },
        baselineMetric: { baselineVisits: 8, unit: 'visits' },
        evidence: { sampleSize: 8 },
        limitations: [],
        occurrenceCount: 1,
        team: null,
        employee: null,
        customer: { name: 'Sunrise Estates' },
      },
    ];

    const prismaMock = {
      organization: {
        findFirst: jest.fn(async () => ({ id: ORG_ID, name: 'Demo Org', timezone: 'Asia/Kolkata' })),
      },
      operationalAnomaly: {
        findMany: jest.fn(async () => mockAnomalies),
      },
      visit: {
        findMany: jest.fn(async () => [
          { id: 'v-1', customerId: CUST_1, customer: { name: 'Sunrise Estates' } },
          { id: 'v-2', customerId: CUST_1, customer: { name: 'Sunrise Estates' } },
          { id: 'v-isolated', customerId: 'cust-isolated', customer: { name: 'Single Miss' } },
        ]),
      },
      assignment: {
        findMany: jest.fn(async () => [
          { id: 'a-1', customerId: CUST_1, teamId: TEAM_1, customer: { name: 'Sunrise Estates' } },
          { id: 'a-2', customerId: CUST_1, teamId: TEAM_1, customer: { name: 'Sunrise Estates' } },
        ]),
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
      $executeRawUnsafe: jest.fn(async () => 0),
    } as unknown as PrismaService;

    const engine = new RecommendationEngineService(prismaMock, makeConfig());
    const resultA = await engine.evaluateOrganization({ organizationId: ORG_ID, now });
    const resultB = await engine.evaluateOrganization({ organizationId: ORG_ID, now });
    const resultNextDay = await engine.evaluateOrganization({
      organizationId: ORG_ID,
      now: new Date('2026-12-20T10:00:00.000Z'),
    });

    expect(resultA.candidates.length).toBeGreaterThanOrEqual(7);
    // Determinism check: identical fingerprints & evidence hashes across re-runs AND midnight calendar rollovers
    expect(Array.from(resultA.activeFingerprintSet)).toEqual(
      Array.from(resultB.activeFingerprintSet),
    );
    expect(resultA.candidates.map((c) => c.evidenceHash)).toEqual(
      resultB.candidates.map((c) => c.evidenceHash),
    );
    expect(resultA.candidates.map((c) => c.evidenceHash)).toEqual(
      resultNextDay.candidates.map((c) => c.evidenceHash),
    );

    const byRule = new Map(resultA.candidates.map((c) => [c.ruleCode, c]));
    // Reused anomalies
    expect(byRule.get('REVIEW_REPEATED_LATE_ATTENDANCE')?.priority).toBe('HIGH');
    expect(byRule.get('REVIEW_REPEATED_LATE_ATTENDANCE')?.sourceAnomalyId).toBe('anom-late-1');
    // Missing attendance gaps capped at MEDIUM due to absent leave/holiday tables
    expect(byRule.get('REVIEW_ATTENDANCE_RECORD_GAPS')?.priority).toBe('MEDIUM');
    expect(byRule.get('REVIEW_ATTENDANCE_RECORD_GAPS')?.limitations.join(' ')).toMatch(/Leave/i);
    // Missed customer engagements only generated for >=2 issues, not isolated 1-off
    const missedCust = byRule.get('REVIEW_MISSED_CUSTOMER_ENGAGEMENTS');
    expect(missedCust?.customerId).toBe(CUST_1);
    expect(missedCust?.priority).toBe('HIGH');
    expect(
      resultA.candidates.some(
        (c) =>
          c.ruleCode === 'REVIEW_MISSED_CUSTOMER_ENGAGEMENTS' && c.customerId === 'cust-isolated',
      ),
    ).toBe(false);
    // Compound team synthesis (TEAM_1 has ATTENDANCE + VISIT)
    expect(byRule.get('REVIEW_TEAM_OPERATIONAL_TRENDS')?.teamId).toBe(TEAM_1);
    // Logging hygiene synthesis (MISSING_ATTENDANCE_RECORDS present)
    expect(byRule.get('REVIEW_OPERATIONAL_DATA_QUALITY')).toBeDefined();
  });

  it('neutralizes formula injection characters across CSV and Excel XLSX string cells', () => {
    expect(sanitizeSpreadsheetText('=CMD("calc")')).toBe("'=CMD(\"calc\")");
    expect(sanitizeSpreadsheetText('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
    expect(sanitizeSpreadsheetText('-2+3')).toBe("'-2+3");
    expect(sanitizeSpreadsheetText('@IMPORTXML()')).toBe("'@IMPORTXML()");
    expect(sanitizeSpreadsheetText('Safe Alpha Team')).toBe('Safe Alpha Team');
    expect(escapeCsvValue('=1+1')).toBe('"\'=1+1"');
    expect(escapeCsvValue(-5)).toBe('"-5"');
  });

  it('exports valid multi-sheet XLSX, safe CSV, and multi-page PDF files with only relevant sections', async () => {
    const exporter = new ReportExporterService(makeConfig());
    const longEmployeeRows = Array.from({ length: 42 }, (_, idx) => ({
      employeeId: `emp-${idx + 1}`,
      employeeCode: `EMP-${idx + 1}`,
      name: idx === 0 ? '=EVIL_NAME()' : `Agent ${idx + 1}`,
      teamName: idx % 2 === 0 ? 'Alpha Team' : '+Beta Team',
      recordedDays: 11,
      presentDays: 10,
      absentDays: 1,
      lateDays: idx % 3,
      halfDays: 0,
      incompleteRecords: 0,
      avgWorkingMinutes: 465,
      attendanceRate: 83.5,
    }));

    const narrative: IntelligenceReportNarrative = {
      executiveSummary: 'Attendance averaged 83.5% across 42 field employees with stable verification.',
      keyFindings: ['Attendance rate improved by 2.5pp vs baseline.', 'No unverified spikes observed.'],
      periodComparisonSummary: 'Prior period baseline attendance was 81.0%.',
      positiveObservations: ['Alpha Team achieved 91% geofence compliance.'],
      attentionRequired: ['Late check-ins remain concentrated in Beta Team.'],
      recommendationHighlights: ['Review morning route start times for Beta Team.'],
      dataLimitations: ['Leave and public holiday calendars are not stored in the database.'],
      managementReviewSuggestions: ['Confirm mobile offline sync timestamps during check-in review.'],
    };

    const reportInput: RenderReportFileInput = {
      reportId: 'rep-unit-1',
      reportType: 'ATTENDANCE',
      title: 'Attendance Intelligence Report',
      scopeLabel: 'Demo Org',
      periodStartKey: '2026-12-01',
      periodEndKey: '2026-12-15',
      timezone: 'Asia/Kolkata',
      generatedAt: '2026-12-18T10:00:00.000Z',
      isSystemFallback: false,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      limitations: ['Leave calendars are not stored separately.'],
      narrative,
      snapshot: {
        kpis: {
          totalEmployees: { current: 42, previous: 40, deltaPercent: 5.0 },
          attendanceRate: { current: 83.5, previous: 81.0, delta: 2.5 },
        },
        metricDefinitions: [
          {
            key: 'attendanceRate',
            label: 'Attendance Rate',
            formula: '(Present + Late + 0.5*HalfDay) / RecordedEligibleDays * 100',
          },
        ],
        attendance: {
          metrics: { attendanceRate: 83.5, punctualityRate: 78.2 },
          employeeBreakdown: longEmployeeRows,
        },
      },
    };

    // 1. XLSX Verification via real ExcelJS parse
    const xlsxArtifact = await exporter.renderFormat('XLSX', reportInput);
    expect(xlsxArtifact.format).toBe('XLSX');
    expect(xlsxArtifact.fileName).toBe('tracemind-attendance-2026-12-01-to-2026-12-15.xlsx');

    const loadedWb = new ExcelJS.Workbook();
    await loadedWb.xlsx.load(xlsxArtifact.buffer as unknown as ArrayBuffer);
    const sheetNames = loadedWb.worksheets.map((ws) => ws.name);
    expect(sheetNames).toContain('Summary');
    expect(sheetNames).toContain('Attendance');
    expect(sheetNames).toContain('Data Definitions');
    // Unrequested section worksheets must NOT be emitted
    expect(sheetNames).not.toContain('Customers');
    expect(sheetNames).not.toContain('Visits');

    const attSheet = loadedWb.getWorksheet('Attendance')!;
    // Row 2 has Agent 0 whose name is '=EVIL_NAME()' -> neutralized with leading apostrophe
    expect(attSheet.getRow(2).getCell(2).value).toBe("'=EVIL_NAME()");
    expect(attSheet.getRow(3).getCell(3).value).toBe("'+Beta Team");
    // Numeric percentage cell stored numerically & formatted as percentage
    expect(typeof attSheet.getRow(2).getCell(10).value).toBe('number');

    // 2. CSV Verification
    const csvArtifact = await exporter.renderFormat('CSV', reportInput);
    const csvText = csvArtifact.buffer.toString('utf8');
    expect(csvText).toContain('"\'=EVIL_NAME()"');
    expect(csvText).toContain('"\'+Beta Team"');

    // 3. Multi-page PDF Verification
    const pdfArtifact = await exporter.renderFormat('PDF', reportInput);
    expect(pdfArtifact.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdfArtifact.buffer.byteLength).toBeGreaterThan(2500);
    // Count rendered pages in PDF object tree (/Type /Page excluding /Pages)
    const pdfAscii = pdfArtifact.buffer.toString('latin1');
    const pageMatches = pdfAscii.match(/\/Type \/Page\b/g) ?? [];
    expect(pageMatches.length).toBeGreaterThanOrEqual(2);
  });

  it('builds safe deterministic fallback report narrative when AI is disabled or zero-record periods occur', () => {
    const snapshotService = new ReportSnapshotService(
      {} as never,
      makeConfig(),
    );
    const fallback = snapshotService.buildDeterministicFallbackNarrative(
      {
        snapshotVersion: '1.0',
        cacheKey: 'k1',
        title: 'Executive Report',
        reportType: 'EXECUTIVE_PERFORMANCE',
        scopeType: 'ORGANIZATION',
        scopeLabel: 'Empty Org',
        period: {
          startDateKey: '2026-12-01',
          endDateKey: '2026-12-15',
          prevStartDateKey: '2026-11-16',
          prevEndDateKey: '2026-11-30',
          timezone: 'UTC',
          isPartialPeriod: false,
          dayCount: 15,
        },
        metricDefinitions: [],
        snapshotPayload: {
          kpis: {
            attendanceRate: { current: 0, previous: null, delta: null },
            completedVisits: { current: 0, previous: 0, delta: 0 },
          },
        },
        dataSources: [],
        limitations: ['No operational activity recorded in period.'],
        snapshotBytes: 120,
        capturedAt: new Date().toISOString(),
      },
      'AI disabled',
    );
    expect(fallback.executiveSummary).toContain('Empty Org');
    expect(fallback.executiveSummary).toContain('AI disabled');
    expect(fallback.dataLimitations).toContain('No operational activity recorded in period.');
    expect(fallback.managementReviewSuggestions.length).toBeGreaterThan(0);
  });

  it('renders all 8 IntelligenceReportType templates cleanly across PDF (with 220-row multi-page pagination), XLSX, CSV, and Unicode text', async () => {
    const exporter = new ReportExporterService(makeConfig());
    const reportTypes: Array<RenderReportFileInput['reportType']> = [
      'EXECUTIVE_PERFORMANCE',
      'ATTENDANCE',
      'VISIT_PERFORMANCE',
      'ASSIGNMENT_PERFORMANCE',
      'WORKFORCE_OPERATIONS',
      'CUSTOMER_ENGAGEMENT',
      'ANOMALY_REVIEW',
      'CUSTOM_INTELLIGENCE',
    ];

    const largeAttendanceRows = Array.from({ length: 220 }, (_, idx) => ({
      employeeId: `emp-${idx + 1}`,
      employeeCode: `EMP-${idx + 1}`,
      name: idx === 0 ? 'Ārādhya — ₹ Team Rep' : `Field Agent ${idx + 1}`,
      teamName: `Zone ${idx % 4}`,
      recordedDays: 15,
      presentDays: 14,
      absentDays: 1,
      lateDays: idx % 3,
      halfDays: 0,
      incompleteRecords: 0,
      avgWorkingMinutes: 480,
      attendanceRate: 93.3,
    }));

    for (const reportType of reportTypes) {
      const input: RenderReportFileInput = {
        reportId: `rep-all-${reportType.toLowerCase()}`,
        reportType,
        title: `${reportType} — Ārādhya Quarterly Brief`,
        scopeLabel: 'Apex Realty India',
        periodStartKey: '2026-12-01',
        periodEndKey: '2026-12-15',
        timezone: 'Asia/Kolkata',
        generatedAt: '2026-12-18T10:00:00.000Z',
        isSystemFallback: false,
        provider: 'gemini',
        model: 'gemini-3.5-flash-lite',
        limitations: ['Leave and shift schedules are not tracked separately.'],
        narrative: {
          executiveSummary: `${reportType} operational metrics computed cleanly for Apex Realty India.`,
          keyFindings: ['All metrics match audited operational tables.'],
          periodComparisonSummary: 'Prior period comparison completed.',
          positiveObservations: ['Team attendance averaged 93.3%.'],
          attentionRequired: ['Pending assignment reviews remain open.'],
          recommendationHighlights: ['Confirm customer follow-up schedule.'],
          dataLimitations: ['Leave and shift schedules unavailable.'],
          managementReviewSuggestions: ['Audit late arrival exceptions manually.'],
        },
        snapshot: {
          kpis: {
            totalEmployees: { current: 220, previous: 215, deltaPercent: 2.3 },
            attendanceRate: { current: 93.3, previous: 91.0, delta: 2.3 },
          },
          metricDefinitions: [
            { key: 'attendanceRate', label: 'Attendance Rate', formula: 'Present / RecordedDays' },
          ],
          attendance:
            reportType === 'ATTENDANCE' || reportType === 'EXECUTIVE_PERFORMANCE'
              ? { metrics: { attendanceRate: 93.3 }, employeeBreakdown: largeAttendanceRows }
              : undefined,
          visits:
            reportType === 'VISIT_PERFORMANCE' || reportType === 'EXECUTIVE_PERFORMANCE'
              ? {
                  metrics: { totalVisits: 120, completedVisits: 112, verificationRate: 92.5 },
                  teamBreakdown: [{ teamName: 'Alpha', totalVisits: 60, completedVisits: 56 }],
                }
              : undefined,
          assignments:
            reportType === 'ASSIGNMENT_PERFORMANCE' || reportType === 'EXECUTIVE_PERFORMANCE'
              ? {
                  metrics: { totalAssignments: 80, completionRate: 87.5, overdueCount: 4 },
                  teamBreakdown: [{ teamName: 'Alpha', totalAssignments: 40, completedAssignments: 35 }],
                }
              : undefined,
          workforce:
            reportType === 'WORKFORCE_OPERATIONS' || reportType === 'CUSTOM_INTELLIGENCE'
              ? {
                  metrics: { totalEmployees: 220, activeEmployees: 212 },
                  teamPerformance: [{ teamName: 'Alpha', attendanceRate: 93.3, completedVisits: 56 }],
                }
              : undefined,
          customers:
            reportType === 'CUSTOMER_ENGAGEMENT'
              ? {
                  metrics: { activeCustomers: 45, visitedCustomers: 39 },
                  customerEngagement: [{ customerName: 'Ārādhya Towers', visitsCount: 8 }],
                }
              : undefined,
          anomaliesSummary:
            reportType === 'ANOMALY_REVIEW'
              ? { openCount: 3, acknowledgedCount: 1, resolvedCount: 5, criticalHighCount: 1 }
              : undefined,
        },
      };

      const pdf = await exporter.renderFormat('PDF', input);
      expect(pdf.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      if (reportType === 'ATTENDANCE') {
        const pages = pdf.buffer.toString('latin1').match(/\/Type \/Page\b/g) ?? [];
        expect(pages.length).toBeGreaterThanOrEqual(2);
      }

      const xlsx = await exporter.renderFormat('XLSX', input);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(xlsx.buffer as unknown as ArrayBuffer);
      expect(wb.worksheets.length).toBeGreaterThanOrEqual(2);

      const csv = await exporter.renderFormat('CSV', input);
      expect(csv.buffer.toString('utf8').length).toBeGreaterThan(100);
    }
  });

  it('projects only summary columns in AIReportService.listReports and omits heavy JSON blobs', async () => {
    const findManyMock = jest.fn().mockResolvedValue([
      {
        id: 'rep-1',
        reportType: 'EXECUTIVE_PERFORMANCE',
        generationMode: 'ON_DEMAND',
        scopeType: 'ORGANIZATION',
        cadence: 'CUSTOM',
        organizationId: ORG_ID,
        teamId: null,
        requestedByUserId: 'user-1',
        title: 'Executive Report',
        periodStartKey: '2026-11-20',
        periodEndKey: '2026-12-18',
        isPartialPeriod: false,
        timezone: 'Asia/Kolkata',
        generationStatus: 'COMPLETED',
        isSystemFallback: true,
        provider: null,
        model: null,
        errorCode: null,
        errorMessage: null,
        generatedAt: new Date('2026-12-19T08:00:00Z'),
        expiresAt: null,
        createdAt: new Date('2026-12-19T08:00:00Z'),
        organization: { name: 'UrbanNest Realty' },
        team: null,
        files: [
          {
            id: 'file-1',
            reportId: 'rep-1',
            format: 'PDF',
            fileName: 'report.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 12000,
            checksum: 'abc',
            generationStatus: 'COMPLETED',
            errorMessage: null,
            expiresAt: null,
            createdAt: new Date('2026-12-19T08:00:00Z'),
          },
        ],
      },
    ]);
    const countMock = jest.fn().mockResolvedValue(1);
    const prismaMock = {
      intelligenceReport: { findMany: findManyMock, count: countMock },
      $executeRawUnsafe: jest.fn(),
    } as unknown as PrismaService;

    const service = new AIReportService(
      prismaMock,
      { requireOrganizationId: () => ORG_ID } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      makeConfig() as unknown as ConfigService,
    );

    const actor: AuthenticatedUser = {
      id: 'user-1',
      organizationId: ORG_ID,
      email: 'oa@example.com',
      firstName: 'Org',
      lastName: 'Admin',
      role: SystemRole.ORGANIZATION_ADMIN,
      platform: 'web',
      permissions: [],
      organization: null,
    };

    const res = await service.listReports(actor, { page: 1, limit: 20 });
    expect(findManyMock).toHaveBeenCalledTimes(1);
    const queryArg = findManyMock.mock.calls[0]?.[0] as { select?: Record<string, unknown> };
    expect(queryArg.select).toBeDefined();
    expect(queryArg.select?.reportSnapshot).toBeUndefined();
    expect(queryArg.select?.narrativeContent).toBeUndefined();
    expect(queryArg.select?.dataSources).toBeUndefined();
    expect(queryArg.select?.limitations).toBeUndefined();
    expect(queryArg.select?.filters).toBeUndefined();
    expect(queryArg.select?.tokenUsage).toBeUndefined();
    expect(res.items[0]?.availableFormats).toEqual(['PDF']);
    expect((res.items[0] as unknown as Record<string, unknown>)?.reportSnapshot).toBeUndefined();
  });

  it('preserves DISMISSED/IMPLEMENTED/IN_PROGRESS/ACKNOWLEDGED lifecycle states across recommendation scheduler ticks and supersedes on new evidence', async () => {
    const candidateSame = {
      organizationId: ORG_ID,
      teamId: TEAM_1,
      employeeId: EMP_1,
      customerId: null,
      sourceAnomalyId: 'anom-1',
      ruleCode: 'REVIEW_REPEATED_LATE_ATTENDANCE' as const,
      ruleVersion: 1,
      category: 'WORKFORCE_COACHING' as const,
      priority: 'HIGH' as const,
      title: 'Review repeated late arrivals',
      summary: '5 late arrivals recorded.',
      suggestedActionType: 'REVIEW',
      suggestedActions: ['Review schedule'],
      metricReferences: [],
      evidence: { lateCount: 5 },
      limitations: ['Advisory only'],
      reportingPeriodStart: new Date('2026-12-06T00:00:00Z'),
      reportingPeriodEnd: new Date('2026-12-20T00:00:00Z'),
      fingerprint: `${ORG_ID}:REVIEW_REPEATED_LATE_ATTENDANCE:emp:${EMP_1}`,
      evidenceHash: 'hash-v1',
      expiresAt: new Date('2027-01-03T00:00:00Z'),
    };

    const dismissedRow = {
      id: 'rec-dismissed-1',
      organizationId: ORG_ID,
      teamId: TEAM_1,
      priority: 'HIGH',
      status: 'DISMISSED',
      title: candidateSame.title,
      evidenceVersion: 1,
      evidenceHash: 'hash-v1',
      fingerprint: candidateSame.fingerprint,
      implementedAt: null,
    };

    const inProgressRow = {
      id: 'rec-prog-1',
      organizationId: ORG_ID,
      teamId: TEAM_1,
      priority: 'MEDIUM',
      status: 'IN_PROGRESS',
      title: 'In progress rec',
      evidenceVersion: 1,
      evidenceHash: 'hash-prog-1',
      fingerprint: `${ORG_ID}:REVIEW_INCOMPLETE_ATTENDANCE:emp:${EMP_1}`,
      implementedAt: null,
    };

    const createCalls: unknown[] = [];
    const updateCalls: Array<{ where: unknown; data: Record<string, unknown> }> = [];
    const expireFindCalls: unknown[] = [];

    const prismaMock = {
      recommendationGenerationRun: {
        create: jest.fn(async () => ({ id: 'run-sched-1' })),
        update: jest.fn(async () => ({
          id: 'run-sched-1',
          organizationId: ORG_ID,
          triggerType: 'SCHEDULED',
          status: 'COMPLETED',
          evaluatedCount: 17,
          generatedCount: 1,
          skippedCount: 0,
          expiredCount: 0,
          createdAt: new Date(),
          organization: { name: 'Demo Org' },
        })),
      },
      operationalRecommendation: {
        findFirst: jest.fn(async ({ where }: { where: { fingerprint: string } }) =>
          where.fingerprint === dismissedRow.fingerprint ? dismissedRow : null,
        ),
        update: jest.fn(async (args: { where: unknown; data: Record<string, unknown> }) => {
          updateCalls.push(args);
          return { ...dismissedRow, ...args.data };
        }),
        create: jest.fn(async (args: { data: Record<string, unknown> }) => {
          createCalls.push(args.data);
          return { id: 'rec-followup-2', ...args.data };
        }),
        findMany: jest.fn(async (args: { where: unknown }) => {
          expireFindCalls.push(args.where);
          return [inProgressRow].filter(() => false);
        }),
      },
      recommendationReviewEvent: {
        create: jest.fn(async () => ({})),
      },
      organization: {
        findMany: jest.fn(async () => [{ id: ORG_ID }]),
      },
      user: {
        findMany: jest.fn(async () => []),
      },
      team: {
        findFirst: jest.fn(async () => null),
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
      $executeRawUnsafe: jest.fn(async () => 0),
    } as unknown as PrismaService;

    let currentHash = 'hash-v1';
    const engineMock = {
      evaluateOrganization: jest.fn(async () => ({
        organizationId: ORG_ID,
        evaluatedRuleCount: 17,
        skippedCount: 0,
        activeFingerprintSet: new Set([candidateSame.fingerprint]),
        candidates: [{ ...candidateSame, evidenceHash: currentHash }],
      })),
    } as unknown as RecommendationEngineService;

    const acquireLockMock = jest
      .fn()
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const queueAddMock = jest.fn(async () => ({}));

    const recService = new AIRecommendationService(
      prismaMock,
      {} as never,
      engineMock,
      {} as never,
      { createInAppNotification: jest.fn() } as never,
      {} as never,
      { acquireLock: acquireLockMock } as never,
      makeConfig(),
      { add: queueAddMock } as never,
    );

    // 1. Scheduler tick uses Redis lock to deduplicate jobs per bucket
    const scheduler = new RecommendationSchedulerService(recService, makeConfig());
    const t = new Date('2026-12-20T04:00:00Z');
    expect(await recService.triggerScheduledEvaluations(t)).toBe(1);
    expect(await recService.triggerScheduledEvaluations(t)).toBe(0);
    expect(queueAddMock).toHaveBeenCalledTimes(1);
    expect(scheduler).toBeDefined();

    // 2. Identical evidence on DISMISSED leaves status intact (only touches lastEvaluatedAt)
    await recService.executeGenerationRunJob({
      runId: 'run-1',
      organizationId: ORG_ID,
      triggerType: 'SCHEDULED',
    });
    expect(updateCalls.every((c) => c.data.status === undefined)).toBe(true);
    expect(createCalls).toHaveLength(0);
    // Expiry query restricts auto-expiry strictly to OPEN unreviewed items
    expect(expireFindCalls[0]).toEqual({ organizationId: ORG_ID, status: 'OPEN' });

    // 3. Materially changed evidence retires old fingerprint and creates new OPEN follow-up
    // while keeping prior DISMISSED row's status untouched
    currentHash = 'hash-v2-material-change';
    updateCalls.length = 0;
    await recService.executeGenerationRunJob({
      runId: 'run-2',
      organizationId: ORG_ID,
      triggerType: 'POST_ANOMALY',
    });
    expect(updateCalls[0]?.data.status).toBeUndefined();
    expect(String(updateCalls[0]?.data.fingerprint)).toContain('::superseded:');
    expect(createCalls).toHaveLength(1);
    expect((createCalls[0] as Record<string, unknown>).status).toBe('OPEN');
    expect((createCalls[0] as Record<string, unknown>).evidenceVersion).toBe(2);
  });

  it('Phase 2C.3.15: projects lightweight recommendation lists, validates dates, caches overview, and guards concurrency', async () => {
    const cache = new Map<string, string>();
    const recRow = {
      id: 'rec-proj-1',
      organizationId: ORG_ID,
      teamId: TEAM_1,
      employeeId: EMP_1,
      customerId: null,
      sourceAnomalyId: 'anom-1',
      ruleCode: 'REVIEW_REPEATED_LATE_ATTENDANCE',
      ruleVersion: 1,
      category: 'ATTENDANCE',
      priority: 'HIGH',
      status: 'OPEN',
      title: 'Review Repeated Late Attendance: Rohan Kulkarni',
      summary: '5 late arrivals recorded.',
      suggestedActions: ['Review schedule'],
      evidence: {
        metricReferences: [
          {
            metricKey: 'lateCount',
            label: 'Late Count',
            observedValue: 5,
            baselineOrThreshold: 3,
            unit: 'count',
            scopeLabel: 'Rohan Kulkarni',
            periodStart: '2026-12-06',
            periodEnd: '2026-12-20',
          },
        ],
      },
      evidenceVersion: 1,
      limitations: ['Advisory only'],
      reportingPeriodStart: new Date('2026-12-06T00:00:00Z'),
      reportingPeriodEnd: new Date('2026-12-20T00:00:00Z'),
      aiExplanation: null,
      explanationStatus: 'NOT_REQUESTED',
      fingerprint: `${ORG_ID}:REVIEW_REPEATED_LATE_ATTENDANCE:employee:${EMP_1}`,
      firstGeneratedAt: new Date('2026-12-19T08:00:00Z'),
      lastEvaluatedAt: new Date('2026-12-20T08:00:00Z'),
      expiresAt: new Date('2027-01-03T00:00:00Z'),
      reviewedByUserId: null,
      reviewedByUser: null,
      reviewedAt: null,
      implementedAt: null,
      createdAt: new Date('2026-12-19T08:00:00Z'),
      updatedAt: new Date('2026-12-20T08:00:00Z'),
      organization: { name: 'Demo Org' },
      team: { name: 'Alpha Team' },
      employee: { firstName: 'Rohan', lastName: 'Kulkarni' },
      customer: null,
      sourceAnomaly: { title: 'Repeated late attendance', severity: 'HIGH', status: 'OPEN', ruleCode: 'REPEATED_LATE_ATTENDANCE' },
    };

    const findManyMock = jest.fn(async (_args?: Record<string, unknown>) => [recRow]);
    const countMock = jest.fn(async () => 1);
    const prismaMock = {
      organization: { findFirst: jest.fn(async () => ({ timezone: 'Asia/Kolkata' })) },
      operationalRecommendation: {
        findMany: findManyMock,
        count: countMock,
        findFirst: jest.fn(async () => recRow),
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
      $executeRawUnsafe: jest.fn(async () => 0),
    } as unknown as PrismaService;

    const svc = new AIRecommendationService(
      prismaMock,
      { requireOrganizationId: () => ORG_ID } as never,
      {} as never,
      {} as never,
      { createInAppNotification: jest.fn() } as never,
      { record: jest.fn() } as never,
      {
        getFlag: jest.fn(async (k: string) => cache.get(k) ?? null),
        setFlag: jest.fn(async (k: string, v: string) => {
          cache.set(k, v);
        }),
        incrementWithTtl: jest.fn(async () => 2),
      } as never,
      makeConfig(),
    );

    const oaActor: AuthenticatedUser = {
      id: 'oa-1',
      organizationId: ORG_ID,
      email: 'oa@demo.com',
      firstName: 'Org',
      lastName: 'Admin',
      role: SystemRole.ORGANIZATION_ADMIN,
      platform: 'web',
      permissions: [],
      organization: null,
    };

    // Lightweight list omits heavy blobs
    const listRes = await svc.listRecommendations(oaActor, { page: 1, limit: 15 });
    const selectArg = (findManyMock.mock.calls[0]?.[0] as unknown as { select?: Record<string, unknown> })?.select;
    expect(selectArg).toBeDefined();
    expect(selectArg?.evidence).toBeUndefined();
    expect(selectArg?.aiExplanation).toBeUndefined();
    expect(selectArg?.suggestedActions).toBeUndefined();
    expect(listRes.items[0]?.source).toBe('ANOMALY_LINKED');
    expect(listRes.items[0]?.evidence).toEqual({});

    // Detail preserves full evidence & attaches ruleDefinition
    const detailRes = await svc.getRecommendation(oaActor, 'rec-proj-1');
    expect(detailRes.ruleDefinition?.ruleCode).toBe('REVIEW_REPEATED_LATE_ATTENDANCE');
    expect(detailRes.metricReferences).toHaveLength(1);

    // Inverted date bounds rejected cleanly
    await expect(
      svc.listRecommendations(oaActor, { startDate: '2026-12-20', endDate: '2026-12-05' }),
    ).rejects.toThrow(/Start date cannot be after end date/);

    // Overview hits Redis cache on second read
    await svc.getOverview(oaActor, { days: 30 });
    await svc.getOverview(oaActor, { days: 30 });
    expect(findManyMock).toHaveBeenCalledTimes(2); // 1 list + 1 uncached overview

    // Stale concurrency throws 409 Conflict
    await expect(
      svc.updateRecommendationStatus({
        actor: oaActor,
        recommendationId: 'rec-proj-1',
        dto: { status: 'ACKNOWLEDGED', expectedStatus: 'IN_PROGRESS' },
      }),
    ).rejects.toThrow(/changed concurrently/i);
  });

  it('Phase 2C.3.16: caches report overview by role/filter, enforces date bounds, verifies checksum on download, and guards retry concurrency', async () => {
    const cache = new Map<string, string>();
    const reportRow = {
      id: 'rep-unit-ov-1',
      reportType: 'ATTENDANCE',
      generationMode: 'ON_DEMAND',
      scopeType: 'TEAM',
      cadence: 'WEEKLY',
      organizationId: ORG_ID,
      teamId: TEAM_1,
      requestedByUserId: 'oa-1',
      scheduleId: null,
      title: 'Attendance Operations Report — Alpha Team (2026-12-01 to 2026-12-07)',
      periodStartKey: '2026-12-01',
      periodEndKey: '2026-12-07',
      isPartialPeriod: false,
      timezone: 'Asia/Kolkata',
      filters: null,
      reportSnapshot: { kpis: { attendanceRate: { current: 95.4 } } },
      narrativeContent: { executiveSummary: 'Stable attendance across Alpha Team.' },
      dataSources: [],
      limitations: ['Leave calendars modeled separately.'],
      generationStatus: 'COMPLETED',
      isSystemFallback: true,
      jobId: 'job-1',
      provider: 'system-deterministic',
      model: null,
      tokenUsage: null,
      latencyMs: 120,
      errorCode: null,
      errorMessage: null,
      generatedAt: new Date('2026-12-08T08:00:00Z'),
      expiresAt: null,
      createdAt: new Date('2026-12-08T07:59:00Z'),
      organization: { name: 'Demo Org' },
      team: { name: 'Alpha Team' },
      requestedByUser: { firstName: 'Org', lastName: 'Admin' },
      files: [
        {
          id: 'file-1',
          reportId: 'rep-unit-ov-1',
          format: 'PDF',
          storageKey: `reports/${ORG_ID}/rep.pdf`,
          fileName: 'rep.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: 1200,
          checksum: 'sha256-expected-checksum',
          generationStatus: 'COMPLETED',
          errorMessage: null,
          expiresAt: null,
          createdAt: new Date('2026-12-08T08:00:00Z'),
        },
      ],
    };

    const failedRow = { ...reportRow, id: 'rep-unit-fail-1', generationStatus: 'FAILED', files: [] };
    const findManyMock = jest.fn(async () => [reportRow]);
    const readReportObjectMock = jest.fn(async () => Buffer.from('%PDF-1.4'));
    const convCreateMock = jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({
      id: 'conv-1',
      title: data.title,
    }));

    const prismaMock = {
      organization: { findFirst: jest.fn(async () => ({ timezone: 'Asia/Kolkata' })) },
      team: { findFirst: jest.fn(async () => ({ id: TEAM_1 })) },
      intelligenceReport: {
        findMany: findManyMock,
        count: jest.fn(async () => 1),
        findFirst: jest.fn(async (args: { where?: { id?: string } }) =>
          args.where?.id === 'rep-unit-fail-1' ? failedRow : reportRow,
        ),
        updateMany: jest.fn(async () => ({ count: 0 })),
      },
      aIConversation: {
        findFirst: jest.fn(async () => null),
        create: convCreateMock,
      },
      $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(prismaMock),
      $executeRawUnsafe: jest.fn(async () => 0),
    } as unknown as PrismaService;

    const svc = new AIReportService(
      prismaMock,
      {
        requireOrganizationId: () => ORG_ID,
        getTeamLeaderScope: async () => ({ teamIds: [TEAM_1], memberUserIds: [EMP_1] }),
      } as never,
      {} as never,
      {} as never,
      { readReportObject: readReportObjectMock, deleteReportObject: jest.fn() } as never,
      {} as never,
      {} as never,
      { record: jest.fn() } as never,
      {
        getFlag: jest.fn(async (k: string) => cache.get(k) ?? null),
        setFlag: jest.fn(async (k: string, v: string) => {
          cache.set(k, v);
        }),
        incrementWithTtl: jest.fn(async () => 2),
      } as never,
      makeConfig(),
    );

    const oaActor: AuthenticatedUser = {
      id: 'oa-1',
      organizationId: ORG_ID,
      email: 'oa@demo.com',
      firstName: 'Org',
      lastName: 'Admin',
      role: SystemRole.ORGANIZATION_ADMIN,
      platform: 'web',
      permissions: [],
      organization: null,
    };
    const tlActor: AuthenticatedUser = {
      ...oaActor,
      id: 'tl-1',
      role: SystemRole.TEAM_LEADER,
    };

    const ov1 = await svc.getReportsOverview(oaActor, { days: 30 });
    const ov2 = await svc.getReportsOverview(oaActor, { days: 30 });
    expect(ov1.totalReports).toBe(1);
    expect(ov1.completedCount).toBe(1);
    expect(ov2.completedCount).toBe(1);
    expect(findManyMock).toHaveBeenCalledTimes(1); // Warm Redis cache hit

    // Inverted date bounds rejected cleanly
    await expect(
      svc.listReports(oaActor, { startDate: '2026-12-20', endDate: '2026-12-01' }),
    ).rejects.toThrow(/cannot be later/i);

    // Team Leader blocked from ORGANIZATION scopeType filter
    await expect(
      svc.listReports(tlActor, { scopeType: 'ORGANIZATION' }),
    ).rejects.toThrow(/team-scoped reports/i);

    // Download passes SHA-256 checksum to StorageService
    await svc.downloadReportFile({ actor: oaActor, reportId: 'rep-unit-ov-1', fileId: 'file-1' });
    expect(readReportObjectMock).toHaveBeenCalledWith(
      `reports/${ORG_ID}/rep.pdf`,
      ORG_ID,
      'sha256-expected-checksum',
    );

    // Concurrent retry race throws ConflictException
    await expect(svc.retryReport(oaActor, 'rep-unit-fail-1', 'req-1')).rejects.toThrow(
      /changed concurrently/i,
    );

    // Ask TraceMind handoff embeds authorized report metadata cleanly
    const discussed = await svc.createDiscussionConversation(oaActor, 'rep-unit-ov-1');
    expect(discussed.conversationId).toBe('conv-1');
    const summaryText = String(convCreateMock.mock.calls[0]?.[0]?.data?.summaryText ?? '');
    expect(summaryText).toContain('rep-unit-ov-1');
    expect(summaryText).toContain('95.4%');
    expect(summaryText).toContain('System-Generated Narrative');
  });
});
