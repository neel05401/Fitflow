import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  apiRequest,
  canStaff,
  isStaffState,
  type AppStatePayload,
} from '../api';
import type { Announcement, GymHoliday } from '../../shared/types';

interface AnnouncementsHolidaysViewProps {
  state: AppStatePayload;
  token: string;
  onRefresh: () => Promise<void>;
}

const CONTINGENCY_PRESETS: Array<{
  label: string;
  title: string;
  message: string;
  category: Announcement['category'];
}> = [
  {
    label: 'Late Open (+1 Hr)',
    title: 'Contingency: Gym Opens 1 Hour Late Today',
    message:
      'Due to an operational contingency, the gym will open 1 hour later than usual today (7:00 AM instead of 6:00 AM). Evening sessions remain unaffected.',
    category: 'maintenance',
  },
  {
    label: 'Early Close',
    title: 'Schedule Notice: Early Floor Closure Today',
    message:
      'Please wrap up training by 8:30 PM today for urgent floor inspection. Morning hours resume as normal tomorrow.',
    category: 'maintenance',
  },
  {
    label: 'Zone Maintenance',
    title: 'Equipment Maintenance Update',
    message:
      'Cardio zone treadmills #1–#3 are undergoing preventive servicing today. Functional turf and free weights remain fully open.',
    category: 'maintenance',
  },
];

const HOLIDAY_KIND_LABELS: Record<NonNullable<GymHoliday['kind']>, string> = {
  public: 'Public Holiday',
  festival: 'Festival Holiday',
  gym: 'Admin Added Holiday',
};

const ANNOUNCEMENT_CAT_LABELS: Record<Announcement['category'], string> = {
  holiday: 'Holiday Update',
  maintenance: 'Contingency / Maintenance',
  event: 'Gym Event',
  notice: 'General Notice',
};

