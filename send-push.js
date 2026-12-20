/* ============================================================================
 * VERCEL SERVERLESS FUNCTION: /api/send-push
 * ส่ง Web Push Notification ผ่าน Firebase Admin SDK (FCM HTTP v1)
 * ========================================================================== */

const admin = require("firebase-admin");

const DEFAULT_DATABASE_URL =
  "https://dsd-lamphun-queue-default-rtdb.asia-southeast1.firebasedatabase.app";

const INVALID_TOKEN_ERROR_CODES = new Set([
  "messaging/invalid-registration-token",
  "messaging/registration-token-not-registered"
]);

function getFirebaseAdmin() {
  if (admin.apps.length > 0) {
    return admin.app();
  }

  let credentialConfig = null;

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    const parsed = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (parsed.private_key) {
      parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
    }
    credentialConfig = parsed;
  } else if (
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY
  ) {
    credentialConfig = {
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n")
    };
  } else {
    throw new Error("Missing FIREBASE_SERVICE_ACCOUNT_JSON environment variable");
  }

  return admin.initializeApp({
    credential: admin.credential.cert(credentialConfig),
    databaseURL: process.env.FIREBASE_DATABASE_URL || DEFAULT_DATABASE_URL
  });
}

async function fetchTokenEntriesForOrder(db, todayKey, queueType, orderNumber) {
  const basePath = `push_tokens/${todayKey}/${queueType}/${orderNumber}`;
  const snapshot = await db.ref(basePath).once("value");
  if (!snapshot.exists()) return [];

  const entries = [];
  snapshot.forEach((child) => {
    const val = child.val();
    if (val && typeof val.token === "string" && val.token.length > 20) {
      entries.push({
        token: val.token,
        dbPath: `${basePath}/${child.key}`
      });
    }
  });
  return entries;
}

