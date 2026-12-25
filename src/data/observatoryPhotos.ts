/**
 * Registry of real NASA / ESA / EHT / JWST / Hubble / Chandra / New Horizons / SDO
 * observatory photographs bundled locally for the "Real Photo vs 3D Simulation" toggle.
 */

export const DATA_VERIFIED_LABEL = 'دسامبر ۲۰۲۶';
export const DATA_VERIFIED_FULL = 'آذر ۱۴۰۵ / دسامبر ۲۰۲۶';

export interface ObservatoryPhoto {
  url: string;
  instrument: string;
  agency: string;
  year: string;
  caption: string;
}

export const OBSERVATORY_PHOTOS: Record<string, ObservatoryPhoto> = {
  'sagittarius-a': {
    url: '/assets/v2/deep_space/sagittarius-a.jpg',
    instrument: 'Event Horizon Telescope (EHT)',
    agency: 'EHT Collaboration',
    year: '۲۰۲۲',
    caption: 'نخستین تصویر رادیویی مستقیم از سایه و حلقه فوتونی سیاهچاله مرکز راه شیری.',
  },
  'm87-star': {
    url: '/assets/v2/deep_space/m87-star.jpg',
    instrument: 'Event Horizon Telescope (EHT)',
    agency: 'EHT Collaboration',
    year: '۲۰۱۹',
    caption: 'نخستین عکس تاریخ از افق رویداد یک سیاهچاله ابرپرجرم در قلب کهکشان M87.',
  },
  pluto: {
    url: '/assets/v2/deep_space/pluto_photo.jpg',
    instrument: 'New Horizons (LORRI / MVIC)',
    agency: 'NASA / JHUAPL / SwRI',
    year: '۲۰۱۵',
    caption: 'عکس واقعی فضاپیمای نیوهورایزنز از دشت یخی قلب‌شکل اسپوتنیک پلانیتیا روی پلوتو.',
  },
  sun: {
    url: '/assets/v2/planets/sun.jpg',
    instrument: 'Solar Dynamics Observatory (SDO)',
    agency: 'NASA / SDO',
    year: '۲۰۲۴',
    caption: 'نقشه واقعی فوتوسفر خورشید بر پایه داده‌های رصدخانه دینامیک خورشیدی ناسا.',
  },
  'pillars-of-creation': {
    url: '/assets/v2/deep_space/pillars-of-creation.jpg',
    instrument: 'JWST NIRCam',
    agency: 'NASA / ESA / CSA / STScI',
    year: '۲۰۲۲',
    caption: 'ستون‌های غبار و گاز ستاره‌زای سحابی عقاب با وضوح فروسرخ تلسکوپ جیمز وب.',
  },
  'carina-nebula': {
    url: '/assets/v2/deep_space/carina-nebula.jpg',
    instrument: 'JWST NIRCam',
    agency: 'NASA / ESA / CSA / STScI',
    year: '۲۰۲۲',
    caption: 'صخره‌های کیهانی (NGC 3324) در لبه حفره گازی سحابی شاه‌تخته با دید جیمز وب.',
  },
  'orion-nebula': {
    url: '/assets/v2/deep_space/orion-nebula.jpg',
    instrument: 'JWST NIRCam',
    agency: 'NASA / ESA / CSA',
    year: '۲۰۲۳',
    caption: 'زایشگاه ستاره‌ای سحابی جبار (M42) و خوشه ذوزنقه در نور فروسرخ نزدیک.',
  },
  'crab-nebula': {
    url: '/assets/v2/deep_space/crab-nebula.jpg',
    instrument: 'JWST / Hubble',
    agency: 'NASA / ESA / CSA',
    year: '۲۰۲۳',
    caption: 'بقایای ابرنواختری ۱۰۵۴ میلادی با رشته‌های متلاشی‌شده گاز پیرامون تپ‌اختر خرچنگ.',
  },
  'ring-nebula': {
    url: '/assets/v2/deep_space/ring-nebula.jpg',
    instrument: 'JWST NIRCam',
    agency: 'NASA / ESA / CSA',
    year: '۲۰۲۳',
    caption: 'پوسته گاز درخشان سحابی سیاره‌نما حلقه (M57) پیرامون کوتوله سفید مرکزی.',
  },
  'helix-nebula': {
    url: '/assets/v2/deep_space/helix-nebula.jpg',
    instrument: 'Hubble / ESO VISTA',
    agency: 'NASA / ESA / ESO',
    year: '۲۰۱۲',
    caption: 'سحابی چشم خدا (NGC 7293) — یکی از نزدیک‌ترین سحابی‌های سیاره‌نما به زمین.',
  },
  'sn-1572': {
    url: '/assets/v2/deep_space/sn-1572.jpg',
    instrument: 'Chandra X-ray Observatory',
    agency: 'NASA / CXC / SAO',
    year: '۲۰۱۹',
    caption: 'پوسته پلاسمای پرتو ایکس بقایای ابرنواختر تیکو براهه (SN 1572).',
  },
  'sn-1604': {
    url: '/assets/v2/deep_space/sn-1604.jpg',
    instrument: 'Chandra X-ray Observatory',
    agency: 'NASA / CXC / SAO',
    year: '۲۰۲۰',
    caption: 'امواج شوک داغ بقایای ابرنواختر کپلر (SN 1604) در پرتو ایکس.',
  },
  'sn-1987a': {
    url: '/assets/v2/deep_space/sn-1987a.jpg',
    instrument: 'JWST NIRCam',
    agency: 'NASA / ESA / CSA',
    year: '۲۰۲۳',
    caption: 'حلقه مرواریدی ابرنواختر SN 1987A در ابر ماژلانی بزرگ ثبت‌شده توسط جیمز وب.',
  },
  andromeda: {
    url: '/assets/v2/deep_space/andromeda.jpg',
    instrument: 'Hubble / Wide-field Survey',
    agency: 'NASA / ESA',
    year: '۲۰۲۴',
    caption: 'کهکشان مارپیچی آندرومدا (M31) — نزدیک‌ترین همسایه بزرگ راه شیری.',
  },
  'whirlpool-m51': {
    url: '/assets/v2/deep_space/whirlpool-m51.jpg',
    instrument: 'JWST / Hubble',
    agency: 'NASA / ESA / CSA',
    year: '۲۰۲۳',
    caption: 'ساختار بازوهای مارپیچی کامل کهکشان گرداب (M51) در حال برهم‌کنش با NGC 5195.',
  },
  r136a1: {
    url: '/assets/v2/deep_space/r136a1.jpg',
    instrument: 'Gemini South / Zorro',
    agency: 'NOIRLab / NSF / AURA',
    year: '۲۰۲۲',
    caption: 'تیزترین تصویر زمینی از خوشه ستاره‌ای R136 و سنگین‌ترین ستاره شناخته‌شده R136a1.',
  },
};

export function getPrimarySourceBadge(sourceLabel?: string): string {
  if (!sourceLabel) return 'NASA / ESA';
  if (/EHT|Event Horizon/i.test(sourceLabel)) return 'EHT';
  if (/Gaia/i.test(sourceLabel)) return 'ESA Gaia';
  if (/JWST|Webb/i.test(sourceLabel)) return 'JWST';
  if (/Chandra/i.test(sourceLabel)) return 'Chandra';
  if (/Hubble/i.test(sourceLabel)) return 'Hubble';
  if (/Exoplanet Archive/i.test(sourceLabel)) return 'NASA Archive';
  if (/NASA/i.test(sourceLabel)) return 'NASA';
  if (/ESA/i.test(sourceLabel)) return 'ESA';
  if (/ESO/i.test(sourceLabel)) return 'ESO';
  if (/Max Planck/i.test(sourceLabel)) return 'MPE';
  if (/NOIRLab|Gemini/i.test(sourceLabel)) return 'NOIRLab';
  return sourceLabel.split(/[-–/]/)[0].trim().slice(0, 14);
}
