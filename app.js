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
 * 1. CONFIGURATION & CONSTANTS (ค่าตั้งต้นระบบและโครงสร้างประเภทคิว)
 * ========================================================================== */

// *** แทนที่ค่าตรงนี้ด้วย Firebase Config จากโปรเจกต์ของคุณ ***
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

const STATUS_LABEL_MAP = {
  waiting: "รอเรียก",
  serving: "กำลังรับบริการ",
  completed: "เสร็จสิ้น",
  skipped: "ข้ามคิว"
};

const PHONETIC_THAI_MAP = {
  "0": "ศูนย์", "1": "หนึ่ง", "2": "สอง", "3": "สาม", "4": "สี่",
  "5": "ห้า", "6": "หก", "7": "เจ็ด", "8": "แปด", "9": "เก้า",
  "A": "เอ", "B": "บี", "M": "เอ็ม"
};

const NEAR_QUEUE_THRESHOLD = 2; // แจ้งเตือนเมื่อเหลือไม่เกิน 2 คิว
const CLOCK_REFRESH_INTERVAL_MS = 30000;

/* ============================================================================
 * 2. APPLICATION STATE (สถานะการทำงานส่วนกลาง)
 * ========================================================================== */

const firebaseApp = initializeApp(FIREBASE_CONFIG);
const database = getDatabase(firebaseApp);
const auth = getAuth(firebaseApp);

const appState = {
  todayKey: getTodayDateKey(),
  selectedBookingType: "general",
  activeAdminTab: "general",
  isAdminViewOpen: false,
  currentAdminUser: null,
  currentAdminRole: null,
  editingAdminUid: null,
  pendingConfirmCallback: null,
  cachedThaiFemaleVoice: null,
  publicBoard: createEmptyPublicBoard(),
  adminBookings: [],
  adminList: [],
  myTicket: null,
  audioUnlocked: false,
  lastNotifiedSignature: ""
};

/* ============================================================================
 * 3. PURE UTILITIES (ฟังก์ชันช่วยคำนวณและตรวจสอบข้อมูล — ทำงานหน้าที่เดียว)
 * ========================================================================== */

// คืนค่าวันที่ปัจจุบันในรูปแบบ YYYY-MM-DD ตามเวลาประเทศไทย
function getTodayDateKey() {
  const thaiDateString = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });
  return thaiDateString;
}

// สร้างโครงสร้างเริ่มต้นของกระดานคิวสาธารณะเมื่อยังไม่มีข้อมูลในวันนั้น
function createEmptyPublicBoard() {
  return {
    counters: { general: 0, interview_total: 0, interview_morning: 0, interview_afternoon: 0 },
    serving: { general: 0, interview_morning: 0, interview_afternoon: 0 },
    serving_code: { general: "-", interview_morning: "-", interview_afternoon: "-" },
    avg_wait_minutes: { general: 10, interview_morning: 15, interview_afternoon: 15 }
  };
}

// จัดรูปแบบรหัสคิว เช่น general + 5 -> "A05"
function formatQueueCode(queueTypeKey, orderNumber) {
  const prefix = QUEUE_TYPES[queueTypeKey].prefix;
  return `${prefix}${String(orderNumber).padStart(2, "0")}`;
}

