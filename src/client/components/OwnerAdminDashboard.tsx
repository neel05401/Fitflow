import React, { useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Bell,
  ClipboardList,
  Dumbbell,
  Flame,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Trophy,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { getRoleLabel, type StaffAppState } from '../api';
import { getInitials, type MuscleGroupKey } from '../../shared/gymLogic';
import {
  StaffOverviewView,
  type StaffNavigateOptions,
  type StaffNavTarget,
} from './StaffOverviewView';
import {
  MembersManagementView,
  type MemberFilterPreset,
} from './MembersManagementView';
import { AttendanceQrDeskView } from './AttendanceQrDeskView';
import { FinancialsView } from './FinancialsView';
import { AnalyticsView } from './AnalyticsView';
import { OperationsView } from './OperationsView';
import { ProfileView } from './ProfileView';
import { MemberWorkoutsView } from './MemberWorkoutsView';
import { MemberLeaderboardView } from './MemberLeaderboardView';
import { AnnouncementsHolidaysView } from './AnnouncementsHolidaysView';
import { PWAInstallButton } from './PWAInstallButton';

interface OwnerAdminDashboardProps {
  state: StaffAppState;
  token: string;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
}

export const OwnerAdminDashboard: React.FC<OwnerAdminDashboardProps> = ({
  state,
  token,
  onRefresh,
  onLogout,
}) => {
  // Always lands directly on Overview Dashboard upon login (no section-picker gate)
  const [activeTab, setActiveTab] = useState<StaffNavTarget>('overview');
  const [tabHistory, setTabHistory] = useState<StaffNavTarget[]>([]);
  const [openAddMember, setOpenAddMember] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Contextual navigation state from Overview Dashboard clicks
  const [memberFilterPreset, setMemberFilterPreset] = useState<MemberFilterPreset>('all');
  const [memberDrawerId, setMemberDrawerId] = useState<string | null>(null);
  const [memberNavNonce, setMemberNavNonce] = useState(0);

  const [focusedWorkoutMuscle, setFocusedWorkoutMuscle] = useState<MuscleGroupKey | null>(null);
  const [workoutFocusNonce, setWorkoutFocusNonce] = useState(0);

  const handleNavigate = (tab: StaffNavTarget, options?: StaffNavigateOptions) => {
    if (tab === 'members') {
      setMemberFilterPreset(options?.memberFilter ?? 'all');
      setMemberDrawerId(options?.memberId ?? null);
      setMemberNavNonce((n) => n + 1);
    }
    if (tab === 'workouts') {
      setFocusedWorkoutMuscle(options?.muscleGroup ?? null);
      setWorkoutFocusNonce((n) => n + 1);
    }
    if (tab !== activeTab) {
      setTabHistory((prev) => [...prev.slice(-10), activeTab]);
    }
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const handleGoBack = () => {
    if (tabHistory.length > 0) {
      const prev = tabHistory[tabHistory.length - 1];
      setTabHistory((h) => h.slice(0, -1));
      setActiveTab(prev);
      return;
    }
    setActiveTab('overview');
  };

  // Full parity: includes all Member menu options separately (Home/Overview, QR/Attendance, Workouts, Streaks, Leaderboard, Announcements & Holidays, Profile)
  // alongside Staff & Owner operational sections
  const navItems: Array<{
    id: StaffNavTarget;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
  }> = [
    { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'members', label: 'Members', shortLabel: 'Members', icon: <Users className="h-4 w-4" /> },
    { id: 'attendance', label: 'QR & Attendance', shortLabel: 'QR Desk', icon: <QrCode className="h-4 w-4" /> },
    { id: 'workouts', label: 'Workouts & Exercises', shortLabel: 'Workouts', icon: <Dumbbell className="h-4 w-4" /> },
    { id: 'streaks', label: 'Streaks & Calendar', shortLabel: 'Streaks', icon: <Flame className="h-4 w-4" /> },
    { id: 'leaderboard', label: 'Leaderboard', shortLabel: 'Leaders', icon: <Trophy className="h-4 w-4" /> },
    { id: 'announcements', label: 'Announcements & Holidays', shortLabel: 'Notices', icon: <Bell className="h-4 w-4" /> },
    { id: 'financials', label: 'Financials', shortLabel: 'Finance', icon: <Wallet className="h-4 w-4" /> },
    { id: 'analytics', label: 'Analytics', shortLabel: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'operations', label: 'Operations & Audit', shortLabel: 'Ops', icon: <ClipboardList className="h-4 w-4" /> },
    { id: 'profile', label: 'Profile & Account', shortLabel: 'Profile', icon: <User className="h-4 w-4" /> },
  ];

  const mobilePrimaryIds: StaffNavTarget[] = [
    'overview',
    'members',
    'workouts',
    'streaks',
    'leaderboard',
  ];
  const mobileBottomItems = mobilePrimaryIds
    .map((id) => navItems.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return (
    <div className="min-h-screen bg-[#0A0D12] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-white/8 bg-[#0D1118] p-5 justify-between overflow-y-auto">
        <div className="space-y-7">
          <div className="font-display text-xl font-extrabold tracking-tight text-white">
            FitFlow
          </div>

          <nav className="space-y-1" aria-label="Staff and owner navigation">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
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
          </nav>
        </div>

        <div className="space-y-3 border-t border-white/8 pt-4 mt-4">
          <div className="text-xs text-slate-400">
            <div className="font-medium text-slate-200 truncate">{state.user.name}</div>
            <div>{getRoleLabel(state.role)}</div>
          </div>
          <PWAInstallButton />
        </div>
      </aside>

      {/* Main Viewport */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-white/8 bg-[#0A0D12]/90 px-4 sm:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            {activeTab !== 'overview' ? (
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
            <span className="hidden md:inline text-sm text-slate-400 truncate">
              {state.settings.gymName} · {getRoleLabel(state.role)}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-expanded={mobileMenuOpen}
              aria-label="Open all sections menu"
              className="md:hidden inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#121720] px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
            >
              <Menu className="h-3.5 w-3.5" />
              More
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('profile')}
              aria-label="Open profile and logout"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-[#121720] font-display text-xs font-bold text-emerald-400 hover:border-emerald-500/50 cursor-pointer"
            >
              {getInitials(state.user.name)}
            </button>
          </div>
        </header>

        {/* Mobile Full-Screen "More" Overlay covering the entire viewport */}
        {mobileMenuOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="All FitFlow sections"
            className="fixed inset-0 z-50 bg-[#0A0D12] flex flex-col justify-between p-5 overflow-y-auto md:hidden"
          >
            <div className="space-y-5">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <div className="font-display text-xl font-extrabold text-white">FitFlow</div>
                  <div className="text-xs text-slate-400">
                    {state.settings.gymName} · {getRoleLabel(state.role)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close full screen menu"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#121720] px-3 py-2 text-xs font-medium text-white hover:bg-[#1A212E] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                  Close
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {navItems.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavigate(item.id)}
                      className={`flex w-full min-h-[48px] items-center gap-3.5 rounded-xl border px-4 py-3 text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                          : 'border-white/8 bg-[#121720] text-slate-200 hover:bg-[#171E2A]'
                      }`}
                    >
                      {item.icon}
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-6 border-t border-white/10 pt-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{state.user.name}</div>
                <div className="font-mono text-xs text-slate-400">{state.user.phone}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onLogout();
                }}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-300 cursor-pointer shrink-0"
              >
                <LogOut className="h-4 w-4" />
                Logout
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 pb-24 md:pb-10 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <StaffOverviewView
              state={state}
              onNavigate={handleNavigate}
              onOpenAddMember={() => {
                setMemberFilterPreset('all');
                setMemberDrawerId(null);
                handleNavigate('members');
                setOpenAddMember(true);
              }}
            />
          )}

          {activeTab === 'members' && (
            <MembersManagementView
              state={state}
              token={token}
              onRefresh={onRefresh}
              openAddModalTrigger={openAddMember}
              onCloseAddModalTrigger={() => setOpenAddMember(false)}
              initialStatusFilter={memberFilterPreset}
              initialSelectedMemberId={memberDrawerId}
              navigationNonce={memberNavNonce}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceQrDeskView state={state} token={token} onRefresh={onRefresh} />
          )}

          {activeTab === 'workouts' && (
            <MemberWorkoutsView
              state={state}
              token={token}
              onRefresh={onRefresh}
              initialMuscleGroup={focusedWorkoutMuscle}
              focusTriggerNonce={workoutFocusNonce}
            />
          )}

          {activeTab === 'streaks' && (
            <MemberLeaderboardView
              state={state}
              mode="streaks"
              onOpenLeaderboard={() => handleNavigate('leaderboard')}
            />
          )}

          {activeTab === 'leaderboard' && (
            <MemberLeaderboardView
              state={state}
              mode="leaderboard"
              onInspectMember={(memberId) => handleNavigate('members', { memberId })}
            />
          )}

          {activeTab === 'announcements' && (
            <AnnouncementsHolidaysView
              state={state}
              token={token}
              onRefresh={onRefresh}
            />
          )}

          {activeTab === 'financials' && (
            <FinancialsView state={state} token={token} onRefresh={onRefresh} />
          )}

          {activeTab === 'analytics' && <AnalyticsView state={state} />}

          {activeTab === 'operations' && (
            <OperationsView state={state} token={token} onRefresh={onRefresh} />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              state={state}
              token={token}
              onSaved={onRefresh}
              onRedirectToDashboard={() => handleNavigate('overview')}
              onLogout={onLogout}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation (5 core destinations: Home, Members, Workouts, Streaks, Leaderboard) */}
      <nav
        aria-label="Mobile staff navigation"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-14 grid-cols-5 border-t border-white/10 bg-[#0D1118]/95 backdrop-blur-md md:hidden"
      >
        {mobileBottomItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                active ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {item.icon}
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
