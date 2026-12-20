/* ============================================================================
 * CITIZEN PAGE CONTROLLER (index.html) - WITH WEB PUSH & PWA SUPPORT
 * ========================================================================== */

import {
  QUEUE_TYPES,
  DEFAULT_QUEUE_TYPE_KEY,
  SVG_ICONS,
  CLOCK_REFRESH_INTERVAL_MS
} from "./config.js";
import {
  getPageUrl,
  getTodayDateKey,
  formatThaiDateShort,
  formatThaiClockNow,
  createEmptyPublicBoard,
  sanitizePhoneDigits,
  escapeHtml,
  validateBookingPayload,
  formatEstimatedClockTime,
  isQuotaFullForType,
  calculateQueueWaitMetrics,
  showToast
} from "./utils.js";
import {
  subscribePublicBoard,
  reserveQueueSlot,
  findTicketByPhone
} from "./firebase.js";
import {
  isAudioUnlocked,
  preloadThaiFemaleVoice,
  formatQueueCodeForSpeech,
  triggerDeviceVibration,
  requestScreenWakeLock,
  unlockDeviceAlerts,
  sendSystemNotification,
  announceWithThaiFemaleVoice,
  stopRepeatingTurnAlert,
  startRepeatingTurnAlert
} from "./alerts.js";
import {
  resetRenderedTicketQrCache,
  renderTicketQrCode,
  saveTicketAsImage
} from "./ticket.js";
import {
  isIosDevice,
  isRunningAsStandalonePwa,
  isPushRegisteredForTicket,
  registerTicketForBackgroundPush,
  unregisterTicketBackgroundPush
} from "./push.js";

const citizenState = {
  todayKey: getTodayDateKey(),
  selectedBookingType: DEFAULT_QUEUE_TYPE_KEY,
  publicBoard: createEmptyPublicBoard(),
  myTicket: null,
  isSubmittingBooking: false,
  pendingConfirmCallback: null,
  lastNotifiedSignature: "",
  lastTurnSpeechText: "",
  deferredInstallPrompt: null
};

/* ============================================================================
 * MODAL & ALERT HELPERS
 * ========================================================================== */

function openConfirmActionModal(titleText, messageText, confirmButtonText, isDanger, onConfirm) {
  document.getElementById("confirm-modal-title").textContent = titleText;
  document.getElementById("confirm-modal-message").textContent = messageText;
  const okBtn = document.getElementById("btn-confirm-modal-ok");
  okBtn.textContent = confirmButtonText;
  okBtn.className = `btn ${isDanger ? "btn-danger" : "btn-primary"} btn-full`;
  citizenState.pendingConfirmCallback = onConfirm;
  document.getElementById("confirm-action-modal").classList.remove("hidden");
}

function closeAllModals() {
  ["lookup-modal", "confirm-action-modal", "turn-alert-modal"].forEach((id) => {
    document.getElementById(id)?.classList.add("hidden");
  });
  citizenState.pendingConfirmCallback = null;
  stopRepeatingTurnAlert();
}

function updateCitizenAlertButtonUI() {
  const btn = document.getElementById("btn-enable-audio");
  if (!btn) return;

  const pushReady = isPushRegisteredForTicket(citizenState.myTicket, citizenState.todayKey);
  if (pushReady) {
    btn.className = "btn btn-success";
    btn.innerHTML = `${SVG_ICONS.bellActive}<span>เปิดแจ้งเตือนล็อกหน้าจอ + เสียงแล้ว</span>`;
  } else if (isAudioUnlocked()) {
    btn.className = "btn btn-success";
    btn.innerHTML = `${SVG_ICONS.bellActive}<span>เปิดเสียงและสั่นแล้ว (แตะเปิดแจ้งเตือนล็อกจอ)</span>`;
  } else {
    btn.className = "btn btn-gold";
    btn.innerHTML = `${SVG_ICONS.bell}<span>เปิดแจ้งเตือนเสียง สั่น และล็อกหน้าจอ</span>`;
  }
}

