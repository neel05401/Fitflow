import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Dumbbell,
  Eye,
  EyeOff,
  Flame,
  Home,
  KeyRound,
  LogOut,
  QrCode,
  ShieldCheck,
  Trophy,
  User,
} from 'lucide-react';
import { apiRequest, type MemberAppState } from '../api';
import {
  calculateStreakStats,
  diffDaysISO,
  formatDayFocusTitle,
  getDayOfWeekKey,
  getInitials,
  PRESET_WORKOUT_SPLITS,
  resolveSplitFocusToMuscles,
  type MuscleGroupKey,
} from '../../shared/gymLogic';
import { StatusLabel } from './StatusText';
import { MemberWorkoutsView } from './MemberWorkoutsView';
import { MemberLeaderboardView } from './MemberLeaderboardView';
import { AnnouncementsHolidaysView } from './AnnouncementsHolidaysView';
import { ProfileView } from './ProfileView';
import { PWAInstallButton } from './PWAInstallButton';

type MemberTab =
  | 'home'
  | 'checkin'
  | 'workouts'
  | 'streaks'
  | 'leaderboard'
  | 'announcements'
  | 'profile';

interface MemberPortalProps {
  state: MemberAppState;
  token: string;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
}

export const MemberPortal: React.FC<MemberPortalProps> = ({
  state,
  token,
  onRefresh,
  onLogout,
}) => {
  const { me, todayISO, myAttendance, holidays, announcements } = state;

  // If member has not completed onboarding profile yet, open profile onboarding after password setup
  const [activeTab, setActiveTab] = useState<MemberTab>(
    me.profileCompleted ? 'home' : 'profile'
  );
  const [tabHistory, setTabHistory] = useState<MemberTab[]>([]);
  const [focusedMuscle, setFocusedMuscle] = useState<MuscleGroupKey | null>(null);
  const [workoutFocusNonce, setWorkoutFocusNonce] = useState(0);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // First-time mandatory password change state (when admin created temporary password)
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // QR Check-In state
  const [qrInput, setQrInput] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkInError, setCheckInError] = useState<string | null>(null);
  const [checkInSuccess, setCheckInSuccess] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const navigateTab = (next: MemberTab) => {
    if (next === activeTab) return;
    setTabHistory((prev) => [...prev.slice(-10), activeTab]);
    setActiveTab(next);
  };

  const handleGoBack = () => {
    if (tabHistory.length > 0) {
      const prev = tabHistory[tabHistory.length - 1];
      setTabHistory((h) => h.slice(0, -1));
      setActiveTab(prev);
      return;
    }
    setActiveTab('home');
  };

  const holidayDates = useMemo(() => holidays.map((h) => h.date), [holidays]);
  const attendanceDates = useMemo(() => myAttendance.map((a) => a.date), [myAttendance]);

  const stats = useMemo(
    () => calculateStreakStats(attendanceDates, me.registrationDate, holidayDates, todayISO),
    [attendanceDates, me.registrationDate, holidayDates, todayISO]
  );

  const daysRemaining = diffDaysISO(todayISO, me.currentExpiryDate);
  const checkedInToday = attendanceDates.includes(todayISO);

  const todayDayKey = getDayOfWeekKey(todayISO);
  const currentSplitName =
    me.selectedSplit === 'custom'
      ? 'Custom Split'
      : PRESET_WORKOUT_SPLITS[me.selectedSplit ?? 'split_1'].name;
  const todaysMuscleGroup =
    me.selectedSplit === 'custom'
      ? me.customSplit?.[todayDayKey] ?? 'Training'
      : PRESET_WORKOUT_SPLITS[me.selectedSplit ?? 'split_1'].days[todayDayKey];
  const todaysDayTitle = formatDayFocusTitle(todaysMuscleGroup);
  const todaysPrimaryMuscle = resolveSplitFocusToMuscles(todaysMuscleGroup)[0];

  const openTodaysWorkoutInSplits = () => {
    setFocusedMuscle(
      todaysMuscleGroup.trim().toLowerCase() === 'rest' ? null : todaysPrimaryMuscle
    );
    setWorkoutFocusNonce((n) => n + 1);
    navigateTab('workouts');
  };

  const upcomingHolidays = holidays.filter((h) => h.date >= todayISO).slice(0, 3);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const handleFirstPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 6) {
      setPasswordError('Please choose a password of at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match. Please re-enter carefully.');
      return;
    }
    setSavingPassword(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        token,
        body: { newPassword },
      });
      setNewPassword('');
      setConfirmPassword('');
      await onRefresh();
      if (me.profileCompleted) {
        setActiveTab('home');
      } else {
        setActiveTab('profile');
      }
      setBannerMessage('Personal password set successfully.');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Unable to update password');
    } finally {
      setSavingPassword(false);
    }
  };

  const submitQrCheckIn = async (code: string) => {
    setCheckInError(null);
    setCheckInSuccess(null);
    setCheckingIn(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/checkin', {
        method: 'POST',
        token,
        body: { qrCode: code, method: 'qr' },
      });
      setCheckInSuccess(res.message);
      setQrInput('');
      stopCamera();
      await onRefresh();
    } catch (err) {
      setCheckInError(err instanceof Error ? err.message : 'Check-in failed');
    } finally {
      setCheckingIn(false);
    }
  };

  const startCameraScanner = async () => {
    setCameraNote(null);
    setCheckInError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraNote('Camera access is unavailable in this browser. Enter the front-desk QR code below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const win = window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
        };
      };
      if (win.BarcodeDetector) {
        const detector = new win.BarcodeDetector({ formats: ['qr_code'] });
        const scanLoop = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              setQrInput(codes[0].rawValue);
              await submitQrCheckIn(codes[0].rawValue);
              return;
            }
          } catch {
            // Continue scanning
          }
          if (streamRef.current) requestAnimationFrame(() => void scanLoop());
        };
        requestAnimationFrame(() => void scanLoop());
      } else {
        setCameraNote(
          'Live camera preview active. If auto-QR decode is unsupported on this browser, type the desk QR code below.'
        );
      }
    } catch {
      setCameraNote('Camera permission denied or unavailable. Enter the front-desk QR code below.');
    }
  };

  // Mandatory First-Time Password Change Screen when signed in with admin-issued temporary password
  if (me.mustChangePassword) {
    return (
      <div className="min-h-screen bg-[#0A0D12] text-slate-100 flex flex-col justify-center px-5 py-10">
        <div className="mx-auto w-full max-w-md rounded-xl border border-white/10 bg-[#121720] p-6 sm:p-8 space-y-6 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="font-display text-xl font-extrabold text-white">FitFlow</div>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-400">
              <KeyRound className="h-4 w-4" />
              First-Time Security Setup
            </div>
            <h1 className="font-display text-2xl font-bold text-white">
              Set Your New Password
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Welcome, <strong className="text-white">{me.fullName}</strong>. Since your account
              was registered with a staff-issued temporary password, please set your own personal
              password before continuing.
            </p>
          </div>

          <form onSubmit={handleFirstPasswordSubmit} className="space-y-4">
            {passwordError && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
              >
                {passwordError}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="first-new-pass" className="block text-xs font-medium text-slate-200">
                New Personal Password (min 6 characters)
              </label>
              <div className="relative">
                <input
                  id="first-new-pass"
                  type={showNewPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new password"
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] py-2.5 pl-3.5 pr-11 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPass((v) => !v)}
                  aria-label={showNewPass ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showNewPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="first-confirm-pass" className="block text-xs font-medium text-slate-200">
                Confirm New Password
              </label>
              <input
                id="first-confirm-pass"
                type={showNewPass ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="w-full min-h-[44px] rounded-lg bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {savingPassword ? 'Saving Password...' : 'Save New Password & Continue'}
            </button>
          </form>

          <p className="flex items-start gap-2 text-[11px] text-slate-500">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500/70 mt-0.5" />
            <span>
              {me.profileCompleted
                ? 'Next: You will be taken directly to your Member Dashboard.'
                : 'Next: Confirm your fitness profile details to launch your dashboard.'}
            </span>
          </p>
        </div>
      </div>
    );
  }

  // Desktop sidebar shows full navigation including QR Check-In & Profile
  const sidebarItems: Array<{ id: MemberTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="h-5 w-5" /> },
    { id: 'checkin', label: 'QR Check-In', icon: <QrCode className="h-5 w-5" /> },
    { id: 'workouts', label: 'Workouts', icon: <Dumbbell className="h-5 w-5" /> },
    { id: 'streaks', label: 'Streaks', icon: <Flame className="h-5 w-5" /> },
    { id: 'leaderboard', label: 'Leaderboard', icon: <Trophy className="h-5 w-5" /> },
    { id: 'announcements', label: 'Announcements & Holidays', icon: <Bell className="h-5 w-5" /> },
  ];

  // Mobile bottom nav removes Check-In (already on Home top) and places Leaderboard beside Streaks + Notices
  const mobileBottomItems: Array<{ id: MemberTab; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'Home', icon: <Home className="h-4 w-4" /> },
    { id: 'workouts', label: 'Workouts', icon: <Dumbbell className="h-4 w-4" /> },
    { id: 'streaks', label: 'Streaks', icon: <Flame className="h-4 w-4" /> },
    { id: 'leaderboard', label: 'Leaderboard', icon: <Trophy className="h-4 w-4" /> },
    { id: 'announcements', label: 'Notices', icon: <Bell className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#0A0D12] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-white/8 bg-[#0D1118] p-5 justify-between">
        <div className="space-y-8">
          <div className="flex items-center justify-between">
            <span className="font-display text-xl font-extrabold tracking-tight text-white">
              FitFlow
            </span>
          </div>

          <nav className="space-y-1.5" aria-label="Member navigation">
            {sidebarItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'text-slate-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => navigateTab('profile')}
              className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'profile'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              <User className="h-5 w-5" />
              <span>My Profile</span>
            </button>
          </nav>
        </div>

        <div className="space-y-3 border-t border-white/8 pt-4">
          <div className="text-xs text-slate-400 truncate">{state.settings.gymName}</div>
          <PWAInstallButton />
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Compact Top Bar with Mobile Back Button inside menus */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-white/8 bg-[#0A0D12]/90 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            {activeTab !== 'home' ? (
              <button
                type="button"
                onClick={handleGoBack}
                aria-label="Back to previous page"
                className="md:hidden inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#121720] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#1A212E] cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            ) : (
              <span className="font-display text-lg font-extrabold text-white md:hidden">
                FitFlow
              </span>
            )}
            <span className="hidden md:inline text-sm font-medium text-slate-300 truncate">
              {state.settings.gymName}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeTab !== 'checkin' && (
              <button
                type="button"
                onClick={() => navigateTab('checkin')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                <QrCode className="h-3.5 w-3.5" />
                {checkedInToday ? 'Checked In' : 'QR Check-In'}
              </button>
            )}
            <button
              type="button"
              onClick={() => navigateTab('profile')}
              aria-label="Open member profile"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#121720] font-display text-xs font-bold text-emerald-400 hover:border-emerald-500/50 cursor-pointer"
            >
              {getInitials(me.fullName)}
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 pb-24 md:pb-10 max-w-6xl w-full mx-auto">
          {bannerMessage && (
            <div className="mb-6 flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
              <span>{bannerMessage}</span>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="text-xs text-emerald-300 underline ml-4 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'home' && (
            <div className="space-y-6">
              {/* Hero Welcome & Primary CTA */}
              <div className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="font-display text-2xl font-bold text-white">
                      Welcome back, {me.fullName.split(' ')[0]}
                    </h1>
                    <StatusLabel status={me.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono">{me.id}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {daysRemaining >= 0
                        ? `${daysRemaining} days remaining (expires ${me.currentExpiryDate})`
                        : `Expired ${Math.abs(daysRemaining)} days ago`}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigateTab('checkin')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors cursor-pointer shrink-0 ${
                    checkedInToday
                      ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                  }`}
                >
                  {checkedInToday ? (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Checked In Today
                    </>
                  ) : (
                    <>
                      <QrCode className="h-4 w-4" />
                      Scan Gym QR to Check In
                    </>
                  )}
                </button>
              </div>

              {/* Core Summary Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <button
                  type="button"
                  onClick={() => navigateTab('streaks')}
                  className="rounded-xl border border-white/8 bg-[#121720] p-4 text-left hover:border-emerald-500/40 transition-colors cursor-pointer"
                >
                  <div className="text-xs text-slate-400">Current Streak</div>
                  <div className="mt-1.5 flex items-baseline gap-1.5">
                    <Flame className="h-5 w-5 text-emerald-400 self-center" />
                    <span className="font-mono text-2xl font-bold tabular-nums text-white">
                      {stats.currentStreak}
                    </span>
                    <span className="text-xs text-slate-400">
                      {stats.currentStreak === 1 ? 'day' : 'days'}
                    </span>
                  </div>
                </button>
                <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
                  <div className="text-xs text-slate-400">Visits This Month</div>
                  <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-white">
                    {stats.visitsThisMonth}
                  </div>
                </div>
                <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
                  <div className="text-xs text-slate-400">Visits This Year</div>
                  <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-white">
                    {stats.visitsThisYear}
                  </div>
                </div>
                <div className="rounded-xl border border-white/8 bg-[#121720] p-4">
                  <div className="text-xs text-slate-400">Last Gym Visit</div>
                  <div className="mt-1.5 font-mono text-lg font-semibold tabular-nums text-slate-200">
                    {stats.lastVisitDate ?? 'No visits yet'}
                  </div>
                </div>
              </div>

              {/* Workout Split + Holidays & Announcements */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="text-xs text-slate-400">Current Workout Split</div>
                    <h2 className="font-display text-lg font-bold text-white">
                      {currentSplitName}
                    </h2>
                    <button
                      type="button"
                      onClick={openTodaysWorkoutInSplits}
                      className="w-full text-left border-t border-white/8 pt-3 mt-2 group cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-emerald-400"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-400 capitalize">
                        <span>Today ({todayDayKey}) Workout</span>
                        <span className="text-emerald-400 group-hover:underline">
                          View Exercises →
                        </span>
                      </div>
                      <div className="mt-1 font-display text-xl font-bold text-emerald-400 group-hover:text-emerald-300 transition-colors">
                        {todaysDayTitle}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-400">
                        {todaysMuscleGroup.trim().toLowerCase() === 'rest'
                          ? 'Active recovery & stretching · open splits to browse exercises'
                          : `Click to open split & ${todaysPrimaryMuscle} sub-part exercises`}
                      </div>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={openTodaysWorkoutInSplits}
                    className="w-full min-h-[42px] rounded-lg border border-white/12 bg-white/5 py-2 text-sm font-medium text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    Open Workout Splits & Exercises
                  </button>
                </div>

                <div className="lg:col-span-7 space-y-6">
                  {/* Upcoming Gym Holidays */}
                  <div className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-amber-400" />
                        Upcoming Gym Holidays
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigateTab('announcements')}
                        className="text-xs font-medium text-emerald-400 hover:underline cursor-pointer"
                      >
                        Full Year List ({holidays.length}) →
                      </button>
                    </div>
                    {upcomingHolidays.length === 0 ? (
                      <p className="text-sm text-slate-400">
                        No upcoming gym holidays scheduled. Sundays are regular rest days.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/8">
                        {upcomingHolidays.map((h) => (
                          <div key={h.id} className="py-2.5 flex items-start justify-between gap-4">
                            <div>
                              <div className="text-sm font-medium text-white">{h.title}</div>
                              <div className="text-xs text-slate-400">{h.reason}</div>
                            </div>
                            <span className="font-mono text-xs text-amber-300 shrink-0">
                              {h.date}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Announcements */}
                  <div className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                        <Bell className="h-4 w-4 text-emerald-400" />
                        Gym Announcements
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigateTab('announcements')}
                        className="text-xs font-medium text-emerald-400 hover:underline cursor-pointer"
                      >
                        View All ({announcements.length}) →
                      </button>
                    </div>
                    {announcements.length === 0 ? (
                      <p className="text-sm text-slate-400">No announcements at this time.</p>
                    ) : (
                      <div className="divide-y divide-white/8">
                        {announcements.slice(0, 3).map((ann) => (
                          <div key={ann.id} className="py-3 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white">{ann.title}</span>
                              <span className="font-mono text-[11px] text-slate-400 shrink-0">
                                {ann.publishDate}
                              </span>
                            </div>
                            <p className="text-xs text-slate-300 leading-relaxed">{ann.message}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'checkin' && (
            <div className="mx-auto max-w-xl rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-7 space-y-6">
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-bold text-white">Gym QR Check-In</h1>
                <p className="text-sm text-slate-400">
                  Scan the rotating QR code displayed at the front desk or enter the code shown at
                  reception to verify your visit.
                </p>
              </div>

              {checkedInToday && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200 flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
                  <div>
                    You have already checked in today ({todayISO}). Your streak is{' '}
                    <strong>{stats.currentStreak} open days</strong>!
                  </div>
                </div>
              )}

              {checkInError && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
                >
                  {checkInError}
                </div>
              )}

              {checkInSuccess && (
                <div
                  role="status"
                  className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200"
                >
                  {checkInSuccess}
                </div>
              )}

              {/* Camera scanner */}
              <div className="space-y-3">
                {cameraActive ? (
                  <div className="space-y-2">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-56 rounded-lg border border-white/10 bg-black object-cover"
                    />
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="w-full rounded-lg border border-white/12 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 cursor-pointer"
                    >
                      Stop Camera
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startCameraScanner()}
                    className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#0D1219] py-3 text-sm font-medium text-slate-200 hover:border-emerald-500/40 cursor-pointer"
                  >
                    <Camera className="h-4 w-4 text-emerald-400" />
                    Open Camera QR Scanner
                  </button>
                )}
                {cameraNote && <p className="text-xs text-amber-300">{cameraNote}</p>}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitQrCheckIn(qrInput);
                }}
                className="space-y-4 border-t border-white/8 pt-5"
              >
                <div className="space-y-1.5">
                  <label htmlFor="qr-code-input" className="block text-sm font-medium text-slate-200">
                    Front-Desk QR Code
                  </label>
                  <input
                    id="qr-code-input"
                    type="text"
                    required
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder="e.g. FF-XXXX or FITFLOW-MAIN-FLOOR"
                    className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-4 py-3 font-mono text-sm uppercase text-white placeholder:normal-case placeholder:font-sans placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                  />
                  <p className="text-xs text-slate-400">
                    Staff can display the live rotating desk QR or static floor code (`FITFLOW-MAIN-FLOOR` in prototype).
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={checkingIn || checkedInToday}
                  className="w-full min-h-[44px] rounded-lg bg-emerald-500 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {checkingIn ? 'Verifying Check-In...' : 'Verify & Check In'}
                </button>
              </form>
            </div>
          )}

          {activeTab === 'workouts' && (
            <MemberWorkoutsView
              state={state}
              token={token}
              onRefresh={onRefresh}
              initialMuscleGroup={focusedMuscle}
              focusTriggerNonce={workoutFocusNonce}
            />
          )}

          {activeTab === 'streaks' && (
            <MemberLeaderboardView
              state={state}
              mode="streaks"
              onOpenLeaderboard={() => navigateTab('leaderboard')}
            />
          )}

          {activeTab === 'leaderboard' && (
            <MemberLeaderboardView state={state} mode="leaderboard" />
          )}

          {activeTab === 'announcements' && (
            <AnnouncementsHolidaysView
              state={state}
              token={token}
              onRefresh={onRefresh}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              state={state}
              token={token}
              isOnboarding={!me.profileCompleted}
              onSaved={onRefresh}
              onRedirectToDashboard={() => {
                setTabHistory([]);
                setActiveTab('home');
                setBannerMessage('Profile saved successfully.');
              }}
              onLogout={onLogout}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (5 core destinations: NO Check-In; Streaks & Leaderboard separate; Notices tab) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-14 grid-cols-5 border-t border-white/10 bg-[#0D1118]/95 backdrop-blur-md md:hidden"
      >
        {mobileBottomItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                active ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
