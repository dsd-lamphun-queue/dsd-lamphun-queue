/* ============================================================================
 * SERVICE WORKER v2.2: NATIVE WEB PUSH (ANDROID + iOS PWA LOCK-SCREEN READY)
 * ========================================================================== */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/**
 * รับ Web Push โดยตรงจากเบราว์เซอร์ (รองรับทั้ง Android Chrome และ iOS Safari PWA)
 * ห่อด้วย event.waitUntil เสมอเพื่อไม่ให้ระบบปฏิบัติการตัดการทำงานขณะจอล็อก
 */
self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { data: { body: event.data.text() } };
    }
  }

  const data = payload.data || payload || {};
  const notification = payload.notification || {};

  const title = data.title || notification.title || "แจ้งเตือนสถานะคิว DSD ลำพูน";
  const body = data.body || notification.body || "กรุณาตรวจสอบลำดับคิวของท่าน";
  const level = data.level || "serving";
  const targetUrl = new URL(data.url || "./index.html", self.location.href).href;
  const iconUrl = new URL("./logo.png", self.location.href).href;

  // ใช้ timestamp ต่อท้าย tag เพื่อให้การกด "เรียกซ้ำ" ปลุกหน้าจอ สั่น และส่งเสียงใหม่ทุกครั้ง
  const uniqueTag = `dsd-queue-${data.queue_code || "alert"}-${level}-${Date.now()}`;

  const options = {
    body,
    icon: iconUrl,
    badge: iconUrl,
    tag: uniqueTag,
    renotify: true,
    silent: false,
    requireInteraction: level === "serving",
    vibrate: level === "serving" ? [400, 150, 400, 150, 600] : [250, 120, 250],
    data: { url: targetUrl }
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) ||
    new URL("./index.html", self.location.href).href;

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