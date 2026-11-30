import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { loginWithPhone, type AppStatePayload } from '../api';
import type { SessionUser } from '../../shared/types';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginViewProps {
  onLoginSuccess: (token: string, user: SessionUser, state: AppStatePayload) => void;
}

const DEMO_ACCOUNTS: Array<{
  label: string;
  loginAs: 'member' | 'staff';
  name: string;
  identifier: string;
  subIdentifier?: string;
  pass: string;
  summary: string;
}> = [
  {
    label: 'Owner',
    loginAs: 'staff',
    name: 'Arjun Malhotra',
    identifier: '9000000001',
    subIdentifier: 'arjun@fitflow.club',
    pass: 'owner123',
    summary: 'Phone or Email login · full financials, analytics & controls',
  },
  {
    label: 'Staff / Admin',
    loginAs: 'staff',
    name: 'Priya Nair',
    identifier: '9000000002',
    subIdentifier: 'priya@fitflow.club',
    pass: 'staff123',
    summary: 'Phone or Email login · renewals, QR desk & collections',
  },
  {
    label: 'Member',
    loginAs: 'member',
    name: 'Aarav Mehta',
    identifier: '9000000003',
    pass: 'member123',
    summary: 'Mobile login · QR check-in, workouts, streaks & leaderboard',
  },
  {
    label: 'New Member',
    loginAs: 'member',
    name: 'Ananya Verma',
    identifier: '9000000009',
    pass: 'member123',
    summary: 'First sign-in · set new password + profile -> dashboard',
  },
];

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess }) => {
  const [loginMode, setLoginMode] = useState<'member' | 'staff'>('member');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const performLogin = async (
    targetIdentifier: string,
    targetPass: string,
    mode: 'member' | 'staff'
  ) => {
    setError(null);
    setLoading(true);
    try {
      const res = await loginWithPhone(targetIdentifier, targetPass, mode);
      onLoginSuccess(res.token, res.user, res.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLogin(identifier, password, loginMode);
  };

  return (
    <div className="min-h-screen bg-[#0A0D12] text-slate-100 grid grid-cols-1 lg:grid-cols-12">
      {/* Left editorial showcase (desktop) */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between overflow-hidden border-r border-white/8 bg-[#0E131B]">
        {!imgFailed ? (
          <img
            src="/src/assets/images/login_gym_studio_1796057501463.jpg"
            alt="FitFlow strength training studio"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0E1520] via-[#0A0D12] to-[#101D18]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A0D12] via-[#0A0D12]/65 to-[#0A0D12]/40" />

        <div className="relative z-10 flex items-center justify-between p-10">
          <div className="font-display text-2xl font-extrabold tracking-tight text-white">
            FitFlow
          </div>
          <PWAInstallButton />
        </div>

        <div className="relative z-10 max-w-xl p-10 space-y-5">
          <h1
            className="font-display text-4xl xl:text-5xl font-bold tracking-tight text-white leading-[1.12]"
            style={{ textWrap: 'balance' }}
          >
            Built for gym floors, front desks, and every member’s pocket.
          </h1>
          <p className="text-base text-slate-300 leading-relaxed">
            Real-time QR check-ins, holiday-protected attendance streaks, month-accurate renewals,
            cashflow tracking, and retention alerts synced across owner, staff, and member devices.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-xs text-slate-400">
            <span>Role-based permissions</span>
            <span aria-hidden="true">·</span>
            <span>Rotating QR verification</span>
            <span aria-hidden="true">·</span>
            <span>Full audit trail</span>
          </div>
        </div>
      </div>

      {/* Right login column */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-14">
        <div className="mx-auto w-full max-w-md space-y-7">
          <div className="flex items-center justify-between lg:hidden">
            <div className="font-display text-2xl font-extrabold tracking-tight text-white">
              FitFlow
            </div>
            <PWAInstallButton compact />
          </div>

          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Sign in to FitFlow
            </h2>
            <p className="text-sm text-slate-400">
              {loginMode === 'member'
                ? 'Members sign in using their registered mobile number.'
                : 'Owner and Staff can sign in using either mobile number or email.'}
            </p>
          </div>

          {/* Role Login Mode Selector */}
          <div
            role="tablist"
            aria-label="Select login portal type"
            className="grid grid-cols-2 rounded-lg border border-white/10 bg-[#121720] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'member'}
              onClick={() => {
                setLoginMode('member');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                loginMode === 'member'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Member (Mobile)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={loginMode === 'staff'}
              onClick={() => {
                setLoginMode('staff');
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                loginMode === 'staff'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Staff & Owner
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
              >
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="login-phone" className="block text-sm font-medium text-slate-200">
                {loginMode === 'member' ? 'Mobile Number' : 'Phone Number or Staff Email'}
              </label>
              <div className="relative">
                {loginMode === 'member' ? (
                  <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                ) : (
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                )}
                <input
                  id="login-phone"
                  type={loginMode === 'member' ? 'tel' : 'text'}
                  inputMode={loginMode === 'member' ? 'numeric' : 'email'}
                  autoComplete={loginMode === 'member' ? 'tel' : 'username'}
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={
                    loginMode === 'member'
                      ? '10-digit mobile number'
                      : '10-digit phone or arjun@fitflow.club'
                  }
                  className="w-full rounded-lg border border-white/12 bg-[#121720] py-3 pl-10 pr-4 font-mono text-sm text-white placeholder:font-sans placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-200">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full rounded-lg border border-white/12 bg-[#121720] py-3 pl-10 pr-12 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-2 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'Signing in...' : 'Sign In'}
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          {/* Quick-access prototype demo accounts */}
          <div className="border-t border-white/8 pt-6 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-medium text-slate-300">Quick Prototype Sign-In</span>
              <span className="font-mono">Shared Server DB</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.identifier}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setLoginMode(acc.loginAs);
                    setIdentifier(acc.identifier);
                    setPassword(acc.pass);
                    void performLogin(acc.identifier, acc.pass, acc.loginAs);
                  }}
                  className="group rounded-lg border border-white/10 bg-[#121720] p-3 text-left hover:border-emerald-500/40 hover:bg-[#171E2A] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-400">{acc.label}</span>
                    <span className="font-mono text-[11px] text-slate-500">{acc.identifier}</span>
                  </div>
                  <div className="mt-0.5 text-sm font-medium text-white truncate">{acc.name}</div>
                  {acc.subIdentifier && (
                    <div className="font-mono text-[10px] text-slate-400 truncate">
                      or {acc.subIdentifier}
                    </div>
                  )}
                  <div className="mt-1 text-[11px] text-slate-400 line-clamp-1">{acc.summary}</div>
                </button>
              ))}
            </div>
            <p className="flex items-start gap-2 text-[11px] text-slate-500 leading-relaxed pt-1">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500/70 mt-0.5" />
              <span>
                Members sign in via Mobile Number only; Owners and Staff support both Phone and
                Email login with real-time SSE sync across devices.
              </span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
