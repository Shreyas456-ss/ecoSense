import { useState } from 'react';
import {
  AlertCircle,
  FlaskConical,
  Pause,
  Play,
  RefreshCw,
  Settings as SettingsIcon,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AlertsSection } from './components/AlertsSection';
import { AnalysisSection } from './components/AnalysisSection';
import { AwarenessSection } from './components/AwarenessSection';
import { Header, MobileNavBar } from './components/Header';
import { HistorySection } from './components/HistorySection';
import { OverviewSection } from './components/OverviewSection';
import { SettingsSection } from './components/SettingsSection';
import { useEcoSenseData } from './hooks/useEcoSenseData';
import type { ActiveTab, ConnectionState, DemoPreset } from './types/sensor';
import { exportReadingsToCsv, formatTime } from './utils/evaluation';

function ConnectionStatusText({
  state,
  backendUrl,
}: {
  state: ConnectionState;
  backendUrl: string;
}) {
  if (state === 'connected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
        <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Connected</span>
        <span className="hidden sm:inline font-mono text-[11px] text-slate-400 truncate max-w-[200px]">
          · {backendUrl}
        </span>
      </span>
    );
  }

  if (state === 'disconnected') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Disconnected</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-cyan-300">
      <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Demo Mode</span>
      <span className="text-slate-400 font-normal">· Sample data</span>
    </span>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const eco = useEcoSenseData();

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 2800);
  };

  const handleExportCsv = () => {
    const exported = exportReadingsToCsv(eco.activeHistory, eco.thresholds, eco.mode);
    if (exported) {
      showToast(
        `Exported ${eco.activeHistory.length} ${eco.mode === 'demo' ? 'sample' : 'live'} readings to CSV.`
      );
    } else {
      showToast('No readings available to export yet.');
    }
  };

  const handleClearDemoValues = () => {
    eco.clearDemoValues();
    showToast('Cleared all demo readings, alerts, and actions. Demo stream paused.');
  };

  const handleResetDemoValues = () => {
    eco.clearDemoAndRegenerate();
    showToast('Loaded fresh sample demo timeline.');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#071120] text-[#E6EEF8]">
      <Header
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onExportCsv={handleExportCsv}
        canExport={eco.activeHistory.length > 0}
        alertCount={eco.activeAlerts.length}
      />
      <MobileNavBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        alertCount={eco.activeAlerts.length}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Workspace Header & Mode Toolbar */}
        <section
          aria-label="Monitoring mode and connection status"
          className="flex flex-col gap-4 border-b border-slate-700/40 pb-5 lg:flex-row lg:items-end lg:justify-between"
        >
          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl text-balance">
              Smart Environmental Health Monitoring
            </h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <ConnectionStatusText state={eco.connectionState} backendUrl={eco.backendUrl} />
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Updated: {formatTime(eco.lastUpdated)}
              </span>
            </div>
          </div>

          {/* Mode Toggle & Mode Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div
              role="group"
              aria-label="Data source mode"
              className="inline-flex rounded-lg border border-slate-700/60 bg-[#0b192f] p-1"
            >
              <button
                type="button"
                onClick={() => eco.setMode('demo')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  eco.mode === 'demo'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Demo Mode
              </button>
              <button
                type="button"
                onClick={() => eco.setMode('live')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  eco.mode === 'live'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Live Mode
              </button>
            </div>

            {eco.mode === 'demo' ? (
              <>
                <label className="sr-only" htmlFor="demo-preset-select">
                  Demo scenario preset
                </label>
                <select
                  id="demo-preset-select"
                  value={eco.demoPreset}
                  onChange={(e) => eco.setDemoPreset(e.target.value as DemoPreset)}
                  className="min-h-[34px] rounded-lg border border-slate-700/70 bg-[#0b192f] px-2.5 py-1.5 text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
                >
                  <option value="normal">Sample: Typical</option>
                  <option value="spike">Sample: Sudden spike</option>
                  <option value="gradual">Sample: Gradual rise</option>
                  <option value="recovering">Sample: Recovering</option>
                  <option value="warm">Sample: Attention</option>
                  <option value="elevated">Sample: High reading</option>
                </select>
                <button
                  type="button"
                  onClick={() => eco.setDemoPaused((p) => !p)}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700/70 bg-[#0b192f] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800/80 transition-colors whitespace-nowrap"
                >
                  {eco.demoPaused ? (
                    <>
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>Resume</span>
                    </>
                  ) : (
                    <>
                      <Pause className="h-3 w-3" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleClearDemoValues}
                  disabled={eco.demoHistoryCount === 0}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700/70 bg-[#0b192f] px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-rose-500/40 hover:text-rose-300 disabled:cursor-not-allowed disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Clear demo</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={eco.fetchLiveLatest}
                disabled={eco.isPollingNow}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700/70 bg-[#0b192f] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800/80 transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3 w-3 ${eco.isPollingNow ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            )}
          </div>
        </section>

        {/* Live Mode Error Banner */}
        {eco.mode === 'live' && eco.liveError && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-rose-500/35 bg-rose-500/[0.08] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5 text-sm text-rose-100">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-medium">Unable to reach ESP32 Flask backend</p>
                <p className="text-xs text-rose-200/85 leading-relaxed">{eco.liveError}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/40 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/15 transition-colors whitespace-nowrap"
              >
                <SettingsIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Configure URL</span>
              </button>
              <button
                type="button"
                onClick={() => eco.setMode('demo')}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 transition-colors whitespace-nowrap"
              >
                Use Demo Mode
              </button>
            </div>
          </div>
        )}

        {/* Active View */}
        {activeTab === 'overview' && (
          <OverviewSection
            mode={eco.mode}
            reading={eco.currentReading}
            thresholds={eco.thresholds}
            lastUpdated={eco.lastUpdated}
            analytics={eco.analytics}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'analysis' && (
          <AnalysisSection
            mode={eco.mode}
            history={eco.activeHistory}
            thresholds={eco.thresholds}
            analytics={eco.analytics}
            onLogIntervention={eco.logIntervention}
            onDeleteIntervention={eco.deleteIntervention}
            onResetDemoData={handleResetDemoValues}
            onClearDemoValues={handleClearDemoValues}
            onSwitchToDemo={() => eco.setMode('demo')}
          />
        )}

        {activeTab === 'history' && (
          <HistorySection
            mode={eco.mode}
            history={eco.activeHistory}
            thresholds={eco.thresholds}
            isFetchingHistory={eco.isFetchingHistory}
            historyFetchNote={eco.historyFetchNote}
            onFetchBackendHistory={eco.fetchLiveHistory}
            onResetDemoHistory={handleResetDemoValues}
            onClearDemoValues={handleClearDemoValues}
            onExportCsv={handleExportCsv}
            onSwitchToDemo={() => eco.setMode('demo')}
          />
        )}

        {activeTab === 'awareness' && (
          <AwarenessSection
            mode={eco.mode}
            reading={eco.currentReading}
            thresholds={eco.thresholds}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsSection
            mode={eco.mode}
            alerts={eco.activeAlerts}
            onClearAlerts={eco.clearCurrentAlerts}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsSection
            mode={eco.mode}
            onChangeMode={eco.setMode}
            backendUrl={eco.backendUrl}
            onSaveBackendUrl={eco.setBackendUrl}
            thresholds={eco.thresholds}
            onSaveThresholds={eco.setThresholds}
            onResetThresholds={eco.resetThresholds}
            detectionConfig={eco.detectionConfig}
            onSaveDetectionConfig={eco.setDetectionConfig}
            onResetDetectionConfig={eco.resetDetectionConfig}
            eventSyncEnabled={eco.eventSyncEnabled}
            onToggleEventSync={eco.setEventSyncEnabled}
            syncMessage={eco.syncMessage}
            onSyncEventsNow={eco.syncEventsToBackend}
            onTestConnection={eco.testBackendConnection}
            onClearLiveHistory={eco.clearLiveHistory}
            liveHistoryCount={eco.liveHistoryCount}
            onClearDemoValues={handleClearDemoValues}
            onResetDemoValues={handleResetDemoValues}
            demoHistoryCount={eco.demoHistoryCount}
          />
        )}
      </main>

      <footer className="mt-12 border-t border-slate-700/35 bg-[#071120]">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-5 text-xs text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span>EcoSense · Environmental awareness dashboard for ESP32 (DHT11, MQ-135, KY-038)</span>
          <span>Prototype thresholds only — not certified safety or medical instruments</span>
        </div>
      </footer>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 rounded-lg border border-cyan-500/40 bg-[#0b192f] px-4 py-2.5 text-xs font-medium text-cyan-100 shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
