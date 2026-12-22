
export type SensorKey = 'temperature' | 'humidity' | 'gas' | 'noise';

export type StatusLevel = 'normal' | 'attention' | 'warning' | 'unavailable';

export type AppMode = 'demo' | 'live';

export type ConnectionState = 'connected' | 'disconnected' | 'demo';

export type ActiveTab =
  | 'overview'
  | 'history'
  | 'analysis'
  | 'awareness'
  | 'alerts'
  | 'settings';

export type DemoPreset = 'normal' | 'warm' | 'elevated' | 'spike' | 'gradual' | 'recovering';

export type InterventionActionType =
  | 'opened_windows'
  | 'fan_exhaust'
  | 'moved_source'
  | 'cooled_room'
  | 'reduced_noise'
  | 'custom';

export interface InterventionRecord {
  id: string;
  actionType: InterventionActionType;
  label: string;
  targetSensor: SensorKey;
  timestamp: string;
  notes?: string;
  eventId?: string;
  source: AppMode;
}

export const INTERVENTION_OPTIONS: {
  id: InterventionActionType;
  label: string;
  defaultSensor: SensorKey;
}[] = [
  { id: 'opened_windows', label: 'Opened windows', defaultSensor: 'gas' },
  { id: 'fan_exhaust', label: 'Turned on fan / exhaust', defaultSensor: 'gas' },
  { id: 'moved_source', label: 'Moved away from source', defaultSensor: 'gas' },
  { id: 'cooled_room', label: 'Turned on cooling / AC', defaultSensor: 'temperature' },
  { id: 'reduced_noise', label: 'Reduced nearby noise', defaultSensor: 'noise' },
  { id: 'custom', label: 'Custom action', defaultSensor: 'gas' },
];

export interface SensorReading {
  id: string;
  timestamp: string;
  temperature: number | null;
  humidity: number | null;
  gas: number | null;
  noise: number | null;
  source: AppMode;
}

export interface ThresholdPair {
  attention: number;
  warning: number;
}

export type ThresholdConfig = Record<SensorKey, ThresholdPair>;

export interface AlertEvent {
  id: string;
  sensor: SensorKey;
  sensorLabel: string;
  value: number;
  unit: string;
  level: 'attention' | 'warning';
  timestamp: string;
  source: AppMode;
  eventId?: string;
  eventType?: 'threshold' | 'spike' | 'gradual';
  summary?: string;
}

export interface EventDetectionConfig {
  /** Minimum MQ-135 jump above recent baseline (raw units) to flag a sudden spike */
  gasSpikeDelta: number;

  /** Minimum MQ-135 percent jump above recent baseline (%) to flag a sudden spike */
  gasSpikePercent: number;

  /** Minimum MQ-135 net rise over window (raw units) to flag a gradual increase */
  gradualGasRise: number;

  /** Minimum number of consecutive readings needed for gradual trend detection */
  gradualMinReadings: number;

  /** Minimum linear regression fit (R², 0–100%) to distinguish steady drift from noise */
  gradualMinFitPct: number;
}

/**
 * Preliminary prototype detection settings.
 * These are tuned for the currently observed MQ-135 raw readings,
 * not certified air-quality or gas-concentration limits.
 */
export const DEFAULT_DETECTION_CONFIG: EventDetectionConfig = {
  gasSpikeDelta: 8,
  gasSpikePercent: 20,
  gradualGasRise: 8,
  gradualMinReadings: 6,
  gradualMinFitPct: 58,
};

export interface SensorMeta {
  key: SensorKey;
  label: string;
  module: string;
  unit: string;
  shortUnit: string;
  decimals: number;
  minDisplay: number;
  maxDisplay: number;
  note: string;
}

export const SENSOR_METADATA: Record<SensorKey, SensorMeta> = {
  temperature: {
    key: 'temperature',
    label: 'Temperature',
    module: 'DHT11',
    unit: '°C',
    shortUnit: '°C',
    decimals: 1,
    minDisplay: 10,
    maxDisplay: 50,
    note: 'Ambient air temperature reading.',
  },
  humidity: {
    key: 'humidity',
    label: 'Humidity',
    module: 'DHT11',
    unit: '%',
    shortUnit: '%',
    decimals: 0,
    minDisplay: 0,
    maxDisplay: 100,
    note: 'Relative air moisture percentage.',
  },
  gas: {
    key: 'gas',
    label: 'Gas Sensor',
    module: 'MQ-135',
    unit: 'raw units',
    shortUnit: 'raw',
    decimals: 0,
    minDisplay: 0,
    maxDisplay: 1000,
    note: 'Un-calibrated raw analog reading (not AQI).',
  },
  noise: {
    key: 'noise',
    label: 'Relative Noise',
    module: 'KY-038',
    unit: 'raw units',
    shortUnit: 'raw',
    decimals: 0,
    minDisplay: 0,
    maxDisplay: 1000,
    note: 'Relative sound sensor output (not decibels).',
  },
};

export const SENSOR_KEYS: SensorKey[] = [
  'temperature',
  'humidity',
  'gas',
  'noise',
];

export const DEFAULT_THRESHOLDS: ThresholdConfig = {
  temperature: { attention: 30, warning: 36 },
  humidity: { attention: 70, warning: 85 },

  // Preliminary MQ-135 baseline: approximately 22–45 raw units.
  // These thresholds are experimental prototype settings only.
  gas: { attention: 46, warning: 55 },

  noise: { attention: 400, warning: 650 },
};

export const DEFAULT_BACKEND_URL = 'http://localhost:5000';

export const POLL_INTERVAL_MS = 3000;
