import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getDatabase,
  ref,
  get,
  set,
  push,
  update,
  onValue,
  runTransaction
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import {
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

/* ============================================================================
 * 1. CONFIGURATION & CONSTANTS
 * ========================================================================== */

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAbMAdIdMc5YQQIkuxTrP6G0WcE8btiBcA",
  authDomain: "dsd-lamphun-queue.firebaseapp.com",
  databaseURL: "https://dsd-lamphun-queue-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "dsd-lamphun-queue",
  storageBucket: "dsd-lamphun-queue.firebasestorage.app",
  messagingSenderId: "178975023899",
  appId: "1:178975023899:web:81f89d5bcbfd8e44cba9be"
};

const QUEUE_TYPES = {
  general: {
    key: "general",
    label: "บริการประชาชนทั่วไป",
    shortLabel: "ประชาชนทั่วไป",
    prefix: "A",
    quotaKey: "general",
    maxDailyQuota: 30,
    sessionLabel: "ตลอดวัน",
    defaultAvgMinutes: 10,
    counterName: "ช่องบริการประชาชนทั่วไป",
    isGoldTheme: false
  },
  interview_morning: {
    key: "interview_morning",
    label: "สัมภาษณ์ช่าง (ภาคเช้า 08:30–12:00)",
    shortLabel: "สัมภาษณ์ช่าง (เช้า)",
    prefix: "BM",
    quotaKey: "interview_total",
    maxDailyQuota: 20,
    sessionLabel: "ภาคเช้า",
    defaultAvgMinutes: 15,
    counterName: "ห้องสัมภาษณ์ช่าง ภาคเช้า",
    isGoldTheme: true
  },
  interview_afternoon: {
    key: "interview_afternoon",
    label: "สัมภาษณ์ช่าง (ภาคบ่าย 13:00–16:30)",
    shortLabel: "สัมภาษณ์ช่าง (บ่าย)",
    prefix: "BA",
    quotaKey: "interview_total",
    maxDailyQuota: 20,
    sessionLabel: "ภาคบ่าย",
    defaultAvgMinutes: 15,
    counterName: "ห้องสัมภาษณ์ช่าง ภาคบ่าย",
    isGoldTheme: true
  }
};

const STATUS_META = {
  waiting: { label: "รอเรียก", chipClass: "chip-waiting" },
  serving: { label: "กำลังรับบริการ", chipClass: "chip-serving" },
  completed: { label: "เสร็จสิ้น", chipClass: "chip-completed" },
  skipped: { label: "ข้ามคิว", chipClass: "chip-skipped" }
};

const PHONETIC_THAI_MAP = {
  "0": "ศูนย์", "1": "หนึ่ง", "2": "สอง", "3": "สาม", "4": "สี่",
  "5": "ห้า", "6": "หก", "7": "เจ็ด", "8": "แปด", "9": "เก้า",
  "A": "เอ", "B": "บี", "M": "เอ็ม"
};

const SVG_ICONS = {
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

const NEAR_QUEUE_THRESHOLD = 2;
const CLOCK_REFRESH_INTERVAL_MS = 15000;

/* ============================================================================
 * 2. APPLICATION STATE
 * ========================================================================== */

const firebaseApp = initializeApp(FIREBASE_CONFIG);
const database = getDatabase(firebaseApp);
const auth = getAuth(firebaseApp);

const appState = {
  todayKey: getTodayDateKey(),
  isTvMode: new URLSearchParams(window.location.search).get("tv") === "1",
  tvAudioEnabled: false,
  tvBoardInitialized: false,
  prevTvServingCodes: {},
  selectedBookingType: "general",
  activeAdminTab: "general",
  adminSearchQuery: "",
  isAdminViewOpen: false,
  currentAdminUser: null,
  currentAdminRole: null,
  adminUnsubscribers: [],
  editingAdminUid: null,
  pendingConfirmCallback: null,
  cachedThaiFemaleVoice: null,
  sharedAudioCtx: null,
  publicBoard: createEmptyPublicBoard(),
  adminBookings: [],
  adminList: [],
  myTicket: null,
  renderedTicketQrKey: "",
  audioUnlocked: false,
  lastNotifiedSignature: "",
  lastTurnSpeechText: "",
  repeatAlertTimer: null
};

/* ============================================================================
 * 3. PURE UTILITIES
 * ========================================================================== */

function getCleanBaseUrl() {
  return window.location.href.split("#")[0].split("?")[0];
}

function getTodayDateKey() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });
}

function formatThaiDateShort() {
  return new Date().toLocaleDateString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Bangkok"
  });
}

function formatThaiClockNow(withSeconds = false) {
  return new Date().toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
    hour12: false,
    timeZone: "Asia/Bangkok"
  });
}

function createEmptyPublicBoard() {
  return {
    counters: { general: 0, interview_total: 0, interview_morning: 0, interview_afternoon: 0 },
    serving: { general: 0, interview_morning: 0, interview_afternoon: 0 },
    serving_code: { general: "-", interview_morning: "-", interview_afternoon: "-" },
    avg_wait_minutes: { general: 10, interview_morning: 15, interview_afternoon: 15 }
  };
}

function formatQueueCode(queueTypeKey, orderNumber) {
  const prefix = QUEUE_TYPES[queueTypeKey].prefix;
  return `${prefix}${String(orderNumber).padStart(2, "0")}`;
}

function sanitizePhoneDigits(rawPhone) {
  return String(rawPhone ?? "").replace(/\D/g, "").slice(0, 10);
}

function escapeHtml(rawText) {
  return String(rawText ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function validateBookingPayload({ firstName, lastName, phone }) {
  if (!firstName.trim() || !lastName.trim()) {
    return "กรุณากรอกชื่อและนามสกุลให้ครบถ้วน";
  }
  if (!/^0\d{9}$/.test(sanitizePhoneDigits(phone))) {
    return "กรุณากรอกเบอร์โทรศัพท์มือถือ 10 หลักให้ถูกต้อง (ขึ้นต้นด้วย 0)";
  }
  return null;
}

async function hashPhoneNumberSha256(phone) {
  const encoded = new TextEncoder().encode(sanitizePhoneDigits(phone));
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function formatEstimatedClockTime(minutesFromNow) {
  const targetTime = new Date(Date.now() + minutesFromNow * 60000);
  const formatted = targetTime.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok"
  });
  return `${formatted} น.`;
}

function isQuotaFullForType(queueTypeKey, board = appState.publicBoard) {
  const type = QUEUE_TYPES[queueTypeKey];
  const used = board.counters?.[type.quotaKey] ?? 0;
  return used >= type.maxDailyQuota;
}

function calculateQueueWaitMetrics(ticket, board) {
  const typeConfig = QUEUE_TYPES[ticket.queue_type];
  const currentServingOrder = board.serving?.[ticket.queue_type] ?? 0;
  const currentServingCode = board.serving_code?.[ticket.queue_type] ?? "-";
  const avgMinutes = board.avg_wait_minutes?.[ticket.queue_type] ?? typeConfig.defaultAvgMinutes;

  if (currentServingCode === ticket.queue_code) {
    return { stage: "serving", turnsRemaining: 0, peopleAhead: 0, waitMinutes: 0, avgMinutes };
  }

  const turnsRemaining = ticket.order_number - currentServingOrder;

  if (turnsRemaining === 0 && currentServingCode === "-") {
    return { stage: "completed", turnsRemaining: 0, peopleAhead: 0, waitMinutes: 0, avgMinutes };
  }
  if (turnsRemaining < 0) {
    return { stage: "passed", turnsRemaining: 0, peopleAhead: 0, waitMinutes: 0, avgMinutes };
  }

  const stage = turnsRemaining <= NEAR_QUEUE_THRESHOLD ? "near" : "waiting";
  return {
    stage,
    turnsRemaining,
    peopleAhead: Math.max(0, turnsRemaining - 1),
    waitMinutes: turnsRemaining * avgMinutes,
    avgMinutes
  };
}

/* ============================================================================
 * 4. SPEECH, CHIME, VIBRATION & NOTIFICATION SERVICE
 * ========================================================================== */

function selectClearThaiFemaleVoice() {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const thaiVoices = voices.filter((voice) => voice.lang.toLowerCase().includes("th"));
  if (thaiVoices.length === 0) return null;

  const femalePriorityKeywords = [
    "premwadee", "kanya", "google ภาษาไทย", "google thai", "achara", "narisa", "female"
  ];
  const maleExcludeKeywords = ["pattara", "niwat", "male"];

  for (const keyword of femalePriorityKeywords) {
    const matched = thaiVoices.find((voice) => voice.name.toLowerCase().includes(keyword));
    if (matched) return matched;
  }

  return (
    thaiVoices.find((voice) =>
      !maleExcludeKeywords.some((keyword) => voice.name.toLowerCase().includes(keyword))
    ) ?? null
  );
}

function preloadThaiFemaleVoice() {
  if (!("speechSynthesis" in window)) return;
  const loadVoice = () => {
    appState.cachedThaiFemaleVoice = selectClearThaiFemaleVoice();
  };
  loadVoice();
  window.speechSynthesis.onvoiceschanged = loadVoice;
}

function formatQueueCodeForSpeech(queueCode) {
  return String(queueCode)
    .toUpperCase()
    .split("")
    .map((char) => PHONETIC_THAI_MAP[char] ?? char)
    .join(" ");
}

function ensureAudioContextReady() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!appState.sharedAudioCtx || appState.sharedAudioCtx.state === "closed") {
      appState.sharedAudioCtx = new AudioCtx();
    }
    if (appState.sharedAudioCtx.state === "suspended") {
      appState.sharedAudioCtx.resume();
    }
    return appState.sharedAudioCtx;
  } catch {
    return null;
  }
}

