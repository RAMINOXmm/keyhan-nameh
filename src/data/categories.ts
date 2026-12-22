import type { CategoryMeta } from '../types/cosmos';

export const CATEGORIES: CategoryMeta[] = [
  {
    id: 'stars',
    name: 'ستاره‌های زنده',
    shortName: 'ستاره‌ها',
    description: 'از کوتوله‌های سرخ آرام و خورشید خودمان تا غول‌ستاره‌های آبی و ابرغول‌های سرخ.',
    image: '/images/cat_star.jpg',
    accent: '#e5b567',
  },
  {
    id: 'remnants',
    name: 'ستاره‌های مرده و بقایا',
    shortName: 'بقایای ستاره‌ای',
    description: 'کوتوله‌های سفید، ستاره‌های نوترونی، تپ‌اخترها، مگنتارها، ابرنواخترها و سیاره‌های بازمانده.',
    image: '/images/cat_remnant.jpg',
    accent: '#7cc0f0',
  },
  {
    id: 'planets',
    name: 'سیاره‌ها و فراسیاره‌ها',
    shortName: 'سیاره‌ها',
    description: 'دنیاهای منظومه شمسی و شگفت‌انگیزترین سیاره‌های کشف‌شده در مدار ستاره‌های دیگر.',
    image: '/images/cat_exoplanet.jpg',
    accent: '#64a8e8',
  },
  {
    id: 'blackHoles',
    name: 'سیاهچاله‌ها',
    shortName: 'سیاهچاله‌ها',
    description: 'از سیاهچاله‌های خفته Gaia DR4 (دسامبر ۲۰۲۶) تا غول‌های ابرپرجرم در قلب کهکشان‌ها.',
    image: '/images/cat_blackhole.jpg',
    accent: '#e09a4d',
  },
  {
    id: 'systems',
    name: 'منظومه‌ها و کهکشان‌ها',
    shortName: 'کهکشان‌ها',
    description: 'خانواده‌های سیاره‌ای و شهرهای عظیم ستاره‌ای با میلیاردها خورشید و سیاهچاله مرکزی.',
    image: '/images/cat_galaxy.jpg',
    accent: '#c9b38c',
  },
  {
    id: 'nebulae',
    name: 'سحابی‌ها و زایشگاه‌ها',
    shortName: 'سحابی‌ها',
    description: 'ابرهای غنی از گاز و غبار که از مرگ ستاره‌ها می‌زایند و سیاره‌های جدید می‌سازند.',
    image: '/images/cat_nebula.jpg',
    accent: '#6db5b0',
  },
];

export const COSMIC_STATS_2026 = [
  {
    value: '۶٬۴۷۷',
    label: 'فراسیاره تأییدشده',
    note: 'آرشیو ناسا — دسامبر ۲۰۲۶',
  },
  {
    value: '۲۶',
    label: 'سیاهچاله خفته راه شیری',
    note: 'آرشیو Gaia DR4 • دسامبر ۲۰۲۶',
  },
  {
    value: '۲.۸ میلیارد',
    label: 'جرم نقشه‌برداری‌شده',
    note: 'کاتالوگ Gaia DR4',
  },
  {
    value: '۱۳.۸ میلیارد',
    label: 'سن کیهان (سال)',
    note: 'مدل استاندارد کیهان‌شناسی',
  },
];
