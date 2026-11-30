import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, QrCode, RefreshCw, Trophy, UserCheck } from 'lucide-react';
import { apiRequest, type StaffAppState } from '../api';

interface AttendanceQrDeskViewProps {
  state: StaffAppState;
  token: string;
  onRefresh: () => Promise<void>;
}

export const AttendanceQrDeskView: React.FC<AttendanceQrDeskViewProps> = ({
  state,
  token,
  onRefresh,
}) => {
  const [qrData, setQrData] = useState<{
    rotatingCode: string;
    expiresInSeconds: number;
    staticFallbackCode: string;
  } | null>(null);

  const [manualMemberId, setManualMemberId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  const fetchQr = async () => {
    try {
      const res = await apiRequest<{
        rotatingCode: string;
        expiresInSeconds: number;
        staticFallbackCode: string;
      }>('/api/qr/current', { token });
      setQrData(res);
    } catch {
      // Ignore silent refresh error
    }
  };

  useEffect(() => {
    void fetchQr();
    const interval = setInterval(() => {
      void fetchQr();
    }, 15000);
    return () => clearInterval(interval);
  }, [token]);

  const memberById = useMemo(
    () => new Map(state.members.map((m) => [m.id, m])),
    [state.members]
  );

  const activeMembers = useMemo(
    () => state.members.filter((m) => m.status === 'active' || m.status === 'pending_payment'),
    [state.members]
  );

  const handleManualCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualMemberId) return;
    setMsg(null);
    setErr(null);
    setCheckingIn(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/checkin', {
        method: 'POST',
        token,
        body: { memberId: manualMemberId, method: 'desk_manual' },
      });
      setMsg(res.message);
      setManualMemberId('');
      await onRefresh();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Check-in failed');
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Front Desk Rotating QR Card */}
        <section className="lg:col-span-5 rounded-xl border border-white/8 bg-[#121720] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <QrCode className="h-5 w-5 text-emerald-400" />
                Front-Desk Check-In QR
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Rotating 60-second verification code prevents remote check-ins.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void fetchQr()}
              aria-label="Refresh QR token"
              className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/10 cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl bg-white p-6">
            <QRCodeSVG
              value={qrData?.rotatingCode ?? state.settings.staticFallbackQrCode}
              size={196}
              level="M"
            />
          </div>

          <div className="rounded-lg border border-white/8 bg-[#0D1219] p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Live Rotating Token</span>
              <span className="font-mono text-sm font-bold text-emerald-400">
                {qrData?.rotatingCode ?? 'Loading...'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Printable Floor Fallback</span>
              <span className="font-mono text-slate-200">
                {qrData?.staticFallbackCode ?? state.settings.staticFallbackQrCode}
              </span>
            </div>
          </div>

          {/* Manual Desk Check-In */}
          <form onSubmit={handleManualCheckIn} className="border-t border-white/8 pt-4 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-lime-400" />
              Front-Desk Manual Check-In
            </h3>
            {msg && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-300">
                {msg}
              </div>
            )}
            {err && (
              <div className="rounded-md border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                {err}
              </div>
            )}
            <div className="flex gap-2">
              <select
                aria-label="Select member for manual check-in"
                value={manualMemberId}
                onChange={(e) => setManualMemberId(e.target.value)}
                required
                className="flex-1 rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-sm text-white"
              >
                <option value="">Select active member...</option>
                {activeMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({m.id})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={checkingIn}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer whitespace-nowrap"
              >
                {checkingIn ? '...' : 'Check In'}
              </button>
            </div>
          </form>
        </section>

        {/* Live Attendance Feed & Leaderboard */}
        <div className="lg:col-span-7 space-y-6">
          <section className="rounded-xl border border-white/8 bg-[#121720] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                Attendance Log ({state.attendance.length} total)
              </h2>
              <span className="font-mono text-xs text-slate-400">
                Today: {state.attendance.filter((a) => a.date === state.todayISO).length}
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-white/6">
              {state.attendance.slice(0, 25).map((att) => {
                const m = memberById.get(att.memberId);
                return (
                  <div
                    key={att.id}
                    className="py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="font-medium text-white">
                        {m?.fullName ?? att.memberId}
                      </span>{' '}
                      <span className="font-mono text-slate-400">({att.memberId})</span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-slate-300">
                      <span>{att.date}</span>
                      <span>
                        {new Date(att.checkInTime).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span className="text-emerald-400">
                        {att.method === 'qr' ? 'QR' : 'Desk'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-white/8 bg-[#121720] p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Trophy className="h-4 w-4 text-lime-400" />
              Active Streak Leaderboard
            </h2>
            <div className="divide-y divide-white/6">
              {state.leaderboard.slice(0, 6).map((entry) => (
                <div key={entry.memberId} className="py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-bold text-slate-400">#{entry.rank}</span>
                    <span className="font-medium text-white">{entry.fullName}</span>
                  </div>
                  <div className="font-mono text-emerald-400">
                    {entry.currentStreak}d streak · {entry.consistencyPct}% consistency
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
