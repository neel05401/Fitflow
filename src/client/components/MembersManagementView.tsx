import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  MessageCircle,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import {
  apiRequest,
  canStaff,
  type ClientMember,
  formatCurrency,
  type StaffAppState,
} from '../api';
import {
  calculateExpiryDate,
  calculateStreakStats,
  createWhatsAppLink,
  diffDaysISO,
} from '../../shared/gymLogic';
import type { MembershipStatus, PaymentMethod, PlanDuration } from '../../shared/types';
import { StatusLabel } from './StatusText';

export type MemberFilterPreset = MembershipStatus | 'all' | 'expiring_soon';

interface MembersManagementViewProps {
  state: StaffAppState;
  token: string;
  onRefresh: () => Promise<void>;
  openAddModalTrigger?: boolean;
  onCloseAddModalTrigger?: () => void;
  initialStatusFilter?: MemberFilterPreset;
  initialSelectedMemberId?: string | null;
  navigationNonce?: number;
}

export const MembersManagementView: React.FC<MembersManagementViewProps> = ({
  state,
  token,
  onRefresh,
  openAddModalTrigger = false,
  onCloseAddModalTrigger,
  initialStatusFilter = 'all',
  initialSelectedMemberId = null,
  navigationNonce = 0,
}) => {
  const { todayISO, settings } = state;
  const currency = settings.currencySymbol;
  const canEditExpiry = canStaff(state, 'canEditExpiryDates');

  const [subTab, setSubTab] = useState<'members' | 'enquiries'>('members');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<MemberFilterPreset>(initialStatusFilter);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(initialSelectedMemberId);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (navigationNonce > 0) {
      setSubTab('members');
      setStatusFilter(initialStatusFilter);
      setSelectedMemberId(initialSelectedMemberId);
    }
  }, [navigationNonce, initialStatusFilter, initialSelectedMemberId]);

  // Add Member Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const isAddOpen = showAddModal || openAddModalTrigger;
  const closeAdd = () => {
    setShowAddModal(false);
    onCloseAddModalTrigger?.();
  };

  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('member123');
  const [newDob, setNewDob] = useState('1996-01-01');
  const [newPlan, setNewPlan] = useState<PlanDuration>('monthly');
  const [newRegDate, setNewRegDate] = useState(todayISO);
  const [newExpiryDate, setNewExpiryDate] = useState(() => calculateExpiryDate(todayISO, 'monthly'));
  const [newPaidAmount, setNewPaidAmount] = useState(() =>
    String(settings.plans.find((p) => p.id === 'monthly')?.price ?? 1500)
  );
  const [newMethod, setNewMethod] = useState<PaymentMethod>('upi');
  const [newTrainer, setNewTrainer] = useState('');
  const [newReferredBy, setNewReferredBy] = useState('');
  const [convertingEnquiryId, setConvertingEnquiryId] = useState<string | null>(null);
  const [submittingAdd, setSubmittingAdd] = useState(false);

  // Renew Modal State
  const [renewMember, setRenewMember] = useState<ClientMember | null>(null);
  const [renewPlan, setRenewPlan] = useState<PlanDuration>('quarterly');
  const [renewStartDate, setRenewStartDate] = useState(todayISO);
  const [renewExpiryDate, setRenewExpiryDate] = useState(() =>
    calculateExpiryDate(todayISO, 'quarterly')
  );
  const [renewPaidAmount, setRenewPaidAmount] = useState('4000');
  const [renewMethod, setRenewMethod] = useState<PaymentMethod>('upi');
  const [submittingRenew, setSubmittingRenew] = useState(false);

  // Edit Member Inline State (inside detail drawer)
  const [editingMember, setEditingMember] = useState<ClientMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editExpiry, setEditExpiry] = useState('');
  const [editRegDate, setEditRegDate] = useState('');
  const [editTrainer, setEditTrainer] = useState('');
  const [submittingEdit, setSubmittingEdit] = useState(false);

  // Enquiry Form State
  const [enqName, setEnqName] = useState('');
  const [enqPhone, setEnqPhone] = useState('');
  const [enqPlan, setEnqPlan] = useState<PlanDuration>('monthly');
  const [enqSource, setEnqSource] = useState<'walk_in' | 'referral' | 'instagram' | 'google' | 'other'>('walk_in');
  const [enqReferral, setEnqReferral] = useState('');
  const [enqNotes, setEnqNotes] = useState('');

  const handlePlanOrRegChange = (plan: PlanDuration, regDate: string) => {
    setNewPlan(plan);
    setNewRegDate(regDate);
    setNewExpiryDate(calculateExpiryDate(regDate, plan));
    const planObj = settings.plans.find((p) => p.id === plan);
    if (planObj) setNewPaidAmount(String(planObj.price));
  };

  const handleRenewPlanOrStartChange = (plan: PlanDuration, startDate: string) => {
    setRenewPlan(plan);
    setRenewStartDate(startDate);
    setRenewExpiryDate(calculateExpiryDate(startDate, plan));
    const planObj = settings.plans.find((p) => p.id === plan);
    if (planObj) setRenewPaidAmount(String(planObj.price));
  };

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.members.filter((m) => {
      if (q) {
        const hit =
          m.fullName.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.phone.includes(q);
        if (!hit) return false;
      }
      if (statusFilter === 'expiring_soon') {
        const d = diffDaysISO(todayISO, m.currentExpiryDate);
        return m.status === 'active' && d >= 0 && d <= 7;
      }
      if (statusFilter === 'pending_payment') {
        return m.pendingFees > 0 || m.status === 'pending_payment';
      }
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      return true;
    });
  }, [state.members, search, statusFilter, todayISO]);

  const selectedMember = useMemo(
    () => state.members.find((m) => m.id === selectedMemberId) ?? null,
    [state.members, selectedMemberId]
  );

  const selectedMemberDetails = useMemo(() => {
    if (!selectedMember) return null;
    const history = state.membershipHistory.filter((h) => h.memberId === selectedMember.id);
    const attendance = state.attendance.filter((a) => a.memberId === selectedMember.id);
    const payments = state.payments.filter((p) => p.memberId === selectedMember.id);
    const metrics = state.bodyMetrics.filter((b) => b.memberId === selectedMember.id);
    const workouts = state.workoutLogs.filter((w) => w.memberId === selectedMember.id);
    const referrals = state.members.filter((m) => m.referredByMemberId === selectedMember.id);
    const streak = calculateStreakStats(
      attendance.map((a) => a.date),
      selectedMember.registrationDate,
      state.holidays.map((h) => h.date),
      todayISO
    );
    return { history, attendance, payments, metrics, workouts, referrals, streak };
  }, [selectedMember, state, todayISO]);

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setSubmittingAdd(true);
    try {
      const planObj = settings.plans.find((p) => p.id === newPlan);
      await apiRequest('/api/members', {
        method: 'POST',
        token,
        body: {
          fullName: newName,
          phone: newPhone,
          password: newPassword,
          dateOfBirth: newDob,
          plan: newPlan,
          registrationDate: newRegDate,
          expiryDate: newExpiryDate,
          planFee: planObj?.price ?? 1500,
          paidAmount: Number(newPaidAmount || 0),
          paymentMethod: newMethod,
          assignedTrainer: newTrainer,
          referredByMemberId: newReferredBy || undefined,
          enquiryId: convertingEnquiryId || undefined,
        },
      });
      await onRefresh();
      setFeedback(`Member ${newName} registered successfully.`);
      setNewName('');
      setNewPhone('');
      setConvertingEnquiryId(null);
      closeAdd();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create member');
    } finally {
      setSubmittingAdd(false);
    }
  };

  const handleRenewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewMember) return;
    setActionError(null);
    setSubmittingRenew(true);
    try {
      const planObj = settings.plans.find((p) => p.id === renewPlan);
      await apiRequest(`/api/members/${renewMember.id}/renew`, {
        method: 'POST',
        token,
        body: {
          plan: renewPlan,
          startDate: renewStartDate,
          expiryDate: renewExpiryDate,
          planFee: planObj?.price ?? 1500,
          paidAmount: Number(renewPaidAmount || 0),
          paymentMethod: renewMethod,
        },
      });
      await onRefresh();
      setFeedback(`Membership renewed for ${renewMember.fullName}. Previous history preserved.`);
      setRenewMember(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Renewal failed');
    } finally {
      setSubmittingRenew(false);
    }
  };

  const handleFreezeToggle = async (member: ClientMember) => {
    setActionError(null);
    try {
      const endpoint =
        member.status === 'frozen'
          ? `/api/members/${member.id}/resume`
          : `/api/members/${member.id}/freeze`;
      await apiRequest(endpoint, { method: 'POST', token });
      await onRefresh();
      setFeedback(
        member.status === 'frozen'
          ? `${member.fullName} membership resumed.`
          : `${member.fullName} membership frozen.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const openEditDrawerForm = (member: ClientMember) => {
    setEditingMember(member);
    setEditName(member.fullName);
    setEditPhone(member.phone);
    setEditRegDate(member.registrationDate);
    setEditExpiry(member.currentExpiryDate);
    setEditTrainer(member.assignedTrainer ?? '');
  };

  const handleSaveMemberEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setActionError(null);
    setSubmittingEdit(true);
    try {
      await apiRequest(`/api/members/${editingMember.id}`, {
        method: 'PATCH',
        token,
        body: {
          fullName: editName,
          phone: editPhone,
          registrationDate: editRegDate,
          currentExpiryDate: editExpiry,
          assignedTrainer: editTrainer,
        },
      });
      await onRefresh();
      setFeedback(`Updated profile for ${editName}. Changes recorded in audit log.`);
      setEditingMember(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update member');
    } finally {
      setSubmittingEdit(false);
    }
  };

  const handleCreateEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      await apiRequest('/api/enquiries', {
        method: 'POST',
        token,
        body: {
          fullName: enqName,
          phone: enqPhone,
          interestPlan: enqPlan,
          source: enqSource,
          referredByMemberId: enqReferral || undefined,
          notes: enqNotes,
        },
      });
      setEnqName('');
      setEnqPhone('');
      setEnqNotes('');
      await onRefresh();
      setFeedback('Prospective enquiry added.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save enquiry');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2 rounded-lg bg-[#121720] p-1 border border-white/8 self-start">
          <button
            type="button"
            onClick={() => setSubTab('members')}
            className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'members'
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Members ({state.members.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('enquiries')}
            className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'enquiries'
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Enquiries & Referrals ({state.enquiries.length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <UserPlus className="h-4 w-4" />
          Add New Member
        </button>
      </div>

      {feedback && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      {actionError && (
        <div className="flex items-center justify-between rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {subTab === 'members' ? (
        <div className="space-y-4">
          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Search members"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by member name, phone, or ID (e.g. FF-1001)..."
                className="w-full rounded-lg border border-white/10 bg-[#121720] py-2.5 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter members by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="rounded-lg border border-white/10 bg-[#121720] px-3.5 py-2.5 text-sm text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="expiring_soon">Expiring in 7 Days</option>
              <option value="expired">Expired</option>
              <option value="frozen">Frozen</option>
              <option value="pending_payment">Pending Dues</option>
            </select>
          </div>

          {/* Responsive Table */}
          <div className="rounded-xl border border-white/8 bg-[#121720] overflow-hidden">
            {filteredMembers.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No members match your search or filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/8 bg-[#0D1219] text-xs font-medium text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Member</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3">Plan</th>
                      <th className="px-4 py-3">Expiry</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Dues</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/6">
                    {filteredMembers.map((m) => {
                      const planLabel =
                        settings.plans.find((p) => p.id === m.currentPlan)?.label ?? m.currentPlan;
                      return (
                        <tr key={m.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedMemberId(m.id)}
                              className="text-left hover:underline cursor-pointer"
                            >
                              <div className="font-medium text-white">{m.fullName}</div>
                              <div className="font-mono text-xs text-slate-400">{m.id}</div>
                            </button>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-300">{m.phone}</td>
                          <td className="px-4 py-3 text-xs text-slate-200">{planLabel}</td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-300">
                            {m.currentExpiryDate}
                          </td>
                          <td className="px-4 py-3">
                            <StatusLabel status={m.status} />
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                            {m.pendingFees > 0 ? (
                              <span className="text-amber-400 font-semibold">
                                {formatCurrency(m.pendingFees, currency)}
                              </span>
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedMemberId(m.id)}
                                className="rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/10 cursor-pointer"
                              >
                                View
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenewMember(m);
                                  handleRenewPlanOrStartChange(m.currentPlan, todayISO);
                                }}
                                className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                              >
                                Renew
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Enquiries & Referrals Tab */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateEnquiry}
            className="lg:col-span-4 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-4 self-start"
          >
            <h2 className="font-display text-lg font-bold text-white">Log Prospective Enquiry</h2>
            <div className="space-y-1">
              <label htmlFor="enq-name" className="text-xs text-slate-300">
                Full Name
              </label>
              <input
                id="enq-name"
                type="text"
                required
                value={enqName}
                onChange={(e) => setEnqName(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="enq-phone" className="text-xs text-slate-300">
                Phone Number
              </label>
              <input
                id="enq-phone"
                type="tel"
                required
                value={enqPhone}
                onChange={(e) => setEnqPhone(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="enq-plan" className="text-xs text-slate-300">
                  Interest Plan
                </label>
                <select
                  id="enq-plan"
                  value={enqPlan}
                  onChange={(e) => setEnqPlan(e.target.value as PlanDuration)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-2.5 py-2 text-xs text-white"
                >
                  {settings.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="enq-source" className="text-xs text-slate-300">
                  Source
                </label>
                <select
                  id="enq-source"
                  value={enqSource}
                  onChange={(e) => setEnqSource(e.target.value as typeof enqSource)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-2.5 py-2 text-xs text-white"
                >
                  <option value="walk_in">Walk-In</option>
                  <option value="referral">Referral</option>
                  <option value="instagram">Instagram</option>
                  <option value="google">Google</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="enq-ref" className="text-xs text-slate-300">
                Referred By Member (Optional)
              </label>
              <select
                id="enq-ref"
                value={enqReferral}
                onChange={(e) => setEnqReferral(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
              >
                <option value="">None</option>
                {state.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.id})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="enq-notes" className="text-xs text-slate-300">
                Notes
              </label>
              <input
                id="enq-notes"
                type="text"
                value={enqNotes}
                onChange={(e) => setEnqNotes(e.target.value)}
                placeholder="Goals, preferred time slot..."
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              Add Enquiry
            </button>
          </form>

          <div className="lg:col-span-8 rounded-xl border border-white/8 bg-[#121720] p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">
              Prospective Leads & Referrals
            </h2>
            <div className="divide-y divide-white/8">
              {state.enquiries.map((enq) => {
                const refMember = enq.referredByMemberId
                  ? state.members.find((m) => m.id === enq.referredByMemberId)
                  : null;
                return (
                  <div
                    key={enq.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-white">{enq.fullName}</span>
                        <span className="font-mono text-xs text-slate-400">{enq.phone}</span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        Source: {enq.source.replace('_', ' ')}
                        {refMember ? ` · Referred by ${refMember.fullName}` : ''} · Status:{' '}
                        <span className="text-emerald-400 capitalize">{enq.status}</span>
                      </div>
                      {enq.notes && <div className="text-xs text-slate-300 mt-1">{enq.notes}</div>}
                    </div>
                    {enq.status !== 'converted' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={createWhatsAppLink(
                            enq.phone,
                            `Hi ${enq.fullName}, thanks for visiting ${settings.gymName}! Would you like to start your trial or membership this week?`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                          Chat
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setNewName(enq.fullName);
                            setNewPhone(enq.phone);
                            handlePlanOrRegChange(enq.interestPlan, todayISO);
                            setNewReferredBy(enq.referredByMemberId ?? '');
                            setConvertingEnquiryId(enq.id);
                            setShowAddModal(true);
                          }}
                          className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
                        >
                          Convert to Member
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Member Detail Drawer */}
      {selectedMember && selectedMemberDetails && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-xs">
          <div className="h-full w-full max-w-2xl overflow-y-auto border-l border-white/10 bg-[#0D1118] p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-white/8 pb-4">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="font-display text-xl font-bold text-white">
                    {selectedMember.fullName}
                  </h2>
                  <StatusLabel status={selectedMember.status} />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono text-slate-200">{selectedMember.id}</span>
                  <span>·</span>
                  <span className="font-mono">{selectedMember.phone}</span>
                  <span>·</span>
                  <span>DOB {selectedMember.dateOfBirth}</span>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close member details"
                onClick={() => {
                  setSelectedMemberId(null);
                  setEditingMember(null);
                }}
                className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setRenewMember(selectedMember);
                  handleRenewPlanOrStartChange(selectedMember.currentPlan, todayISO);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Renew Membership
              </button>

              <button
                type="button"
                onClick={() => void handleFreezeToggle(selectedMember)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#121720] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1A212E] cursor-pointer"
              >
                {selectedMember.status === 'frozen' ? (
                  <>
                    <PlayCircle className="h-3.5 w-3.5 text-emerald-400" />
                    Resume Membership
                  </>
                ) : (
                  <>
                    <PauseCircle className="h-3.5 w-3.5 text-sky-400" />
                    Freeze Membership
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => openEditDrawerForm(selectedMember)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#121720] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1A212E] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Details / Dates
              </button>

              <a
                href={createWhatsAppLink(
                  selectedMember.phone,
                  `Hi ${selectedMember.fullName}, message from ${settings.gymName}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            </div>

            {/* Inline Edit Form */}
            {editingMember?.id === selectedMember.id && (
              <form
                onSubmit={handleSaveMemberEdit}
                className="rounded-xl border border-emerald-500/30 bg-[#121720] p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-emerald-400">
                  Edit Member Details (changes recorded in audit log)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-slate-400">Full Name</label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="mt-1 w-full rounded border border-white/12 bg-[#0A0D12] px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">Phone</label>
                    <input
                      type="tel"
                      required
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="mt-1 w-full rounded border border-white/12 bg-[#0A0D12] px-3 py-1.5 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">Registration Date</label>
                    <input
                      type="date"
                      value={editRegDate}
                      onChange={(e) => setEditRegDate(e.target.value)}
                      className="mt-1 w-full rounded border border-white/12 bg-[#0A0D12] px-3 py-1.5 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-slate-400">
                      Expiry Date {!canEditExpiry && '(Restricted by Owner)'}
                    </label>
                    <input
                      type="date"
                      disabled={!canEditExpiry}
                      value={editExpiry}
                      onChange={(e) => setEditExpiry(e.target.value)}
                      className="mt-1 w-full rounded border border-white/12 bg-[#0A0D12] px-3 py-1.5 font-mono text-xs text-white disabled:opacity-50"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] text-slate-400">Assigned Trainer</label>
                    <input
                      type="text"
                      value={editTrainer}
                      onChange={(e) => setEditTrainer(e.target.value)}
                      placeholder="Optional coach name"
                      className="mt-1 w-full rounded border border-white/12 bg-[#0A0D12] px-3 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingMember(null)}
                    className="rounded px-3 py-1.5 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submittingEdit}
                    className="rounded bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 cursor-pointer"
                  >
                    {submittingEdit ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}

            {/* Quick Summary Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-white/8 bg-[#121720] p-4 text-xs">
              <div>
                <div className="text-slate-400">Streak / Visits</div>
                <div className="mt-1 font-mono text-sm font-bold text-emerald-400">
                  {selectedMemberDetails.streak.currentStreak}d ·{' '}
                  {selectedMemberDetails.streak.totalVisits} visits
                </div>
              </div>
              <div>
                <div className="text-slate-400">Expiry Date</div>
                <div className="mt-1 font-mono text-sm font-semibold text-white">
                  {selectedMember.currentExpiryDate}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Pending Dues</div>
                <div className="mt-1 font-mono text-sm font-semibold text-amber-400">
                  {formatCurrency(selectedMember.pendingFees, currency)}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Body Stats</div>
                <div className="mt-1 font-mono text-sm text-slate-200">
                  {selectedMember.weightKg ? `${selectedMember.weightKg}kg` : '—'} /{' '}
                  {selectedMember.heightCm ? `${selectedMember.heightCm}cm` : '—'}
                </div>
              </div>
            </div>

            {/* Membership History (Preserved!) */}
            <div className="space-y-2">
              <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
                <Calendar className="h-4 w-4 text-emerald-400" />
                Membership History ({selectedMemberDetails.history.length} records)
              </h3>
              <div className="rounded-xl border border-white/8 bg-[#121720] divide-y divide-white/6">
                {selectedMemberDetails.history.map((mr) => (
                  <div key={mr.id} className="p-3.5 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium text-white">
                        {mr.planName} ({mr.startDate} → {mr.expiryDate})
                      </div>
                      <div className="text-slate-400 mt-0.5">
                        Fee {formatCurrency(mr.planFee, currency)} · Paid{' '}
                        {formatCurrency(mr.paidAmount, currency)}
                        {mr.notes ? ` · ${mr.notes}` : ''}
                      </div>
                    </div>
                    <span className="font-mono uppercase text-[11px] text-slate-300">
                      {mr.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Payment History */}
            <div className="space-y-2">
              <h3 className="font-display text-sm font-semibold text-white">
                Payment History ({selectedMemberDetails.payments.length})
              </h3>
              <div className="rounded-xl border border-white/8 bg-[#121720] divide-y divide-white/6">
                {selectedMemberDetails.payments.length === 0 ? (
                  <p className="p-3.5 text-xs text-slate-400">No payments recorded yet.</p>
                ) : (
                  selectedMemberDetails.payments.map((p) => (
                    <div key={p.id} className="p-3.5 flex items-center justify-between text-xs">
                      <div>
                        <div className="font-mono text-white">
                          {p.receiptNumber} · {p.date}
                        </div>
                        <div className="text-slate-400 capitalize">
                          {p.method.replace('_', ' ')} · {p.kind.replace('_', ' ')}
                          {p.reversed ? ' · REVERSED' : ''}
                        </div>
                      </div>
                      <span
                        className={`font-mono font-semibold ${
                          p.reversed ? 'line-through text-rose-400' : 'text-emerald-400'
                        }`}
                      >
                        {formatCurrency(p.amount, currency)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Referrals & Attendance */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-white/8 bg-[#121720] p-4 space-y-2">
                <h4 className="text-xs font-semibold text-slate-300">
                  Recent Attendance ({selectedMemberDetails.attendance.length})
                </h4>
                <div className="max-h-36 overflow-y-auto divide-y divide-white/6 text-xs">
                  {selectedMemberDetails.attendance.slice(0, 8).map((a) => (
                    <div key={a.id} className="py-1.5 flex justify-between font-mono text-slate-300">
                      <span>{a.date}</span>
                      <span className="text-slate-400">{a.method}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/8 bg-[#121720] p-4 space-y-2">
                <h4 className="text-xs font-semibold text-slate-300">
                  Referrals ({selectedMemberDetails.referrals.length})
                </h4>
                {selectedMemberDetails.referrals.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Code: <span className="font-mono text-emerald-400">{selectedMember.referralCode}</span>
                  </p>
                ) : (
                  <div className="space-y-1 text-xs">
                    {selectedMemberDetails.referrals.map((r) => (
                      <div key={r.id} className="text-slate-200">
                        {r.fullName} <span className="font-mono text-slate-400">({r.id})</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Member Modal */}
      {isAddOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateMember}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-white/10 bg-[#121720] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <h2 className="font-display text-lg font-bold text-white">Register New Member</h2>
              <button
                type="button"
                onClick={closeAdd}
                aria-label="Close add member modal"
                className="rounded p-1 text-slate-400 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="add-name" className="text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <input
                  id="add-name"
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Member full name"
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="add-phone" className="text-xs font-medium text-slate-300">
                  Phone Number
                </label>
                <input
                  id="add-phone"
                  type="tel"
                  required
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="add-pass" className="text-xs font-medium text-slate-300">
                  Initial Password
                </label>
                <input
                  id="add-pass"
                  type="text"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="add-dob" className="text-xs font-medium text-slate-300">
                  Date of Birth
                </label>
                <input
                  id="add-dob"
                  type="date"
                  required
                  value={newDob}
                  onChange={(e) => setNewDob(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-white"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="add-plan" className="text-xs font-medium text-slate-300">
                  Membership Plan
                </label>
                <select
                  id="add-plan"
                  value={newPlan}
                  onChange={(e) => handlePlanOrRegChange(e.target.value as PlanDuration, newRegDate)}
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-sm text-white"
                >
                  {settings.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.months}m ({formatCurrency(p.price, currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="add-reg" className="text-xs font-medium text-slate-300">
                  Registration Date
                </label>
                <input
                  id="add-reg"
                  type="date"
                  required
                  value={newRegDate}
                  onChange={(e) => handlePlanOrRegChange(newPlan, e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-white"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="add-exp" className="text-xs font-medium text-slate-300">
                  Expiry Date (Auto-calculated)
                </label>
                <input
                  id="add-exp"
                  type="date"
                  required
                  disabled={!canEditExpiry}
                  value={newExpiryDate}
                  onChange={(e) => setNewExpiryDate(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-emerald-400 disabled:opacity-60"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="add-paid" className="text-xs font-medium text-slate-300">
                  Amount Collected ({currency})
                </label>
                <input
                  id="add-paid"
                  type="number"
                  min={0}
                  required
                  value={newPaidAmount}
                  onChange={(e) => setNewPaidAmount(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-white"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="add-method" className="text-xs font-medium text-slate-300">
                  Payment Method
                </label>
                <select
                  id="add-method"
                  value={newMethod}
                  onChange={(e) => setNewMethod(e.target.value as PaymentMethod)}
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-sm text-white"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label htmlFor="add-trainer" className="text-xs font-medium text-slate-300">
                  Assigned Trainer (Optional)
                </label>
                <input
                  id="add-trainer"
                  type="text"
                  value={newTrainer}
                  onChange={(e) => setNewTrainer(e.target.value)}
                  placeholder="e.g. Coach Vikram"
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-white/8">
              <button
                type="button"
                onClick={closeAdd}
                className="rounded-lg border border-white/12 px-4 py-2 text-sm text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingAdd}
                className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                {submittingAdd ? 'Creating...' : 'Create Member'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Renew Membership Modal */}
      {renewMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleRenewSubmit}
            className="w-full max-w-md rounded-xl border border-white/10 bg-[#121720] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Renew Membership</h2>
                <p className="text-xs text-slate-400">
                  {renewMember.fullName} ({renewMember.id}) — History preserved
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenewMember(null)}
                className="rounded p-1 text-slate-400 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="ren-plan" className="text-xs font-medium text-slate-300">
                  Renewal Plan
                </label>
                <select
                  id="ren-plan"
                  value={renewPlan}
                  onChange={(e) =>
                    handleRenewPlanOrStartChange(e.target.value as PlanDuration, renewStartDate)
                  }
                  className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-sm text-white"
                >
                  {settings.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.months} month(s) ({formatCurrency(p.price, currency)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="ren-start" className="text-xs font-medium text-slate-300">
                    Renewal Date
                  </label>
                  <input
                    id="ren-start"
                    type="date"
                    required
                    value={renewStartDate}
                    onChange={(e) => handleRenewPlanOrStartChange(renewPlan, e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="ren-exp" className="text-xs font-medium text-slate-300">
                    Calculated Expiry
                  </label>
                  <input
                    id="ren-exp"
                    type="date"
                    required
                    disabled={!canEditExpiry}
                    value={renewExpiryDate}
                    onChange={(e) => setRenewExpiryDate(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-emerald-400 disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="ren-paid" className="text-xs font-medium text-slate-300">
                    Amount Paid ({currency})
                  </label>
                  <input
                    id="ren-paid"
                    type="number"
                    min={0}
                    required
                    value={renewPaidAmount}
                    onChange={(e) => setRenewPaidAmount(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-sm text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="ren-method" className="text-xs font-medium text-slate-300">
                    Payment Method
                  </label>
                  <select
                    id="ren-method"
                    value={renewMethod}
                    onChange={(e) => setRenewMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-sm text-white"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="bank_transfer">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2 border-t border-white/8">
              <button
                type="button"
                onClick={() => setRenewMember(null)}
                className="rounded-lg border border-white/12 px-4 py-2 text-sm text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingRenew}
                className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                {submittingRenew ? 'Renewing...' : 'Confirm Renewal'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
