import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import {
  SENSOR_KEYS,
  SENSOR_METADATA,
  type AlertEvent,
  type AppMode,
  type SensorKey,
} from '../types/sensor';
import { formatDateTime } from '../utils/evaluation';
import { StatusIndicator } from './StatusIndicator';

interface AlertsSectionProps {
  mode: AppMode;
  alerts: AlertEvent[];
  onClearAlerts: () => void;
}

type LevelFilter = 'all' | 'warning' | 'attention';
type SensorFilter = 'all' | SensorKey;

export function AlertsSection({ mode, alerts, onClearAlerts }: AlertsSectionProps) {
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [sensorFilter, setSensorFilter] = useState<SensorFilter>('all');
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      if (levelFilter !== 'all' && alert.level !== levelFilter) return false;
      if (sensorFilter !== 'all' && alert.sensor !== sensorFilter) return false;
      return true;
    });
  }, [alerts, levelFilter, sensorFilter]);

  const warningCount = alerts.filter((a) => a.level === 'warning').length;
  const attentionCount = alerts.filter((a) => a.level === 'attention').length;

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-50">Alert History</h2>
          <p className="mt-1 text-xs text-slate-400">
            Stored locally in this browser for{' '}
            <span className="text-slate-200 font-medium">
              {mode === 'demo' ? 'Demo Mode' : 'Live Mode'}
            </span>
            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-amber-300">{attentionCount} attention</span>
            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-rose-300">{warningCount} high reading</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          {confirmClear ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-300">Clear log?</span>
              <button
                type="button"
                onClick={() => {
                  onClearAlerts();
                  setConfirmClear(false);
                }}
                className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-400 transition-colors"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={alerts.length === 0}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700/70 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-500/40 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear alerts</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters + Table */}
      <section className="rounded-xl border border-slate-700/45 bg-[#0d1d35] overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-700/45 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="group"
            aria-label="Filter alerts by level"
            className="inline-flex w-fit rounded-lg border border-slate-700/60 bg-[#071120] p-1"
          >
            {([
              { id: 'all', label: 'All Levels' },
              { id: 'warning', label: 'High reading' },
              { id: 'attention', label: 'Needs attention' },
            ] as { id: LevelFilter; label: string }[]).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLevelFilter(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  levelFilter === opt.id
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-400">
            <span>Sensor</span>
            <select
              value={sensorFilter}
              onChange={(e) => setSensorFilter(e.target.value as SensorFilter)}
              className="rounded-lg border border-slate-700 bg-[#071120] px-2.5 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              <option value="all">All sensors</option>
              {SENSOR_KEYS.map((key) => (
                <option key={key} value={key}>
                  {SENSOR_METADATA[key].label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-700/45 bg-[#09162a] text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Sensor</th>
                <th className="px-4 py-3 text-right font-medium">Recorded Value</th>
                <th className="px-4 py-3 font-medium">Alert Level</th>
                <th className="px-5 py-3 text-right font-medium">Date & Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/35">
              {filteredAlerts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-5 py-10 text-center text-slate-400">
                    {alerts.length === 0
                      ? `No yellow or red alert events recorded in ${mode === 'demo' ? 'Demo Mode' : 'Live Mode'} yet.`
                      : 'No alert events match your current filters.'}
                  </td>
                </tr>
              ) : (
                filteredAlerts.map((alert) => (
                  <tr key={alert.id} className="transition-colors hover:bg-slate-800/35">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-100">
                        {alert.sensorLabel}
                        {alert.eventId && (
                          <span className="ml-2 font-mono text-[11px] font-normal text-cyan-300">
                            {alert.eventId}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {alert.summary ? alert.summary : SENSOR_METADATA[alert.sensor].module}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm font-medium text-slate-100 tabular-nums whitespace-nowrap">
                      {alert.value.toFixed(SENSOR_METADATA[alert.sensor].decimals)}{' '}
                      <span className="text-xs font-normal text-slate-400">{alert.unit}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator level={alert.level} size="sm" />
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-slate-300 tabular-nums whitespace-nowrap">
                      {formatDateTime(alert.timestamp)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
