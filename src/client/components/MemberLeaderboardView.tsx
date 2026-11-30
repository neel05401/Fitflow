import React, { useMemo, useState } from 'react';
import { Award, Calendar as CalendarIcon, Flame, Trophy } from 'lucide-react';
import { isStaffState, type AppStatePayload } from '../api';
import {
  calculateStreakStats,
  formatISODateUTC,
  isSundayISO,
  parseISODateUTC,
} from '../../shared/gymLogic';

interface MemberLeaderboardViewProps {
  state: AppStatePayload;
  mode?: 'streaks' | 'leaderboard' | 'both';
  onInspectMember?: (memberId: string) => void;
  onOpenLeaderboard?: () => void;
}

export const MemberLeaderboardView: React.FC<MemberLeaderboardViewProps> = ({
  state,
  mode = 'both',
  onInspectMember,
  onOpenLeaderboard,
}) => {
  const showStreaks = mode === 'streaks' || mode === 'both';
  const showLeaderboard = mode === 'leaderboard' || mode === 'both';
  const isStaff = isStaffState(state);
  const { holidays, todayISO, leaderboard } = state;

  const [selectedStaffMemberId, setSelectedStaffMemberId] = useState<string>(() => {
    if (!isStaff) return '';
    return leaderboard[0]?.memberId ?? state.members[0]?.id ?? '';
  });

  const targetMember = useMemo(() => {
    if (!isStaff) return state.me;
    return (
      state.members.find((m) => m.id === selectedStaffMemberId) ??
      state.members[0] ??
      null
    );
  }, [isStaff, state, selectedStaffMemberId]);

  const targetAttendance = useMemo(() => {
    if (!isStaff) return state.myAttendance;
    if (!targetMember) return [];
    return state.attendance.filter((a) => a.memberId === targetMember.id);
  }, [isStaff, state, targetMember]);

  const holidayMap = useMemo(() => new Map(holidays.map((h) => [h.date, h])), [holidays]);
  const holidayDates = useMemo(() => holidays.map((h) => h.date), [holidays]);
  const attendanceDates = useMemo(() => targetAttendance.map((a) => a.date), [targetAttendance]);
  const attendedSet = useMemo(() => new Set(attendanceDates), [attendanceDates]);

  const stats = useMemo(
    () =>
      calculateStreakStats(
        attendanceDates,
        targetMember?.registrationDate ?? todayISO,
        holidayDates,
        todayISO
      ),
    [attendanceDates, targetMember?.registrationDate, holidayDates, todayISO]
  );

  const [calendarMonth, setCalendarMonth] = useState(todayISO.slice(0, 7));

  const calendarCells = useMemo(() => {
    const [yStr, mStr] = calendarMonth.split('-');
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const firstDay = new Date(Date.UTC(year, monthIdx, 1));
    const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
    // Monday-first grid: Mon=0 .. Sun=6
    const startOffset = (firstDay.getUTCDay() + 6) % 7;

    const cells: Array<{
      dateISO: string | null;
      dayNum: number | null;
      kind: 'empty' | 'attended' | 'holiday' | 'sunday' | 'missed' | 'future' | 'pre_reg';
      tooltip?: string;
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateISO: null, dayNum: null, kind: 'empty' });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateISO = formatISODateUTC(new Date(Date.UTC(year, monthIdx, d)));
      const holiday = holidayMap.get(dateISO);
      const attended = attendedSet.has(dateISO);
      const sunday = isSundayISO(dateISO);

      let kind: (typeof cells)[number]['kind'] = 'missed';
      let tooltip = dateISO;
      if (attended) {
        kind = 'attended';
        tooltip = `${dateISO} · Checked in`;
      } else if (holiday) {
        kind = 'holiday';
        tooltip = `${dateISO} · Holiday (${holiday.title}) — streak protected`;
      } else if (sunday) {
        kind = 'sunday';
        tooltip = `${dateISO} · Sunday (Gym Closed) — streak protected`;
      } else if (dateISO > todayISO) {
        kind = 'future';
      } else if (dateISO < (targetMember?.registrationDate ?? todayISO)) {
        kind = 'pre_reg';
      } else if (dateISO === todayISO) {
        kind = 'future';
        tooltip = `${dateISO} · Open today`;
      }
      cells.push({ dateISO, dayNum: d, kind, tooltip });
    }
    return cells;
  }, [calendarMonth, holidayMap, attendedSet, todayISO, targetMember?.registrationDate]);

  const shiftMonth = (delta: number) => {
    const dt = parseISODateUTC(`${calendarMonth}-01`);
    dt.setUTCMonth(dt.getUTCMonth() + delta);
    setCalendarMonth(formatISODateUTC(dt).slice(0, 7));
  };

  const myRankEntry = targetMember
    ? leaderboard.find((e) => e.memberId === targetMember.id)
    : undefined;

  return (
    <div className="space-y-8">
      {isStaff && state.members.length > 0 && showStreaks && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#121720] p-4">
          <div>
            <h1 className="font-display text-lg font-bold text-white">
              {mode === 'streaks' ? 'Member Streaks & Protected Calendar' : 'Member Streaks & Attendance Leaderboard'}
            </h1>
            <p className="text-xs text-slate-400">
              Inspect any member’s streak calendar, badges, and open-day consistency.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="staff-streak-member" className="text-xs text-slate-400 whitespace-nowrap">
              Inspect Member:
            </label>
            <select
              id="staff-streak-member"
              value={targetMember?.id ?? ''}
              onChange={(e) => setSelectedStaffMemberId(e.target.value)}
              className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              {state.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.id})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {showStreaks && (
        <>
          {/* Streak Summary Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
          <div className="text-xs text-slate-400">Current Streak</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-emerald-400">
              {stats.currentStreak}
            </span>
            <span className="text-xs text-slate-400">
              {stats.currentStreak === 1 ? 'open day' : 'open days'}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
          <div className="text-xs text-slate-400">Longest Streak</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-white">
              {stats.longestStreak}
            </span>
            <span className="text-xs text-slate-400">days</span>
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
          <div className="text-xs text-slate-400">Total Attendance</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-white">
              {stats.totalVisits}
            </span>
            <span className="text-xs text-slate-400">visits</span>
          </div>
        </div>
        <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
          <div className="text-xs text-slate-400">Open-Day Consistency</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-lime-400">
              {stats.consistencyPct}%
            </span>
            <span className="text-xs text-slate-400">
              {myRankEntry ? `Rank #${myRankEntry.rank}` : 'Active members'}
            </span>
          </div>
        </div>
      </div>

      {/* Achievement Badges */}
      <section className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Award className="h-5 w-5 text-lime-400" />
              Achievement Milestones
            </h2>
            <p className="text-xs text-slate-400">
              Sundays and official gym holidays never break your streak.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            '7-Day Streak',
            '14-Day Streak',
            '30-Day Streak',
            '50 Visits',
            '100 Visits',
            'Consistency Champion',
          ].map((badge) => {
            const unlocked = stats.badges.includes(badge);
            return (
              <div
                key={badge}
                className={`rounded-lg border p-3 text-center ${
                  unlocked
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-white/8 bg-[#0D1219] text-slate-500'
                }`}
              >
                <div className="text-xs font-semibold">{badge}</div>
                <div className="mt-1 text-[11px]">{unlocked ? 'Unlocked' : 'In Progress'}</div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Calendar + Leaderboard Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Monthly Attendance Calendar */}
        <section
          className={`${
            showLeaderboard ? 'lg:col-span-5' : 'lg:col-span-12'
          } rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4`}
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <CalendarIcon className="h-4 w-4 text-emerald-400" />
              Attendance Calendar
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Prev
              </button>
              <span className="font-mono text-xs text-slate-200">{calendarMonth}</span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-400">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.dayNum) return <div key={`e-${idx}`} className="h-9" />;
              let cls = 'bg-[#0D1219] text-slate-500 border-white/5';
              if (cell.kind === 'attended') {
                cls = 'bg-emerald-500/25 text-emerald-300 border-emerald-500/40 font-semibold';
              } else if (cell.kind === 'holiday') {
                cls = 'bg-amber-500/15 text-amber-300 border-amber-500/30';
              } else if (cell.kind === 'sunday') {
                cls = 'bg-slate-800/40 text-slate-400 border-white/5';
              } else if (cell.kind === 'missed') {
                cls = 'bg-rose-500/10 text-rose-300/70 border-rose-500/15';
              }
              return (
                <div
                  key={cell.dateISO}
                  title={cell.tooltip}
                  className={`flex h-9 items-center justify-center rounded-md border font-mono text-xs tabular-nums ${cls}`}
                >
                  {cell.dayNum}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500/40" /> Attended
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500/30" /> Holiday (Protected)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-700" /> Sunday (Protected)
            </span>
          </div>

          {/* Recent Attendance History */}
          <div className="border-t border-white/8 pt-4 space-y-2">
            <h3 className="text-xs font-semibold text-slate-300">Recent Check-ins</h3>
            {targetAttendance.length === 0 ? (
              <p className="text-xs text-slate-500">No check-ins recorded yet.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto divide-y divide-white/6">
                {targetAttendance.slice(0, 10).map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between py-2 text-xs text-slate-300"
                  >
                    <span className="font-mono">{att.date}</span>
                    <span className="text-slate-400">
                      {new Date(att.checkInTime).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {att.method === 'qr' ? 'QR Scan' : 'Front Desk'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
        </>
      )}

      {showLeaderboard && (
        <section className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Trophy className="h-5 w-5 text-emerald-400" />
                Gym Attendance Leaderboard
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Verified active members ranked by current streak, longest streak, and consistency.
              </p>
            </div>
            {myRankEntry && (
              <div className="font-mono text-xs text-emerald-400">
                Your Rank: #{myRankEntry.rank} · {myRankEntry.currentStreak}d streak
              </div>
            )}
          </div>

          {leaderboard.length >= 3 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {leaderboard.slice(0, 3).map((top) => (
                <div
                  key={top.memberId}
                  className={`rounded-lg border p-4 flex items-center justify-between gap-3 ${
                    top.rank === 1
                      ? 'border-emerald-500/40 bg-emerald-500/10'
                      : 'border-white/8 bg-[#0D1219]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1A212E] font-display text-xs font-bold text-emerald-300 border border-white/10">
                      #{top.rank}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">{top.fullName}</div>
                      <div className="text-[11px] text-slate-400">
                        {top.consistencyPct}% consistency
                      </div>
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1 font-mono text-sm font-bold text-emerald-400 shrink-0">
                    <Flame className="h-4 w-4" />
                    {top.currentStreak}d
                  </div>
                </div>
              ))}
            </div>
          )}

          {leaderboard.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              No active leaderboard entries yet.
            </p>
          ) : (
            <div className="divide-y divide-white/8">
              {leaderboard.map((entry) => {
                const isSelected = targetMember?.id === entry.memberId;
                return (
                  <div
                    key={entry.memberId}
                    className={`flex items-center justify-between gap-3 py-3.5 px-3 rounded-lg ${
                      isSelected ? 'bg-emerald-500/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-7 font-mono text-sm font-bold tabular-nums text-slate-400 shrink-0">
                        #{entry.rank}
                      </div>
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#1A212E] font-display text-xs font-bold text-emerald-300 border border-white/10">
                        {entry.initials}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm text-white truncate">
                            {entry.fullName}
                          </span>
                          {!isStaff && isSelected && (
                            <span className="text-[11px] font-medium text-emerald-400">(You)</span>
                          )}
                          {isStaff && onInspectMember && (
                            <button
                              type="button"
                              onClick={() => onInspectMember(entry.memberId)}
                              className="text-[11px] font-medium text-emerald-400 hover:underline cursor-pointer"
                            >
                              Open Profile
                            </button>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 truncate">
                          Longest {entry.longestStreak}d · {entry.consistencyPct}% consistency
                          {entry.badges.length > 0 ? ` · ${entry.badges[0]}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums text-emerald-400 shrink-0">
                      <Flame className="h-4 w-4" />
                      {entry.currentStreak}d
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {mode === 'streaks' && onOpenLeaderboard && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
          >
            <Trophy className="h-4 w-4" />
            Compare on Gym Leaderboard →
          </button>
        </div>
      )}
    </div>
  );
};