// สั่นอุปกรณ์ตามมาตรฐาน (รองรับมือถือ Android / เบราว์เซอร์ที่อนุญาต)
function triggerDeviceVibration(pattern) {
  try {
    if ("vibrate" in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // ข้ามบนอุปกรณ์ที่ไม่รองรับ Vibration API (เช่น iOS Safari)
  }
}

// เล่นเสียงกระดิ่งหลายรูปแบบผ่าน Web Audio API (ทำงานได้แม้เครื่องไม่มีเสียงพูดภาษาไทย)
function playNotificationChime(mode = "near") {
  const audioCtx = ensureAudioContextReady();
  if (!audioCtx) return;

  try {
    const sequences = {
      unlock: [{ freq: 880, delay: 0, dur: 0.16, vol: 0.1 }],
      near: [
        { freq: 880, delay: 0, dur: 0.35, vol: 0.22 },
        { freq: 1174.66, delay: 0.18, dur: 0.45, vol: 0.22 }
      ],
      serving: [
        { freq: 1046.5, delay: 0, dur: 0.24, vol: 0.28 },
        { freq: 1318.51, delay: 0.18, dur: 0.24, vol: 0.28 },
        { freq: 1567.98, delay: 0.36, dur: 0.5, vol: 0.3 },
        { freq: 1046.5, delay: 1.0, dur: 0.24, vol: 0.28 },
        { freq: 1318.51, delay: 1.18, dur: 0.24, vol: 0.28 },
        { freq: 1567.98, delay: 1.36, dur: 0.55, vol: 0.3 }
      ]
    };

    const notes = sequences[mode] ?? sequences.near;
    notes.forEach(({ freq, delay, dur, vol }) => {
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      const startTime = audioCtx.currentTime + delay;
      oscillator.type = mode === "serving" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(freq, startTime);
      gainNode.gain.setValueAtTime(vol, startTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + dur);
    });
  } catch {
    // ข้ามกรณีระบบเสียงไม่พร้อม
  }
}

// ปลดล็อกเสียง พูด และแจ้งเตือนบนมือถือภายในจังหวะกดปุ่มของผู้ใช้ (User Gesture)
async function requestScreenWakeLock() {
  try {
    if ("wakeLock" in navigator && !appState.wakeLockSentinel) {
      appState.wakeLockSentinel = await navigator.wakeLock.request("screen");
      appState.wakeLockSentinel.addEventListener("release", () => {
        appState.wakeLockSentinel = null;
      });
    }
  } catch {
    // ข้ามบนอุปกรณ์หรือโหมดประหยัดพลังงานที่ไม่รองรับ Wake Lock
  }
}

function releaseScreenWakeLock() {
  try {
    if (appState.wakeLockSentinel) {
      appState.wakeLockSentinel.release();
      appState.wakeLockSentinel = null;
    }
  } catch {}
}

// ปลดล็อกเสียง พูด ป้ายแจ้งเตือนของระบบปฏิบัติการ และกันหน้าจอดับในจังหวะกดปุ่มของผู้ใช้
async function unlockDeviceAlerts({ playTestTone = false, speakMessage = "", requestOsBanner = false } = {}) {
  appState.audioUnlocked = true;
  ensureAudioContextReady();
  playNotificationChime(playTestTone ? "near" : "unlock");
  triggerDeviceVibration(playTestTone ? [120, 80, 120] : 50);

  // อุ่นเครื่อง SpeechSynthesis ในจังหวะกดปุ่มเพื่อให้ iOS / Android ยอมพูดเมื่อถึงคิวภายหลัง
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      const warmUp = new SpeechSynthesisUtterance(speakMessage || " ");
      warmUp.lang = "th-TH";
      warmUp.volume = speakMessage ? 1 : 0;
      warmUp.rate = 0.9;
      warmUp.pitch = 1.08;
      const voice = appState.cachedThaiFemaleVoice || selectClearThaiFemaleVoice();
      if (voice) {
        appState.cachedThaiFemaleVoice = voice;
        warmUp.voice = voice;
      }
      window.speechSynthesis.speak(warmUp);
    } catch {}
  }

  updateCitizenAlertButtonUI();

  if (appState.isTvMode) return;

  // เปิดระบบป้องกันหน้าจอดับอัตโนมัติระหว่างรอคิว
  requestScreenWakeLock();

  // ขออนุญาตแสดงป้ายแจ้งเตือน (OS Banner Notification) บนมือถือ/คอมพิวเตอร์
  if ("Notification" in window) {
    if (Notification.permission === "default") {
      try {
        const permission = await Notification.requestPermission();
        if (requestOsBanner) {
          if (permission === "granted") {
            showToast("อนุญาตป้ายแจ้งเตือน เสียง และระบบสั่นเรียบร้อยแล้ว");
          } else if (permission === "denied") {
            showToast("ระบบถูกบล็อกป้ายแจ้งเตือน กรุณาเปิดสิทธิ์แจ้งเตือนที่การตั้งค่าเบราว์เซอร์");
          }
        }
      } catch {}
    } else if (requestOsBanner && Notification.permission === "denied") {
      showToast("ป้ายแจ้งเตือนถูกปิดกั้นอยู่ กรุณากดรูปกุญแจข้างแถบเว็บเพื่อเปิดสิทธิ์ 'การแจ้งเตือน'");
    } else if (requestOsBanner && Notification.permission === "granted") {
      showToast("เปิดป้ายแจ้งเตือนบนหน้าจอ เสียง และระบบสั่นเรียบร้อยแล้ว");
    }
  } else if (requestOsBanner) {
    showToast("เปิดเสียงและสั่นแล้ว (บน iPhone หากต้องการป้ายแจ้งเตือน ให้กดแชร์ > เพิ่มไปยังหน้าจอโฮม)");
  }
}

async function sendSystemNotification(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;

  const options = {
    body,
    icon: "./logo.png",
    badge: "./logo.png",
    tag: "dsd-lamphun-queue-alert",
    renotify: true,
    requireInteraction: true,
    vibrate: [400, 150, 400, 150, 600],
    data: { url: window.location.href }
  };

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === "function") {
        await registration.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch {
    try {
      new Notification(title, options);
    } catch {}
  }
}

function announceWithThaiFemaleVoice(messageText, chimeMode = "near") {
  playNotificationChime(chimeMode);
  if (!("speechSynthesis" in window)) return;

  const femaleVoice = appState.cachedThaiFemaleVoice || selectClearThaiFemaleVoice();
  if (femaleVoice) appState.cachedThaiFemaleVoice = femaleVoice;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(messageText);
    utterance.lang = "th-TH";
    utterance.rate = 0.88;
    utterance.pitch = 1.08;
    if (femaleVoice) utterance.voice = femaleVoice;

    const speechDelay = chimeMode === "serving" ? 850 : 380;
    setTimeout(() => {
      try {
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      } catch {}
    }, speechDelay);
  } catch {
    // ยังคงมีเสียงกระดิ่ง Web Audio แจ้งเตือนแทน
  }
}

function stopRepeatingTurnAlert() {
  if (appState.repeatAlertTimer) {
    clearInterval(appState.repeatAlertTimer);
    appState.repeatAlertTimer = null;
  }
  triggerDeviceVibration(0);
}

/* ============================================================================
 * 5. FIREBASE REPOSITORY
 * ========================================================================== */

async function ensureCitizenAuthSession() {
  if (auth.currentUser) return auth.currentUser;
  const credential = await signInAnonymously(auth);
  return credential.user;
}

async function verifyIsRegisteredAdmin(uid) {
  const snapshot = await get(ref(database, `admins/${uid}`));
  return snapshot.exists() ? snapshot.val() : null;
}

async function reserveQueueSlot(queueTypeKey, citizenInfo, isWalkIn = false) {
  const user = await ensureCitizenAuthSession();
  const typeConfig = QUEUE_TYPES[queueTypeKey];
  const countersBasePath = `public_board/${appState.todayKey}/counters`;
  const cleanPhone = isWalkIn
    ? (sanitizePhoneDigits(citizenInfo.phone) || "0000000000")
    : sanitizePhoneDigits(citizenInfo.phone);

  if (!isWalkIn) {
    const existingTicket = await findTicketByPhone(cleanPhone);
    if (existingTicket) {
      throw new Error(`เบอร์โทรศัพท์นี้รับคิวไปแล้ว (${existingTicket.queue_code}) กรุณาใช้ปุ่ม "ค้นหาคิวเดิมด้วยเบอร์โทร"`);
    }
  }

  const quotaResult = await runTransaction(ref(database, `${countersBasePath}/${typeConfig.quotaKey}`), (currentVal) => {
    const count = currentVal ?? 0;
    if (count >= typeConfig.maxDailyQuota) return;
    return count + 1;
  });

  if (!quotaResult.committed) {
    throw new Error(`คิว${typeConfig.shortLabel}วันนี้เต็มแล้ว (ครบ ${typeConfig.maxDailyQuota} คิว)`);
  }

  let orderNumber = quotaResult.snapshot.val();
  if (typeConfig.quotaKey !== queueTypeKey) {
    const sessionCounterResult = await runTransaction(
      ref(database, `${countersBasePath}/${queueTypeKey}`),
      (currentVal) => (currentVal ?? 0) + 1
    );
    orderNumber = sessionCounterResult.snapshot.val();
  }

  const queueCode = formatQueueCode(queueTypeKey, orderNumber);
  const newBookingRef = push(ref(database, `private_bookings/${appState.todayKey}`));
  const bookingRecord = {
    booking_id: newBookingRef.key,
    owner_uid: user.uid,
    queue_type: queueTypeKey,
    queue_code: queueCode,
    order_number: orderNumber,
    session_label: typeConfig.sessionLabel,
    first_name: citizenInfo.firstName.trim(),
    last_name: (citizenInfo.lastName || "-").trim() || "-",
    phone: cleanPhone,
    status: "waiting",
    is_walk_in: isWalkIn,
    created_at: Date.now(),
    called_at: null
  };

  await set(newBookingRef, bookingRecord);

  if (bookingRecord.phone !== "0000000000") {
    const phoneHash = await hashPhoneNumberSha256(bookingRecord.phone);
    await set(ref(database, `phone_lookup/${appState.todayKey}/${phoneHash}`), {
      booking_id: bookingRecord.booking_id,
      queue_code: bookingRecord.queue_code,
      queue_type: bookingRecord.queue_type,
      order_number: bookingRecord.order_number,
      session_label: bookingRecord.session_label
    });
  }

  return bookingRecord;
}