// ป้องกันการฝังสคริปต์ (XSS) ก่อนนำข้อความของประชาชนไปแสดงใน HTML
function escapeHtml(rawText) {
  return String(rawText ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// ตรวจสอบความถูกต้องของข้อมูลลงทะเบียนรับคิวโดยใช้ Guard Clauses ลด If ซ้อน
function validateBookingPayload({ firstName, lastName, phone }) {
  if (!firstName.trim() || !lastName.trim()) {
    return "กรุณากรอกชื่อและนามสกุลให้ครบถ้วน";
  }
  if (!/^0\d{9}$/.test(phone.trim())) {
    return "กรุณากรอกเบอร์โทรศัพท์มือถือ 10 หลักให้ถูกต้อง (ขึ้นต้นด้วย 0)";
  }
  return null;
}

// แปลงเบอร์โทรศัพท์เป็นรหัส SHA-256 เพื่อใช้ค้นหาคิวเดิมอย่างปลอดภัยตามหลัก PDPA
async function hashPhoneNumberSha256(phone) {
  const encoded = new TextEncoder().encode(phone.trim());
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

// คำนวณเวลาคาดการณ์ตามนาฬิกา (เช่น "10:45 น.") จากจำนวนนาทีที่ต้องรอ
function formatEstimatedClockTime(minutesFromNow) {
  const targetTime = new Date(Date.now() + minutesFromNow * 60000);
  const formatted = targetTime.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
  return `${formatted} น.`;
}

// คำนวณสถานะคิวและเวลารอคอยของประชาชนอย่างแม่นยำ
function calculateQueueWaitMetrics(ticket, board) {
  const typeConfig = QUEUE_TYPES[ticket.queue_type];
  const currentServing = board.serving?.[ticket.queue_type] ?? 0;
  const avgMinutes = board.avg_wait_minutes?.[ticket.queue_type] ?? typeConfig.defaultAvgMinutes;
  const turnsRemaining = ticket.order_number - currentServing;

  if (turnsRemaining < 0) {
    return { stage: "passed", turnsRemaining: 0, peopleAhead: 0, waitMinutes: 0, avgMinutes };
  }
  if (turnsRemaining === 0) {
    return { stage: "serving", turnsRemaining: 0, peopleAhead: 0, waitMinutes: 0, avgMinutes };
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
 * 4. SPEECH & AUDIO SERVICE (เสียงประกาศผู้หญิงภาษาไทยฟังชัด + เสียงกระดิ่ง)
 * ========================================================================== */

// คัดเลือกเสียงสังเคราะห์ผู้หญิงภาษาไทยที่ชัดที่สุด และหลีกเลี่ยงเสียงผู้ชายอย่างเด็ดขาด
function selectClearThaiFemaleVoice() {
  const voices = window.speechSynthesis.getVoices();
  const thaiVoices = voices.filter((voice) => voice.lang.toLowerCase().includes("th"));
  if (thaiVoices.length === 0) return null;

  const femalePriorityKeywords = [
    "premwadee",
    "kanya",
    "google ภาษาไทย",
    "google thai",
    "achara",
    "narisa",
    "female"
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

// โหลดรายชื่อเสียงผู้หญิงล่วงหน้าทันทีที่เบราว์เซอร์พร้อมใช้งาน
function preloadThaiFemaleVoice() {
  if (!("speechSynthesis" in window)) return;
  const loadVoice = () => {
    appState.cachedThaiFemaleVoice = selectClearThaiFemaleVoice();
  };
  loadVoice();
  window.speechSynthesis.onvoiceschanged = loadVoice;
}
// แปลงรหัสคิวให้อ่านออกเสียงทีละตัวชัดเจน เช่น "A05" -> "เอ ศูนย์ ห้า"
function formatQueueCodeForSpeech(queueCode) {
  return String(queueCode)
    .toUpperCase()
    .split("")
    .map((char) => PHONETIC_THAI_MAP[char] ?? char)
    .join(" ");
}

// ประกาศเรียกคิวด้วยเสียงผู้หญิงภาษาไทยที่ฟังชัดและนุ่มนวล
function announceWithThaiFemaleVoice(messageText) {
  if (!("speechSynthesis" in window)) return;
  playNotificationChime();

  const femaleVoice = appState.cachedThaiFemaleVoice || selectClearThaiFemaleVoice();
  if (femaleVoice) {
    appState.cachedThaiFemaleVoice = femaleVoice;
  } else {
    showToast("หมายเหตุ: เบราว์เซอร์นี้มีเฉพาะเสียงผู้ชาย แนะนำเปิดใน Microsoft Edge หรือ Google Chrome เพื่อใช้เสียงผู้หญิงชัดเจน");
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(messageText);
  utterance.lang = "th-TH";
  utterance.rate = 0.88;
  utterance.pitch = 1.08;
  if (femaleVoice) utterance.voice = femaleVoice;

  setTimeout(() => window.speechSynthesis.speak(utterance), 350);
}

// เล่นเสียงกระดิ่งนำก่อนประกาศเรียกคิวผ่าน Web Audio API (ไม่พึ่งไฟล์เสียงภายนอก)
function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioCtx();
    const notes = [880, 1174.66]; // โน้ต A5 -> D6 นุ่มนวลแบบสำนักงาน

    notes.forEach((frequency, index) => {
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, audioCtx.currentTime + index * 0.18);
      gainNode.gain.setValueAtTime(0.18, audioCtx.currentTime + index * 0.18);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + index * 0.18 + 0.45);
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.start(audioCtx.currentTime + index * 0.18);
      oscillator.stop(audioCtx.currentTime + index * 0.18 + 0.45);
    });
  } catch {
    // ข้ามหากเบราว์เซอร์ยังไม่อนุญาตเสียงก่อนผู้ใช้โต้ตอบ
  }
}

// โหลดรายชื่อเสียงผู้หญิงล่วงหน้าทันทีที่เบราว์เซอร์พร้อมใช้งาน
function preloadThaiFemaleVoice() {
  if (!("speechSynthesis" in window)) return;
  const loadVoice = () => {
    appState.cachedThaiFemaleVoice = selectClearThaiFemaleVoice();
  };
  loadVoice();
  window.speechSynthesis.onvoiceschanged = loadVoice;
}

/* ============================================================================
 * 5. FIREBASE REPOSITORY (จัดการฐานข้อมูลและยืนยันตัวตนทั้งหมดในที่เดียว)
 * ========================================================================== */

// ยืนยันตัวตนแบบไร้รอยต่อให้มือถือประชาชน เพื่อให้เข้าถึงเฉพาะคิวของตนเองได้
async function ensureCitizenAuthSession() {
  if (auth.currentUser) return auth.currentUser;
  const credential = await signInAnonymously(auth);
  return credential.user;
}

// ตรวจสอบว่าผู้ใช้ที่ล็อกอินอยู่มีสิทธิ์เป็นเจ้าหน้าที่ในตาราง admins หรือไม่
async function verifyIsRegisteredAdmin(uid) {
  const snapshot = await get(ref(database, `admins/${uid}`));
  return snapshot.exists() ? snapshot.val() : null;
}

// จองหมายเลขคิวแบบ Atomic Transaction ป้องกันเลขคิวชนกันและคุมโควตา 30 / 20 คิว
async function reserveQueueSlot(queueTypeKey, citizenInfo, isWalkIn = false) {
  const user = await ensureCitizenAuthSession();
  const typeConfig = QUEUE_TYPES[queueTypeKey];
  const countersBasePath = `public_board/${appState.todayKey}/counters`;

  // ป้องกันการกดจองซ้ำด้วยเบอร์โทรเดิมในวันเดียวกัน (ยกเว้นคิว Walk-in ที่เจ้าหน้าที่ออกให้)
  if (!isWalkIn) {
    const existingTicket = await findTicketByPhone(citizenInfo.phone);
    if (existingTicket) {
      throw new Error(`เบอร์โทรศัพท์นี้รับคิวไปแล้ว (${existingTicket.queue_code}) กรุณาใช้ปุ่ม "ค้นหาคิวเดิมด้วยเบอร์โทร"`);
    }
  }

  // ขั้นที่ 1: จองสิทธิ์โควตาหลัก (ประชาชน 30 คิว หรือ สัมภาษณ์รวม 20 คิว)
  const quotaResult = await runTransaction(ref(database, `${countersBasePath}/${typeConfig.quotaKey}`), (currentVal) => {
    const count = currentVal ?? 0;
    if (count >= typeConfig.maxDailyQuota) return; // ยกเลิกเมื่อเต็มโควตา
    return count + 1;
  });

  if (!quotaResult.committed) {
    throw new Error(`คิว${typeConfig.shortLabel}วันนี้เต็มแล้ว (ครบ ${typeConfig.maxDailyQuota} คิว)`);
  }

  // ขั้นที่ 2: กำหนดลำดับคิวเฉพาะประเภท (หากเป็นสัมภาษณ์เช้า/บ่าย ให้รันลำดับแยกแต่ละรอบ)
  let orderNumber = quotaResult.snapshot.val();
  if (typeConfig.quotaKey !== queueTypeKey) {
    const sessionCounterResult = await runTransaction(
      ref(database, `${countersBasePath}/${queueTypeKey}`),
      (currentVal) => (currentVal ?? 0) + 1
    );
    orderNumber = sessionCounterResult.snapshot.val();
  }

  // ขั้นที่ 3: บันทึกข้อมูลส่วนบุคคลลงตาราง private_bookings และดัชนีแฮชเบอร์โทร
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
    last_name: citizenInfo.lastName.trim(),
    phone: citizenInfo.phone.trim(),
    status: "waiting",
    is_walk_in: isWalkIn,
    created_at: Date.now(),
    called_at: null
  };

  await set(newBookingRef, bookingRecord);

  // บันทึกดัชนีค้นหาด้วยเบอร์โทรแบบแฮช (ไม่เก็บชื่อ/เบอร์จริงในโหนดนี้)
  const phoneHash = await hashPhoneNumberSha256(bookingRecord.phone);
  await set(ref(database, `phone_lookup/${appState.todayKey}/${phoneHash}`), {
    booking_id: bookingRecord.booking_id,
    queue_code: bookingRecord.queue_code,
    queue_type: bookingRecord.queue_type,
    order_number: bookingRecord.order_number,
    session_label: bookingRecord.session_label
  });

  return bookingRecord;
}

// ค้นหาคิวเดิมด้วยเบอร์โทรศัพท์ที่เข้ารหัส SHA-256
async function findTicketByPhone(rawPhone) {
  const phoneHash = await hashPhoneNumberSha256(rawPhone);
  const snapshot = await get(ref(database, `phone_lookup/${appState.todayKey}/${phoneHash}`));
  return snapshot.exists() ? snapshot.val() : null;
}

// เรียกคิวถัดไปในประเภทที่เลือก พร้อมอัปเดตสถานะและประกาศเสียงผู้หญิง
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
      await update(ref(database), finishUpdates);
      showToast("ปิดสถานะคิวปัจจุบันเป็นเสร็จสิ้นบริการแล้ว (ไม่มีคิวถัดไปรออยู่)");
      return;
    }
    showToast("ไม่มีคิวที่รอเรียกในประเภทนี้แล้วครับ");
    return;
  }

  const nextBooking = waitingList[0];
  const updates = {};

  // ปิดสถานะคิวเดิมที่กำลังรับบริการเป็น completed
  appState.adminBookings
    .filter((item) => item.queue_type === queueTypeKey && item.status === "serving")
    .forEach((prevItem) => {
      updates[`private_bookings/${appState.todayKey}/${prevItem.booking_id}/status`] = "completed";
    });

  // อัปเดตคิวใหม่เป็น serving ทั้งฝั่งกระดานสาธารณะและข้อมูลหลังบ้าน
  updates[`private_bookings/${appState.todayKey}/${nextBooking.booking_id}/status`] = "serving";
  updates[`private_bookings/${appState.todayKey}/${nextBooking.booking_id}/called_at`] = Date.now();
  updates[`public_board/${appState.todayKey}/serving/${queueTypeKey}`] = nextBooking.order_number;
  updates[`public_board/${appState.todayKey}/serving_code/${queueTypeKey}`] = nextBooking.queue_code;

  await update(ref(database), updates);
  announceCalledBooking(nextBooking);
}

