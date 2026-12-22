import {
  DEFAULT_DETECTION_CONFIG,
  SENSOR_KEYS,
  SENSOR_METADATA,
  type EventDetectionConfig,
  type InterventionRecord,
  type SensorKey,
  type SensorReading,
  type ThresholdConfig,
} from '../types/sensor';
import { evaluateSensorStatus, formatTime } from './evaluation';

export type FingerprintId =
  | 'sharp_gas_surge'
  | 'gradual_buildup'
  | 'thermal_moisture'
  | 'combined_activity'
  | 'acoustic_surge'
  | 'multi_sensor';

export interface SensorDeltaProfile {
  key: SensorKey;
  label: string;
  unit: string;
  baseline: number | null;
  peak: number | null;
  delta: number | null;
  /** Normalized 0..100 intensity of upward shift relative to prototype threshold span */
  normalizedScore: number;
}

export interface EventFingerprint {
  id: FingerprintId;
  name: string;
  confidence: 'High' | 'Moderate' | 'Low';
  summary: string;
  possibleTriggers: string[];
  basis: string;
  recoveryPattern: string;
  signature: SensorDeltaProfile[];
}

export interface SuddenSpikeEvent {
  id: string;
  sensor: SensorKey;
  sensorLabel: string;
  unit: string;
  startTime: string;
  peakTime: string;
  baselineValue: number;
  peakValue: number;
  delta: number;
  percentChange: number;
  ratePerMinute: number;
  windowReadings: number;
}

export interface TrendChartPoint {
  time: string;
  actual: number | null;
  trend: number;
}

export interface GradualIncreaseEvent {
  id: string;
  sensor: SensorKey;
  sensorLabel: string;
  unit: string;
  startTime: string;
  endTime: string;
  startValue: number;
  endValue: number;
  netChange: number;
  percentChange: number;
  slopePerMinute: number;
  consistencyPct: number; // R^2 * 100
  sampleCount: number;
  isOngoing: boolean;
  series: TrendChartPoint[];
}

export type EpisodeTypeLabel = 'Sudden spike' | 'Gradual increase' | 'Mixed onset';

export interface PollutionEpisode {
  /** Internal stable key based on start timestamp */
  id: string;
  /** Sequential human-readable event ID, e.g. ECO-EVT-0001 */
  eventId: string;
  status: 'active' | 'recovered';
  startTime: string;
  peakTime: string;
  endTime: string | null;
  durationSeconds: number;
  timeToPeakSeconds: number;
  recoveryDurationSeconds: number | null;
  recoveryPercent: number;
  recoveryPattern: string;
  peakLevel: 'attention' | 'warning';
  primarySensor: SensorKey;
  involvedSensors: SensorKey[];
  onsetType: 'sudden' | 'gradual' | 'mixed';
  eventTypeLabel: EpisodeTypeLabel;
  initialPrimaryValue: number | null;
  peakPrimaryValue: number | null;
  rateOfIncreasePerMin: number | null;
  percentIncrease: number | null;
  explanation: string;
  baseline: Record<SensorKey, number | null>;
  peak: Record<SensorKey, number | null>;
  endOrCurrent: Record<SensorKey, number | null>;
  fingerprint: EventFingerprint;
  readingCount: number;
}

/** Strictly observational outcomes — never asserts causation */
export type InterventionVerdict =
  | 'decreased'
  | 'slight_decrease'
  | 'similar'
  | 'increased'
  | 'pending';

export interface InterventionComparisonPoint {
  label: string;
  value: number;
  phase: 'before' | 'after';
}

export interface InterventionEvaluation {
  intervention: InterventionRecord;
  verdict: InterventionVerdict;
  verdictLabel: string;
  explanation: string;
  preBaseline: number | null;
  postValue: number | null;
  delta: number | null;
  percentChange: number | null;
  returnedToNormal: boolean;
  readingsAfterCount: number;
  elapsedSeconds: number;
  otherDeltas: { key: SensorKey; label: string; unit: string; delta: number | null }[];
  comparisonSeries: InterventionComparisonPoint[];
}

export interface AnalyticsSummary {
  episodes: PollutionEpisode[];
  spikes: SuddenSpikeEvent[];
  gradualTrends: GradualIncreaseEvent[];
  interventions: InterventionEvaluation[];
  activeEpisode: PollutionEpisode | null;
  totalEvents: number;
  spikeEventsCount: number;
  gradualEventsCount: number;
  activeEventsCount: number;
  recoveredCount: number;
  avgDurationSeconds: number | null;
  avgRecoverySeconds: number | null;
  decreasedInterventionsCount: number;
}

