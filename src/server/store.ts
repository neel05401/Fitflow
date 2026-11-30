import fs from 'node:fs';
import path from 'node:path';
import {
  buildLeaderboard,
  formatISODateUTC,
  getEffectiveMembershipStatus,
} from '../shared/gymLogic';
import type {
  AuditLogEntry,
  GymDatabaseState,
  MemberProfile,
  SessionUser,
  StaffAccount,
} from '../shared/types';
import { createInitialSeedDatabase } from './seedData';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'fitflow-db.json');

let cachedDb: GymDatabaseState | null = null;

export function getTodayISO(): string {
  return formatISODateUTC(new Date());
}

export function loadDatabase(): GymDatabaseState {
  if (cachedDb) return cachedDb;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const seed = createInitialSeedDatabase();
    saveDatabase(seed);
    cachedDb = seed;
    return seed;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as GymDatabaseState;
    if (!Array.isArray(parsed.personalRecords)) {
      parsed.personalRecords = [];
    }
    cachedDb = parsed;
    return parsed;
  } catch {
    const seed = createInitialSeedDatabase();
    saveDatabase(seed);
    cachedDb = seed;
    return seed;
  }
}

export function saveDatabase(db: GymDatabaseState): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
  cachedDb = db;
}

export function appendAuditLog(
  db: GymDatabaseState,
  entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
): void {
  const newEntry: AuditLogEntry = {
    id: `AUD-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  db.auditLogs.unshift(newEntry);
  if (db.auditLogs.length > 1000) {
    db.auditLogs = db.auditLogs.slice(0, 1000);
  }
}

export function nextMemberId(db: GymDatabaseState): string {
  let maxNum = 1000;
  for (const m of db.members) {
    const match = /^FF-(\d+)$/.exec(m.id);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `FF-${maxNum + 1}`;
}

export function nextReceiptNumber(db: GymDatabaseState): string {
  let maxNum = 1000;
  for (const p of db.payments) {
    const match = /^FF-REC-(\d+)$/.exec(p.receiptNumber);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `FF-REC-${maxNum + 1}`;
}

function stripMemberSecret(m: MemberProfile): Omit<MemberProfile, 'passwordHash'> {
  const { passwordHash: _ignored, ...rest } = m;
  return rest;
}

function stripStaffSecret(s: StaffAccount): Omit<StaffAccount, 'passwordHash'> {
  const { passwordHash: _ignored, ...rest } = s;
  return rest;
}

export function buildClientPayload(db: GymDatabaseState, user: SessionUser) {
  const todayISO = getTodayISO();
  const holidayDates = db.holidays.map((h) => h.date);
  const leaderboard = buildLeaderboard(db.members, db.attendance, holidayDates, todayISO);

  if (user.role === 'member') {
    const meRaw = db.members.find((m) => m.id === user.id);
    if (!meRaw) {
      return null;
    }
    const me = {
      ...stripMemberSecret(meRaw),
      status: getEffectiveMembershipStatus(meRaw, todayISO),
    };
    return {
      todayISO,
      role: user.role,
      user,
      me,
      settings: {
        gymName: db.settings.gymName,
        currencySymbol: db.settings.currencySymbol,
        plans: db.settings.plans,
      },
      myMembershipHistory: db.membershipHistory
        .filter((mr) => mr.memberId === user.id)
        .sort((a, b) => b.startDate.localeCompare(a.startDate)),
      myAttendance: db.attendance
        .filter((a) => a.memberId === user.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
      myPayments: db.payments
        .filter((p) => p.memberId === user.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
      myWorkoutLogs: db.workoutLogs
        .filter((w) => w.memberId === user.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
      myBodyMetrics: db.bodyMetrics
        .filter((b) => b.memberId === user.id)
        .sort((a, b) => a.date.localeCompare(b.date)),
      myPersonalRecords: (db.personalRecords ?? [])
        .filter((pr) => pr.memberId === user.id)
        .sort((a, b) => b.date.localeCompare(a.date)),
      holidays: [...db.holidays].sort((a, b) => a.date.localeCompare(b.date)),
      announcements: [...db.announcements].sort((a, b) => b.publishDate.localeCompare(a.publishDate)),
      leaderboard,
    };
  }

  // Owner or Admin
  const membersWithStatus = db.members.map((m) => ({
    ...stripMemberSecret(m),
    status: getEffectiveMembershipStatus(m, todayISO),
  }));

  const isOwner = user.role === 'owner';
  const canViewFinAnalytics = isOwner || db.settings.adminPermissions.canViewFinancialAnalytics;

  return {
    todayISO,
    role: user.role,
    user,
    settings: db.settings,
    staff: db.staff.map(stripStaffSecret),
    members: membersWithStatus,
    membershipHistory: [...db.membershipHistory].sort((a, b) => b.startDate.localeCompare(a.startDate)),
    attendance: [...db.attendance].sort((a, b) => b.checkInTime.localeCompare(a.checkInTime)),
    payments: [...db.payments].sort((a, b) => b.date.localeCompare(a.date)),
    expenses: canViewFinAnalytics || db.settings.adminPermissions.canManageExpenses
      ? [...db.expenses].sort((a, b) => b.date.localeCompare(a.date))
      : [],
    holidays: [...db.holidays].sort((a, b) => a.date.localeCompare(b.date)),
    announcements: [...db.announcements].sort((a, b) => b.publishDate.localeCompare(a.publishDate)),
    tasks: [...db.tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    enquiries: [...db.enquiries].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    workoutLogs: db.workoutLogs,
    bodyMetrics: db.bodyMetrics,
    personalRecords: [...(db.personalRecords ?? [])].sort((a, b) => b.date.localeCompare(a.date)),
    auditLogs: isOwner ? db.auditLogs : db.auditLogs.slice(0, 100),
    leaderboard,
  };
}
