import type {
  AdminPermissions,
  Announcement,
  AttendanceRecord,
  BodyMetricLog,
  Enquiry,
  ExpenseRecord,
  GymHoliday,
  GymPlanConfig,
  GymSettings,
  GymTask,
  LeaderboardEntry,
  MemberProfile,
  MembershipRecord,
  PaymentRecord,
  PersonalRecord,
  SessionUser,
  StaffAccount,
  UserRole,
  WorkoutLog,
  AuditLogEntry,
} from '../shared/types';

export type ClientMember = Omit<MemberProfile, 'passwordHash'>;
export type ClientStaff = Omit<StaffAccount, 'passwordHash'>;

export interface MemberAppState {
  todayISO: string;
  role: 'member';
  user: SessionUser;
  me: ClientMember;
  settings: {
    gymName: string;
    currencySymbol: string;
    plans: GymPlanConfig[];
  };
  myMembershipHistory: MembershipRecord[];
  myAttendance: AttendanceRecord[];
  myPayments: PaymentRecord[];
  myWorkoutLogs: WorkoutLog[];
  myBodyMetrics: BodyMetricLog[];
  myPersonalRecords: PersonalRecord[];
  holidays: GymHoliday[];
  announcements: Announcement[];
  leaderboard: LeaderboardEntry[];
}

export interface StaffAppState {
  todayISO: string;
  role: 'owner' | 'admin';
  user: SessionUser;
  settings: GymSettings;
  staff: ClientStaff[];
  members: ClientMember[];
  membershipHistory: MembershipRecord[];
  attendance: AttendanceRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  holidays: GymHoliday[];
  announcements: Announcement[];
  tasks: GymTask[];
  enquiries: Enquiry[];
  workoutLogs: WorkoutLog[];
  bodyMetrics: BodyMetricLog[];
  personalRecords: PersonalRecord[];
  auditLogs: AuditLogEntry[];
  leaderboard: LeaderboardEntry[];
}

export type AppStatePayload = MemberAppState | StaffAppState;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export async function loginWithPhone(
  phoneOrIdentifier: string,
  password: string,
  loginAs?: 'member' | 'staff'
): Promise<{ token: string; user: SessionUser; state: AppStatePayload }> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: { phone: phoneOrIdentifier, identifier: phoneOrIdentifier, password, loginAs },
  });
}

export function subscribeSyncEvents(
  token: string,
  onSync: (reason: string) => void
): () => void {
  const es = new EventSource(`/api/events?token=${encodeURIComponent(token)}`);
  es.addEventListener('sync', (evt) => {
    try {
      const parsed = JSON.parse((evt as MessageEvent).data) as { reason?: string };
      onSync(parsed.reason ?? 'update');
    } catch {
      onSync('update');
    }
  });
  return () => {
    es.close();
  };
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatCurrency(amount: number, symbol = '₹'): string {
  const rounded = Math.round(amount);
  const absFormatted = Math.abs(rounded).toLocaleString('en-IN');
  return rounded < 0 ? `-${symbol}${absFormatted}` : `${symbol}${absFormatted}`;
}

export function isStaffState(state: AppStatePayload): state is StaffAppState {
  return state.role === 'owner' || state.role === 'admin';
}

export function canStaff(
  state: StaffAppState,
  perm: keyof AdminPermissions
): boolean {
  if (state.role === 'owner') return true;
  return Boolean(state.settings.adminPermissions[perm]);
}

export function getRoleLabel(role: UserRole): string {
  if (role === 'owner') return 'Gym Owner';
  if (role === 'admin') return 'Administrator / Staff';
  return 'Member';
}
