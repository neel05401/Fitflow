import React, { useMemo, useState } from 'react';
import { BarChart3, MessageCircle, ShieldAlert } from 'lucide-react';
import { canStaff, formatCurrency, type StaffAppState } from '../api';
import { computeOwnerAnalytics } from '../../shared/gymLogic';
import type { MembershipStatus, PlanDuration } from '../../shared/types';
import { SimpleBarChart, SimpleDonutChart, SimpleLineChart } from './Charts';

interface AnalyticsViewProps {
  state: StaffAppState;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ state }) => {
  const { todayISO, settings } = state;
  const currency = settings.currencySymbol;
  const canViewFin = canStaff(state, 'canViewFinancialAnalytics');

  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [yearFilter, setYearFilter] = useState<string>(todayISO.slice(0, 4));
  const [planFilter, setPlanFilter] = useState<PlanDuration | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<MembershipStatus | 'all'>('all');

  const availableMonths = useMemo(() => {
    const set = new Set<string>([todayISO.slice(0, 7)]);
    for (const p of state.payments) set.add(p.date.slice(0, 7));
    for (const a of state.attendance) set.add(a.date.slice(0, 7));
    return Array.from(set).sort().reverse();
  }, [state.payments, state.attendance, todayISO]);

  const analytics = useMemo(
    () =>
      computeOwnerAnalytics(
        state as never,
        {
          month: monthFilter,
          year: yearFilter,
          plan: planFilter,
          status: statusFilter,
        },
        todayISO
      ),
    [state, monthFilter, yearFilter, planFilter, statusFilter, todayISO]
  );

  const planColors = ['#22C55E', '#84CC16', '#38BDF8', '#A78BFA'];
  const expColors = ['#F59E0B', '#F43F5E', '#38BDF8', '#A78BFA', '#22C55E', '#94A3B8'];

  return (
    <div className="space-y-8">
      {/* Header & Interactive Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <BarChart3 className="h-6 w-6 text-emerald-400" />
            Owner Decision Analytics
          </h1>
          <p className="text-sm text-slate-400">
            Calculated directly from live membership, attendance, payment, and enquiry records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter analytics by month"
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="rounded-lg border border-white/12 bg-[#121720] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter analytics by year"
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            className="rounded-lg border border-white/12 bg-[#121720] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Years</option>
            <option value={todayISO.slice(0, 4)}>{todayISO.slice(0, 4)}</option>
          </select>

          <select
            aria-label="Filter analytics by plan"
            value={planFilter}
            onChange={(e) => setPlanFilter(e.target.value as PlanDuration | 'all')}
            className="rounded-lg border border-white/12 bg-[#121720] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Plans</option>
            {settings.plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter analytics by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as MembershipStatus | 'all')}
            className="rounded-lg border border-white/12 bg-[#121720] px-3 py-2 text-xs text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
            <option value="frozen">Frozen</option>
          </select>
        </div>
      </div>

      {/* 1. Membership Analytics */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-white">1. Membership Analytics</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Active</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-400">
              {analytics.membership.activeCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">New Joins</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-white">
              {analytics.membership.newRegistrationsInRange}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Renewals</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-lime-400">
              {analytics.membership.renewalsInRange}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Expired / Churn</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-rose-400">
              {analytics.membership.expiredCount}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Retention Rate</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-white">
              {analytics.membership.retentionRatePct}%
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Enquiry Conv.</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-sky-400">
              {analytics.membership.enquiryConversionRatePct}%
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                Monthly Registrations vs Renewals
              </h3>
              <span className="font-mono text-xs text-slate-400">
                Renewal Rate: {analytics.membership.renewalRatePct}%
              </span>
            </div>
            <SimpleBarChart
              data={analytics.membership.monthlyGrowth.map((g) => ({
                label: g.month.slice(2),
                value: g.registrations,
                secondaryValue: g.renewals,
              }))}
              primaryLabel="New Joins"
              secondaryLabel="Renewals"
              height={180}
            />
          </div>

          <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Membership Plan Distribution</h3>
            <SimpleDonutChart
              slices={analytics.membership.planDistribution.map((p, idx) => ({
                label: p.plan,
                value: p.count,
                color: planColors[idx % planColors.length],
              }))}
              centerLabel="Members"
              centerValue={String(analytics.membership.totalMembers)}
            />
          </div>
        </div>
      </section>

      {/* 2. Financial Analytics */}
      {canViewFin && (
        <section className="space-y-4">
          <h2 className="font-display text-lg font-bold text-white">2. Financial Analytics</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">Filtered Collections</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-400">
                {formatCurrency(analytics.financial.totalCollections, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">YTD Collections</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                {formatCurrency(analytics.financial.ytdCollections, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">Expenses</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-rose-400">
                {formatCurrency(analytics.financial.totalExpenses, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">Net Cash</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                {formatCurrency(analytics.financial.netCashMovement, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">Avg Rev / Member</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-white">
                {formatCurrency(analytics.financial.averageRevenuePerMember, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">MoM Change</div>
              <div className="mt-1 font-mono text-lg font-bold tabular-nums text-lime-400">
                {analytics.financial.momChangePct === null
                  ? 'N/A'
                  : `${analytics.financial.momChangePct > 0 ? '+' : ''}${
                      analytics.financial.momChangePct
                    }%`}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Revenue by Membership Plan</h3>
              <SimpleBarChart
                data={analytics.financial.revenueByPlan.map((r) => ({
                  label: r.plan,
                  value: r.amount,
                }))}
                primaryLabel="Revenue"
                valuePrefix={currency}
                height={180}
              />
            </div>

            <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Expense Category Breakdown</h3>
              <SimpleDonutChart
                slices={analytics.financial.expenseCategoryBreakdown.map((e, idx) => ({
                  label: e.category,
                  value: e.amount,
                  color: expColors[idx % expColors.length],
                }))}
                centerLabel="Expenses"
                centerValue={formatCurrency(analytics.financial.totalExpenses, currency)}
                valuePrefix={currency}
              />
            </div>
          </div>
        </section>
      )}

      {/* 3. Attendance & Operational Analytics */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-bold text-white">
          3. Attendance, Peak Hours & Capacity
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Today Check-Ins</div>
            <div className="mt-1 font-mono text-2xl font-bold text-emerald-400">
              {analytics.attendance.todayCheckIns}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Weekly Check-Ins</div>
            <div className="mt-1 font-mono text-2xl font-bold text-white">
              {analytics.attendance.weeklyCheckIns}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Avg Visits / Active Member</div>
            <div className="mt-1 font-mono text-2xl font-bold text-white">
              {analytics.attendance.avgVisitsPerActiveMember}
            </div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
            <div className="text-xs text-slate-400">Peak Hour Occupancy Est.</div>
            <div className="mt-1 font-mono text-2xl font-bold text-lime-400">
              {analytics.attendance.estimatedPeakOccupancyPct}%
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">14-Day Daily Attendance Trend</h3>
            <SimpleLineChart
              points={analytics.attendance.dailySeries.map((d) => ({
                label: d.date,
                value: d.count,
              }))}
              unit=" check-ins"
            />
          </div>

          <div className="lg:col-span-3 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Peak Days</h3>
            <SimpleBarChart
              data={analytics.attendance.peakDays.map((d) => ({
                label: d.day,
                value: d.count,
              }))}
              primaryLabel="Visits"
              height={175}
            />
          </div>

          <div className="lg:col-span-3 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white">Peak Hours Heatmap</h3>
            <div className="grid grid-cols-3 gap-1.5">
              {analytics.attendance.peakHours.map((h) => {
                const max = Math.max(1, ...analytics.attendance.peakHours.map((x) => x.count));
                const ratio = h.count / max;
                const bg =
                  h.count === 0
                    ? 'bg-[#0D1219] text-slate-500'
                    : ratio > 0.65
                    ? 'bg-emerald-500/35 text-emerald-200 border-emerald-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20';
                return (
                  <div
                    key={h.hour}
                    className={`rounded border border-white/6 px-2 py-1.5 text-center font-mono text-[11px] ${bg}`}
                  >
                    <div>{h.label}</div>
                    <div className="font-bold">{h.count}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 4. Retention & At-Risk Follow-Up List + Operational Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-amber-400" />
              Member Retention & Risk Follow-Up List ({analytics.atRiskMembers.length})
            </h2>
            <p className="text-xs text-slate-400">
              Flags 7/14 open-day absences, expiring plans, frequency drops, and pending fees.
            </p>
          </div>

          {analytics.atRiskMembers.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No at-risk members flagged right now.
            </p>
          ) : (
            <div className="divide-y divide-white/8">
              {analytics.atRiskMembers.map((risk) => (
                <div
                  key={risk.memberId}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-medium text-sm text-white">
                      {risk.fullName}{' '}
                      <span className="font-mono text-xs text-slate-400">({risk.memberId})</span>
                    </div>
                    <div className="mt-1 text-xs text-amber-300">
                      {risk.reasons.join(' · ')}
                    </div>
                  </div>
                  <a
                    href={risk.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 shrink-0 self-start sm:self-center"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Follow Up
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-4 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="font-display text-base font-bold text-white">PT & Staff Summary</h3>
            <p className="text-xs text-slate-400">Real trainer client loads & staff collections</p>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-300">Active PT Client Load</div>
            {analytics.operational.trainerLoad.length === 0 ? (
              <p className="text-xs text-slate-500">No trainers assigned yet.</p>
            ) : (
              analytics.operational.trainerLoad.map((t) => (
                <div key={t.trainer} className="flex justify-between text-xs py-1">
                  <span className="text-slate-200">{t.trainer}</span>
                  <span className="font-mono text-emerald-400">{t.activeClients} active</span>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-white/8 pt-4 space-y-2">
            <div className="text-xs font-semibold text-slate-300">Staff Collection Activity</div>
            {analytics.operational.staffActivitySummary.map((s) => (
              <div key={s.staffName} className="flex justify-between text-xs py-1">
                <span className="text-slate-200">{s.staffName}</span>
                <span className="font-mono text-slate-300">
                  {s.transactionsRecorded} tx · {formatCurrency(s.totalCollected, currency)}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