function updatePwaTipBannerUI() {
  const banner = document.getElementById("pwa-tip-banner");
  const descEl = document.getElementById("pwa-tip-desc");
  const installBtn = document.getElementById("btn-install-pwa");
  if (!banner || !descEl || !installBtn) return;

  if (isIosDevice() && !isRunningAsStandalonePwa()) {
    descEl.textContent =
      "สำหรับ iPhone/iPad: แตะปุ่มแชร์ (Share) ด้านล่าง แล้วเลือก 'เพิ่มไปยังหน้าจอโฮม' จากนั้นเปิดจากไอคอนหน้าจอเพื่อรับแจ้งเตือนขณะล็อกหน้าจอ";
    installBtn.classList.add("hidden");
    banner.classList.remove("hidden");
    return;
  }

  if (citizenState.deferredInstallPrompt && !isRunningAsStandalonePwa()) {
    descEl.textContent =
      "ติดตั้งเป็นแอปไว้บนหน้าจอหลัก เพื่อรับป้ายแจ้งเตือนคิวได้สะดวกแม้สลับแอปหรือล็อกหน้าจอ";
    installBtn.classList.remove("hidden");
    banner.classList.remove("hidden");
    return;
  }

  banner.classList.add("hidden");
}

async function syncBackgroundPushSubscription(showFeedbackToast = false) {
  if (!citizenState.myTicket) return;

  const result = await registerTicketForBackgroundPush(
    citizenState.myTicket,
    citizenState.todayKey
  );
  updateCitizenAlertButtonUI();
  updatePwaTipBannerUI();

  if (!showFeedbackToast) return;

  const feedbackMessages = {
    subscribed: "ลงทะเบียนแจ้งเตือนขณะล็อกหน้าจอ เสียง และระบบสั่นเรียบร้อยแล้ว",
    ios_needs_pwa: "เปิดเสียงและสั่นแล้ว (บน iPhone กรุณากดแชร์ > เพิ่มไปยังหน้าจอโฮม เพื่อรับแจ้งเตือนตอนล็อกจอ)",
    permission_denied: "ระบบถูกปิดกั้นการแจ้งเตือน กรุณาเปิดสิทธิ์ 'การแจ้งเตือน' ที่การตั้งค่าเบราว์เซอร์",
    missing_vapid_key: "เปิดเสียงและสั่นแล้ว (ผู้ดูแลยังไม่ได้ตั้งค่า VAPID Key สำหรับแจ้งเตือนเบื้องหลัง)",
    unsupported: "เปิดเสียงและสั่นแล้ว (เบราว์เซอร์นี้ไม่รองรับแจ้งเตือนเบื้องหลัง)",
    no_token: "ไม่สามารถออก FCM Token ได้ กรุณาลองลบแอปหน้าจอโฮมแล้วเพิ่มใหม่",
    error: `ลงทะเบียนแจ้งเตือนล็อกจอไม่สำเร็จ: ${result.message || "ไม่ทราบสาเหตุ"}`
  };

  if (feedbackMessages[result.status]) {
    showToast(feedbackMessages[result.status]);
  }
}

/* ============================================================================
 * RENDER FUNCTIONS (DATA-DRIVEN FROM QUEUE_TYPES)
 * ========================================================================== */

function renderLiveBoard() {
  const board = citizenState.publicBoard;
  const container = document.getElementById("live-board-container");
  if (!container) return;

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
            <div class="live-label">${escapeHtml(type.shortLabel)}</div>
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

  renderServiceSelector();
}

function renderServiceSelector() {
  const container = document.getElementById("service-selector");
  if (!container) return;

  const board = citizenState.publicBoard;

  container.innerHTML = Object.values(QUEUE_TYPES)
    .map((type) => {
      const quotaUsed = board.counters?.[type.quotaKey] ?? 0;
      const isFull = quotaUsed >= type.maxDailyQuota;
      const isActive = citizenState.selectedBookingType === type.key;

      return `
        <div class="service-option ${isActive ? "active" : ""} ${isFull ? "is-full" : ""}" data-queue-type="${escapeHtml(type.key)}">
          <div class="service-name">${escapeHtml(type.shortLabel)}</div>
          <div class="service-desc">${escapeHtml(type.description)}</div>
          <div class="service-quota-row">
            <span class="tabular-nums">${escapeHtml(type.quotaLabel || "โควตา")} ${quotaUsed}/${type.maxDailyQuota}</span>
            <span class="status-chip ${isFull ? "chip-full" : "chip-open"}">${isFull ? "เต็มแล้ว" : "ว่าง"}</span>
          </div>
        </div>
      `;
    })
    .join("");

  updateSubmitButtonState();
}