async function findTicketByPhone(rawPhone) {
  await ensureCitizenAuthSession();
  const phoneHash = await hashPhoneNumberSha256(rawPhone);
  const snapshot = await get(ref(database, `phone_lookup/${appState.todayKey}/${phoneHash}`));
  return snapshot.exists() ? snapshot.val() : null;
}

async function callNextWaitingQueue(queueTypeKey) {
  const waitingList = appState.adminBookings
    .filter((item) => item.queue_type === queueTypeKey && item.status === "waiting")
    .sort((a, b) => a.order_number - b.order_number);

  const currentlyServing = appState.adminBookings.filter(
    (item) => item.queue_type === queueTypeKey && item.status === "serving"
  );

  if (waitingList.length === 0) {
    if (currentlyServing.length > 0) {
      const finishUpdates = {};
      currentlyServing.forEach((item) => {
        finishUpdates[`private_bookings/${appState.todayKey}/${item.booking_id}/status`] = "completed";
      });
      finishUpdates[`public_board/${appState.todayKey}/serving_code/${queueTypeKey}`] = "-";
      await update(ref(database), finishUpdates);
      showToast("ปิดสถานะคิวปัจจุบันเป็นเสร็จสิ้นบริการแล้ว (ไม่มีคิวถัดไปรออยู่)");
      return;
    }
    showToast("ไม่มีคิวที่รอเรียกในประเภทนี้แล้วครับ");
    return;
  }

  const nextBooking = waitingList[0];
  const currentServingOrder = appState.publicBoard.serving?.[queueTypeKey] ?? 0;
  const updates = {};

  currentlyServing.forEach((prevItem) => {
    updates[`private_bookings/${appState.todayKey}/${prevItem.booking_id}/status`] = "completed";
  });

  updates[`private_bookings/${appState.todayKey}/${nextBooking.booking_id}/status`] = "serving";
  updates[`private_bookings/${appState.todayKey}/${nextBooking.booking_id}/called_at`] = Date.now();
  updates[`public_board/${appState.todayKey}/serving/${queueTypeKey}`] = Math.max(
    currentServingOrder,
    nextBooking.order_number
  );
  updates[`public_board/${appState.todayKey}/serving_code/${queueTypeKey}`] = nextBooking.queue_code;

  await update(ref(database), updates);
  announceCalledBooking(nextBooking);
}

function announceCalledBooking(booking) {
  const typeConfig = QUEUE_TYPES[booking.queue_type];
  const spokenCode = formatQueueCodeForSpeech(booking.queue_code);
  const lastNameSpoken = booking.last_name && booking.last_name !== "-" ? ` ${booking.last_name}` : "";
  const speechText = `ขอเชิญหมายเลข ${spokenCode} คุณ ${booking.first_name}${lastNameSpoken} ที่${typeConfig.counterName} ค่ะ`;
  announceWithThaiFemaleVoice(speechText, "near");
}

async function createAdditionalAdminAccount(displayName, email, password) {
  const secondaryApp = initializeApp(FIREBASE_CONFIG, `AdminCreator_${Date.now()}`);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const credential = await createUserWithEmailAndPassword(secondaryAuth, email.trim(), password);
    const newUid = credential.user.uid;
    await set(ref(database, `admins/${newUid}`), {
      admin_uid: newUid,
      display_name: displayName.trim(),
      email: email.trim(),
      role: "staff",
      created_at: Date.now(),
      created_by_uid: auth.currentUser.uid
    });
    await signOut(secondaryAuth);
  } finally {
    await deleteApp(secondaryApp);
  }
}

/* ============================================================================
 * 6. E-TICKET QR CODE & SAVE IMAGE SERVICE
 * ========================================================================== */

function buildTicketTrackingUrl(ticket) {
  const params = new URLSearchParams({
    q: ticket.queue_code,
    t: ticket.queue_type,
    n: String(ticket.order_number),
    d: appState.todayKey
  });
  return `${getCleanBaseUrl()}?${params.toString()}`;
}

function renderTicketQrCode(ticket) {
  const qrKey = `${ticket.queue_code}_${ticket.queue_type}_${appState.todayKey}`;
  if (appState.renderedTicketQrKey === qrKey) return;
  appState.renderedTicketQrKey = qrKey;

  const holder = document.getElementById("ticket-qr-holder");
  if (!holder) return;
  holder.innerHTML = "";
  new QRCode(holder, {
    text: buildTicketTrackingUrl(ticket),
    width: 136,
    height: 136,
    colorDark: "#240a42",
    colorLight: "#ffffff"
  });
}

function loadImageSafely(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

// สร้างไฟล์ภาพบัตรคิว E-Ticket ความละเอียดสูงพร้อม QR Code และสั่งดาวน์โหลด
async function saveTicketAsImage(ticket) {
  if (!ticket) return;
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const typeConfig = QUEUE_TYPES[ticket.queue_type];
  const width = 900;
  const height = 1260;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  // พื้นหลังภาพและกรอบบัตรคิว
  ctx.fillStyle = "#f4f1f8";
  ctx.fillRect(0, 0, width, height);

  const cardX = 50;
  const cardY = 48;
  const cardW = width - 100;
  const cardH = height - 96;

  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.clip();

  // แถบหัวสีม่วงไล่เฉด + เส้นทอง
  const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 230);
  grad.addColorStop(0, "#240a42");
  grad.addColorStop(1, "#5b2191");
  ctx.fillStyle = grad;
  ctx.fillRect(cardX, cardY, cardW, 230);

  ctx.fillStyle = "#d4a017";
  ctx.fillRect(cardX, cardY + 230, cardW, 8);

  // โลโก้หน่วยงาน
  const logoImg = await loadImageSafely("./logo.png");
  if (logoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cardX + 94, cardY + 115, 50, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#eab83a";
    ctx.stroke();
    ctx.clip();
    ctx.drawImage(logoImg, cardX + 52, cardY + 73, 84, 84);
    ctx.restore();
  }

  // ชื่อหน่วยงานและประเภทบัตร
  const textLeft = logoImg ? cardX + 166 : cardX + 56;
  ctx.fillStyle = "#f6e7b8";
  ctx.font = "600 22px 'Sarabun', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("บัตรคิวอิเล็กทรอนิกส์ (E-TICKET)", textLeft, cardY + 86);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 32px 'Prompt', sans-serif";
  ctx.fillText("สำนักงานพัฒนาฝีมือแรงงานลำพูน", textLeft, cardY + 132);

  ctx.fillStyle = "#e8ddf7";
  ctx.font = "500 23px 'Sarabun', sans-serif";
  ctx.fillText(`วันที่ ${formatThaiDateShort()} • ${typeConfig.shortLabel}`, textLeft, cardY + 174);

  // ส่วนหมายเลขคิวขนาดใหญ่
  ctx.textAlign = "center";
  ctx.fillStyle = "#6e637f";
  ctx.font = "700 26px 'Sarabun', sans-serif";
  ctx.fillText("หมายเลขคิวของท่าน", width / 2, cardY + 318);

  ctx.fillStyle = "#36105e";
  ctx.font = "800 156px 'Prompt', sans-serif";
  ctx.fillText(ticket.queue_code, width / 2, cardY + 468);

  ctx.fillStyle = "#423752";
  ctx.font = "700 28px 'Sarabun', sans-serif";
  const holderLine = ticket.first_name
    ? `ผู้รับบริการ: คุณ ${ticket.first_name} ${ticket.last_name === "-" ? "" : ticket.last_name}`
    : typeConfig.label;
  ctx.fillText(holderLine.trim(), width / 2, cardY + 530);

  ctx.fillStyle = "#5b2191";
  ctx.font = "600 24px 'Sarabun', sans-serif";
  ctx.fillText(typeConfig.counterName, width / 2, cardY + 572);

  // เส้นปรุแบ่งส่วนตั๋ว
  const dividerY = cardY + 628;
  ctx.save();
  ctx.strokeStyle = "#d8cee6";
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(cardX + 36, dividerY);
  ctx.lineTo(cardX + cardW - 36, dividerY);
  ctx.stroke();
  ctx.restore();

  // กล่อง QR Code ด้านล่าง
  const qrSize = 270;
  const qrBoxX = (width - (qrSize + 44)) / 2;
  const qrBoxY = dividerY + 48;
  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrSize + 44, qrSize + 44, 22);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#e8e1f2";
  ctx.stroke();

  const qrSourceCanvas = document.querySelector("#ticket-qr-holder canvas");
  const qrSourceImg = document.querySelector("#ticket-qr-holder img");
  if (qrSourceCanvas) {
    ctx.drawImage(qrSourceCanvas, qrBoxX + 22, qrBoxY + 22, qrSize, qrSize);
  } else if (qrSourceImg && qrSourceImg.complete) {
    ctx.drawImage(qrSourceImg, qrBoxX + 22, qrBoxY + 22, qrSize, qrSize);
  }

  ctx.fillStyle = "#423752";
  ctx.font = "700 24px 'Sarabun', sans-serif";
  ctx.fillText("สแกน QR Code เพื่อเปิดติดตามสถานะคิวแบบเรียลไทม์", width / 2, qrBoxY + qrSize + 92);

  ctx.fillStyle = "#6e637f";
  ctx.font = "500 21px 'Sarabun', sans-serif";
  ctx.fillText("กรุณาแสดงบัตรคิวนี้ต่อเจ้าหน้าที่เมื่อถึงลำดับของท่าน", width / 2, qrBoxY + qrSize + 130);

  ctx.restore();

  // ขอบบัตรและรอยเว้าด้านข้าง
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#5b2191";
  ctx.stroke();

  [cardX, cardX + cardW].forEach((cx) => {
    ctx.beginPath();
    ctx.arc(cx, cardY + 628, 22, 0, Math.PI * 2);
    ctx.fillStyle = "#f4f1f8";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#5b2191";
    ctx.stroke();
  });

  // สั่งดาวน์โหลดเป็นไฟล์ PNG
  const filename = `DSD_Ticket_${ticket.queue_code}_${appState.todayKey}.png`;
  canvas.toBlob((blob) => {
    if (!blob) {
      showToast("ไม่สามารถสร้างไฟล์ภาพบัตรคิวได้");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`บันทึกภาพบัตรคิว ${ticket.queue_code} เรียบร้อยแล้ว`);
  }, "image/png");
}

