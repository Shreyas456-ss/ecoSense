import type { DemoPreset, InterventionRecord, SensorReading } from '../types/sensor';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const PRESET_TARGETS: Record<
  DemoPreset,
  { temperature: number; humidity: number; gas: number; noise: number; variance: number; rate: number }
> = {
  normal: { temperature: 25.4, humidity: 54, gas: 215, noise: 195, variance: 1, rate: 0.35 },
  warm: { temperature: 32.8, humidity: 76, gas: 390, noise: 445, variance: 1.2, rate: 0.35 },
  elevated: { temperature: 37.6, humidity: 87, gas: 620, noise: 710, variance: 1.3, rate: 0.35 },
  spike: { temperature: 26.2, humidity: 56, gas: 640, noise: 220, variance: 1.1, rate: 0.72 },
  gradual: { temperature: 31.2, humidity: 73, gas: 495, noise: 260, variance: 0.6, rate: 0.14 },
  recovering: { temperature: 25.8, humidity: 55, gas: 225, noise: 205, variance: 0.7, rate: 0.28 },
};

export function generateDemoReading(
  preset: DemoPreset,
  previous?: SensorReading | null,
  timestampIso?: string
): SensorReading {
  const target = PRESET_TARGETS[preset];
  const baseTemp = previous?.temperature ?? target.temperature;
  const baseHum = previous?.humidity ?? target.humidity;
  const baseGas = previous?.gas ?? target.gas;
  const baseNoise = previous?.noise ?? target.noise;

  const drift = (current: number, goal: number, step: number) =>
    current + (goal - current) * target.rate + (Math.random() - 0.5) * 2 * step * target.variance;

  const temperature = Number(clamp(drift(baseTemp, target.temperature, 0.45), 16, 46).toFixed(1));
  const humidity = Math.round(clamp(drift(baseHum, target.humidity, 1.4), 22, 98));
  const gas = Math.round(clamp(drift(baseGas, target.gas, 14), 80, 950));
  const noise = Math.round(clamp(drift(baseNoise, target.noise, 26), 60, 950));

  const ts = timestampIso ?? new Date().toISOString();
  return {
    id: `demo-${ts}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: ts,
    temperature,
    humidity,
    gas,
    noise,
    source: 'demo',
  };
}

/**
 * Generates an initial Demo Mode history containing realistic, mathematically distinct events:
 * 1) A sudden MQ-135 gas spike with recovery back to normal baseline
 * 2) A gradual multi-sensor buildup (gas + mild temp/humidity)
 * 3) Recovery following a sample "Opened windows" intervention
 */
export function createInitialDemoHistory(count = 36): {
  readings: SensorReading[];
  sampleInterventions: InterventionRecord[];
} {
  const now = Date.now();
  const stepMs = 15_000;
  const total = Math.max(32, count);
  const readings: SensorReading[] = [];

  // Deterministic smooth profiles so analytics consistently showcase all 5 features
  for (let i = 0; i < total; i++) {
    const ts = new Date(now - (total - 1 - i) * stepMs).toISOString();
    let temperature = 25.1;
    let humidity = 53;
    let gas = 212;
    let noise = 188;

    const wobble = Math.sin(i * 1.15);

    if (i <= 5) {
      // Calm normal baseline
      temperature = 25.0 + wobble * 0.2;
      humidity = 52 + Math.round(wobble * 1);
      gas = 210 + Math.round(wobble * 5);
      noise = 185 + Math.round(wobble * 10);
    } else if (i === 6) {
      // Sudden MQ-135 gas surge!
      temperature = 25.3;
      humidity = 54;
      gas = 365;
      noise = 205;
    } else if (i === 7) {
      // Peak of sharp gas surge
      temperature = 25.6;
      humidity = 55;
      gas = 568;
      noise = 218;
    } else if (i === 8) {
      temperature = 25.5;
      humidity = 55;
      gas = 510;
      noise = 202;
    } else if (i === 9) {
      // Drop after brief ventilation
      temperature = 25.3;
      humidity = 54;
      gas = 398;
      noise = 195;
    } else if (i === 10) {
      temperature = 25.2;
      humidity = 53;
      gas = 292;
      noise = 188;
    } else if (i >= 11 && i <= 14) {
      // Recovered normal plateau
      temperature = 25.1 + wobble * 0.15;
      humidity = 53 + Math.round(wobble * 1);
      gas = 216 + Math.round(wobble * 6);
      noise = 186 + Math.round(wobble * 9);
    } else if (i >= 15 && i <= 25) {
      // Gradual pollution & thermal/moisture buildup (11 steady readings)
      const progress = (i - 15) / 10; // 0 -> 1
      temperature = 25.4 + progress * 5.6; // 25.4 -> 31.0 C
      humidity = 55 + Math.round(progress * 18); // 55 -> 73 %
      gas = 228 + Math.round(progress * 212); // 228 -> 440 raw
      noise = 198 + Math.round(progress * 38); // 198 -> 236 raw
    } else if (i >= 26 && i <= 29) {
      // Plateau right before intervention
      const p = i - 26;
      temperature = 31.1 + p * 0.1;
      humidity = 73 + (p % 2);
      gas = 446 + p * 8;
      noise = 232 + Math.round(wobble * 8);
    } else {
      // Recovery after sample "Opened windows" intervention at index 29
      const dropProgress = Math.min(1, (i - 29) / Math.max(1, total - 1 - 29));
      temperature = 31.2 - dropProgress * 5.1;
      humidity = 74 - Math.round(dropProgress * 18);
      gas = 468 - Math.round(dropProgress * 228);
      noise = 224 - Math.round(dropProgress * 24);
    }

    readings.push({
      id: `demo-${ts}-${i}`,
      timestamp: ts,
      temperature: Number(clamp(temperature, 16, 46).toFixed(1)),
      humidity: Math.round(clamp(humidity, 22, 98)),
      gas: Math.round(clamp(gas, 80, 950)),
      noise: Math.round(clamp(noise, 60, 950)),
      source: 'demo',
    });
  }

  // Seed one clearly labelled sample intervention right at the gradual buildup peak
  const sampleInterventions: InterventionRecord[] = [
    {
      id: `demo-int-${readings[29].timestamp}`,
      actionType: 'opened_windows',
      label: 'Opened windows',
      targetSensor: 'gas',
      timestamp: readings[29].timestamp,
      notes: 'Sample action demonstrating recovery verification during Demo Mode.',
      source: 'demo',
    },
  ];

  return { readings, sampleInterventions };
}
