/* ============================================================================
 * CONFIGURATION & CONSTANTS (ศูนย์กลางตั้งค่าระบบและประเภทบริการ)
 * ========================================================================== */

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAbMAdIdMc5YQQIkuxTrP6G0WcE8btiBcA",
  authDomain: "dsd-lamphun-queue.firebaseapp.com",
  databaseURL: "https://dsd-lamphun-queue-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "dsd-lamphun-queue",
  storageBucket: "dsd-lamphun-queue.firebasestorage.app",
  messagingSenderId: "178975023899",
  appId: "1:178975023899:web:81f89d5bcbfd8e44cba9be"
};

/* ใส่ Web Push certificate (Key pair) จาก Firebase Console > Cloud Messaging */
export const FCM_VAPID_KEY = "BFGnW-yO1XgnYB5JaPEKNiHVYBFe6TMnJ-Fr0hhOvuLSfu0HcuAAbk8Jrsw_4ayTW4ZZtIDwIdBGxX0dbo2usTU";

/* Endpoint ของ Vercel Serverless Function */
export const PUSH_API_ENDPOINT = "/api/send-push";

/**
 * ตั้งค่าประเภทบริการทั้งหมด (เรียงลำดับการแสดงผล 1–8 ตามที่กำหนด)
 * - แก้ชื่อแสดงผลได้ที่ label, shortLabel, description, counterName, excelSheetName
 * - คงชื่อ key และ quotaKey เดิมไว้เพื่อให้ตรงกับ Firebase Realtime Database Rules
 */
export const QUEUE_TYPES = {
  general: {
    key: "general",
    label: "สมัครฝึกอบรม",
    shortLabel: "สมัครฝึกอบรม",
    description: "รหัสคิว A01–A30 • หลักสูตรฝึกอาชีพและยกระดับฝีมือ",
    quotaLabel: "โควตา",
    prefix: "A",
    quotaKey: "general",
    maxDailyQuota: 30,
    sessionLabel: "ตลอดวัน",
    defaultAvgMinutes: 10,
    counterName: "ช่องบริการสมัครฝึกอบรม",
    excelSheetName: "สมัครฝึกอบรม",
    isGoldTheme: false
  },
  skill_test: {
    key: "skill_test",
    label: "สมัครทดสอบมาตรฐานฝีมือแรงงาน",
    shortLabel: "สมัครทดสอบมาตรฐานฝีมือ",
    description: "รหัสคิว C01–C30 • สมัครและตรวจสอบผลทดสอบ",
    quotaLabel: "โควตา",
    prefix: "C",
    quotaKey: "skill_test",
    maxDailyQuota: 30,
    sessionLabel: "ตลอดวัน",
    defaultAvgMinutes: 15,
    counterName: "ช่องบริการสมัครทดสอบมาตรฐานฝีมือฯ",
    excelSheetName: "สมัครทดสอบมาตรฐานฝีมือ",
    isGoldTheme: false
  },
  training: {
    key: "training",
    label: "สมัครประเมินความรู้ความสามารถ",
    shortLabel: "สมัครประเมินความรู้ฯ",
    description: "รหัสคิว E01–E30 • ยื่นคำขอสมัครประเมินความรู้ความสามารถ",
    quotaLabel: "โควตา",
    prefix: "E",
    quotaKey: "training",
    maxDailyQuota: 30,
    sessionLabel: "ตลอดวัน",
    defaultAvgMinutes: 15,
    counterName: "ช่องบริการสมัครประเมินความรู้ความสามารถ",
    excelSheetName: "สมัครประเมินความรู้ฯ",
    isGoldTheme: false
  },
  interview_morning: {
    key: "interview_morning",
    label: "เข้ารับการประเมินความรู้ความสามารถ (เช้า) 8.30 - 12.00 น.",
    shortLabel: "เข้ารับการประเมินฯ (เช้า)",
    description: "เวลา 8.30 - 12.00 น. • รหัส BM",
    quotaLabel: "รวมประเมินฯ",
    prefix: "BM",
    quotaKey: "interview_total",
    maxDailyQuota: 20,
    sessionLabel: "ช่วงเช้า",
    defaultAvgMinutes: 15,
    counterName: "ห้องประเมินความรู้ความสามารถ ช่วงเช้า",
    excelSheetName: "เข้ารับประเมินฯ_เช้า",
    isGoldTheme: true
  },
  interview_afternoon: {
    key: "interview_afternoon",
    label: "เข้ารับการประเมินความรู้ความสามารถ (บ่าย) 13.00 - 16.30 น.",
    shortLabel: "เข้ารับการประเมินฯ (บ่าย)",
    description: "เวลา 13.00 - 16.30 น. • รหัส BA",
    quotaLabel: "รวมประเมินฯ",
    prefix: "BA",
    quotaKey: "interview_total",
    maxDailyQuota: 20,
    sessionLabel: "ช่วงบ่าย",
    defaultAvgMinutes: 15,
    counterName: "ห้องประเมินความรู้ความสามารถ ช่วงบ่าย",
    excelSheetName: "เข้ารับประเมินฯ_บ่าย",
    isGoldTheme: true
  },
  license_cert: {
    key: "license_cert",
    label: "ส่งหนังสือรับรองความรู้ความสามารถ",
    shortLabel: "ส่งหนังสือรับรองความรู้",
    description: "รหัสคิว D01–D30 • ยื่นและส่งหนังสือรับรองความรู้ความสามารถ",
    quotaLabel: "โควตา",
    prefix: "D",
    quotaKey: "license_cert",
    maxDailyQuota: 30,
    sessionLabel: "ตลอดวัน",
    defaultAvgMinutes: 15,
    counterName: "ช่องบริการส่งหนังสือรับรองความรู้ความสามารถ",
    excelSheetName: "ส่งหนังสือรับรองความรู้",
    isGoldTheme: true
  },
  sdpa_act: {
    key: "sdpa_act",
    label: "งาน พ.ร.บ. ส่งเสริมการพัฒนาฝีมือแรงงาน",
    shortLabel: "งาน พ.ร.บ. ส่งเสริมฯ",
    description: "รหัสคิว F01–F30 • สถานประกอบกิจการและยื่นรับรองหลักสูตร",
    quotaLabel: "โควตา",
    prefix: "F",
    quotaKey: "sdpa_act",
    maxDailyQuota: 30,
    sessionLabel: "ตลอดวัน",
    defaultAvgMinutes: 15,
    counterName: "ช่องบริการงาน พ.ร.บ. ส่งเสริมฯ",
    excelSheetName: "งาน_พรบ_ส่งเสริมฝีมือ",
    isGoldTheme: false
  },
  other: {
    key: "other",
    label: "อื่น ๆ",
    shortLabel: "อื่น ๆ",
    description: "รหัสคิว H01–H30 • ติดต่อสอบถามและบริการอื่น ๆ",
    quotaLabel: "โควตา",
    prefix: "H",
    quotaKey: "other",
    maxDailyQuota: 30,
    sessionLabel: "ตลอดวัน",
    defaultAvgMinutes: 10,
    counterName: "ช่องบริการทั่วไป",
    excelSheetName: "อื่น ๆ",
    isGoldTheme: false
  }
};

