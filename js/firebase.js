/* ============================================================================
 * FIREBASE REPOSITORY (การเชื่อมต่อ Auth & Realtime Database)
 * ========================================================================== */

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

import { FIREBASE_CONFIG, QUEUE_TYPES } from "./config.js";
import {
  createEmptyPublicBoard,
  getBookingCloseMeta,
  formatQueueCode,
  sanitizePhoneDigits,
  hashPhoneNumberSha256
} from "./utils.js";

export const firebaseApp = initializeApp(FIREBASE_CONFIG);
export const database = getDatabase(firebaseApp);
export const auth = getAuth(firebaseApp);

export {
  ref,
  get,
  set,
  push,
  update,
  onValue,
  runTransaction,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
};

async function sha256Hex(rawText) {
  const encoded = new TextEncoder().encode(String(rawText));
  const digestBuffer = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digestBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function buildPhoneTypeHash(rawPhone, queueTypeKey) {
  const cleanPhone = sanitizePhoneDigits(rawPhone);
  return sha256Hex(`${cleanPhone}::${queueTypeKey}`);
}

export async function ensureCitizenAuthSession() {
  if (auth.currentUser) return auth.currentUser;
  const credential = await signInAnonymously(auth);
  return credential.user;
}

export async function verifyIsRegisteredAdmin(uid) {
  const snapshot = await get(ref(database, `admins/${uid}`));
  return snapshot.exists() ? snapshot.val() : null;
}

export function subscribePublicBoard(todayKey, onBoardUpdate) {
  return onValue(ref(database, `public_board/${todayKey}`), (snapshot) => {
    const empty = createEmptyPublicBoard();
    const raw = snapshot.exists() ? snapshot.val() : {};
    const board = {
      ...empty,
      ...raw,
      counters: { ...empty.counters, ...(raw.counters || {}) },
      serving: { ...empty.serving, ...(raw.serving || {}) },
      serving_code: { ...empty.serving_code, ...(raw.serving_code || {}) },
      avg_wait_minutes: { ...empty.avg_wait_minutes, ...(raw.avg_wait_minutes || {}) }
    };
    onBoardUpdate(board);
  });
}

export async function setOnlineBookingStatus(todayKey, isOpen, closeReasonKey = "outside_hours") {
  await update(ref(database, `public_board/${todayKey}`), {
    booking_open: Boolean(isOpen),
    booking_close_reason: closeReasonKey || "outside_hours",
    booking_status_updated_at: Date.now()
  });
}

export async function findTicketByPhoneAndType(todayKey, rawPhone, queueTypeKey) {
  await ensureCitizenAuthSession();
  const cleanPhone = sanitizePhoneDigits(rawPhone);
  const [typedHash, legacyHash] = await Promise.all([
    buildPhoneTypeHash(cleanPhone, queueTypeKey),
    hashPhoneNumberSha256(cleanPhone)
  ]);

  const typedSnap = await get(ref(database, `phone_lookup/${todayKey}/${typedHash}`));
  if (typedSnap.exists()) return typedSnap.val();

  const legacySnap = await get(ref(database, `phone_lookup/${todayKey}/${legacyHash}`));
  if (legacySnap.exists()) {
    const legacyData = legacySnap.val();
    if (legacyData && legacyData.queue_type === queueTypeKey) {
      return legacyData;
    }
  }
  return null;
}

export async function findTicketsByPhone(todayKey, rawPhone) {
  await ensureCitizenAuthSession();
  const cleanPhone = sanitizePhoneDigits(rawPhone);
  const typeKeys = Object.keys(QUEUE_TYPES);

  const hashes = await Promise.all([
    ...typeKeys.map((typeKey) => buildPhoneTypeHash(cleanPhone, typeKey)),
    hashPhoneNumberSha256(cleanPhone)
  ]);

  const uniqueHashes = Array.from(new Set(hashes));
  const snapshots = await Promise.all(
    uniqueHashes.map((hash) => get(ref(database, `phone_lookup/${todayKey}/${hash}`)))
  );

  const foundByType = new Map();
  snapshots.forEach((snap) => {
    if (!snap.exists()) return;
    const ticket = snap.val();
    if (ticket && ticket.queue_type && QUEUE_TYPES[ticket.queue_type]) {
      foundByType.set(ticket.queue_type, ticket);
    }
  });

  return Array.from(foundByType.values());
}

export async function findTicketByPhone(todayKey, rawPhone) {
  const list = await findTicketsByPhone(todayKey, rawPhone);
  return list.length > 0 ? list[0] : null;
}

export async function reserveQueueSlot(todayKey, queueTypeKey, citizenInfo, isWalkIn = false) {
  const user = await ensureCitizenAuthSession();
  const typeConfig = QUEUE_TYPES[queueTypeKey];
  if (!typeConfig) {
    throw new Error("ไม่พบประเภทบริการที่เลือก");
  }

  const countersBasePath = `public_board/${todayKey}/counters`;
  const cleanPhone = isWalkIn
    ? (sanitizePhoneDigits(citizenInfo.phone) || "0000000000")
    : sanitizePhoneDigits(citizenInfo.phone);

  if (!isWalkIn) {
    // ตรวจสอบสถานะเปิด–ปิดรับจองออนไลน์ล่าสุดจากฐานข้อมูล (กันหน้าเว็บที่เปิดค้างไว้)
    const [openSnap, reasonSnap] = await Promise.all([
      get(ref(database, `public_board/${todayKey}/booking_open`)),
      get(ref(database, `public_board/${todayKey}/booking_close_reason`))
    ]);
    if (openSnap.val() !== true) {
      const closeMeta = getBookingCloseMeta({ booking_close_reason: reasonSnap.val() });
      const closedError = new Error(`${closeMeta.title} (${closeMeta.badge})`);
      closedError.code = "BOOKING_CLOSED";
      throw closedError;
    }

    const existingTicket = await findTicketByPhoneAndType(todayKey, cleanPhone, queueTypeKey);
    if (existingTicket) {
      const duplicateError = new Error(
        `เบอร์นี้จองคิว "${typeConfig.shortLabel}" ไปแล้ว (${existingTicket.queue_code}) ระบบแสดงบัตรคิวเดิมให้แล้ว`
      );
      duplicateError.code = "ALREADY_BOOKED";
      duplicateError.existingTicket = existingTicket;
      throw duplicateError;
    }
  }

  const quotaResult = await runTransaction(
    ref(database, `${countersBasePath}/${typeConfig.quotaKey}`),
    (currentVal) => {
      const count = currentVal ?? 0;
      if (count >= typeConfig.maxDailyQuota) return;
      return count + 1;
    }
  );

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
  const newBookingRef = push(ref(database, `private_bookings/${todayKey}`));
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
    const phoneTypeHash = await buildPhoneTypeHash(bookingRecord.phone, queueTypeKey);
    await set(ref(database, `phone_lookup/${todayKey}/${phoneTypeHash}`), {
      booking_id: bookingRecord.booking_id,
      queue_code: bookingRecord.queue_code,
      queue_type: bookingRecord.queue_type,
      order_number: bookingRecord.order_number,
      session_label: bookingRecord.session_label
    });
  }

  return bookingRecord;
}