/* ============================================================================
 * 7. EXCEL EXPORT SERVICE
 * ========================================================================== */

function mapBookingsToExcelRows(bookings) {
  return bookings
    .sort((a, b) => a.order_number - b.order_number)
    .map((item) => ({
      "รหัสคิว": item.queue_code,
      "ประเภทบริการ": QUEUE_TYPES[item.queue_type]?.shortLabel ?? item.queue_type,
      "รอบบริการ": item.session_label,
      "ชื่อ": item.first_name,
      "นามสกุล": item.last_name,
      "เบอร์โทรศัพท์": item.phone,
      "ช่องทางรับคิว": item.is_walk_in ? "เจ้าหน้าที่ออกให้ (Walk-in)" : "สแกน QR ออนไลน์",
      "สถานะ": STATUS_META[item.status]?.label ?? item.status,
      "เวลารับคิว": new Date(item.created_at).toLocaleTimeString("th-TH")
    }));
}

function exportDailyBookingsToExcel() {
  if (appState.adminBookings.length === 0) {
    showToast("ยังไม่มีข้อมูลคิวสำหรับส่งออกในวันนี้");
    return;
  }

  const workbook = XLSX.utils.book_new();
  const sheetsConfig = [
    { name: "ประชาชนทั่วไป", filter: (b) => b.queue_type === "general" },
    { name: "สัมภาษณ์ช่าง_เช้า", filter: (b) => b.queue_type === "interview_morning" },
    { name: "สัมภาษณ์ช่าง_บ่าย", filter: (b) => b.queue_type === "interview_afternoon" }
  ];

  sheetsConfig.forEach(({ name, filter }) => {
    const rows = mapBookingsToExcelRows(appState.adminBookings.filter(filter));
    const worksheet = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ "หมายเหตุ": "ไม่มีผู้รับบริการในรอบนี้" }]);
    XLSX.utils.book_append_sheet(workbook, worksheet, name);
  });

  XLSX.writeFile(workbook, `DSD_Lamphun_Queue_${appState.todayKey}.xlsx`);
  showToast("ดาวน์โหลดไฟล์ Excel เรียบร้อยแล้ว");
}

/* ============================================================================
 * 8. UI RENDERING FUNCTIONS (Standard Mode + TV Display Mode)
 * ========================================================================== */

function showToast(message) {
  const toastEl = document.getElementById("toast-banner");
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.add("hidden"), 4200);
}

function openConfirmActionModal(titleText, messageText, confirmButtonText, isDanger, onConfirm) {
  document.getElementById("confirm-modal-title").textContent = titleText;
  document.getElementById("confirm-modal-message").textContent = messageText;
  const okBtn = document.getElementById("btn-confirm-modal-ok");
  okBtn.textContent = confirmButtonText;
  okBtn.className = `btn ${isDanger ? "btn-danger" : "btn-primary"} btn-full`;
  appState.pendingConfirmCallback = onConfirm;
  document.getElementById("confirm-action-modal").classList.remove("hidden");
}

function closeAllModals() {
  [
    "lookup-modal",
    "walkin-modal",
    "qr-modal",
    "edit-admin-modal",
    "confirm-action-modal",
    "turn-alert-modal"
  ].forEach((id) => {
    document.getElementById(id)?.classList.add("hidden");
  });
  appState.pendingConfirmCallback = null;
  stopRepeatingTurnAlert();
}

function updateCitizenAlertButtonUI() {
  const btn = document.getElementById("btn-enable-audio");
  if (!btn) return;
  if (appState.audioUnlocked) {
    btn.className = "btn btn-success";
    btn.innerHTML = `${SVG_ICONS.bellActive}<span>เปิดแจ้งเตือนเสียงและสั่นแล้ว</span>`;
  } else {
    btn.className = "btn btn-gold";
    btn.innerHTML = `${SVG_ICONS.bell}<span>เปิดเสียงและสั่นแจ้งเตือน</span>`;
  }
}

function renderLiveBoard() {
  const board = appState.publicBoard;
  const container = document.getElementById("live-board-container");

  container.innerHTML = Object.values(QUEUE_TYPES)
    .map((type) => {
      const servingCode = board.serving_code?.[type.key] ?? "-";
      const issuedCount = board.counters?.[type.key] ?? 0;
      const quotaUsed = board.counters?.[type.quotaKey] ?? 0;
      const quotaPercent = Math.min(100, Math.round((quotaUsed / type.maxDailyQuota) * 100));
      const isFull = quotaUsed >= type.maxDailyQuota;
      const avgMinutes = board.avg_wait_minutes?.[type.key] ?? type.defaultAvgMinutes;
      const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));
      const estimatedNewWait = (waitingNow + 1) * avgMinutes;

      return `
        <div class="live-box ${type.isGoldTheme ? "gold-accent" : ""}">
          <div class="live-box-top">
            <div class="live-label">${type.shortLabel}</div>
            <span class="live-now-tag">${servingCode === "-" ? "รอเรียกคิว" : "กำลังเรียก"}</span>
          </div>
          <div class="live-code tabular-nums">${escapeHtml(servingCode)}</div>
          <div class="quota-progress-track">
            <div class="quota-progress-fill ${isFull ? "is-full" : ""}" style="width: ${quotaPercent}%"></div>
          </div>
          <div class="live-meta-row tabular-nums">
            <span>รอรับบริการ <strong>${waitingNow}</strong> คิว</span>
            <span>โควตา <strong>${quotaUsed}/${type.maxDailyQuota}</strong></span>
          </div>
          <div class="wait-badge tabular-nums">
            ${SVG_ICONS.clock}
            <span>เฉลี่ย ${avgMinutes} นาที/คิว • จองตอนนี้รอ ~${estimatedNewWait} นาที</span>
          </div>
        </div>
      `;
    })
    .join("");

  updateServiceSelectorQuotaStates();
}

