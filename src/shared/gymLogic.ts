import {
  DETAILED_EXERCISE_LIBRARY,
  formatDayFocusTitle,
  MUSCLE_GROUP_CATALOG,
  resolveSplitFocusToMuscles,
  type MuscleGroupCatalog,
  type MuscleGroupKey,
  type SubPartExercise,
} from './exercises';
import type {
  AttendanceRecord,
  AutomatedReminder,
  DayOfWeekKey,
  GymDatabaseState,
  GymPlanConfig,
  LeaderboardEntry,
  MemberProfile,
  MembershipStatus,
  PlanDuration,
  StreakStats,
  WorkoutSplitId,
} from './types';

export {
  DETAILED_EXERCISE_LIBRARY,
  formatDayFocusTitle,
  MUSCLE_GROUP_CATALOG,
  resolveSplitFocusToMuscles,
  type MuscleGroupCatalog,
  type MuscleGroupKey,
  type SubPartExercise,
};

export const DEFAULT_PLANS: GymPlanConfig[] = [
  { id: 'monthly', label: 'Monthly', months: 1, price: 1500, description: '1 month full floor & locker access' },
  { id: 'quarterly', label: 'Quarterly', months: 3, price: 4000, description: '3 months access + split assessment' },
  { id: 'half_yearly', label: 'Half-yearly', months: 6, price: 7500, description: '6 months access + priority booking' },
  { id: 'yearly', label: 'Yearly', months: 12, price: 13500, description: '12 months access + body composition tracking' },
];

export const PLAN_MONTHS: Record<PlanDuration, number> = {
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  yearly: 12,
};

export const DAY_KEYS: DayOfWeekKey[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export const DAY_LABELS: Record<DayOfWeekKey, string> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
};

export const PRESET_WORKOUT_SPLITS: Record<
  Exclude<WorkoutSplitId, 'custom'>,
  { name: string; subtitle: string; days: Record<DayOfWeekKey, string> }
> = {
  split_1: {
    name: 'Split 1 — Classic 6-Day Focus',
    subtitle: 'Single-focus muscle rotation with dedicated arms & conditioning day',
    days: {
      monday: 'Back',
      tuesday: 'Chest',
      wednesday: 'Biceps and Triceps',
      thursday: 'Shoulders',
      friday: 'Legs',
      saturday: 'Cardio, Abs and Forearms',
      sunday: 'Rest',
    },
  },
  bro_split: {
    name: 'Split 2 — Bro Split',
    subtitle: 'High-volume hypertrophy per muscle group with flexible Saturday focus',
    days: {
      monday: 'Chest',
      tuesday: 'Back',
      wednesday: 'Shoulders',
      thursday: 'Arms',
      friday: 'Legs',
      saturday: 'Optional Cardio or Weak Muscle',
      sunday: 'Rest',
    },
  },
  ppl: {
    name: 'Split 3 — Push Pull Legs',
    subtitle: '2x weekly frequency across Push, Pull, and Leg movement patterns',
    days: {
      monday: 'Push',
      tuesday: 'Pull',
      wednesday: 'Legs',
      thursday: 'Push',
      friday: 'Pull',
      saturday: 'Legs',
      sunday: 'Rest',
    },
  },
};

export const EXERCISE_LIBRARY: SubPartExercise[] = DETAILED_EXERCISE_LIBRARY;

