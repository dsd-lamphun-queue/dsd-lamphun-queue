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
  audioUnlocked: false,
  lastNotifiedSignature: ""
};

/* ============================================================================
 * 3. PURE UTILITIES
 * ========================================================================== */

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

function formatThaiClockNow() {
  return new Date().toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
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

// คำนวณสถานะคิวและรองรับกรณีคิวถูกเรียกซ้ำ/คืนคิว หรือกดเสร็จสิ้นบริการแล้ว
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
 * 4. SPEECH & AUDIO SERVICE (ใช้ Shared AudioContext ป้องกันเสียงดับ)
 * ========================================================================== */

function selectClearThaiFemaleVoice() {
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

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!appState.sharedAudioCtx || appState.sharedAudioCtx.state === "closed") {
      appState.sharedAudioCtx = new AudioCtx();
    }
    const audioCtx = appState.sharedAudioCtx;
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    const notes = [880, 1174.66];
    notes.forEach((frequency, index) => {
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      const startTime = audioCtx.currentTime + index * 0.18;
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, startTime);
      gainNode.gain.setValueAtTime(0.18, startTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + 0.45);
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + 0.45);
    });
  } catch {
    // ข้ามหากเบราว์เซอร์บล็อกเสียงก่อนมีการโต้ตอบ
  }
}

