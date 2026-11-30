import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLeaderboard,
  calculateEstimated1RM,
  calculateExpiryDate,
  calculateStreakStats,
  computeOwnerAnalytics,
  DEFAULT_PLANS,
  DETAILED_EXERCISE_LIBRARY,
  formatDayFocusTitle,
  MUSCLE_GROUP_CATALOG,
  resolveSplitFocusToMuscles,
} from './gymLogic';
import type { GymDatabaseState, MemberProfile } from './types';

function makeMember(overrides: Partial<MemberProfile> = {}): MemberProfile {
  return {
    id: 'FF-1001',
    fullName: 'Test Member',
    phone: '9876543210',
    passwordHash: 'hash',
    dateOfBirth: '1995-05-10',
    profileCompleted: true,
    registrationDate: '2026-11-01',
    currentPlan: 'monthly',
    currentExpiryDate: '2026-12-31',
    status: 'active',
    pendingFees: 0,
    advanceCredit: 0,
    referralCode: 'REF1001',
    selectedSplit: 'split_1',
    createdAt: '2026-11-01T08:00:00Z',
    updatedAt: '2026-11-01T08:00:00Z',
    ...overrides,
  };
}

test('calculateExpiryDate handles month-end and leap-year edge cases', () => {
  // Jan 31 + 1 month -> Feb 28 (non-leap year 2026)
  assert.equal(calculateExpiryDate('2026-01-31', 'monthly'), '2026-02-28');
  // Jan 31 + 1 month -> Feb 29 (leap year 2024)
  assert.equal(calculateExpiryDate('2024-01-31', 'monthly'), '2024-02-29');
  // Jan 31 + 3 months -> Apr 30 (30-day month)
  assert.equal(calculateExpiryDate('2026-01-31', 'quarterly'), '2026-04-30');
  // Aug 31 + 6 months -> Feb 28 (next year)
  assert.equal(calculateExpiryDate('2026-08-31', 'half_yearly'), '2027-02-28');
  // Feb 29 2024 + 12 months -> Feb 28 2025
  assert.equal(calculateExpiryDate('2024-02-29', 'yearly'), '2025-02-28');
  // Normal mid-month
  assert.equal(calculateExpiryDate('2026-11-15', 'monthly'), '2026-12-15');
});

test('calculateStreakStats preserves streaks across Sundays and official holidays', () => {
  // 2026-11-28 is Saturday, 2026-11-29 is Sunday, 2026-11-30 is Monday
  const holidays = ['2026-11-26']; // Thursday Nov 26 is a gym holiday
  // Member attended Wed Nov 25, Fri Nov 27, Sat Nov 28, Mon Nov 30 (skipped Thu holiday & Sun)
  const attendance = ['2026-11-25', '2026-11-27', '2026-11-28', '2026-11-30'];
  const stats = calculateStreakStats(attendance, '2026-11-25', holidays, '2026-11-30');

  assert.equal(stats.currentStreak, 4);
  assert.equal(stats.longestStreak, 4);
  assert.equal(stats.totalVisits, 4);
  assert.equal(stats.missedOpenDays, 0);
  assert.equal(stats.consistencyPct, 100);
});

test('calculateStreakStats breaks streak when an open gym day is missed', () => {
  // 2026-11-25 Wed (attended), 2026-11-26 Thu (open, missed), 2026-11-27 Fri (attended), 2026-11-28 Sat (attended), 2026-11-29 Sun (closed), 2026-11-30 Mon (not yet checked in)
  const stats = calculateStreakStats(
    ['2026-11-25', '2026-11-27', '2026-11-28'],
    '2026-11-25',
    [],
    '2026-11-30'
  );
  // Since today (Mon Nov 30) is still open, current streak through Sat Nov 28 is 2 (Fri + Sat)
  assert.equal(stats.currentStreak, 2);
  assert.equal(stats.longestStreak, 2);
  assert.equal(stats.missedOpenDays, 0);
});

test('calculateStreakStats counts missed open days excluding Sundays and holidays', () => {
  // Today is 2026-11-30 (Mon). Last visit was 2026-11-19 (Thu).
  // Days between Nov 20 and Nov 29:
  // Nov 20 Fri (1), Nov 21 Sat (2), Nov 22 Sun (closed), Nov 23 Mon (3), Nov 24 Tue (4),
  // Nov 25 Wed (holiday -> closed), Nov 26 Thu (5), Nov 27 Fri (6), Nov 28 Sat (7), Nov 29 Sun (closed)
  const stats = calculateStreakStats(
    ['2026-11-19'],
    '2026-11-01',
    ['2026-11-25'],
    '2026-11-30'
  );
  assert.equal(stats.missedOpenDays, 7);
  assert.equal(stats.currentStreak, 0);
});

test('buildLeaderboard excludes expired and frozen members and ranks by streak', () => {
  const members = [
    makeMember({ id: 'M1', fullName: 'Aarav Patel', status: 'active', currentExpiryDate: '2026-12-20' }),
    makeMember({ id: 'M2', fullName: 'Riya Sharma', status: 'active', currentExpiryDate: '2026-12-20' }),
    makeMember({ id: 'M3', fullName: 'Kabir Expired', status: 'active', currentExpiryDate: '2026-11-20' }),
    makeMember({ id: 'M4', fullName: 'Neha Frozen', status: 'frozen', currentExpiryDate: '2026-12-20' }),
  ];
  const attendance = [
    { id: 'a1', memberId: 'M1', date: '2026-11-30', checkInTime: '2026-11-30T07:00:00Z', hourOfDay: 7, method: 'qr' as const, verified: true },
    { id: 'a2', memberId: 'M2', date: '2026-11-28', checkInTime: '2026-11-28T07:00:00Z', hourOfDay: 7, method: 'qr' as const, verified: true },
    { id: 'a3', memberId: 'M2', date: '2026-11-30', checkInTime: '2026-11-30T07:00:00Z', hourOfDay: 7, method: 'qr' as const, verified: true },
    { id: 'a4', memberId: 'M3', date: '2026-11-28', checkInTime: '2026-11-28T07:00:00Z', hourOfDay: 7, method: 'qr' as const, verified: true },
  ];
  const board = buildLeaderboard(members, attendance, [], '2026-11-30');
  assert.equal(board.length, 2);
  assert.equal(board[0].memberId, 'M2');
  assert.equal(board[0].currentStreak, 2);
  assert.equal(board[1].memberId, 'M1');
  assert.equal(board[1].currentStreak, 1);
});