// วาดหน้าจอทีวีแสดงผล (?tv=1) พร้อมตรวจจับคิวเปลี่ยนเพื่อกระพริบการ์ดและประกาศเสียง
function renderTvDisplayBoard() {
  const board = appState.publicBoard;
  const grid = document.getElementById("tv-board-grid");
  if (!grid) return;

  const changedAnnouncements = [];

  grid.innerHTML = Object.values(QUEUE_TYPES)
    .map((type) => {
      const servingCode = board.serving_code?.[type.key] ?? "-";
      const prevCode = appState.prevTvServingCodes[type.key];
      const hasChangedToActive =
        appState.tvBoardInitialized && servingCode !== "-" && servingCode !== prevCode;

      if (hasChangedToActive) {
        changedAnnouncements.push({ type, servingCode });
      }
      appState.prevTvServingCodes[type.key] = servingCode;

      const issuedCount = board.counters?.[type.key] ?? 0;
      const avgMinutes = board.avg_wait_minutes?.[type.key] ?? type.defaultAvgMinutes;
      const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));

      return `
        <div class="tv-card ${type.isGoldTheme ? "tv-gold" : ""} ${hasChangedToActive ? "tv-flash" : ""}">
          <div>
            <div class="tv-card-title">${type.shortLabel}</div>
            <div class="tv-card-counter">${type.counterName}</div>
          </div>
          <div class="tv-code-stage">
            <div class="tv-code-caption">${servingCode === "-" ? "รอเรียกคิวถัดไป" : "กำลังให้บริการหมายเลข"}</div>
            <div class="tv-code-huge tabular-nums">${escapeHtml(servingCode)}</div>
          </div>
          <div class="tv-card-stats tabular-nums">
            <div class="tv-stat-pill">
              <div class="tv-stat-label">คิวรอรับบริการ</div>
              <div class="tv-stat-num">${waitingNow} คิว</div>
            </div>
            <div class="tv-stat-pill">
              <div class="tv-stat-label">เวลารอเฉลี่ย</div>
              <div class="tv-stat-num">~${avgMinutes} นาที</div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  appState.tvBoardInitialized = true;

  if (appState.tvAudioEnabled && changedAnnouncements.length > 0) {
    const latest = changedAnnouncements[changedAnnouncements.length - 1];
    const spokenCode = formatQueueCodeForSpeech(latest.servingCode);
    announceWithThaiFemaleVoice(
      `ขอเชิญหมายเลข ${spokenCode} ที่${latest.type.counterName} ค่ะ`,
      "serving"
    );
  }
}

function updateServiceSelectorQuotaStates() {
  const board = appState.publicBoard;
  const generalUsed = board.counters?.general ?? 0;
  const interviewUsed = board.counters?.interview_total ?? 0;
  const generalFull = generalUsed >= 30;
  const interviewFull = interviewUsed >= 20;

  document.getElementById("quota-general").textContent = `${generalUsed}/30`;
  document.getElementById("quota-interview-am").textContent = `${interviewUsed}/20`;
  document.getElementById("quota-interview-pm").textContent = `${interviewUsed}/20`;

  const syncCardState = (typeKey, tagId, isFull) => {
    const card = document.querySelector(`.service-option[data-queue-type="${typeKey}"]`);
    const tag = document.getElementById(tagId);
    if (!card || !tag) return;
    card.classList.toggle("is-full", isFull);
    tag.textContent = isFull ? "เต็มแล้ว" : "ว่าง";
    tag.className = `status-chip ${isFull ? "chip-full" : "chip-open"}`;
  };

  syncCardState("general", "status-tag-general", generalFull);
  syncCardState("interview_morning", "status-tag-interview-am", interviewFull);
  syncCardState("interview_afternoon", "status-tag-interview-pm", interviewFull);

  const submitBtn = document.getElementById("btn-submit-booking");
  const selectedIsFull = isQuotaFullForType(appState.selectedBookingType, board);
  submitBtn.disabled = selectedIsFull;
  submitBtn.textContent = selectedIsFull
    ? "โควตาบริการประเภทนี้เต็มแล้วสำหรับวันนี้"
    : "ยืนยันลงทะเบียนรับบัตรคิวออนไลน์";
}

function renderCitizenTicket() {
  const bookingCard = document.getElementById("booking-form-card");
  const ticketCard = document.getElementById("my-ticket-card");

  if (!appState.myTicket) {
    bookingCard.classList.remove("hidden");
    ticketCard.classList.add("hidden");
    ticketCard.classList.remove("ticket-alert-pulse");
    stopRepeatingTurnAlert();
    return;
  }

  bookingCard.classList.add("hidden");
  ticketCard.classList.remove("hidden");

  const ticket = appState.myTicket;
  const typeConfig = QUEUE_TYPES[ticket.queue_type];
  const metrics = calculateQueueWaitMetrics(ticket, appState.publicBoard);

  document.getElementById("ticket-service-name").textContent = typeConfig.label;
  document.getElementById("ticket-date-badge").textContent = formatThaiDateShort();
  document.getElementById("ticket-queue-code").textContent = ticket.queue_code;
  document.getElementById("ticket-holder-name").textContent = ticket.first_name
    ? `ผู้รับบริการ: คุณ ${ticket.first_name} ${ticket.last_name === "-" ? "" : ticket.last_name}`
    : "ตรวจสอบสถานะคิวของท่าน";

  renderTicketQrCode(ticket);
  updateCitizenAlertButtonUI();
  updateTicketProgressSteps(metrics.stage);
  updateTicketWaitBox(metrics, ticket.queue_code, typeConfig.counterName);
}

function updateTicketProgressSteps(stage) {
  const stepNear = document.getElementById("step-near");
  const stepServing = document.getElementById("step-serving");
  stepNear.className = "progress-step";
  stepServing.className = "progress-step";

  if (stage === "near") {
    stepNear.classList.add("near");
  } else if (stage === "serving") {
    stepNear.classList.add("done");
    stepServing.classList.add("serving");
  } else if (stage === "completed" || stage === "passed") {
    stepNear.classList.add("done");
    stepServing.classList.add("done");
  }
}

function updateTicketWaitBox(metrics, queueCode, counterName) {
  const ticketCard = document.getElementById("my-ticket-card");
  const waitBox = document.getElementById("ticket-wait-box");
  const headlineEl = document.getElementById("ticket-status-headline");
  const detailEl = document.getElementById("ticket-wait-detail");
  const rateBadgeEl = document.getElementById("ticket-rate-badge");

  waitBox.className = "wait-status-box";
  ticketCard.classList.toggle("ticket-alert-pulse", metrics.stage === "serving");
  rateBadgeEl.textContent = `เจ้าหน้าที่กำหนดเวลารอเฉลี่ย ~${metrics.avgMinutes} นาที / คิว`;

  const stageRenderer = {
    serving: () => {
      waitBox.classList.add("is-serving");
      headlineEl.textContent = "ถึงคิวของท่านแล้ว เชิญเข้ารับบริการ";
      detailEl.textContent = `กรุณาแสดงหน้าจอนี้ที่ ${counterName}`;
      triggerCitizenAlertOnce({
        signature: `${queueCode}_serving`,
        level: "serving",
        queueCode,
        counterName,
        speechText: `ถึงคิวของท่านแล้วค่ะ ขอเชิญหมายเลข ${formatQueueCodeForSpeech(queueCode)} ที่${counterName} ค่ะ`
      });
    },
    near: () => {
      waitBox.classList.add("is-near");
      headlineEl.textContent = "ใกล้ถึงเวลาของท่านแล้ว กรุณาเตรียมตัว";
      const aheadText = metrics.peopleAhead === 0 ? "ท่านเป็นคิวถัดไป" : `มีผู้รออยู่ก่อนหน้า ${metrics.peopleAhead} คิว`;
      detailEl.textContent = `${aheadText} • คาดว่าจะถึงคิวในอีก ~${metrics.waitMinutes} นาที (ประมาณ ${formatEstimatedClockTime(metrics.waitMinutes)})`;
      triggerCitizenAlertOnce({
        signature: `${queueCode}_near_${metrics.turnsRemaining}`,
        level: "near",
        queueCode,
        counterName,
        speechText: `แจ้งเตือนค่ะ หมายเลข ${formatQueueCodeForSpeech(queueCode)} ใกล้ถึงคิวของท่านแล้ว เหลือเวลาอีกประมาณ ${metrics.waitMinutes} นาที กรุณาเตรียมตัวนะคะ`
      });
    },
    completed: () => {
      stopRepeatingTurnAlert();
      waitBox.classList.add("is-completed");
      headlineEl.textContent = "เสร็จสิ้นการรับบริการเรียบร้อยแล้ว";
      detailEl.textContent = "ขอบคุณที่ใช้บริการสำนักงานพัฒนาฝีมือแรงงานลำพูน";
    },
    passed: () => {
      stopRepeatingTurnAlert();
      headlineEl.textContent = "เลยลำดับคิวของท่านแล้ว";
      detailEl.textContent = "หากยังไม่ได้รับบริการ กรุณาติดต่อเจ้าหน้าที่ประชาสัมพันธ์เพื่อตรวจสอบคิว";
    },
    waiting: () => {
      stopRepeatingTurnAlert();
      headlineEl.textContent = "กำลังรอเรียกคิว";
      detailEl.textContent = `รออีก ${metrics.peopleAhead} คิวก่อนหน้า • คาดว่าจะถึงในอีก ~${metrics.waitMinutes} นาที (ประมาณ ${formatEstimatedClockTime(metrics.waitMinutes)})`;
    }
  };

  (stageRenderer[metrics.stage] ?? stageRenderer.waiting)();
}

// แจ้งเตือนครบทุกช่องทางมาตรฐาน (เสียงกระดิ่ง + เสียงพูด + สั่น + Notification + Popup ถึงคิว)
function triggerCitizenAlertOnce({ signature, level, queueCode, counterName, speechText }) {
  if (appState.lastNotifiedSignature === signature) return;
  appState.lastNotifiedSignature = signature;
  appState.lastTurnSpeechText = speechText;

  showToast(speechText);
  sendSystemNotification(
    level === "serving" ? `ถึงคิวของท่านแล้ว (${queueCode})` : `ใกล้ถึงคิวของท่านแล้ว (${queueCode})`,
    level === "serving" ? `กรุณาแสดงบัตรคิวที่ ${counterName}` : speechText
  );

  if (level === "serving") {
    triggerDeviceVibration([400, 150, 400, 150, 600]);
    announceWithThaiFemaleVoice(speechText, "serving");

    // เปิด Popup แจ้งเตือนเด่นชัดบนหน้าจอมือถือประชาชน
    document.getElementById("turn-alert-code").textContent = queueCode;
    document.getElementById("turn-alert-counter").textContent = `เชิญที่ ${counterName}`;
    document.getElementById("turn-alert-modal").classList.remove("hidden");

    // สั่นและส่งเสียงกระดิ่งเตือนซ้ำ 1 ครั้งหลังผ่านไป 6 วินาทีหากยังไม่ได้กดรับทราบ
    stopRepeatingTurnAlert();
    let repeatCount = 0;
    appState.repeatAlertTimer = setInterval(() => {
      repeatCount += 1;
      triggerDeviceVibration([350, 150, 350]);
      playNotificationChime("serving");
      if (repeatCount >= 2) stopRepeatingTurnAlert();
    }, 6000);
  } else {
    triggerDeviceVibration([250, 120, 250]);
    announceWithThaiFemaleVoice(speechText, "near");
  }
}

function renderAdminQueueTable() {
  Object.keys(QUEUE_TYPES).forEach((typeKey) => {
    const waitingCount = appState.adminBookings.filter(
      (b) => b.queue_type === typeKey && b.status === "waiting"
    ).length;
    const badge = document.getElementById(`tab-count-${typeKey}`);
    if (badge) badge.textContent = String(waitingCount);
  });

  const tabItems = appState.adminBookings
    .filter((item) => item.queue_type === appState.activeAdminTab)
    .sort((a, b) => a.order_number - b.order_number);

  document.getElementById("kpi-total").textContent = String(tabItems.length);
  document.getElementById("kpi-waiting").textContent = String(tabItems.filter((i) => i.status === "waiting").length);
  document.getElementById("kpi-serving").textContent = String(tabItems.filter((i) => i.status === "serving").length);
  document.getElementById("kpi-completed").textContent = String(tabItems.filter((i) => i.status === "completed").length);

  const avgSelect = document.getElementById("select-avg-wait");
  avgSelect.value = String(appState.publicBoard.avg_wait_minutes?.[appState.activeAdminTab] ?? 10);

  const keyword = appState.adminSearchQuery.trim().toLowerCase();
  const filtered = keyword
    ? tabItems.filter((item) =>
        `${item.queue_code} ${item.first_name} ${item.last_name} ${item.phone}`
          .toLowerCase()
          .includes(keyword)
      )
    : tabItems;

  const tbody = document.getElementById("admin-queue-tbody");
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 28px; color:var(--slate-500);">${keyword ? "ไม่พบคิวที่ตรงกับคำค้นหา" : "ยังไม่มีผู้จองคิวในประเภทนี้"}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const meta = STATUS_META[item.status] ?? { label: item.status, chipClass: "" };
      let actionsHtml = "-";
      if (item.status === "serving") {
        actionsHtml = `<button class="btn btn-success btn-xs" data-complete-id="${item.booking_id}">${SVG_ICONS.check}<span>เสร็จสิ้น</span></button>`;
      } else if (item.status === "waiting") {
        actionsHtml = `<button class="btn btn-outline btn-xs" data-skip-id="${item.booking_id}">ข้ามคิว</button>`;
      } else if (item.status === "skipped") {
        actionsHtml = `<button class="btn btn-gold btn-xs" data-restore-id="${item.booking_id}">${SVG_ICONS.restore}<span>คืนคิว</span></button>`;
      }

      return `
        <tr class="${item.status === "serving" ? "row-serving" : ""}">
          <td><strong class="font-display tabular-nums" style="color:var(--dsd-purple-900);">${escapeHtml(item.queue_code)}</strong></td>
          <td>${escapeHtml(item.first_name)} ${escapeHtml(item.last_name)}</td>
          <td class="tabular-nums">${escapeHtml(item.phone)}</td>
          <td>${item.is_walk_in ? "Walk-in" : "QR ออนไลน์"}</td>
          <td><span class="status-chip ${meta.chipClass}">${meta.label}</span></td>
          <td>${actionsHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function renderAdminListTable() {
  const tbody = document.getElementById("admin-list-tbody");
  const isSuperAdmin = appState.currentAdminRole === "super_admin";

  tbody.innerHTML = appState.adminList
    .map((admin) => {
      const isSuper = admin.role === "super_admin";
      const actionHtml =
        isSuperAdmin && !isSuper
          ? `
            <button class="btn btn-outline btn-xs" style="margin-right:4px;" data-edit-admin-uid="${escapeHtml(admin.admin_uid)}">แก้ไข</button>
            <button class="btn btn-ghost-danger btn-xs" data-delete-admin-uid="${escapeHtml(admin.admin_uid)}">ลบสิทธิ์</button>
          `
          : "-";

      return `
        <tr>
          <td><strong>${escapeHtml(admin.display_name || "-")}</strong></td>
          <td>${escapeHtml(admin.email)}</td>
          <td><span class="status-chip ${isSuper ? "chip-super" : "chip-staff"}">${isSuper ? "แอดมินหลัก" : "เจ้าหน้าที่"}</span></td>
          <td>${actionHtml}</td>
        </tr>
      `;
    })
    .join("");
}

/* ============================================================================
 * 9. REALTIME SUBSCRIPTIONS & PERSISTENCE
 * ========================================================================== */

function saveMyTicketLocally(ticket) {
  appState.myTicket = ticket;
  appState.renderedTicketQrKey = "";
  localStorage.setItem(`dsd_ticket_${appState.todayKey}`, JSON.stringify(ticket));
  renderCitizenTicket();
}

function restoreMyTicketFromStorage() {
  // รองรับการสแกน QR Code จากภาพบัตรคิวที่เซฟไว้ (?q=...&t=...&n=...&d=...)
  const params = new URLSearchParams(window.location.search);
  const qrCode = params.get("q");
  const qrType = params.get("t");
  const qrOrder = Number(params.get("n"));
  const qrDate = params.get("d");

  if (qrCode && qrType && QUEUE_TYPES[qrType] && Number.isInteger(qrOrder) && qrOrder > 0) {
    window.history.replaceState({}, document.title, getCleanBaseUrl());
    if (qrDate && qrDate !== appState.todayKey) {
      showToast("บัตรคิวนี้เป็นรายการของวันก่อนหน้า กรุณาลงทะเบียนรับคิวใหม่สำหรับวันนี้");
    } else {
      const restoredFromQr = {
        queue_code: qrCode,
        queue_type: qrType,
        order_number: qrOrder,
        session_label: QUEUE_TYPES[qrType].sessionLabel
      };
      appState.myTicket = restoredFromQr;
      localStorage.setItem(`dsd_ticket_${appState.todayKey}`, JSON.stringify(restoredFromQr));
      return;
    }
  }

  const raw = localStorage.getItem(`dsd_ticket_${appState.todayKey}`);
  if (!raw) return;
  try {
    appState.myTicket = JSON.parse(raw);
  } catch {
    localStorage.removeItem(`dsd_ticket_${appState.todayKey}`);
  }
}

function subscribePublicBoardRealtime() {
  onValue(ref(database, `public_board/${appState.todayKey}`), (snapshot) => {
    appState.publicBoard = snapshot.exists() ? snapshot.val() : createEmptyPublicBoard();
    if (appState.isTvMode) {
      renderTvDisplayBoard();
      return;
    }
    renderLiveBoard();
    renderCitizenTicket();
    if (appState.currentAdminUser) renderAdminQueueTable();
  });
}

function unsubscribeAdminDataRealtime() {
  appState.adminUnsubscribers.forEach((unsub) => {
    try { unsub(); } catch {}
  });
  appState.adminUnsubscribers = [];
  appState.adminBookings = [];
  appState.adminList = [];
}

function subscribeAdminDataRealtime() {
  unsubscribeAdminDataRealtime();

  const unsubBookings = onValue(ref(database, `private_bookings/${appState.todayKey}`), (snapshot) => {
    const raw = snapshot.val() ?? {};
    appState.adminBookings = Object.values(raw);
    renderAdminQueueTable();
  });

  const unsubAdmins = onValue(ref(database, "admins"), (snapshot) => {
    const raw = snapshot.val() ?? {};
    appState.adminList = Object.values(raw);
    renderAdminListTable();
  });

  appState.adminUnsubscribers.push(unsubBookings, unsubAdmins);
}

/* ============================================================================
 * 10. EVENT CONTROLLERS & BOOTSTRAP
 * ========================================================================== */

function bindPasswordToggle(inputId, btnId) {
  const btn = document.getElementById(btnId);
  const input = document.getElementById(inputId);
  if (!btn || !input) return;
  btn.addEventListener("click", () => {
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    btn.innerHTML = isHidden ? SVG_ICONS.eyeOff : SVG_ICONS.eye;
  });
}

function bindTvModeListeners() {
  const qrHolder = document.getElementById("tv-qr-holder");
  if (qrHolder) {
    qrHolder.innerHTML = "";
    new QRCode(qrHolder, {
      text: getCleanBaseUrl(),
      width: 82,
      height: 82,
      colorDark: "#240a42",
      colorLight: "#ffffff"
    });
  }

  document.getElementById("btn-tv-audio").addEventListener("click", () => {
    appState.tvAudioEnabled = !appState.tvAudioEnabled;
    const btn = document.getElementById("btn-tv-audio");
    if (appState.tvAudioEnabled) {
      unlockDeviceAlerts({
        playTestTone: true,
        speakMessage: "เปิดระบบเสียงประกาศเรียกคิวบนหน้าจอแสดงผลเรียบร้อยแล้วค่ะ"
      });
      btn.className = "btn btn-success";
      btn.innerHTML = `${SVG_ICONS.volume}<span>เสียงประกาศเปิดอยู่</span>`;
    } else {
      window.speechSynthesis?.cancel();
      btn.className = "btn btn-gold";
      btn.innerHTML = `${SVG_ICONS.volume}<span>เปิดเสียงประกาศบนจอทีวี</span>`;
    }
  });

  document.getElementById("btn-tv-fullscreen").addEventListener("click", async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showToast("เบราว์เซอร์นี้ไม่รองรับการสลับโหมดเต็มหน้าจออัตโนมัติ (กด F11 แทนได้)");
    }
  });
}

