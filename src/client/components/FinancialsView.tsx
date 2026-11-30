import React, { useMemo, useState } from 'react';
import {
  Download,
  FileText,
  Plus,
  RotateCcw,
  Wallet,
  X,
} from 'lucide-react';
import {
  apiRequest,
  canStaff,
  downloadTextFile,
  formatCurrency,
  type StaffAppState,
} from '../api';
import {
  computeOwnerAnalytics,
  generateCsvContent,
} from '../../shared/gymLogic';
import type {
  ExpenseCategory,
  PaymentKind,
  PaymentMethod,
  PaymentRecord,
} from '../../shared/types';
import { SimpleBarChart, SimpleDonutChart } from './Charts';

interface FinancialsViewProps {
  state: StaffAppState;
  token: string;
  onRefresh: () => Promise<void>;
}

const EXPENSE_CATEGORIES: Array<{ id: ExpenseCategory; label: string }> = [
  { id: 'electricity', label: 'Electricity' },
  { id: 'rent', label: 'Rent' },
  { id: 'staff_salaries', label: 'Staff Salaries' },
  { id: 'repairs', label: 'Repairs' },
  { id: 'equipment', label: 'Equipment' },
  { id: 'cleaning', label: 'Cleaning' },
  { id: 'marketing', label: 'Marketing' },
  { id: 'other', label: 'Other' },
];