// ประกาศเสียงเรียกคิวพร้อมชื่อผู้รับบริการและชื่อช่องบริการ
function announceCalledBooking(booking) {
  const typeConfig = QUEUE_TYPES[booking.queue_type];
  const spokenCode = formatQueueCodeForSpeech(booking.queue_code);
  const speechText = `ขอเชิญหมายเลข ${spokenCode} คุณ ${booking.first_name} ${booking.last_name} ที่${typeConfig.counterName} ค่ะ`;
  announceWithThaiFemaleVoice(speechText);
}

// สร้างบัญชี Admin ใหม่ผ่าน Secondary Firebase App เพื่อไม่ให้แอดมินคนปัจจุบันหลุดจากระบบ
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
 * 6. EXCEL EXPORT SERVICE (ส่งออกรายงานแยกชีทตามประเภทคิว)
 * ========================================================================== */

// แปลงรายการคิวเป็นแถวข้อมูลภาษาไทยสำหรับสร้างไฟล์ Excel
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
      "สถานะ": STATUS_LABEL_MAP[item.status] ?? item.status,
      "เวลารับคิว": new Date(item.created_at).toLocaleTimeString("th-TH")
    }));
}

// สร้างและดาวน์โหลดไฟล์ Excel แยกชีทตามประเภทคิวทั้งหมดของวันนี้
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
 * 7. UI RENDERING FUNCTIONS (แยกการวาดหน้าจอแต่ละส่วนให้ชัดเจน)
 * ========================================================================== */

