import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Dumbbell,
  Flame,
  MessageCircle,
  QrCode,
  Trophy,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  canStaff,
  formatCurrency,
  type StaffAppState,
} from '../api';
import {
  computeOwnerAnalytics,
  formatDayFocusTitle,
  generateAutomatedReminders,
  getDayOfWeekKey,
  PRESET_WORKOUT_SPLITS,
  resolveSplitFocusToMuscles,
  type MuscleGroupKey,
} from '../../shared/gymLogic';
import type { MemberFilterPreset } from './MembersManagementView';

export type StaffNavTarget =
  | 'overview'
  | 'members'
  | 'attendance'
  | 'workouts'
  | 'streaks'
  | 'leaderboard'
  | 'announcements'
  | 'financials'
  | 'analytics'
  | 'operations'
  | 'profile';

export interface StaffNavigateOptions {
  memberFilter?: MemberFilterPreset;
  memberId?: string | null;
  muscleGroup?: MuscleGroupKey | null;
}

interface StaffOverviewViewProps {
  state: StaffAppState;
  onNavigate: (tab: StaffNavTarget, options?: StaffNavigateOptions) => void;
  onOpenAddMember: () => void;
}

export const StaffOverviewView: React.FC<StaffOverviewViewProps> = ({
  state,
  onNavigate,
  onOpenAddMember,
}) => {
  const { todayISO, settings } = state;
  const currency = settings.currencySymbol;
  const canViewFin = canStaff(state, 'canViewFinancialAnalytics');

  const analytics = useMemo(
    () =>
      computeOwnerAnalytics(
        state as never,
        { month: todayISO.slice(0, 7), year: todayISO.slice(0, 4) },
        todayISO
      ),
    [state, todayISO]
  );

  const reminders = useMemo(
    () => generateAutomatedReminders(state as never, todayISO),
    [state, todayISO]
  );

  const todayCheckIns = state.attendance.filter((a) => a.date === todayISO);
  const memberById = useMemo(
    () => new Map(state.members.map((m) => [m.id, m])),
    [state.members]
  );
  const pendingTasks = state.tasks.filter((t) => t.status !== 'completed');

  const todayDayKey = getDayOfWeekKey(todayISO);
  const floorFocus = PRESET_WORKOUT_SPLITS.split_1.days[todayDayKey] ?? 'Training';
  const floorDayTitle = formatDayFocusTitle(floorFocus);
  const floorPrimaryMuscle = resolveSplitFocusToMuscles(floorFocus)[0];

  return (
    <div className="space-y-6">
      {/* Header & Primary Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            {settings.gymName} — Operations Overview
          </h1>
          <p className="text-sm text-slate-400">
            Click any metric card or activity item to open detailed records · Today{' '}
            <span className="font-mono text-slate-300">{todayISO}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenAddMember}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4" />
            Add Member
          </button>
          <button
            type="button"
            onClick={() => onNavigate('financials')}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/12 bg-[#121720] px-4 py-2 text-sm font-medium text-white hover:bg-[#1A212E] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Wallet className="h-4 w-4 text-emerald-400" />
            Record Payment
          </button>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-white/12 bg-[#121720] px-4 py-2 text-sm font-medium text-white hover:bg-[#1A212E] transition-colors cursor-pointer whitespace-nowrap"
          >
            <QrCode className="h-4 w-4 text-lime-400" />
            Desk QR
          </button>
        </div>
      </div>

      {/* Interactive Navigative KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('members', { memberFilter: 'active' })}
          className="group rounded-xl border border-white/8 bg-[#121720] p-4 sm:p-5 text-left hover:border-emerald-500/40 hover:bg-[#161D28] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Members</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-emerald-400 transition-colors" />
          </div>
          <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-white">
            {analytics.membership.activeCount}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {analytics.membership.expiredCount} expired · {analytics.membership.frozenCount} frozen
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="group rounded-xl border border-white/8 bg-[#121720] p-4 sm:p-5 text-left hover:border-emerald-500/40 hover:bg-[#161D28] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Today’s Check-Ins</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-emerald-400 transition-colors" />
          </div>
          <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-emerald-400">
            {analytics.attendance.todayCheckIns}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {analytics.attendance.weeklyCheckIns} visits last 7 days
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(canViewFin ? 'financials' : 'analytics')}
          className="group rounded-xl border border-white/8 bg-[#121720] p-4 sm:p-5 text-left hover:border-emerald-500/40 hover:bg-[#161D28] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Monthly Collections</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-emerald-400 transition-colors" />
          </div>
          <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-white">
            {canViewFin
              ? formatCurrency(analytics.financial.monthlyCollections, currency)
              : 'Restricted'}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {canViewFin
              ? `All-time net: ${formatCurrency(analytics.financial.netCashMovement, currency)}`
              : 'Owner access only'}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('members', { memberFilter: 'pending_payment' })}
          className="group rounded-xl border border-white/8 bg-[#121720] p-4 sm:p-5 text-left hover:border-amber-500/40 hover:bg-[#161D28] transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Outstanding Dues</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-slate-500 group-hover:text-amber-400 transition-colors" />
          </div>
          <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-amber-400">
            {formatCurrency(analytics.financial.outstandingDues, currency)}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {analytics.atRiskMembers.length} member(s) need follow-up
          </div>
        </button>
      </div>

      {/* Main Split: Automated Reminders & Today's Live Check-ins + Tasks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Reminders & At-Risk Follow-ups */}
        <section className="lg:col-span-7 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-400" />
                Actionable Reminders & Follow-Ups
              </h2>
              <p className="text-xs text-slate-400">
                Click any item to open the member’s profile or due operational task.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('operations')}
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              View all <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {reminders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-white/10 py-8 text-center text-sm text-slate-400">
              All memberships, attendance, and tasks are on track today.
            </div>
          ) : (
            <div className="divide-y divide-white/8">
              {reminders.slice(0, 6).map((rem) => (
                <div
                  key={rem.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (rem.memberId) {
                        onNavigate('members', { memberId: rem.memberId });
                      } else {
                        onNavigate('operations');
                      }
                    }}
                    className="min-w-0 flex-1 text-left rounded-md px-1.5 py-1 hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          rem.severity === 'urgent'
                            ? 'text-rose-400'
                            : rem.severity === 'warning'
                            ? 'text-amber-400'
                            : 'text-sky-400'
                        }`}
                      >
                        [{rem.severity.toUpperCase()}]
                      </span>
                      <span className="text-sm font-medium text-white truncate">{rem.title}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{rem.description}</p>
                  </button>

                  {rem.whatsappUrl && (
                    <a
                      href={rem.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 shrink-0 self-start sm:self-center"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Column: Live Today Check-ins + Upcoming Tasks */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Live Today Check-Ins
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Attendance Desk
              </button>
            </div>
            {todayCheckIns.length === 0 ? (
              <p className="text-sm text-slate-400 py-3">No check-ins recorded yet today.</p>
            ) : (
              <div className="divide-y divide-white/8 max-h-48 overflow-y-auto">
                {todayCheckIns.map((att) => {
                  const m = memberById.get(att.memberId);
                  return (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => onNavigate('members', { memberId: att.memberId })}
                      className="w-full py-2.5 px-1.5 flex items-center justify-between text-left text-xs rounded-md hover:bg-white/[0.04] transition-colors cursor-pointer"
                    >
                      <div>
                        <div className="font-medium text-white">
                          {m?.fullName ?? att.memberId}
                        </div>
                        <div className="font-mono text-slate-400">{att.memberId}</div>
                      </div>
                      <div className="text-right font-mono text-slate-300">
                        {new Date(att.checkInTime).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        <div className="text-[11px] text-emerald-400">
                          {att.method === 'qr' ? 'QR' : 'Desk'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-lime-400" />
                Pending Gym Tasks ({pendingTasks.length})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('operations')}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
              >
                Manage Tasks
              </button>
            </div>
            {pendingTasks.length === 0 ? (
              <p className="text-sm text-slate-400 py-2">No pending tasks.</p>
            ) : (
              <div className="divide-y divide-white/8">
                {pendingTasks.slice(0, 4).map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onNavigate('operations')}
                    className="w-full py-2.5 px-1.5 flex items-center justify-between gap-3 text-left text-xs rounded-md hover:bg-white/[0.04] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-white truncate">{task.title}</div>
                      <div className="font-mono text-slate-400">Due {task.dueDate}</div>
                    </div>
                    {task.amount !== undefined && (
                      <span className="font-mono font-semibold text-amber-300 shrink-0">
                        {formatCurrency(task.amount, currency)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Floor Training Focus & Streak Leaderboard Quick Jump (Full Member Parity) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <button
          type="button"
          onClick={() =>
            onNavigate('workouts', {
              muscleGroup:
                floorFocus.trim().toLowerCase() === 'rest' ? null : floorPrimaryMuscle,
            })
          }
          className="lg:col-span-5 group rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 text-left hover:border-emerald-500/40 hover:bg-[#161D28] transition-colors cursor-pointer flex flex-col justify-between gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-400">
              <Dumbbell className="h-4 w-4 text-emerald-400" />
              Today ({todayDayKey}) Floor Workout Focus
            </span>
            <ArrowUpRight className="h-4 w-4 text-slate-500 group-hover:text-emerald-400 transition-colors" />
          </div>
          <div>
            <div className="font-display text-xl font-bold text-emerald-400">{floorDayTitle}</div>
            <p className="mt-1 text-xs text-slate-400">
              Open workout splits & muscle sub-part exercises ({floorPrimaryMuscle} exercises grouped by anatomy)
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('leaderboard')}
          className="lg:col-span-7 group rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 text-left hover:border-emerald-500/40 hover:bg-[#161D28] transition-colors cursor-pointer space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-400">
              <Trophy className="h-4 w-4 text-lime-400" />
              Member Streak Leaderboard Snapshot
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
              Open Leaderboard <ArrowUpRight className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {state.leaderboard.slice(0, 3).map((entry) => (
              <div
                key={entry.memberId}
                className="rounded-lg border border-white/8 bg-[#0D1219] px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-white truncate">
                    #{entry.rank} {entry.fullName}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {entry.consistencyPct}% consistency
                  </div>
                </div>
                <div className="inline-flex items-center gap-1 font-mono text-xs font-bold text-emerald-400 shrink-0">
                  <Flame className="h-3.5 w-3.5" />
                  {entry.currentStreak}d
                </div>
              </div>
            ))}
          </div>
        </button>
      </div>
    </div>
  );
};