async function sendPushToEntries(db, messaging, entries, payloadData) {
  if (!entries || entries.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const stringData = {};
  Object.entries(payloadData).forEach(([key, value]) => {
    stringData[key] = String(value ?? "");
  });

  const uniqueTag = `dsd-queue-${stringData.queue_code || "alert"}-${stringData.level || "serving"}-${Date.now()}`;

  const response = await messaging.sendEachForMulticast({
    tokens: entries.map((e) => e.token),
    data: stringData,
    webpush: {
      headers: {
        Urgency: "high",
        TTL: "300"
      },
      notification: {
        title: stringData.title || "แจ้งเตือนสถานะคิว DSD ลำพูน",
        body: stringData.body || "กรุณาตรวจสอบลำดับคิวของท่าน",
        icon: "/logo.png",
        badge: "/logo.png",
        tag: uniqueTag,
        renotify: true
      }
    }
  });

  const cleanupUpdates = {};
  response.responses.forEach((res, idx) => {
    if (!res.success && res.error && INVALID_TOKEN_ERROR_CODES.has(res.error.code)) {
      cleanupUpdates[entries[idx].dbPath] = null;
    }
  });

  if (Object.keys(cleanupUpdates).length > 0) {
    await db.ref().update(cleanupUpdates).catch(() => {});
  }

  return {
    sent: response.successCount,
    failed: response.failureCount
  };
}

function buildTicketRelativeUrl(queueCode, queueType, orderNumber, todayKey) {
  const params = new URLSearchParams({
    q: String(queueCode),
    t: String(queueType),
    n: String(orderNumber),
    d: String(todayKey)
  });
  return `./index.html?${params.toString()}`;
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const authHeader = req.headers.authorization || "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return res.status(401).json({ error: "Missing Authorization Bearer token" });
    }

    const app = getFirebaseAdmin();
    const auth = app.auth();
    const db = app.database();
    const messaging = app.messaging();

    // 1. ตรวจสอบตัวตนและยืนยันว่าเป็นเจ้าหน้าที่ในโหนด admins
    const decodedToken = await auth.verifyIdToken(match[1]);
    const adminSnap = await db.ref(`admins/${decodedToken.uid}`).once("value");
    if (!adminSnap.exists()) {
      return res.status(403).json({ error: "Forbidden: Admin privileges required" });
    }

    // 2. ตรวจสอบข้อมูลคำขอ
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const {
      todayKey,
      queueType,
      calledOrder,
      calledCode,
      counterName,
      avgMinutes = 10,
      recallOnly = false
    } = body;

    if (!todayKey || !queueType || !Number.isInteger(Number(calledOrder)) || !calledCode) {
      return res.status(400).json({ error: "Invalid request payload" });
    }

    const numericCalledOrder = Number(calledOrder);
    const numericAvgMinutes = Math.max(1, Number(avgMinutes) || 10);
    const safeCounterName = counterName || "ช่องบริการสำนักงาน";

    let totalSent = 0;
    let totalFailed = 0;

    // 3. ส่งแจ้งเตือนระดับ "ถึงคิวแล้ว" (serving) ให้คิวที่กำลังถูกเรียก
    const servingEntries = await fetchTokenEntriesForOrder(
      db,
      todayKey,
      queueType,
      numericCalledOrder
    );

    if (servingEntries.length > 0) {
      const servingResult = await sendPushToEntries(db, messaging, servingEntries, {
        title: `ถึงคิวของท่านแล้ว (${calledCode})`,
        body: `เชิญเข้ารับบริการที่ ${safeCounterName} กรุณาแสดงบัตรคิวต่อเจ้าหน้าที่`,
        level: "serving",
        queue_code: calledCode,
        url: buildTicketRelativeUrl(calledCode, queueType, numericCalledOrder, todayKey)
      });
      totalSent += servingResult.sent;
      totalFailed += servingResult.failed;
    }

    // 4. หากไม่ใช่การกดเรียกซ้ำ ให้ส่งแจ้งเตือนระดับ "ใกล้ถึงคิว" (1–2 คิวถัดไปที่สถานะยัง waiting)
    if (!recallOnly) {
      const bookingsSnap = await db.ref(`private_bookings/${todayKey}`).once("value");
      const allBookings = bookingsSnap.exists() ? Object.values(bookingsSnap.val()) : [];

      const nextWaitingList = allBookings
        .filter(
          (item) =>
            item &&
            item.queue_type === queueType &&
            item.status === "waiting" &&
            Number(item.order_number) > numericCalledOrder
        )
        .sort((a, b) => Number(a.order_number) - Number(b.order_number))
        .slice(0, 2);

      for (let index = 0; index < nextWaitingList.length; index += 1) {
        const upcoming = nextWaitingList[index];
        const turnsRemaining = index + 1;
        const estMinutes = turnsRemaining * numericAvgMinutes;
        const upcomingEntries = await fetchTokenEntriesForOrder(
          db,
          todayKey,
          queueType,
          Number(upcoming.order_number)
        );

        if (upcomingEntries.length === 0) continue;

        const aheadMessage =
          turnsRemaining === 1
            ? `ท่านเป็นคิวถัดไป (รออีกประมาณ ${estMinutes} นาที) กรุณาเตรียมตัวที่ ${safeCounterName}`
            : `มีผู้รออยู่ก่อนหน้า 1 คิว (รออีกประมาณ ${estMinutes} นาที) กรุณาเตรียมเอกสารให้พร้อม`;

        const nearResult = await sendPushToEntries(db, messaging, upcomingEntries, {
          title: `ใกล้ถึงคิวของท่านแล้ว (${upcoming.queue_code})`,
          body: aheadMessage,
          level: "near",
          queue_code: upcoming.queue_code,
          url: buildTicketRelativeUrl(
            upcoming.queue_code,
            queueType,
            upcoming.order_number,
            todayKey
          )
        });
        totalSent += nearResult.sent;
        totalFailed += nearResult.failed;
      }
    }

    return res.status(200).json({
      ok: true,
      sent: totalSent,
      failed: totalFailed
    });
  } catch (error) {
    console.error("[/api/send-push] Error:", error);
    return res.status(500).json({
      error: "Failed to process push notification",
      detail: error.message
    });
  }
};