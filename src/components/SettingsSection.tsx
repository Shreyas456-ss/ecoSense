
import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, Plug, RotateCcw, Save, XCircle } from 'lucide-react';
import {
  DEFAULT_BACKEND_URL,
  DEFAULT_DETECTION_CONFIG,
  DEFAULT_THRESHOLDS,
  POLL_INTERVAL_MS,
  SENSOR_KEYS,
  SENSOR_METADATA,
  type AppMode,
  type EventDetectionConfig,
  type SensorKey,
  type ThresholdConfig,
} from '../types/sensor';
import type { ConnectionTestResult } from '../hooks/useEcoSenseData';

interface SettingsSectionProps {
  mode: AppMode;
  onChangeMode: (mode: AppMode) => void;
  backendUrl: string;
  onSaveBackendUrl: (url: string) => void;
  thresholds: ThresholdConfig;
  onSaveThresholds: (next: ThresholdConfig) => void;
  onResetThresholds: () => void;
  detectionConfig: EventDetectionConfig;
  onSaveDetectionConfig: (next: EventDetectionConfig) => void;
  onResetDetectionConfig: () => void;
  eventSyncEnabled: boolean;
  onToggleEventSync: (enabled: boolean) => void;
  syncMessage: string | null;
  onSyncEventsNow: () => void;
  onTestConnection: (url: string) => Promise<ConnectionTestResult>;
  onClearLiveHistory: () => void;
  liveHistoryCount: number;
  onClearDemoValues: () => void;
  onResetDemoValues: () => void;
  demoHistoryCount: number;
}

const EXAMPLE_JSON = `{
  "temperature": 29.5,
  "humidity": 65,
  "gas": 320,
  "noise": 180
}`;

const EXAMPLE_HISTORY_JSON = `[
  {
    "temperature": 29.5,
    "humidity": 65,
    "gas": 320,
    "noise": 180,
    "timestamp": "2026-12-21T09:30:00Z"
  }
]`;

const FLASK_SNIPPET = `from flask import Flask, request, jsonify
from flask_cors import CORS
from datetime import datetime, timezone

app = Flask(__name__)
CORS(app)

readings = []

@app.post("/api/readings")
def add_reading():
    data = request.get_json(silent=True) or {}
    entry = {
        "temperature": data.get("temperature"),
        "humidity": data.get("humidity"),
        "gas": data.get("gas"),
        "noise": data.get("noise"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    readings.append(entry)
    return jsonify({"status": "ok", "reading": entry}), 201

@app.get("/api/latest")
def get_latest():
    if not readings:
        return jsonify({}), 200
    return jsonify(readings[-1]), 200

@app.get("/api/history")
def get_history():
    return jsonify(readings[-200:]), 200

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)`;

const SQL_SCHEMA_SNIPPET = `CREATE TABLE sensor_readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  temperature REAL,
  humidity REAL,
  gas REAL,
  noise REAL,
  recorded_at TEXT NOT NULL
);

CREATE TABLE pollution_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  primary_sensor TEXT NOT NULL,
  detected_at TEXT NOT NULL,
  peak_at TEXT NOT NULL,
  recovered_at TEXT,
  initial_reading REAL,
  peak_reading REAL,
  rate_per_minute REAL,
  percent_change REAL,
  duration_seconds INTEGER,
  recovery_duration_seconds INTEGER,
  recovery_pattern TEXT,
  status TEXT NOT NULL,
  fingerprint_name TEXT,
  explanation TEXT
);

CREATE TABLE interventions (
  id TEXT PRIMARY KEY,
  event_id TEXT REFERENCES pollution_events(event_id),
  action_type TEXT NOT NULL,
  description TEXT NOT NULL,
  notes TEXT,
  target_sensor TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  pre_baseline REAL,
  post_value REAL,
  observed_change REAL,
  percent_change REAL,
  outcome TEXT
);`;

