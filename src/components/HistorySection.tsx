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
import { Download, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import {
  SENSOR_KEYS,
  SENSOR_METADATA,
  type AppMode,
  type SensorKey,
  type SensorReading,
  type StatusLevel,
  type ThresholdConfig,
} from '../types/sensor';
import {
  formatDateTime,
  formatSensorValue,
  formatTime,
  getOverallStatus,
} from '../utils/evaluation';
import { StatusIndicator } from './StatusIndicator';

interface HistorySectionProps {
  mode: AppMode;
  history: SensorReading[];
  thresholds: ThresholdConfig;
  isFetchingHistory: boolean;
  historyFetchNote: string | null;
  onFetchBackendHistory: () => void;
  onResetDemoHistory: () => void;
  onClearDemoValues: () => void;
  onExportCsv: () => void;
  onSwitchToDemo: () => void;
}

type RangeFilter = '15' | '50' | 'all';
type TableFilter = 'all' | 'attention' | 'warning';

const CHART_STROKES: Record<SensorKey, { line: string; fillId: string }> = {
  temperature: { line: '#22d3ee', fillId: 'grad-temp' },
  humidity: { line: '#38bdf8', fillId: 'grad-hum' },
  gas: { line: '#2dd4bf', fillId: 'grad-gas' },
  noise: { line: '#818cf8', fillId: 'grad-noise' },
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ value?: number | null; payload?: { fullTime?: string } }>;
  sensorKey: SensorKey;
}

function ChartTooltip({ active, payload, sensorKey }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const meta = SENSOR_METADATA[sensorKey];
  const val = payload[0]?.value;
  const fullTime = payload[0]?.payload?.fullTime ?? '';

  return (
    <div className="rounded-lg border border-slate-600/60 bg-[#081529] px-3 py-2 text-xs shadow-lg">
      <p className="font-mono text-[11px] text-slate-400 tabular-nums">{fullTime}</p>
      <p className="mt-1 font-mono text-sm font-semibold text-slate-50 tabular-nums">
        {val === null || val === undefined ? '—' : `${val.toFixed(meta.decimals)} ${meta.shortUnit}`}
      </p>
    </div>
  );
}

