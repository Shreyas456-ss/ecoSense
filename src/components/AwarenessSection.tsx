import { Droplets, ShieldAlert, Thermometer, Volume2, Wind } from 'lucide-react';
import {
  SENSOR_METADATA,
  type AppMode,
  type SensorKey,
  type SensorReading,
  type ThresholdConfig,
} from '../types/sensor';
import { formatSensorValue, getAwarenessSuggestions } from '../utils/evaluation';
import { StatusIndicator, getStatusSurfaceClass } from './StatusIndicator';

interface AwarenessSectionProps {
  mode: AppMode;
  reading: SensorReading | null;
  thresholds: ThresholdConfig;
}

const SENSOR_ICONS: Record<SensorKey, typeof Thermometer> = {
  temperature: Thermometer,
  humidity: Droplets,
  gas: Wind,
  noise: Volume2,
};

export function AwarenessSection({ mode, reading, thresholds }: AwarenessSectionProps) {
  const suggestions = getAwarenessSuggestions(reading, thresholds);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-slate-50">Environmental Awareness Suggestions</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-300 leading-relaxed">
          Practical, general actions derived from the latest{' '}
          {mode === 'demo' ? 'sample readings' : 'ESP32 hardware readings'} and your configured
          prototype thresholds.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {suggestions.map((item) => {
          const meta = SENSOR_METADATA[item.sensor];
          const Icon = SENSOR_ICONS[item.sensor];
          const val = reading?.[item.sensor] ?? null;

          return (
            <article
              key={item.sensor}
              className={`flex flex-col justify-between gap-4 rounded-xl border p-5 ${getStatusSurfaceClass(item.level)}`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#09162a] text-cyan-300 border border-slate-700/50">
                      <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">{item.title}</h3>
                      <p className="text-xs text-slate-400">
                        {meta.label} ({meta.module})
                        <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          {formatSensorValue(item.sensor, val)} {meta.shortUnit}
                        </span>
                      </p>
                    </div>
                  </div>
                  <StatusIndicator level={item.level} size="sm" />
                </div>

                <p className="text-sm text-slate-200/90 leading-relaxed">{item.guidance}</p>
              </div>

              <div className="flex items-center justify-between border-t border-slate-700/35 pt-3 text-xs">
                <span className="text-slate-400">Suggested focus</span>
                <span className="font-medium text-cyan-300">{item.action}</span>
              </div>
            </article>
          );
        })}
      </div>

      {/* Important Safety & Limitations Notice */}
      <section className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-100">
              Important Limitations & Safety Note
            </h3>
            <ul className="space-y-1.5 text-sm text-slate-300 leading-relaxed">
              <li>
                Suggestions are general awareness tips based on configurable prototype thresholds, not medical, industrial, or emergency advice.
              </li>
              <li>
                The MQ-135 gas sensor responds broadly to multiple volatile compounds, smoke, and ambient changes. It cannot identify specific dangerous gases or guarantee that air is safe to breathe.
              </li>
              <li>
                The KY-038 sound module tracks relative sound intensity only and is not a calibrated decibel (dB) meter.
              </li>
              <li>
                If you ever suspect a real gas leak, smoke, fire, or unsafe condition, leave the area immediately and follow local emergency guidance.
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
