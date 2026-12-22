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
    return `${formatFaNumber(Math.max(0.1, secs), 1)} ثانیه نوری`;
  }
  if (lightYears < 0.001) {
    const mins = lightYears * 525960;
    if (mins < 60) return `${formatFaNumber(mins, 1)} دقیقه نوری`;
    const hours = mins / 60;
    return `${formatFaNumber(hours, 1)} ساعت نوری`;
  }
  if (lightYears < 1) {
    const days = lightYears * 365.25;
    return `${formatFaNumber(days, 0)} روز نوری`;
  }
  if (lightYears >= 1_000_000_000) {
    return `${formatFaNumber(lightYears / 1_000_000_000, 2)} میلیارد سال نوری`;
  }
  if (lightYears >= 1_000_000) {
    return `${formatFaNumber(lightYears / 1_000_000, 2)} میلیون سال نوری`;
  }
  return `${formatFaNumber(lightYears, lightYears < 10 ? 2 : 0)} سال نوری`;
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