function bindEventListeners() {
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeAllModals();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAllModals();
  });

  ["input-phone", "lookup-phone-input", "walkin-phone"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", (event) => {
      event.target.value = sanitizePhoneDigits(event.target.value);
    });
  });

  bindPasswordToggle("admin-password", "btn-toggle-admin-login-pw");
  bindPasswordToggle("new-admin-password", "btn-toggle-new-admin-pw");

  // สลับมุมมองประชาชน <-> เจ้าหน้าที่
  document.getElementById("btn-toggle-admin-view").addEventListener("click", () => {
    appState.isAdminViewOpen = !appState.isAdminViewOpen;
    document.getElementById("citizen-view").classList.toggle("hidden", appState.isAdminViewOpen);
    document.getElementById("admin-view").classList.toggle("hidden", !appState.isAdminViewOpen);
    document.getElementById("btn-toggle-admin-view").innerHTML = appState.isAdminViewOpen
      ? `${SVG_ICONS.arrowLeft}<span>กลับหน้าประชาชน</span>`
      : `${SVG_ICONS.lock}<span>เจ้าหน้าที่</span>`;
  });

  // ทดสอบเสียงเรียก
  document.getElementById("btn-test-voice").addEventListener("click", () => {
    unlockDeviceAlerts({
      playTestTone: true,
      speakMessage: "สวัสดีค่ะ ระบบแจ้งเตือนคิว สำนักงานพัฒนาฝีมือแรงงานลำพูน พร้อมให้บริการแล้วค่ะ"
    });
  });

  // เลือกประเภทบริการ
  document.getElementById("service-selector").addEventListener("click", (event) => {
    const card = event.target.closest(".service-option[data-queue-type]");
    if (!card) return;
    document.querySelectorAll(".service-option").forEach((el) => el.classList.remove("active"));
    card.classList.add("active");
    appState.selectedBookingType = card.dataset.queueType;
    updateServiceSelectorQuotaStates();
  });

  // ส่งฟอร์มจองคิวประชาชน (ปลดล็อกเสียงและระบบสั่นทันทีในจังหวะกดยืนยัน)
  document.getElementById("citizen-booking-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    unlockDeviceAlerts({ playTestTone: false });

    const payload = {
      firstName: document.getElementById("input-first-name").value,
      lastName: document.getElementById("input-last-name").value,
      phone: document.getElementById("input-phone").value
    };

    const validationError = validateBookingPayload(payload);
    if (validationError) return showToast(validationError);

    const submitBtn = document.getElementById("btn-submit-booking");
    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังออกบัตรคิว...";
    try {
      const booking = await reserveQueueSlot(appState.selectedBookingType, payload, false);
      saveMyTicketLocally(booking);
      event.target.reset();
      showToast(`ลงทะเบียนสำเร็จ ท่านได้รับหมายเลขคิว ${booking.queue_code}`);
    } catch (error) {
      showToast(error.message);
    } finally {
      updateServiceSelectorQuotaStates();
    }
  });

  // ปุ่มเปิดเสียง/สั่น/ป้ายแจ้งเตือนบนบัตรคิว + ปุ่มบันทึกภาพบัตรคิว
  document.getElementById("btn-enable-audio").addEventListener("click", () => {
    unlockDeviceAlerts({
      playTestTone: true,
      requestOsBanner: true,
      speakMessage: "เปิดแจ้งเตือนเสียงและระบบสั่นเรียบร้อยแล้วค่ะ ระบบจะแจ้งเตือนทันทีเมื่อใกล้ถึงคิวของท่าน"
    });
  });

  document.getElementById("btn-save-ticket-image").addEventListener("click", () => {
    saveTicketAsImage(appState.myTicket);
  });

  // ปุ่มใน Popup ถึงคิวแล้ว
  document.getElementById("btn-turn-alert-replay").addEventListener("click", () => {
    triggerDeviceVibration([300, 120, 300]);
    announceWithThaiFemaleVoice(
      appState.lastTurnSpeechText || "ถึงคิวของท่านแล้วค่ะ เชิญเข้ารับบริการค่ะ",
      "serving"
    );
  });
  document.getElementById("btn-turn-alert-ack").addEventListener("click", closeAllModals);

  document.getElementById("btn-book-another").addEventListener("click", () => {
    openConfirmActionModal(
      "สลับกลับหน้าลงทะเบียนใหม่",
      "ต้องการกลับไปหน้าจองคิวใหม่หรือไม่? (คิวเดิมของท่านยังคงอยู่และสามารถค้นหาได้ด้วยเบอร์โทรศัพท์)",
      "กลับหน้าจองคิว",
      false,
      async () => {
        localStorage.removeItem(`dsd_ticket_${appState.todayKey}`);
        appState.myTicket = null;
        appState.renderedTicketQrKey = "";
        appState.lastNotifiedSignature = "";
        renderCitizenTicket();
      }
    );
  });

  // ค้นหาคิวเดิมด้วยเบอร์โทรศัพท์
  document.getElementById("btn-open-lookup").addEventListener("click", () => {
    document.getElementById("lookup-phone-input").value = "";
    document.getElementById("lookup-modal").classList.remove("hidden");
    document.getElementById("lookup-phone-input").focus();
  });
  document.getElementById("btn-close-lookup").addEventListener("click", closeAllModals);

  document.getElementById("btn-confirm-lookup").addEventListener("click", async () => {
    unlockDeviceAlerts({ playTestTone: false });
    const phone = sanitizePhoneDigits(document.getElementById("lookup-phone-input").value);
    if (!/^0\d{9}$/.test(phone)) return showToast("กรุณากรอกเบอร์โทร 10 หลักให้ถูกต้อง");

    const btn = document.getElementById("btn-confirm-lookup");
    btn.disabled = true;
    btn.textContent = "กำลังค้นหา...";
    try {
      const found = await findTicketByPhone(phone);
      if (!found) return showToast("ไม่พบข้อมูลการจองคิวของเบอร์นี้ในวันนี้");
      saveMyTicketLocally(found);
      closeAllModals();
      showToast(`กู้คืนบัตรคิว ${found.queue_code} สำเร็จ`);
    } catch {
      showToast("ไม่สามารถค้นหาคิวได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      btn.disabled = false;
      btn.textContent = "ค้นหาคิว";
    }
  });

  // ล็อกอินเจ้าหน้าที่
  document.getElementById("admin-login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("admin-email").value.trim();
    const password = document.getElementById("admin-password").value;
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const adminProfile = await verifyIsRegisteredAdmin(credential.user.uid);
      if (!adminProfile) {
        await signOut(auth);
        return showToast("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ กรุณาติดต่อผู้ดูแลหลัก");
      }
      event.target.reset();
      showToast("เข้าสู่ระบบเจ้าหน้าที่สำเร็จ");
    } catch {
      showToast("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    }
  });

  document.getElementById("btn-admin-logout").addEventListener("click", async () => {
    unsubscribeAdminDataRealtime();
    await signOut(auth);
    showToast("ออกจากระบบเจ้าหน้าที่แล้ว");
  });

  // เปิดจอทีวีแสดงผลในหน้าต่างใหม่
  document.getElementById("btn-open-tv").addEventListener("click", () => {
    window.open(`${getCleanBaseUrl()}?tv=1`, "_blank", "noopener");
  });

  // สลับแท็บและช่องค้นหาหลังบ้าน
  document.getElementById("admin-type-tabs").addEventListener("click", (event) => {
    const tabBtn = event.target.closest(".tab-btn[data-admin-type]");
    if (!tabBtn) return;
    document.querySelectorAll(".tab-btn").forEach((el) => el.classList.remove("active"));
    tabBtn.classList.add("active");
    appState.activeAdminTab = tabBtn.dataset.adminType;
    renderAdminQueueTable();
  });

  document.getElementById("admin-search-input").addEventListener("input", (event) => {
    appState.adminSearchQuery = event.target.value;
    renderAdminQueueTable();
  });

  document.getElementById("btn-call-next").addEventListener("click", () => {
    callNextWaitingQueue(appState.activeAdminTab);
  });

  document.getElementById("btn-recall-current").addEventListener("click", () => {
    const servingItem = appState.adminBookings.find(
      (item) => item.queue_type === appState.activeAdminTab && item.status === "serving"
    );
    if (!servingItem) return showToast("ยังไม่มีคิวที่กำลังเรียกในขณะนี้");
    announceCalledBooking(servingItem);
  });

  // Walk-in Modal
  document.getElementById("btn-walkin-modal").addEventListener("click", () => {
    document.getElementById("walkin-form").reset();
    document.getElementById("walkin-queue-type").value = appState.activeAdminTab;
    document.getElementById("walkin-modal").classList.remove("hidden");
    document.getElementById("walkin-first-name").focus();
  });
  document.getElementById("btn-close-walkin").addEventListener("click", closeAllModals);

  document.getElementById("walkin-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const queueType = document.getElementById("walkin-queue-type").value;
    const firstName = document.getElementById("walkin-first-name").value.trim();
    const lastName = document.getElementById("walkin-last-name").value.trim() || "-";
    const phone = sanitizePhoneDigits(document.getElementById("walkin-phone").value) || "0000000000";

    if (!firstName) return showToast("กรุณาระบุชื่อผู้รับบริการ");
    try {
      const booking = await reserveQueueSlot(queueType, { firstName, lastName, phone }, true);
      closeAllModals();
      showToast(`ออกคิว Walk-in สำเร็จ: หมายเลข ${booking.queue_code}`);
    } catch (error) {
      showToast(error.message);
    }
  });

  document.getElementById("select-avg-wait").addEventListener("change", async (event) => {
    const minutes = Number(event.target.value);
    await set(ref(database, `public_board/${appState.todayKey}/avg_wait_minutes/${appState.activeAdminTab}`), minutes);
    showToast(`อัปเดตเวลารอเฉลี่ยเป็น ${minutes} นาที/คิว แล้ว`);
  });

  // ปุ่มจัดการรายแถว: เสร็จสิ้น / ข้ามคิว / คืนคิว
  document.getElementById("admin-queue-tbody").addEventListener("click", async (event) => {
    const completeBtn = event.target.closest("button[data-complete-id]");
    if (completeBtn) {
      const bookingId = completeBtn.dataset.completeId;
      const target = appState.adminBookings.find((b) => b.booking_id === bookingId);
      const updates = {
        [`private_bookings/${appState.todayKey}/${bookingId}/status`]: "completed"
      };
      if (target && appState.publicBoard.serving_code?.[target.queue_type] === target.queue_code) {
        updates[`public_board/${appState.todayKey}/serving_code/${target.queue_type}`] = "-";
      }
      await update(ref(database), updates);
      return showToast("บันทึกสถานะเสร็จสิ้นบริการเรียบร้อยแล้ว");
    }

    const skipBtn = event.target.closest("button[data-skip-id]");
    if (skipBtn) {
      const bookingId = skipBtn.dataset.skipId;
      await update(ref(database, `private_bookings/${appState.todayKey}/${bookingId}`), { status: "skipped" });
      return showToast("ปรับสถานะเป็นข้ามคิวเรียบร้อย");
    }

    const restoreBtn = event.target.closest("button[data-restore-id]");
    if (restoreBtn) {
      const bookingId = restoreBtn.dataset.restoreId;
      await update(ref(database, `private_bookings/${appState.todayKey}/${bookingId}`), { status: "waiting" });
      return showToast("คืนสถานะกลับเป็นรอเรียกเรียบร้อยแล้ว");
    }
  });

  // จัดการบัญชีเจ้าหน้าที่
  document.getElementById("create-admin-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("new-admin-name").value;
    const email = document.getElementById("new-admin-email").value;
    const password = document.getElementById("new-admin-password").value;
    try {
      await createAdditionalAdminAccount(name, email, password);
      event.target.reset();
      showToast(`เพิ่มบัญชีเจ้าหน้าที่ ${email} สำเร็จ`);
    } catch (error) {
      showToast(`ไม่สามารถเพิ่มบัญชีได้: ${error.message}`);
    }
  });

  document.getElementById("admin-list-tbody").addEventListener("click", (event) => {
    if (appState.currentAdminRole !== "super_admin") return;

    const editBtn = event.target.closest("button[data-edit-admin-uid]");
    if (editBtn) {
      const targetAdmin = appState.adminList.find((a) => a.admin_uid === editBtn.dataset.editAdminUid);
      if (!targetAdmin) return;
      appState.editingAdminUid = targetAdmin.admin_uid;
      document.getElementById("edit-admin-email-display").value = targetAdmin.email;
      document.getElementById("edit-admin-name-input").value = targetAdmin.display_name || "";
      document.getElementById("edit-admin-modal").classList.remove("hidden");
      return;
    }

    const deleteBtn = event.target.closest("button[data-delete-admin-uid]");
    if (deleteBtn) {
      const targetAdmin = appState.adminList.find((a) => a.admin_uid === deleteBtn.dataset.deleteAdminUid);
      if (!targetAdmin) return;
      openConfirmActionModal(
        "ยืนยันการลบสิทธิ์เจ้าหน้าที่",
        `คุณต้องการเพิกถอนสิทธิ์เจ้าหน้าที่ "${targetAdmin.display_name}" (${targetAdmin.email}) จริงหรือไม่?`,
        "ยืนยันการลบสิทธิ์",
        true,
        async () => {
          await set(ref(database, `admins/${targetAdmin.admin_uid}`), null);
          showToast(`ลบสิทธิ์เจ้าหน้าที่ ${targetAdmin.email} เรียบร้อยแล้ว`);
        }
      );
    }
  });

  document.getElementById("btn-save-edit-admin").addEventListener("click", () => {
    const newName = document.getElementById("edit-admin-name-input").value.trim();
    const targetEmail = document.getElementById("edit-admin-email-display").value;
    if (!newName) return showToast("กรุณาระบุชื่อเจ้าหน้าที่");

    document.getElementById("edit-admin-modal").classList.add("hidden");
    openConfirmActionModal(
      "ยืนยันการแก้ไขข้อมูล",
      `คุณต้องการแก้ไขชื่อเจ้าหน้าที่ (${targetEmail}) เป็น "${newName}" จริงหรือไม่?`,
      "ยืนยันการแก้ไข",
      false,
      async () => {
        await update(ref(database, `admins/${appState.editingAdminUid}`), { display_name: newName });
        showToast("แก้ไขข้อมูลเจ้าหน้าที่เรียบร้อยแล้ว");
      }
    );
  });

  document.getElementById("btn-close-edit-admin").addEventListener("click", closeAllModals);

  document.getElementById("btn-confirm-modal-ok").addEventListener("click", async () => {
    const callback = appState.pendingConfirmCallback;
    closeAllModals();
    if (typeof callback === "function") {
      try {
        await callback();
      } catch (error) {
        showToast(`ดำเนินการไม่สำเร็จ: ${error.message}`);
      }
    }
  });

  document.getElementById("btn-confirm-modal-cancel").addEventListener("click", closeAllModals);

  // ส่งออก Excel และป้าย QR Code
  document.getElementById("btn-export-excel").addEventListener("click", exportDailyBookingsToExcel);

  document.getElementById("btn-show-qr").addEventListener("click", () => {
    const cleanUrl = getCleanBaseUrl();
    const holder = document.getElementById("qr-canvas-holder");
    holder.innerHTML = "";
    new QRCode(holder, { text: cleanUrl, width: 230, height: 230, colorDark: "#240a42", colorLight: "#ffffff" });
    document.getElementById("qr-url-text").textContent = cleanUrl;
    document.getElementById("qr-modal").classList.remove("hidden");
  });
  document.getElementById("btn-close-qr").addEventListener("click", closeAllModals);

  // รีเซ็ตคิววันนี้ทั้งหมด
  document.getElementById("btn-reset-today").addEventListener("click", () => {
    openConfirmActionModal(
      "ยืนยันการรีเซ็ตคิวทั้งหมดของวันนี้",
      "ข้อมูลการจองและหมายเลขคิวทั้งหมดของวันนี้จะถูกล้างและเริ่มนับ 0 ใหม่ (แนะนำให้ส่งออก Excel เก็บไว้ก่อน)",
      "ยืนยันรีเซ็ตคิวทั้งหมด",
      true,
      async () => {
        await set(ref(database, `public_board/${appState.todayKey}`), createEmptyPublicBoard());
        await set(ref(database, `private_bookings/${appState.todayKey}`), null);
        await set(ref(database, `phone_lookup/${appState.todayKey}`), null);

        localStorage.removeItem(`dsd_ticket_${appState.todayKey}`);
        appState.myTicket = null;
        appState.renderedTicketQrKey = "";
        appState.lastNotifiedSignature = "";
        renderCitizenTicket();
        showToast("รีเซ็ตล้างคิววันนี้ทั้งหมดเรียบร้อยแล้ว");
      }
    );
  });
}

