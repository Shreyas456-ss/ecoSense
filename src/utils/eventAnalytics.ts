import {
  SENSOR_KEYS,
  SENSOR_METADATA,
  type InterventionRecord,
  type SensorKey,
  type SensorReading,
  type ThresholdConfig,
} from '../types/sensor';
import { evaluateSensorStatus } from './evaluation';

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
  ratePerMinute: number;
  windowReadings: number;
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
  slopePerMinute: number;
  consistencyPct: number; // R^2 * 100
  sampleCount: number;
  isOngoing: boolean;
}

export interface PollutionEpisode {
  id: string;
  status: 'active' | 'recovered';
  startTime: string;
  peakTime: string;
  endTime: string | null;
  durationSeconds: number;
  timeToPeakSeconds: number;
  recoveryDurationSeconds: number | null;
  recoveryPercent: number;
  peakLevel: 'attention' | 'warning';
  primarySensor: SensorKey;
  involvedSensors: SensorKey[];
  onsetType: 'sudden' | 'gradual' | 'mixed';
  baseline: Record<SensorKey, number | null>;
  peak: Record<SensorKey, number | null>;
  endOrCurrent: Record<SensorKey, number | null>;
  fingerprint: EventFingerprint;
  readingCount: number;
}

export type InterventionVerdict =
  | 'effective'
  | 'partial'
  | 'ineffective'
  | 'pending';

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
}

export interface AnalyticsSummary {
  episodes: PollutionEpisode[];
  spikes: SuddenSpikeEvent[];
  gradualTrends: GradualIncreaseEvent[];
  interventions: InterventionEvaluation[];
  activeEpisode: PollutionEpisode | null;
  recoveredCount: number;
  avgDurationSeconds: number | null;
  avgRecoverySeconds: number | null;
  effectiveInterventionsCount: number;
}

// Prototype delta thresholds for detecting sudden jumps (1-step and 3-step)
const SPIKE_STEP_DELTA: Record<SensorKey, number> = {
  gas: 65,
  temperature: 2.5,
  humidity: 8,
  noise: 160,
};

const SPIKE_WINDOW_DELTA: Record<SensorKey, number> = {
  gas: 100,
  temperature: 3.5,
  humidity: 12,
  noise: 240,
};

