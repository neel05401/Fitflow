export type UserRole = 'owner' | 'admin' | 'member';

export type PlanDuration = 'monthly' | 'quarterly' | 'half_yearly' | 'yearly';

export type MembershipStatus = 'active' | 'expired' | 'frozen' | 'pending_payment';

export type PaymentMethod = 'cash' | 'upi' | 'bank_transfer' | 'other';

export type PaymentKind = 'full' | 'partial' | 'advance' | 'dues_clearance';

export type ExpenseCategory =
  | 'electricity'
  | 'rent'
  | 'staff_salaries'
  | 'repairs'
  | 'equipment'
  | 'cleaning'
  | 'marketing'
  | 'other';

export type WorkoutSplitId = 'split_1' | 'bro_split' | 'ppl' | 'custom';

export type DayOfWeekKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export interface GymPlanConfig {
  id: PlanDuration;
  label: string;
  months: number;
  price: number;
  description: string;
}

export interface AdminPermissions {
  canViewFinancialAnalytics: boolean;
  canManageExpenses: boolean;
  canExportReports: boolean;
  canEditExpiryDates: boolean;
  canManageHolidaysAndAnnouncements: boolean;
}

export interface StaffAccount {
  id: string;
  name: string;
  phone: string;
  email?: string;
  role: 'owner' | 'admin';
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

export interface MembershipRecord {
  id: string;
  memberId: string;
  plan: PlanDuration;
  planName: string;
  startDate: string; // YYYY-MM-DD
  expiryDate: string; // YYYY-MM-DD
  planFee: number;
  paidAmount: number;
  pendingAmount: number;
  status: MembershipStatus;
  createdAt: string;
  createdBy: string;
  frozenAt?: string;
  frozenDaysAccumulated?: number;
  notes?: string;
}

export interface WorkoutLog {
  id: string;
  memberId: string;
  date: string; // YYYY-MM-DD
  dayKey: DayOfWeekKey;
  muscleGroup: string;
  completed: boolean;
  notes?: string;
}

export interface BodyMetricLog {
  id: string;
  memberId: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  heightCm: number;
  notes?: string;
}

export interface MemberProfile {
  id: string; // e.g., FF-1001
  fullName: string;
  phone: string;
  passwordHash: string;
  dateOfBirth: string; // YYYY-MM-DD
  gender?: 'male' | 'female' | 'other';
  emergencyContact?: string;
  address?: string;
  heightCm?: number;
  weightKg?: number;
  fitnessGoal?: string;
  profileCompleted: boolean;
  mustChangePassword?: boolean;
  registrationDate: string; // YYYY-MM-DD
  currentPlan: PlanDuration;
  currentExpiryDate: string; // YYYY-MM-DD
  status: MembershipStatus;
  pendingFees: number;
  advanceCredit: number;
  referredByMemberId?: string;
  referralCode: string;
  assignedTrainer?: string;
  selectedSplit: WorkoutSplitId;
  customSplit?: Record<DayOfWeekKey, string>;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalRecord {
  id: string;
  memberId: string;
  exerciseName: string;
  muscleGroup: string;
  weightKg: number;
  reps: number;
  estimated1RM: number;
  date: string; // YYYY-MM-DD
  notes?: string;
}

export interface AttendanceRecord {
  id: string;
  memberId: string;
  date: string; // YYYY-MM-DD
  checkInTime: string; // ISO timestamp
  hourOfDay: number; // 0-23
  method: 'qr' | 'desk_manual';
  verified: boolean;
}

export interface PaymentRecord {
  id: string;
  receiptNumber: string;
  memberId: string;
  memberName: string;
  membershipRecordId?: string;
  amount: number;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  kind: PaymentKind;
  notes?: string;
  createdAt: string;
  createdBy: string;
  createdByName: string;
  reversed?: boolean;
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
  reversesPaymentId?: string;
}

export interface ExpenseRecord {
  id: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  date: string; // YYYY-MM-DD
  method: PaymentMethod;
  notes?: string;
  createdAt: string;
  createdBy: string;
  createdByName: string;
  reversed?: boolean;
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
}

export interface GymHoliday {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  reason: string;
  kind?: 'public' | 'festival' | 'gym';
  createdBy: string;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  message: string;
  category: 'notice' | 'holiday' | 'maintenance' | 'event';
  publishDate: string; // YYYY-MM-DD
  createdBy: string;
  createdAt: string;
}

export interface GymTask {
  id: string;
  title: string;
  category: ExpenseCategory | 'maintenance' | 'reminder';
  dueDate: string; // YYYY-MM-DD
  amount?: number;
  status: 'pending' | 'in_progress' | 'completed';
  notes?: string;
  reminderEnabled: boolean;
  createdBy: string;
  createdAt: string;
  completedAt?: string;
}

export interface Enquiry {
  id: string;
  fullName: string;
  phone: string;
  interestPlan: PlanDuration;
  source: 'walk_in' | 'referral' | 'instagram' | 'google' | 'other';
  referredByMemberId?: string;
  followUpDate: string;
  status: 'new' | 'contacted' | 'trial' | 'converted' | 'lost';
  notes?: string;
  convertedMemberId?: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entityType: 'member' | 'membership' | 'payment' | 'expense' | 'holiday' | 'announcement' | 'settings' | 'backup';
  entityId: string;
  entityLabel: string;
  previousValue: string;
  newValue: string;
  timestamp: string;
}

export interface GymSettings {
  gymName: string;
  currencySymbol: string;
  maxCapacityPerHour: number;
  staticFallbackQrCode: string;
  adminPermissions: AdminPermissions;
  plans: GymPlanConfig[];
}

export interface GymDatabaseState {
  version: number;
  settings: GymSettings;
  staff: StaffAccount[];
  members: MemberProfile[];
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
  personalRecords?: PersonalRecord[];
  auditLogs: AuditLogEntry[];
}

export interface SessionUser {
  id: string;
  name: string;
  phone: string;
  role: UserRole;
}

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalVisits: number;
  visitsThisMonth: number;
  visitsThisYear: number;
  lastVisitDate: string | null;
  consistencyPct: number;
  badges: string[];
  missedOpenDays: number;
}

export interface LeaderboardEntry {
  rank: number;
  memberId: string;
  fullName: string;
  initials: string;
  currentStreak: number;
  longestStreak: number;
  totalVisits: number;
  consistencyPct: number;
  badges: string[];
  plan: PlanDuration;
}

export interface AutomatedReminder {
  id: string;
  type: 'expiring_soon' | 'expired' | 'pending_fee' | 'missed_7d' | 'missed_14d' | 'task_due';
  severity: 'info' | 'warning' | 'urgent';
  title: string;
  description: string;
  targetName: string;
  targetPhone?: string;
  memberId?: string;
  whatsappUrl?: string;
  dueDate?: string;
}

export interface ExerciseItem {
  id: string;
  name: string;
  muscleGroup: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  setsReps: string;
  instructions: string;
  videoUrl: string;
}
