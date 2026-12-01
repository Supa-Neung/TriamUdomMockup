/**
 * js/config.js
 * Configuration for Triam Udom Suksa (Sci-Math Track) Mockup Test
 * Compatible with Static GitHub Pages + Google Apps Script (GAS)
 */

export const DEFAULT_CONFIG = {
  // Deployed Google Apps Script Web App URL (ends with /exec)
  GAS_URL: 'https://script.google.com/macros/s/AKfycbxjMHwAuDGIVuYXCnU3Otr6vZ6W6hB5nT0miHy8PKllOU0NKOzrEi7pK7RDVbnClROy/exec',
  // Shared secret token verified inside gas/Code.gs doPost()
  API_TOKEN: 'TRIAM_MOCK_SECRET_2026',

  // Exam Track Information
  TRACK_NAME: 'แผนการเรียนวิทยาศาสตร์–คณิตศาสตร์ (เตรียมอุดมศึกษา)',

  // Subject Weights (must sum to 1.0 = 100%)
  SUBJECT_WEIGHTS: {
    math: 0.25,
    science: 0.25,
    english: 0.25,
    thai: 0.125,
    social: 0.125,
  },

  // Subject Metadata & Canonical Order
  SUBJECTS: {
    math: {
      id: 'math',
      nameTh: 'คณิตศาสตร์',
      nameEn: 'Mathematics',
      shortLabel: 'คณิต',
      weight: 0.25,
      weightPercent: 25,
      session: 'morning',
      accentColor: '#881337',
      defaultExpectedSec: 120,
    },
    science: {
      id: 'science',
      nameTh: 'วิทยาศาสตร์',
      nameEn: 'Science',
      shortLabel: 'วิทย์',
      weight: 0.25,
      weightPercent: 25,
      session: 'afternoon',
      accentColor: '#0369A1',
      defaultExpectedSec: 95,
    },
    english: {
      id: 'english',
      nameTh: 'ภาษาอังกฤษ',
      nameEn: 'English',
      shortLabel: 'อังกฤษ',
      weight: 0.25,
      weightPercent: 25,
      session: 'afternoon',
      accentColor: '#0F766E',
      defaultExpectedSec: 75,
    },
    thai: {
      id: 'thai',
      nameTh: 'ภาษาไทย',
      nameEn: 'Thai Language',
      shortLabel: 'ไทย',
      weight: 0.125,
      weightPercent: 12.5,
      session: 'morning',
      accentColor: '#9A3412',
      defaultExpectedSec: 70,
    },
    social: {
      id: 'social',
      nameTh: 'สังคมศึกษา',
      nameEn: 'Social Studies',
      shortLabel: 'สังคม',
      weight: 0.125,
      weightPercent: 12.5,
      session: 'morning',
      accentColor: '#4338CA',
      defaultExpectedSec: 65,
    },
  },

  SUBJECT_ORDER: ['math', 'thai', 'social', 'science', 'english'],

  // Full Simulation Session Definitions (Triam Udom Entrance Format)
  SIMULATION_SESSIONS: {
    morning: {
      id: 'morning',
      label: 'ช่วงเช้า (210 นาที)',
      description: 'คณิตศาสตร์ + ภาษาไทย + สังคมศึกษา ทำรวมในเวลาเดียว จัดสรรเวลาเองได้',
      durationMinutes: 210,
      subjects: ['math', 'thai', 'social'],
    },
    afternoon: {
      id: 'afternoon',
      label: 'ช่วงบ่าย (150 นาที)',
      description: 'วิทยาศาสตร์ + ภาษาอังกฤษ ทำรวมในเวลาเดียว จัดสรรเวลาเองได้',
      durationMinutes: 150,
      subjects: ['science', 'english'],
    },
    full_combined: {
      id: 'full_combined',
      label: 'จำลองรวม 5 วิชา (360 นาที)',
      description: 'สอบครบทุกวิชาแผนวิทย์–คณิตต่อเนื่อง เพื่อคำนวณคะแนนถ่วงน้ำหนักและ T-Score เต็มรูปแบบ',
      durationMinutes: 360,
      subjects: ['math', 'thai', 'social', 'science', 'english'],
    },
  },

  // Default Part / Sub-topic Quotas (in minutes)
  // Users can customize these before starting any exam.
  DEFAULT_PART_QUOTAS: {
    math: [
      { sub_topic: 'algebra', label: 'พีชคณิตและสมการ', quotaMinutes: 35 },
      { sub_topic: 'geometry', label: 'เรขาคณิตและตรีโกณมิติ', quotaMinutes: 35 },
      { sub_topic: 'statistics', label: 'สถิติและความน่าจะเป็น', quotaMinutes: 20 },
    ],
    science: [
      { sub_topic: 'physics', label: 'ฟิสิกส์', quotaMinutes: 25 },
      { sub_topic: 'chemistry', label: 'เคมี', quotaMinutes: 25 },
      { sub_topic: 'biology', label: 'ชีววิทยา', quotaMinutes: 20 },
      { sub_topic: 'earth_space', label: 'โลก ดาราศาสตร์ และอวกาศ', quotaMinutes: 10 },
    ],
    english: [
      { sub_topic: 'conversation', label: 'Conversation', quotaMinutes: 12 },
      { sub_topic: 'grammar', label: 'Grammar & Structure', quotaMinutes: 18 },
      { sub_topic: 'vocabulary', label: 'Vocabulary', quotaMinutes: 12 },
      { sub_topic: 'reading', label: 'Reading Comprehension', quotaMinutes: 28 },
    ],
    thai: [
      { sub_topic: 'reading_comp', label: 'การอ่านและวิเคราะห์สาร', quotaMinutes: 25 },
      { sub_topic: 'grammar_usage', label: 'หลักภาษาและการใช้คำ', quotaMinutes: 20 },
      { sub_topic: 'literature', label: 'วรรณคดีและโวหาร', quotaMinutes: 15 },
    ],
    social: [
      { sub_topic: 'civics_econ', label: 'หน้าที่พลเมืองและเศรษฐศาสตร์', quotaMinutes: 22 },
      { sub_topic: 'history_geo', label: 'ประวัติศาสตร์และภูมิศาสตร์', quotaMinutes: 23 },
      { sub_topic: 'religion_culture', label: 'ศาสนาและวัฒนธรรม', quotaMinutes: 15 },
    ],
  },

  // Fallback Benchmarks (Mean X-bar and SD on 0-100 percentage scale)
  // Used when Google Sheets Benchmarks sheet is not yet connected.
  DEFAULT_BENCHMARKS: {
    math: { mean: 48.5, sd: 15.2, source: 'ค่าอ้างอิงเริ่มต้น (config.js)' },
    science: { mean: 52.0, sd: 14.0, source: 'ค่าอ้างอิงเริ่มต้น (config.js)' },
    english: { mean: 56.5, sd: 15.8, source: 'ค่าอ้างอิงเริ่มต้น (config.js)' },
    thai: { mean: 61.0, sd: 12.5, source: 'ค่าอ้างอิงเริ่มต้น (config.js)' },
    social: { mean: 54.0, sd: 13.0, source: 'ค่าอ้างอิงเริ่มต้น (config.js)' },
    overall: { mean: 53.5, sd: 11.8, source: 'ค่าอ้างอิงเริ่มต้น (config.js)' },
  },

  // Countdown Warning Thresholds (minutes remaining)
  WARNING_THRESHOLDS_MIN: [30, 15, 5],

  // Analytics Thresholds
  ANALYTICS: {
    // Question flagged as "เสียเวลาเปล่า" if wrong AND time > subjectAvg * ratio (and >= minSec)
    WASTED_TIME_RATIO: 1.35,
    WASTED_TIME_MIN_SEC: 45,
    // Question flagged as "ตอบเร็วผิดปกติ (ประมาท)" if wrong AND time < subjectAvg * ratio (or <= fastFloorSec)
    CARELESS_FAST_RATIO: 0.45,
    CARELESS_FAST_FLOOR_SEC: 15,
    // Minimum stored attempts in Results sheet to compute empirical Mean/SD automatically
    MIN_EMPIRICAL_SAMPLE: 5,
  },

  // Image asset directory (relative for GitHub Pages compatibility)
  IMAGES_BASE_PATH: './images/',
};