export function SettingsSection({
  mode,
  onChangeMode,
  backendUrl,
  onSaveBackendUrl,
  thresholds,
  onSaveThresholds,
  onResetThresholds,
  detectionConfig,
  onSaveDetectionConfig,
  onResetDetectionConfig,
  eventSyncEnabled,
  onToggleEventSync,
  syncMessage,
  onSyncEventsNow,
  onTestConnection,
  onClearLiveHistory,
  liveHistoryCount,
  onClearDemoValues,
  onResetDemoValues,
  demoHistoryCount,
}: SettingsSectionProps) {
  const [urlDraft, setUrlDraft] = useState(backendUrl);
  const [urlSaved, setUrlSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

  const [thresholdDraft, setThresholdDraft] = useState<ThresholdConfig>(thresholds);
  const [thresholdError, setThresholdError] = useState<string | null>(null);
  const [thresholdSaved, setThresholdSaved] = useState(false);

  const [detectionDraft, setDetectionDraft] = useState<EventDetectionConfig>(detectionConfig);
  const [detectionSaved, setDetectionSaved] = useState(false);

  const [copiedFlask, setCopiedFlask] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    setUrlDraft(backendUrl);
  }, [backendUrl]);

  useEffect(() => {
    setThresholdDraft(thresholds);
  }, [thresholds]);

  useEffect(() => {
    setDetectionDraft(detectionConfig);
  }, [detectionConfig]);

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveBackendUrl(urlDraft);
    setUrlSaved(true);
    window.setTimeout(() => setUrlSaved(false), 2000);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);

    try {
      const result = await onTestConnection(urlDraft);
      setTestResult(result);
    } catch {
      setTestResult({
        ok: false,
        message: 'Connection test failed. Please check the backend URL.',
      });
    } finally {
      setTesting(false);
    }
  };

  const updateDraftValue = (
    key: SensorKey,
    field: 'attention' | 'warning',
    raw: string
  ) => {
    const num = Number(raw);
    setThresholdError(null);
    setThresholdSaved(false);

    setThresholdDraft((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: Number.isFinite(num) ? num : 0,
      },
    }));
  };

  const handleSaveThresholds = (e: React.FormEvent) => {
    e.preventDefault();

    for (const key of SENSOR_KEYS) {
      const pair = thresholdDraft[key];

      if (pair.warning <= pair.attention) {
        setThresholdError(
          `${SENSOR_METADATA[key].label}: High warning threshold must be greater than Needs attention threshold.`
        );
        return;
      }
    }

    setThresholdError(null);
    onSaveThresholds(thresholdDraft);
    setThresholdSaved(true);
    window.setTimeout(() => setThresholdSaved(false), 2000);
  };

  const handleCopyFlask = async () => {
    try {
      await navigator.clipboard.writeText(FLASK_SNIPPET);
      setCopiedFlask(true);
      window.setTimeout(() => setCopiedFlask(false), 2000);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(SQL_SCHEMA_SNIPPET);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      // Clipboard API may be blocked in restricted contexts
    }
  };

  // Updated gas detection settings for the preliminary MQ-135 baseline.
  const handleSaveDetection = (e: React.FormEvent) => {
    e.preventDefault();

    onSaveDetectionConfig({
      gasSpikeDelta: Math.max(8, detectionDraft.gasSpikeDelta),
      gasSpikePercent: Math.max(5, detectionDraft.gasSpikePercent),
      gradualGasRise: Math.max(8, detectionDraft.gradualGasRise),
      gradualMinReadings: Math.max(
        4,
        Math.min(12, Math.round(detectionDraft.gradualMinReadings))
      ),
      gradualMinFitPct: Math.max(
        20,
        Math.min(95, Math.round(detectionDraft.gradualMinFitPct))
      ),
    });

    setDetectionSaved(true);
    window.setTimeout(() => setDetectionSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Backend Configuration */}
      <section className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">Backend Connection</h2>
            <p className="mt-1 text-sm text-slate-400">
              Configure your Python Flask server address. Live Mode polls{' '}
              <code className="font-mono text-xs text-cyan-300">/api/latest</code> every{' '}
              {POLL_INTERVAL_MS / 1000} seconds.
            </p>
          </div>

          <div className="inline-flex shrink-0 rounded-lg border border-slate-700/60 bg-[#071120] p-1">
            <button
              type="button"
              onClick={() => onChangeMode('demo')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'demo'
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Demo Mode
            </button>

            <button
              type="button"
              onClick={() => onChangeMode('live')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                mode === 'live'
                  ? 'bg-cyan-500/20 text-cyan-200'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Live Mode
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveUrl} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="backend-url-input" className="block text-xs font-medium text-slate-300">
              Flask Backend Base URL
            </label>

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="backend-url-input"
                type="url"
                value={urlDraft}
                onChange={(e) => {
                  setUrlDraft(e.target.value);
                  setTestResult(null);
                  setUrlSaved(false);
                }}
                placeholder="http://192.168.1.42:5000"
                className="flex-1 rounded-lg border border-slate-700 bg-[#071120] px-3.5 py-2.5 font-mono text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#061325] transition-colors hover:bg-cyan-400 whitespace-nowrap"
                >
                  {urlSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                  <span>{urlSaved ? 'Saved' : 'Save URL'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-600 bg-slate-800/60 px-4 py-2 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-700/70 disabled:opacity-60 whitespace-nowrap"
                >
                  <Plug className="h-3.5 w-3.5" />
                  <span>{testing ? 'Testing...' : 'Test Connection'}</span>
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-400">
              Example for local network:{' '}
              <code className="font-mono text-slate-300">http://192.168.1.42:5000</code>
              <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
              Default: <code className="font-mono text-slate-300">{DEFAULT_BACKEND_URL}</code>
            </p>
          </div>
        </form>

        {testResult && (
          <div
            className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-xs ${
              testResult.ok
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            )}

            <div className="space-y-1">
              <p className="font-medium">{testResult.message}</p>

              {testResult.sample && (
                <p className="font-mono text-[11px] text-emerald-100/80 tabular-nums">
                  Temp: {testResult.sample.temperature ?? '—'}°C · Humidity:{' '}
                  {testResult.sample.humidity ?? '—'}% · Gas: {testResult.sample.gas ?? '—'} raw ·
                  Noise: {testResult.sample.noise ?? '—'} raw
                </p>
              )}
            </div>
          </div>
        )}

        <div className="space-y-3 border-t border-slate-700/40 pt-4 text-xs text-slate-400">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>
              Cached live history in browser:{' '}
              <span className="font-mono text-slate-200 tabular-nums">{liveHistoryCount}</span>{' '}
              readings (Demo and Live data are stored separately).
            </span>

            <button
              type="button"
              onClick={onClearLiveHistory}
              disabled={liveHistoryCount === 0}
              className="text-xs font-medium text-slate-300 hover:text-rose-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
              Clear cached live history
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700/30 pt-3">
            <span>
              Demo Mode sample values:{' '}
              <span className="font-mono text-slate-200 tabular-nums">{demoHistoryCount}</span>{' '}
              readings (includes sample alerts and actions).
            </span>

            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={onResetDemoValues}
                className="text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors"
              >
                Reset sample data
              </button>

              <button
                type="button"
                onClick={onClearDemoValues}
                disabled={demoHistoryCount === 0}
                className="text-xs font-medium text-slate-300 hover:text-rose-300 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Clear demo values
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Prototype Thresholds Configuration */}
      <section className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">Prototype Status Thresholds</h2>
            <p className="mt-1 text-sm text-slate-400">
              Readings below &ldquo;Needs attention&rdquo; show Green (Normal). These are configurable
              example limits, not certified safety values.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onResetThresholds();
              setThresholdDraft(DEFAULT_THRESHOLDS);
              setThresholdError(null);
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap w-fit"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset defaults</span>
          </button>
        </div>

        <form onSubmit={handleSaveThresholds} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {SENSOR_KEYS.map((key) => {
              const meta = SENSOR_METADATA[key];
              const pair = thresholdDraft[key];

              return (
                <div
                  key={key}
                  className="rounded-lg border border-slate-700/45 bg-[#09162a] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium text-slate-100">{meta.label}</h3>
                    <span className="font-mono text-xs text-slate-400">
                      {meta.module} · {meta.shortUnit}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <label className="space-y-1 text-xs">
                      <span className="text-amber-300">Needs attention (≥)</span>
                      <input
                        type="number"
                        step={key === 'temperature' ? '0.5' : '1'}
                        value={pair.attention}
                        onChange={(e) => updateDraftValue(key, 'attention', e.target.value)}
                        className="w-full rounded-md border border-slate-700 bg-[#071120] px-2.5 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-amber-400 focus:outline-none"
                      />
                    </label>

                    <label className="space-y-1 text-xs">
                      <span className="text-rose-300">High reading (≥)</span>
                      <input
                        type="number"
                        step={key === 'temperature' ? '0.5' : '1'}
                        value={pair.warning}
                        onChange={(e) => updateDraftValue(key, 'warning', e.target.value)}
                        className="w-full rounded-md border border-slate-700 bg-[#071120] px-2.5 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-rose-400 focus:outline-none"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          {thresholdError && (
            <p className="text-xs font-medium text-rose-300">{thresholdError}</p>
          )}

          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-cyan-400 transition-colors"
            >
              {thresholdSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              <span>{thresholdSaved ? 'Thresholds saved' : 'Save thresholds'}</span>
            </button>
          </div>
        </form>
      </section>

      {/* Event Detection Thresholds */}
      <section className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">Event Detection Settings</h2>
            <p className="mt-1 text-sm text-slate-400">
              Configure sensitivity for sudden MQ-135 spikes and gradual upward trend detection.
              Recovery uses your Normal / Attention threshold above.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              onResetDetectionConfig();
              setDetectionDraft(DEFAULT_DETECTION_CONFIG);
            }}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap w-fit"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset defaults</span>
          </button>
        </div>

        <form onSubmit={handleSaveDetection} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="space-y-1 text-xs">
              <span className="text-slate-300">Spike jump (raw)</span>
              <input
                type="number"
                min={8}
                value={detectionDraft.gasSpikeDelta}
                onChange={(e) => {
                  setDetectionSaved(false);
                  setDetectionDraft((prev) => ({
                    ...prev,
                    gasSpikeDelta: Number(e.target.value) || 0,
                  }));
                }}
                className="w-full rounded-md border border-slate-700 bg-[#071120] px-2.5 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-slate-300">Spike jump (%)</span>
              <input
                type="number"
                min={5}
                value={detectionDraft.gasSpikePercent}
                onChange={(e) => {
                  setDetectionSaved(false);
                  setDetectionDraft((prev) => ({
                    ...prev,
                    gasSpikePercent: Number(e.target.value) || 0,
                  }));
                }}
                className="w-full rounded-md border border-slate-700 bg-[#071120] px-2.5 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-slate-300">Gradual rise (raw)</span>
              <input
                type="number"
                min={8}
                value={detectionDraft.gradualGasRise}
                onChange={(e) => {
                  setDetectionSaved(false);
                  setDetectionDraft((prev) => ({
                    ...prev,
                    gradualGasRise: Number(e.target.value) || 0,
                  }));
                }}
                className="w-full rounded-md border border-slate-700 bg-[#071120] px-2.5 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-slate-300">Min readings</span>
              <input
                type="number"
                min={4}
                max={12}
                value={detectionDraft.gradualMinReadings}
                onChange={(e) => {
                  setDetectionSaved(false);
                  setDetectionDraft((prev) => ({
                    ...prev,
                    gradualMinReadings: Number(e.target.value) || 6,
                  }));
                }}
                className="w-full rounded-md border border-slate-700 bg-[#071120] px-2.5 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-cyan-400 focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-slate-300">Trend fit (R² %)</span>
              <input
                type="number"
                min={20}
                max={95}
                value={detectionDraft.gradualMinFitPct}
                onChange={(e) => {
                  setDetectionSaved(false);
                  setDetectionDraft((prev) => ({
                    ...prev,
                    gradualMinFitPct: Number(e.target.value) || 58,
                  }));
                }}
                className="w-full rounded-md border border-slate-700 bg-[#071120] px-2.5 py-2 font-mono text-sm text-slate-100 tabular-nums focus:border-cyan-400 focus:outline-none"
              />
            </label>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-[#061325] hover:bg-cyan-400 transition-colors"
          >
            {detectionSaved ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            <span>{detectionSaved ? 'Detection settings saved' : 'Save detection settings'}</span>
          </button>
        </form>
      </section>

      {/* Backend API Contract & Database Schema Reference */}
      <section className="rounded-xl border border-slate-700/45 bg-[#0d1d35] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-50">
              Expected Flask Backend API & Storage
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Existing endpoints handle live ESP32 readings. Optional event/intervention endpoints
              store <code className="font-mono text-xs text-cyan-300">ECO-EVT-XXXX</code> records
              persistently in Flask.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={eventSyncEnabled}
                onChange={(e) => onToggleEventSync(e.target.checked)}
                className="h-4 w-4 rounded border-slate-600 bg-[#071120] text-cyan-500 focus:ring-cyan-400"
              />
              <span>Auto-sync live events</span>
            </label>

            <button
              type="button"
              onClick={onSyncEventsNow}
              className="inline-flex min-h-[36px] items-center rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/20 transition-colors whitespace-nowrap"
            >
              Sync now
            </button>
          </div>
        </div>

        {syncMessage && <p className="text-xs text-cyan-300">{syncMessage}</p>}

        <div className="divide-y divide-slate-700/40 rounded-lg border border-slate-700/45 bg-[#09162a] text-xs">
          <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-3">
            <div className="font-mono font-semibold text-cyan-300">POST /api/readings</div>
            <div className="text-slate-300 sm:col-span-2">
              Used by the ESP32 to send a new reading JSON object to the Flask backend.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-3">
            <div className="font-mono font-semibold text-cyan-300">GET /api/latest</div>
            <div className="text-slate-300 sm:col-span-2">
              Polled by EcoSense every 3 seconds in Live Mode. Returns the most recent reading
              (optional ISO <code className="font-mono text-slate-200">timestamp</code>).
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-3">
            <div className="font-mono font-semibold text-cyan-300">GET /api/history</div>
            <div className="text-slate-300 sm:col-span-2">
              Returns historical readings array (or{' '}
              <code className="font-mono text-slate-200">{'{ "readings": [...] }'}</code>) used
              for graphs and event detection.
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-3">
            <div className="font-mono font-semibold text-sky-300">POST / GET /api/events</div>
            <div className="text-slate-300 sm:col-span-2">
              Stores and retrieves detected <code className="font-mono text-slate-200">ECO-EVT-XXXX</code>{' '}
              events (upsert by <code className="font-mono text-slate-200">event_id</code> so active
              events update to recovered).
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 p-4 sm:grid-cols-3">
            <div className="font-mono font-semibold text-sky-300">
              POST / GET /api/interventions
            </div>
            <div className="text-slate-300 sm:col-span-2">
              Stores and retrieves logged user interventions, linked{' '}
              <code className="font-mono text-slate-200">event_id</code>, and before/after observed
              reading changes.
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-xs font-medium text-slate-300">Latest Reading JSON Format</h3>
            <pre className="overflow-x-auto rounded-lg border border-slate-700/45 bg-[#071120] p-4 font-mono text-xs text-cyan-100 leading-relaxed">
              {EXAMPLE_JSON}
            </pre>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-medium text-slate-300">History Array JSON Format</h3>
            <pre className="overflow-x-auto rounded-lg border border-slate-700/45 bg-[#071120] p-4 font-mono text-xs text-cyan-100 leading-relaxed">
              {EXAMPLE_HISTORY_JSON}
            </pre>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-slate-300">
              Recommended SQLite / PostgreSQL Schema
            </h3>

            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors"
            >
              {copiedSql ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedSql ? 'Copied' : 'Copy SQL'}</span>
            </button>
          </div>

          <pre className="overflow-x-auto rounded-lg border border-slate-700/45 bg-[#071120] p-4 font-mono text-[11px] text-slate-200 leading-relaxed">
            {SQL_SCHEMA_SNIPPET}
          </pre>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-medium text-slate-300">
              Minimal Python Flask Reference
            </h3>

            <button
              type="button"
              onClick={handleCopyFlask}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300 hover:text-cyan-200 transition-colors"
            >
              {copiedFlask ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedFlask ? 'Copied' : 'Copy snippet'}</span>
            </button>
          </div>

          <pre className="overflow-x-auto rounded-lg border border-slate-700/45 bg-[#071120] p-4 font-mono text-[11px] text-slate-200 leading-relaxed">
            {FLASK_SNIPPET}
          </pre>

          <p className="text-xs text-slate-400">
            Note: Installing <code className="font-mono text-slate-300">flask-cors</code> is
            required so the browser allows requests from EcoSense to the Flask laptop IP.
          </p>
        </div>
      </section>
    </div>
  );
}
