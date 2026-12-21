import type { DemoPreset, SensorReading } from '../types/sensor';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

const PRESET_TARGETS: Record<
  DemoPreset,
  { temperature: number; humidity: number; gas: number; noise: number; variance: number }
> = {
  normal: { temperature: 25.4, humidity: 54, gas: 215, noise: 195, variance: 1 },
  warm: { temperature: 32.8, humidity: 76, gas: 390, noise: 445, variance: 1.3 },
  elevated: { temperature: 37.6, humidity: 87, gas: 620, noise: 710, variance: 1.5 },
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
    current + (goal - current) * 0.35 + (Math.random() - 0.5) * 2 * step * target.variance;

  const temperature = Number(clamp(drift(baseTemp, target.temperature, 0.55), 16, 46).toFixed(1));
  const humidity = Math.round(clamp(drift(baseHum, target.humidity, 1.8), 22, 98));
  const gas = Math.round(clamp(drift(baseGas, target.gas, 22), 80, 950));
  const noise = Math.round(clamp(drift(baseNoise, target.noise, 36), 60, 950));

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

export function createInitialDemoHistory(count = 24): SensorReading[] {
  const now = Date.now();
  const list: SensorReading[] = [];
  let prev: SensorReading | null = null;

  for (let i = count - 1; i >= 0; i--) {
    const ts = new Date(now - i * 15000).toISOString();
    // Create a subtle, realistic arc with one brief warm bump earlier in history
    const preset: DemoPreset = i >= 10 && i <= 13 ? 'warm' : 'normal';
    const next = generateDemoReading(preset, prev, ts);
    list.push(next);
    prev = next;
  }

  return list;
}