export async function callNextWaitingQueue(todayKey, queueTypeKey, adminBookings, publicBoard) {
  const waitingList = adminBookings
    .filter((item) => item.queue_type === queueTypeKey && item.status === "waiting")
    .sort((a, b) => a.order_number - b.order_number);

  const currentlyServing = adminBookings.filter(
    (item) => item.queue_type === queueTypeKey && item.status === "serving"
  );

  if (waitingList.length === 0) {
    if (currentlyServing.length > 0) {
      const finishUpdates = {};
      currentlyServing.forEach((item) => {
        finishUpdates[`private_bookings/${todayKey}/${item.booking_id}/status`] = "completed";
        finishUpdates[`public_board/${todayKey}/completed_orders/${queueTypeKey}/${item.order_number}`] = true;
      });
      finishUpdates[`public_board/${todayKey}/serving_code/${queueTypeKey}`] = "-";
      await update(ref(database), finishUpdates);
      return { status: "finished_only" };
    }
    return { status: "empty" };
  }

  const nextBooking = waitingList[0];
  const currentServingOrder = publicBoard?.serving?.[queueTypeKey] ?? 0;
  const now = Date.now();
  const updates = {};

  currentlyServing.forEach((prevItem) => {
    updates[`private_bookings/${todayKey}/${prevItem.booking_id}/status`] = "completed";
    updates[`public_board/${todayKey}/completed_orders/${queueTypeKey}/${prevItem.order_number}`] = true;
  });

  updates[`private_bookings/${todayKey}/${nextBooking.booking_id}/status`] = "serving";
  updates[`private_bookings/${todayKey}/${nextBooking.booking_id}/called_at`] = now;
  updates[`public_board/${todayKey}/serving/${queueTypeKey}`] = Math.max(
    currentServingOrder,
    nextBooking.order_number
  );
  updates[`public_board/${todayKey}/serving_code/${queueTypeKey}`] = nextBooking.queue_code;
  updates[`public_board/${todayKey}/last_call_at/${queueTypeKey}`] = now;

  await update(ref(database), updates);
  return {
    status: "called",
    booking: { ...nextBooking, status: "serving", called_at: now }
  };
}

