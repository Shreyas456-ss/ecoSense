import {
  ArrowRight,
  Clock,
  Droplets,
  Info,
  Thermometer,
  Volume2,
  Wind,
} from 'lucide-react';
import {
  SENSOR_KEYS,
  SENSOR_METADATA,
  type ActiveTab,
  type AppMode,
  type SensorKey,
  type SensorReading,
  type ThresholdConfig,
} from '../types/sensor';
import {
  evaluateSensorStatus,
  formatSensorValue,
  formatTime,
  getAwarenessSuggestions,
  getOverallStatus,
  getStatusDescription,
} from '../utils/evaluation';
import { formatDuration, type AnalyticsSummary } from '../utils/eventAnalytics';
import { StatusIndicator, getStatusDotBg, getStatusSurfaceClass } from './StatusIndicator';

interface OverviewSectionProps {
  mode: AppMode;
  reading: SensorReading | null;
  thresholds: ThresholdConfig;
  lastUpdated: string | null;
  analytics: AnalyticsSummary;
  onNavigate: (tab: ActiveTab) => void;
}

const SENSOR_ICONS: Record<SensorKey, typeof Thermometer> = {
  temperature: Thermometer,
  humidity: Droplets,
  gas: Wind,
  noise: Volume2,
};

function ThresholdBar({
  sensorKey,
  value,
  thresholds,
}: {
  sensorKey: SensorKey;
  value: number | null;
  thresholds: ThresholdConfig;
}) {
  const meta = SENSOR_METADATA[sensorKey];
  const pair = thresholds[sensorKey];
  const min = meta.minDisplay;
  const max = Math.max(meta.maxDisplay, pair.warning * 1.25);
  const range = Math.max(1, max - min);

  const toPct = (v: number) => Math.max(0, Math.min(100, ((v - min) / range) * 100));
  const attPct = toPct(pair.attention);
  const warnPct = toPct(pair.warning);
  const valPct = value !== null ? toPct(value) : null;
  const status = evaluateSensorStatus(sensorKey, value, thresholds);

  return (
    <div className="space-y-1.5">
      <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="absolute inset-y-0 left-0 bg-emerald-500/35"
          style={{ width: `${attPct}%` }}
        />
        <div
          className="absolute inset-y-0 bg-amber-500/35"
          style={{ left: `${attPct}%`, width: `${Math.max(0, warnPct - attPct)}%` }}
        />
        <div
          className="absolute inset-y-0 right-0 bg-rose-500/35"
          style={{ left: `${warnPct}%` }}
        />
        {valPct !== null && (
          <div
            className={`absolute top-1/2 h-3 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-sm ${getStatusDotBg(status)} transition-all duration-300`}
            style={{ left: `${valPct}%` }}
            aria-hidden="true"
          />
        )}
      </div>
      <div className="flex items-center justify-between font-mono text-[11px] text-slate-400 tabular-nums">
        <span>Warn ≥ {pair.attention}</span>
        <span>High ≥ {pair.warning}</span>
      </div>
    </div>
  );
}