test('computeOwnerAnalytics aggregates only real records and excludes reversed financials', () => {
  const db: GymDatabaseState = {
    version: 1,
    settings: {
      gymName: 'FitFlow',
      currencySymbol: '₹',
      maxCapacityPerHour: 30,
      staticFallbackQrCode: 'FITFLOW-DESK-2026',
      adminPermissions: {
        canViewFinancialAnalytics: true,
        canManageExpenses: true,
        canExportReports: true,
        canEditExpiryDates: true,
        canManageHolidaysAndAnnouncements: true,
      },
      plans: DEFAULT_PLANS,
    },
    staff: [],
    members: [
      makeMember({ id: 'M1', currentPlan: 'monthly', pendingFees: 500 }),
      makeMember({ id: 'M2', currentPlan: 'quarterly', currentExpiryDate: '2026-11-20', pendingFees: 0 }),
    ],
    membershipHistory: [],
    attendance: [
      { id: 'att1', memberId: 'M1', date: '2026-11-30', checkInTime: '2026-11-30T08:00:00Z', hourOfDay: 8, method: 'qr', verified: true },
    ],
    payments: [
      { id: 'p1', receiptNumber: 'REC-1', memberId: 'M1', memberName: 'Test Member', amount: 1500, date: '2026-11-10', method: 'upi', kind: 'full', createdAt: '2026-11-10', createdBy: 'S1', createdByName: 'Owner' },
      { id: 'p2', receiptNumber: 'REC-2', memberId: 'M1', memberName: 'Test Member', amount: 1000, date: '2026-11-11', method: 'cash', kind: 'partial', createdAt: '2026-11-11', createdBy: 'S1', createdByName: 'Owner', reversed: true },
    ],
    expenses: [
      { id: 'e1', category: 'rent', title: 'Gym Rent', amount: 500, date: '2026-11-05', method: 'bank_transfer', createdAt: '2026-11-05', createdBy: 'S1', createdByName: 'Owner' },
    ],
    holidays: [],
    announcements: [],
    tasks: [],
    enquiries: [],
    workoutLogs: [],
    bodyMetrics: [],
    auditLogs: [],
  };

  const analytics = computeOwnerAnalytics(db, { month: 'all', year: 'all' }, '2026-11-30');
  assert.equal(analytics.membership.totalMembers, 2);
  assert.equal(analytics.membership.activeCount, 1);
  assert.equal(analytics.membership.expiredCount, 1);
  assert.equal(analytics.financial.totalCollections, 1500); // reversed p2 excluded
  assert.equal(analytics.financial.totalExpenses, 500);
  assert.equal(analytics.financial.netCashMovement, 1000);
  assert.equal(analytics.financial.outstandingDues, 500);
  assert.equal(analytics.attendance.todayCheckIns, 1);
});

test('MUSCLE_GROUP_CATALOG and DETAILED_EXERCISE_LIBRARY provide 12-15 sub-part exercises per muscle', () => {
  for (const cat of MUSCLE_GROUP_CATALOG) {
    const items = DETAILED_EXERCISE_LIBRARY.filter((ex) => ex.muscleGroup === cat.muscleGroup);
    assert.ok(
      items.length >= 12 && items.length <= 15,
      `Expected 12-15 exercises for ${cat.muscleGroup}, found ${items.length}`
    );
    assert.ok(
      cat.subParts.length >= 3,
      `Expected at least 3 sub-parts for ${cat.muscleGroup}`
    );
    const subPartsPresent = new Set(items.map((ex) => ex.subPart));
    for (const sp of cat.subParts) {
      assert.ok(
        subPartsPresent.has(sp),
        `Expected sub-part "${sp}" to have exercises in ${cat.muscleGroup}`
      );
    }
  }
});

test('resolveSplitFocusToMuscles and formatDayFocusTitle map split focus labels accurately', () => {
  assert.deepEqual(resolveSplitFocusToMuscles('Back'), ['Back']);
  assert.deepEqual(resolveSplitFocusToMuscles('Chest'), ['Chest']);
  assert.deepEqual(resolveSplitFocusToMuscles('Arms'), ['Biceps and Triceps']);
  assert.deepEqual(resolveSplitFocusToMuscles('Push'), ['Chest', 'Shoulders', 'Biceps and Triceps']);
  assert.deepEqual(resolveSplitFocusToMuscles('Pull'), ['Back', 'Biceps and Triceps']);
  assert.equal(formatDayFocusTitle('Back'), 'Back Day');
  assert.equal(formatDayFocusTitle('Rest'), 'Rest & Recovery Day');
});

test('calculateEstimated1RM computes single and multi-rep 1RM accurately', () => {
  assert.equal(calculateEstimated1RM(100, 1), 100);
  assert.equal(calculateEstimated1RM(100, 6), 120);
  assert.equal(calculateEstimated1RM(80, 10), 106.7);
  assert.equal(calculateEstimated1RM(0, 5), 0);
});