export async function recallCurrentServingQueue(todayKey, booking) {
  const now = Date.now();
  const updates = {
    [`private_bookings/${todayKey}/${booking.booking_id}/called_at`]: now,
    [`public_board/${todayKey}/last_call_at/${booking.queue_type}`]: now
  };
  await update(ref(database), updates);
  return { ...booking, called_at: now };
}

export async function resetQueueTypeForToday(todayKey, queueTypeKey) {
  const typeConfig = QUEUE_TYPES[queueTypeKey];
  if (!typeConfig) {
    throw new Error("ไม่พบประเภทบริการที่ต้องการรีเซ็ต");
  }

  const [countersSnap, bookingsSnap] = await Promise.all([
    get(ref(database, `public_board/${todayKey}/counters`)),
    get(ref(database, `private_bookings/${todayKey}`))
  ]);

  const now = Date.now();
  const updates = {
    [`public_board/${todayKey}/counters/${queueTypeKey}`]: 0,
    [`public_board/${todayKey}/serving/${queueTypeKey}`]: 0,
    [`public_board/${todayKey}/serving_code/${queueTypeKey}`]: "-",
    [`public_board/${todayKey}/last_call_at/${queueTypeKey}`]: null,
    [`public_board/${todayKey}/completed_orders/${queueTypeKey}`]: null,
    [`public_board/${todayKey}/reset_at/${queueTypeKey}`]: now,
    [`push_tokens/${todayKey}/${queueTypeKey}`]: null
  };

  if (typeConfig.quotaKey !== queueTypeKey) {
    const currentCounters = countersSnap.exists() ? countersSnap.val() : {};
    const remainingSharedCount = Object.values(QUEUE_TYPES)
      .filter((t) => t.quotaKey === typeConfig.quotaKey && t.key !== queueTypeKey)
      .reduce((sum, t) => sum + Number(currentCounters[t.key] || 0), 0);
    updates[`public_board/${todayKey}/counters/${typeConfig.quotaKey}`] = remainingSharedCount;
  }

  if (bookingsSnap.exists()) {
    const allBookings = bookingsSnap.val();
    const targetEntries = Object.entries(allBookings).filter(
      ([, item]) => item && item.queue_type === queueTypeKey
    );

    const uniquePhones = new Set();
    targetEntries.forEach(([bookingId, item]) => {
      updates[`private_bookings/${todayKey}/${bookingId}`] = null;
      const cleanPhone = sanitizePhoneDigits(item.phone);
      if (cleanPhone && cleanPhone !== "0000000000") {
        uniquePhones.add(cleanPhone);
      }
    });

    await Promise.all(
      Array.from(uniquePhones).map(async (phone) => {
        const [typedHash, legacyHash] = await Promise.all([
          buildPhoneTypeHash(phone, queueTypeKey),
          hashPhoneNumberSha256(phone)
        ]);
        updates[`phone_lookup/${todayKey}/${typedHash}`] = null;

        const legacySnap = await get(ref(database, `phone_lookup/${todayKey}/${legacyHash}`));
        if (legacySnap.exists() && legacySnap.val()?.queue_type === queueTypeKey) {
          updates[`phone_lookup/${todayKey}/${legacyHash}`] = null;
        }
      })
    );
  }

  await update(ref(database), updates);
}

export async function createAdditionalAdminAccount(displayName, email, password) {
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
