import { AttendanceStatus, PrismaClient, SystemRole, UserStatus } from '@prisma/client';
import { EnterpriseSeedConfig } from './seed-config';
import { OrganizationBlueprint } from './seed-organizations';
import { deterministicUuid, SeededRandom } from './seed-random';
import { EmployeeScenarioTag, OperationalScenarioPlan } from './seed-scenarios';
import { SeededTeamBlueprint } from './seed-teams';
import { SeededUserBlueprint } from './seed-users';

export interface AttendanceRecordPlan {
  id: string;
  organizationId: string;
  userId: string;
  attendanceDate: Date;
  dateKey: string;
  status: AttendanceStatus;
  punchInAt: Date | null;
  punchOutAt: Date | null;
  punchInLat: number | null;
  punchInLng: number | null;
  punchOutLat: number | null;
  punchOutLng: number | null;
  totalMinutes: number | null;
  notes: string | null;
  createdAt: Date;
}

const IST_OFFSET_MS = 330 * 60 * 1000;

export function getIstDateParts(date: Date): {
  year: number;
  month: number;
  day: number;
  dayOfWeek: number;
  dateKey: string;
} {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const dayOfWeek = shifted.getUTCDay();
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, dayOfWeek, dateKey };
}

export function buildIstTimestamp(dateKey: string, hour: number, minute: number): Date {
  const parts = dateKey.split('-').map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const utcMs = Date.UTC(y, m - 1, d, hour, minute, 0, 0) - IST_OFFSET_MS;
  return new Date(utcMs);
}

export function toAttendanceDateOnly(dateKey: string): Date {
  const parts = dateKey.split('-').map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
}