// แสดงข้อความแจ้งเตือนชั่วคราวมุมล่างหน้าจอ
function showToast(message) {
  const toastEl = document.getElementById("toast-banner");
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.add("hidden"), 4000);
}

// วาดกระดานสถานะคิวสดด้านบน พร้อมเวลารอต่อคิวที่เจ้าหน้าที่ตั้งไว้ทุกประเภท
function renderLiveBoard() {
  const board = appState.publicBoard;
  const container = document.getElementById("live-board-container");

  container.innerHTML = Object.values(QUEUE_TYPES)
    .map((type) => {
      const servingCode = board.serving_code?.[type.key] ?? "-";
      const issuedCount = board.counters?.[type.key] ?? 0;
      const quotaUsed = board.counters?.[type.quotaKey] ?? 0;
      const avgMinutes = board.avg_wait_minutes?.[type.key] ?? type.defaultAvgMinutes;
      const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));
      const estimatedNewWait = (waitingNow + 1) * avgMinutes;

      return `
        <div class="live-box ${type.isGoldTheme ? "gold-accent" : ""}">
          <div class="live-label">${type.shortLabel}</div>
          <div class="live-code">${escapeHtml(servingCode)}</div>
          <div class="live-meta">รอรับบริการ: ${waitingNow} คิว • จองแล้ว ${quotaUsed}/${type.maxDailyQuota}</div>
          <span class="wait-badge">⏱ ~${avgMinutes} นาที/คิว (จองตอนนี้รอ ~${estimatedNewWait} นาที)</span>
        </div>
      `;
    })
    .join("");

  // อัปเดตตัวเลขโควตาบนการ์ดเลือกบริการ
  const generalUsed = board.counters?.general ?? 0;
  const interviewUsed = board.counters?.interview_total ?? 0;
  document.getElementById("quota-general").textContent = `${generalUsed}/30`;
  document.getElementById("quota-interview-am").textContent = `${interviewUsed}/20`;
  document.getElementById("quota-interview-pm").textContent = `${interviewUsed}/20`;
}

// วาดบัตรคิวของประชาชน แถบความคืบหน้า และส่งเสียงเตือนอัตโนมัติเมื่อใกล้ถึงเวลา
function renderCitizenTicket() {
  const bookingCard = document.getElementById("booking-form-card");
  const ticketCard = document.getElementById("my-ticket-card");

  if (!appState.myTicket) {
    bookingCard.classList.remove("hidden");
    ticketCard.classList.add("hidden");
    return;
  }

  bookingCard.classList.add("hidden");
  ticketCard.classList.remove("hidden");

  const ticket = appState.myTicket;
  const typeConfig = QUEUE_TYPES[ticket.queue_type];
  const metrics = calculateQueueWaitMetrics(ticket, appState.publicBoard);

  document.getElementById("ticket-service-name").textContent = typeConfig.label;
  document.getElementById("ticket-queue-code").textContent = ticket.queue_code;
  document.getElementById("ticket-holder-name").textContent = ticket.first_name
    ? `ผู้รับบริการ: คุณ ${ticket.first_name} ${ticket.last_name}`
    : "ตรวจสอบสถานะคิวของท่าน";

  updateTicketProgressSteps(metrics.stage);
  updateTicketWaitBox(metrics, ticket.queue_code, typeConfig.counterName);
}

// อัปเดตจุด 3 ขั้นตอนบนแถบความคืบหน้า (รับคิวแล้ว -> ใกล้ถึงเวลา -> ถึงคิวแล้ว)
function updateTicketProgressSteps(stage) {
  const stepNear = document.getElementById("step-near");
  const stepServing = document.getElementById("step-serving");
  stepNear.className = "progress-step";
  stepServing.className = "progress-step";

  if (stage === "near") {
    stepNear.classList.add("near");
  } else if (stage === "serving" || stage === "passed") {
    stepNear.classList.add("done");
    stepServing.classList.add("serving");
  }
}