export const DEFAULT_QUEUE_TYPE_KEY = Object.keys(QUEUE_TYPES)[0];

export const STATUS_META = {
  waiting: { label: "รอเรียก", chipClass: "chip-waiting" },
  serving: { label: "กำลังรับบริการ", chipClass: "chip-serving" },
  completed: { label: "เสร็จสิ้น", chipClass: "chip-completed" },
  skipped: { label: "ข้ามคิว", chipClass: "chip-skipped" }
};

export const PHONETIC_THAI_MAP = {
  "0": "ศูนย์", "1": "หนึ่ง", "2": "สอง", "3": "สาม", "4": "สี่",
  "5": "ห้า", "6": "หก", "7": "เจ็ด", "8": "แปด", "9": "เก้า",
  "A": "เอ", "B": "บี", "C": "ซี", "D": "ดี", "E": "อี", "F": "เอฟ",
  "G": "จี", "H": "เอช", "I": "ไอ", "J": "เจ", "K": "เค", "L": "แอล",
  "M": "เอ็ม", "N": "เอ็น", "O": "โอ", "P": "พี", "Q": "คิว", "R": "อาร์",
  "S": "เอส", "T": "ที", "U": "ยู", "V": "วี", "W": "ดับเบิลยู",
  "X": "เอ็กซ์", "Y": "วาย", "Z": "แซด"
};

export const SVG_ICONS = {
  eye: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>`,
  eyeOff: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>`,
  clock: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  restore: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>`,
  arrowLeft: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>`,
  lock: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  bell: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
  bellActive: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="M4 2C2.8 3.7 2 5.7 2 8"/><path d="M22 8c0-2.3-.8-4.3-2-6"/></svg>`,
  volume: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`
};

export const NEAR_QUEUE_THRESHOLD = 2;
export const CLOCK_REFRESH_INTERVAL_MS = 15000;
