import React, { useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckSquare,
  Download,
  FileJson,
  History,
  MessageCircle,
  Settings,
  Shield,
  Trash2,
  Upload,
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
  generateAutomatedReminders,
  generateCsvContent,
} from '../../shared/gymLogic';
import type { AdminPermissions, ExpenseCategory, GymPlanConfig } from '../../shared/types';

interface OperationsViewProps {
  state: StaffAppState;
  token: string;
  onRefresh: () => Promise<void>;
}

type OpsSubTab = 'tasks_reminders' | 'announcements_holidays' | 'reports' | 'audit' | 'settings';

export const OperationsView: React.FC<OperationsViewProps> = ({
  state,
  token,
  onRefresh,
}) => {
  const { todayISO, settings } = state;
  const isOwner = state.role === 'owner';
  const currency = settings.currencySymbol;
  const canManageHol = canStaff(state, 'canManageHolidaysAndAnnouncements');
  const canExport = canStaff(state, 'canExportReports');

  const [subTab, setSubTab] = useState<OpsSubTab>('tasks_reminders');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCategory, setTaskCategory] = useState<ExpenseCategory | 'maintenance' | 'reminder'>('electricity');
  const [taskDue, setTaskDue] = useState(todayISO);
  const [taskAmount, setTaskAmount] = useState('');
  const [taskNotes, setTaskNotes] = useState('');

  // Holiday form
  const [holDate, setHolDate] = useState(todayISO);
  const [holTitle, setHolTitle] = useState('');
  const [holReason, setHolReason] = useState('');

  // Announcement form
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annCategory, setAnnCategory] = useState<'notice' | 'holiday' | 'maintenance' | 'event'>('notice');

  // Settings form
  const [gymName, setGymName] = useState(settings.gymName);
  const [maxCapacity, setMaxCapacity] = useState(String(settings.maxCapacityPerHour));
  const [fallbackQr, setFallbackQr] = useState(settings.staticFallbackQrCode);
  const [adminPerms, setAdminPerms] = useState<AdminPermissions>(settings.adminPermissions);
  const [plans, setPlans] = useState<GymPlanConfig[]>(settings.plans);

  // Add staff form
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffPassword, setStaffPassword] = useState('staff123');

  const reminders = useMemo(
    () => generateAutomatedReminders(state as never, todayISO),
    [state, todayISO]
  );

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/api/tasks', {
        method: 'POST',
        token,
        body: {
          title: taskTitle,
          category: taskCategory,
          dueDate: taskDue,
          amount: taskAmount ? Number(taskAmount) : undefined,
          notes: taskNotes,
        },
      });
      setTaskTitle('');
      setTaskAmount('');
      setTaskNotes('');
      await onRefresh();
      setMsg('Task created.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to create task');
    }
  };

  const handleToggleTaskStatus = async (taskId: string, nextStatus: 'pending' | 'completed') => {
    await apiRequest(`/api/tasks/${taskId}`, {
      method: 'PATCH',
      token,
      body: { status: nextStatus },
    });
    await onRefresh();
  };

  const handleCreateHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/api/holidays', {
        method: 'POST',
        token,
        body: { date: holDate, title: holTitle, reason: holReason },
      });
      setHolTitle('');
      setHolReason('');
      await onRefresh();
      setMsg('Gym holiday added — member streaks will automatically skip this date.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to add holiday');
    }
  };

  const handleDeleteHoliday = async (id: string) => {
    await apiRequest(`/api/holidays/${id}`, { method: 'DELETE', token });
    await onRefresh();
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/api/announcements', {
        method: 'POST',
        token,
        body: {
          title: annTitle,
          message: annMessage,
          category: annCategory,
          publishDate: todayISO,
        },
      });
      setAnnTitle('');
      setAnnMessage('');
      await onRefresh();
      setMsg('Announcement published to member dashboards.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to publish announcement');
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    await apiRequest(`/api/announcements/${id}`, { method: 'DELETE', token });
    await onRefresh();
  };

  const handleExportReport = (
    reportType:
      | 'members'
      | 'collections'
      | 'expenses'
      | 'attendance'
      | 'expiry'
      | 'renewals'
      | 'dues'
      | 'retention'
      | 'analytics',
    format: 'csv' | 'json'
  ) => {
    const analytics = computeOwnerAnalytics(state as never, { month: 'all', year: 'all' }, todayISO);
    let headers: string[] = [];
    let rows: Array<Array<string | number | undefined>> = [];
    let jsonObj: unknown = [];

    if (reportType === 'members') {
      headers = ['ID', 'Name', 'Phone', 'DOB', 'Reg Date', 'Plan', 'Expiry', 'Status', 'Pending Dues'];
      rows = state.members.map((m) => [
        m.id,
        m.fullName,
        m.phone,
        m.dateOfBirth,
        m.registrationDate,
        m.currentPlan,
        m.currentExpiryDate,
        m.status,
        m.pendingFees,
      ]);
      jsonObj = state.members;
    } else if (reportType === 'collections') {
      headers = ['Receipt', 'Date', 'Member', 'Amount', 'Method', 'Kind', 'Reversed'];
      rows = state.payments.map((p) => [
        p.receiptNumber,
        p.date,
        p.memberName,
        p.amount,
        p.method,
        p.kind,
        p.reversed ? 'YES' : 'NO',
      ]);
      jsonObj = state.payments;
    } else if (reportType === 'expenses') {
      headers = ['ID', 'Date', 'Category', 'Title', 'Amount', 'Method', 'Reversed'];
      rows = state.expenses.map((e) => [
        e.id,
        e.date,
        e.category,
        e.title,
        e.amount,
        e.method,
        e.reversed ? 'YES' : 'NO',
      ]);
      jsonObj = state.expenses;
    } else if (reportType === 'attendance') {
      headers = ['ID', 'Date', 'Member ID', 'Check-In Time', 'Method'];
      rows = state.attendance.map((a) => [a.id, a.date, a.memberId, a.checkInTime, a.method]);
      jsonObj = state.attendance;
    } else if (reportType === 'expiry') {
      const list = state.members.filter((m) => m.status === 'expired' || m.currentExpiryDate <= todayISO);
      headers = ['ID', 'Name', 'Phone', 'Plan', 'Expiry Date', 'Status'];
      rows = list.map((m) => [m.id, m.fullName, m.phone, m.currentPlan, m.currentExpiryDate, m.status]);
      jsonObj = list;
    } else if (reportType === 'renewals') {
      headers = ['Record ID', 'Member ID', 'Plan', 'Start Date', 'Expiry Date', 'Fee', 'Paid'];
      rows = state.membershipHistory.map((mr) => [
        mr.id,
        mr.memberId,
        mr.planName,
        mr.startDate,
        mr.expiryDate,
        mr.planFee,
        mr.paidAmount,
      ]);
      jsonObj = state.membershipHistory;
    } else if (reportType === 'dues') {
      const dues = state.members.filter((m) => m.pendingFees > 0);
      headers = ['ID', 'Name', 'Phone', 'Pending Fees', 'Expiry'];
      rows = dues.map((m) => [m.id, m.fullName, m.phone, m.pendingFees, m.currentExpiryDate]);
      jsonObj = dues;
    } else if (reportType === 'retention') {
      headers = ['Member ID', 'Name', 'Phone', 'Missed Open Days', 'Days Until Expiry', 'Reasons'];
      rows = analytics.atRiskMembers.map((r) => [
        r.memberId,
        r.fullName,
        r.phone,
        r.missedOpenDays,
        r.daysUntilExpiry,
        r.reasons.join('; '),
      ]);
      jsonObj = analytics.atRiskMembers;
    } else {
      headers = ['Metric', 'Value'];
      rows = [
        ['Active Members', analytics.membership.activeCount],
        ['Retention Rate %', analytics.membership.retentionRatePct],
        ['Total Collections', analytics.financial.totalCollections],
        ['Total Expenses', analytics.financial.totalExpenses],
        ['Net Cash', analytics.financial.netCashMovement],
        ['Monthly Check-Ins', analytics.attendance.monthlyCheckIns],
      ];
      jsonObj = analytics;
    }

    if (format === 'csv') {
      downloadTextFile(
        `fitflow-${reportType}-${todayISO}.csv`,
        generateCsvContent(headers, rows),
        'text/csv;charset=utf-8;'
      );
    } else {
      downloadTextFile(
        `fitflow-${reportType}-${todayISO}.json`,
        JSON.stringify(jsonObj, null, 2),
        'application/json'
      );
    }
  };

  const handleDownloadFullBackup = async () => {
    const res = await fetch('/api/backup', {
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await res.text();
    downloadTextFile(`fitflow-full-backup-${todayISO}.json`, text, 'application/json');
    setMsg('Full JSON backup downloaded.');
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await apiRequest('/api/restore', {
        method: 'POST',
        token,
        body: { backup: parsed },
      });
      await onRefresh();
      setMsg('Full JSON backup restored successfully.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to restore backup file');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/api/settings', {
        method: 'PATCH',
        token,
        body: {
          gymName,
          maxCapacityPerHour: Number(maxCapacity),
          staticFallbackQrCode: fallbackQr,
          adminPermissions: adminPerms,
          plans,
        },
      });
      await onRefresh();
      setMsg('Gym settings & staff permissions saved.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to save settings');
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    try {
      await apiRequest('/api/staff', {
        method: 'POST',
        token,
        body: { name: staffName, phone: staffPhone, password: staffPassword },
      });
      setStaffName('');
      setStaffPhone('');
      await onRefresh();
      setMsg('Staff account created.');
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Failed to add staff');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/8 bg-[#121720] p-1.5">
        {(
          [
            { id: 'tasks_reminders', label: 'Tasks & Reminders', icon: <CheckSquare className="h-3.5 w-3.5" /> },
            { id: 'announcements_holidays', label: 'Announcements & Holidays', icon: <Calendar className="h-3.5 w-3.5" /> },
            { id: 'reports', label: 'Reports & Backup', icon: <Download className="h-3.5 w-3.5" /> },
            { id: 'audit', label: 'Audit Logs', icon: <History className="h-3.5 w-3.5" /> },
            ...(isOwner ? [{ id: 'settings' as const, label: 'Settings & Staff', icon: <Settings className="h-3.5 w-3.5" /> }] : []),
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              subTab === tab.id
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      {msg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {err}
        </div>
      )}

      {subTab === 'tasks_reminders' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Tasks */}
          <div className="lg:col-span-6 space-y-5">
            <form
              onSubmit={handleCreateTask}
              className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3"
            >
              <h2 className="font-display text-base font-bold text-white">Add Gym Task / Bill</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Task name (e.g. Rent, Equipment repair)"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="sm:col-span-2 rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-sm text-white"
                />
                <select
                  value={taskCategory}
                  onChange={(e) => setTaskCategory(e.target.value as typeof taskCategory)}
                  className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                >
                  <option value="electricity">Electricity</option>
                  <option value="rent">Rent</option>
                  <option value="staff_salaries">Salaries</option>
                  <option value="repairs">Repairs</option>
                  <option value="cleaning">Cleaning</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="reminder">Other Reminder</option>
                </select>
                <input
                  type="date"
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-xs text-white"
                />
                <input
                  type="number"
                  placeholder={`Amount (${currency}) optional`}
                  value={taskAmount}
                  onChange={(e) => setTaskAmount(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Notes"
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                Add Task
              </button>
            </form>

            <div className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white">
                Internal Task Checklist ({state.tasks.length})
              </h3>
              <div className="divide-y divide-white/8">
                {state.tasks.map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div
                        className={`text-sm font-medium ${
                          t.status === 'completed' ? 'line-through text-slate-500' : 'text-white'
                        }`}
                      >
                        {t.title}
                      </div>
                      <div className="text-xs text-slate-400">
                        Due {t.dueDate}
                        {t.amount !== undefined ? ` · ${formatCurrency(t.amount, currency)}` : ''}
                        {t.notes ? ` · ${t.notes}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleToggleTaskStatus(
                          t.id,
                          t.status === 'completed' ? 'pending' : 'completed'
                        )
                      }
                      className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer shrink-0 ${
                        t.status === 'completed'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'border border-white/12 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {t.status === 'completed' ? 'Completed' : 'Mark Done'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Automated Reminders + WhatsApp Click-to-Chat */}
          <div className="lg:col-span-6 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Bell className="h-4 w-4 text-amber-400" />
                Automated Reminders ({reminders.length})
              </h2>
              <p className="text-xs text-slate-400">
                Includes expiring/expired plans, pending fees, 7/14 open-day absences (excluding
                Sundays & holidays), and due operational tasks.
              </p>
            </div>
            <div className="divide-y divide-white/8 max-h-[540px] overflow-y-auto">
              {reminders.map((r) => (
                <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{r.title}</div>
                    <div className="text-xs text-slate-400">{r.description}</div>
                  </div>
                  {r.whatsappUrl && (
                    <a
                      href={r.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20 shrink-0"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      WhatsApp
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'announcements_holidays' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Gym Holidays */}
          <div className="lg:col-span-6 space-y-5">
            {canManageHol && (
              <form
                onSubmit={handleCreateHoliday}
                className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3"
              >
                <h2 className="font-display text-base font-bold text-white">
                  Announce Official Gym Holiday
                </h2>
                <p className="text-xs text-slate-400">
                  Official gym holidays automatically protect all member attendance streaks.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="date"
                    required
                    value={holDate}
                    onChange={(e) => setHolDate(e.target.value)}
                    className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-xs text-white"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Holiday title"
                    value={holTitle}
                    onChange={(e) => setHolTitle(e.target.value)}
                    className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                  />
                  <input
                    type="text"
                    placeholder="Reason / notice for members"
                    value={holReason}
                    onChange={(e) => setHolReason(e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
                >
                  Add Holiday
                </button>
              </form>
            )}

            <div className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white">
                Official Gym Holidays ({state.holidays.length})
              </h3>
              <div className="divide-y divide-white/8">
                {state.holidays.map((h) => (
                  <div key={h.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-medium text-white">
                        {h.title} <span className="font-mono text-amber-300">({h.date})</span>
                      </div>
                      <div className="text-slate-400">{h.reason}</div>
                    </div>
                    {canManageHol && (
                      <button
                        type="button"
                        aria-label={`Remove holiday ${h.title}`}
                        onClick={() => void handleDeleteHoliday(h.id)}
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Announcements */}
          <div className="lg:col-span-6 space-y-5">
            {canManageHol && (
              <form
                onSubmit={handleCreateAnnouncement}
                className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3"
              >
                <h2 className="font-display text-base font-bold text-white">
                  Publish Announcement
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Announcement title"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                  />
                  <select
                    value={annCategory}
                    onChange={(e) => setAnnCategory(e.target.value as typeof annCategory)}
                    className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                  >
                    <option value="notice">Notice</option>
                    <option value="event">Event</option>
                    <option value="maintenance">Maintenance</option>
                    <option value="holiday">Holiday</option>
                  </select>
                </div>
                <textarea
                  required
                  rows={2}
                  placeholder="Write announcement for members..."
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
                >
                  Publish Announcement
                </button>
              </form>
            )}

            <div className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white">
                Published Announcements ({state.announcements.length})
              </h3>
              <div className="divide-y divide-white/8">
                {state.announcements.map((a) => (
                  <div key={a.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                    <div>
                      <div className="font-medium text-white">
                        {a.title} · <span className="font-mono text-slate-400">{a.publishDate}</span>
                      </div>
                      <div className="text-slate-300 mt-1">{a.message}</div>
                    </div>
                    {canManageHol && (
                      <button
                        type="button"
                        aria-label={`Delete announcement ${a.title}`}
                        onClick={() => void handleDeleteAnnouncement(a.id)}
                        className="rounded p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'reports' && (
        <div className="space-y-6">
          {!canExport ? (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-5 text-sm text-amber-200">
              Report exports are restricted by the Owner.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {(
                [
                  { id: 'members', title: 'Members Directory Report' },
                  { id: 'collections', title: 'Collections & Receipts Report' },
                  { id: 'expenses', title: 'Expenses Ledger Report' },
                  { id: 'attendance', title: 'Attendance Check-In Report' },
                  { id: 'expiry', title: 'Membership Expiry Report' },
                  { id: 'renewals', title: 'Membership Renewals Report' },
                  { id: 'dues', title: 'Outstanding Dues Report' },
                  { id: 'retention', title: 'Member Retention & Risk Report' },
                  { id: 'analytics', title: 'Executive Analytics Summary' },
                ] as const
              ).map((rep) => (
                <div
                  key={rep.id}
                  className="rounded-xl border border-white/8 bg-[#121720] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="font-display text-sm font-bold text-white">{rep.title}</div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleExportReport(rep.id, 'csv')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#0D1219] py-2 text-xs font-medium text-emerald-300 hover:bg-white/10 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExportReport(rep.id, 'json')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#0D1219] py-2 text-xs font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      <FileJson className="h-3.5 w-3.5" />
                      JSON
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {isOwner && (
            <div className="rounded-xl border border-white/8 bg-[#121720] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Full Database JSON Backup & Restore
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Download a complete snapshot of all members, history, finances, and audit logs, or
                  restore from a previous backup.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDownloadFullBackup()}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  Download Full Backup
                </button>
                <label className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#0D1219] px-4 py-2 text-xs font-medium text-white hover:bg-white/10 cursor-pointer">
                  <Upload className="h-4 w-4 text-amber-400" />
                  Restore JSON
                  <input
                    type="file"
                    accept="application/json"
                    onChange={handleRestoreBackup}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === 'audit' && (
        <div className="rounded-xl border border-white/8 bg-[#121720] overflow-hidden">
          <div className="border-b border-white/8 px-5 py-4">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Shield className="h-5 w-5 text-emerald-400" />
              Protected Audit Log ({state.auditLogs.length})
            </h2>
            <p className="text-xs text-slate-400">
              Immutable trail of member edits, date overrides, renewals, payments, expenses, and reversals.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/8 bg-[#0D1219] text-slate-400">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Action & Record</th>
                  <th className="px-4 py-3">Previous</th>
                  <th className="px-4 py-3">New Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {state.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-mono text-slate-400 whitespace-nowrap">
                      {log.timestamp.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-3 text-slate-200 whitespace-nowrap">
                      {log.userName} ({log.userRole})
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-emerald-400">{log.action}</div>
                      <div className="text-slate-300">{log.entityLabel}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-400 max-w-[200px] truncate">
                      {log.previousValue}
                    </td>
                    <td className="px-4 py-3 text-slate-200 max-w-[240px] truncate">
                      {log.newValue}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'settings' && isOwner && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="lg:col-span-7 rounded-xl border border-white/8 bg-[#121720] p-6 space-y-5"
          >
            <h2 className="font-display text-lg font-bold text-white">
              Gym Configuration, Plans & Staff Restrictions
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-slate-300">Gym Name</label>
                <input
                  type="text"
                  value={gymName}
                  onChange={(e) => setGymName(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-slate-300">Hourly Capacity</label>
                <input
                  type="number"
                  min={5}
                  value={maxCapacity}
                  onChange={(e) => setMaxCapacity(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-slate-300">Fallback Floor QR</label>
                <input
                  type="text"
                  value={fallbackQr}
                  onChange={(e) => setFallbackQr(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white uppercase"
                />
              </div>
            </div>

            {/* Plan Pricing */}
            <div className="space-y-2 border-t border-white/8 pt-4">
              <div className="text-xs font-semibold text-slate-200">Membership Plans Pricing</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {plans.map((p, idx) => (
                  <div key={p.id} className="space-y-1">
                    <label className="text-[11px] text-slate-400">
                      {p.label} ({p.months}m)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={p.price}
                      onChange={(e) => {
                        const next = [...plans];
                        next[idx] = { ...p, price: Number(e.target.value) };
                        setPlans(next);
                      }}
                      className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-1.5 font-mono text-xs text-white"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Staff Restrictions */}
            <div className="space-y-2.5 border-t border-white/8 pt-4">
              <div className="text-xs font-semibold text-slate-200">
                Administrator / Staff Permissions (Enforced Server-Side)
              </div>
              {(
                [
                  { key: 'canViewFinancialAnalytics', label: 'Allow staff to view aggregate financial analytics' },
                  { key: 'canManageExpenses', label: 'Allow staff to record gym expenses' },
                  { key: 'canExportReports', label: 'Allow staff to export CSV & JSON reports' },
                  { key: 'canEditExpiryDates', label: 'Allow staff to manually edit expiry dates' },
                  { key: 'canManageHolidaysAndAnnouncements', label: 'Allow staff to publish holidays & announcements' },
                ] as const
              ).map((item) => (
                <label key={item.key} className="flex items-center gap-3 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={adminPerms[item.key]}
                    onChange={(e) =>
                      setAdminPerms((prev) => ({ ...prev, [item.key]: e.target.checked }))
                    }
                    className="h-4 w-4 rounded accent-emerald-500"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              Save Settings & Permissions
            </button>
          </form>

          {/* Staff Accounts */}
          <div className="lg:col-span-5 space-y-5">
            <form
              onSubmit={handleCreateStaff}
              className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3"
            >
              <h3 className="font-display text-base font-bold text-white">Add Staff Account</h3>
              <input
                type="text"
                required
                placeholder="Staff full name"
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-sm text-white"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="tel"
                  required
                  placeholder="10-digit phone"
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-xs text-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Password"
                  value={staffPassword}
                  onChange={(e) => setStaffPassword(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-xs text-white"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 cursor-pointer"
              >
                Create Staff Account
              </button>
            </form>

            <div className="rounded-xl border border-white/8 bg-[#121720] p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-white">Staff Directory</h3>
              <div className="divide-y divide-white/8">
                {state.staff.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium text-white">{s.name}</div>
                      <div className="font-mono text-slate-400">
                        {s.phone} · {s.role}
                      </div>
                    </div>
                    {s.role !== 'owner' && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiRequest(`/api/staff/${s.id}`, {
                            method: 'PATCH',
                            token,
                            body: { active: !s.active },
                          });
                          await onRefresh();
                        }}
                        className={`rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                          s.active
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {s.active ? 'Active' : 'Disabled'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
