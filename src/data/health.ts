import type { BodyField } from '../body/body';
import { CM_PER_IN, LB_PER_KG } from '../body/body';

/**
 * Reads Apple Health's export.xml a piece at a time (the file can be hundreds of MB) and keeps
 * only daily totals. Days are the local date Health wrote on each record.
 *
 * Steps, active and eaten calories, and protein are summed per source and the largest source wins,
 * so an iPhone and a Watch counting the same walk aren't added together. Sleep works the same way,
 * counted on the morning it ends. Weight is the first weigh-in of the day; resting heart rate is the
 * day's average.
 */
type Daily = Partial<Record<BodyField, number>>;

const SUMMED: Record<string, BodyField> = {
  HKQuantityTypeIdentifierStepCount: 'steps',
  HKQuantityTypeIdentifierActiveEnergyBurned: 'activeKcal',
  HKQuantityTypeIdentifierDietaryEnergyConsumed: 'kcalEaten',
  HKQuantityTypeIdentifierDietaryProtein: 'proteinG',
};
const ASLEEP = /HKCategoryValueSleepAnalysisAsleep/; // Asleep, AsleepCore, AsleepDeep, AsleepREM, AsleepUnspecified
const WANTED = /type="HK(QuantityTypeIdentifier(StepCount|ActiveEnergyBurned|DietaryEnergyConsumed|DietaryProtein|BodyMass|BodyFatPercentage|WaistCircumference|RestingHeartRate)|CategoryTypeIdentifierSleepAnalysis)"/;

export class HealthParser {
  private buf = '';
  private sums = new Map<string, number>();          // field|date|source -> total
  private first = new Map<string, [string, number]>(); // field|date -> [time, value]
  private avg = new Map<string, [number, number]>();   // field|date -> [sum, count]
  records = 0;

  constructor(private since: string) {}

  push(text: string) {
    this.buf += text;
    const end = this.buf.lastIndexOf('>');
    if (end < 0) return;
    const chunk = this.buf.slice(0, end + 1);
    this.buf = this.buf.slice(end + 1);
    const re = /<Record\s([^>]*)>/g;
    for (let m = re.exec(chunk); m; m = re.exec(chunk)) {
      if (WANTED.test(m[1])) this.record(m[1]);
    }
  }

  private record(attrs: string) {
    const a: Record<string, string> = {};
    for (const [, k, v] of attrs.matchAll(/(\w+)="([^"]*)"/g)) a[k] = v;
    const day = (a.type.includes('Sleep') ? a.endDate : a.startDate)?.slice(0, 10);
    if (!day || day < this.since) return;
    this.records++;
    const v = Number(a.value);
    const src = a.sourceName ?? '';
    const sum = (field: string, n: number) => {
      const k = `${field}|${day}|${src}`;
      this.sums.set(k, (this.sums.get(k) ?? 0) + n);
    };
    switch (a.type) {
      case 'HKCategoryTypeIdentifierSleepAnalysis':
        if (ASLEEP.test(a.value)) sum('sleepH', (Date.parse(fixDate(a.endDate)) - Date.parse(fixDate(a.startDate))) / 3600000);
        return;
      case 'HKQuantityTypeIdentifierBodyMass': {
        const kg = a.unit === 'lb' ? v / LB_PER_KG : a.unit === 'g' ? v / 1000 : v;
        const k = `weightKg|${day}`;
        const old = this.first.get(k);
        if (!old || a.startDate < old[0]) this.first.set(k, [a.startDate, kg]);
        return;
      }
      case 'HKQuantityTypeIdentifierBodyFatPercentage':
        this.first.set(`bodyFatPct|${day}`, [a.startDate, v <= 1 ? v * 100 : v]);
        return;
      case 'HKQuantityTypeIdentifierWaistCircumference':
        this.first.set(`waistCm|${day}`, [a.startDate, a.unit === 'in' ? v * CM_PER_IN : a.unit === 'm' ? v * 100 : v]);
        return;
      case 'HKQuantityTypeIdentifierRestingHeartRate': {
        const k = `restingHr|${day}`;
        const [s, c] = this.avg.get(k) ?? [0, 0];
        this.avg.set(k, [s + v, c + 1]);
        return;
      }
      default: {
        const field = SUMMED[a.type];
        if (field && Number.isFinite(v)) sum(field, a.unit === 'kJ' ? v / 4.184 : v);
      }
    }
  }

  /** Daily values by YYYY-MM-DD. */
  finish(): Map<string, Daily> {
    const out = new Map<string, Daily>();
    const put = (day: string, field: BodyField, v: number) => {
      const d = out.get(day) ?? {};
      d[field] = v;
      out.set(day, d);
    };
    const best = new Map<string, number>(); // field|date -> largest source total
    for (const [k, v] of this.sums) {
      const key = k.slice(0, k.lastIndexOf('|'));
      best.set(key, Math.max(best.get(key) ?? 0, v));
    }
    for (const [k, v] of best) {
      const [field, day] = k.split('|') as [BodyField, string];
      put(day, field, field === 'sleepH' ? Math.round(v * 10) / 10 : Math.round(v));
    }
    for (const [k, [, v]] of this.first) {
      const [field, day] = k.split('|') as [BodyField, string];
      put(day, field, Math.round(v * 10) / 10);
    }
    for (const [k, [s, c]] of this.avg) {
      const [field, day] = k.split('|') as [BodyField, string];
      put(day, field, Math.round(s / c));
    }
    return out;
  }
}

/** Health writes "2026-12-01 07:15:00 -0500"; make it parseable everywhere. */
function fixDate(s: string) {
  const m = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)$/.exec(s);
  return m ? `${m[1]}T${m[2]}${m[3]}:${m[4]}` : s;
}