function announceWithThaiFemaleVoice(messageText) {
  if (!("speechSynthesis" in window)) return;
  playNotificationChime();

  const femaleVoice = appState.cachedThaiFemaleVoice || selectClearThaiFemaleVoice();
  if (femaleVoice) {
    appState.cachedThaiFemaleVoice = femaleVoice;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(messageText);
  utterance.lang = "th-TH";
  utterance.rate = 0.88;
  utterance.pitch = 1.08;
  if (femaleVoice) utterance.voice = femaleVoice;

  setTimeout(() => window.speechSynthesis.speak(utterance), 350);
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
  announceWithThaiFemaleVoice(speechText);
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
 * 6. EXCEL EXPORT SERVICE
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
 * 7. UI RENDERING FUNCTIONS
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
  ["lookup-modal", "walkin-modal", "qr-modal", "edit-admin-modal", "confirm-action-modal"].forEach((id) => {
    document.getElementById(id)?.classList.add("hidden");
  });
  appState.pendingConfirmCallback = null;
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
            <span>⏱ เฉลี่ย ${avgMinutes} นาที/คิว • จองตอนนี้รอ ~${estimatedNewWait} นาที</span>
          </div>
        </div>
      `;
    })
    .join("");

  updateServiceSelectorQuotaStates();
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
  const waitBox = document.getElementById("ticket-wait-box");
  const headlineEl = document.getElementById("ticket-status-headline");
  const detailEl = document.getElementById("ticket-wait-detail");
  const rateBadgeEl = document.getElementById("ticket-rate-badge");

  waitBox.className = "wait-status-box";
  rateBadgeEl.textContent = `เจ้าหน้าที่กำหนดเวลารอเฉลี่ย ~${metrics.avgMinutes} นาที / คิว`;

  const stageRenderer = {
    serving: () => {
      waitBox.classList.add("is-serving");
      headlineEl.textContent = "ถึงคิวของท่านแล้ว เชิญเข้ารับบริการ";
      detailEl.textContent = `กรุณาแสดงหน้าจอนี้ที่ ${counterName}`;
      triggerCitizenVoiceAlertOnce(
        `${queueCode}_serving`,
        `ถึงคิวของท่านแล้วค่ะ ขอเชิญหมายเลข ${formatQueueCodeForSpeech(queueCode)} ที่${counterName} ค่ะ`
      );
    },
    near: () => {
      waitBox.classList.add("is-near");
      headlineEl.textContent = "ใกล้ถึงเวลาของท่านแล้ว กรุณาเตรียมตัว";
      const aheadText = metrics.peopleAhead === 0 ? "ท่านเป็นคิวถัดไป" : `มีผู้รออยู่ก่อนหน้า ${metrics.peopleAhead} คิว`;
      detailEl.textContent = `${aheadText} • คาดว่าจะถึงคิวในอีก ~${metrics.waitMinutes} นาที (ประมาณ ${formatEstimatedClockTime(metrics.waitMinutes)})`;
      triggerCitizenVoiceAlertOnce(
        `${queueCode}_near_${metrics.turnsRemaining}`,
        `แจ้งเตือนค่ะ หมายเลข ${formatQueueCodeForSpeech(queueCode)} ใกล้ถึงคิวของท่านแล้ว เหลือเวลาอีกประมาณ ${metrics.waitMinutes} นาที กรุณาเตรียมตัวนะคะ`
      );
    },
    completed: () => {
      waitBox.classList.add("is-completed");
      headlineEl.textContent = "เสร็จสิ้นการรับบริการเรียบร้อยแล้ว";
      detailEl.textContent = "ขอบคุณที่ใช้บริการสำนักงานพัฒนาฝีมือแรงงานลำพูน";
    },
    passed: () => {
      headlineEl.textContent = "เลยลำดับคิวของท่านแล้ว";
      detailEl.textContent = "หากยังไม่ได้รับบริการ กรุณาติดต่อเจ้าหน้าที่ประชาสัมพันธ์เพื่อตรวจสอบคิว";
    },
    waiting: () => {
      headlineEl.textContent = "กำลังรอเรียกคิว";
      detailEl.textContent = `รออีก ${metrics.peopleAhead} คิวก่อนหน้า • คาดว่าจะถึงในอีก ~${metrics.waitMinutes} นาที (ประมาณ ${formatEstimatedClockTime(metrics.waitMinutes)})`;
    }
  };

  (stageRenderer[metrics.stage] ?? stageRenderer.waiting)();
}

function triggerCitizenVoiceAlertOnce(signature, speechText) {
  if (appState.lastNotifiedSignature === signature) return;
  appState.lastNotifiedSignature = signature;
  showToast(speechText);
  if (appState.audioUnlocked) {
    announceWithThaiFemaleVoice(speechText);
  }
}

function renderAdminQueueTable() {
  // อัปเดตตัวเลขรอเรียกบนปุ่มแท็บทุกประเภท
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

  // อัปเดต KPI Cards
  document.getElementById("kpi-total").textContent = String(tabItems.length);
  document.getElementById("kpi-waiting").textContent = String(tabItems.filter((i) => i.status === "waiting").length);
  document.getElementById("kpi-serving").textContent = String(tabItems.filter((i) => i.status === "serving").length);
  document.getElementById("kpi-completed").textContent = String(tabItems.filter((i) => i.status === "completed").length);

  const avgSelect = document.getElementById("select-avg-wait");
  avgSelect.value = String(appState.publicBoard.avg_wait_minutes?.[appState.activeAdminTab] ?? 10);

  // กรองตามคำค้นหา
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
        actionsHtml = `<button class="btn btn-success btn-xs" data-complete-id="${item.booking_id}">✓ เสร็จสิ้น</button>`;
      } else if (item.status === "waiting") {
        actionsHtml = `<button class="btn btn-outline btn-xs" data-skip-id="${item.booking_id}">ข้ามคิว</button>`;
      } else if (item.status === "skipped") {
        actionsHtml = `<button class="btn btn-gold btn-xs" data-restore-id="${item.booking_id}">↩ คืนคิว</button>`;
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
 * 8. REALTIME SUBSCRIPTIONS & PERSISTENCE (มี Clean Unsubscribe)
 * ========================================================================== */

function saveMyTicketLocally(ticket) {
  appState.myTicket = ticket;
  localStorage.setItem(`dsd_ticket_${appState.todayKey}`, JSON.stringify(ticket));
  renderCitizenTicket();
}

function restoreMyTicketFromStorage() {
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
 * 9. EVENT CONTROLLERS & BOOTSTRAP
 * ========================================================================== */

function bindPasswordToggle(inputId, btnId) {
  const btn = document.getElementById(btnId);
  const input = document.getElementById(inputId);
  if (!btn || !input) return;
  btn.addEventListener("click", () => {
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    btn.textContent = isHidden ? "🙈" : "👁️";
  });
}

function bindEventListeners() {
  // ปิด Modal เมื่อคลิกพื้นหลังหรือกดปุ่ม Escape
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeAllModals();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAllModals();
  });

  // กรองให้ช่องเบอร์โทรพิมพ์ได้เฉพาะตัวเลข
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
      ? `<span>← กลับหน้าประชาชน</span>`
      : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>เจ้าหน้าที่</span>`;
  });

  // ทดสอบเสียงเรียก
  document.getElementById("btn-test-voice").addEventListener("click", () => {
    appState.audioUnlocked = true;
    announceWithThaiFemaleVoice("สวัสดีค่ะ ระบบแจ้งเตือนคิว สำนักงานพัฒนาฝีมือแรงงานลำพูน พร้อมให้บริการแล้วค่ะ");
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

  // ส่งฟอร์มจองคิวประชาชน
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

  // เปิดเสียงแจ้งเตือนและจองคิวเพิ่ม (ใช้ Modal ยืนยันแทน window.confirm)
  document.getElementById("btn-enable-audio").addEventListener("click", () => {
    appState.audioUnlocked = true;
    playNotificationChime();
    showToast("เปิดเสียงแจ้งเตือนแล้ว ระบบจะส่งเสียงเมื่อใกล้ถึงคิวของท่าน");
  });

  document.getElementById("btn-book-another").addEventListener("click", () => {
    openConfirmActionModal(
      "สลับกลับหน้าลงทะเบียนใหม่",
      "ต้องการกลับไปหน้าจองคิวใหม่หรือไม่? (คิวเดิมของท่านยังคงอยู่และสามารถค้นหาได้ด้วยเบอร์โทรศัพท์)",
      "กลับหน้าจองคิว",
      false,
      async () => {
        localStorage.removeItem(`dsd_ticket_${appState.todayKey}`);
        appState.myTicket = null;
        appState.lastNotifiedSignature = "";
        renderCitizenTicket();
      }
    );
  });

  // ค้นหาคิวเดิมด้วยเบอร์โทรศัพท์ (มี try/catch + Auth Session)
  document.getElementById("btn-open-lookup").addEventListener("click", () => {
    document.getElementById("lookup-phone-input").value = "";
    document.getElementById("lookup-modal").classList.remove("hidden");
    document.getElementById("lookup-phone-input").focus();
  });
  document.getElementById("btn-close-lookup").addEventListener("click", closeAllModals);

  document.getElementById("btn-confirm-lookup").addEventListener("click", async () => {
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

  // เรียกคิวถัดไป / เรียกซ้ำ / ปรับเวลารอ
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

  // Walk-in Modal (แทน window.prompt)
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

  // ปุ่มจัดการรายแถวในตาราง: เสร็จสิ้น / ข้ามคิว / คืนคิว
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
    const cleanUrl = window.location.href.split("#")[0].split("?")[0];
    const holder = document.getElementById("qr-canvas-holder");
    holder.innerHTML = "";
    new QRCode(holder, { text: cleanUrl, width: 230, height: 230, colorDark: "#240a42", colorLight: "#ffffff" });
    document.getElementById("qr-url-text").textContent = cleanUrl;
    document.getElementById("qr-modal").classList.remove("hidden");
  });
  document.getElementById("btn-close-qr").addEventListener("click", closeAllModals);

  // รีเซ็ตคิววันนี้ทั้งหมด (ใช้ Modal ยืนยันแทน window.confirm)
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
        appState.lastNotifiedSignature = "";
        renderCitizenTicket();
        showToast("รีเซ็ตล้างคิววันนี้ทั้งหมดเรียบร้อยแล้ว");
      }
    );
  });
}

function updateHeaderDateTime() {
  document.getElementById("header-date-label").textContent = formatThaiDateShort();
  document.getElementById("header-live-clock").textContent = formatThaiClockNow();
}

function bootstrapApplication() {
  updateHeaderDateTime();
  restoreMyTicketFromStorage();
  preloadThaiFemaleVoice();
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

  // อัปเดตนาฬิกาและตรวจจับการขึ้นวันใหม่ (Midnight Rollover) อัตโนมัติ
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