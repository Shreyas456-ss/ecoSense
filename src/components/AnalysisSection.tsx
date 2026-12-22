import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Fingerprint,
  Info,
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

function VerdictBadge({ verdict, label }: { verdict: InterventionVerdict; label: string }) {
  if (verdict === 'effective') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (verdict === 'partial') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  if (verdict === 'ineffective') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 whitespace-nowrap">
        <AlertOctagon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 whitespace-nowrap">
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

interface TimelineTooltipProps {
  active?: boolean;
  payload?: Array<{ value?: number | null; payload?: { fullTime?: string; temperature?: number | null; humidity?: number | null; noise?: number | null } }>;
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
          Gas: {gasVal !== null && gasVal !== undefined ? `${Math.round(gasVal)} raw` : '—'}
        </p>
        <p className="text-slate-300">
          Temp: {point?.temperature !== null && point?.temperature !== undefined ? `${point.temperature.toFixed(1)} °C` : '—'}
          {' · '}
          Hum: {point?.humidity !== null && point?.humidity !== undefined ? `${Math.round(point.humidity)}%` : '—'}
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
  const [actionType, setActionType] = useState<InterventionActionType>('opened_windows');
  const [targetSensor, setTargetSensor] = useState<SensorKey>('gas');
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

  // Match each intervention to its nearest visible x-axis label for plotting a vertical reference marker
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
    let timestampIso = new Date().toISOString();
    if (timingChoice === 'peak' && selectedEpisode) {
      timestampIso = selectedEpisode.peakTime;
    } else if (timingChoice === 'minus2m') {
      timestampIso = new Date(Date.now() - 2 * 60_000).toISOString();
    } else if (history.length > 0) {
      // Align "now" with the latest reading time when demo timeline is in sync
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
      eventId: selectedEpisode?.id,
    });
    setCustomLabel('');
    setNotes('');
    setFormMessage('Intervention recorded. Tracking post-action readings.');
    window.setTimeout(() => setFormMessage(null), 2800);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-50">
            Event Intelligence & Recovery Analysis
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Multi-sensor pattern fingerprinting, sudden spike and gradual rise detection, episode
            duration and recovery tracking, and intervention verification for{' '}
            <span className="text-slate-200 font-medium">
              {mode === 'demo' ? 'Demo Mode' : 'Live Mode'}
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
            Not enough {mode === 'live' ? 'live hardware' : 'sample'} readings for event analysis
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-400 leading-relaxed">
            Spike detection, gradual trend analysis, fingerprinting, and recovery metrics require at
            least a sequence of sensor readings. Sample data is never mixed into Live Mode.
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
          {/* 4 Summary Metrics */}
          <section
            aria-label="Event analysis summary"
            className="grid grid-cols-2 gap-4 lg:grid-cols-4"
          >
            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Detected Events</span>
                <Activity className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-50 tabular-nums">
                {analytics.episodes.length}
              </p>
              <p className="text-[11px] text-slate-400">
                {analytics.activeEpisode ? '1 active now' : `${analytics.recoveredCount} recovered`}
              </p>
            </div>

            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Sudden Spikes</span>
                <Zap className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-50 tabular-nums">
                {analytics.spikes.length}
              </p>
              <p className="text-[11px] text-slate-400">Rapid upward jumps</p>
            </div>

            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Gradual Increases</span>
                <TrendingUp className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-50 tabular-nums">
                {analytics.gradualTrends.length}
              </p>
              <p className="text-[11px] text-slate-400">Sustained positive drift</p>
            </div>

            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-4 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Avg Recovery Time</span>
                <Clock className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-50 tabular-nums">
                {formatDuration(analytics.avgRecoverySeconds)}
              </p>
              <p className="text-[11px] text-slate-400">
                Avg duration {formatDuration(analytics.avgDurationSeconds)}
              </p>
            </div>
          </section>

          {/* Gas & Intervention Timeline Chart */}
          <section
            aria-label="MQ-135 gas trend and intervention markers"
            className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5"
          >
            <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Pollution Timeline & Intervention Markers
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  MQ-135 raw readings over time with prototype thresholds and logged actions.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-400 tabular-nums">
                <span className="text-amber-400">--- Warn {thresholds.gas.attention}</span>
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
                      stroke={m.verdict === 'effective' ? '#34d399' : '#22d3ee'}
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

          {/* Features 1 & 4: Pollution Event Fingerprinting + Duration & Recovery */}
          <section
            aria-label="Pollution event fingerprinting and recovery analysis"
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            {/* Left: Episode list with Duration & Recovery */}
            <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] lg:col-span-5 overflow-hidden flex flex-col">
              <div className="border-b border-slate-700/45 px-5 py-4">
                <h3 className="text-sm font-semibold text-slate-100">
                  Event Duration & Recovery
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Select an elevation episode to inspect its sensor fingerprint.
                </p>
              </div>

              {analytics.episodes.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-slate-400">
                  No elevated episodes detected yet. Conditions have stayed within prototype normal thresholds.
                </div>
              ) : (
                <div className="divide-y divide-slate-700/35 max-h-[420px] overflow-y-auto">
                  {analytics.episodes.map((ep) => {
                    const isSelected = selectedEpisode?.id === ep.id;
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        onClick={() => setSelectedEpisodeId(ep.id)}
                        className={`w-full px-5 py-4 text-left transition-colors ${
                          isSelected
                            ? 'bg-cyan-500/10'
                            : 'hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-slate-100">
                              {ep.fingerprint.name}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                              {formatDateTime(ep.startTime)}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-medium whitespace-nowrap ${
                              ep.status === 'active'
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                            }`}
                          >
                            {ep.status === 'active' ? 'Ongoing' : 'Recovered'}
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                          <div>
                            <span className="block text-slate-500 font-sans">Duration</span>
                            <span className="text-slate-200">{formatDuration(ep.durationSeconds)}</span>
                          </div>
                          <div>
                            <span className="block text-slate-500 font-sans">To peak</span>
                            <span className="text-slate-200">{formatDuration(ep.timeToPeakSeconds)}</span>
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

            {/* Right: Selected Episode Multi-Sensor Fingerprint */}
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
                          <h3 className="text-base font-semibold text-slate-50">
                            {selectedEpisode.fingerprint.name}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-400">
                            Confidence: <span className="text-slate-200">{selectedEpisode.fingerprint.confidence}</span>
                            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                            Onset: <span className="text-slate-200 capitalize">{selectedEpisode.onsetType}</span>
                            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                            {selectedEpisode.readingCount} samples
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
                        {selectedEpisode.peakLevel === 'warning' ? 'Peak: High reading' : 'Peak: Attention'}
                      </span>
                    </div>

                    <p className="text-sm text-slate-300 leading-relaxed">
                      {selectedEpisode.fingerprint.summary}
                    </p>

                    {/* 4-Sensor Relative Signature Bars */}
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="font-medium text-slate-200">
                          Multi-sensor upward shift profile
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
                                ({sig.delta !== null && sig.delta > 0 ? `+${sig.delta}` : sig.delta ?? '—'})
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

                    {/* Possible General Triggers */}
                    <div className="space-y-2 border-t border-slate-700/40 pt-4">
                      <h4 className="text-xs font-medium text-slate-200">
                        Possible non-specific causes to check
                      </h4>
                      <ul className="space-y-1 text-xs text-slate-400">
                        {selectedEpisode.fingerprint.possibleTriggers.map((t) => (
                          <li key={t} className="flex items-start gap-2">
                            <span className="text-cyan-400 mt-[1px]" aria-hidden="true">–</span>
                            <span>{t}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 rounded-lg bg-[#09162a] border border-slate-700/40 px-3.5 py-2.5 text-[11px] text-slate-400 leading-relaxed">
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" aria-hidden="true" />
                    <span>
                      Fingerprinting compares relative shifts across DHT11, MQ-135, and KY-038. It is a pattern-based prototype tool and cannot chemically identify specific hazardous gases.
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 items-center justify-center py-10 text-center text-sm text-slate-400">
                  Fingerprint profile will appear here once an elevated episode is detected.
                </div>
              )}
            </div>
          </section>

          {/* Features 2 & 3: Sudden Spike Detection & Gradual Increase Detection */}
          <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Sudden Pollution Spike Detection */}
            <article className="rounded-xl border border-slate-700/45 bg-[#0d1d35] overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-700/45 px-5 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Sudden Spike Detection
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Flags sharp upward jumps within 1–3 consecutive readings.
                  </p>
                </div>
                <Zap className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
              </div>

              {analytics.spikes.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-slate-400">
                  No sudden spikes detected in the stored history.
                </p>
              ) : (
                <div className="divide-y divide-slate-700/35 max-h-72 overflow-y-auto">
                  {analytics.spikes.slice(0, 8).map((sp) => (
                    <div key={sp.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-100 truncate">
                          {sp.sensorLabel} surge
                        </p>
                        <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatTime(sp.startTime)} → {formatTime(sp.peakTime)}
                          {' · '}
                          {sp.baselineValue} → {sp.peakValue} {sp.unit}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <p className="text-xs font-semibold text-amber-300">
                          +{sp.delta} {sp.unit}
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

            {/* Gradual Pollution Increase Detection */}
            <article className="rounded-xl border border-slate-700/45 bg-[#0d1d35] overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-700/45 px-5 py-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Gradual Increase Detection
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Linear trend analysis detecting steady upward drift over time.
                  </p>
                </div>
                <TrendingUp className="h-4 w-4 text-sky-400 shrink-0" aria-hidden="true" />
              </div>

              {analytics.gradualTrends.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-slate-400">
                  No sustained gradual upward trends detected yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-700/35 max-h-72 overflow-y-auto">
                  {analytics.gradualTrends.slice(0, 8).map((gr) => (
                    <div key={gr.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-100 truncate">
                          {gr.sensorLabel} drift
                          {gr.isOngoing && (
                            <span className="ml-2 text-[11px] font-normal text-amber-400">
                              Ongoing
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {formatTime(gr.startTime)} → {formatTime(gr.endTime)}
                          {' · '}
                          {gr.startValue} → {gr.endValue} {gr.unit}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <p className="text-xs font-semibold text-sky-300">
                          +{gr.netChange} {gr.unit}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          +{gr.slopePerMinute}/min · {gr.consistencyPct}% fit
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </article>
          </section>

          {/* Feature 5: Intervention Effectiveness Verification */}
          <section
            aria-label="Intervention effectiveness verification"
            className="rounded-xl border border-slate-700/45 bg-[#0d1d35] overflow-hidden"
          >
            <div className="border-b border-slate-700/45 p-5">
              <h3 className="text-base font-semibold text-slate-50">
                Intervention Effectiveness Verification
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                Log an action taken (such as opening windows or turning on a fan) to compare pre-action baseline readings against post-action outcomes.
              </p>

              {/* Log Action Form */}
              <form
                onSubmit={handleLogSubmit}
                className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12 items-end"
              >
                <label className="space-y-1 text-xs lg:col-span-3">
                  <span className="text-slate-300">Action taken</span>
                  <select
                    value={actionType}
                    onChange={(e) => handleActionTypeChange(e.target.value as InterventionActionType)}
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
                  <span className="text-slate-300">Action time</span>
                  <select
                    value={timingChoice}
                    onChange={(e) => setTimingChoice(e.target.value as 'now' | 'peak' | 'minus2m')}
                    className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#071120] px-2.5 py-2 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="now">Now (latest reading)</option>
                    {selectedEpisode && (
                      <option value="peak">At selected event peak</option>
                    )}
                    <option value="minus2m">2 minutes ago</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs lg:col-span-3">
                  <span className="text-slate-300">
                    {actionType === 'custom' ? 'Custom action name' : 'Note (optional)'}
                  </span>
                  <input
                    type="text"
                    value={actionType === 'custom' ? customLabel : notes}
                    onChange={(e) =>
                      actionType === 'custom'
                        ? setCustomLabel(e.target.value)
                        : setNotes(e.target.value)
                    }
                    placeholder={
                      actionType === 'custom'
                        ? 'e.g. Turned on air purifier'
                        : 'e.g. Opened kitchen window halfway'
                    }
                    className="w-full min-h-[38px] rounded-lg border border-slate-700 bg-[#071120] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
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

              {formMessage && (
                <p className="mt-2.5 text-xs text-cyan-300">{formMessage}</p>
              )}
            </div>

            {/* Evaluated Interventions List */}
            {analytics.interventions.length === 0 ? (
              <p className="px-5 py-10 text-center text-xs text-slate-400">
                No interventions logged in {mode === 'demo' ? 'Demo Mode' : 'Live Mode'} yet. Log an action above to measure whether conditions improve afterward.
              </p>
            ) : (
              <div className="divide-y divide-slate-700/35">
                {analytics.interventions.map((ev) => {
                  const meta = SENSOR_METADATA[ev.intervention.targetSensor];
                  return (
                    <article key={ev.intervention.id} className="p-5 space-y-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <h4 className="text-sm font-semibold text-slate-100">
                              {ev.intervention.label}
                            </h4>
                            <span className="text-xs text-slate-500">·</span>
                            <span className="text-xs text-slate-400">
                              Target: {meta.label}
                            </span>
                            <span className="text-xs text-slate-500">·</span>
                            <span className="font-mono text-xs text-slate-400 tabular-nums">
                              {formatDateTime(ev.intervention.timestamp)}
                            </span>
                          </div>
                          {ev.intervention.notes && (
                            <p className="mt-1 text-xs text-slate-400">{ev.intervention.notes}</p>
                          )}
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <VerdictBadge verdict={ev.verdict} label={ev.verdictLabel} />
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

                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 pt-1 font-mono text-xs tabular-nums">
                        <div>
                          <span className="block font-sans text-[11px] text-slate-500">
                            Pre-action baseline
                          </span>
                          <span className="text-slate-200">
                            {ev.preBaseline !== null ? `${ev.preBaseline} ${meta.shortUnit}` : '—'}
                          </span>
                        </div>
                        <div>
                          <span className="block font-sans text-[11px] text-slate-500">
                            Post-action reading
                          </span>
                          <span className="text-slate-200">
                            {ev.postValue !== null ? `${ev.postValue} ${meta.shortUnit}` : 'Pending'}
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
                            Post-action window
                          </span>
                          <span className="text-slate-200">
                            {formatDuration(ev.elapsedSeconds)} ({ev.readingsAfterCount} readings)
                          </span>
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
