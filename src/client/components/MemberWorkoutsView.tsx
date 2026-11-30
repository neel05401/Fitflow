import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Dumbbell,
  ExternalLink,
  Plus,
  Scale,
  Search,
  SlidersHorizontal,
  Trophy,
} from 'lucide-react';
import {
  apiRequest,
  isStaffState,
  type AppStatePayload,
  type ClientMember,
} from '../api';
import {
  calculateEstimated1RM,
  DAY_KEYS,
  DAY_LABELS,
  DETAILED_EXERCISE_LIBRARY,
  getDayOfWeekKey,
  MUSCLE_GROUP_CATALOG,
  PRESET_WORKOUT_SPLITS,
  resolveSplitFocusToMuscles,
  type MuscleGroupKey,
} from '../../shared/gymLogic';
import type { DayOfWeekKey, WorkoutSplitId } from '../../shared/types';
import { SimpleLineChart } from './Charts';

interface MemberWorkoutsViewProps {
  state: AppStatePayload;
  token: string;
  onRefresh: () => Promise<void>;
  initialMuscleGroup?: MuscleGroupKey | null;
  focusTriggerNonce?: number;
}

const DEFAULT_CUSTOM_SPLIT: Record<DayOfWeekKey, string> = {
  monday: 'Back',
  tuesday: 'Chest',
  wednesday: 'Biceps and Triceps',
  thursday: 'Shoulders',
  friday: 'Legs',
  saturday: 'Cardio, Abs and Forearms',
  sunday: 'Rest',
};

