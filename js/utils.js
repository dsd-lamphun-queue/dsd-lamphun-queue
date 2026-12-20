/* ============================================================================
 * PURE UTILITIES & SHARED HELPERS
 * ========================================================================== */

import { QUEUE_TYPES, NEAR_QUEUE_THRESHOLD } from "./config.js";

export function getAppBaseUrl() {
  return new URL("./", window.location.href).href;
}

export function getPageUrl(pageFilename = "index.html") {
  return new URL(pageFilename, getAppBaseUrl()).href;
}

export function getTodayDateKey() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Bangkok" });
}

export function formatThaiDateShort() {
  return new Date().toLocaleDateString("th-TH", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "Asia/Bangkok"
  });
}

export function formatThaiClockNow(withSeconds = false) {
  return new Date().toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    ...(withSeconds ? { second: "2-digit" } : {}),
    hour12: false,
    timeZone: "Asia/Bangkok"
  });
}

/**
 * สร้างโครงสร้างกระดานคิวเริ่มต้นแบบอัตโนมัติตาม QUEUE_TYPES ใน config.js
 */
export function createEmptyPublicBoard() {
  const counters = {};
  const serving = {};
  const serving_code = {};
  const avg_wait_minutes = {};

  Object.values(QUEUE_TYPES).forEach((type) => {
    counters[type.quotaKey] = 0;
    counters[type.key] = 0;
    serving[type.key] = 0;
    serving_code[type.key] = "-";
    avg_wait_minutes[type.key] = type.defaultAvgMinutes;
  });

  return { counters, serving, serving_code, avg_wait_minutes };
}

export function formatQueueCode(queueTypeKey, orderNumber) {
  const prefix = QUEUE_TYPES[queueTypeKey]?.prefix ?? "Q";
  return `${prefix}${String(orderNumber).padStart(2, "0")}`;
}

export function sanitizePhoneDigits(rawPhone) {
  return String(rawPhone ?? "").replace(/\D/g, "").slice(0, 10);
}

export function escapeHtml(rawText) {
  return String(rawText ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function validateBookingPayload({ firstName, lastName, phone }) {
  if (!firstName.trim() || !lastName.trim()) {
    return "กรุณากรอกชื่อและนามสกุลให้ครบถ้วน";
  }
  if (!/^0\d{9}$/.test(sanitizePhoneDigits(phone))) {
    return "กรุณากรอกเบอร์โทรศัพท์มือถือ 10 หลักให้ถูกต้อง (ขึ้นต้นด้วย 0)";
  }
  return null;
}

export async function hashPhoneNumberSha256(phone) {
  const encoded = new TextEncoder().encode(sanitizePhoneDigits(phone));
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function formatEstimatedClockTime(minutesFromNow) {
  const targetTime = new Date(Date.now() + minutesFromNow * 60000);
  const formatted = targetTime.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok"
  });
  return `${formatted} น.`;
}

export function isQuotaFullForType(queueTypeKey, board) {
  const type = QUEUE_TYPES[queueTypeKey];
  if (!type) return true;
  const used = board?.counters?.[type.quotaKey] ?? 0;
  return used >= type.maxDailyQuota;
}

export function calculateQueueWaitMetrics(ticket, board) {
  const typeConfig = QUEUE_TYPES[ticket.queue_type];
  if (!typeConfig) {
    return { stage: "waiting", turnsRemaining: 0, peopleAhead: 0, waitMinutes: 0, avgMinutes: 10 };
  }

  const currentServingOrder = board?.serving?.[ticket.queue_type] ?? 0;
  const currentServingCode = board?.serving_code?.[ticket.queue_type] ?? "-";
  const avgMinutes = board?.avg_wait_minutes?.[ticket.queue_type] ?? typeConfig.defaultAvgMinutes;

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

export function showToast(message) {
  const toastEl = document.getElementById("toast-banner");
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.add("hidden"), 4200);
}