// อัปเดตกล่องแสดงเวลารอและแจ้งเตือนด้วยเสียงผู้หญิงเมื่อใกล้ถึงคิวหรือถึงคิวแล้ว
function updateTicketWaitBox(metrics, queueCode, counterName) {
  const waitBox = document.getElementById("ticket-wait-box");
  const headlineEl = document.getElementById("ticket-status-headline");
  const detailEl = document.getElementById("ticket-wait-detail");
  const rateBadgeEl = document.getElementById("ticket-rate-badge");

  waitBox.className = "wait-status-box";
  rateBadgeEl.textContent = `เจ้าหน้าที่กำหนดเวลารอเฉลี่ย ~${metrics.avgMinutes} นาที / คิว`;

  const stageRenderer = {
    serving: () => {
      waitBox.classList.add("is-serving");
      headlineEl.textContent = "🟢 ถึงคิวของท่านแล้ว! เชิญเข้ารับบริการ";
      detailEl.textContent = `กรุณาแสดงหน้าจอนี้ที่ ${counterName}`;
      triggerCitizenVoiceAlertOnce(
        `${queueCode}_serving`,
        `ถึงคิวของท่านแล้วค่ะ ขอเชิญหมายเลข ${formatQueueCodeForSpeech(queueCode)} ที่${counterName} ค่ะ`
      );
    },
    near: () => {
      waitBox.classList.add("is-near");
      headlineEl.textContent = "🔔 ใกล้ถึงเวลาของท่านแล้ว! กรุณาเตรียมตัว";
      const aheadText = metrics.peopleAhead === 0 ? "ท่านเป็นคิวถัดไป" : `มีผู้รออยู่ก่อนหน้า ${metrics.peopleAhead} คิว`;
      detailEl.textContent = `${aheadText} • คาดว่าจะถึงคิวในอีก ~${metrics.waitMinutes} นาที (เวลาประมาณ ${formatEstimatedClockTime(metrics.waitMinutes)})`;
      triggerCitizenVoiceAlertOnce(
        `${queueCode}_near_${metrics.turnsRemaining}`,
        `แจ้งเตือนค่ะ หมายเลข ${formatQueueCodeForSpeech(queueCode)} ใกล้ถึงคิวของท่านแล้ว เหลือเวลาอีกประมาณ ${metrics.waitMinutes} นาที กรุณาเตรียมตัวนะคะ`
      );
    },
    passed: () => {
      headlineEl.textContent = "🔴 เลยลำดับคิวของท่านแล้ว";
      detailEl.textContent = "กรุณาติดต่อเจ้าหน้าที่ประชาสัมพันธ์เพื่อตรวจสอบคิว";
    },
    waiting: () => {
      headlineEl.textContent = "⏳ กำลังรอเรียกคิว";
      detailEl.textContent = `รออีก ${metrics.peopleAhead} คิวก่อนหน้า • คาดว่าจะถึงในอีก ~${metrics.waitMinutes} นาที (เวลาประมาณ ${formatEstimatedClockTime(metrics.waitMinutes)})`;
    }
  };

  (stageRenderer[metrics.stage] ?? stageRenderer.waiting)();
}

// ป้องกันการพูดแจ้งเตือนซ้ำซ้อนเมื่อสถานะคิวยังเหมือนเดิม
function triggerCitizenVoiceAlertOnce(signature, speechText) {
  if (appState.lastNotifiedSignature === signature) return;
  appState.lastNotifiedSignature = signature;
  showToast(speechText);
  if (appState.audioUnlocked) {
    announceWithThaiFemaleVoice(speechText);
  }
}