export const AnnouncementsHolidaysView: React.FC<AnnouncementsHolidaysViewProps> = ({
  state,
  token,
  onRefresh,
}) => {
  const isStaff = isStaffState(state);
  const canManage = isStaff && canStaff(state, 'canManageHolidaysAndAnnouncements');
  const { todayISO, announcements, holidays } = state;

  const [annFilter, setAnnFilter] = useState<'all' | Announcement['category']>('all');
  const [holKindFilter, setHolKindFilter] = useState<'all' | 'public' | 'festival' | 'gym'>('all');

  // Staff creation forms
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annCategory, setAnnCategory] = useState<Announcement['category']>('maintenance');
  const [savingAnn, setSavingAnn] = useState(false);

  const [holDate, setHolDate] = useState(todayISO);
  const [holTitle, setHolTitle] = useState('');
  const [holReason, setHolReason] = useState('');
  const [holKind, setHolKind] = useState<'public' | 'festival' | 'gym'>('gym');
  const [savingHol, setSavingHol] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filteredAnnouncements = useMemo(() => {
    const sorted = [...announcements].sort(
      (a, b) =>
        b.publishDate.localeCompare(a.publishDate) || b.createdAt.localeCompare(a.createdAt)
    );
    if (annFilter === 'all') return sorted;
    return sorted.filter((a) => a.category === annFilter);
  }, [announcements, annFilter]);

  const sortedYearHolidays = useMemo(() => {
    const sorted = [...holidays].sort((a, b) => a.date.localeCompare(b.date));
    if (holKindFilter === 'all') return sorted;
    return sorted.filter((h) => (h.kind ?? 'gym') === holKindFilter);
  }, [holidays, holKindFilter]);

  const upcomingCount = holidays.filter((h) => h.date >= todayISO).length;

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingAnn(true);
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
      setFeedback('Announcement published to all member & staff feeds.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish announcement');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/api/announcements/${id}`, { method: 'DELETE', token });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete announcement');
    }
  };

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSavingHol(true);
    try {
      await apiRequest('/api/holidays', {
        method: 'POST',
        token,
        body: {
          date: holDate,
          title: holTitle,
          reason: holReason,
          kind: holKind,
        },
      });
      setHolTitle('');
      setHolReason('');
      await onRefresh();
      setFeedback('Holiday added and automatically posted to Announcements.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add holiday');
    } finally {
      setSavingHol(false);
    }
  };

  const handleRemoveHoliday = async (id: string) => {
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/api/holidays/${id}`, { method: 'DELETE', token });
      await onRefresh();
      setFeedback('Holiday removed and cancellation notice posted to Announcements.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove holiday');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-white">
            Announcements & Annual Holidays
          </h1>
          <p className="text-sm text-slate-400">
            Live floor contingencies, holiday additions/removals, and the full-year holiday schedule.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 text-xs text-emerald-400">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Streaks never break on Sundays or listed holidays</span>
        </div>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LIST 1: Announcements & Contingencies */}
        <section className="lg:col-span-6 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/8 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Bell className="h-5 w-5 text-emerald-400" />
                Announcements & Contingencies ({filteredAnnouncements.length})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Includes holiday updates, schedule contingencies, and gym floor notices.
              </p>
            </div>
          </div>

          {/* Category Filters */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'maintenance', label: 'Contingencies' },
                { id: 'holiday', label: 'Holiday Updates' },
                { id: 'event', label: 'Events' },
                { id: 'notice', label: 'Notices' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAnnFilter(f.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  annFilter === f.id
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'bg-[#0D1219] text-slate-300 border border-white/8 hover:bg-white/5'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {canManage && (
            <form
              onSubmit={handlePublishAnnouncement}
              className="rounded-lg border border-white/10 bg-[#0D1219] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  Publish Announcement or Contingency
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CONTINGENCY_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setAnnTitle(preset.title);
                        setAnnMessage(preset.message);
                        setAnnCategory(preset.category);
                      }}
                      className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  aria-label="Announcement title"
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Headline (e.g. Gym opens 1 hr late today)"
                  className="sm:col-span-2 rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
                <select
                  aria-label="Announcement category"
                  value={annCategory}
                  onChange={(e) => setAnnCategory(e.target.value as Announcement['category'])}
                  className="rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="maintenance">Contingency / Maintenance</option>
                  <option value="notice">General Notice</option>
                  <option value="event">Event</option>
                  <option value="holiday">Holiday Update</option>
                </select>
              </div>

              <textarea
                required
                rows={2}
                aria-label="Announcement message"
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                placeholder="Write details for members..."
                className="w-full rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />

              <button
                type="submit"
                disabled={savingAnn}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                {savingAnn ? 'Publishing...' : 'Publish Announcement'}
              </button>
            </form>
          )}

          {filteredAnnouncements.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              No announcements in this category yet.
            </p>
          ) : (
            <div className="divide-y divide-white/8">
              {filteredAnnouncements.map((ann) => {
                const isContingency = ann.category === 'maintenance';
                const isHolidayUpdate = ann.category === 'holiday';
                return (
                  <article key={ann.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isContingency && (
                            <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                          )}
                          <h3 className="text-sm font-semibold text-white">{ann.title}</h3>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          <span
                            className={
                              isContingency
                                ? 'text-amber-300 font-medium'
                                : isHolidayUpdate
                                ? 'text-emerald-400 font-medium'
                                : 'text-slate-300'
                            }
                          >
                            {ANNOUNCEMENT_CAT_LABELS[ann.category]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{ann.publishDate}</span>
                          <span aria-hidden="true">·</span>
                          <span>By {ann.createdBy}</span>
                        </div>
                      </div>

                      {canManage && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteAnnouncement(ann.id)}
                          aria-label={`Delete announcement ${ann.title}`}
                          className="rounded p-1.5 text-slate-500 hover:bg-white/5 hover:text-rose-400 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{ann.message}</p>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* LIST 2: Full-Year Holidays List (Public, Festival, Admin Added) */}
        <section className="lg:col-span-6 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/8 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Calendar className="h-5 w-5 text-amber-400" />
                Annual Holidays List ({sortedYearHolidays.length})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Public holidays, festival closures & admin-added gym holidays ({upcomingCount} upcoming).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All Year' },
                { id: 'public', label: 'Public' },
                { id: 'festival', label: 'Festival' },
                { id: 'gym', label: 'Admin Added' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setHolKindFilter(f.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  holKindFilter === f.id
                    ? 'bg-amber-400 text-slate-950 font-semibold'
                    : 'bg-[#0D1219] text-slate-300 border border-white/8 hover:bg-white/5'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {canManage && (
            <form
              onSubmit={handleAddHoliday}
              className="rounded-lg border border-white/10 bg-[#0D1219] p-4 space-y-3"
            >
              <div className="text-xs font-semibold text-white">
                Add Holiday (Auto-posts to Announcements)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="date"
                  required
                  aria-label="Holiday date"
                  value={holDate}
                  onChange={(e) => setHolDate(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
                <select
                  aria-label="Holiday type"
                  value={holKind}
                  onChange={(e) => setHolKind(e.target.value as 'public' | 'festival' | 'gym')}
                  className="rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="gym">Admin / Gym Holiday</option>
                  <option value="festival">Festival Holiday</option>
                  <option value="public">Public Holiday</option>
                </select>
                <input
                  type="text"
                  required
                  aria-label="Holiday title"
                  value={holTitle}
                  onChange={(e) => setHolTitle(e.target.value)}
                  placeholder="Holiday name"
                  className="rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  aria-label="Holiday reason"
                  value={holReason}
                  onChange={(e) => setHolReason(e.target.value)}
                  placeholder="Optional note (e.g. Equipment upgrade / Festival closure)"
                  className="flex-1 rounded-lg border border-white/12 bg-[#0A0D12] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={savingHol}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {savingHol ? 'Adding...' : 'Add Holiday'}
                </button>
              </div>
            </form>
          )}

          {sortedYearHolidays.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              No holidays found for this filter.
            </p>
          ) : (
            <div className="divide-y divide-white/8">
              {sortedYearHolidays.map((h) => {
                const isPast = h.date < todayISO;
                const isToday = h.date === todayISO;
                const kindLabel = HOLIDAY_KIND_LABELS[h.kind ?? 'gym'];
                return (
                  <div
                    key={h.id}
                    className={`py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3 ${
                      isPast ? 'opacity-60' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">{h.title}</span>
                        {isToday && (
                          <span className="text-[11px] font-semibold text-amber-300">Today</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                        <span
                          className={
                            h.kind === 'festival'
                              ? 'text-amber-300'
                              : h.kind === 'public'
                              ? 'text-sky-300'
                              : 'text-emerald-400'
                          }
                        >
                          {kindLabel}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{isPast ? 'Observed' : isToday ? 'Closed Today' : 'Upcoming'}</span>
                      </div>
                      <p className="text-xs text-slate-400">{h.reason}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs text-amber-300 tabular-nums">
                        {h.date}
                      </span>
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => void handleRemoveHoliday(h.id)}
                          aria-label={`Remove holiday ${h.title}`}
                          className="rounded p-1.5 text-slate-500 hover:bg-white/5 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