export function HistorySection({
  mode,
  history,
  thresholds,
  isFetchingHistory,
  historyFetchNote,
  onFetchBackendHistory,
  onResetDemoHistory,
  onClearDemoValues,
  onExportCsv,
  onSwitchToDemo,
}: HistorySectionProps) {
  const [range, setRange] = useState<RangeFilter>('50');
  const [tableFilter, setTableFilter] = useState<TableFilter>('all');

  const visibleHistory = useMemo(() => {
    if (range === 'all') return history;
    const limit = range === '15' ? 15 : 50;
    return history.slice(-limit);
  }, [history, range]);

  const chartData = useMemo(
    () =>
      visibleHistory.map((item) => ({
        time: formatTime(item.timestamp),
        fullTime: formatDateTime(item.timestamp),
        temperature: item.temperature,
        humidity: item.humidity,
        gas: item.gas,
        noise: item.noise,
      })),
    [visibleHistory]
  );

  const tableRows = useMemo(() => {
    const reversed = [...visibleHistory].reverse();
    if (tableFilter === 'all') return reversed;
    return reversed.filter((r) => {
      const s: StatusLevel = getOverallStatus(r, thresholds);
      return s === tableFilter;
    });
  }, [visibleHistory, tableFilter, thresholds]);

  return (
    <div className="space-y-6">
      {/* Section Header & Controls */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-50">Historical Data & Trends</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Showing {visibleHistory.length} of {history.length} stored reading
            {history.length === 1 ? '' : 's'}
            <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
            {mode === 'demo' ? 'Demo sample history' : 'Live hardware history'}
          </p>
          {historyFetchNote && mode === 'live' && (
            <p className="mt-1.5 text-xs text-cyan-300">{historyFetchNote}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Range segmented control */}
          <div
            role="group"
            aria-label="Reading range filter"
            className="inline-flex items-center rounded-lg border border-slate-700/60 bg-[#071120] p-1"
          >
            {([
              { id: '15', label: 'Recent 15' },
              { id: '50', label: 'Last 50' },
              { id: 'all', label: 'All Stored' },
            ] as { id: RangeFilter; label: string }[]).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  range === opt.id
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {mode === 'live' ? (
            <button
              type="button"
              onClick={onFetchBackendHistory}
              disabled={isFetchingHistory}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/20 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isFetchingHistory ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Fetch /api/history</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onResetDemoHistory}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700/70 bg-slate-800/60 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700/70 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset sample data</span>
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
            </>
          )}
        </div>
      </div>

      {/* Empty State when no live readings yet */}
      {history.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-600/60 bg-[#0d1d35] px-6 py-12 text-center">
          <h3 className="text-base font-semibold text-slate-100">
            No {mode === 'live' ? 'live hardware' : 'sample'} readings recorded yet
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-400 leading-relaxed">
            {mode === 'live'
              ? 'Connect your Flask backend and click "Fetch /api/history", or wait for /api/latest to deliver readings every 3 seconds. Sample readings are never mixed into Live Mode.'
              : 'Reset sample data to populate the demo charts.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {mode === 'live' ? (
              <>
                <button
                  type="button"
                  onClick={onFetchBackendHistory}
                  disabled={isFetchingHistory}
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-cyan-400 transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Load from /api/history</span>
                </button>
                <button
                  type="button"
                  onClick={onSwitchToDemo}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-600 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors"
                >
                  Switch to Demo Mode
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onResetDemoHistory}
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-cyan-400 transition-colors"
              >
                Generate sample history
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* 4 Separate Sensor Graphs */}
          <section aria-label="Sensor history graphs" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {SENSOR_KEYS.map((key) => {
              const meta = SENSOR_METADATA[key];
              const style = CHART_STROKES[key];
              const pair = thresholds[key];

              const numericVals = chartData
                .map((d) => d[key])
                .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
              const maxDataVal = numericVals.length > 0 ? Math.max(...numericVals) : meta.maxDisplay;
              const minDataVal = numericVals.length > 0 ? Math.min(...numericVals) : meta.minDisplay;

              const yMax = Math.ceil(Math.max(maxDataVal * 1.12, pair.warning * 1.08));
              const yMin =
                key === 'temperature'
                  ? Math.floor(Math.max(0, minDataVal - 3))
                  : 0;

              return (
                <article
                  key={key}
                  className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5"
                >
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-100">
                        {meta.label} History
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {meta.module}
                        <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                        {key === 'gas'
                          ? 'Raw output (not AQI)'
                          : key === 'noise'
                          ? 'Relative output (not dB)'
                          : meta.unit}
                      </p>
                    </div>
                    <div className="text-right font-mono text-[11px] text-slate-400 tabular-nums">
                      <span className="text-amber-400">Warn {pair.attention}</span>
                      <span className="mx-1.5 text-slate-600">/</span>
                      <span className="text-rose-400">High {pair.warning}</span>
                    </div>
                  </div>

                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={chartData}
                        margin={{ top: 8, right: 10, left: -14, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id={style.fillId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={style.line} stopOpacity={0.28} />
                            <stop offset="95%" stopColor={style.line} stopOpacity={0.01} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#1e3b66" strokeDasharray="3 3" strokeOpacity={0.45} />
                        <XAxis
                          dataKey="time"
                          tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                          tickLine={false}
                          axisLine={{ stroke: '#1e3b66' }}
                          minTickGap={28}
                        />
                        <YAxis
                          domain={[yMin, yMax]}
                          tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'IBM Plex Mono' }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <Tooltip
                          content={<ChartTooltip sensorKey={key} />}
                          cursor={{ stroke: '#22d3ee', strokeWidth: 1, strokeDasharray: '3 3' }}
                        />
                        <ReferenceLine
                          y={pair.attention}
                          stroke="#f59e0b"
                          strokeDasharray="4 4"
                          strokeOpacity={0.75}
                        />
                        <ReferenceLine
                          y={pair.warning}
                          stroke="#ef4444"
                          strokeDasharray="4 4"
                          strokeOpacity={0.75}
                        />
                        <Area
                          type="monotone"
                          dataKey={key}
                          stroke={style.line}
                          strokeWidth={2}
                          fill={`url(#${style.fillId})`}
                          isAnimationActive={false}
                          connectNulls
                          activeDot={{ r: 4, fill: style.line, stroke: '#071120', strokeWidth: 2 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </article>
              );
            })}
          </section>

          {/* Compact Reading Log Table */}
          <section
            aria-label="Recorded readings log"
            className="rounded-xl border border-slate-700/45 bg-[#0d1d35] overflow-hidden"
          >
            <div className="flex flex-col gap-3 border-b border-slate-700/45 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-100">Reading Log</h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Newest readings appear first. Values use prototype thresholds configured in Settings.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-700/60 bg-[#071120] p-1">
                  {([
                    { id: 'all', label: 'All' },
                    { id: 'attention', label: 'Needs attention' },
                    { id: 'warning', label: 'High reading' },
                  ] as { id: TableFilter; label: string }[]).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTableFilter(opt.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                        tableFilter === opt.id
                          ? 'bg-cyan-500/20 text-cyan-200'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800/70 transition-colors whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>CSV</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-700/45 bg-[#09162a] text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Timestamp</th>
                    <th className="px-4 py-3 text-right font-medium">Temp (°C)</th>
                    <th className="px-4 py-3 text-right font-medium">Humidity (%)</th>
                    <th className="px-4 py-3 text-right font-medium">Gas (raw)</th>
                    <th className="px-4 py-3 text-right font-medium">Noise (raw)</th>
                    <th className="px-5 py-3 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-700/35">
                  {tableRows.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                        No readings match the selected status filter.
                      </td>
                    </tr>
                  ) : (
                    tableRows.slice(0, 40).map((row) => {
                      const status = getOverallStatus(row, thresholds);
                      return (
                        <tr
                          key={row.id}
                          className="transition-colors hover:bg-slate-800/35"
                        >
                          <td className="px-5 py-3 font-mono text-slate-300 tabular-nums whitespace-nowrap">
                            {formatDateTime(row.timestamp)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-100 tabular-nums">
                            {formatSensorValue('temperature', row.temperature)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-100 tabular-nums">
                            {formatSensorValue('humidity', row.humidity)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-100 tabular-nums">
                            {formatSensorValue('gas', row.gas)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-100 tabular-nums">
                            {formatSensorValue('noise', row.noise)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <StatusIndicator level={status} size="sm" />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
