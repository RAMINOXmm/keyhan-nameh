const FA_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toFa(value: number | string): string {
  return String(value).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

export function formatFaNumber(value: number, maxDecimals = 1): string {
  if (!Number.isFinite(value)) return 'نامشخص';
  const formatted = value.toLocaleString('en-US', {
    maximumFractionDigits: maxDecimals,
  });
  return toFa(formatted);
}

/**
 * Compute relatable light travel time and Voyager 1 (~17 km/s = 0.0000567 c) travel time
 */
export function formatLightTravel(lightYears: number): string {
  if (lightYears <= 0) return 'کمتر از ۱ ثانیه';
  if (lightYears < 0.000001) {
    const secs = lightYears * 31557600;
    return `${formatFaNumber(Math.max(0.1, secs), 1)} ثانیه`;
  }
  if (lightYears < 0.001) {
    const mins = lightYears * 525960;
    if (mins < 60) return `${formatFaNumber(mins, 1)} دقیقه`;
    const hours = mins / 60;
    return `${formatFaNumber(hours, 1)} ساعت`;
  }
  if (lightYears < 1) {
    const days = lightYears * 365.25;
    return `${formatFaNumber(days, 0)} روز`;
  }
  if (lightYears >= 1_000_000_000) {
    return `${formatFaNumber(lightYears / 1_000_000_000, 2)} میلیارد سال`;
  }
  if (lightYears >= 1_000_000) {
    return `${formatFaNumber(lightYears / 1_000_000, 2)} میلیون سال`;
  }
  return `${formatFaNumber(lightYears, lightYears < 10 ? 2 : 0)} سال`;
}

export function formatSpacecraftTravel(lightYears: number): string {
  // Voyager 1 speed ~ 17 km/s -> ~17,640 years per light-year
  if (lightYears <= 0) return 'همین‌جا هستیم';
  const voyagerYears = lightYears * 17640;
  if (voyagerYears < 1) {
    const months = voyagerYears * 12;
    if (months < 1) return `${formatFaNumber(Math.max(1, voyagerYears * 365.25), 0)} روز`;
    return `${formatFaNumber(months, 1)} ماه`;
  }
  if (voyagerYears < 1000) return `حدود ${formatFaNumber(voyagerYears, 0)} سال`;
  if (voyagerYears < 1_000_000) return `حدود ${formatFaNumber(voyagerYears / 1000, 0)} هزار سال`;
  if (voyagerYears < 1_000_000_000) return `حدود ${formatFaNumber(voyagerYears / 1_000_000, 1)} میلیون سال`;
  return `بیش از ${formatFaNumber(voyagerYears / 1_000_000_000, 0)} میلیارد سال`;
}

export function translateDiscoveryMethod(method: string): string {
  const map: Record<string, string> = {
    Transit: 'گذر (Transit)',
    'Radial Velocity': 'سرعت شعاعی',
    Imaging: 'تصویربرداری مستقیم',
    Microlensing: 'همگرایی گرانشی خرد',
    'Eclipse Timing Variations': 'تغییرات زمان گرفت',
    'Transit Timing Variations': 'تغییرات زمان گذر',
    Astrometry: 'اخترسنجی',
    'Orbital Brightness Modulation': 'تغییرات درخشندگی مداری',
    'Pulsar Timing': 'زمان‌سنجی تپ‌اختر',
    'Pulsation Timing Variations': 'تپش ستاره‌ای',
    'Disk Kinematics': 'دینامیک قرص سیاره‌ساز',
  };
  return map[method] || method;
}

export function formatRadiusKm(km: number): string {
  if (km >= 149_597_870.7) {
    const au = km / 149_597_870.7;
    return `${formatFaNumber(au, au < 10 ? 2 : 0)} واحد نجومی`;
  }
  return `${formatFaNumber(km, 0)} کیلومتر`;
}

export function formatRatio(ratio: number): string {
  if (ratio >= 1_000_000_000) return `${formatFaNumber(ratio / 1_000_000_000, 2)} میلیارد`;
  if (ratio >= 1_000_000) return `${formatFaNumber(ratio / 1_000_000, 2)} میلیون`;
  if (ratio >= 1000) return formatFaNumber(ratio, 0);
  if (ratio >= 10) return formatFaNumber(ratio, 1);
  return formatFaNumber(ratio, 2);
}

/**
 * Convert raw temperature text (Kelvin or °C) into a quick relatable Persian mental image.
 */
export function parseTemperatureCelsius(raw: string): number | null {
  if (!raw) return null;
  const normalized = raw
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٬,]/g, '');
  const m = normalized.match(/(-?\d+(?:\.\d+)?)\s*(?:×\s*10\^?(\d+))?\s*(K|°C|C|کلوین|سانتی‌گراد)?/i);
  if (!m) return null;
  let val = parseFloat(m[1]);
  if (m[2]) val *= Math.pow(10, parseInt(m[2], 10));
  const unit = (m[3] || '').toLowerCase();
  if (unit === 'k' || unit === 'کلوین' || (unit === '' && /k|کلوین/i.test(normalized))) {
    return val - 273.15;
  }
  return val;
}

export function describeTemperature(raw: string): string {
  if (/افق|نامرئی|تابش هاوکینگ/i.test(raw)) return 'بسیار نزدیک به صفر مطلق (در افق رویداد)';
  const c = parseTemperatureCelsius(raw);
  if (c === null || !Number.isFinite(c)) return 'متغیر در بخش‌های مختلف جرم';
  if (c < -200) return 'سردتر از نیتروژن مایع و یخ‌های اعماق فضا';
  if (c < -60) return 'بسیار سردتر از قطب جنوب زمین';
  if (c < -5) return 'یخبندان دائمی';
  if (c <= 45) return 'محدوده معتدل (امکان آب مایع در شرایط مناسب)';
  if (c <= 180) return 'گرم‌تر از آب جوش در سطح زمین';
  if (c <= 600) return 'به‌شدت سوزان (مثل سطح زهره یا تنور صنعتی)';
  if (c <= 1600) return 'داغ‌تر از گدازه آتشفشان و ذوب آهن';
  if (c <= 4500) return 'سطح ستاره‌ای سرد تا نارنجی';
  if (c <= 8000) return 'هم‌رده یا داغ‌تر از سطح خورشید';
  if (c <= 40000) return 'بسیار داغ‌تر از خورشید (ستاره آبی/سفید)';
  return 'پلاسمای فرادغ با انرژی شدید پرتو ایکس و گاما';
}

export function getTempBadgeTone(raw: string): 'cold' | 'habitable' | 'hot' | 'extreme' | 'neutral' {
  const c = parseTemperatureCelsius(raw);
  if (c === null || !Number.isFinite(c)) return 'neutral';
  if (c < -20) return 'cold';
  if (c <= 50) return 'habitable';
  if (c <= 2000) return 'hot';
  return 'extreme';
}