const SETTINGS_STORAGE_KEY = 'tu_mock_user_settings_v1';

/**
 * Load runtime configuration merged with user-saved overrides in LocalStorage
 */
export function getRuntimeConfig() {
  let saved = {};
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      saved = JSON.parse(raw);
    }
  } catch {
    saved = {};
  }

  return {
    ...DEFAULT_CONFIG,
    GAS_URL: typeof saved.GAS_URL === 'string' && saved.GAS_URL.trim()
      ? saved.GAS_URL.trim()
      : DEFAULT_CONFIG.GAS_URL,
    API_TOKEN: typeof saved.API_TOKEN === 'string' && saved.API_TOKEN.trim()
      ? saved.API_TOKEN.trim()
      : DEFAULT_CONFIG.API_TOKEN,
    studentName: typeof saved.studentName === 'string' ? saved.studentName : '',
    timerMode: saved.timerMode === 'strict' ? 'strict' : 'advisory',
    theme: saved.theme === 'light' ? 'light' : 'dark',
    customPartQuotas: saved.customPartQuotas || {},
    preferSheetQuestions: Boolean(saved.preferSheetQuestions),
  };
}

/**
 * Persist user settings override to LocalStorage
 */
export function saveRuntimeSettings(partial) {
  const current = getRuntimeConfig();
  const next = {
    GAS_URL: partial.GAS_URL !== undefined ? String(partial.GAS_URL).trim() : current.GAS_URL,
    API_TOKEN: partial.API_TOKEN !== undefined ? String(partial.API_TOKEN).trim() : current.API_TOKEN,
    studentName: partial.studentName !== undefined ? String(partial.studentName).trim() : current.studentName,
    timerMode: partial.timerMode !== undefined ? partial.timerMode : current.timerMode,
    theme: partial.theme !== undefined ? (partial.theme === 'light' ? 'light' : 'dark') : current.theme,
    customPartQuotas: partial.customPartQuotas !== undefined ? partial.customPartQuotas : current.customPartQuotas,
    preferSheetQuestions:
      partial.preferSheetQuestions !== undefined
        ? Boolean(partial.preferSheetQuestions)
        : current.preferSheetQuestions,
  };
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return getRuntimeConfig();
}

/**
 * Helper to look up configured quota (minutes) for a given subject + sub_topic
 */
export function getPartQuotaMinutes(subject, subTopic, runtimeConfig = getRuntimeConfig()) {
  const key = `${subject}::${subTopic}`;
  const custom = runtimeConfig.customPartQuotas?.[key];
  if (typeof custom === 'number' && custom > 0) {
    return custom;
  }
  const list = DEFAULT_CONFIG.DEFAULT_PART_QUOTAS[subject] || [];
  const found = list.find((item) => item.sub_topic === subTopic);
  return found ? found.quotaMinutes : 15;
}

/**
 * Helper to look up Thai/English part display label
 */
export function getPartLabel(subject, subTopic, fallbackLabel = '') {
  if (fallbackLabel && fallbackLabel.trim()) return fallbackLabel.trim();
  const list = DEFAULT_CONFIG.DEFAULT_PART_QUOTAS[subject] || [];
  const found = list.find((item) => item.sub_topic === subTopic);
  return found ? found.label : subTopic || 'ทั่วไป';
}