function updateSubmitButtonState() {
  const submitBtn = document.getElementById("btn-submit-booking");
  if (!submitBtn) return;
  if (citizenState.isSubmittingBooking) {
    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังออกบัตรคิว...";
    return;
  }
  const selectedIsFull = isQuotaFullForType(citizenState.selectedBookingType, citizenState.publicBoard);
  submitBtn.disabled = selectedIsFull;
  submitBtn.textContent = selectedIsFull
    ? "โควตาบริการประเภทนี้เต็มแล้วสำหรับวันนี้"
    : "ยืนยันลงทะเบียนรับบัตรคิวออนไลน์";
}

function renderCitizenTicket() {
  const bookingCard = document.getElementById("booking-form-card");
  const ticketCard = document.getElementById("my-ticket-card");

  if (!citizenState.myTicket || !QUEUE_TYPES[citizenState.myTicket.queue_type]) {
    bookingCard.classList.remove("hidden");
    ticketCard.classList.add("hidden");
    ticketCard.classList.remove("ticket-alert-pulse");
    stopRepeatingTurnAlert();
    return;
  }

  bookingCard.classList.add("hidden");
  ticketCard.classList.remove("hidden");

  const ticket = citizenState.myTicket;
  const typeConfig = QUEUE_TYPES[ticket.queue_type];
  const metrics = calculateQueueWaitMetrics(ticket, citizenState.publicBoard);

  document.getElementById("ticket-service-name").textContent = typeConfig.label;
  document.getElementById("ticket-date-badge").textContent = formatThaiDateShort();
  document.getElementById("ticket-queue-code").textContent = ticket.queue_code;
  document.getElementById("ticket-holder-name").textContent = ticket.first_name
    ? `ผู้รับบริการ: คุณ ${ticket.first_name} ${ticket.last_name === "-" ? "" : ticket.last_name}`
    : "ตรวจสอบสถานะคิวของท่าน";

  try {
    renderTicketQrCode(ticket, citizenState.todayKey);
  } catch (err) {
    console.warn("[Ticket QR] Render skipped:", err);
  }

  updateCitizenAlertButtonUI();
  updatePwaTipBannerUI();
  updateTicketProgressSteps(metrics.stage);
  updateTicketWaitBox(metrics, ticket, typeConfig.counterName);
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

function updateTicketWaitBox(metrics, ticket, counterName) {
  const queueCode = ticket.queue_code;
  const ticketCard = document.getElementById("my-ticket-card");
  const waitBox = document.getElementById("ticket-wait-box");
  const headlineEl = document.getElementById("ticket-status-headline");
  const detailEl = document.getElementById("ticket-wait-detail");
  const rateBadgeEl = document.getElementById("ticket-rate-badge");

  waitBox.className = "wait-status-box";
  ticketCard.classList.toggle("ticket-alert-pulse", metrics.stage === "serving");
  rateBadgeEl.textContent = `เจ้าหน้าที่กำหนดเวลารอเฉลี่ย ~${metrics.avgMinutes} นาที / คิว`;

  const lastCallAt = Number(citizenState.publicBoard.last_call_at?.[ticket.queue_type] || 0);

  const stageRenderer = {
    serving: () => {
      waitBox.classList.add("is-serving");
      headlineEl.textContent = "ถึงคิวของท่านแล้ว เชิญเข้ารับบริการ";
      detailEl.textContent = `กรุณาแสดงหน้าจอนี้ที่ ${counterName}`;
      triggerCitizenAlertOnce({
        signature: `${queueCode}_serving_${lastCallAt}`,
        level: "serving",
        queueCode,
        counterName,
        speechText: `ถึงคิวของท่านแล้วค่ะ ขอเชิญหมายเลข ${formatQueueCodeForSpeech(queueCode)} ที่${counterName} ค่ะ`
      });
    },
    near: () => {
      waitBox.classList.add("is-near");
      headlineEl.textContent = "ใกล้ถึงเวลาของท่านแล้ว กรุณาเตรียมตัว";
      const aheadText =
        metrics.peopleAhead === 0 ? "ท่านเป็นคิวถัดไป" : `มีผู้รออยู่ก่อนหน้า ${metrics.peopleAhead} คิว`;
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

function triggerCitizenAlertOnce({ signature, level, queueCode, counterName, speechText }) {
  const sessionKey = `dsd_last_alert_${citizenState.todayKey}_${queueCode}`;
  let storedSignature = "";
  try {
    storedSignature = sessionStorage.getItem(sessionKey) || "";
  } catch {}

  if (citizenState.lastNotifiedSignature === signature || storedSignature === signature) {
    citizenState.lastNotifiedSignature = signature;
    return;
  }

  citizenState.lastNotifiedSignature = signature;
  try {
    sessionStorage.setItem(sessionKey, signature);
  } catch {}
  citizenState.lastTurnSpeechText = speechText;

  showToast(speechText);
  sendSystemNotification(
    level === "serving" ? `ถึงคิวของท่านแล้ว (${queueCode})` : `ใกล้ถึงคิวของท่านแล้ว (${queueCode})`,
    level === "serving" ? `กรุณาแสดงบัตรคิวที่ ${counterName}` : speechText
  );

  if (level === "serving") {
    stopRepeatingTurnAlert();
    triggerDeviceVibration([400, 150, 400, 150, 600]);
    announceWithThaiFemaleVoice(speechText, "serving");

    document.getElementById("turn-alert-code").textContent = queueCode;
    document.getElementById("turn-alert-counter").textContent = `เชิญที่ ${counterName}`;
    document.getElementById("turn-alert-modal").classList.remove("hidden");

    startRepeatingTurnAlert(2, 6000);
  } else {
    triggerDeviceVibration([250, 120, 250]);
    announceWithThaiFemaleVoice(speechText, "near");
  }
}

/* ============================================================================
 * LOCAL STORAGE & QR TICKET RESTORE
 * ========================================================================== */

function saveMyTicketLocally(ticket, { scrollToTicket = false } = {}) {
  citizenState.myTicket = ticket;
  citizenState.lastNotifiedSignature = "";
  try {
    sessionStorage.removeItem(`dsd_last_alert_${citizenState.todayKey}_${ticket.queue_code}`);
  } catch {}
  resetRenderedTicketQrCache();
  try {
    localStorage.setItem(`dsd_ticket_${citizenState.todayKey}`, JSON.stringify(ticket));
  } catch {}
  renderCitizenTicket();

  if (scrollToTicket) {
    document.getElementById("my-ticket-card")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

  // หากเคยอนุญาตแจ้งเตือนไว้แล้ว ให้ผูก Token กับคิวนี้ให้อัตโนมัติทันที
  if ("Notification" in window && Notification.permission === "granted") {
    syncBackgroundPushSubscription(false);
  }
}

function restoreMyTicketFromStorage() {
  const params = new URLSearchParams(window.location.search);
  const qrCode = params.get("q");
  const qrType = params.get("t");
  const qrOrder = Number(params.get("n"));
  const qrDate = params.get("d");

  if (qrCode && qrType && QUEUE_TYPES[qrType] && Number.isInteger(qrOrder) && qrOrder > 0) {
    window.history.replaceState({}, document.title, getPageUrl("index.html"));
    if (qrDate && qrDate !== citizenState.todayKey) {
      showToast("บัตรคิวนี้เป็นรายการของวันก่อนหน้า กรุณาลงทะเบียนรับคิวใหม่สำหรับวันนี้");
    } else {
      const restoredFromQr = {
        queue_code: qrCode,
        queue_type: qrType,
        order_number: qrOrder,
        session_label: QUEUE_TYPES[qrType].sessionLabel
      };
      citizenState.myTicket = restoredFromQr;
      try {
        localStorage.setItem(`dsd_ticket_${citizenState.todayKey}`, JSON.stringify(restoredFromQr));
      } catch {}
      return;
    }
  }

  let raw = null;
  try {
    raw = localStorage.getItem(`dsd_ticket_${citizenState.todayKey}`);
  } catch {}
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && QUEUE_TYPES[parsed.queue_type]) {
      citizenState.myTicket = parsed;
    } else {
      localStorage.removeItem(`dsd_ticket_${citizenState.todayKey}`);
    }
  } catch {
    try {
      localStorage.removeItem(`dsd_ticket_${citizenState.todayKey}`);
    } catch {}
  }
}

/* ============================================================================
 * EVENT LISTENERS & BOOTSTRAP
 * ========================================================================== */

function bindCitizenEvents() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    citizenState.deferredInstallPrompt = event;
    updatePwaTipBannerUI();
  });

  window.addEventListener("appinstalled", () => {
    citizenState.deferredInstallPrompt = null;
    updatePwaTipBannerUI();
    showToast("ติดตั้งแอปไว้บนหน้าจอหลักเรียบร้อยแล้ว");
  });

  document.getElementById("btn-install-pwa")?.addEventListener("click", async () => {
    const promptEvent = citizenState.deferredInstallPrompt;
    if (!promptEvent) return;
    promptEvent.prompt();
    await promptEvent.userChoice;
    citizenState.deferredInstallPrompt = null;
    updatePwaTipBannerUI();
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeAllModals();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAllModals();
  });

  ["input-phone", "lookup-phone-input"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", (event) => {
      event.target.value = sanitizePhoneDigits(event.target.value);
    });
  });

  document.getElementById("btn-test-voice").addEventListener("click", () => {
    unlockDeviceAlerts({
      playTestTone: true,
      speakMessage: "สวัสดีค่ะ ระบบแจ้งเตือนคิว สำนักงานพัฒนาฝีมือแรงงานลำพูน พร้อมให้บริการแล้วค่ะ",
      onStateChange: updateCitizenAlertButtonUI
    });
  });

  document.getElementById("service-selector").addEventListener("click", (event) => {
    const card = event.target.closest(".service-option[data-queue-type]");
    if (!card) return;
    citizenState.selectedBookingType = card.dataset.queueType;
    renderServiceSelector();
  });

  document.getElementById("citizen-booking-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (citizenState.isSubmittingBooking) return;

    unlockDeviceAlerts({
      playTestTone: false,
      onStateChange: updateCitizenAlertButtonUI
    });

    const payload = {
      firstName: document.getElementById("input-first-name").value,
      lastName: document.getElementById("input-last-name").value,
      phone: document.getElementById("input-phone").value
    };

    const validationError = validateBookingPayload(payload);
    if (validationError) return showToast(validationError);

    citizenState.isSubmittingBooking = true;
    updateSubmitButtonState();

    try {
      const booking = await reserveQueueSlot(
        citizenState.todayKey,
        citizenState.selectedBookingType,
        payload,
        false
      );
      saveMyTicketLocally(booking, { scrollToTicket: true });
      event.target.reset();
      showToast(`ลงทะเบียนสำเร็จ ท่านได้รับหมายเลขคิว ${booking.queue_code}`);
    } catch (error) {
      if (error?.code === "ALREADY_BOOKED" && error.existingTicket) {
        saveMyTicketLocally(error.existingTicket, { scrollToTicket: true });
        event.target.reset();
        showToast(error.message);
      } else {
        showToast(error.message || "ไม่สามารถลงทะเบียนรับคิวได้ กรุณาลองใหม่อีกครั้ง");
      }
    } finally {
      citizenState.isSubmittingBooking = false;
      updateSubmitButtonState();
    }
  });

  document.getElementById("btn-enable-audio").addEventListener("click", async () => {
    const permissionPromise =
      "Notification" in window && Notification.permission === "default"
        ? Notification.requestPermission().catch(() => "denied")
        : Promise.resolve("Notification" in window ? Notification.permission : "denied");

    const audioPromise = unlockDeviceAlerts({
      playTestTone: true,
      requestOsBanner: false,
      speakMessage: "เปิดแจ้งเตือนเสียงและระบบสั่นเรียบร้อยแล้วค่ะ ระบบจะแจ้งเตือนทันทีเมื่อใกล้ถึงคิวของท่าน",
      onStateChange: updateCitizenAlertButtonUI
    });

    await Promise.all([permissionPromise, audioPromise]);
    await syncBackgroundPushSubscription(true);
  });

  document.getElementById("btn-save-ticket-image").addEventListener("click", () => {
    saveTicketAsImage(citizenState.myTicket, citizenState.todayKey);
  });

  document.getElementById("btn-turn-alert-replay").addEventListener("click", () => {
    triggerDeviceVibration([300, 120, 300]);
    announceWithThaiFemaleVoice(
      citizenState.lastTurnSpeechText || "ถึงคิวของท่านแล้วค่ะ เชิญเข้ารับบริการค่ะ",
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
        await unregisterTicketBackgroundPush(citizenState.myTicket, citizenState.todayKey);
        try {
          localStorage.removeItem(`dsd_ticket_${citizenState.todayKey}`);
        } catch {}
        citizenState.myTicket = null;
        resetRenderedTicketQrCache();
        citizenState.lastNotifiedSignature = "";
        renderCitizenTicket();
      }
    );
  });

  document.getElementById("btn-open-lookup").addEventListener("click", () => {
    document.getElementById("lookup-phone-input").value = "";
    document.getElementById("lookup-modal").classList.remove("hidden");
    document.getElementById("lookup-phone-input").focus();
  });
  document.getElementById("btn-close-lookup").addEventListener("click", closeAllModals);

  document.getElementById("btn-confirm-lookup").addEventListener("click", async () => {
    unlockDeviceAlerts({
      playTestTone: false,
      onStateChange: updateCitizenAlertButtonUI
    });
    const phone = sanitizePhoneDigits(document.getElementById("lookup-phone-input").value);
    if (!/^0\d{9}$/.test(phone)) return showToast("กรุณากรอกเบอร์โทร 10 หลักให้ถูกต้อง");

    const btn = document.getElementById("btn-confirm-lookup");
    btn.disabled = true;
    btn.textContent = "กำลังค้นหา...";
    try {
      const found = await findTicketByPhone(citizenState.todayKey, phone);
      if (!found) return showToast("ไม่พบข้อมูลการจองคิวของเบอร์นี้ในวันนี้");
      saveMyTicketLocally(found, { scrollToTicket: true });
      closeAllModals();
      showToast(`กู้คืนบัตรคิว ${found.queue_code} สำเร็จ`);
    } catch {
      showToast("ไม่สามารถค้นหาคิวได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      btn.disabled = false;
      btn.textContent = "ค้นหาคิว";
    }
  });

  document.getElementById("btn-confirm-modal-ok").addEventListener("click", async () => {
    const callback = citizenState.pendingConfirmCallback;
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
}

function updateHeaderDateTime() {
  document.getElementById("header-date-label").textContent = formatThaiDateShort();
  document.getElementById("header-live-clock").textContent = formatThaiClockNow(false);
}

function bootstrapCitizenApp() {
  if (new URLSearchParams(window.location.search).get("tv") === "1") {
    window.location.replace("./tv.html");
    return;
  }

  preloadThaiFemaleVoice();

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && isAudioUnlocked() && citizenState.myTicket) {
      requestScreenWakeLock();
    }
  });

  updateHeaderDateTime();
  restoreMyTicketFromStorage();
  renderLiveBoard();
  renderCitizenTicket();
  bindCitizenEvents();

  if (citizenState.myTicket && "Notification" in window && Notification.permission === "granted") {
    syncBackgroundPushSubscription(false);
  }

  subscribePublicBoard(citizenState.todayKey, (board) => {
    citizenState.publicBoard = board;
    renderLiveBoard();
    renderCitizenTicket();
  });

  setInterval(() => {
    if (getTodayDateKey() !== citizenState.todayKey) {
      window.location.reload();
      return;
    }
    updateHeaderDateTime();
    if (citizenState.myTicket) renderCitizenTicket();
  }, CLOCK_REFRESH_INTERVAL_MS);
}

bootstrapCitizenApp();