export function planAttendanceRecords(
  config: EnterpriseSeedConfig,
  orgs: OrganizationBlueprint[],
  teams: SeededTeamBlueprint[],
  users: SeededUserBlueprint[],
  scenarios: OperationalScenarioPlan,
  rng: SeededRandom,
): AttendanceRecordPlan[] {
  const records: AttendanceRecordPlan[] = [];
  const dayMs = 24 * 60 * 60 * 1000;
  const orgById = new Map(orgs.map((o) => [o.id, o]));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const refDateKey = getIstDateParts(config.referenceDate).dateKey;

  const activeAgents = users.filter(
    (u) => u.systemRole === SystemRole.FIELD_AGENT && u.status === UserStatus.ACTIVE,
  );

  for (const agent of activeAgents) {
    if (!agent.organizationId) continue;
    const org = orgById.get(agent.organizationId)!;
    const team = agent.teamId ? teamById.get(agent.teamId) : undefined;
    const tag: EmployeeScenarioTag = scenarios.employeeTags.get(agent.id) ?? 'NORMAL';
    const agentCreatedDateKey = getIstDateParts(agent.createdAt).dateKey;

    const baseLat = team ? team.centerLat : org.hqLat;
    const baseLng = team ? team.centerLng : org.hqLng;

    let workingDaysProcessed = 0;

    for (let daysAgo = 0; daysAgo < config.historyDays; daysAgo++) {
      const targetDate = new Date(config.referenceDate.getTime() - daysAgo * dayMs);
      const parts = getIstDateParts(targetDate);

      // Skip Sundays cleanly as weekly holiday; Sat has slightly higher half-day/off rate
      if (parts.dayOfWeek === 0) continue;
      if (parts.dateKey < agentCreatedDateKey) continue;

      const isToday = daysAgo === 0 || parts.dateKey === refDateKey;

      // Skip today if reference time is very early IST morning (< 10:00 IST) for realism, unless active shift control
      if (tag === 'MISSING_ATTENDANCE_TRIGGER' && daysAgo >= 1 && daysAgo <= 5) {
        // Deliberately leave missing rows on days 1..5 to trigger MISSING_ATTENDANCE_RECORDS cleanly
        continue;
      }

      // Skip rare unlogged days (~3%) so realistic small data gaps exist without drowning stable agents
      if (
        !isToday &&
        tag !== 'ACTIVE_SHIFT_CONTROL' &&
        tag !== 'MISSING_PUNCH_OUT_TRIGGER' &&
        daysAgo > 7 &&
        rng.bool(0.03)
      ) {
        continue;
      }

      let status: AttendanceStatus;
      let punchInHour = org.workdayStartHour;
      let punchInMin = rng.int(0, 14);
      let durationMin = rng.int(465, 535);
      let omitPunchOut = false;

      if (tag === 'DECLINING_MEMBER' && daysAgo <= 7) {
        // Drop attendance rate severely over last 7 days (~45% absent) -> triggers ATTENDANCE_RATE_DECLINE
        status = rng.weighted([
          { value: AttendanceStatus.ABSENT, weight: 46 },
          { value: AttendanceStatus.LATE, weight: 20 },
          { value: AttendanceStatus.HALF_DAY, weight: 10 },
          { value: AttendanceStatus.PRESENT, weight: 24 },
        ]);
      } else if (tag === 'DECLINING_MEMBER' && daysAgo > 7 && daysAgo <= 28) {
        // Strong baseline in prior 3 weeks so drop is crisp and measurable (>= 15pp)
        status = AttendanceStatus.PRESENT;
      } else if (tag === 'REPEATED_LATE_TRIGGER' && daysAgo >= 1 && daysAgo <= 10 && workingDaysProcessed < 6) {
        status = AttendanceStatus.LATE;
        punchInHour = org.workdayStartHour + 1;
        punchInMin = rng.int(5, 38);
      } else if (tag === 'REPEATED_LATE_CONTROL') {
        status = daysAgo === 3 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;
        if (status === AttendanceStatus.LATE) {
          punchInHour = org.workdayStartHour;
          punchInMin = 42;
        }
      } else if (tag === 'MISSING_PUNCH_OUT_TRIGGER' && daysAgo >= 1 && daysAgo <= 3) {
        status = AttendanceStatus.PRESENT;
        omitPunchOut = true;
      } else if (tag === 'ACTIVE_SHIFT_CONTROL') {
        status = AttendanceStatus.PRESENT;
        if (isToday) {
          omitPunchOut = true;
          punchInHour = org.workdayStartHour;
          punchInMin = 5;
        }
      } else if (tag === 'SHORT_DURATION_TRIGGER' && daysAgo >= 1 && daysAgo <= 6 && workingDaysProcessed < 3) {
        status = AttendanceStatus.PRESENT;
        durationMin = rng.int(120, 175); // < 240 mins triggers SHORT_RECORDED_WORK_DURATION
      } else if (tag === 'HALF_DAY_CONTROL' && daysAgo >= 1 && daysAgo <= 6 && workingDaysProcessed < 3) {
        status = AttendanceStatus.HALF_DAY;
        durationMin = rng.int(195, 230); // Ignored by rule (negative control)
      } else if (tag === 'IMPROVING' && daysAgo > 30) {
        status = rng.weighted([
          { value: AttendanceStatus.PRESENT, weight: 68 },
          { value: AttendanceStatus.LATE, weight: 16 },
          { value: AttendanceStatus.ABSENT, weight: 10 },
          { value: AttendanceStatus.HALF_DAY, weight: 6 },
        ]);
      } else if (parts.dayOfWeek === 6) {
        // Saturday slightly lighter schedule
        status = rng.weighted([
          { value: AttendanceStatus.PRESENT, weight: 74 },
          { value: AttendanceStatus.HALF_DAY, weight: 14 },
          { value: AttendanceStatus.LATE, weight: 7 },
          { value: AttendanceStatus.ABSENT, weight: 5 },
        ]);
      } else {
        // Standard ~78% PRESENT, ~12% LATE, ~6% ABSENT, ~4% HALF_DAY
        status = rng.weighted([
          { value: AttendanceStatus.PRESENT, weight: 78 },
          { value: AttendanceStatus.LATE, weight: 12 },
          { value: AttendanceStatus.ABSENT, weight: 6 },
          { value: AttendanceStatus.HALF_DAY, weight: 4 },
        ]);
      }

      if (status === AttendanceStatus.LATE && punchInHour === org.workdayStartHour && punchInMin < 20) {
        punchInMin = rng.int(22, 55);
      }
      if (status === AttendanceStatus.HALF_DAY && durationMin > 270) {
        durationMin = rng.int(210, 265);
      }

      let punchInAt: Date | null = null;
      let punchOutAt: Date | null = null;
      let totalMinutes: number | null = null;
      let punchInLat: number | null = null;
      let punchInLng: number | null = null;
      let punchOutLat: number | null = null;
      let punchOutLng: number | null = null;
      let notes: string | null = null;

      if (status === AttendanceStatus.ABSENT) {
        notes = 'Scheduled leave / non-reporting day.';
      } else {
        punchInAt = buildIstTimestamp(parts.dateKey, punchInHour, punchInMin);
        if (punchInAt > config.referenceDate) {
          punchInAt = new Date(config.referenceDate.getTime() - rng.int(35, 180) * 60 * 1000);
        }

        const inCoords = rng.offsetCoordinates(baseLat, baseLng, 150, 4500);
        punchInLat = inCoords.lat;
        punchInLng = inCoords.lng;

        if (!omitPunchOut) {
          const computedOut = new Date(punchInAt.getTime() + durationMin * 60 * 1000);
          if (isToday && computedOut > config.referenceDate) {
            omitPunchOut = true;
          } else {
            punchOutAt = computedOut;
            totalMinutes = durationMin;
            const outCoords = rng.offsetCoordinates(baseLat, baseLng, 200, 6000);
            punchOutLat = outCoords.lat;
            punchOutLng = outCoords.lng;
          }
        }

        if (status === AttendanceStatus.LATE) {
          notes = 'Delayed morning field arrival logged.';
        } else if (omitPunchOut && !isToday) {
          notes = 'Field shift ended without mobile punch-out confirmation.';
        } else if (status === AttendanceStatus.HALF_DAY) {
          notes = 'Approved half-day field schedule.';
        }
      }

      records.push({
        id: deterministicUuid('attendance', `${agent.id}:${parts.dateKey}`),
        organizationId: agent.organizationId,
        userId: agent.id,
        attendanceDate: toAttendanceDateOnly(parts.dateKey),
        dateKey: parts.dateKey,
        status,
        punchInAt,
        punchOutAt,
        punchInLat,
        punchInLng,
        punchOutLat,
        punchOutLng,
        totalMinutes,
        notes,
        createdAt: punchInAt ?? buildIstTimestamp(parts.dateKey, org.workdayStartHour, 0),
      });

      workingDaysProcessed++;
    }
  }

  return records;
}