export function OverviewSection({
  mode,
  reading,
  thresholds,
  lastUpdated,
  analytics,
  onNavigate,
}: OverviewSectionProps) {
  const overallStatus = getOverallStatus(reading, thresholds);
  const suggestions = getAwarenessSuggestions(reading, thresholds);
  const activeConcerns = suggestions.filter(
    (s) => s.level === 'warning' || s.level === 'attention'
  );
  const previewSuggestions =
    activeConcerns.length > 0 ? activeConcerns.slice(0, 2) : suggestions.slice(0, 2);

  return (
    <div className="space-y-6">
      {/* Overall Environmental Status Banner */}
      <section
        aria-label="Overall environmental status"
        className={`rounded-xl border p-5 sm:p-6 transition-colors ${getStatusSurfaceClass(overallStatus)}`}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-slate-400">
              Overall environmental status
              <span className="mx-2 text-slate-600" aria-hidden="true">·</span>
              <span>{mode === 'demo' ? 'Sample data' : 'Live hardware feed'}</span>
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <StatusIndicator level={overallStatus} size="lg" />
            </div>
            <p className="max-w-2xl text-sm text-slate-300 leading-relaxed">
              {getStatusDescription(overallStatus)}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end font-mono text-xs text-slate-400 tabular-nums">
            <span className="inline-flex items-center gap-1.5 text-slate-300">
              <Clock className="h-3.5 w-3.5 text-cyan-400" aria-hidden="true" />
              Last update: {formatTime(lastUpdated)}
            </span>
            <span>4 sensors monitored</span>
          </div>
        </div>
      </section>

      {/* 4 Sensor Reading Cards */}
      <section aria-label="Live sensor readings" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SENSOR_KEYS.map((key) => {
          const meta = SENSOR_METADATA[key];
          const Icon = SENSOR_ICONS[key];
          const rawValue = reading?.[key] ?? null;
          const level = evaluateSensorStatus(key, rawValue, thresholds);

          return (
            <article
              key={key}
              className="flex flex-col justify-between gap-5 rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 transition-colors hover:border-cyan-500/40"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-100">{meta.label}</h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {meta.module}
                      <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                      {meta.shortUnit}
                    </p>
                  </div>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-300">
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                </div>

                <div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-mono text-3xl font-semibold tracking-tight text-slate-50 tabular-nums">
                      {formatSensorValue(key, rawValue)}
                    </span>
                    <span className="font-mono text-xs text-slate-400">{meta.shortUnit}</span>
                  </div>
                  <div className="mt-2">
                    <StatusIndicator level={level} size="sm" />
                  </div>
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <ThresholdBar sensorKey={key} value={rawValue} thresholds={thresholds} />
                <div className="flex items-center justify-between gap-2 border-t border-slate-700/40 pt-3 text-[11px] text-slate-400">
                  <span className="truncate">{key === 'gas' ? 'Not official AQI' : key === 'noise' ? 'Not calibrated dB' : 'DHT11 module'}</span>
                  <span className="font-mono tabular-nums shrink-0">{formatTime(lastUpdated)}</span>
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {/* Event Intelligence Quick Summary */}
      <section
        aria-label="Event intelligence summary"
        className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-700/40 pb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Event Intelligence</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Latest fingerprint, spike and gradual trend detection, recovery, and action verification.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('analysis')}
            className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 transition-colors hover:text-cyan-200 whitespace-nowrap shrink-0 w-fit"
          >
            <span>Open full analysis</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="space-y-0.5">
            <span className="block text-[11px] text-slate-400">Latest event</span>
            <span className="block text-sm font-medium text-slate-100 truncate">
              {analytics.episodes[0]
                ? `${analytics.episodes[0].eventId} · ${analytics.episodes[0].eventTypeLabel}`
                : 'None detected'}
            </span>
          </div>
          <div className="space-y-0.5">
            <span className="block text-[11px] text-slate-400">Spikes / Gradual rises</span>
            <span className="block font-mono text-sm font-medium text-slate-100 tabular-nums">
              {analytics.spikeEventsCount} spikes · {analytics.gradualEventsCount} trends
            </span>
          </div>
          <div className="space-y-0.5">
            <span className="block text-[11px] text-slate-400">Avg event duration</span>
            <span className="block font-mono text-sm font-medium text-slate-100 tabular-nums">
              {formatDuration(analytics.avgDurationSeconds)}
            </span>
          </div>
          <div className="space-y-0.5">
            <span className="block text-[11px] text-slate-400">Observed decreases</span>
            <span className="block font-mono text-sm font-medium text-emerald-300 tabular-nums">
              {analytics.decreasedInterventionsCount} / {analytics.interventions.length} actions
            </span>
          </div>
        </div>
      </section>

      {/* Bottom 2-column summary: Guidance preview + Prototype notice */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section
          aria-label="Current awareness guidance"
          className="flex flex-col justify-between rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 lg:col-span-2"
        >
          <div>
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-700/40">
              <h2 className="text-base font-semibold text-slate-100">Environmental Awareness</h2>
              <button
                type="button"
                onClick={() => onNavigate('awareness')}
                className="inline-flex items-center gap-1 text-xs font-medium text-cyan-300 transition-colors hover:text-cyan-200 whitespace-nowrap shrink-0"
              >
                <span>View all guidance</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="divide-y divide-slate-700/40">
              {previewSuggestions.map((item) => (
                <div key={item.sensor} className="py-4 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <h3 className="text-sm font-medium text-slate-100">{item.title}</h3>
                    <StatusIndicator level={item.level} size="sm" />
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{item.guidance}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section
          aria-label="Measurement disclaimer"
          className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 flex flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-cyan-300">
              <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-100">Prototype Threshold Notice</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Status levels use configurable example thresholds intended for student prototyping and awareness—not certified health or workplace safety limits.
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              MQ-135 gas and KY-038 sound values are shown as raw relative sensor readings only. EcoSense does not compute official AQI scores or calibrated decibels (dB).
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors w-fit"
          >
            <span>Configure thresholds & backend URL</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </section>
      </div>
    </div>
  );
}
