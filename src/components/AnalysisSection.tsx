import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertOctagon,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Fingerprint,
  Info,
  Minus,
  Plus,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react';
import {
  INTERVENTION_OPTIONS,
  SENSOR_KEYS,
  SENSOR_METADATA,
  type AppMode,
  type InterventionActionType,
  type SensorKey,
  type SensorReading,
  type ThresholdConfig,
} from '../types/sensor';
import { formatDateTime, formatTime } from '../utils/evaluation';
import {
  formatDuration,
  type AnalyticsSummary,
  type InterventionVerdict,
  type PollutionEpisode,
} from '../utils/eventAnalytics';
import type { LogInterventionInput } from '../hooks/useEcoSenseData';

interface AnalysisSectionProps {
  mode: AppMode;
  history: SensorReading[];
  thresholds: ThresholdConfig;
  analytics: AnalyticsSummary;
  onLogIntervention: (input: LogInterventionInput) => void;
  onDeleteIntervention: (id: string) => void;
  onResetDemoData: () => void;
  onClearDemoValues: () => void;
  onSwitchToDemo: () => void;
}

function OutcomeLabel({ verdict, label }: { verdict: InterventionVerdict; label: string }) {
  if (verdict === 'decreased') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <ArrowDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (verdict === 'slight_decrease') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 whitespace-nowrap">
        <ArrowDownRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (verdict === 'increased') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
        <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (verdict === 'similar') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300 whitespace-nowrap">
        <Minus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 whitespace-nowrap">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

interface TimelineTooltipProps {
  active?: boolean;
  payload?: Array<{
    value?: number | null;
    payload?: {
      fullTime?: string;
      temperature?: number | null;
      humidity?: number | null;
      noise?: number | null;
    };
  }>;
}

function TimelineTooltip({ active, payload }: TimelineTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  const gasVal = payload[0]?.value;
  return (
    <div className="rounded-lg border border-slate-600/60 bg-[#081529] px-3 py-2 text-xs shadow-lg">
      <p className="font-mono text-[11px] text-slate-400 tabular-nums">{point?.fullTime ?? ''}</p>
      <div className="mt-1 space-y-0.5 font-mono tabular-nums">
        <p className="font-semibold text-cyan-300">
          Gas (MQ-135 raw): {gasVal !== null && gasVal !== undefined ? Math.round(gasVal) : '—'}
        </p>
        <p className="text-slate-300">
          Temp:{' '}
          {point?.temperature !== null && point?.temperature !== undefined
            ? `${point.temperature.toFixed(1)} °C`
            : '—'}
          {' · '}
          Hum:{' '}
          {point?.humidity !== null && point?.humidity !== undefined
            ? `${Math.round(point.humidity)}%`
            : '—'}
        </p>
      </div>
    </div>
  );
}

export function AnalysisSection({
  mode,
  history,
  thresholds,
  analytics,
  onLogIntervention,
  onDeleteIntervention,
  onResetDemoData,
  onClearDemoValues,
  onSwitchToDemo,
}: AnalysisSectionProps) {
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);
  const [selectedGradualId, setSelectedGradualId] = useState<string | null>(null);
  const [actionType, setActionType] = useState<InterventionActionType>('opened_windows');
  const [targetSensor, setTargetSensor] = useState<SensorKey>('gas');
  const [linkedEventId, setLinkedEventId] = useState<string>('');
  const [customLabel, setCustomLabel] = useState('');
  const [notes, setNotes] = useState('');
  const [timingChoice, setTimingChoice] = useState<'now' | 'peak' | 'minus2m'>('now');
  const [formMessage, setFormMessage] = useState<string | null>(null);

  const selectedEpisode: PollutionEpisode | null = useMemo(() => {
    if (analytics.episodes.length === 0) return null;
    if (selectedEpisodeId) {
      const found = analytics.episodes.find((ep) => ep.id === selectedEpisodeId);
      if (found) return found;
    }
    return analytics.episodes[0];
  }, [analytics.episodes, selectedEpisodeId]);

  const selectedGradual = useMemo(() => {
    if (analytics.gradualTrends.length === 0) return null;
    if (selectedGradualId) {
      const found = analytics.gradualTrends.find((g) => g.id === selectedGradualId);
      if (found) return found;
    }
    return analytics.gradualTrends[0];
  }, [analytics.gradualTrends, selectedGradualId]);

  const timelineData = useMemo(
    () =>
      history.slice(-60).map((item) => ({
        id: item.id,
        iso: item.timestamp,
        time: formatTime(item.timestamp),
        fullTime: formatDateTime(item.timestamp),
        gas: item.gas,
        temperature: item.temperature,
        humidity: item.humidity,
        noise: item.noise,
      })),
    [history]
  );

  const interventionMarkers = useMemo(() => {
    if (timelineData.length === 0) return [];
    return analytics.interventions.map((item) => {
      const targetMs = new Date(item.intervention.timestamp).getTime();
      let nearest = timelineData[0];
      let bestDiff = Math.abs(new Date(nearest.iso).getTime() - targetMs);
      for (const pt of timelineData) {
        const diff = Math.abs(new Date(pt.iso).getTime() - targetMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          nearest = pt;
        }
      }
      return {
        id: item.intervention.id,
        timeLabel: nearest.time,
        label: item.intervention.label,
        verdict: item.verdict,
      };
    });
  }, [analytics.interventions, timelineData]);

  const gasDomainMax = useMemo(() => {
    const vals = timelineData.map((d) => d.gas).filter((v): v is number => v !== null);
    const maxVal = vals.length > 0 ? Math.max(...vals) : 600;
    return Math.ceil(Math.max(maxVal * 1.12, thresholds.gas.warning * 1.08));
  }, [timelineData, thresholds.gas.warning]);

  const handleActionTypeChange = (nextType: InterventionActionType) => {
    setActionType(nextType);
    const opt = INTERVENTION_OPTIONS.find((o) => o.id === nextType);
    if (opt) setTargetSensor(opt.defaultSensor);
  };

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenEpisode =
      (linkedEventId
        ? analytics.episodes.find((ep) => ep.eventId === linkedEventId)
        : null) ?? selectedEpisode;

    let timestampIso = new Date().toISOString();
    if (timingChoice === 'peak' && chosenEpisode) {
      timestampIso = chosenEpisode.peakTime;
    } else if (timingChoice === 'minus2m') {
      timestampIso = new Date(Date.now() - 2 * 60_000).toISOString();
    } else if (history.length > 0) {
      const latestMs = new Date(history[history.length - 1].timestamp).getTime();
      if (Math.abs(Date.now() - latestMs) < 30_000) {
        timestampIso = new Date(Math.min(Date.now(), latestMs)).toISOString();
      }
    }

    onLogIntervention({
      actionType,
      customLabel,
      targetSensor,
      timestampIso,
      notes,
      eventId: linkedEventId || chosenEpisode?.eventId || undefined,
    });
    setCustomLabel('');
    setNotes('');
    setFormMessage('Intervention recorded. Tracking observed readings before and after.');
    window.setTimeout(() => setFormMessage(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-50">Pollution Event Analytics</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Tracks unique <span className="font-mono text-xs text-cyan-300">ECO-EVT</span> IDs,
            sudden spikes, gradual trends, descriptive event fingerprints, duration and recovery,
            and observed changes after logged actions in{' '}
            <span className="text-slate-200 font-medium">
              {mode === 'demo' ? 'Demo Mode (sample data)' : 'Live Mode (ESP32 hardware)'}
            </span>
            .
          </p>
        </div>
        {mode === 'demo' && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onResetDemoData}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-600/80 bg-[#071120] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors w-fit whitespace-nowrap"
            >
              <span>Replay sample timeline</span>
            </button>
            <button
              type="button"
              onClick={onClearDemoValues}
              disabled={history.length === 0}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700/70 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear demo values</span>
            </button>
          </div>
        )}
      </section>

      {history.length < 2 ? (
        <div className="rounded-xl border border-dashed border-slate-600/60 bg-[#0d1d35] px-6 py-12 text-center">
          <h3 className="text-base font-semibold text-slate-100">
            Not enough {mode === 'live' ? 'live hardware' : 'sample'} readings for event analytics
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-400 leading-relaxed">
            Spike detection, gradual trend analysis, event IDs, fingerprints, and recovery metrics
            require a sequence of historical sensor readings. Sample data is never mixed into Live Mode.
          </p>
          {mode === 'live' ? (
            <button
              type="button"
              onClick={onSwitchToDemo}
              className="mt-5 inline-flex items-center rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-cyan-400 transition-colors"
            >
              Explore in Demo Mode
            </button>
          ) : (
            <button
              type="button"
              onClick={onResetDemoData}
              className="mt-5 inline-flex items-center rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-cyan-400 transition-colors"
            >
              Load sample timeline
            </button>
          )}
        </div>
      ) : (
        <>
          {/* 6 Required Analytics Summary Cards */}
          <section
            aria-label="Pollution event summary metrics"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
          >
            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Total Events</span>
                <Activity className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-50 tabular-nums">
                {analytics.totalEvents}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Sudden Spikes</span>
                <Zap className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-amber-300 tabular-nums">
                {analytics.spikeEventsCount}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Gradual Rises</span>
                <TrendingUp className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-sky-300 tabular-nums">
                {analytics.gradualEventsCount}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Active Events</span>
                <AlertOctagon className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-rose-300 tabular-nums">
                {analytics.activeEventsCount}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Recovered</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-emerald-300 tabular-nums">
                {analytics.recoveredCount}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Avg Duration</span>
                <Clock className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-50 tabular-nums">
                {formatDuration(analytics.avgDurationSeconds)}
              </p>
            </div>
          </section>

          {/* Gas Timeline & Intervention Markers */}
          <section
            aria-label="MQ-135 gas timeline and intervention markers"
            className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5"
          >
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  MQ-135 Timeline & Intervention Markers
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Raw relative sensor readings (not certified AQI or gas concentrations) with prototype thresholds and logged actions.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400 tabular-nums">
                <span className="text-amber-400">--- Attention {thresholds.gas.attention}</span>
                <span className="text-rose-400">--- High {thresholds.gas.warning}</span>
                <span className="text-emerald-400">| Action logged</span>
              </div>
            </div>

            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelineData} margin={{ top: 14, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="analysis-gas-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#22d3ee" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#1e3b66" strokeDasharray="3 3" strokeOpacity={0.45} />
                  <XAxis
                    dataKey="time"
                    tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e3b66' }}
                    minTickGap={30}
                  />
                  <YAxis
                    domain={[0, gasDomainMax]}
                    tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    content={<TimelineTooltip />}
                    cursor={{ stroke: '#22d3ee', strokeWidth: 1, strokeDasharray: '3 3' }}
                  />
                  <ReferenceLine
                    y={thresholds.gas.attention}
                    stroke="#f59e0b"
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                  <ReferenceLine
                    y={thresholds.gas.warning}
                    stroke="#ef4444"
                    strokeDasharray="4 4"
                    strokeOpacity={0.75}
                  />
                  {interventionMarkers.map((m) => (
                    <ReferenceLine
                      key={m.id}
                      x={m.timeLabel}
                      stroke={m.verdict === 'decreased' ? '#34d399' : '#22d3ee'}
                      strokeWidth={1.5}
                      strokeDasharray="3 2"
                      label={{
                        value: m.label,
                        position: 'insideTopLeft',
                        fill: '#a7f3d0',
                        fontSize: 10,
                      }}
                    />
                  ))}
                  <Area
                    type="monotone"
                    dataKey="gas"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    fill="url(#analysis-gas-grad)"
                    isAnimationActive={false}
                    connectNulls
                    activeDot={{ r: 4, fill: '#22d3ee', stroke: '#071120', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Event History Table + Event Details / Fingerprint */}
          <section
            aria-label="Event history and fingerprint details"
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            {/* Event History List */}
            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] lg:col-span-5 overflow-hidden flex flex-col">
              <div className="border-b border-slate-700/45 px-5 py-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Event History & Duration
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Each ongoing event retains its unique ID until readings return to normal.
                </p>
              </div>

              {analytics.episodes.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-slate-400">
                  No elevated pollution events detected yet. Readings remain within prototype normal thresholds.
                </div>
              ) : (
                <div className="divide-y divide-slate-700/35 max-h-[470px] overflow-y-auto">
                  {analytics.episodes.map((ep) => {
                    const isSelected = selectedEpisode?.id === ep.id;
                    const pMeta = SENSOR_METADATA[ep.primarySensor];
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => setSelectedEpisodeId(ep.id)}
                        className={`w-full px-5 py-4 text-left transition-colors ${
                          isSelected ? 'bg-cyan-500/10' : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-cyan-300 tabular-nums">
                                {ep.eventId}
                              </span>
                              <span className="text-xs text-slate-500">·</span>
                              <span className="text-xs font-medium text-slate-200">
                                {ep.eventTypeLabel}
                              </span>
                            </div>
                            <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                              Start: {formatDateTime(ep.startTime)}
                            </p>
                            {ep.endTime && (
                              <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                                Recovered: {formatTime(ep.endTime)}
                              </p>
                            )}
                          </div>
                          <span
                            className={`text-xs font-medium whitespace-nowrap ${
                              ep.status === 'active' ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {ep.status === 'active' ? 'Active' : 'Recovered'}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                          <div>
                            <span className="block text-slate-500 font-sans">Initial → Peak</span>
                            <span className="text-slate-200">
                              {ep.initialPrimaryValue ?? '—'} → {ep.peakPrimaryValue ?? '—'}{' '}
                              {pMeta.shortUnit}
                            </span>
                          </div>
                          <div>
                            <span className="block text-slate-500 font-sans">Duration</span>
                            <span className="text-slate-200">
                              {formatDuration(ep.durationSeconds)}
                            </span>
                          </div>
                          <div>
                            <span className="block text-slate-500 font-sans">Recovery</span>
                            <span className="text-slate-200">
                              {ep.status === 'recovered'
                                ? formatDuration(ep.recoveryDurationSeconds)
                                : `${ep.recoveryPercent}% back`}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Event Details & Fingerprint Panel */}
            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 lg:col-span-7 flex flex-col justify-between gap-5">
              {selectedEpisode ? (
                <>
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-700/40 pb-4">
                      <div className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-300">
                          <Fingerprint className="h-4.5 w-4.5" aria-hidden="true" />
                        </span>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-sm font-semibold text-cyan-300 tabular-nums">
                              {selectedEpisode.eventId}
                            </span>
                            <span className="text-slate-500">·</span>
                            <h3 className="text-base font-semibold text-slate-50">
                              {selectedEpisode.fingerprint.name}
                            </h3>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-400">
                            Type:{' '}
                            <span className="text-slate-200">{selectedEpisode.eventTypeLabel}</span>
                            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                            Status:{' '}
                            <span
                              className={
                                selectedEpisode.status === 'active'
                                  ? 'text-rose-300 font-medium'
                                  : 'text-emerald-300 font-medium'
                              }
                            >
                              {selectedEpisode.status === 'active' ? 'Active' : 'Recovered'}
                            </span>
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-medium whitespace-nowrap ${
                          selectedEpisode.peakLevel === 'warning'
                            ? 'text-rose-400'
                            : 'text-amber-400'
                        }`}
                      >
                        {selectedEpisode.peakLevel === 'warning'
                          ? 'Peak: High reading'
                          : 'Peak: Attention'}
                      </span>
                    </div>

                    {/* Explicit Fingerprint Summary Fields */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 rounded-lg border border-slate-700/40 bg-[#09162a] p-4 font-mono text-xs tabular-nums">
                      <div>
                        <span className="block font-sans text-[11px] text-slate-400">
                          Starting value
                        </span>
                        <span className="text-slate-100 font-medium">
                          {selectedEpisode.initialPrimaryValue ?? '—'}{' '}
                          {SENSOR_METADATA[selectedEpisode.primarySensor].shortUnit}
                        </span>
                      </div>
                      <div>
                        <span className="block font-sans text-[11px] text-slate-400">
                          Peak value
                        </span>
                        <span className="text-slate-100 font-medium">
                          {selectedEpisode.peakPrimaryValue ?? '—'}{' '}
                          {SENSOR_METADATA[selectedEpisode.primarySensor].shortUnit}
                          {selectedEpisode.percentIncrease !== null
                            ? ` (+${selectedEpisode.percentIncrease}%)`
                            : ''}
                        </span>
                      </div>
                      <div>
                        <span className="block font-sans text-[11px] text-slate-400">
                          Rate of increase
                        </span>
                        <span className="text-cyan-300 font-medium">
                          {selectedEpisode.rateOfIncreasePerMin !== null
                            ? `+${selectedEpisode.rateOfIncreasePerMin} ${SENSOR_METADATA[selectedEpisode.primarySensor].shortUnit}/min`
                            : '—'}
                        </span>
                      </div>
                      <div>
                        <span className="block font-sans text-[11px] text-slate-400">
                          Event duration
                        </span>
                        <span className="text-slate-100 font-medium">
                          {formatDuration(selectedEpisode.durationSeconds)}
                        </span>
                      </div>
                      <div>
                        <span className="block font-sans text-[11px] text-slate-400">
                          Time to peak
                        </span>
                        <span className="text-slate-100 font-medium">
                          {formatDuration(selectedEpisode.timeToPeakSeconds)}
                        </span>
                      </div>
                      <div>
                        <span className="block font-sans text-[11px] text-slate-400">
                          Recovery pattern
                        </span>
                        <span className="font-sans text-slate-100 font-medium">
                          {selectedEpisode.recoveryPattern}
                        </span>
                      </div>
                    </div>

                    <p className="text-sm text-slate-300 leading-relaxed">
                      {selectedEpisode.explanation}
                    </p>

                    {/* 4-Sensor Relative Shift Profile */}
                    <div className="space-y-2.5 pt-1">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="font-medium text-slate-200">
                          Descriptive multi-sensor shift profile
                        </span>
                        <span className="font-mono text-[11px]">Baseline → Peak</span>
                      </div>

                      {selectedEpisode.fingerprint.signature.map((sig) => (
                        <div key={sig.key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-slate-300">{sig.label}</span>
                            <span className="font-mono text-slate-300 tabular-nums">
                              {sig.baseline ?? '—'} → {sig.peak ?? '—'} {sig.unit}{' '}
                              <span
                                className={
                                  sig.delta !== null && sig.delta > 0
                                    ? 'text-cyan-300'
                                    : 'text-slate-500'
                                }
                              >
                                (
                                {sig.delta !== null && sig.delta > 0
                                  ? `+${sig.delta}`
                                  : sig.delta ?? '—'}
                                )
                              </span>
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                sig.normalizedScore >= 60
                                  ? 'bg-rose-400'
                                  : sig.normalizedScore >= 30
                                  ? 'bg-amber-400'
                                  : 'bg-cyan-400/70'
                              }`}
                              style={{ width: `${Math.max(2, sig.normalizedScore)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-start gap-2 rounded-lg bg-[#09162a] border border-slate-700/40 px-3.5 py-2.5 text-[11px] text-slate-400 leading-relaxed">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
                    <span>
                      This event fingerprint is a descriptive summary of observed sensor changes only. It does not identify specific gases, chemical concentrations, AQI scores, or pollution sources.
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center py-10 text-center text-sm text-slate-400">
                  Select or wait for a detected event to inspect its fingerprint details.
                </div>
              )}
            </div>
          </section>

          {/* Sudden Spikes + Gradual Trend Graph */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Sudden Pollution Spike Detection */}
            <article className="rounded-xl border border-slate-700/45 bg-[#0d1d35] overflow-hidden flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-700/45 px-5 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Sudden Spike Detection
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Records time, previous reading, peak reading, delta, and % change.
                  </p>
                </div>
                <Zap className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
              </div>

              {analytics.spikes.length === 0 ? (
                <p className="px-5 py-10 text-center text-xs text-slate-400">
                  No sudden spikes detected in the stored history.
                </p>
              ) : (
                <div className="divide-y divide-slate-700/35 max-h-80 overflow-y-auto">
                  {analytics.spikes.slice(0, 10).map((sp) => (
                    <div
                      key={sp.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-100 truncate">
                          {sp.sensorLabel} sudden spike
                        </p>
                        <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatTime(sp.startTime)} → {formatTime(sp.peakTime)}
                          {' · '}
                          Prev {sp.baselineValue} → Peak {sp.peakValue} {sp.unit}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <p className="text-xs font-semibold text-amber-300">
                          +{sp.delta} {sp.unit} (+{sp.percentChange}%)
                        </p>
                        <p className="text-[11px] text-slate-400">
                          +{sp.ratePerMinute}/min
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>

            {/* Gradual Pollution Increase Detection WITH Trend Graph */}
            <article className="rounded-xl border border-slate-700/45 bg-[#0d1d35] overflow-hidden flex flex-col">
              <div className="flex items-center justify-between border-b border-slate-700/45 px-5 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Gradual Increase Trend Graph
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Continuous upward drift with linear regression trend overlay.
                  </p>
                </div>
                <TrendingUp className="h-4 w-4 text-sky-400 shrink-0" aria-hidden="true" />
              </div>

              {analytics.gradualTrends.length === 0 ? (
                <p className="px-5 py-10 text-center text-xs text-slate-400">
                  No sustained gradual upward trends meet the configured threshold yet.
                </p>
              ) : (
                <div className="p-5 space-y-4">
                  {analytics.gradualTrends.length > 1 && (
                    <div className="flex flex-wrap gap-1.5">
                      {analytics.gradualTrends.slice(0, 5).map((gr) => (
                        <button
                          key={gr.id}
                          type="button"
                          onClick={() => setSelectedGradualId(gr.id)}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            selectedGradual?.id === gr.id
                              ? 'bg-sky-500/20 text-sky-200'
                              : 'bg-[#09162a] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {gr.sensorLabel} (+{gr.netChange} {gr.unit})
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedGradual && (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-slate-300 tabular-nums">
                          {selectedGradual.startValue} → {selectedGradual.endValue}{' '}
                          {selectedGradual.unit} (+{selectedGradual.percentChange}%)
                        </span>
                        <span className="font-mono text-sky-300 tabular-nums">
                          +{selectedGradual.slopePerMinute}/min · {selectedGradual.consistencyPct}% fit
                          {selectedGradual.isOngoing ? ' · Ongoing' : ''}
                        </span>
                      </div>

                      <div className="h-44 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart
                            data={selectedGradual.series}
                            margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                          >
                            <CartesianGrid
                              stroke="#1e3b66"
                              strokeDasharray="3 3"
                              strokeOpacity={0.45}
                            />
                            <XAxis
                              dataKey="time"
                              tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                              tickLine={false}
                              axisLine={{ stroke: '#1e3b66' }}
                              minTickGap={24}
                            />
                            <YAxis
                              tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                              tickLine={false}
                              axisLine={false}
                            />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: '#081529',
                                border: '1px solid rgba(100,116,139,0.5)',
                                borderRadius: '8px',
                                fontSize: '11px',
                                fontFamily: 'IBM Plex Mono',
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="actual"
                              name="Actual"
                              stroke="#38bdf8"
                              strokeWidth={2}
                              dot={{ r: 2.5, fill: '#38bdf8' }}
                              isAnimationActive={false}
                            />
                            <Line
                              type="linear"
                              dataKey="trend"
                              name="Trend line"
                              stroke="#f59e0b"
                              strokeWidth={1.75}
                              strokeDasharray="5 4"
                              dot={false}
                              isAnimationActive={false}
                            />
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>
                    </>
                  )}
                </div>
              )}
            </article>
          </section>

          {/* Intervention Effectiveness Verification (strictly observational) */}
          <section
            aria-label="Intervention effectiveness verification"
            className="rounded-xl border border-slate-700/45 bg-[#0d1d35] overflow-hidden"
          >
            <div className="border-b border-slate-700/45 p-5">
              <div className="flex flex-col gap-1">
                <h3 className="text-base font-semibold text-slate-50">
                  Intervention Effectiveness Verification
                </h3>
                <p className="text-xs text-slate-400">
                  Record an action taken and inspect the observed sensor readings before and after.
                  Observed drops or rises do not prove that an action caused the change.
                </p>
              </div>

              <form
                onSubmit={handleLogSubmit}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 items-end"
              >
                <label className="space-y-1 text-xs lg:col-span-3">
                  <span className="text-slate-300">Action taken</span>
                  <select
                    value={actionType}
                    onChange={(e) =>
                      handleActionTypeChange(e.target.value as InterventionActionType)
                    }
                    className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#071120] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    {INTERVENTION_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs lg:col-span-2">
                  <span className="text-slate-300">Target sensor</span>
                  <select
                    value={targetSensor}
                    onChange={(e) => setTargetSensor(e.target.value as SensorKey)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#071120] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    {SENSOR_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {SENSOR_METADATA[key].label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs lg:col-span-2">
                  <span className="text-slate-300">Link event ID</span>
                  <select
                    value={linkedEventId}
                    onChange={(e) => setLinkedEventId(e.target.value)}
                    className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#071120] px-2.5 py-2 font-mono text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="">None / General</option>
                    {analytics.episodes.map((ep) => (
                      <option key={ep.eventId} value={ep.eventId}>
                        {ep.eventId}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1 text-xs lg:col-span-3">
                  <span className="text-slate-300">
                    {actionType === 'custom' ? 'Custom description' : 'Timing / note'}
                  </span>
                  <div className="flex gap-2">
                    <select
                      aria-label="Action timestamp"
                      value={timingChoice}
                      onChange={(e) =>
                        setTimingChoice(e.target.value as 'now' | 'peak' | 'minus2m')
                      }
                      className="min-h-[38px] rounded-lg border border-slate-700 bg-[#071120] px-2 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none shrink-0"
                    >
                      <option value="now">Now</option>
                      {selectedEpisode && <option value="peak">At peak</option>}
                      <option value="minus2m">-2m</option>
                    </select>
                    <input
                      type="text"
                      value={actionType === 'custom' ? customLabel : notes}
                      onChange={(e) =>
                        actionType === 'custom'
                          ? setCustomLabel(e.target.value)
                          : setNotes(e.target.value)
                      }
                      placeholder={
                        actionType === 'custom' ? 'Action name' : 'Optional note'
                      }
                      className="min-w-0 flex-1 min-h-[38px] rounded-lg border border-slate-700 bg-[#071120] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                </label>

                <div className="lg:col-span-2">
                  <button
                    type="submit"
                    className="inline-flex w-full min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-[#061325] hover:bg-cyan-400 transition-colors whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Log action</span>
                  </button>
                </div>
              </form>

              {formMessage && <p className="mt-2.5 text-xs text-cyan-300">{formMessage}</p>}
            </div>

            {analytics.interventions.length === 0 ? (
              <p className="px-5 py-10 text-center text-xs text-slate-400">
                No interventions recorded in {mode === 'demo' ? 'Demo Mode' : 'Live Mode'} yet.
                Record an action above to compare readings before and after.
              </p>
            ) : (
              <div className="divide-y divide-slate-700/35">
                {analytics.interventions.map((ev) => {
                  const meta = SENSOR_METADATA[ev.intervention.targetSensor];
                  return (
                    <article key={ev.intervention.id} className="p-5">
                      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-center">
                        <div className="space-y-3 lg:col-span-7">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                            <div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <h4 className="text-sm font-semibold text-slate-100">
                                  {ev.intervention.label}
                                </h4>
                                {ev.intervention.eventId && (
                                  <span className="font-mono text-[11px] text-cyan-300">
                                    · {ev.intervention.eventId}
                                  </span>
                                )}
                                <span className="text-xs text-slate-500">·</span>
                                <span className="text-xs text-slate-400">{meta.label}</span>
                                <span className="text-xs text-slate-500">·</span>
                                <span className="font-mono text-xs text-slate-400 tabular-nums">
                                  {formatDateTime(ev.intervention.timestamp)}
                                </span>
                              </div>
                              {ev.intervention.notes && (
                                <p className="mt-1 text-xs text-slate-400">
                                  {ev.intervention.notes}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <OutcomeLabel verdict={ev.verdict} label={ev.verdictLabel} />
                              <button
                                type="button"
                                onClick={() => onDeleteIntervention(ev.intervention.id)}
                                aria-label={`Remove ${ev.intervention.label}`}
                                className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-300 transition-colors"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          <p className="text-xs text-slate-300 leading-relaxed">{ev.explanation}</p>

                          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-xs tabular-nums">
                            <div>
                              <span className="block font-sans text-[11px] text-slate-500">
                                Before action
                              </span>
                              <span className="text-slate-200">
                                {ev.preBaseline !== null
                                  ? `${ev.preBaseline} ${meta.shortUnit}`
                                  : '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block font-sans text-[11px] text-slate-500">
                                After action
                              </span>
                              <span className="text-slate-200">
                                {ev.postValue !== null
                                  ? `${ev.postValue} ${meta.shortUnit}`
                                  : 'Pending'}
                              </span>
                            </div>
                            <div>
                              <span className="block font-sans text-[11px] text-slate-500">
                                Observed change
                              </span>
                              <span
                                className={
                                  ev.delta !== null && ev.delta < 0
                                    ? 'text-emerald-400'
                                    : ev.delta !== null && ev.delta > 0
                                    ? 'text-rose-400'
                                    : 'text-slate-300'
                                }
                              >
                                {ev.delta !== null && ev.percentChange !== null
                                  ? `${ev.delta > 0 ? '+' : ''}${ev.delta} ${meta.shortUnit} (${ev.percentChange > 0 ? '+' : ''}${ev.percentChange}%)`
                                  : '—'}
                              </span>
                            </div>
                            <div>
                              <span className="block font-sans text-[11px] text-slate-500">
                                Window
                              </span>
                              <span className="text-slate-200">
                                {formatDuration(ev.elapsedSeconds)} ({ev.readingsAfterCount} pts)
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Before vs After Mini Graph */}
                        <div className="lg:col-span-5 rounded-lg border border-slate-700/40 bg-[#09162a] p-3">
                          <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                            <span>Readings around action</span>
                            <span className="font-mono text-[10px]">
                              <span className="text-amber-300">Before</span> →{' '}
                              <span className="text-emerald-300">After</span>
                            </span>
                          </div>
                          {ev.comparisonSeries.length < 2 ? (
                            <p className="py-6 text-center text-[11px] text-slate-500">
                              More readings needed to chart comparison.
                            </p>
                          ) : (
                            <div className="h-28 w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                <LineChart
                                  data={ev.comparisonSeries}
                                  margin={{ top: 6, right: 6, left: -20, bottom: 0 }}
                                >
                                  <CartesianGrid
                                    stroke="#1e3b66"
                                    strokeDasharray="3 3"
                                    strokeOpacity={0.35}
                                  />
                                  <XAxis
                                    dataKey="label"
                                    tick={{
                                      fill: '#94a3b8',
                                      fontSize: 9,
                                      fontFamily: 'IBM Plex Mono',
                                    }}
                                    tickLine={false}
                                    axisLine={{ stroke: '#1e3b66' }}
                                  />
                                  <YAxis
                                    tick={{
                                      fill: '#94a3b8',
                                      fontSize: 9,
                                      fontFamily: 'IBM Plex Mono',
                                    }}
                                    tickLine={false}
                                    axisLine={false}
                                  />
                                  <Tooltip
                                    contentStyle={{
                                      backgroundColor: '#081529',
                                      border: '1px solid rgba(100,116,139,0.5)',
                                      borderRadius: '6px',
                                      fontSize: '11px',
                                      fontFamily: 'IBM Plex Mono',
                                    }}
                                  />
                                  <Line
                                    type="monotone"
                                    dataKey="value"
                                    name={meta.label}
                                    stroke="#22d3ee"
                                    strokeWidth={2}
                                    isAnimationActive={false}
                                    dot={(dotProps) => {
                                      const { cx, cy, payload, index } = dotProps as {
                                        cx?: number;
                                        cy?: number;
                                        payload?: { phase?: string };
                                        index?: number;
                                      };
                                      if (cx === undefined || cy === undefined) return <g key={index} />;
                                      const fill =
                                        payload?.phase === 'before' ? '#fbbf24' : '#34d399';
                                      return (
                                        <circle
                                          key={index}
                                          cx={cx}
                                          cy={cy}
                                          r={3.5}
                                          fill={fill}
                                          stroke="#09162a"
                                          strokeWidth={1.5}
                                        />
                                      );
                                    }}
                                  />
                                </LineChart>
                              </ResponsiveContainer>
                            </div>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