export async function seedAttendanceRecords(
  prisma: PrismaClient,
  records: AttendanceRecordPlan[],
): Promise<string[]> {
  const BATCH_SIZE = 500;
  for (let i = 0; i < records.length; i += BATCH_SIZE) {
    const chunk = records.slice(i, i + BATCH_SIZE);
    await prisma.attendance.createMany({
      data: chunk.map((r) => ({
        id: r.id,
        organizationId: r.organizationId,
        userId: r.userId,
        attendanceDate: r.attendanceDate,
        status: r.status,
        punchInAt: r.punchInAt,
        punchOutAt: r.punchOutAt,
        punchInLat: r.punchInLat,
        punchInLng: r.punchInLng,
        punchOutLat: r.punchOutLat,
        punchOutLng: r.punchOutLng,
        totalMinutes: r.totalMinutes,
        notes: r.notes,
        createdAt: r.createdAt,
      })),
      skipDuplicates: true,
    });

    const withInCoords = chunk.filter((r) => r.punchInLat !== null && r.punchInLng !== null);
    if (withInCoords.length > 0) {
      await prisma.$executeRawUnsafe(
        `UPDATE attendance AS att
         SET punch_in_location = ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326)::geography
         FROM unnest($1::uuid[], $2::double precision[], $3::double precision[]) AS v(id, lng, lat)
         WHERE att.id = v.id`,
        withInCoords.map((r) => r.id),
        withInCoords.map((r) => r.punchInLng),
        withInCoords.map((r) => r.punchInLat),
      );
    }

    const withOutCoords = chunk.filter((r) => r.punchOutLat !== null && r.punchOutLng !== null);
    if (withOutCoords.length > 0) {
      await prisma.$executeRawUnsafe(
        `UPDATE attendance AS att
         SET punch_out_location = ST_SetSRID(ST_MakePoint(v.lng, v.lat), 4326)::geography
         FROM unnest($1::uuid[], $2::double precision[], $3::double precision[]) AS v(id, lng, lat)
         WHERE att.id = v.id`,
        withOutCoords.map((r) => r.id),
        withOutCoords.map((r) => r.punchOutLng),
        withOutCoords.map((r) => r.punchOutLat),
      );
    }
  }

  return records.map((r) => r.id);
}
