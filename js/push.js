/* ============================================================================
 * WEB PUSH SUBSCRIPTION SERVICE (FCM CLIENT)
 * ========================================================================== */

import {
  getMessaging,
  getToken,
  isSupported
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";

import { FCM_VAPID_KEY } from "./config.js";
import {
  firebaseApp,
  database,
  ref,
  set,
  ensureCitizenAuthSession
} from "./firebase.js";

let cachedMessaging = null;
let cachedToken = null;
let pushSubscribedKey = "";

export function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isRunningAsStandalonePwa() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true
  );
}

export function isPushRegisteredForTicket(ticket, todayKey) {
  if (!ticket) return false;
  return pushSubscribedKey === `${todayKey}_${ticket.queue_type}_${ticket.order_number}`;
}

async function getMessagingInstance() {
  if (cachedMessaging) return cachedMessaging;
  const supported = await isSupported().catch(() => false);
  if (!supported) return null;
  cachedMessaging = getMessaging(firebaseApp);
  return cachedMessaging;
}

/**
 * ขอรับ FCM Token และบันทึกผูกกับหมายเลขคิวของประชาชนใน Firebase RTDB
 */
export async function registerTicketForBackgroundPush(ticket, todayKey) {
  if (!ticket || !ticket.queue_type || !ticket.order_number) {
    return { status: "no_ticket" };
  }

  if (!FCM_VAPID_KEY || FCM_VAPID_KEY.includes("PASTE_YOUR")) {
    return { status: "missing_vapid_key" };
  }

  // บน iPhone / iPad ต้องเปิดผ่านแอปที่กด "เพิ่มไปยังหน้าจอโฮม" จึงจะใช้ Web Push ได้
  if (isIosDevice() && !isRunningAsStandalonePwa()) {
    return { status: "ios_needs_pwa" };
  }

  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    return { status: "unsupported" };
  }

  if (Notification.permission === "denied") {
    return { status: "permission_denied" };
  }

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();

  if (permission !== "granted") {
    return { status: "permission_denied" };
  }

  const messaging = await getMessagingInstance();
  if (!messaging) {
    return { status: "unsupported" };
  }

  try {
    const registration = await navigator.serviceWorker.register("./sw.js", { scope: "./" });
    await registration.update().catch(() => {});
    const readyRegistration = await navigator.serviceWorker.ready;

    const token = await getToken(messaging, {
      vapidKey: FCM_VAPID_KEY,
      serviceWorkerRegistration: readyRegistration
    });

    if (!token) {
      return { status: "no_token" };
    }

    const user = await ensureCitizenAuthSession();
    const tokenPath = `push_tokens/${todayKey}/${ticket.queue_type}/${ticket.order_number}/${user.uid}`;

    await set(ref(database, tokenPath), {
      token,
      queue_code: ticket.queue_code,
      queue_type: ticket.queue_type,
      order_number: Number(ticket.order_number),
      updated_at: Date.now()
    });

    cachedToken = token;
    pushSubscribedKey = `${todayKey}_${ticket.queue_type}_${ticket.order_number}`;
    return { status: "subscribed", token };
  } catch (error) {
    console.error("[Push] Registration failed:", error);
    return { status: "error", message: error.message };
  }
}

/**
 * ลบ Token ของเครื่องนี้เมื่อประชาชนสลับไปจองคิวใหม่หรือเปลี่ยนบัตรคิว
 */
export async function unregisterTicketBackgroundPush(ticket, todayKey) {
  if (!ticket || !ticket.queue_type || !ticket.order_number) return;
  try {
    const user = await ensureCitizenAuthSession();
    const tokenPath = `push_tokens/${todayKey}/${ticket.queue_type}/${ticket.order_number}/${user.uid}`;
    await set(ref(database, tokenPath), null);
  } catch {} finally {
    pushSubscribedKey = "";
  }
}

export function getCachedFcmToken() {
  return cachedToken;
}
