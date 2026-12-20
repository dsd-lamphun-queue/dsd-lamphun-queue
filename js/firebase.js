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
    const board = snapshot.exists() ? snapshot.val() : createEmptyPublicBoard();
    onBoardUpdate(board);
  });
}

export async function findTicketByPhone(todayKey, rawPhone) {
  await ensureCitizenAuthSession();
  const phoneHash = await hashPhoneNumberSha256(rawPhone);
  const snapshot = await get(ref(database, `phone_lookup/${todayKey}/${phoneHash}`));
  return snapshot.exists() ? snapshot.val() : null;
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
    const existingTicket = await findTicketByPhone(todayKey, cleanPhone);
    if (existingTicket) {
      throw new Error(
        `เบอร์โทรศัพท์นี้รับคิวไปแล้ว (${existingTicket.queue_code}) กรุณาใช้ปุ่ม "ค้นหาคิวเดิมด้วยเบอร์โทร"`
      );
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
    const phoneHash = await hashPhoneNumberSha256(bookingRecord.phone);
    await set(ref(database, `phone_lookup/${todayKey}/${phoneHash}`), {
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

  const updates = {
    [`public_board/${todayKey}/counters/${queueTypeKey}`]: 0,
    [`public_board/${todayKey}/serving/${queueTypeKey}`]: 0,
    [`public_board/${todayKey}/serving_code/${queueTypeKey}`]: "-",
    [`public_board/${todayKey}/last_call_at/${queueTypeKey}`]: null,
    [`push_tokens/${todayKey}/${queueTypeKey}`]: null
  };

  // หากใช้โควตารวมกับประเภทอื่น (เช่น สัมภาษณ์รอบเช้า/รอบบ่าย) ให้คำนวณโควตาคงเหลือใหม่
  if (typeConfig.quotaKey !== queueTypeKey) {
    const currentCounters = countersSnap.exists() ? countersSnap.val() : {};
    const remainingSharedCount = Object.values(QUEUE_TYPES)
      .filter((t) => t.quotaKey === typeConfig.quotaKey && t.key !== queueTypeKey)
      .reduce((sum, t) => sum + Number(currentCounters[t.key] || 0), 0);
    updates[`public_board/${todayKey}/counters/${typeConfig.quotaKey}`] = remainingSharedCount;
  }

  // ลบเฉพาะรายการจองของประเภทนี้ และลบ phone_lookup เฉพาะเบอร์ของประเภทนี้โดยไม่ต้องอ่านทั้งโหนด phone_lookup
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

    const phoneChecks = await Promise.all(
      Array.from(uniquePhones).map(async (phone) => {
        const phoneHash = await hashPhoneNumberSha256(phone);
        const snap = await get(ref(database, `phone_lookup/${todayKey}/${phoneHash}`));
        return { phoneHash, data: snap.exists() ? snap.val() : null };
      })
    );

    phoneChecks.forEach(({ phoneHash, data }) => {
      if (data && data.queue_type === queueTypeKey) {
        updates[`phone_lookup/${todayKey}/${phoneHash}`] = null;
      }
    });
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
