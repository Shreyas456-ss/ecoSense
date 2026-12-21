import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_BACKEND_URL,
  DEFAULT_THRESHOLDS,
  POLL_INTERVAL_MS,
  SENSOR_KEYS,
  SENSOR_METADATA,
  type AlertEvent,
  type AppMode,
  type ConnectionState,
  type DemoPreset,
  type SensorReading,
  type ThresholdConfig,
} from '../types/sensor';
import { createInitialDemoHistory, generateDemoReading } from '../utils/demoGenerator';
import {
  evaluateSensorStatus,
  normalizeBackendUrl,
  parseBackendReading,
} from '../utils/evaluation';

const STORAGE_KEYS = {
  mode: 'ecosense_mode_v1',
  backendUrl: 'ecosense_backend_url_v1',
  thresholds: 'ecosense_thresholds_v1',
  demoAlerts: 'ecosense_demo_alerts_v1',
  liveAlerts: 'ecosense_live_alerts_v1',
  liveHistory: 'ecosense_live_history_v1',
};

const MAX_HISTORY_POINTS = 300;
const MAX_ALERTS = 150;
// Avoid flooding alert log while a sensor stays continuously elevated
const ALERT_COOLDOWN_MS = 20_000;

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function buildInitialDemoAlerts(history: SensorReading[], thresholds: ThresholdConfig): AlertEvent[] {
  const events: AlertEvent[] = [];
  for (const r of history) {
    for (const key of SENSOR_KEYS) {
      const val = r[key];
      const level = evaluateSensorStatus(key, val, thresholds);
      if ((level === 'attention' || level === 'warning') && val !== null) {
        const alreadyRecent = events.some(
          (e) =>
            e.sensor === key &&
            e.level === level &&
            Math.abs(new Date(r.timestamp).getTime() - new Date(e.timestamp).getTime()) < 60_000
        );
        if (!alreadyRecent) {
          events.unshift({
            id: `demo-alert-${key}-${r.timestamp}`,
            sensor: key,
            sensorLabel: SENSOR_METADATA[key].label,
            value: val,
            unit: SENSOR_METADATA[key].shortUnit,
            level,
            timestamp: r.timestamp,
            source: 'demo',
          });
        }
      }
    }
  }
  return events.slice(0, MAX_ALERTS);
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  sample?: SensorReading | null;
}