export function formatISODateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODateUTC(dateISO: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateISO.trim());
  if (!match) {
    throw new Error(`Invalid ISO date: ${dateISO}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month, day));
}

export function addDaysISO(dateISO: string, days: number): string {
  const dt = parseISODateUTC(dateISO);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatISODateUTC(dt);
}

/**
 * Calculates membership expiry date cleanly including month-end & leap-year edge cases.
 * Example: Jan 31 + 1 month => Feb 28 (or Feb 29 in a leap year).
 * Example: Jan 31 + 3 months => Apr 30.
 */
export function calculateExpiryDate(startDateISO: string, plan: PlanDuration): string {
  const monthsToAdd = PLAN_MONTHS[plan];
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDateISO.trim());
  if (!match) {
    throw new Error(`Invalid start date: ${startDateISO}`);
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1; // 0-11
  const day = Number(match[3]);

  const totalMonths = year * 12 + monthIndex + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = totalMonths % 12;

  // Last day of targetMonthIndex in targetYear
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return formatISODateUTC(new Date(Date.UTC(targetYear, targetMonthIndex, clampedDay)));
}

export function diffDaysISO(fromDateISO: string, toDateISO: string): number {
  const from = parseISODateUTC(fromDateISO).getTime();
  const to = parseISODateUTC(toDateISO).getTime();
  return Math.round((to - from) / 86_400_000);
}

export function getDayOfWeekKey(dateISO: string): DayOfWeekKey {
  const day = parseISODateUTC(dateISO).getUTCDay(); // 0 Sun .. 6 Sat
  const map: DayOfWeekKey[] = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  return map[day];
}

export function isSundayISO(dateISO: string): boolean {
  return parseISODateUTC(dateISO).getUTCDay() === 0;
}

export function isGymClosedDay(dateISO: string, holidaySet: Set<string>): boolean {
  return isSundayISO(dateISO) || holidaySet.has(dateISO);
}

export function getEffectiveMembershipStatus(
  member: Pick<MemberProfile, 'status' | 'currentExpiryDate' | 'pendingFees'>,
  todayISO: string
): MembershipStatus {
  if (member.status === 'frozen') return 'frozen';
  if (diffDaysISO(todayISO, member.currentExpiryDate) < 0) return 'expired';
  if (member.status === 'pending_payment' || member.pendingFees > 0) {
    return member.status === 'active' ? 'active' : 'pending_payment';
  }
  return 'active';
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function calculateStreakStats(
  attendanceDatesInput: string[],
  registrationDateISO: string,
  holidayDatesInput: string[],
  todayISO: string
): StreakStats {
  const holidaySet = new Set(holidayDatesInput);
  const attendedSet = new Set(
    attendanceDatesInput.filter((d) => d >= registrationDateISO && d <= todayISO)
  );

  const sortedAttended = Array.from(attendedSet).sort();
  const totalVisits = sortedAttended.length;
  const monthPrefix = todayISO.slice(0, 7);
  const yearPrefix = todayISO.slice(0, 4);
  const visitsThisMonth = sortedAttended.filter((d) => d.startsWith(monthPrefix)).length;
  const visitsThisYear = sortedAttended.filter((d) => d.startsWith(yearPrefix)).length;
  const lastVisitDate = totalVisits > 0 ? sortedAttended[totalVisits - 1] : null;

  // Walk chronologically from registrationDateISO to todayISO across open days to compute longestStreak and openDaysCount
  let longestStreak = 0;
  let runningStreak = 0;
  let openDaysSinceReg = 0;
  let attendedOpenDays = 0;

  let cursor = registrationDateISO <= todayISO ? registrationDateISO : todayISO;
  while (cursor <= todayISO) {
    const closed = isGymClosedDay(cursor, holidaySet);
    const attended = attendedSet.has(cursor);
    if (!closed) {
      openDaysSinceReg += 1;
      if (attended) {
        attendedOpenDays += 1;
        runningStreak += 1;
        if (runningStreak > longestStreak) longestStreak = runningStreak;
      } else if (cursor < todayISO) {
        // Missed an earlier open gym day -> breaks running streak
        runningStreak = 0;
      }
    } else if (attended) {
      // Bonus: if someone somehow checked in on a holiday/Sunday, reward +1 without penalizing misses
      runningStreak += 1;
      if (runningStreak > longestStreak) longestStreak = runningStreak;
    }
    cursor = addDaysISO(cursor, 1);
  }

  // Current streak: start from todayISO backwards.
  // If today is an open day and not yet attended, we still preserve the streak ending on the previous open day
  // so members don't see "0" before checking in today. Once an open day BEFORE today is missed, streak stops.
  let currentStreak = 0;
  let missedOpenDays = 0;
  let countingMissed = true;
  let backCursor = todayISO;

  // Guard against extreme date ranges
  const minDate = registrationDateISO <= todayISO ? registrationDateISO : todayISO;
  while (backCursor >= minDate) {
    const closed = isGymClosedDay(backCursor, holidaySet);
    const attended = attendedSet.has(backCursor);
    if (attended) {
      currentStreak += 1;
      countingMissed = false;
    } else if (!closed) {
      if (backCursor === todayISO) {
        // Today hasn't ended yet; don't break streak or count today as missed
      } else {
        break;
      }
    }
    backCursor = addDaysISO(backCursor, -1);
  }

  // Calculate consecutive missed open gym days (excluding today, Sundays, and holidays)
  let missCursor = addDaysISO(todayISO, -1);
  while (missCursor >= minDate && countingMissed) {
    if (attendedSet.has(missCursor)) {
      break;
    }
    if (!isGymClosedDay(missCursor, holidaySet)) {
      missedOpenDays += 1;
    }
    missCursor = addDaysISO(missCursor, -1);
  }

  const consistencyPct =
    openDaysSinceReg > 0
      ? Math.min(100, Math.round((attendedOpenDays / openDaysSinceReg) * 100))
      : 0;

  const badges: string[] = [];
  if (longestStreak >= 7) badges.push('7-Day Streak');
  if (longestStreak >= 14) badges.push('14-Day Streak');
  if (longestStreak >= 30) badges.push('30-Day Streak');
  if (totalVisits >= 50) badges.push('50 Visits');
  if (totalVisits >= 100) badges.push('100 Visits');
  if (consistencyPct >= 75 && openDaysSinceReg >= 10) badges.push('Consistency Champion');

  return {
    currentStreak,
    longestStreak,
    totalVisits,
    visitsThisMonth,
    visitsThisYear,
    lastVisitDate,
    consistencyPct,
    badges,
    missedOpenDays,
  };
}

export function buildLeaderboard(
  members: MemberProfile[],
  attendance: AttendanceRecord[],
  holidayDates: string[],
  todayISO: string
): LeaderboardEntry[] {
  const attendanceByMember = new Map<string, string[]>();
  for (const rec of attendance) {
    if (!rec.verified) continue;
    const list = attendanceByMember.get(rec.memberId) ?? [];
    list.push(rec.date);
    attendanceByMember.set(rec.memberId, list);
  }

  const eligible = members.filter((m) => {
    const eff = getEffectiveMembershipStatus(m, todayISO);
    return eff === 'active' || eff === 'pending_payment';
  });

  const scored = eligible.map((m) => {
    const dates = attendanceByMember.get(m.id) ?? [];
    const stats = calculateStreakStats(dates, m.registrationDate, holidayDates, todayISO);
    return {
      memberId: m.id,
      fullName: m.fullName,
      initials: getInitials(m.fullName),
      currentStreak: stats.currentStreak,
      longestStreak: stats.longestStreak,
      totalVisits: stats.totalVisits,
      consistencyPct: stats.consistencyPct,
      badges: stats.badges,
      plan: m.currentPlan,
    };
  });

  scored.sort((a, b) => {
    if (b.currentStreak !== a.currentStreak) return b.currentStreak - a.currentStreak;
    if (b.longestStreak !== a.longestStreak) return b.longestStreak - a.longestStreak;
    if (b.consistencyPct !== a.consistencyPct) return b.consistencyPct - a.consistencyPct;
    return b.totalVisits - a.totalVisits;
  });

  return scored.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));
}

export function createWhatsAppLink(phone: string, message: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function generateAutomatedReminders(
  db: GymDatabaseState,
  todayISO: string
): AutomatedReminder[] {
  const reminders: AutomatedReminder[] = [];
  const holidayDates = db.holidays.map((h) => h.date);

  const attendanceByMember = new Map<string, string[]>();
  for (const a of db.attendance) {
    const list = attendanceByMember.get(a.memberId) ?? [];
    list.push(a.date);
    attendanceByMember.set(a.memberId, list);
  }

  for (const m of db.members) {
    const eff = getEffectiveMembershipStatus(m, todayISO);
    const daysLeft = diffDaysISO(todayISO, m.currentExpiryDate);

    if (eff === 'expired') {
      reminders.push({
        id: `rem-exp-${m.id}`,
        type: 'expired',
        severity: 'urgent',
        title: `${m.fullName} membership expired`,
        description: `Expired on ${m.currentExpiryDate} (${Math.abs(daysLeft)} days ago).`,
        targetName: m.fullName,
        targetPhone: m.phone,
        memberId: m.id,
        dueDate: m.currentExpiryDate,
        whatsappUrl: createWhatsAppLink(
          m.phone,
          `Hi ${m.fullName}, your ${db.settings.gymName} membership expired on ${m.currentExpiryDate}. Reply to renew and keep your fitness momentum going!`
        ),
      });
    } else if (eff !== 'frozen' && daysLeft >= 0 && daysLeft <= 7) {
      reminders.push({
        id: `rem-soon-${m.id}`,
        type: 'expiring_soon',
        severity: 'warning',
        title: `${m.fullName} expiring in ${daysLeft === 0 ? 'today' : `${daysLeft}d`}`,
        description: `Plan expires on ${m.currentExpiryDate}. Send renewal reminder.`,
        targetName: m.fullName,
        targetPhone: m.phone,
        memberId: m.id,
        dueDate: m.currentExpiryDate,
        whatsappUrl: createWhatsAppLink(
          m.phone,
          `Hi ${m.fullName}, quick reminder from ${db.settings.gymName}: your membership expires on ${m.currentExpiryDate}. Renew early to protect your attendance streak!`
        ),
      });
    }

    if (m.pendingFees > 0) {
      reminders.push({
        id: `rem-fee-${m.id}`,
        type: 'pending_fee',
        severity: 'warning',
        title: `Pending fee: ${m.fullName}`,
        description: `Outstanding dues of ${db.settings.currencySymbol}${m.pendingFees.toLocaleString()}.`,
        targetName: m.fullName,
        targetPhone: m.phone,
        memberId: m.id,
        whatsappUrl: createWhatsAppLink(
          m.phone,
          `Hi ${m.fullName}, you have an outstanding balance of ${db.settings.currencySymbol}${m.pendingFees} at ${db.settings.gymName}. Thank you!`
        ),
      });
    }

    if (eff === 'active') {
      const dates = attendanceByMember.get(m.id) ?? [];
      const stats = calculateStreakStats(dates, m.registrationDate, holidayDates, todayISO);
      if (stats.missedOpenDays >= 14) {
        reminders.push({
          id: `rem-14d-${m.id}`,
          type: 'missed_14d',
          severity: 'urgent',
          title: `${m.fullName} absent 14+ open days`,
          description: `Missed ${stats.missedOpenDays} open gym days (excluding Sundays & holidays).`,
          targetName: m.fullName,
          targetPhone: m.phone,
          memberId: m.id,
          whatsappUrl: createWhatsAppLink(
            m.phone,
            `Hi ${m.fullName}, we haven't seen you at ${db.settings.gymName} for ${stats.missedOpenDays} gym days! Everything alright? Let us know if you'd like a fresh workout split.`
          ),
        });
      } else if (stats.missedOpenDays >= 7) {
        reminders.push({
          id: `rem-7d-${m.id}`,
          type: 'missed_7d',
          severity: 'info',
          title: `${m.fullName} absent 7+ open days`,
          description: `Missed ${stats.missedOpenDays} open gym days (excluding Sundays & holidays).`,
          targetName: m.fullName,
          targetPhone: m.phone,
          memberId: m.id,
          whatsappUrl: createWhatsAppLink(
            m.phone,
            `Hey ${m.fullName}, we missed you at ${db.settings.gymName} this week! Hope to see you on the floor soon.`
          ),
        });
      }
    }
  }

  for (const task of db.tasks) {
    if (task.status !== 'completed' && task.reminderEnabled) {
      const daysUntilDue = diffDaysISO(todayISO, task.dueDate);
      if (daysUntilDue <= 5) {
        reminders.push({
          id: `rem-task-${task.id}`,
          type: 'task_due',
          severity: daysUntilDue < 0 ? 'urgent' : 'warning',
          title: `Task due: ${task.title}`,
          description:
            daysUntilDue < 0
              ? `Overdue by ${Math.abs(daysUntilDue)} day(s) (due ${task.dueDate}).`
              : daysUntilDue === 0
              ? `Due today (${task.dueDate}).`
              : `Due in ${daysUntilDue} day(s) (${task.dueDate}).`,
          targetName: 'Gym Operations',
          dueDate: task.dueDate,
        });
      }
    }
  }

  const order = { urgent: 0, warning: 1, info: 2 };
  return reminders.sort((a, b) => order[a.severity] - order[b.severity]);
}

export interface AnalyticsFilters {
  month?: string; // 'YYYY-MM' or 'all'
  year?: string; // 'YYYY' or 'all'
  plan?: PlanDuration | 'all';
  status?: MembershipStatus | 'all';
  dateFrom?: string;
  dateTo?: string;
}

export interface OwnerAnalyticsSummary {
  membership: {
    totalMembers: number;
    activeCount: number;
    expiredCount: number;
    frozenCount: number;
    pendingPaymentCount: number;
    newRegistrationsInRange: number;
    renewalsInRange: number;
    churnedCount: number;
    retentionRatePct: number;
    renewalRatePct: number;
    enquiryTotal: number;
    enquiryConverted: number;
    enquiryConversionRatePct: number;
    planDistribution: { plan: string; count: number; pct: number }[];
    monthlyGrowth: { month: string; registrations: number; renewals: number }[];
  };
  financial: {
    totalCollections: number;
    monthlyCollections: number;
    ytdCollections: number;
    totalExpenses: number;
    netCashMovement: number;
    outstandingDues: number;
    averageRevenuePerMember: number;
    revenueByPlan: { plan: string; amount: number }[];
    paymentMethodBreakdown: { method: string; amount: number; pct: number }[];
    expenseCategoryBreakdown: { category: string; amount: number; pct: number }[];
    monthlyTrend: { month: string; collections: number; expenses: number; net: number }[];
    previousMonthCollections: number;
    momChangePct: number | null;
  };
  attendance: {
    todayCheckIns: number;
    weeklyCheckIns: number;
    monthlyCheckIns: number;
    avgVisitsPerActiveMember: number;
    peakDays: { day: string; count: number }[];
    peakHours: { hour: number; label: string; count: number }[];
    estimatedPeakOccupancyPct: number;
    dailySeries: { date: string; count: number }[];
  };
  atRiskMembers: {
    memberId: string;
    fullName: string;
    phone: string;
    reasons: string[];
    missedOpenDays: number;
    daysUntilExpiry: number;
    pendingFees: number;
    whatsappUrl: string;
  }[];
  operational: {
    openTasksCount: number;
    overdueTasksCount: number;
    trainerLoad: { trainer: string; activeClients: number }[];
    staffActivitySummary: { staffName: string; transactionsRecorded: number; totalCollected: number }[];
  };
}

export function computeOwnerAnalytics(
  db: GymDatabaseState,
  filters: AnalyticsFilters,
  todayISO: string
): OwnerAnalyticsSummary {
  const holidayDates = db.holidays.map((h) => h.date);
  const currentMonth = filters.month && filters.month !== 'all' ? filters.month : todayISO.slice(0, 7);
  const currentYear = filters.year && filters.year !== 'all' ? filters.year : todayISO.slice(0, 4);

  const memberMatchesFilter = (m: MemberProfile) => {
    if (filters.plan && filters.plan !== 'all' && m.currentPlan !== filters.plan) return false;
    const eff = getEffectiveMembershipStatus(m, todayISO);
    if (filters.status && filters.status !== 'all' && eff !== filters.status) return false;
    return true;
  };

  const filteredMembers = db.members.filter(memberMatchesFilter);
  const filteredMemberIds = new Set(filteredMembers.map((m) => m.id));

  const dateMatchesFilter = (dateISO: string) => {
    if (filters.dateFrom && dateISO < filters.dateFrom) return false;
    if (filters.dateTo && dateISO > filters.dateTo) return false;
    if (filters.month && filters.month !== 'all' && !dateISO.startsWith(filters.month)) return false;
    if (filters.year && filters.year !== 'all' && !dateISO.startsWith(filters.year)) return false;
    return true;
  };

  let activeCount = 0;
  let expiredCount = 0;
  let frozenCount = 0;
  let pendingPaymentCount = 0;

  for (const m of filteredMembers) {
    const eff = getEffectiveMembershipStatus(m, todayISO);
    if (eff === 'active') activeCount += 1;
    else if (eff === 'expired') expiredCount += 1;
    else if (eff === 'frozen') frozenCount += 1;
    else if (eff === 'pending_payment') pendingPaymentCount += 1;
    if (m.pendingFees > 0 && eff === 'active') pendingPaymentCount += 1;
  }

  const newRegistrationsInRange = filteredMembers.filter((m) =>
    dateMatchesFilter(m.registrationDate)
  ).length;

  // Renewals: membership records after the member's initial registration record
  const firstRecordByMember = new Map<string, string>();
  for (const mr of [...db.membershipHistory].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    if (!firstRecordByMember.has(mr.memberId)) {
      firstRecordByMember.set(mr.memberId, mr.id);
    }
  }
  const renewalsInRange = db.membershipHistory.filter(
    (mr) =>
      filteredMemberIds.has(mr.memberId) &&
      firstRecordByMember.get(mr.memberId) !== mr.id &&
      dateMatchesFilter(mr.startDate)
  ).length;

  const totalMembers = filteredMembers.length;
  const retentionRatePct =
    totalMembers > 0 ? Math.round(((activeCount + frozenCount) / totalMembers) * 100) : 0;

  // Renewal rate: members whose initial plan expired vs how many have >= 2 membership records
  const recordsCountByMember = new Map<string, number>();
  for (const mr of db.membershipHistory) {
    recordsCountByMember.set(mr.memberId, (recordsCountByMember.get(mr.memberId) ?? 0) + 1);
  }
  const eligibleForRenewal = filteredMembers.filter(
    (m) => (recordsCountByMember.get(m.id) ?? 0) >= 2 || getEffectiveMembershipStatus(m, todayISO) === 'expired'
  );
  const renewedMembers = eligibleForRenewal.filter((m) => (recordsCountByMember.get(m.id) ?? 0) >= 2);
  const renewalRatePct =
    eligibleForRenewal.length > 0
      ? Math.round((renewedMembers.length / eligibleForRenewal.length) * 100)
      : 0;

  const enquiryTotal = db.enquiries.length;
  const enquiryConverted = db.enquiries.filter((e) => e.status === 'converted').length;
  const enquiryConversionRatePct =
    enquiryTotal > 0 ? Math.round((enquiryConverted / enquiryTotal) * 100) : 0;

  const planDistribution = DEFAULT_PLANS.map((p) => {
    const count = filteredMembers.filter((m) => m.currentPlan === p.id).length;
    return {
      plan: p.label,
      count,
      pct: totalMembers > 0 ? Math.round((count / totalMembers) * 100) : 0,
    };
  });

  // Collect last 6 distinct months from data + currentMonth
  const monthSet = new Set<string>([currentMonth]);
  for (let i = 1; i <= 5; i++) {
    const dt = parseISODateUTC(`${currentMonth}-01`);
    dt.setUTCMonth(dt.getUTCMonth() - i);
    monthSet.add(formatISODateUTC(dt).slice(0, 7));
  }
  const monthsSorted = Array.from(monthSet).sort();

  const monthlyGrowth = monthsSorted.map((mKey) => ({
    month: mKey,
    registrations: filteredMembers.filter((m) => m.registrationDate.startsWith(mKey)).length,
    renewals: db.membershipHistory.filter(
      (mr) =>
        filteredMemberIds.has(mr.memberId) &&
        firstRecordByMember.get(mr.memberId) !== mr.id &&
        mr.startDate.startsWith(mKey)
    ).length,
  }));

  // Financials (exclude reversed transactions from totals, or net reversals cleanly)
  const validPayments = db.payments.filter(
    (p) => !p.reversed && p.amount > 0 && filteredMemberIds.has(p.memberId)
  );
  const filteredPayments = validPayments.filter((p) => dateMatchesFilter(p.date));
  const validExpenses = db.expenses.filter((e) => !e.reversed);
  const filteredExpenses = validExpenses.filter((e) => dateMatchesFilter(e.date));

  const totalCollections = filteredPayments.reduce((s, p) => s + p.amount, 0);
  const monthlyCollections = validPayments
    .filter((p) => p.date.startsWith(currentMonth))
    .reduce((s, p) => s + p.amount, 0);
  const ytdCollections = validPayments
    .filter((p) => p.date.startsWith(currentYear))
    .reduce((s, p) => s + p.amount, 0);

  const prevMonthDt = parseISODateUTC(`${currentMonth}-01`);
  prevMonthDt.setUTCMonth(prevMonthDt.getUTCMonth() - 1);
  const prevMonthKey = formatISODateUTC(prevMonthDt).slice(0, 7);
  const previousMonthCollections = validPayments
    .filter((p) => p.date.startsWith(prevMonthKey))
    .reduce((s, p) => s + p.amount, 0);
  const momChangePct =
    previousMonthCollections > 0
      ? Math.round(((monthlyCollections - previousMonthCollections) / previousMonthCollections) * 100)
      : null;

  const totalExpenses = filteredExpenses.reduce((s, e) => s + e.amount, 0);
  const netCashMovement = totalCollections - totalExpenses;
  const outstandingDues = filteredMembers.reduce((s, m) => s + (m.pendingFees || 0), 0);
  const averageRevenuePerMember =
    totalMembers > 0 ? Math.round(totalCollections / totalMembers) : 0;

  const memberById = new Map(db.members.map((m) => [m.id, m]));
  const membershipRecById = new Map(db.membershipHistory.map((mr) => [mr.id, mr]));

  const revenueByPlanMap = new Map<string, number>();
  for (const p of DEFAULT_PLANS) revenueByPlanMap.set(p.label, 0);
  for (const pay of filteredPayments) {
    const mr = pay.membershipRecordId ? membershipRecById.get(pay.membershipRecordId) : undefined;
    const planId = mr?.plan ?? memberById.get(pay.memberId)?.currentPlan ?? 'monthly';
    const label = DEFAULT_PLANS.find((pl) => pl.id === planId)?.label ?? 'Monthly';
    revenueByPlanMap.set(label, (revenueByPlanMap.get(label) ?? 0) + pay.amount);
  }
  const revenueByPlan = Array.from(revenueByPlanMap.entries()).map(([plan, amount]) => ({
    plan,
    amount,
  }));

  const methodTotals = new Map<string, number>();
  for (const pay of filteredPayments) {
    methodTotals.set(pay.method, (methodTotals.get(pay.method) ?? 0) + pay.amount);
  }
  const paymentMethodBreakdown = Array.from(methodTotals.entries()).map(([method, amount]) => ({
    method,
    amount,
    pct: totalCollections > 0 ? Math.round((amount / totalCollections) * 100) : 0,
  }));

  const expTotals = new Map<string, number>();
  for (const exp of filteredExpenses) {
    expTotals.set(exp.category, (expTotals.get(exp.category) ?? 0) + exp.amount);
  }
  const expenseCategoryBreakdown = Array.from(expTotals.entries()).map(([category, amount]) => ({
    category,
    amount,
    pct: totalExpenses > 0 ? Math.round((amount / totalExpenses) * 100) : 0,
  }));

  const monthlyTrend = monthsSorted.map((mKey) => {
    const col = validPayments.filter((p) => p.date.startsWith(mKey)).reduce((s, p) => s + p.amount, 0);
    const exp = validExpenses.filter((e) => e.date.startsWith(mKey)).reduce((s, e) => s + e.amount, 0);
    return { month: mKey, collections: col, expenses: exp, net: col - exp };
  });

  // Attendance analytics
  const filteredAttendance = db.attendance.filter(
    (a) => filteredMemberIds.has(a.memberId) && dateMatchesFilter(a.date)
  );
  const allValidAttendance = db.attendance.filter((a) => filteredMemberIds.has(a.memberId));
  const todayCheckIns = allValidAttendance.filter((a) => a.date === todayISO).length;
  const weekStart = addDaysISO(todayISO, -6);
  const weeklyCheckIns = allValidAttendance.filter(
    (a) => a.date >= weekStart && a.date <= todayISO
  ).length;
  const monthlyCheckIns = allValidAttendance.filter((a) => a.date.startsWith(currentMonth)).length;
  const avgVisitsPerActiveMember =
    activeCount > 0 ? Number((monthlyCheckIns / activeCount).toFixed(1)) : 0;

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayCounts = [0, 0, 0, 0, 0, 0, 0];
  const hourCounts = new Array<number>(24).fill(0);
  for (const a of filteredAttendance) {
    const dow = parseISODateUTC(a.date).getUTCDay();
    dayCounts[dow] += 1;
    if (a.hourOfDay >= 0 && a.hourOfDay < 24) {
      hourCounts[a.hourOfDay] += 1;
    }
  }
  const peakDays = dayNames.map((day, idx) => ({ day, count: dayCounts[idx] }));
  const peakHours = hourCounts
    .map((count, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      count,
    }))
    .filter((h) => h.hour >= 5 && h.hour <= 22);

  const maxHourCount = Math.max(0, ...peakHours.map((h) => h.count));
  const distinctDaysInAttendance = new Set(filteredAttendance.map((a) => a.date)).size || 1;
  const avgPeakHourHeadcount = maxHourCount / distinctDaysInAttendance;
  const estimatedPeakOccupancyPct = Math.min(
    100,
    Math.round((avgPeakHourHeadcount / Math.max(1, db.settings.maxCapacityPerHour)) * 100)
  );

  // Last 14 days daily check-in series
  const dailySeries: { date: string; count: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDaysISO(todayISO, -i);
    dailySeries.push({
      date: d,
      count: allValidAttendance.filter((a) => a.date === d).length,
    });
  }

  // At-risk members
  const attendanceDatesByMember = new Map<string, string[]>();
  for (const a of db.attendance) {
    const arr = attendanceDatesByMember.get(a.memberId) ?? [];
    arr.push(a.date);
    attendanceDatesByMember.set(a.memberId, arr);
  }

  const atRiskMembers: OwnerAnalyticsSummary['atRiskMembers'] = [];
  const last14Start = addDaysISO(todayISO, -14);
  const prev14Start = addDaysISO(todayISO, -28);

  for (const m of filteredMembers) {
    const eff = getEffectiveMembershipStatus(m, todayISO);
    if (eff === 'frozen') continue;

    const dates = attendanceDatesByMember.get(m.id) ?? [];
    const stats = calculateStreakStats(dates, m.registrationDate, holidayDates, todayISO);
    const daysUntilExpiry = diffDaysISO(todayISO, m.currentExpiryDate);
    const reasons: string[] = [];

    if (stats.missedOpenDays >= 14 && eff === 'active') {
      reasons.push(`Absent ${stats.missedOpenDays} open days (14+ threshold)`);
    } else if (stats.missedOpenDays >= 7 && eff === 'active') {
      reasons.push(`Absent ${stats.missedOpenDays} open days (7+ threshold)`);
    }
    if (daysUntilExpiry >= 0 && daysUntilExpiry <= 7) {
      reasons.push(`Expiring in ${daysUntilExpiry} day(s)`);
    } else if (daysUntilExpiry < 0) {
      reasons.push(`Expired ${Math.abs(daysUntilExpiry)} day(s) ago`);
    }
    if (m.pendingFees > 0) {
      reasons.push(`Pending fee ${db.settings.currencySymbol}${m.pendingFees}`);
    }

    const recent14Count = dates.filter((d) => d >= last14Start && d <= todayISO).length;
    const prior14Count = dates.filter((d) => d >= prev14Start && d < last14Start).length;
    if (prior14Count >= 4 && recent14Count <= Math.floor(prior14Count * 0.5)) {
      reasons.push(`Frequency dropped (${prior14Count} → ${recent14Count} visits/2wk)`);
    }

    if (reasons.length > 0) {
      atRiskMembers.push({
        memberId: m.id,
        fullName: m.fullName,
        phone: m.phone,
        reasons,
        missedOpenDays: stats.missedOpenDays,
        daysUntilExpiry,
        pendingFees: m.pendingFees,
        whatsappUrl: createWhatsAppLink(
          m.phone,
          `Hi ${m.fullName}, checking in from ${db.settings.gymName} — we'd love to see you back in training this week!`
        ),
      });
    }
  }

  atRiskMembers.sort((a, b) => b.reasons.length - a.reasons.length || b.missedOpenDays - a.missedOpenDays);

  // Operational
  const openTasksCount = db.tasks.filter((t) => t.status !== 'completed').length;
  const overdueTasksCount = db.tasks.filter(
    (t) => t.status !== 'completed' && t.dueDate < todayISO
  ).length;

  const trainerCounts = new Map<string, number>();
  for (const m of filteredMembers) {
    if (m.assignedTrainer && getEffectiveMembershipStatus(m, todayISO) === 'active') {
      trainerCounts.set(m.assignedTrainer, (trainerCounts.get(m.assignedTrainer) ?? 0) + 1);
    }
  }
  const trainerLoad = Array.from(trainerCounts.entries()).map(([trainer, activeClients]) => ({
    trainer,
    activeClients,
  }));

  const staffPerf = new Map<string, { transactionsRecorded: number; totalCollected: number }>();
  for (const p of filteredPayments) {
    const key = p.createdByName || 'Staff';
    const curr = staffPerf.get(key) ?? { transactionsRecorded: 0, totalCollected: 0 };
    curr.transactionsRecorded += 1;
    curr.totalCollected += p.amount;
    staffPerf.set(key, curr);
  }
  const staffActivitySummary = Array.from(staffPerf.entries()).map(([staffName, val]) => ({
    staffName,
    ...val,
  }));

  return {
    membership: {
      totalMembers,
      activeCount,
      expiredCount,
      frozenCount,
      pendingPaymentCount,
      newRegistrationsInRange,
      renewalsInRange,
      churnedCount: expiredCount,
      retentionRatePct,
      renewalRatePct,
      enquiryTotal,
      enquiryConverted,
      enquiryConversionRatePct,
      planDistribution,
      monthlyGrowth,
    },
    financial: {
      totalCollections,
      monthlyCollections,
      ytdCollections,
      totalExpenses,
      netCashMovement,
      outstandingDues,
      averageRevenuePerMember,
      revenueByPlan,
      paymentMethodBreakdown,
      expenseCategoryBreakdown,
      monthlyTrend,
      previousMonthCollections,
      momChangePct,
    },
    attendance: {
      todayCheckIns,
      weeklyCheckIns,
      monthlyCheckIns,
      avgVisitsPerActiveMember,
      peakDays,
      peakHours,
      estimatedPeakOccupancyPct,
      dailySeries,
    },
    atRiskMembers,
    operational: {
      openTasksCount,
      overdueTasksCount,
      trainerLoad,
      staffActivitySummary,
    },
  };
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  // Prevent CSV formula injection in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function generateCsvContent(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  return '\uFEFF' + lines.join('\n'); // UTF-8 BOM for clean Excel opening
}

/**
 * Computes estimated one-rep max (1RM) using the Epley formula.
 * Returns weight directly for 1 rep.
 */
export function calculateEstimated1RM(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(reps) || reps <= 0) {
    return 0;
  }
  if (reps === 1) return Number(weightKg.toFixed(1));
  return Number((weightKg * (1 + reps / 30)).toFixed(1));
}

