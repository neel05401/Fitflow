import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  FileText,
  KeyRound,
  LogOut,
  QrCode,
  Save,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  apiRequest,
  formatCurrency,
  getRoleLabel,
  isStaffState,
  type AppStatePayload,
} from '../api';
import { DEFAULT_PLANS, getInitials } from '../../shared/gymLogic';
import type { PaymentRecord } from '../../shared/types';
import { StatusLabel } from './StatusText';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  state: AppStatePayload;
  token: string;
  isOnboarding?: boolean;
  onSaved: () => Promise<void>;
  onRedirectToDashboard: () => void;
  onLogout: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  state,
  token,
  isOnboarding = false,
  onSaved,
  onRedirectToDashboard,
  onLogout,
}) => {
  const isStaff = isStaffState(state);
  const member = !isStaff ? state.me : null;
  const currency = state.settings.currencySymbol;

  const [dateOfBirth, setDateOfBirth] = useState(member?.dateOfBirth ?? '');
  const [heightCm, setHeightCm] = useState(member?.heightCm ? String(member.heightCm) : '');
  const [weightKg, setWeightKg] = useState(member?.weightKg ? String(member.weightKg) : '');
  const [fitnessGoal, setFitnessGoal] = useState(member?.fitnessGoal ?? '');
  const [emergencyContact, setEmergencyContact] = useState(member?.emergencyContact ?? '');
  const [address, setAddress] = useState(member?.address ?? '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Digital Pass & Receipt Modals
  const [showPassModal, setShowPassModal] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);

  // Optional Password Change (when member wants to update password later)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [passMsg, setPassMsg] = useState<string | null>(null);
  const [passErr, setPassErr] = useState<string | null>(null);

  const planLabel = member
    ? state.settings.plans.find((p) => p.id === member.currentPlan)?.label ??
      DEFAULT_PLANS.find((p) => p.id === member.currentPlan)?.label ??
      member.currentPlan
    : '';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!member) return;
    setError(null);
    setSaving(true);
    try {
      await apiRequest(`/api/members/${member.id}`, {
        method: 'PATCH',
        token,
        body: {
          dateOfBirth,
          heightCm: heightCm ? Number(heightCm) : undefined,
          weightKg: weightKg ? Number(weightKg) : undefined,
          fitnessGoal,
          emergencyContact,
          address,
          profileCompleted: true,
        },
      });
      await onSaved();
      // Immediately redirect back to Member Dashboard after saving
      onRedirectToDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassErr(null);
    setPassMsg(null);
    setChangingPass(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        token,
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setPassMsg('Password updated successfully.');
    } catch (err) {
      setPassErr(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setChangingPass(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {!isOnboarding && (
            <button
              type="button"
              onClick={onRedirectToDashboard}
              className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#121720] px-3 py-2 text-sm text-slate-200 hover:bg-[#1A212E] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </button>
          )}
          <div>
            <h1 className="font-display text-2xl font-bold text-white">
              {isOnboarding ? 'Complete Your Member Profile' : 'Account & Profile'}
            </h1>
            <p className="text-sm text-slate-400">
              {isOnboarding
                ? 'Confirm your personal fitness details to launch your dashboard.'
                : 'View your membership details, digital pass, payment receipts, or sign out.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {member && (
            <button
              type="button"
              onClick={() => setShowPassModal(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
            >
              <CreditCard className="h-4 w-4" />
              Digital Pass
            </button>
          )}
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm font-medium text-rose-300 hover:bg-rose-500/20 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </div>

      {/* Identity Header Card */}
      <div className="rounded-xl border border-white/8 bg-[#121720] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 font-display text-lg font-bold text-emerald-400 border border-emerald-500/25">
              {getInitials(state.user.name)}
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">{state.user.name}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>{getRoleLabel(state.role)}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-300">{state.user.id}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{state.user.phone}</span>
              </div>
            </div>
          </div>
          {member && <StatusLabel status={member.status} />}
        </div>

        {member && (
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-white/8 pt-5 text-sm">
            <div>
              <div className="text-xs text-slate-400">Unique Member ID</div>
              <div className="mt-1 font-mono font-semibold text-white">{member.id}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Registration Date</div>
              <div className="mt-1 font-mono text-slate-200">{member.registrationDate}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Membership Plan</div>
              <div className="mt-1 font-medium text-white">{planLabel}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Expiry Date</div>
              <div className="mt-1 font-mono font-semibold text-emerald-400">
                {member.currentExpiryDate}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Member Editable Fitness & Personal Details */}
      {member ? (
        <>
          <form
            onSubmit={handleSave}
            className="rounded-xl border border-white/8 bg-[#121720] p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-white/8 pb-4">
              <div>
                <h3 className="font-display text-base font-semibold text-white">
                  Personal & Fitness Details
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Membership plan, registration date, and expiry date are managed by gym staff.
                </p>
              </div>
              <UserIcon className="h-5 w-5 text-slate-500" />
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="prof-name" className="block text-xs font-medium text-slate-300">
                  Full Name (Read-only)
                </label>
                <input
                  id="prof-name"
                  type="text"
                  disabled
                  value={member.fullName}
                  className="w-full rounded-lg border border-white/8 bg-[#0A0D12] px-3.5 py-2.5 text-sm text-slate-400"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-300">
                  Phone Number (Read-only)
                </label>
                <input
                  id="prof-phone"
                  type="text"
                  disabled
                  value={member.phone}
                  className="w-full rounded-lg border border-white/8 bg-[#0A0D12] px-3.5 py-2.5 font-mono text-sm text-slate-400"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prof-dob" className="block text-xs font-medium text-slate-300">
                  Date of Birth
                </label>
                <input
                  id="prof-dob"
                  type="date"
                  required
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prof-emergency" className="block text-xs font-medium text-slate-300">
                  Emergency Contact
                </label>
                <input
                  id="prof-emergency"
                  type="tel"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="Parent / partner phone"
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prof-height" className="block text-xs font-medium text-slate-300">
                  Height (cm)
                </label>
                <input
                  id="prof-height"
                  type="number"
                  min={80}
                  max={260}
                  step="0.5"
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  placeholder="e.g. 175"
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="prof-weight" className="block text-xs font-medium text-slate-300">
                  Weight (kg)
                </label>
                <input
                  id="prof-weight"
                  type="number"
                  min={25}
                  max={300}
                  step="0.1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="e.g. 72.5"
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prof-goal" className="block text-xs font-medium text-slate-300">
                Fitness Goal
              </label>
              <input
                id="prof-goal"
                type="text"
                value={fitnessGoal}
                onChange={(e) => setFitnessGoal(e.target.value)}
                placeholder="e.g. Build strength, lose 4 kg, train 5 days/week"
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="prof-address" className="block text-xs font-medium text-slate-300">
                Address / Locality (Optional)
              </label>
              <input
                id="prof-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Neighborhood or city"
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="text-xs text-slate-400">
                Referral Code: <span className="font-mono text-emerald-400">{member.referralCode}</span>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-500 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {saving ? (
                  'Saving...'
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    {isOnboarding ? 'Save & Go to Dashboard' : 'Save Changes'}
                  </>
                )}
              </button>
            </div>
          </form>

          {!isOnboarding && !isStaff && (
            <>
              {/* Payment Receipts History */}
              <div className="rounded-xl border border-white/8 bg-[#121720] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-base font-semibold text-white">
                      My Payment Receipts ({state.myPayments.length})
                    </h3>
                    <p className="text-xs text-slate-400">
                      Download or print official fee receipts for your membership payments.
                    </p>
                  </div>
                  {member.pendingFees > 0 && (
                    <span className="font-mono text-xs text-amber-300">
                      Pending Dues: {formatCurrency(member.pendingFees, currency)}
                    </span>
                  )}
                </div>

                {state.myPayments.length === 0 ? (
                  <p className="text-xs text-slate-400">No payment records available yet.</p>
                ) : (
                  <div className="divide-y divide-white/8">
                    {state.myPayments.map((p) => (
                      <div key={p.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-mono text-white font-semibold">
                            {p.receiptNumber} {p.reversed ? '(REVERSED)' : ''}
                          </div>
                          <div className="text-slate-400 capitalize">
                            {p.date} · {p.method.replace('_', ' ')} · {p.kind.replace('_', ' ')}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className={`font-mono font-bold ${
                              p.reversed ? 'line-through text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {formatCurrency(p.amount, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(p)}
                            className="inline-flex items-center gap-1 rounded border border-white/12 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10 cursor-pointer"
                          >
                            <FileText className="h-3 w-3" />
                            Receipt
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Password Update Card */}
              <form
                onSubmit={handleUpdatePassword}
                className="rounded-xl border border-white/8 bg-[#121720] p-6 space-y-4"
              >
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-emerald-400" />
                  <h3 className="font-display text-base font-semibold text-white">
                    Update Account Password
                  </h3>
                </div>
                {passErr && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                    {passErr}
                  </div>
                )}
                {passMsg && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                    {passMsg}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    required
                    aria-label="Current password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Current password"
                    className="rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    aria-label="New password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 6 chars)"
                    className="rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={changingPass}
                  className="rounded-lg border border-white/12 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
                >
                  {changingPass ? 'Updating...' : 'Update Password'}
                </button>
              </form>
            </>
          )}
        </>
      ) : (
        <div className="rounded-xl border border-white/8 bg-[#121720] p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-400 text-sm font-medium">
            <CheckCircle2 className="h-4 w-4" />
            <span>Authenticated {getRoleLabel(state.role)} Session</span>
          </div>
          <p className="text-sm text-slate-300">
            You are signed in to <strong className="text-white">{state.settings.gymName}</strong>.
            All changes you make sync immediately to connected staff and member portals.
          </p>
        </div>
      )}

      {/* Digital Gym Pass Modal */}
      {member && showPassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-emerald-500/35 bg-[#121720] p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-display text-lg font-extrabold text-white">
                  {state.settings.gymName}
                </div>
                <div className="text-xs text-emerald-400">Official Digital Member Pass</div>
              </div>
              <button
                type="button"
                onClick={() => setShowPassModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#0A0D12] p-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-display text-lg font-bold text-white">{member.fullName}</div>
                <div className="font-mono text-xs text-emerald-400 mt-0.5">{member.id}</div>
                <div className="text-xs text-slate-400 mt-2">
                  {planLabel} · Exp {member.currentExpiryDate}
                </div>
              </div>
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-300">
                <QrCode className="h-9 w-9" />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Status</span>
              <StatusLabel status={member.status} />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Referral Code</span>
              <span className="font-mono text-white">{member.referralCode}</span>
            </div>
          </div>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-white/10 bg-[#121720] p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/8 pb-3">
              <div>
                <div className="font-display text-lg font-bold text-white">
                  {state.settings.gymName}
                </div>
                <div className="font-mono text-xs text-emerald-400">Official Payment Receipt</div>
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
            <div className="flex justify-end pt-2">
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
    </div>
  );
};