function updateHeaderDateTime() {
  if (appState.isTvMode) {
    document.getElementById("tv-date-label").textContent = formatThaiDateShort();
    document.getElementById("tv-live-clock").textContent = `${formatThaiClockNow(true)} น.`;
    return;
  }
  document.getElementById("header-date-label").textContent = formatThaiDateShort();
  document.getElementById("header-live-clock").textContent = formatThaiClockNow(false);
}

function bootstrapApplication() {
  preloadThaiFemaleVoice();

  if ("serviceWorker" in navigator && !appState.isTvMode) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && appState.audioUnlocked && appState.myTicket) {
      requestScreenWakeLock();
    }
  });

  if ("serviceWorker" in navigator && !appState.isTvMode) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  // หากเปิดด้วย ?tv=1 ให้เข้าสู่โหมดจอทีวีแสดงผลทันที
  if (appState.isTvMode) {
    document.body.classList.add("tv-mode");
    document.getElementById("main-gov-header").classList.add("hidden");
    document.getElementById("main-app-container").classList.add("hidden");
    document.getElementById("main-gov-footer").classList.add("hidden");
    document.getElementById("tv-display-view").classList.remove("hidden");

    updateHeaderDateTime();
    bindTvModeListeners();
    subscribePublicBoardRealtime();

    setInterval(() => {
      if (getTodayDateKey() !== appState.todayKey) {
        window.location.reload();
        return;
      }
      updateHeaderDateTime();
    }, 1000);
    return;
  }

  updateHeaderDateTime();
  restoreMyTicketFromStorage();
  bindEventListeners();
  subscribePublicBoardRealtime();

  onAuthStateChanged(auth, async (user) => {
    const adminProfile = user && !user.isAnonymous ? await verifyIsRegisteredAdmin(user.uid) : null;
    if (adminProfile) {
      appState.currentAdminUser = user;
      appState.currentAdminRole = adminProfile.role || "staff";
      const roleLabel = appState.currentAdminRole === "super_admin" ? "แอดมินหลัก" : "เจ้าหน้าที่";
      document.getElementById("logged-in-admin-email").textContent = `${user.email} (${roleLabel})`;
      document.getElementById("create-admin-form").classList.toggle("hidden", appState.currentAdminRole !== "super_admin");
      document.getElementById("admin-login-card").classList.add("hidden");
      document.getElementById("admin-dashboard").classList.remove("hidden");
      subscribeAdminDataRealtime();
    } else {
      unsubscribeAdminDataRealtime();
      appState.currentAdminUser = null;
      appState.currentAdminRole = null;
      document.getElementById("admin-login-card").classList.remove("hidden");
      document.getElementById("admin-dashboard").classList.add("hidden");
    }
  });

  setInterval(() => {
    if (getTodayDateKey() !== appState.todayKey) {
      window.location.reload();
      return;
    }
    updateHeaderDateTime();
    if (appState.myTicket) renderCitizenTicket();
  }, CLOCK_REFRESH_INTERVAL_MS);
}

bootstrapApplication();