export function useEcoSenseData() {
  const [mode, setModeState] = useState<AppMode>(() => {
    const saved = readStorage<string>(STORAGE_KEYS.mode, 'demo');
    return saved === 'live' ? 'live' : 'demo';
  });

  const [backendUrl, setBackendUrlState] = useState<string>(() =>
    readStorage<string>(STORAGE_KEYS.backendUrl, DEFAULT_BACKEND_URL)
  );

  const [thresholds, setThresholdsState] = useState<ThresholdConfig>(() => {
    const saved = readStorage<ThresholdConfig | null>(STORAGE_KEYS.thresholds, null);
    if (!saved) return DEFAULT_THRESHOLDS;
    return {
      temperature: saved.temperature ?? DEFAULT_THRESHOLDS.temperature,
      humidity: saved.humidity ?? DEFAULT_THRESHOLDS.humidity,
      gas: saved.gas ?? DEFAULT_THRESHOLDS.gas,
      noise: saved.noise ?? DEFAULT_THRESHOLDS.noise,
    };
  });

  // Demo Mode state (strictly isolated from Live Mode)
  const [demoHistory, setDemoHistory] = useState<SensorReading[]>(() => createInitialDemoHistory(24));
  const [demoPreset, setDemoPreset] = useState<DemoPreset>('normal');
  const [demoPaused, setDemoPaused] = useState(false);
  const [demoAlerts, setDemoAlerts] = useState<AlertEvent[]>(() => {
    const saved = readStorage<AlertEvent[] | null>(STORAGE_KEYS.demoAlerts, null);
    return saved && Array.isArray(saved) ? saved : [];
  });

  // Live Mode state (strictly isolated from Demo Mode)
  const [liveHistory, setLiveHistory] = useState<SensorReading[]>(() => {
    const saved = readStorage<SensorReading[] | null>(STORAGE_KEYS.liveHistory, null);
    return saved && Array.isArray(saved) ? saved : [];
  });
  const [liveLatest, setLiveLatest] = useState<SensorReading | null>(null);
  const [liveAlerts, setLiveAlerts] = useState<AlertEvent[]>(() => {
    const saved = readStorage<AlertEvent[] | null>(STORAGE_KEYS.liveAlerts, null);
    return saved && Array.isArray(saved) ? saved : [];
  });
  const [liveConnected, setLiveConnected] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveLastUpdated, setLiveLastUpdated] = useState<string | null>(null);
  const [isFetchingHistory, setIsFetchingHistory] = useState(false);
  const [historyFetchNote, setHistoryFetchNote] = useState<string | null>(null);
  const [isPollingNow, setIsPollingNow] = useState(false);

  const lastAlertTrackerRef = useRef<Record<string, { level: string; time: number }>>({});
  const seededDemoAlertsRef = useRef(false);

  // Seed initial demo alerts once from initial demo history if none saved
  useEffect(() => {
    if (!seededDemoAlertsRef.current) {
      seededDemoAlertsRef.current = true;
      if (demoAlerts.length === 0 && demoHistory.length > 0) {
        const seeded = buildInitialDemoAlerts(demoHistory, thresholds);
        if (seeded.length > 0) {
          setDemoAlerts(seeded);
          writeStorage(STORAGE_KEYS.demoAlerts, seeded);
        }
      }
    }
  }, [demoAlerts.length, demoHistory, thresholds]);

  const recordAlertsForReading = useCallback(
    (reading: SensorReading, currentThresholds: ThresholdConfig) => {
      const targetMode = reading.source;
      const nowMs = new Date(reading.timestamp).getTime();
      const newEvents: AlertEvent[] = [];

      for (const key of SENSOR_KEYS) {
        const value = reading[key];
        const level = evaluateSensorStatus(key, value, currentThresholds);
        const trackerKey = `${targetMode}:${key}`;

        if ((level === 'attention' || level === 'warning') && value !== null) {
          const prev = lastAlertTrackerRef.current[trackerKey];
          const shouldLog =
            !prev || prev.level !== level || nowMs - prev.time >= ALERT_COOLDOWN_MS;

          if (shouldLog) {
            lastAlertTrackerRef.current[trackerKey] = { level, time: nowMs };
            newEvents.push({
              id: `${targetMode}-${key}-${reading.timestamp}-${Math.random().toString(36).slice(2, 6)}`,
              sensor: key,
              sensorLabel: SENSOR_METADATA[key].label,
              value,
              unit: SENSOR_METADATA[key].shortUnit,
              level,
              timestamp: reading.timestamp,
              source: targetMode,
            });
          }
        } else if (level === 'normal') {
          delete lastAlertTrackerRef.current[trackerKey];
        }
      }

      if (newEvents.length === 0) return;

      if (targetMode === 'demo') {
        setDemoAlerts((prev) => {
          const next = [...newEvents, ...prev].slice(0, MAX_ALERTS);
          writeStorage(STORAGE_KEYS.demoAlerts, next);
          return next;
        });
      } else {
        setLiveAlerts((prev) => {
          const next = [...newEvents, ...prev].slice(0, MAX_ALERTS);
          writeStorage(STORAGE_KEYS.liveAlerts, next);
          return next;
        });
      }
    },
    []
  );

  const setMode = useCallback((nextMode: AppMode) => {
    setModeState(nextMode);
    writeStorage(STORAGE_KEYS.mode, nextMode);
    if (nextMode === 'live') {
      setLiveError(null);
    }
  }, []);

  const setBackendUrl = useCallback((url: string) => {
    const cleaned = normalizeBackendUrl(url);
    setBackendUrlState(cleaned);
    writeStorage(STORAGE_KEYS.backendUrl, cleaned);
    setLiveConnected(false);
    setLiveError(null);
  }, []);

  const setThresholds = useCallback((next: ThresholdConfig) => {
    setThresholdsState(next);
    writeStorage(STORAGE_KEYS.thresholds, next);
  }, []);

  const resetThresholds = useCallback(() => {
    setThresholdsState(DEFAULT_THRESHOLDS);
    writeStorage(STORAGE_KEYS.thresholds, DEFAULT_THRESHOLDS);
  }, []);

  const clearCurrentAlerts = useCallback(() => {
    if (mode === 'demo') {
      setDemoAlerts([]);
      writeStorage(STORAGE_KEYS.demoAlerts, []);
    } else {
      setLiveAlerts([]);
      writeStorage(STORAGE_KEYS.liveAlerts, []);
    }
  }, [mode]);

  const clearDemoAndRegenerate = useCallback(() => {
    const fresh = createInitialDemoHistory(24);
    setDemoHistory(fresh);
    const seeded = buildInitialDemoAlerts(fresh, thresholds);
    setDemoAlerts(seeded);
    writeStorage(STORAGE_KEYS.demoAlerts, seeded);
    setDemoPreset('normal');
  }, [thresholds]);

  // Demo Mode interval (matches 3s live cadence)
  useEffect(() => {
    if (mode !== 'demo' || demoPaused) return;
    const timer = window.setInterval(() => {
      setDemoHistory((prev) => {
        const last = prev[prev.length - 1] ?? null;
        const nextReading = generateDemoReading(demoPreset, last);
        recordAlertsForReading(nextReading, thresholds);
        return [...prev, nextReading].slice(-MAX_HISTORY_POINTS);
      });
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [mode, demoPaused, demoPreset, thresholds, recordAlertsForReading]);

  // Live Mode GET /api/latest polling
  const fetchLiveLatest = useCallback(async () => {
    const base = normalizeBackendUrl(backendUrl);
    if (!base) {
      setLiveConnected(false);
      setLiveError('Backend URL is empty. Configure it in Settings.');
      return;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2800);
    setIsPollingNow(true);

    try {
      const response = await fetch(`${base}/api/latest`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} (${response.statusText || 'request failed'})`);
      }

      const data: unknown = await response.json();
      const parsed = parseBackendReading(data, 'live');

      if (!parsed) {
        setLiveConnected(true);
        setLiveError('Backend responded, but no valid sensor values were found in the JSON payload.');
        setLiveLastUpdated(new Date().toISOString());
        return;
      }

      setLiveConnected(true);
      setLiveError(null);
      setLiveLatest(parsed);
      setLiveLastUpdated(parsed.timestamp);
      recordAlertsForReading(parsed, thresholds);

      setLiveHistory((prev) => {
        const last = prev[prev.length - 1];
        if (
          last &&
          last.timestamp === parsed.timestamp &&
          last.temperature === parsed.temperature &&
          last.humidity === parsed.humidity &&
          last.gas === parsed.gas &&
          last.noise === parsed.noise
        ) {
          return prev;
        }
        const next = [...prev, parsed].slice(-MAX_HISTORY_POINTS);
        writeStorage(STORAGE_KEYS.liveHistory, next);
        return next;
      });
    } catch (err) {
      setLiveConnected(false);
      const isHttpsToHttp =
        typeof window !== 'undefined' &&
        window.location.protocol === 'https:' &&
        base.startsWith('http://');

      if (err instanceof DOMException && err.name === 'AbortError') {
        setLiveError(`Timed out waiting for ${base}/api/latest.`);
      } else if (isHttpsToHttp) {
        setLiveError(
          `Cannot reach ${base}/api/latest. Browsers block HTTP local-network requests from HTTPS pages (mixed content). Run EcoSense locally over HTTP or expose the Flask backend over HTTPS.`
        );
      } else {
        setLiveError(
          `Cannot reach ${base}/api/latest. Confirm the Flask server is running, CORS is enabled (flask-cors), and the IP address is correct.`
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsPollingNow(false);
    }
  }, [backendUrl, thresholds, recordAlertsForReading]);

  // Live Mode GET /api/history
  const fetchLiveHistory = useCallback(async () => {
    const base = normalizeBackendUrl(backendUrl);
    if (!base) {
      setHistoryFetchNote('Backend URL is empty.');
      return;
    }

    setIsFetchingHistory(true);
    setHistoryFetchNote(null);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(`${base}/api/history`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const json: unknown = await response.json();
      const rawArray = Array.isArray(json)
        ? json
        : json && typeof json === 'object' && Array.isArray((json as Record<string, unknown>).readings)
        ? ((json as Record<string, unknown>).readings as unknown[])
        : null;

      if (!rawArray) {
        setHistoryFetchNote('Unexpected /api/history format. Expected a JSON array or { readings: [...] }.');
        return;
      }

      const parsedList = rawArray
        .map((item, idx) => parseBackendReading(item, 'live', idx))
        .filter((item): item is SensorReading => item !== null)
        .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
        .slice(-MAX_HISTORY_POINTS);

      if (parsedList.length === 0) {
        setHistoryFetchNote('Backend returned 0 valid historical readings.');
        return;
      }

      setLiveHistory(parsedList);
      writeStorage(STORAGE_KEYS.liveHistory, parsedList);
      setLiveLatest(parsedList[parsedList.length - 1]);
      setLiveLastUpdated(parsedList[parsedList.length - 1].timestamp);
      setHistoryFetchNote(`Loaded ${parsedList.length} readings from backend.`);
    } catch {
      setHistoryFetchNote(`Could not fetch ${base}/api/history. Make sure the Flask backend is reachable and allows CORS.`);
    } finally {
      window.clearTimeout(timeoutId);
      setIsFetchingHistory(false);
    }
  }, [backendUrl]);

  // Trigger Live polling every 3 seconds when in Live Mode
  useEffect(() => {
    if (mode !== 'live') return;
    fetchLiveLatest();
    const timer = window.setInterval(fetchLiveLatest, POLL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [mode, fetchLiveLatest]);

  // Test arbitrary backend URL from Settings
  const testBackendConnection = useCallback(async (urlToTest: string): Promise<ConnectionTestResult> => {
    const base = normalizeBackendUrl(urlToTest);
    if (!base) {
      return { ok: false, message: 'Please enter a backend URL first.' };
    }
    try {
      new URL(base);
    } catch {
      return { ok: false, message: 'Invalid URL format. Include http:// or https://.' };
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3500);
    try {
      const response = await fetch(`${base}/api/latest`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          ok: false,
          message: `Server replied with HTTP ${response.status}. Check your /api/latest route.`,
        };
      }
      const data: unknown = await response.json();
      const parsed = parseBackendReading(data, 'live');
      if (!parsed) {
        return {
          ok: false,
          message: 'Connected, but JSON did not contain temperature, humidity, gas, or noise values.',
        };
      }
      return {
        ok: true,
        message: 'Successfully connected and received valid sensor data.',
        sample: parsed,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, message: 'Connection timed out after 3.5 seconds.' };
      }
      return {
        ok: false,
        message: 'Unable to reach backend. Check the laptop IP, Flask server status, CORS headers, or HTTP/HTTPS mismatch.',
      };
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, []);

  const connectionState: ConnectionState =
    mode === 'demo' ? 'demo' : liveConnected ? 'connected' : 'disconnected';

  const currentReading: SensorReading | null =
    mode === 'demo' ? demoHistory[demoHistory.length - 1] ?? null : liveLatest;

  const activeHistory: SensorReading[] = mode === 'demo' ? demoHistory : liveHistory;
  const activeAlerts: AlertEvent[] = mode === 'demo' ? demoAlerts : liveAlerts;
  const lastUpdated: string | null =
    mode === 'demo' ? currentReading?.timestamp ?? null : liveLastUpdated;

  const clearLiveHistory = useCallback(() => {
    setLiveHistory([]);
    setLiveLatest(null);
    writeStorage(STORAGE_KEYS.liveHistory, []);
  }, []);

  return {
    mode,
    setMode,
    connectionState,
    backendUrl,
    setBackendUrl,
    thresholds,
    setThresholds,
    resetThresholds,
    currentReading,
    activeHistory,
    liveHistoryCount: liveHistory.length,
    activeAlerts,
    lastUpdated,
    liveError,
    isPollingNow,
    isFetchingHistory,
    historyFetchNote,
    fetchLiveLatest,
    fetchLiveHistory,
    testBackendConnection,
    clearCurrentAlerts,
    clearLiveHistory,
    demoPreset,
    setDemoPreset,
    demoPaused,
    setDemoPaused,
    clearDemoAndRegenerate,
  };
}
