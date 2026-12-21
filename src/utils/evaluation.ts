import {
  SENSOR_KEYS,
  SENSOR_METADATA,
  type AppMode,
  type SensorKey,
  type SensorReading,
  type StatusLevel,
  type ThresholdConfig,
} from '../types/sensor';

export function evaluateSensorStatus(
  key: SensorKey,
  value: number | null | undefined,
  thresholds: ThresholdConfig
): StatusLevel {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return 'unavailable';
  }
  const pair = thresholds[key];
  if (value >= pair.warning) return 'warning';
  if (value >= pair.attention) return 'attention';
  return 'normal';
}

export function getOverallStatus(
  reading: SensorReading | null,
  thresholds: ThresholdConfig
): StatusLevel {
  if (!reading) return 'unavailable';
  let hasAnyValue = false;
  let worst: StatusLevel = 'normal';

  for (const key of SENSOR_KEYS) {
    const level = evaluateSensorStatus(key, reading[key], thresholds);
    if (level === 'unavailable') continue;
    hasAnyValue = true;
    if (level === 'warning') return 'warning';
    if (level === 'attention') worst = 'attention';
  }

  return hasAnyValue ? worst : 'unavailable';
}

export function getStatusLabel(level: StatusLevel): string {
  switch (level) {
    case 'normal':
      return 'Normal';
    case 'attention':
      return 'Needs attention';
    case 'warning':
      return 'High reading';
    case 'unavailable':
      return 'No data';
  }
}

export function getStatusDescription(level: StatusLevel): string {
  switch (level) {
    case 'normal':
      return 'All available sensor readings are below prototype attention thresholds.';
    case 'attention':
      return 'One or more readings are above the attention threshold. Consider simple checks such as improving airflow or reducing noise.';
    case 'warning':
      return 'One or more readings are above the prototype warning threshold. Check your surroundings and ventilation promptly.';
    case 'unavailable':
      return 'Waiting for sensor readings from the configured source.';
  }
}

export interface AwarenessSuggestion {
  sensor: SensorKey;
  level: StatusLevel;
  title: string;
  guidance: string;
  action: string;
}

export function getAwarenessSuggestions(
  reading: SensorReading | null,
  thresholds: ThresholdConfig
): AwarenessSuggestion[] {
  const tempStatus = evaluateSensorStatus('temperature', reading?.temperature, thresholds);
  const humStatus = evaluateSensorStatus('humidity', reading?.humidity, thresholds);
  const gasStatus = evaluateSensorStatus('gas', reading?.gas, thresholds);
  const noiseStatus = evaluateSensorStatus('noise', reading?.noise, thresholds);

  const items: AwarenessSuggestion[] = [
    {
      sensor: 'temperature',
      level: tempStatus,
      title:
        tempStatus === 'warning'
          ? 'Temperature reading is high'
          : tempStatus === 'attention'
          ? 'Temperature is warming up'
          : tempStatus === 'normal'
          ? 'Temperature is within prototype range'
          : 'Temperature data unavailable',
      guidance:
        tempStatus === 'warning'
          ? 'Stay in a cooler, shaded, or ventilated space, drink water regularly, and reduce direct heat sources if possible.'
          : tempStatus === 'attention'
          ? 'Consider opening windows, turning on a fan, or shifting to a cooler area if the room feels warm.'
          : tempStatus === 'normal'
          ? 'Ambient temperature looks comfortable according to your current prototype settings.'
          : 'Check that the DHT11 sensor is connected and sending temperature values.',
      action:
        tempStatus === 'warning'
          ? 'Move to a cooler area'
          : tempStatus === 'attention'
          ? 'Increase airflow'
          : tempStatus === 'normal'
          ? 'Maintain normal airflow'
          : 'Verify sensor feed',
    },
    {
      sensor: 'humidity',
      level: humStatus,
      title:
        humStatus === 'warning'
          ? 'Humidity reading is high'
          : humStatus === 'attention'
          ? 'Humidity is elevated'
          : humStatus === 'normal'
          ? 'Humidity is within prototype range'
          : 'Humidity data unavailable',
      guidance:
        humStatus === 'warning'
          ? 'Improve cross-ventilation, use an exhaust fan or dehumidifier if available, and check for damp sources indoors.'
          : humStatus === 'attention'
          ? 'Allow fresh air to circulate to prevent the room from feeling stuffy or trapping moisture.'
          : humStatus === 'normal'
          ? 'Moisture levels are within your configured normal range.'
          : 'Check that the DHT11 sensor is sending humidity values.',
      action:
        humStatus === 'warning'
          ? 'Improve ventilation'
          : humStatus === 'attention'
          ? 'Open windows or vents'
          : humStatus === 'normal'
          ? 'Keep routine ventilation'
          : 'Verify sensor feed',
    },
    {
      sensor: 'gas',
      level: gasStatus,
      title:
        gasStatus === 'warning'
          ? 'Raw gas sensor reading is high'
          : gasStatus === 'attention'
          ? 'Raw gas sensor reading is elevated'
          : gasStatus === 'normal'
          ? 'Raw gas reading is stable'
          : 'Gas sensor data unavailable',
      guidance:
        gasStatus === 'warning'
          ? 'Open doors and windows for ventilation and move away from any suspected source such as smoke, cleaning sprays, or cooking fumes. The MQ-135 cannot identify specific hazardous gases.'
          : gasStatus === 'attention'
          ? 'Check nearby ventilation and be aware of aerosols, incense, smoke, or strong odours near the sensor.'
          : gasStatus === 'normal'
          ? 'The un-calibrated MQ-135 reading is below your prototype attention threshold. This does not certify air safety.'
          : 'Check that the MQ-135 analog output is connected and transmitting.',
      action:
        gasStatus === 'warning'
          ? 'Ventilate & step away'
          : gasStatus === 'attention'
          ? 'Check room ventilation'
          : gasStatus === 'normal'
          ? 'Continue monitoring'
          : 'Verify sensor feed',
    },
    {
      sensor: 'noise',
      level: noiseStatus,
      title:
        noiseStatus === 'warning'
          ? 'Relative noise reading is high'
          : noiseStatus === 'attention'
          ? 'Relative noise reading is elevated'
          : noiseStatus === 'normal'
          ? 'Relative noise reading is moderate'
          : 'Noise sensor data unavailable',
      guidance:
        noiseStatus === 'warning'
          ? 'Consider moving to a quieter environment or lowering nearby audio sources to rest your ears. Note that KY-038 reports relative sound levels, not certified decibels.'
          : noiseStatus === 'attention'
          ? 'Background sound is elevated. Reducing volume or stepping away briefly can help maintain focus and comfort.'
          : noiseStatus === 'normal'
          ? 'Relative sound activity is below your configured attention threshold.'
          : 'Check that the KY-038 sensor is connected and transmitting.',
      action:
        noiseStatus === 'warning'
          ? 'Find a quieter space'
          : noiseStatus === 'attention'
          ? 'Reduce nearby sound'
          : noiseStatus === 'normal'
          ? 'Keep steady baseline'
          : 'Verify sensor feed',
    },
  ];

  // Prioritize active warnings/attention first
  const priority: Record<StatusLevel, number> = {
    warning: 0,
    attention: 1,
    normal: 2,
    unavailable: 3,
  };
  return items.sort((a, b) => priority[a.level] - priority[b.level]);
}

function toNumberOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function parseBackendReading(raw: unknown, source: AppMode, index = 0): SensorReading | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const temperature = toNumberOrNull(obj.temperature);
  const humidity = toNumberOrNull(obj.humidity);
  const gas = toNumberOrNull(obj.gas);
  const noise = toNumberOrNull(obj.noise);

  if (temperature === null && humidity === null && gas === null && noise === null) {
    return null;
  }

  let timestamp = new Date().toISOString();
  if (typeof obj.timestamp === 'string' && obj.timestamp.trim() !== '') {
    const parsedDate = new Date(obj.timestamp);
    if (!Number.isNaN(parsedDate.getTime())) {
      timestamp = parsedDate.toISOString();
    }
  } else if (typeof obj.timestamp === 'number' && Number.isFinite(obj.timestamp)) {
    const ms = obj.timestamp > 1e12 ? obj.timestamp : obj.timestamp * 1000;
    const parsedDate = new Date(ms);
    if (!Number.isNaN(parsedDate.getTime())) {
      timestamp = parsedDate.toISOString();
    }
  }

  return {
    id: `${source}-${timestamp}-${index}`,
    timestamp,
    temperature,
    humidity,
    gas,
    noise,
    source,
  };
}

export function formatSensorValue(key: SensorKey, value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  const decimals = SENSOR_METADATA[key].decimals;
  return value.toFixed(decimals);
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function exportReadingsToCsv(
  readings: SensorReading[],
  thresholds: ThresholdConfig,
  mode: AppMode
): boolean {
  if (readings.length === 0) return false;

  const headers = [
    'Timestamp (ISO)',
    'Source',
    'Temperature (C)',
    'Humidity (%)',
    'Gas Sensor (MQ-135 raw)',
    'Relative Noise (KY-038 raw)',
    'Overall Status',
  ];

  const rows = readings.map((r) => {
    const status = getStatusLabel(getOverallStatus(r, thresholds));
    return [
      r.timestamp,
      r.source === 'demo' ? 'Demo Sample' : 'Live Hardware',
      r.temperature ?? '',
      r.humidity ?? '',
      r.gas ?? '',
      r.noise ?? '',
      `"${status}"`,
    ].join(',');
  });

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `ecosense-${mode}-readings-${stamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export function normalizeBackendUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  return trimmed;
}