// วาดตารางคิวฝั่งเจ้าหน้าที่ตามแท็บประเภทที่เลือก
function renderAdminQueueTable() {
  const tbody = document.getElementById("admin-queue-tbody");
  const filtered = appState.adminBookings
    .filter((item) => item.queue_type === appState.activeAdminTab)
    .sort((a, b) => a.order_number - b.order_number);

  const avgSelect = document.getElementById("select-avg-wait");
  avgSelect.value = String(appState.publicBoard.avg_wait_minutes?.[appState.activeAdminTab] ?? 10);

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">ยังไม่มีผู้จองคิวในประเภทนี้</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => `
      <tr>
        <td><strong>${escapeHtml(item.queue_code)}</strong></td>
        <td>${escapeHtml(item.first_name)} ${escapeHtml(item.last_name)}</td>
        <td>${escapeHtml(item.phone)}</td>
        <td>${item.is_walk_in ? "Walk-in" : "QR ออนไลน์"}</td>
        <td><strong>${STATUS_LABEL_MAP[item.status] ?? item.status}</strong></td>
        <td>
          ${item.status === "serving" ? `<button class="btn btn-success" style="padding:4px 10px; font-size:12px;" data-complete-id="${item.booking_id}">✔ เสร็จสิ้นบริการ</button>` : ""}
          ${item.status === "waiting" ? `<button class="btn btn-outline" style="padding:4px 10px; font-size:12px;" data-skip-id="${item.booking_id}">ข้ามคิว</button>` : ""}
          ${item.status !== "serving" && item.status !== "waiting" ? "-" : ""}
        </td>
      </tr>
    `)
    .join("");
}

// วาดรายชื่อเจ้าหน้าที่ผู้ดูแลระบบ พร้อมปุ่มแก้ไข/ลบ Staff เฉพาะผู้ดูแลหลัก (super_admin)
function renderAdminListTable() {
  const tbody = document.getElementById("admin-list-tbody");
  const isSuperAdmin = appState.currentAdminRole === "super_admin";

  tbody.innerHTML = appState.adminList
    .map((admin) => {
      const isTargetStaff = admin.role !== "super_admin";
      const actionHtml =
        isSuperAdmin && isTargetStaff
          ? `
            <button class="btn btn-outline" style="padding:4px 10px; font-size:12px; margin-right:4px;" data-edit-admin-uid="${escapeHtml(admin.admin_uid)}">✏️ แก้ไข</button>
            <button class="btn btn-danger" style="padding:4px 10px; font-size:12px;" data-delete-admin-uid="${escapeHtml(admin.admin_uid)}">🗑 ลบ</button>
          `
          : "-";

      return `
        <tr>
          <td>${escapeHtml(admin.display_name || "-")}</td>
          <td>${escapeHtml(admin.email)}</td>
          <td>${admin.role === "super_admin" ? "แอดมินหลัก (super_admin)" : "เจ้าหน้าที่ (staff)"}</td>
          <td>${actionHtml}</td>
        </tr>
      `;
    })
    .join("");
}

// เปิดหน้าต่าง Popup ยืนยันก่อนแก้ไขหรือลบเจ้าหน้าที่
function openConfirmActionModal(titleText, messageText, confirmButtonText, isDanger, onConfirm) {
  document.getElementById("confirm-modal-title").textContent = titleText;
  document.getElementById("confirm-modal-message").textContent = messageText;
  const okBtn = document.getElementById("btn-confirm-modal-ok");
  okBtn.textContent = confirmButtonText;
  okBtn.className = `btn ${isDanger ? "btn-danger" : "btn-primary"} btn-full`;
  appState.pendingConfirmCallback = onConfirm;
  document.getElementById("confirm-action-modal").classList.remove("hidden");
}

/* ============================================================================
 * 8. REALTIME SUBSCRIPTIONS & LOCAL PERSISTENCE (ซิงก์ข้อมูลและจำคิวในเครื่อง)
 * ========================================================================== */

// บันทึกบัตรคิวไว้ใน localStorage เพื่อให้คิวยังคงอยู่แม้ปิดหน้าจอหรือรีเฟรช
function saveMyTicketLocally(ticket) {
  appState.myTicket = ticket;
  localStorage.setItem(`dsd_ticket_${appState.todayKey}`, JSON.stringify(ticket));
  renderCitizenTicket();
}

// โหลดบัตรคิวเดิมจากเครื่องเมื่อเปิดหน้าเว็บใหม่
function restoreMyTicketFromStorage() {
  const raw = localStorage.getItem(`dsd_ticket_${appState.todayKey}`);
  if (!raw) return;
  try {
    appState.myTicket = JSON.parse(raw);
  } catch {
    localStorage.removeItem(`dsd_ticket_${appState.todayKey}`);
  }
}

// เชื่อมต่อฟังการอัปเดตกระดานคิวสาธารณะแบบเรียลไทม์
function subscribePublicBoardRealtime() {
  onValue(ref(database, `public_board/${appState.todayKey}`), (snapshot) => {
    appState.publicBoard = snapshot.exists() ? snapshot.val() : createEmptyPublicBoard();
    renderLiveBoard();
    renderCitizenTicket();
    if (appState.currentAdminUser) renderAdminQueueTable();
  });
}

// เชื่อมต่อข้อมูลส่วนตัวและรายชื่อแอดมิน (ทำงานเฉพาะหลังเจ้าหน้าที่ล็อกอินสำเร็จเท่านั้น)
function subscribeAdminDataRealtime() {
  onValue(ref(database, `private_bookings/${appState.todayKey}`), (snapshot) => {
    const raw = snapshot.val() ?? {};
    appState.adminBookings = Object.values(raw);
    renderAdminQueueTable();
  });

  onValue(ref(database, "admins"), (snapshot) => {
    const raw = snapshot.val() ?? {};
    appState.adminList = Object.values(raw);
    renderAdminListTable();
  });
}

/* ============================================================================
 * 9. EVENT CONTROLLERS & BOOTSTRAP (ตัวเชื่อมปุ่มกดและการเริ่มทำงานของระบบ)
 * ========================================================================== */

function bindEventListeners() {
  // สลับมุมมองประชาชน <-> เจ้าหน้าที่
  document.getElementById("btn-toggle-admin-view").addEventListener("click", () => {
    appState.isAdminViewOpen = !appState.isAdminViewOpen;
    document.getElementById("citizen-view").classList.toggle("hidden", appState.isAdminViewOpen);
    document.getElementById("admin-view").classList.toggle("hidden", !appState.isAdminViewOpen);
    document.getElementById("btn-toggle-admin-view").textContent = appState.isAdminViewOpen
      ? "⬅ กลับหน้าประชาชน"
      : "🔐 เจ้าหน้าที่";
  });

  // ทดสอบเสียงประกาศผู้หญิงภาษาไทย
  document.getElementById("btn-test-voice").addEventListener("click", () => {
    appState.audioUnlocked = true;
    announceWithThaiFemaleVoice("สวัสดีค่ะ ระบบแจ้งเตือนคิว สำนักงานพัฒนาฝีมือแรงงานลำพูน พร้อมให้บริการแล้วค่ะ");
  });

  // เลือกประเภทบริการบนหน้าประชาชน
  document.getElementById("service-selector").addEventListener("click", (event) => {
    const card = event.target.closest(".service-option[data-queue-type]");
    if (!card) return;
    document.querySelectorAll(".service-option").forEach((el) => el.classList.remove("active"));
    card.classList.add("active");
    appState.selectedBookingType = card.dataset.queueType;
  });

  // ส่งฟอร์มลงทะเบียนรับคิวของประชาชน
  document.getElementById("citizen-booking-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    appState.audioUnlocked = true;

    const payload = {
      firstName: document.getElementById("input-first-name").value,
      lastName: document.getElementById("input-last-name").value,
      phone: document.getElementById("input-phone").value
    };

    const validationError = validateBookingPayload(payload);
    if (validationError) return showToast(validationError);

    const submitBtn = document.getElementById("btn-submit-booking");
    submitBtn.disabled = true;
    try {
      const booking = await reserveQueueSlot(appState.selectedBookingType, payload, false);
      saveMyTicketLocally(booking);
      event.target.reset();
      showToast(`ลงทะเบียนสำเร็จ ท่านได้รับหมายเลขคิว ${booking.queue_code}`);
    } catch (error) {
      showToast(error.message);
    } finally {
      submitBtn.disabled = false;
    }
  });

  // เปิดเสียงแจ้งเตือนและปุ่มจองคิวเพิ่ม
  document.getElementById("btn-enable-audio").addEventListener("click", () => {
    appState.audioUnlocked = true;
    playNotificationChime();
    showToast("เปิดเสียงแจ้งเตือนแล้ว ระบบจะส่งเสียงเมื่อใกล้ถึงคิวของท่าน");
  });

  document.getElementById("btn-book-another").addEventListener("click", () => {
    if (!confirm("ต้องการสลับกลับไปหน้าจองคิวใหม่หรือไม่? (คิวเดิมยังค้นหาได้ด้วยเบอร์โทรศัพท์)")) return;
    localStorage.removeItem(`dsd_ticket_${appState.todayKey}`);
    appState.myTicket = null;
    appState.lastNotifiedSignature = "";
    renderCitizenTicket();
  });

  // ค้นหาคิวเดิมด้วยเบอร์โทรศัพท์
  document.getElementById("btn-open-lookup").addEventListener("click", () => {
    document.getElementById("lookup-modal").classList.remove("hidden");
  });
  document.getElementById("btn-close-lookup").addEventListener("click", () => {
    document.getElementById("lookup-modal").classList.add("hidden");
  });
  document.getElementById("btn-confirm-lookup").addEventListener("click", async () => {
    const phone = document.getElementById("lookup-phone-input").value.trim();
    if (!/^0\d{9}$/.test(phone)) return showToast("กรุณากรอกเบอร์โทร 10 หลักให้ถูกต้อง");

    const found = await findTicketByPhone(phone);
    if (!found) return showToast("ไม่พบข้อมูลการจองคิวของเบอร์นี้ในวันนี้");

    saveMyTicketLocally(found);
    document.getElementById("lookup-modal").classList.add("hidden");
    showToast(`กู้คืนบัตรคิว ${found.queue_code} สำเร็จ`);
  });

  // ล็อกอินเจ้าหน้าที่ด้วย Firebase Auth
  document.getElementById("admin-login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("admin-email").value.trim();
    const password = document.getElementById("admin-password").value;
    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const isAdmin = await verifyIsRegisteredAdmin(credential.user.uid);
      if (!isAdmin) {
        await signOut(auth);
        return showToast("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ กรุณาติดต่อผู้ดูแลหลัก");
      }
      showToast("เข้าสู่ระบบเจ้าหน้าที่สำเร็จ");
    } catch {
      showToast("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    }
  });

  document.getElementById("btn-admin-logout").addEventListener("click", async () => {
    await signOut(auth);
    showToast("ออกจากระบบเจ้าหน้าที่แล้ว");
  });

  // สลับแท็บจัดการคิวหลังบ้าน
  document.getElementById("admin-type-tabs").addEventListener("click", (event) => {
    const tabBtn = event.target.closest(".tab-btn[data-admin-type]");
    if (!tabBtn) return;
    document.querySelectorAll(".tab-btn").forEach((el) => el.classList.remove("active"));
    tabBtn.classList.add("active");
    appState.activeAdminTab = tabBtn.dataset.adminType;
    renderAdminQueueTable();
  });

  // ปุ่มควบคุมคิว: เรียกคิวถัดไป / เรียกซ้ำ / Walk-in / ปรับเวลารอ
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

  document.getElementById("btn-walkin-modal").addEventListener("click", async () => {
    const fullName = prompt("ระบุชื่อ-นามสกุลผู้รับบริการ (Walk-in / ผู้สูงอายุ):");
    if (!fullName || !fullName.trim()) return;
    const [firstName, ...rest] = fullName.trim().split(/\s+/);
    const lastName = rest.join(" ") || "-";
    const phone = prompt("ระบุเบอร์โทรศัพท์ (หากไม่มีให้กดตกลงใช้ 0000000000):", "0000000000") || "0000000000";

    try {
      const booking = await reserveQueueSlot(appState.activeAdminTab, { firstName, lastName, phone }, true);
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

 // จัดการปุ่มเสร็จสิ้นบริการ และปุ่มข้ามคิวรายบุคคล (รองรับทั้ง QR ออนไลน์และ Walk-in)
  document.getElementById("admin-queue-tbody").addEventListener("click", async (event) => {
    const completeBtn = event.target.closest("button[data-complete-id]");
    if (completeBtn) {
      const bookingId = completeBtn.dataset.completeId;
      await update(ref(database, `private_bookings/${appState.todayKey}/${bookingId}`), { status: "completed" });
      return showToast("บันทึกสถานะเสร็จสิ้นบริการเรียบร้อยแล้ว");
    }

    const skipBtn = event.target.closest("button[data-skip-id]");
    if (skipBtn) {
      const bookingId = skipBtn.dataset.skipId;
      await update(ref(database, `private_bookings/${appState.todayKey}/${bookingId}`), { status: "skipped" });
      return showToast("ปรับสถานะเป็นข้ามคิวเรียบร้อย");
    }
  });

  // เพิ่มบัญชี Admin ใหม่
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

  // ส่งออก Excel และเปิดป้าย QR Code
  document.getElementById("btn-export-excel").addEventListener("click", exportDailyBookingsToExcel);

  document.getElementById("btn-show-qr").addEventListener("click", () => {
    const holder = document.getElementById("qr-canvas-holder");
    holder.innerHTML = "";
    new QRCode(holder, { text: window.location.href.split("#")[0], width: 220, height: 220 });
    document.getElementById("qr-modal").classList.remove("hidden");
  });
  document.getElementById("btn-close-qr").addEventListener("click", () => {
    document.getElementById("qr-modal").classList.add("hidden");
  });

  // รีเซ็ตคิววันนี้ทั้งหมด (ลบทั้งบน Firebase และบัตรคิวที่ค้างในเครื่อง)
  document.getElementById("btn-reset-today").addEventListener("click", async () => {
    if (!confirm("ยืนยันการล้างข้อมูลคิวทั้งหมดของวันนี้? (แนะนำให้ส่งออก Excel ก่อน)")) return;
    try {
      await set(ref(database, `public_board/${appState.todayKey}`), createEmptyPublicBoard());
      await set(ref(database, `private_bookings/${appState.todayKey}`), null);
      await set(ref(database, `phone_lookup/${appState.todayKey}`), null);

      localStorage.removeItem(`dsd_ticket_${appState.todayKey}`);
      appState.myTicket = null;
      appState.lastNotifiedSignature = "";
      renderCitizenTicket();
      showToast("รีเซ็ตล้างคิววันนี้ทั้งหมดเรียบร้อยแล้ว");
    } catch (error) {
      showToast(`ไม่สามารถรีเซ็ตคิวได้: ${error.message}`);
    }
    
  });

  // ปุ่มดวงตาแสดง/ซ่อนรหัสผ่านตอนสร้างเจ้าหน้าที่ Admin (Staff)
  document.getElementById("btn-toggle-new-admin-pw").addEventListener("click", () => {
    const pwInput = document.getElementById("new-admin-password");
    const toggleBtn = document.getElementById("btn-toggle-new-admin-pw");
    const isHidden = pwInput.type === "password";
    pwInput.type = isHidden ? "text" : "password";
    toggleBtn.textContent = isHidden ? "🙈" : "👁️";
  });

  // กดปุ่มแก้ไข หรือ ลบ เจ้าหน้าที่ (Staff) ในตาราง (เฉพาะ super_admin)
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
        "⚠️ ยืนยันการลบเจ้าหน้าที่",
        `คุณต้องการลบสิทธิ์เจ้าหน้าที่ "${targetAdmin.display_name}" (${targetAdmin.email}) จริงหรือไม่?`,
        "ยืนยันการลบ",
        true,
        async () => {
          await set(ref(database, `admins/${targetAdmin.admin_uid}`), null);
          showToast(`ลบสิทธิ์เจ้าหน้าที่ ${targetAdmin.email} เรียบร้อยแล้ว`);
        }
      );
    }
  });

  // ปุ่มบันทึกในหน้าต่างแก้ไขเจ้าหน้าที่ (เด้ง Popup ยืนยันก่อนบันทึกจริง)
  document.getElementById("btn-save-edit-admin").addEventListener("click", () => {
    const newName = document.getElementById("edit-admin-name-input").value.trim();
    const targetEmail = document.getElementById("edit-admin-email-display").value;
    if (!newName) return showToast("กรุณาระบุชื่อเจ้าหน้าที่");

    document.getElementById("edit-admin-modal").classList.add("hidden");
    openConfirmActionModal(
      "✏️ ยืนยันการแก้ไขข้อมูล",
      `คุณต้องการแก้ไขชื่อเจ้าหน้าที่ (${targetEmail}) เป็น "${newName}" จริงหรือไม่?`,
      "ยืนยันการแก้ไข",
      false,
      async () => {
        await update(ref(database, `admins/${appState.editingAdminUid}`), { display_name: newName });
        showToast("แก้ไขข้อมูลเจ้าหน้าที่เรียบร้อยแล้ว");
      }
    );
  });

  document.getElementById("btn-close-edit-admin").addEventListener("click", () => {
    document.getElementById("edit-admin-modal").classList.add("hidden");
  });

  // ปุ่มยืนยัน / ยกเลิก ใน Popup แจ้งเตือน
  document.getElementById("btn-confirm-modal-ok").addEventListener("click", async () => {
    document.getElementById("confirm-action-modal").classList.add("hidden");
    if (typeof appState.pendingConfirmCallback === "function") {
      try {
        await appState.pendingConfirmCallback();
      } catch (error) {
        showToast(`ดำเนินการไม่สำเร็จ: ${error.message}`);
      } finally {
        appState.pendingConfirmCallback = null;
      }
    }
  });

  document.getElementById("btn-confirm-modal-cancel").addEventListener("click", () => {
    appState.pendingConfirmCallback = null;
    document.getElementById("confirm-action-modal").classList.add("hidden");
  });
}

// เริ่มต้นทำงานของแอปพลิเคชันทั้งหมด
function bootstrapApplication() {
  document.getElementById("header-date-label").textContent = new Date().toLocaleDateString("th-TH", {
    year: "numeric",
    month: "long",
    day: "numeric"
  });

  restoreMyTicketFromStorage();
  preloadThaiFemaleVoice();
  bindEventListeners();
  subscribePublicBoardRealtime();

  // ติดตามสถานะล็อกอินเพื่อเปิดสิทธิ์หลังบ้านเฉพาะแอดมินที่ผ่านการยืนยันแล้ว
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
      appState.currentAdminUser = null;
      appState.currentAdminRole = null;
      document.getElementById("admin-login-card").classList.remove("hidden");
      document.getElementById("admin-dashboard").classList.add("hidden");
    }
  });

  // อัปเดตเวลาตามนาฬิกาบนบัตรคิวทุก 30 วินาทีโดยไม่ยิงคำขอไปฐานข้อมูลซ้ำ
  setInterval(() => {
    if (appState.myTicket) renderCitizenTicket();
  }, CLOCK_REFRESH_INTERVAL_MS);
}

bootstrapApplication();