export const MemberWorkoutsView: React.FC<MemberWorkoutsViewProps> = ({
  state,
  token,
  onRefresh,
  initialMuscleGroup = null,
  focusTriggerNonce = 0,
}) => {
  const isStaff = isStaffState(state);
  const { todayISO } = state;

  // In staff/owner mode, allow coaching preview / editing for any member or standalone floor preset
  const [staffMemberId, setStaffMemberId] = useState<string>(() =>
    isStaff && state.members.length > 0 ? state.members[0].id : ''
  );

  const activeMember: ClientMember | null = useMemo(() => {
    if (!isStaff) return state.me;
    return state.members.find((m) => m.id === staffMemberId) ?? state.members[0] ?? null;
  }, [isStaff, state, staffMemberId]);

  const activeWorkoutLogs = useMemo(() => {
    if (!isStaff) return state.myWorkoutLogs;
    if (!activeMember) return [];
    return state.workoutLogs.filter((w) => w.memberId === activeMember.id);
  }, [isStaff, state, activeMember]);

  const activeBodyMetrics = useMemo(() => {
    if (!isStaff) return state.myBodyMetrics;
    if (!activeMember) return [];
    return state.bodyMetrics.filter((b) => b.memberId === activeMember.id);
  }, [isStaff, state, activeMember]);

  const activePersonalRecords = useMemo(() => {
    if (!isStaff) return state.myPersonalRecords ?? [];
    if (!activeMember) return [];
    return (state.personalRecords ?? []).filter((pr) => pr.memberId === activeMember.id);
  }, [isStaff, state, activeMember]);

  const [selectedSplit, setSelectedSplit] = useState<WorkoutSplitId>(
    activeMember?.selectedSplit || 'split_1'
  );
  const [customSplit, setCustomSplit] = useState<Record<DayOfWeekKey, string>>(
    activeMember?.customSplit ?? DEFAULT_CUSTOM_SPLIT
  );
  const [savingSplit, setSavingSplit] = useState(false);
  const [splitMsg, setSplitMsg] = useState<string | null>(null);

  useEffect(() => {
    if (activeMember) {
      setSelectedSplit(activeMember.selectedSplit || 'split_1');
      setCustomSplit(activeMember.customSplit ?? DEFAULT_CUSTOM_SPLIT);
    }
  }, [activeMember?.id, activeMember?.selectedSplit]);

  // Exercise Library filters
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroupKey | 'all'>(
    initialMuscleGroup ?? 'all'
  );
  const [subPartFilter, setSubPartFilter] = useState<string>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');
  const [exerciseSearch, setExerciseSearch] = useState('');
  const libraryRef = useRef<HTMLElement | null>(null);

  // Sync when navigated from Dashboard Today's Workout ("Back Day", etc.)
  useEffect(() => {
    if (initialMuscleGroup) {
      setMuscleFilter(initialMuscleGroup);
      setSubPartFilter('all');
    }
  }, [initialMuscleGroup, focusTriggerNonce]);

  // Body Metric Form (member self-logging)
  const [weightInput, setWeightInput] = useState(
    !isStaff && state.me.weightKg ? String(state.me.weightKg) : ''
  );
  const [heightInput, setHeightInput] = useState(
    !isStaff && state.me.heightCm ? String(state.me.heightCm) : ''
  );
  const [savingMetric, setSavingMetric] = useState(false);
  const [metricMsg, setMetricMsg] = useState<string | null>(null);
  const [metricError, setMetricError] = useState<string | null>(null);

  // Personal Records (PR / 1RM) Form
  const [prExercise, setPrExercise] = useState('Barbell Bench Press');
  const [prMuscle, setPrMuscle] = useState('Chest');
  const [prWeight, setPrWeight] = useState('');
  const [prReps, setPrReps] = useState('5');
  const [savingPr, setSavingPr] = useState(false);
  const [prMsg, setPrMsg] = useState<string | null>(null);
  const [prError, setPrError] = useState<string | null>(null);

  const activeDaysMap = useMemo(() => {
    if (selectedSplit === 'custom') return customSplit;
    return PRESET_WORKOUT_SPLITS[selectedSplit].days;
  }, [selectedSplit, customSplit]);

  const todayKey = getDayOfWeekKey(todayISO);
  const completedDatesByDay = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const log of activeWorkoutLogs) {
      if (log.completed) {
        map.set(log.dayKey, true);
      }
    }
    return map;
  }, [activeWorkoutLogs]);

  const todayCompleted = activeWorkoutLogs.some((l) => l.date === todayISO && l.completed);

  const handleSaveSplit = async (nextSplit: WorkoutSplitId, nextCustom = customSplit) => {
    setSelectedSplit(nextSplit);
    if (!activeMember) return;
    setSavingSplit(true);
    setSplitMsg(null);
    try {
      await apiRequest(`/api/members/${activeMember.id}`, {
        method: 'PATCH',
        token,
        body: {
          selectedSplit: nextSplit,
          customSplit: nextSplit === 'custom' ? nextCustom : undefined,
        },
      });
      await onRefresh();
      setSplitMsg(
        isStaff
          ? `Assigned split to ${activeMember.fullName}.`
          : 'Workout split updated.'
      );
    } finally {
      setSavingSplit(false);
    }
  };

  const handleToggleDayWorkout = async (dayKey: DayOfWeekKey, muscleGroup: string) => {
    if (isStaff) return;
    const isToday = dayKey === todayKey;
    const currentlyDone = isToday ? todayCompleted : Boolean(completedDatesByDay.get(dayKey));
    await apiRequest('/api/workouts/log', {
      method: 'POST',
      token,
      body: {
        date: todayISO,
        muscleGroup,
        completed: !currentlyDone,
      },
    });
    await onRefresh();
  };

  const handleFocusDayExercises = (focusLabel: string) => {
    if (focusLabel.trim().toLowerCase() === 'rest') return;
    const mapped = resolveSplitFocusToMuscles(focusLabel);
    setMuscleFilter(mapped[0]);
    setSubPartFilter('all');
    libraryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleLogMetric = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isStaff) return;
    setMetricError(null);
    setMetricMsg(null);
    setSavingMetric(true);
    try {
      await apiRequest('/api/metrics/log', {
        method: 'POST',
        token,
        body: {
          weightKg: Number(weightInput),
          heightCm: heightInput ? Number(heightInput) : undefined,
          date: todayISO,
        },
      });
      await onRefresh();
      setMetricMsg('Fitness measurement saved.');
    } catch (err) {
      setMetricError(err instanceof Error ? err.message : 'Unable to save measurement');
    } finally {
      setSavingMetric(false);
    }
  };

  const handleLogPr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMember) return;
    setPrError(null);
    setPrMsg(null);
    setSavingPr(true);
    try {
      const res = await apiRequest<{ ok: boolean; estimated1RM: number }>('/api/prs', {
        method: 'POST',
        token,
        body: {
          memberId: activeMember.id,
          exerciseName: prExercise,
          muscleGroup: prMuscle,
          weightKg: Number(prWeight),
          reps: Number(prReps),
          date: todayISO,
        },
      });
      setPrWeight('');
      await onRefresh();
      setPrMsg(`PR saved! Estimated 1RM: ${res.estimated1RM} kg`);
    } catch (err) {
      setPrError(err instanceof Error ? err.message : 'Unable to save personal record');
    } finally {
      setSavingPr(false);
    }
  };

  const activeCatalog = useMemo(
    () =>
      muscleFilter === 'all'
        ? null
        : MUSCLE_GROUP_CATALOG.find((c) => c.muscleGroup === muscleFilter) ?? null,
    [muscleFilter]
  );

  const filteredExercises = useMemo(() => {
    const q = exerciseSearch.trim().toLowerCase();
    return DETAILED_EXERCISE_LIBRARY.filter((ex) => {
      if (muscleFilter !== 'all' && ex.muscleGroup !== muscleFilter) return false;
      if (subPartFilter !== 'all' && ex.subPart !== subPartFilter) return false;
      if (difficultyFilter !== 'all' && ex.difficulty !== difficultyFilter) return false;
      if (q) {
        const hit =
          ex.name.toLowerCase().includes(q) ||
          ex.subPart.toLowerCase().includes(q) ||
          ex.muscleGroup.toLowerCase().includes(q) ||
          ex.instructions.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [muscleFilter, subPartFilter, difficultyFilter, exerciseSearch]);

  // Group filtered exercises by Muscle Group -> Sub-Part for clean structured presentation
  const groupedLibrary = useMemo(() => {
    const catalogs =
      muscleFilter === 'all'
        ? MUSCLE_GROUP_CATALOG
        : MUSCLE_GROUP_CATALOG.filter((c) => c.muscleGroup === muscleFilter);

    return catalogs
      .map((cat) => {
        const subGroups = cat.subParts
          .map((sp) => ({
            subPart: sp,
            items: filteredExercises.filter(
              (ex) => ex.muscleGroup === cat.muscleGroup && ex.subPart === sp
            ),
          }))
          .filter((sg) => sg.items.length > 0);
        const totalCount = subGroups.reduce((s, sg) => s + sg.items.length, 0);
        return {
          ...cat,
          subGroups,
          totalCount,
        };
      })
      .filter((group) => group.totalCount > 0);
  }, [muscleFilter, filteredExercises]);

  const bmi = useMemo(() => {
    if (!activeMember?.weightKg || !activeMember?.heightCm) return null;
    const m = activeMember.heightCm / 100;
    return (activeMember.weightKg / (m * m)).toFixed(1);
  }, [activeMember?.weightKg, activeMember?.heightCm]);

  const weightPoints = activeBodyMetrics.map((m) => ({
    label: m.date,
    value: m.weightKg,
  }));

  const todaysFocusText = activeDaysMap[todayKey] || 'Rest';
  const todaysMappedMuscles = resolveSplitFocusToMuscles(todaysFocusText);

  return (
    <div className="space-y-8">
      {/* Workout Split Planner */}
      <section className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-white">
              Workout Split Planner & Muscle Exercise Guide
            </h1>
            <p className="text-sm text-slate-400">
              Click any training day below to jump straight to its muscle-wise sub-part exercises.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isStaff && state.members.length > 0 && (
              <div className="flex items-center gap-2">
                <label htmlFor="staff-split-member" className="text-xs text-slate-400 whitespace-nowrap">
                  Member Split:
                </label>
                <select
                  id="staff-split-member"
                  value={activeMember?.id ?? ''}
                  onChange={(e) => setStaffMemberId(e.target.value)}
                  className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-1.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                >
                  {state.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({m.id})
                    </option>
                  ))}
                </select>
              </div>
            )}
            {splitMsg && <span className="text-xs font-medium text-emerald-400">{splitMsg}</span>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(Object.keys(PRESET_WORKOUT_SPLITS) as Array<Exclude<WorkoutSplitId, 'custom'>>).map(
            (id) => {
              const preset = PRESET_WORKOUT_SPLITS[id];
              const active = selectedSplit === id;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={savingSplit}
                  onClick={() => void handleSaveSplit(id)}
                  className={`rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-white/8 bg-[#0D1219] hover:border-white/20'
                  }`}
                >
                  <div className="text-sm font-semibold text-white">{preset.name}</div>
                  <div className="mt-1 text-xs text-slate-400 leading-relaxed">{preset.subtitle}</div>
                </button>
              );
            }
          )}

          <button
            type="button"
            disabled={savingSplit}
            onClick={() => void handleSaveSplit('custom')}
            className={`rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
              selectedSplit === 'custom'
                ? 'border-emerald-500/60 bg-emerald-500/10'
                : 'border-white/8 bg-[#0D1219] hover:border-white/20'
            }`}
          >
            <div className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
              Custom Split
            </div>
            <div className="mt-1 text-xs text-slate-400 leading-relaxed">
              Edit each weekday’s target muscle group to fit training goals.
            </div>
          </button>
        </div>

        {/* 7-day schedule */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
          {DAY_KEYS.map((dayKey) => {
            const muscle = activeDaysMap[dayKey] || 'Rest';
            const isToday = dayKey === todayKey;
            const isRest = muscle.trim().toLowerCase() === 'rest';
            const done = isToday
              ? todayCompleted
              : activeWorkoutLogs.some((l) => l.dayKey === dayKey && l.completed);
            const primaryMapped = resolveSplitFocusToMuscles(muscle)[0];
            const isFocusedMuscle = !isRest && muscleFilter === primaryMapped;

            return (
              <div
                key={dayKey}
                className={`flex flex-col justify-between rounded-lg border p-3 transition-colors ${
                  isFocusedMuscle
                    ? 'border-emerald-400/70 bg-emerald-500/10'
                    : isToday
                    ? 'border-emerald-500/40 bg-[#151E29]'
                    : 'border-white/8 bg-[#0D1219]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className={isToday ? 'font-semibold text-emerald-400' : 'text-slate-400'}>
                      {DAY_LABELS[dayKey].slice(0, 3)}
                      {isToday ? ' · Today' : ''}
                    </span>
                  </div>

                  {selectedSplit === 'custom' ? (
                    <input
                      type="text"
                      aria-label={`${DAY_LABELS[dayKey]} muscle group`}
                      value={customSplit[dayKey]}
                      onChange={(e) =>
                        setCustomSplit((prev) => ({ ...prev, [dayKey]: e.target.value }))
                      }
                      className="mt-2 w-full rounded border border-white/10 bg-[#0A0D12] px-2 py-1 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      disabled={isRest}
                      onClick={() => handleFocusDayExercises(muscle)}
                      className={`mt-2 w-full text-left text-sm font-medium leading-snug ${
                        isRest
                          ? 'text-slate-500 cursor-default'
                          : 'text-white hover:text-emerald-300 cursor-pointer flex items-start justify-between gap-1'
                      }`}
                    >
                      <span>{muscle}</span>
                      {!isRest && <ChevronRight className="h-4 w-4 shrink-0 text-emerald-400/70 mt-0.5" />}
                    </button>
                  )}
                </div>

                {!isRest && !isStaff && (
                  <button
                    type="button"
                    onClick={() => void handleToggleDayWorkout(dayKey, muscle)}
                    className={`mt-3 inline-flex min-h-[34px] items-center justify-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      done
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10 border border-white/8'
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {done ? 'Completed' : 'Mark Done'}
                  </button>
                )}

                {!isRest && isStaff && (
                  <button
                    type="button"
                    onClick={() => handleFocusDayExercises(muscle)}
                    className="mt-3 inline-flex min-h-[32px] items-center justify-center rounded-md border border-white/8 bg-white/5 px-2 py-1 text-xs text-slate-300 hover:bg-white/10 cursor-pointer"
                  >
                    View Exercises
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {selectedSplit === 'custom' && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingSplit}
              onClick={() => void handleSaveSplit('custom', customSplit)}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              {savingSplit ? 'Saving...' : 'Save Custom Split'}
            </button>
          </div>
        )}

        {todaysFocusText.trim().toLowerCase() !== 'rest' &&
          todaysMappedMuscles.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-white/8 pt-3 text-xs text-slate-400">
              <span>Today’s {todaysFocusText} targets multiple groups:</span>
              {todaysMappedMuscles.map((mg) => (
                <button
                  key={mg}
                  type="button"
                  onClick={() => {
                    setMuscleFilter(mg);
                    setSubPartFilter('all');
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    muscleFilter === mg
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'bg-white/5 text-slate-200 hover:bg-white/10'
                  }`}
                >
                  {mg}
                </button>
              ))}
            </div>
          )}
      </section>

      {/* Muscle-Wise Sub-Part Exercise Library */}
      <section
        id="exercise-library-section"
        ref={libraryRef}
        className="rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <Dumbbell className="h-5 w-5 text-emerald-400" />
              {muscleFilter === 'all'
                ? `Complete Exercise Library (${filteredExercises.length})`
                : `${muscleFilter} Exercises (${filteredExercises.length})`}
            </h2>
            <p className="text-sm text-slate-400 mt-0.5">
              {activeCatalog
                ? activeCatalog.summary
                : 'Researched exercises organized by target muscle group and anatomical sub-part.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="Search exercises"
                value={exerciseSearch}
                onChange={(e) => setExerciseSearch(e.target.value)}
                placeholder="Search exercise or sub-part..."
                className="rounded-lg border border-white/12 bg-[#0D1219] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by difficulty"
              value={difficultyFilter}
              onChange={(e) => setDifficultyFilter(e.target.value)}
              className="rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="all">All Levels</option>
              <option value="Beginner">Beginner</option>
              <option value="Intermediate">Intermediate</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
        </div>

        {/* Muscle Group Selector Tabs */}
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-lg bg-[#0D1219] p-1.5 border border-white/8"
          role="tablist"
          aria-label="Muscle groups"
        >
          <button
            type="button"
            role="tab"
            aria-selected={muscleFilter === 'all'}
            onClick={() => {
              setMuscleFilter('all');
              setSubPartFilter('all');
            }}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              muscleFilter === 'all'
                ? 'bg-emerald-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            All ({DETAILED_EXERCISE_LIBRARY.length})
          </button>
          {MUSCLE_GROUP_CATALOG.map((cat) => {
            const count = DETAILED_EXERCISE_LIBRARY.filter(
              (ex) => ex.muscleGroup === cat.muscleGroup
            ).length;
            const active = muscleFilter === cat.muscleGroup;
            return (
              <button
                key={cat.muscleGroup}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMuscleFilter(cat.muscleGroup);
                  setSubPartFilter('all');
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                {cat.muscleGroup} ({count})
              </button>
            );
          })}
        </div>

        {/* Sub-Part Filter Row when a specific muscle group is selected */}
        {activeCatalog && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-white/8 pb-4">
            <span className="text-xs text-slate-400 mr-1">Target Sub-Parts:</span>
            <button
              type="button"
              onClick={() => setSubPartFilter('all')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                subPartFilter === 'all'
                  ? 'bg-white/15 text-white'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              All Sub-Parts
            </button>
            {activeCatalog.subParts.map((sp) => {
              const count = DETAILED_EXERCISE_LIBRARY.filter(
                (ex) => ex.muscleGroup === activeCatalog.muscleGroup && ex.subPart === sp
              ).length;
              const active = subPartFilter === sp;
              return (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setSubPartFilter(sp)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-300 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  {sp} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Grouped Sub-Part Exercise Grids */}
        {groupedLibrary.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            No exercises match your current search or difficulty filter.
          </div>
        ) : (
          <div className="space-y-8">
            {groupedLibrary.map((group) => (
              <div key={group.muscleGroup} className="space-y-5">
                {muscleFilter === 'all' && (
                  <div className="border-b border-white/10 pb-2 flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-display text-lg font-bold text-white">
                      {group.muscleGroup}
                    </h3>
                    <span className="font-mono text-xs text-emerald-400">
                      {group.totalCount} exercises · {group.subGroups.length} sub-parts
                    </span>
                  </div>
                )}

                {group.subGroups.map((sg) => (
                  <div key={`${group.muscleGroup}-${sg.subPart}`} className="space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <h4 className="font-display text-sm font-semibold text-emerald-400">
                        {sg.subPart}
                      </h4>
                      <span className="font-mono text-xs text-slate-400 tabular-nums">
                        {sg.items.length} {sg.items.length === 1 ? 'exercise' : 'exercises'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {sg.items.map((ex) => (
                        <div
                          key={ex.id}
                          className="rounded-lg border border-white/8 bg-[#0D1219] p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <h5 className="font-display text-base font-semibold text-white">
                                {ex.name}
                              </h5>
                              <span className="font-mono text-xs text-emerald-400 whitespace-nowrap shrink-0">
                                {ex.setsReps}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                              <span>{ex.subPart}</span>
                              <span aria-hidden="true">·</span>
                              <span>{ex.difficulty}</span>
                            </div>
                            <p className="text-xs text-slate-300 leading-relaxed pt-1">
                              {ex.instructions}
                            </p>
                          </div>

                          <div className="flex justify-end">
                            <a
                              href={ex.videoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300"
                            >
                              Form Reference Video
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Fitness Progress & Weight Chart */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {!isStaff ? (
          <form
            onSubmit={handleLogMetric}
            className="lg:col-span-4 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Fitness Progress</h2>
                <p className="text-xs text-slate-400">Optional body weight & height log</p>
              </div>
              <Scale className="h-5 w-5 text-emerald-400" />
            </div>

            {metricError && (
              <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {metricError}
              </div>
            )}
            {metricMsg && (
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {metricMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="prog-weight" className="block text-xs text-slate-300">
                  Weight (kg)
                </label>
                <input
                  id="prog-weight"
                  type="number"
                  step="0.1"
                  min={25}
                  max={300}
                  required
                  value={weightInput}
                  onChange={(e) => setWeightInput(e.target.value)}
                  placeholder="74.5"
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="prog-height" className="block text-xs text-slate-300">
                  Height (cm)
                </label>
                <input
                  id="prog-height"
                  type="number"
                  step="0.5"
                  min={80}
                  max={260}
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                  placeholder="176"
                  className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-white/8 pt-3 text-xs text-slate-400">
              <span>Current BMI</span>
              <span className="font-mono text-sm font-semibold text-white">{bmi ?? '—'}</span>
            </div>

            <button
              type="submit"
              disabled={savingMetric}
              className="w-full min-h-[42px] rounded-lg bg-emerald-500 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
            >
              {savingMetric ? 'Logging...' : 'Log Measurement'}
            </button>
          </form>
        ) : (
          <div className="lg:col-span-4 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-white">Member Fitness Stats</h2>
                <p className="text-xs text-slate-400">
                  {activeMember ? `${activeMember.fullName} · ${activeMember.id}` : 'No member selected'}
                </p>
              </div>
              <Scale className="h-5 w-5 text-emerald-400" />
            </div>

            {activeMember && (
              <div className="space-y-3 border-t border-white/8 pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Current Weight</span>
                  <span className="font-mono text-white">
                    {activeMember.weightKg ? `${activeMember.weightKg} kg` : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Height</span>
                  <span className="font-mono text-white">
                    {activeMember.heightCm ? `${activeMember.heightCm} cm` : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">BMI</span>
                  <span className="font-mono text-emerald-400 font-semibold">{bmi ?? '—'}</span>
                </div>
                {activeMember.fitnessGoal && (
                  <div className="border-t border-white/8 pt-2 text-slate-300">
                    Goal: {activeMember.fitnessGoal}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="lg:col-span-8 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-bold text-white">Weight Over Time</h3>
              <p className="text-xs text-slate-400">
                {activeBodyMetrics.length} recorded measurement(s)
              </p>
            </div>
            {activeBodyMetrics.length >= 2 && (
              <div className="font-mono text-xs tabular-nums text-slate-300">
                Change:{' '}
                <span className="text-emerald-400">
                  {(
                    activeBodyMetrics[activeBodyMetrics.length - 1].weightKg -
                    activeBodyMetrics[0].weightKg
                  ).toFixed(1)}{' '}
                  kg
                </span>
              </div>
            )}
          </div>
          <SimpleLineChart
            points={weightPoints}
            unit=" kg"
            emptyText={
              isStaff
                ? 'No weight measurements logged for this member yet.'
                : 'Log your weight on the left to start tracking progress.'
            }
          />
        </div>
      </section>

      {/* Strength Personal Records (PR / 1RM Tracker) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleLogPr}
          className="lg:col-span-5 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-400" />
                Log Personal Record (PR)
              </h2>
              <p className="text-xs text-slate-400">
                Track lift progression & auto-calculate Epley Estimated 1RM
              </p>
            </div>
          </div>

          {prError && (
            <div className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {prError}
            </div>
          )}
          {prMsg && (
            <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              {prMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="pr-ex" className="block text-xs text-slate-300">
                Exercise
              </label>
              <input
                id="pr-ex"
                type="text"
                required
                value={prExercise}
                onChange={(e) => setPrExercise(e.target.value)}
                placeholder="e.g. Barbell Squat"
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="pr-muscle" className="block text-xs text-slate-300">
                Muscle Group
              </label>
              <select
                id="pr-muscle"
                value={prMuscle}
                onChange={(e) => setPrMuscle(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              >
                {MUSCLE_GROUP_CATALOG.map((c) => (
                  <option key={c.muscleGroup} value={c.muscleGroup}>
                    {c.muscleGroup}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="pr-weight" className="block text-xs text-slate-300">
                Weight (kg)
              </label>
              <input
                id="pr-weight"
                type="number"
                step="0.5"
                min={1}
                required
                value={prWeight}
                onChange={(e) => setPrWeight(e.target.value)}
                placeholder="85"
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="pr-reps" className="block text-xs text-slate-300">
                Reps
              </label>
              <input
                id="pr-reps"
                type="number"
                min={1}
                max={50}
                required
                value={prReps}
                onChange={(e) => setPrReps(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#0D1219] px-3 py-2 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          {Number(prWeight) > 0 && Number(prReps) >= 1 && (
            <div className="flex items-center justify-between border-t border-white/8 pt-3 text-xs text-slate-400">
              <span>Projected Estimated 1RM</span>
              <span className="font-mono text-sm font-bold text-amber-300">
                {calculateEstimated1RM(Number(prWeight), Number(prReps))} kg
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={savingPr || !activeMember}
            className="inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-500 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {savingPr ? 'Saving PR...' : 'Save Personal Record'}
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-white/8 bg-[#121720] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                Recorded Strength PRs ({activePersonalRecords.length})
              </h3>
              <p className="text-xs text-slate-400">
                {activeMember ? `${activeMember.fullName}'s personal best lifts` : 'Select a member'}
              </p>
            </div>
          </div>

          {activePersonalRecords.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">
              No personal records logged yet. Log your first lift to track 1RM progress.
            </p>
          ) : (
            <div className="divide-y divide-white/8 max-h-64 overflow-y-auto">
              {activePersonalRecords.map((pr) => (
                <div
                  key={pr.id}
                  className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {pr.exerciseName}
                    </div>
                    <div className="text-xs text-slate-400">
                      {pr.muscleGroup} · <span className="font-mono">{pr.date}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                      {pr.weightKg} kg × {pr.reps}
                    </div>
                    <div className="font-mono text-[11px] text-amber-300 tabular-nums">
                      Est. 1RM: {pr.estimated1RM} kg
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