// Prototype net rise thresholds for gradual buildup detection
const GRADUAL_NET_MIN: Record<SensorKey, number> = {
  gas: 55,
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
  rSquared: number;
} {
  const n = points.length;
  if (n < 2) return { slope: 0, rSquared: 0 };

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
  if (Math.abs(denom) < 1e-9) return { slope: 0, rSquared: 0 };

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
  return { slope, rSquared };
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

/**
 * 1. Sudden Pollution Spike Detection
 */
export function detectSuddenSpikes(history: SensorReading[]): SuddenSpikeEvent[] {
  if (history.length < 2) return [];
  const spikes: SuddenSpikeEvent[] = [];

  for (const key of SENSOR_KEYS) {
    let lastSpikeIdx = -4;
    const meta = SENSOR_METADATA[key];

    for (let i = 1; i < history.length; i++) {
      if (i - lastSpikeIdx < 3) continue; // group clustered jumps

      const currVal = history[i][key];
      if (currVal === null) continue;

      const prev1 = history[i - 1][key];
      const delta1 = prev1 !== null ? currVal - prev1 : -Infinity;

      let matchedStartIdx: number | null = null;
      let matchedDelta = 0;

      if (delta1 >= SPIKE_STEP_DELTA[key]) {
        matchedStartIdx = i - 1;
        matchedDelta = delta1;
      } else if (i >= 3) {
        // Check 3-step surge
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
        if (deltaWin >= SPIKE_WINDOW_DELTA[key]) {
          matchedStartIdx = lowestIdx;
          matchedDelta = deltaWin;
        }
      }

      if (matchedStartIdx === null) continue;

      // Advance peak index if next 1–2 samples keep rising strongly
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
 */
export function detectGradualIncreases(history: SensorReading[]): GradualIncreaseEvent[] {
  if (history.length < 6) return [];
  const events: GradualIncreaseEvent[] = [];

  const minWindow = 6;
  const maxWindow = 14;

  for (const key of SENSOR_KEYS) {
    const meta = SENSOR_METADATA[key];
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

      if (validPoints.length < 5) {
        i += 2;
        continue;
      }

      const startV = validPoints[0].y;
      const endV = validPoints[validPoints.length - 1].y;
      const net = endV - startV;

      // Reject windows dominated by one single abrupt spike (> 65% of total jump in 1 step)
      let maxStepJump = 0;
      for (let j = 1; j < validPoints.length; j++) {
        maxStepJump = Math.max(maxStepJump, validPoints[j].y - validPoints[j - 1].y);
      }

      const { slope, rSquared } = computeLinearRegression(validPoints);
      const isGradual =
        net >= GRADUAL_NET_MIN[key] &&
        slope > 0 &&
        rSquared >= 0.58 &&
        (maxStepJump < net * 0.55 || maxStepJump < SPIKE_STEP_DELTA[key]);

      if (isGradual) {
        // Extend window forward while readings keep trending at/above recent value
        let endIdx = validPoints[validPoints.length - 1].idx;
        let lastVal = endV;
        while (endIdx + 1 < history.length) {
          const nextV = history[endIdx + 1][key];
          if (nextV !== null && nextV >= lastVal - GRADUAL_NET_MIN[key] * 0.12 && nextV >= startV + net * 0.85) {
            lastVal = Math.max(lastVal, nextV);
            endIdx++;
          } else {
            break;
          }
        }

        const fullSlice = history.slice(i, endIdx + 1);
        const fullValid = fullSlice
          .map((r) => ({
            x: (msOf(r.timestamp) - msOf(fullSlice[0].timestamp)) / 60_000,
            y: r[key],
          }))
          .filter((p): p is { x: number; y: number } => p.y !== null);
        const reg = computeLinearRegression(fullValid);
        const finalStart = fullValid[0].y;
        const finalEnd = fullValid[fullValid.length - 1].y;

        events.push({
          id: `gradual-${key}-${history[i].timestamp}`,
          sensor: key,
          sensorLabel: meta.label,
          unit: meta.shortUnit,
          startTime: history[i].timestamp,
          endTime: history[endIdx].timestamp,
          startValue: Number(finalStart.toFixed(meta.decimals)),
          endValue: Number(finalEnd.toFixed(meta.decimals)),
          netChange: Number((finalEnd - finalStart).toFixed(meta.decimals)),
          slopePerMinute: Number(reg.slope.toFixed(key === 'temperature' ? 2 : 1)),
          consistencyPct: Math.round(reg.rSquared * 100),
          sampleCount: fullValid.length,
          isOngoing: endIdx >= history.length - 2,
        });

        i = endIdx + 1;
      } else {
        i += 2;
      }
    }
  }

  return events.sort((a, b) => msOf(b.endTime) - msOf(a.endTime));
}

/**
 * 3. Pollution Event Fingerprinting (multi-sensor pattern classification)
 */
function buildFingerprint(
  baseline: Record<SensorKey, number | null>,
  peak: Record<SensorKey, number | null>,
  onsetType: 'sudden' | 'gradual' | 'mixed',
  involvedSensors: SensorKey[]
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

  const basis = signature
    .filter((s) => s.delta !== null && s.delta > 0)
    .map((s) => `${s.label} +${s.delta} ${s.unit}`)
    .join(' · ') || 'Elevated threshold crossing';

  // Classification rules (transparent, non-chemical, multi-sensor pattern matching)
  if (gasS >= 45 && noiseS >= 35 && involvedSensors.includes('gas') && involvedSensors.includes('noise')) {
    return {
      id: 'combined_activity',
      name: 'Combined Activity Signature',
      confidence: gasS >= 60 && noiseS >= 50 ? 'High' : 'Moderate',
      summary: 'Gas sensor and relative noise climbed together, suggesting nearby human or equipment activity.',
      possibleTriggers: ['Active cooking or appliances', 'Cleaning with sprays or vacuuming', 'Crowded enclosed room'],
      basis,
      signature,
    };
  }

  if (gasS >= 38 && onsetType === 'sudden' && tempS < 35 && humS < 35) {
    return {
      id: 'sharp_gas_surge',
      name: 'Sharp Gas Surge',
      confidence: gasS >= 65 ? 'High' : 'Moderate',
      summary: 'MQ-135 jumped quickly while temperature and humidity remained relatively steady.',
      possibleTriggers: ['Aerosol, perfume, or cleaning spray', 'Smoke burst or cooking fumes', 'Nearby volatile solvent source'],
      basis,
      signature,
    };
  }

  if (noiseS >= 45 && gasS < 30 && tempS < 30) {
    return {
      id: 'acoustic_surge',
      name: 'Acoustic Disturbance',
      confidence: noiseS >= 70 ? 'High' : 'Moderate',
      summary: 'Relative sound reading rose significantly while air sensors stayed stable.',
      possibleTriggers: ['Loud conversation or music', 'Outdoor traffic or construction', 'Nearby machinery or fan'],
      basis,
      signature,
    };
  }

  if (tempS >= 35 && humS >= 35 && (deltaOf('temperature') >= 1.5 || deltaOf('humidity') >= 6)) {
    return {
      id: 'thermal_moisture',
      name: 'Thermal & Moisture Shift',
      confidence: tempS >= 55 && humS >= 55 ? 'High' : 'Moderate',
      summary: 'Temperature and humidity climbed together, matching heat or moisture buildup.',
      possibleTriggers: ['Warm, humid outdoor air', 'Steam or indoor drying', 'Reduced cross-ventilation'],
      basis,
      signature,
    };
  }

  if (gasS >= 28 && (onsetType === 'gradual' || (tempS >= 20 && humS >= 20))) {
    return {
      id: 'gradual_buildup',
      name: 'Gradual Air Buildup',
      confidence: onsetType === 'gradual' ? 'High' : 'Moderate',
      summary: 'Steady upward drift in MQ-135 reading consistent with accumulating indoor air contaminants.',
      possibleTriggers: ['Limited ventilation in occupied room', 'Slow accumulation of cooking or indoor odours', 'Stagnant airflow'],
      basis,
      signature,
    };
  }

  return {
    id: 'multi_sensor',
    name: 'Multi-Sensor Elevation',
    confidence: involvedSensors.length >= 2 ? 'Moderate' : 'Low',
    summary: 'One or more sensors crossed prototype thresholds without matching a single narrow pattern.',
    possibleTriggers: ['General ambient change', 'Combined heat, airflow, or background activity'],
    basis,
    signature,
  };
}

/**
 * 4. Event Duration and Recovery Analysis
 */
export function detectEpisodes(
  history: SensorReading[],
  thresholds: ThresholdConfig,
  spikes: SuddenSpikeEvent[],
  gradualTrends: GradualIncreaseEvent[]
): PollutionEpisode[] {
  if (history.length === 0) return [];
  const episodes: PollutionEpisode[] = [];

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

    // Pre-event baseline: mean of up to 3 readings immediately before start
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

    // Track involved sensors & peak level + primary sensor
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

    // If recovered, endTime is the first normal reading right after eIdx
    const recoveryReading = !active && eIdx + 1 < history.length ? history[eIdx + 1] : null;
    const effectiveEndMs = recoveryReading ? msOf(recoveryReading.timestamp) : endMs;
    const durationSeconds = Math.max(0, (effectiveEndMs - startMs) / 1000);
    const timeToPeakSeconds = Math.max(0, (peakMs - startMs) / 1000);
    const recoveryDurationSeconds = active
      ? null
      : Math.max(0, (effectiveEndMs - peakMs) / 1000);

    // Recovery percentage for primary sensor
    let recoveryPercent = active ? 0 : 100;
    const pBase = baseline[primarySensor];
    const pPeak = peak[primarySensor];
    const pCurr = recoveryReading ? recoveryReading[primarySensor] : endReading[primarySensor];
    if (active && pBase !== null && pPeak !== null && pCurr !== null && pPeak > pBase) {
      recoveryPercent = Math.round(Math.max(0, Math.min(100, ((pPeak - pCurr) / (pPeak - pBase)) * 100)));
    }

    // Determine onset type by matching spike / gradual events near the episode window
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
      hasSpike && hasGradual ? 'mixed' : hasSpike ? 'sudden' : hasGradual ? 'gradual' : timeToPeakSeconds <= 35 ? 'sudden' : 'gradual';

    const fingerprint = buildFingerprint(baseline, peak, onsetType, involvedSensors);

    episodes.push({
      id: `ep-${startReading.timestamp}`,
      status: active ? 'active' : 'recovered',
      startTime: startReading.timestamp,
      peakTime: history[peakIdx].timestamp,
      endTime: recoveryReading ? recoveryReading.timestamp : active ? null : endReading.timestamp,
      durationSeconds,
      timeToPeakSeconds,
      recoveryDurationSeconds,
      recoveryPercent,
      peakLevel,
      primarySensor,
      involvedSensors,
      onsetType,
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
      // Allow a 1-sample dip only if next sample pops right back up (avoid micro-splitting)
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

  return episodes.sort((a, b) => msOf(b.startTime) - msOf(a.startTime));
}

/**
 * 5. Intervention Effectiveness Verification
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

      const preWindow = beforeReadings.slice(-3);
      const preVals = preWindow.map((r) => r[targetKey]).filter((v): v is number => v !== null);
      const preBaseline = mean(preVals);

      // Post-intervention value: mean of last 2–3 readings after action
      const postWindow = afterReadings.slice(-3);
      const postVals = postWindow.map((r) => r[targetKey]).filter((v): v is number => v !== null);
      const postValue = mean(postVals);

      const latestReadingTime =
        afterReadings.length > 0 ? msOf(afterReadings[afterReadings.length - 1].timestamp) : actionMs;
      const elapsedSeconds = Math.max(0, (latestReadingTime - actionMs) / 1000);

      const delta =
        preBaseline !== null && postValue !== null ? Number((postValue - preBaseline).toFixed(meta.decimals)) : null;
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

      let verdict: InterventionVerdict = 'pending';
      let verdictLabel = 'Monitoring outcome';
      let explanation = 'Waiting for at least 3 readings after this action to evaluate its effect.';

      if (preBaseline === null) {
        verdict = 'pending';
        verdictLabel = 'No baseline yet';
        explanation = 'No sensor readings were recorded before this timestamp to compare against.';
      } else if (afterReadings.length >= 3 && delta !== null && percentChange !== null) {
        if (percentChange <= -20 || (percentChange <= -12 && returnedToNormal)) {
          verdict = 'effective';
          verdictLabel = 'Verified effective';
          explanation = `${meta.label} dropped ${Math.abs(delta).toFixed(meta.decimals)} ${meta.shortUnit} (${Math.abs(percentChange)}%) after this action${returnedToNormal ? ' and returned to Normal range.' : '.'}`;
        } else if (percentChange <= -5) {
          verdict = 'partial';
          verdictLabel = 'Partially effective';
          explanation = `${meta.label} decreased by ${Math.abs(delta).toFixed(meta.decimals)} ${meta.shortUnit} (${Math.abs(percentChange)}%). Continue monitoring to confirm full recovery.`;
        } else if (percentChange > 3) {
          verdict = 'ineffective';
          verdictLabel = 'No improvement yet';
          explanation = `${meta.label} rose ${delta.toFixed(meta.decimals)} ${meta.shortUnit} (+${percentChange}%) after this action. Consider checking for an ongoing source or trying stronger ventilation.`;
        } else {
          verdict = 'ineffective';
          verdictLabel = 'Minimal change';
          explanation = `${meta.label} stayed nearly flat (${delta >= 0 ? '+' : ''}${delta.toFixed(meta.decimals)} ${meta.shortUnit}, ${percentChange}%).`;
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
      };
    });
}

export function runEventAnalytics(
  history: SensorReading[],
  thresholds: ThresholdConfig,
  interventions: InterventionRecord[]
): AnalyticsSummary {
  const spikes = detectSuddenSpikes(history);
  const gradualTrends = detectGradualIncreases(history);
  const episodes = detectEpisodes(history, thresholds, spikes, gradualTrends);
  const evaluatedInterventions = evaluateInterventions(interventions, history, thresholds);

  const activeEpisode = episodes.find((e) => e.status === 'active') ?? null;
  const recovered = episodes.filter((e) => e.status === 'recovered');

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

  const effectiveInterventionsCount = evaluatedInterventions.filter(
    (item) => item.verdict === 'effective'
  ).length;

  return {
    episodes,
    spikes,
    gradualTrends,
    interventions: evaluatedInterventions,
    activeEpisode,
    recoveredCount: recovered.length,
    avgDurationSeconds,
    avgRecoverySeconds,
    effectiveInterventionsCount,
  };
}