export const FinancialsView: React.FC<FinancialsViewProps> = ({
  state,
  token,
  onRefresh,
}) => {
  const { todayISO, settings } = state;
  const currency = settings.currencySymbol;
  const isOwner = state.role === 'owner';
  const canManageExp = canStaff(state, 'canManageExpenses');
  const canViewFinAnalytics = canStaff(state, 'canViewFinancialAnalytics');
  const canExport = canStaff(state, 'canExportReports');

  const [ledgerTab, setLedgerTab] = useState<'collections' | 'expenses'>('collections');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Collection form
  const [payMemberId, setPayMemberId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayISO);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi');
  const [payKind, setPayKind] = useState<PaymentKind>('dues_clearance');
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  // Expense form
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('electricity');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayISO);
  const [expMethod, setExpMethod] = useState<PaymentMethod>('upi');
  const [expNotes, setExpNotes] = useState('');
  const [submittingExp, setSubmittingExp] = useState(false);

  // Receipt & Reversal modals
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [reverseTarget, setReverseTarget] = useState<{
    type: 'payment' | 'expense';
    id: string;
    label: string;
  } | null>(null);
  const [reverseReason, setReverseReason] = useState('');

  const analytics = useMemo(
    () =>
      computeOwnerAnalytics(
        state as never,
        { month: 'all', year: 'all' },
        todayISO
      ),
    [state, todayISO]
  );

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSubmittingPay(true);
    try {
      const res = await apiRequest<{ ok: boolean; receiptNumber: string }>('/api/payments', {
        method: 'POST',
        token,
        body: {
          memberId: payMemberId,
          amount: Number(payAmount),
          date: payDate,
          method: payMethod,
          kind: payKind,
          notes: payNotes,
        },
      });
      setPayAmount('');
      setPayNotes('');
      await onRefresh();
      setFeedback(`Payment recorded (${res.receiptNumber}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSubmittingExp(true);
    try {
      await apiRequest('/api/expenses', {
        method: 'POST',
        token,
        body: {
          title: expTitle,
          category: expCategory,
          amount: Number(expAmount),
          date: expDate,
          method: expMethod,
          notes: expNotes,
        },
      });
      setExpTitle('');
      setExpAmount('');
      setExpNotes('');
      await onRefresh();
      setFeedback('Expense recorded in ledger.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expense');
    } finally {
      setSubmittingExp(false);
    }
  };

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    setError(null);
    try {
      const endpoint =
        reverseTarget.type === 'payment'
          ? `/api/payments/${reverseTarget.id}/reverse`
          : `/api/expenses/${reverseTarget.id}/reverse`;
      await apiRequest(endpoint, {
        method: 'POST',
        token,
        body: { reason: reverseReason },
      });
      setReverseTarget(null);
      setReverseReason('');
      await onRefresh();
      setFeedback('Transaction reversed and recorded in audit log.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reversal failed');
    }
  };

  const handleExportCsv = () => {
    if (ledgerTab === 'collections') {
      const csv = generateCsvContent(
        ['Receipt', 'Date', 'Member ID', 'Member Name', 'Amount', 'Method', 'Type', 'Recorded By', 'Status', 'Notes'],
        state.payments.map((p) => [
          p.receiptNumber,
          p.date,
          p.memberId,
          p.memberName,
          p.amount,
          p.method,
          p.kind,
          p.createdByName,
          p.reversed ? `REVERSED (${p.reversalReason ?? ''})` : 'VALID',
          p.notes ?? '',
        ])
      );
      downloadTextFile(`fitflow-collections-${todayISO}.csv`, csv, 'text/csv;charset=utf-8;');
    } else {
      const csv = generateCsvContent(
        ['ID', 'Date', 'Category', 'Title', 'Amount', 'Method', 'Recorded By', 'Status', 'Notes'],
        state.expenses.map((e) => [
          e.id,
          e.date,
          e.category,
          e.title,
          e.amount,
          e.method,
          e.createdByName,
          e.reversed ? `REVERSED (${e.reversalReason ?? ''})` : 'VALID',
          e.notes ?? '',
        ])
      );
      downloadTextFile(`fitflow-expenses-${todayISO}.csv`, csv, 'text/csv;charset=utf-8;');
    }
  };

  const methodColors: Record<string, string> = {
    upi: '#22C55E',
    cash: '#84CC16',
    bank_transfer: '#38BDF8',
    other: '#A78BFA',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2">
            <Wallet className="h-6 w-6 text-emerald-400" />
            Financial Management
          </h1>
          <p className="text-sm text-slate-400">
            Collections, expenses, receipts, and immutable transaction ledger.
          </p>
        </div>
        {canExport && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/12 bg-[#121720] px-4 py-2 text-xs font-medium text-white hover:bg-[#1A212E] cursor-pointer self-start"
          >
            <Download className="h-4 w-4 text-emerald-400" />
            Export {ledgerTab === 'collections' ? 'Collections' : 'Expenses'} CSV
          </button>
        )}
      </div>

      {feedback && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Financial KPI Summary */}
      {canViewFinAnalytics ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">Total Collections</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-400">
                {formatCurrency(analytics.financial.totalCollections, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">Total Expenses</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-rose-400">
                {formatCurrency(analytics.financial.totalExpenses, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">Net Cash Movement</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                {formatCurrency(analytics.financial.netCashMovement, currency)}
              </div>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
              <div className="text-xs text-slate-400">Outstanding Fees</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-400">
                {formatCurrency(analytics.financial.outstandingDues, currency)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-white">
                Monthly Financial Trend (Collections vs Expenses)
              </h2>
              <SimpleBarChart
                data={analytics.financial.monthlyTrend.map((m) => ({
                  label: m.month.slice(2),
                  value: m.collections,
                  secondaryValue: m.expenses,
                }))}
                primaryLabel="Collections"
                secondaryLabel="Expenses"
                valuePrefix={currency}
                height={190}
              />
            </div>

            <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
              <h2 className="font-display text-base font-bold text-white">
                Payment Method Breakdown
              </h2>
              <SimpleDonutChart
                slices={analytics.financial.paymentMethodBreakdown.map((pm) => ({
                  label: pm.method,
                  value: pm.amount,
                  color: methodColors[pm.method] ?? '#94A3B8',
                }))}
                centerLabel="Collected"
                centerValue={formatCurrency(analytics.financial.totalCollections, currency)}
                valuePrefix={currency}
              />
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm text-amber-200">
          Aggregate financial analytics are restricted by the Owner. You may still record desk
          collections below.
        </div>
      )}

      {/* Forms + Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Entry Form */}
        <div className="lg:col-span-4 space-y-4">
          <div className="flex rounded-lg bg-[#121720] p-1 border border-white/8">
            <button
              type="button"
              onClick={() => setLedgerTab('collections')}
              className={`flex-1 rounded-md py-2 text-xs font-medium cursor-pointer ${
                ledgerTab === 'collections'
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'text-slate-300'
              }`}
            >
              Collections
            </button>
            <button
              type="button"
              onClick={() => setLedgerTab('expenses')}
              className={`flex-1 rounded-md py-2 text-xs font-medium cursor-pointer ${
                ledgerTab === 'expenses'
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'text-slate-300'
              }`}
            >
              Expenses
            </button>
          </div>

          {ledgerTab === 'collections' ? (
            <form
              onSubmit={handleRecordPayment}
              className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3.5"
            >
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Plus className="h-4 w-4 text-emerald-400" />
                Record Collection
              </h3>

              <div className="space-y-1">
                <label htmlFor="pay-member" className="text-xs text-slate-300">
                  Member
                </label>
                <select
                  id="pay-member"
                  required
                  value={payMemberId}
                  onChange={(e) => setPayMemberId(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-sm text-white"
                >
                  <option value="">Select member...</option>
                  {state.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.id})
                      {m.pendingFees > 0 ? ` — Due ${currency}${m.pendingFees}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="pay-amt" className="text-xs text-slate-300">
                    Amount ({currency})
                  </label>
                  <input
                    id="pay-amt"
                    type="number"
                    min={1}
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="pay-date" className="text-xs text-slate-300">
                    Date
                  </label>
                  <input
                    id="pay-date"
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="pay-method" className="text-xs text-slate-300">
                    Payment Method
                  </label>
                  <select
                    id="pay-method"
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="pay-kind" className="text-xs text-slate-300">
                    Payment Type
                  </label>
                  <select
                    id="pay-kind"
                    value={payKind}
                    onChange={(e) => setPayKind(e.target.value as PaymentKind)}
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                  >
                    <option value="dues_clearance">Dues Clearance</option>
                    <option value="full">Full Payment</option>
                    <option value="partial">Partial Payment</option>
                    <option value="advance">Advance Credit</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="pay-notes" className="text-xs text-slate-300">
                  Notes
                </label>
                <input
                  id="pay-notes"
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Reference ID or note"
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                />
              </div>

              <button
                type="submit"
                disabled={submittingPay}
                className="w-full min-h-[42px] rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                {submittingPay ? 'Saving...' : 'Save Collection & Receipt'}
              </button>
            </form>
          ) : canManageExp ? (
            <form
              onSubmit={handleRecordExpense}
              className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3.5"
            >
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Plus className="h-4 w-4 text-rose-400" />
                Record Expense
              </h3>

              <div className="space-y-1">
                <label htmlFor="exp-title" className="text-xs text-slate-300">
                  Expense Title
                </label>
                <input
                  id="exp-title"
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="e.g. Monthly Electricity Bill"
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="exp-cat" className="text-xs text-slate-300">
                    Category
                  </label>
                  <select
                    id="exp-cat"
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="exp-amt" className="text-xs text-slate-300">
                    Amount ({currency})
                  </label>
                  <input
                    id="exp-amt"
                    type="number"
                    min={1}
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="exp-date" className="text-xs text-slate-300">
                    Date
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="exp-method" className="text-xs text-slate-300">
                    Method
                  </label>
                  <select
                    id="exp-method"
                    value={expMethod}
                    onChange={(e) => setExpMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingExp}
                className="w-full min-h-[42px] rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                {submittingExp ? 'Recording...' : 'Record Expense'}
              </button>
            </form>
          ) : (
            <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 p-5 text-xs text-amber-200">
              Expense logging has been restricted by the Owner.
            </div>
          )}
        </div>

        {/* Right: Immutable Ledger Table */}
        <div className="lg:col-span-8 rounded-xl border border-white/8 bg-[#121720] overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/8 px-5 py-4">
            <h3 className="font-display text-base font-bold text-white">
              {ledgerTab === 'collections'
                ? `Payment Transactions (${state.payments.length})`
                : `Expense Records (${state.expenses.length})`}
            </h3>
            <span className="text-[11px] text-slate-400">
              Silent deletion disabled · Owner reversals audited
            </span>
          </div>

          <div className="overflow-x-auto">
            {ledgerTab === 'collections' ? (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/8 bg-[#0D1219] text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Receipt</th>
                    <th className="px-4 py-3">Member</th>
                    <th className="px-4 py-3">Date / Method</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {state.payments.map((p) => (
                    <tr key={p.id} className={p.reversed ? 'opacity-60' : ''}>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {p.receiptNumber}
                        {p.reversed && (
                          <div className="text-[10px] text-rose-400">REVERSED</div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">{p.memberName}</div>
                        <div className="text-[11px] text-slate-400 capitalize">
                          {p.kind.replace('_', ' ')} · By {p.createdByName}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {p.date} · <span className="uppercase">{p.method}</span>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          p.reversed ? 'line-through text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {formatCurrency(p.amount, currency)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(p)}
                            className="inline-flex items-center gap-1 rounded border border-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
                          >
                            <FileText className="h-3 w-3" />
                            Receipt
                          </button>
                          {isOwner && !p.reversed && (
                            <button
                              type="button"
                              onClick={() =>
                                setReverseTarget({
                                  type: 'payment',
                                  id: p.id,
                                  label: `${p.receiptNumber} (${formatCurrency(p.amount, currency)})`,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-rose-500/30 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Reverse
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/8 bg-[#0D1219] text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Title & Category</th>
                    <th className="px-4 py-3">Date / Method</th>
                    <th className="px-4 py-3">Recorded By</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {state.expenses.map((exp) => (
                    <tr key={exp.id} className={exp.reversed ? 'opacity-60' : ''}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">{exp.title}</div>
                        <div className="text-[11px] text-slate-400 capitalize">
                          {exp.category.replace('_', ' ')}
                          {exp.reversed ? ` · REVERSED (${exp.reversalReason})` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-300">
                        {exp.date} · {exp.method}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{exp.createdByName}</td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                          exp.reversed ? 'line-through text-slate-500' : 'text-rose-400'
                        }`}
                      >
                        {formatCurrency(exp.amount, currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isOwner && !exp.reversed && (
                          <button
                            type="button"
                            onClick={() =>
                              setReverseTarget({
                                type: 'expense',
                                id: exp.id,
                                label: `${exp.title} (${formatCurrency(exp.amount, currency)})`,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-rose-500/30 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Reverse
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Receipt Modal */}
      {receiptPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#121720] p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <div>
                <div className="font-display text-lg font-bold text-white">{settings.gymName}</div>
                <div className="font-mono text-xs text-emerald-400">
                  Official Payment Receipt
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceiptPayment(null)}
                className="rounded p-1 text-slate-400 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">Receipt No.</span>
                <span className="font-mono text-white">{receiptPayment.receiptNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Date</span>
                <span className="font-mono text-white">{receiptPayment.date}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Member</span>
                <span className="text-white font-medium">
                  {receiptPayment.memberName} ({receiptPayment.memberId})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Method / Type</span>
                <span className="text-slate-200 capitalize">
                  {receiptPayment.method.replace('_', ' ')} ·{' '}
                  {receiptPayment.kind.replace('_', ' ')}
                </span>
              </div>
              <div className="flex justify-between border-t border-white/8 pt-3 text-base font-bold">
                <span className="text-slate-200">Amount Paid</span>
                <span className="font-mono text-emerald-400">
                  {formatCurrency(receiptPayment.amount, currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Owner Reversal Modal */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleConfirmReverse}
            className="w-full max-w-md rounded-xl border border-rose-500/30 bg-[#121720] p-6 space-y-4 shadow-2xl"
          >
            <h3 className="font-display text-lg font-bold text-white">
              Reverse Financial Record
            </h3>
            <p className="text-xs text-slate-300">
              Reversing <strong>{reverseTarget.label}</strong> preserves the historical entry as
              reversed and logs the reason in the protected audit log.
            </p>
            <div className="space-y-1">
              <label htmlFor="rev-reason" className="text-xs font-medium text-slate-200">
                Mandatory Reversal Reason
              </label>
              <input
                id="rev-reason"
                type="text"
                required
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="e.g. Duplicate UPI entry, refunded at desk"
                className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReverseTarget(null)}
                className="rounded-lg border border-white/10 px-4 py-2 text-xs text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400 cursor-pointer"
              >
                Confirm Reversal
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
