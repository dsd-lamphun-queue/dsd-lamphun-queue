/* ============================================================================
 * SERVICE WORKER: PWA + FIREBASE CLOUD MESSAGING (BACKGROUND PUSH)
 * ========================================================================== */

importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyAbMAdIdMc5YQQIkuxTrP6G0WcE8btiBcA",
  authDomain: "dsd-lamphun-queue.firebaseapp.com",
  databaseURL: "https://dsd-lamphun-queue-default-rtdb.asia-southeast1.firebasedatabase.app/",
  projectId: "dsd-lamphun-queue",
  storageBucket: "dsd-lamphun-queue.firebasestorage.app",
  messagingSenderId: "178975023899",
  appId: "1:178975023899:web:81f89d5bcbfd8e44cba9be"
};

firebase.initializeApp(FIREBASE_CONFIG);
const messaging = firebase.messaging();

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/**
 * รับ Push Notification เมื่อแอปอยู่เบื้องหลังหรือล็อกหน้าจอ
 * ใช้รูปแบบ data-only payload จากฝั่งเซิร์ฟเวอร์ เพื่อคุมเสียง สั่น tag และป้องกันการเด้งซ้ำ
 */
messaging.onBackgroundMessage((payload) => {
  const data = payload?.data || {};
  const notification = payload?.notification || {};

  const title = data.title || notification.title || "แจ้งเตือนสถานะคิว DSD ลำพูน";
  const body = data.body || notification.body || "กรุณาตรวจสอบลำดับคิวของท่าน";
  const level = data.level || "near";
  const targetUrl = data.url || "./index.html";

  const options = {
    body,
    icon: "./logo.png",
    badge: "./logo.png",
    tag: `dsd-queue-${data.queue_code || "alert"}-${level}`,
    renotify: true,
    requireInteraction: level === "serving",
    vibrate: level === "serving" ? [400, 150, 400, 150, 600] : [250, 120, 250],
    data: { url: targetUrl }
  };

  return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "./index.html";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});