// Secondary sensor spike defaults (gas uses configurable EventDetectionConfig)
const SECONDARY_SPIKE_STEP_DELTA: Record<SensorKey, number> = {
  gas: DEFAULT_DETECTION_CONFIG.gasSpikeDelta,
  temperature: 2.5,
  humidity: 8,
  noise: 160,
};

const SECONDARY_SPIKE_WINDOW_DELTA: Record<SensorKey, number> = {
  gas: 100,
  temperature: 3.5,
  humidity: 12,
  noise: 240,
};

const SECONDARY_GRADUAL_NET_MIN: Record<SensorKey, number> = {
  gas: DEFAULT_DETECTION_CONFIG.gradualGasRise,
  temperature: 1.8,
  humidity: 7,
  noise: 110,
};

// Reference span used solely to normalize the 4-sensor visual fingerprint bar (0..100%)
const SIGNATURE_FULL_SPAN: Record<SensorKey, number> = {
  gas: 260,
  temperature: 8,
  humidity: 25,
  noise: 320,
};

function msOf(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function computeLinearRegression(points: { x: number; y: number }[]): {
  slope: number;
  intercept: number;
  rSquared: number;
} {
  const n = points.length;
  if (n < 2) return { slope: 0, intercept: 0, rSquared: 0 };

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumXX = 0;
  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    sumXY += p.x * p.y;
    sumXX += p.x * p.x;
  }

  const denom = n * sumXX - sumX * sumX;
  if (Math.abs(denom) < 1e-9) return { slope: 0, intercept: sumY / n, rSquared: 0 };

  const slope = (n * sumXY - sumX * sumY) / denom;
  const meanY = sumY / n;
  const intercept = (sumY - slope * sumX) / n;

  let ssTot = 0;
  let ssRes = 0;
  for (const p of points) {
    const predicted = intercept + slope * p.x;
    ssTot += (p.y - meanY) ** 2;
    ssRes += (p.y - predicted) ** 2;
  }

  const rSquared = ssTot < 1e-9 ? 0 : Math.max(0, Math.min(1, 1 - ssRes / ssTot));
  return { slope, intercept, rSquared };
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m` : `${hrs}h`;
}

export function formatEventCode(indexOneBased: number): string {
  return `ECO-EVT-${String(Math.max(1, indexOneBased)).padStart(4, '0')}`;
}

/**
 * 1. Sudden Pollution Spike Detection
 * Compares incoming MQ-135 (and secondary sensors) against recent baseline readings.
 */
export function detectSuddenSpikes(
  history: SensorReading[],
  config: EventDetectionConfig = DEFAULT_DETECTION_CONFIG
): SuddenSpikeEvent[] {
  if (history.length < 2) return [];
  const spikes: SuddenSpikeEvent[] = [];

  for (const key of SENSOR_KEYS) {
    let lastSpikeIdx = -4;
    const meta = SENSOR_METADATA[key];
    const stepDeltaMin = key === 'gas' ? config.gasSpikeDelta : SECONDARY_SPIKE_STEP_DELTA[key];
    const windowDeltaMin =
      key === 'gas' ? Math.max(config.gasSpikeDelta * 1.35, 80) : SECONDARY_SPIKE_WINDOW_DELTA[key];
    const minPct = key === 'gas' ? config.gasSpikePercent : 0;

    for (let i = 1; i < history.length; i++) {
      if (i - lastSpikeIdx < 3) continue; // group clustered jumps into one event

      const currVal = history[i][key];
      if (currVal === null) continue;

      const prev1 = history[i - 1][key];
      const delta1 = prev1 !== null ? currVal - prev1 : -Infinity;
      const pct1 = prev1 !== null && Math.abs(prev1) > 1e-6 ? (delta1 / prev1) * 100 : 0;

      let matchedStartIdx: number | null = null;
      let matchedDelta = 0;

      if (delta1 >= stepDeltaMin && (key !== 'gas' || pct1 >= minPct)) {
        matchedStartIdx = i - 1;
        matchedDelta = delta1;
      } else if (i >= 3) {
        let lowestVal = currVal;
        let lowestIdx = i;
        for (let k = Math.max(0, i - 3); k < i; k++) {
          const v = history[k][key];
          if (v !== null && v < lowestVal) {
            lowestVal = v;
            lowestIdx = k;
          }
        }
        const deltaWin = currVal - lowestVal;
        const pctWin = Math.abs(lowestVal) > 1e-6 ? (deltaWin / lowestVal) * 100 : 0;
        if (deltaWin >= windowDeltaMin && (key !== 'gas' || pctWin >= minPct)) {
          matchedStartIdx = lowestIdx;
          matchedDelta = deltaWin;
        }
      }

      if (matchedStartIdx === null) continue;

      // Advance peak index if next 1–2 samples continue surging
      let peakIdx = i;
      while (peakIdx + 1 < history.length && peakIdx - matchedStartIdx < 5) {
        const nextV = history[peakIdx + 1][key];
        const currPeak = history[peakIdx][key];
        if (nextV !== null && currPeak !== null && nextV >= currPeak + 5) {
          peakIdx++;
        } else {
          break;
        }
      }

      const startVal = history[matchedStartIdx][key] ?? currVal - matchedDelta;
      const peakVal = history[peakIdx][key] ?? currVal;
      const totalDelta = peakVal - startVal;
      const percentChange =
        Math.abs(startVal) > 1e-6 ? Math.round((totalDelta / startVal) * 100) : 0;
      const elapsedSec = Math.max(
        1,
        (msOf(history[peakIdx].timestamp) - msOf(history[matchedStartIdx].timestamp)) / 1000
      );
      const ratePerMinute = (totalDelta / elapsedSec) * 60;

      spikes.push({
        id: `spike-${key}-${history[matchedStartIdx].timestamp}`,
        sensor: key,
        sensorLabel: meta.label,
        unit: meta.shortUnit,
        startTime: history[matchedStartIdx].timestamp,
        peakTime: history[peakIdx].timestamp,
        baselineValue: Number(startVal.toFixed(meta.decimals)),
        peakValue: Number(peakVal.toFixed(meta.decimals)),
        delta: Number(totalDelta.toFixed(meta.decimals)),
        percentChange,
        ratePerMinute: Number(ratePerMinute.toFixed(key === 'temperature' ? 1 : 0)),
        windowReadings: peakIdx - matchedStartIdx + 1,
      });

      lastSpikeIdx = peakIdx;
    }
  }

  return spikes.sort((a, b) => msOf(b.peakTime) - msOf(a.peakTime));
}

/**
 * 2. Gradual Pollution Increase Detection
 * Uses ordinary least squares linear regression over a rolling window and rejects single-step spikes.
 */
export function detectGradualIncreases(
  history: SensorReading[],
  config: EventDetectionConfig = DEFAULT_DETECTION_CONFIG
): GradualIncreaseEvent[] {
  const minWindow = Math.max(4, Math.min(12, Math.round(config.gradualMinReadings)));
  if (history.length < minWindow) return [];
  const events: GradualIncreaseEvent[] = [];

  const maxWindow = Math.max(minWindow + 4, 14);
  const minR2 = Math.max(0.2, Math.min(0.95, config.gradualMinFitPct / 100));

  for (const key of SENSOR_KEYS) {
    const meta = SENSOR_METADATA[key];
    const netMin = key === 'gas' ? config.gradualGasRise : SECONDARY_GRADUAL_NET_MIN[key];
    const spikeStep = key === 'gas' ? config.gasSpikeDelta : SECONDARY_SPIKE_STEP_DELTA[key];
    let i = 0;

    while (i <= history.length - minWindow) {
      const endLimit = Math.min(history.length, i + maxWindow);
      const slice = history.slice(i, endLimit);
      const validPoints = slice
        .map((r, offset) => ({
          x: (msOf(r.timestamp) - msOf(slice[0].timestamp)) / 60_000,
          y: r[key],
          idx: i + offset,
        }))
        .filter((p): p is { x: number; y: number; idx: number } => p.y !== null);

      if (validPoints.length < Math.max(4, minWindow - 1)) {
        i += 2;
        continue;
      }

      const startV = validPoints[0].y;
      const endV = validPoints[validPoints.length - 1].y;
      const net = endV - startV;

      let maxStepJump = 0;
      for (let j = 1; j < validPoints.length; j++) {
        maxStepJump = Math.max(maxStepJump, validPoints[j].y - validPoints[j - 1].y);
      }

      const { slope, rSquared } = computeLinearRegression(validPoints);
      const isGradual =
        net >= netMin &&
        slope > 0 &&
        rSquared >= minR2 &&
        (maxStepJump < net * 0.55 || maxStepJump < spikeStep);

      if (isGradual) {
        let endIdx = validPoints[validPoints.length - 1].idx;
        let lastVal = endV;
        while (endIdx + 1 < history.length) {
          const nextV = history[endIdx + 1][key];
          if (nextV !== null && nextV >= lastVal - netMin * 0.12 && nextV >= startV + net * 0.85) {
            lastVal = Math.max(lastVal, nextV);
            endIdx++;
          } else {
            break;
          }
        }

        const fullSlice = history.slice(i, endIdx + 1);
        const startMs = msOf(fullSlice[0].timestamp);
        const fullValid = fullSlice
          .map((r) => ({
            x: (msOf(r.timestamp) - startMs) / 60_000,
            y: r[key],
          }))
          .filter((p): p is { x: number; y: number } => p.y !== null);

        const reg = computeLinearRegression(fullValid);
        const finalStart = fullValid[0].y;
        const finalEnd = fullValid[fullValid.length - 1].y;
        const finalNet = finalEnd - finalStart;
        const pctChange =
          Math.abs(finalStart) > 1e-6 ? Math.round((finalNet / finalStart) * 100) : 0;

        const series: TrendChartPoint[] = fullSlice.map((r) => {
          const xMin = (msOf(r.timestamp) - startMs) / 60_000;
          const trendVal = Number((reg.intercept + reg.slope * xMin).toFixed(meta.decimals));
          return {
            time: formatTime(r.timestamp),
            actual: r[key],
            trend: trendVal,
          };
        });

        events.push({
          id: `gradual-${key}-${history[i].timestamp}`,
          sensor: key,
          sensorLabel: meta.label,
          unit: meta.shortUnit,
          startTime: history[i].timestamp,
          endTime: history[endIdx].timestamp,
          startValue: Number(finalStart.toFixed(meta.decimals)),
          endValue: Number(finalEnd.toFixed(meta.decimals)),
          netChange: Number(finalNet.toFixed(meta.decimals)),
          percentChange: pctChange,
          slopePerMinute: Number(reg.slope.toFixed(key === 'temperature' ? 2 : 1)),
          consistencyPct: Math.round(reg.rSquared * 100),
          sampleCount: fullValid.length,
          isOngoing: endIdx >= history.length - 2,
          series,
        });

        i = endIdx + 1;
      } else {
        i += 2;
      }
    }
  }

  return events.sort((a, b) => msOf(b.endTime) - msOf(a.endTime));
}

function classifyRecoveryPattern(
  active: boolean,
  recoveryDurationSeconds: number | null,
  recoveryPercent: number
): string {
  if (active) {
    if (recoveryPercent >= 45) return 'Active · Trending down';
    return 'Active · Not recovered yet';
  }
  if (recoveryDurationSeconds === null) return 'Recovered';
  if (recoveryDurationSeconds <= 60) return 'Rapid recovery';
  if (recoveryDurationSeconds <= 180) return 'Steady recovery';
  return 'Slow / lingering recovery';
}

/**
 * 3. Pollution Event Fingerprinting (descriptive multi-sensor pattern summary)
 */
function buildFingerprint(
  baseline: Record<SensorKey, number | null>,
  peak: Record<SensorKey, number | null>,
  onsetType: 'sudden' | 'gradual' | 'mixed',
  involvedSensors: SensorKey[],
  recoveryPattern: string
): EventFingerprint {
  const signature: SensorDeltaProfile[] = SENSOR_KEYS.map((key) => {
    const meta = SENSOR_METADATA[key];
    const b = baseline[key];
    const p = peak[key];
    const delta = b !== null && p !== null ? Number((p - b).toFixed(meta.decimals)) : null;
    const positiveDelta = delta !== null ? Math.max(0, delta) : 0;
    const normalizedScore = Math.min(100, Math.round((positiveDelta / SIGNATURE_FULL_SPAN[key]) * 100));

    return {
      key,
      label: meta.label,
      unit: meta.shortUnit,
      baseline: b !== null ? Number(b.toFixed(meta.decimals)) : null,
      peak: p !== null ? Number(p.toFixed(meta.decimals)) : null,
      delta,
      normalizedScore,
    };
  });

  const scoreOf = (k: SensorKey) => signature.find((s) => s.key === k)?.normalizedScore ?? 0;
  const deltaOf = (k: SensorKey) => signature.find((s) => s.key === k)?.delta ?? 0;

  const gasS = scoreOf('gas');
  const tempS = scoreOf('temperature');
  const humS = scoreOf('humidity');
  const noiseS = scoreOf('noise');

  const basis =
    signature
      .filter((s) => s.delta !== null && s.delta > 0)
      .map((s) => `${s.label} +${s.delta} ${s.unit}`)
      .join(' · ') || 'Elevated threshold crossing';

  if (gasS >= 45 && noiseS >= 35 && involvedSensors.includes('gas') && involvedSensors.includes('noise')) {
    return {
      id: 'combined_activity',
      name: 'Combined Activity Pattern',
      confidence: gasS >= 60 && noiseS >= 50 ? 'High' : 'Moderate',
      summary: 'MQ-135 and relative noise rose together during this event window.',
      possibleTriggers: [
        'Indoor activity, appliances, or cooking',
        'Cleaning or movement near the sensor node',
        'Occupied room with reduced ventilation',
      ],
      basis,
      recoveryPattern,
      signature,
    };
  }

  if (gasS >= 38 && onsetType === 'sudden' && tempS < 35 && humS < 35) {
    return {
      id: 'sharp_gas_surge',
      name: 'Sharp Gas Surge Pattern',
      confidence: gasS >= 65 ? 'High' : 'Moderate',
      summary: 'MQ-135 jumped rapidly while temperature and humidity remained relatively steady.',
      possibleTriggers: [
        'Short burst of aerosol, spray, or vapour near the sensor',
        'Brief cooking fumes or smoke drift',
        'Local airflow shift past the MQ-135 module',
      ],
      basis,
      recoveryPattern,
      signature,
    };
  }

  if (noiseS >= 45 && gasS < 30 && tempS < 30) {
    return {
      id: 'acoustic_surge',
      name: 'Acoustic Disturbance Pattern',
      confidence: noiseS >= 70 ? 'High' : 'Moderate',
      summary: 'Relative sound reading rose noticeably while air readings stayed steady.',
      possibleTriggers: [
        'Nearby conversation, music, or appliance sound',
        'Traffic or outdoor construction noise',
        'Sudden door, fan, or equipment noise',
      ],
      basis,
      recoveryPattern,
      signature,
    };
  }

  if (tempS >= 35 && humS >= 35 && (deltaOf('temperature') >= 1.5 || deltaOf('humidity') >= 6)) {
    return {
      id: 'thermal_moisture',
      name: 'Thermal & Moisture Shift Pattern',
      confidence: tempS >= 55 && humS >= 55 ? 'High' : 'Moderate',
      summary: 'Temperature and humidity climbed together across this event.',
      possibleTriggers: [
        'Warm, humid ambient air',
        'Steam, drying clothes, or indoor moisture buildup',
        'Limited cross-ventilation',
      ],
      basis,
      recoveryPattern,
      signature,
    };
  }

  if (gasS >= 28 && (onsetType === 'gradual' || (tempS >= 20 && humS >= 20))) {
    return {
      id: 'gradual_buildup',
      name: 'Gradual Air Buildup Pattern',
      confidence: onsetType === 'gradual' ? 'High' : 'Moderate',
      summary: 'MQ-135 climbed gradually over multiple consecutive readings.',
      possibleTriggers: [
        'Stagnant air or limited ventilation in an occupied room',
        'Slow accumulation of ambient odours or cooking vapour',
        'Gradual environmental drift',
      ],
      basis,
      recoveryPattern,
      signature,
    };
  }

  return {
    id: 'multi_sensor',
    name: 'Multi-Sensor Elevation Pattern',
    confidence: involvedSensors.length >= 2 ? 'Moderate' : 'Low',
    summary: 'One or more sensors rose above prototype attention thresholds without one dominant signature.',
    possibleTriggers: [
      'General ambient change',
      'Combined temperature, moisture, or air fluctuation',
    ],
    basis,
    recoveryPattern,
    signature,
  };
}

/**
 * 4. Event Duration, Unique ID Assignment, and Recovery Analysis
 * Chronological order determines sequential ECO-EVT-XXXX IDs so ongoing events retain their ID until recovery.
 */
export function detectEpisodes(
  history: SensorReading[],
  thresholds: ThresholdConfig,
  spikes: SuddenSpikeEvent[],
  gradualTrends: GradualIncreaseEvent[]
): PollutionEpisode[] {
  if (history.length === 0) return [];
  const chronologicalEpisodes: PollutionEpisode[] = [];

  let inEpisode = false;
  let startIdx = 0;

  const isElevated = (r: SensorReading): boolean =>
    SENSOR_KEYS.some((key) => {
      const s = evaluateSensorStatus(key, r[key], thresholds);
      return s === 'attention' || s === 'warning';
    });

  const finalizeEpisode = (sIdx: number, eIdx: number, active: boolean) => {
    const slice = history.slice(sIdx, eIdx + 1);
    const startReading = history[sIdx];
    const endReading = history[eIdx];

    const baselineSlice = history.slice(Math.max(0, sIdx - 3), sIdx);
    const baseline = {} as Record<SensorKey, number | null>;
    const peak = {} as Record<SensorKey, number | null>;
    const endOrCurrent = {} as Record<SensorKey, number | null>;

    for (const key of SENSOR_KEYS) {
      const baseVals = baselineSlice
        .map((r) => r[key])
        .filter((v): v is number => v !== null);
      baseline[key] = baseVals.length > 0 ? mean(baseVals) : startReading[key];

      const sliceVals = slice.map((r) => r[key]).filter((v): v is number => v !== null);
      peak[key] = sliceVals.length > 0 ? Math.max(...sliceVals) : null;
      endOrCurrent[key] = endReading[key];
    }

    const involvedSet = new Set<SensorKey>();
    let peakLevel: 'attention' | 'warning' = 'attention';
    let peakRatio = -1;
    let primarySensor: SensorKey = 'gas';
    let peakIdx = sIdx;

    for (let i = sIdx; i <= eIdx; i++) {
      const r = history[i];
      for (const key of SENSOR_KEYS) {
        const val = r[key];
        const status = evaluateSensorStatus(key, val, thresholds);
        if (status === 'attention' || status === 'warning') {
          involvedSet.add(key);
          if (status === 'warning') peakLevel = 'warning';
          if (val !== null) {
            const ratio = val / Math.max(1, thresholds[key].attention);
            if (ratio > peakRatio) {
              peakRatio = ratio;
              primarySensor = key;
              peakIdx = i;
            }
          }
        }
      }
    }

    const involvedSensors = Array.from(involvedSet);
    const startMs = msOf(startReading.timestamp);
    const peakMs = msOf(history[peakIdx].timestamp);
    const endMs = msOf(endReading.timestamp);

    const recoveryReading = !active && eIdx + 1 < history.length ? history[eIdx + 1] : null;
    const effectiveEndMs = recoveryReading ? msOf(recoveryReading.timestamp) : endMs;
    const durationSeconds = Math.max(0, (effectiveEndMs - startMs) / 1000);
    const timeToPeakSeconds = Math.max(0, (peakMs - startMs) / 1000);
    const recoveryDurationSeconds = active
      ? null
      : Math.max(0, (effectiveEndMs - peakMs) / 1000);

    const pMeta = SENSOR_METADATA[primarySensor];
    const pBase = baseline[primarySensor];
    const pPeak = peak[primarySensor];
    const pCurr = recoveryReading ? recoveryReading[primarySensor] : endReading[primarySensor];

    let recoveryPercent = active ? 0 : 100;
    if (active && pBase !== null && pPeak !== null && pCurr !== null && pPeak > pBase) {
      recoveryPercent = Math.round(Math.max(0, Math.min(100, ((pPeak - pCurr) / (pPeak - pBase)) * 100)));
    }

    const hasSpike = spikes.some((sp) => {
      const spMs = msOf(sp.peakTime);
      return spMs >= startMs - 45_000 && spMs <= effectiveEndMs + 15_000;
    });
    const hasGradual = gradualTrends.some((gr) => {
      const grStart = msOf(gr.startTime);
      const grEnd = msOf(gr.endTime);
      return grEnd >= startMs - 15_000 && grStart <= effectiveEndMs;
    });

    const onsetType: 'sudden' | 'gradual' | 'mixed' =
      hasSpike && hasGradual
        ? 'mixed'
        : hasSpike
        ? 'sudden'
        : hasGradual
        ? 'gradual'
        : timeToPeakSeconds <= 35
        ? 'sudden'
        : 'gradual';

    const eventTypeLabel: EpisodeTypeLabel =
      onsetType === 'sudden'
        ? 'Sudden spike'
        : onsetType === 'gradual'
        ? 'Gradual increase'
        : 'Mixed onset';

    const recoveryPattern = classifyRecoveryPattern(active, recoveryDurationSeconds, recoveryPercent);
    const fingerprint = buildFingerprint(
      baseline,
      peak,
      onsetType,
      involvedSensors,
      recoveryPattern
    );

    const initialPrimaryValue =
      pBase !== null ? Number(pBase.toFixed(pMeta.decimals)) : startReading[primarySensor];
    const peakPrimaryValue =
      pPeak !== null ? Number(pPeak.toFixed(pMeta.decimals)) : null;

    const deltaPrimary =
      initialPrimaryValue !== null && peakPrimaryValue !== null
        ? peakPrimaryValue - initialPrimaryValue
        : null;

    const rateOfIncreasePerMin =
      deltaPrimary !== null && deltaPrimary > 0
        ? Number(((deltaPrimary / Math.max(1, timeToPeakSeconds)) * 60).toFixed(primarySensor === 'temperature' ? 1 : 0))
        : null;

    const percentIncrease =
      initialPrimaryValue !== null && peakPrimaryValue !== null && Math.abs(initialPrimaryValue) > 1e-6
        ? Math.round(((peakPrimaryValue - initialPrimaryValue) / initialPrimaryValue) * 100)
        : null;

    const eventId = formatEventCode(chronologicalEpisodes.length + 1);
    const explanation = active
      ? `${eventId} flagged as ${eventTypeLabel.toLowerCase()} on ${pMeta.label} (${initialPrimaryValue ?? '—'} → peak ${peakPrimaryValue ?? '—'} ${pMeta.shortUnit}${percentIncrease !== null ? `, +${percentIncrease}%` : ''}). Still above prototype normal threshold.`
      : `${eventId} recorded a ${eventTypeLabel.toLowerCase()} on ${pMeta.label} (${initialPrimaryValue ?? '—'} → peak ${peakPrimaryValue ?? '—'} ${pMeta.shortUnit}${percentIncrease !== null ? `, +${percentIncrease}%` : ''}), lasting ${formatDuration(durationSeconds)} before returning to normal (${recoveryPattern.toLowerCase()}).`;

    chronologicalEpisodes.push({
      id: `ep-${startReading.timestamp}`,
      eventId,
      status: active ? 'active' : 'recovered',
      startTime: startReading.timestamp,
      peakTime: history[peakIdx].timestamp,
      endTime: recoveryReading ? recoveryReading.timestamp : active ? null : endReading.timestamp,
      durationSeconds,
      timeToPeakSeconds,
      recoveryDurationSeconds,
      recoveryPercent,
      recoveryPattern,
      peakLevel,
      primarySensor,
      involvedSensors,
      onsetType,
      eventTypeLabel,
      initialPrimaryValue,
      peakPrimaryValue,
      rateOfIncreasePerMin,
      percentIncrease,
      explanation,
      baseline,
      peak,
      endOrCurrent,
      fingerprint,
      readingCount: slice.length,
    });
  };

  for (let i = 0; i < history.length; i++) {
    const elevated = isElevated(history[i]);
    if (elevated && !inEpisode) {
      inEpisode = true;
      startIdx = i;
    } else if (!elevated && inEpisode) {
      // Allow a 1-sample dip if the next sample immediately pops back up (prevents duplicate event IDs)
      const nextAlsoElevated = i + 1 < history.length && isElevated(history[i + 1]);
      if (!nextAlsoElevated) {
        finalizeEpisode(startIdx, i - 1, false);
        inEpisode = false;
      }
    }
  }

  if (inEpisode) {
    finalizeEpisode(startIdx, history.length - 1, true);
  }

  return chronologicalEpisodes.sort((a, b) => msOf(b.startTime) - msOf(a.startTime));
}

/**
 * 5. Intervention Effectiveness Verification (strictly observational, never claims causation)
 */
export function evaluateInterventions(
  interventions: InterventionRecord[],
  history: SensorReading[],
  thresholds: ThresholdConfig
): InterventionEvaluation[] {
  return [...interventions]
    .sort((a, b) => msOf(b.timestamp) - msOf(a.timestamp))
    .map((intervention) => {
      const actionMs = msOf(intervention.timestamp);
      const targetKey = intervention.targetSensor;
      const meta = SENSOR_METADATA[targetKey];

      const beforeReadings = history.filter((r) => msOf(r.timestamp) <= actionMs);
      const afterReadings = history.filter((r) => msOf(r.timestamp) > actionMs);

      const preWindow = beforeReadings.slice(-4);
      const preVals = preWindow.map((r) => r[targetKey]).filter((v): v is number => v !== null);
      const preBaseline = mean(preVals);

      const postWindow = afterReadings.slice(-4);
      const postVals = postWindow.map((r) => r[targetKey]).filter((v): v is number => v !== null);
      const postValue = mean(postVals);

      const latestReadingTime =
        afterReadings.length > 0 ? msOf(afterReadings[afterReadings.length - 1].timestamp) : actionMs;
      const elapsedSeconds = Math.max(0, (latestReadingTime - actionMs) / 1000);

      const delta =
        preBaseline !== null && postValue !== null
          ? Number((postValue - preBaseline).toFixed(meta.decimals))
          : null;
      const percentChange =
        preBaseline !== null && postValue !== null && Math.abs(preBaseline) > 1e-6
          ? Math.round(((postValue - preBaseline) / preBaseline) * 100)
          : null;

      const latestTargetVal =
        afterReadings.length > 0 ? afterReadings[afterReadings.length - 1][targetKey] : null;
      const returnedToNormal =
        latestTargetVal !== null && evaluateSensorStatus(targetKey, latestTargetVal, thresholds) === 'normal';

      const otherDeltas = SENSOR_KEYS.filter((k) => k !== targetKey).map((k) => {
        const kMeta = SENSOR_METADATA[k];
        const b = mean(preWindow.map((r) => r[k]).filter((v): v is number => v !== null));
        const p = mean(postWindow.map((r) => r[k]).filter((v): v is number => v !== null));
        return {
          key: k,
          label: kMeta.label,
          unit: kMeta.shortUnit,
          delta: b !== null && p !== null ? Number((p - b).toFixed(kMeta.decimals)) : null,
        };
      });

      const comparisonSeries: InterventionComparisonPoint[] = [];
      for (const r of beforeReadings.slice(-3)) {
        const v = r[targetKey];
        if (v !== null) {
          comparisonSeries.push({
            label: formatTime(r.timestamp),
            value: Number(v.toFixed(meta.decimals)),
            phase: 'before',
          });
        }
      }
      for (const r of afterReadings.slice(0, 5)) {
        const v = r[targetKey];
        if (v !== null) {
          comparisonSeries.push({
            label: formatTime(r.timestamp),
            value: Number(v.toFixed(meta.decimals)),
            phase: 'after',
          });
        }
      }

      let verdict: InterventionVerdict = 'pending';
      let verdictLabel = 'Awaiting readings';
      let explanation =
        'Waiting for at least 3 readings after this timestamp to summarize observed changes.';

      if (preBaseline === null) {
        verdict = 'pending';
        verdictLabel = 'No baseline yet';
        explanation = 'No sensor readings were recorded before this timestamp to compare against.';
      } else if (afterReadings.length >= 3 && delta !== null && percentChange !== null) {
        if (percentChange <= -20 || (percentChange <= -12 && returnedToNormal)) {
          verdict = 'decreased';
          verdictLabel = 'Observed decrease';
          explanation = `${meta.label} was ${Math.abs(delta).toFixed(meta.decimals)} ${meta.shortUnit} (${Math.abs(percentChange)}%) lower after this action was logged${returnedToNormal ? ' and returned to the Normal range' : ''}. This shows an observed change after the action, not proof of causation.`;
        } else if (percentChange <= -5) {
          verdict = 'slight_decrease';
          verdictLabel = 'Slight decrease';
          explanation = `${meta.label} was ${Math.abs(delta).toFixed(meta.decimals)} ${meta.shortUnit} (${Math.abs(percentChange)}%) lower in readings recorded after this action. Continue monitoring to see if the downward trend continues.`;
        } else if (percentChange > 5) {
          verdict = 'increased';
          verdictLabel = 'Observed increase';
          explanation = `${meta.label} was ${delta.toFixed(meta.decimals)} ${meta.shortUnit} (+${percentChange}%) higher after this action was logged. Other factors or ongoing sources may be influencing the reading.`;
        } else {
          verdict = 'similar';
          verdictLabel = 'Remained similar';
          explanation = `${meta.label} stayed close to the pre-action baseline (${delta >= 0 ? '+' : ''}${delta.toFixed(meta.decimals)} ${meta.shortUnit}, ${percentChange}%).`;
        }
      }

      return {
        intervention,
        verdict,
        verdictLabel,
        explanation,
        preBaseline: preBaseline !== null ? Number(preBaseline.toFixed(meta.decimals)) : null,
        postValue: postValue !== null ? Number(postValue.toFixed(meta.decimals)) : null,
        delta,
        percentChange,
        returnedToNormal,
        readingsAfterCount: afterReadings.length,
        elapsedSeconds,
        otherDeltas,
        comparisonSeries,
      };
    });
}

export function runEventAnalytics(
  history: SensorReading[],
  thresholds: ThresholdConfig,
  interventions: InterventionRecord[],
  detectionConfig: EventDetectionConfig = DEFAULT_DETECTION_CONFIG
): AnalyticsSummary {
  const spikes = detectSuddenSpikes(history, detectionConfig);
  const gradualTrends = detectGradualIncreases(history, detectionConfig);
  const episodes = detectEpisodes(history, thresholds, spikes, gradualTrends);
  const evaluatedInterventions = evaluateInterventions(interventions, history, thresholds);

  const activeEpisode = episodes.find((e) => e.status === 'active') ?? null;
  const recovered = episodes.filter((e) => e.status === 'recovered');
  const activeEventsCount = episodes.filter((e) => e.status === 'active').length;

  const avgDurationSeconds =
    recovered.length > 0
      ? recovered.reduce((acc, e) => acc + e.durationSeconds, 0) / recovered.length
      : null;

  const recoveryValues = recovered
    .map((e) => e.recoveryDurationSeconds)
    .filter((v): v is number => v !== null);
  const avgRecoverySeconds =
    recoveryValues.length > 0
      ? recoveryValues.reduce((acc, v) => acc + v, 0) / recoveryValues.length
      : null;

  const decreasedInterventionsCount = evaluatedInterventions.filter(
    (item) => item.verdict === 'decreased' || item.verdict === 'slight_decrease'
  ).length;

  return {
    episodes,
    spikes,
    gradualTrends,
    interventions: evaluatedInterventions,
    activeEpisode,
    totalEvents: episodes.length,
    spikeEventsCount: spikes.length,
    gradualEventsCount: gradualTrends.length,
    activeEventsCount,
    recoveredCount: recovered.length,
    avgDurationSeconds,
    avgRecoverySeconds,
    decreasedInterventionsCount,
  };
}
