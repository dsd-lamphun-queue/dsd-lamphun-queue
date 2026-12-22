/* ============================================================================
 * CITIZEN PAGE CONTROLLER (index.html)
 * 2-STEP BOOKING WIZARD + 2-TAB NAV + COLLAPSIBLE LIVE BOARD + BOOKING GATE + PUSH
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
  isOnlineBookingOpen,
  getBookingCloseMeta,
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
  findTicketsByPhone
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

const SERVICE_ICONS = {
  general: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`,
  interview_morning: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v8"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="m8 6 4-4 4 4"/><path d="M16 18a4 4 0 0 0-8 0"/></svg>`,
  interview_afternoon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 10V2"/><path d="m4.93 10.93 1.41 1.41"/><path d="M2 18h2"/><path d="M20 18h2"/><path d="m19.07 10.93-1.41 1.41"/><path d="M22 22H2"/><path d="m16 6-4 4-4-4"/><path d="M16 18a4 4 0 0 0-8 0"/></svg>`,
  skill_test: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/></svg>`,
  license_cert: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="10" cy="14" r="2"/><path d="m10 16-1 4 1-.5 1 .5-1-4"/></svg>`,
  training: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
  sdpa_act: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>`,
  other: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>`
};

function getServiceIconSvg(queueTypeKey) {
  return SERVICE_ICONS[queueTypeKey] || SERVICE_ICONS.other;
}

const citizenState = {
  todayKey: getTodayDateKey(),
  selectedBookingType: DEFAULT_QUEUE_TYPE_KEY,
  bookingStep: 1, // 1 = เลือกประเภทบริการ | 2 = กรอกข้อมูลผู้รับบริการ
  hasPickedService: false,
  publicBoard: createEmptyPublicBoard(),
  hasLoadedBoard: false,
  activeView: "booking", // "booking" | "ticket"
  isLiveBoardOpen: false,
  myTicket: null,
  myTickets: [],
  isSubmittingBooking: false,
  pendingConfirmCallback: null,
  lastNotifiedSignature: "",
  lastTurnSpeechText: "",
  deferredInstallPrompt: null
};

/* ============================================================================
 * 2-STEP BOOKING WIZARD HELPERS
 * ========================================================================== */

function renderSelectedServiceSummary() {
  const summaryEl = document.getElementById("selected-service-summary");
  const iconEl = document.getElementById("selected-service-icon");
  const nameEl = document.getElementById("selected-service-name");
  const metaEl = document.getElementById("selected-service-meta");
  if (!summaryEl || !nameEl || !metaEl) return;

  const type = QUEUE_TYPES[citizenState.selectedBookingType];
  if (!type) return;

  const board = citizenState.publicBoard;
  const issuedCount = board.counters?.[type.key] ?? 0;
  const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));
  const quotaUsed = board.counters?.[type.quotaKey] ?? 0;
  const isFull = quotaUsed >= type.maxDailyQuota;

  summaryEl.classList.toggle("is-gold", Boolean(type.isGoldTheme) && !isFull);
  summaryEl.classList.toggle("is-full", isFull);

  if (iconEl) iconEl.innerHTML = getServiceIconSvg(type.key);
  nameEl.textContent = type.label || type.shortLabel;
  metaEl.innerHTML = `
    <span>${escapeHtml(type.quotaLabel || "โควตา")} ${quotaUsed}/${type.maxDailyQuota}</span>
    <span class="service-wait-chip ${waitingNow > 0 ? "has-wait" : ""}">รอ ${waitingNow} คิว</span>
    <span class="status-chip ${isFull ? "chip-full" : "chip-open"}">${isFull ? "เต็มแล้ว" : "ว่าง"}</span>
  `;
}

function renderBookingStepUI() {
  const step1Pane = document.getElementById("booking-step-1");
  const step2Pane = document.getElementById("booking-step-2");
  const pill1 = document.getElementById("wizard-step-pill-1");
  const pill2 = document.getElementById("wizard-step-pill-2");

  const isStep2 = citizenState.bookingStep === 2;

  step1Pane?.classList.toggle("hidden", isStep2);
  step2Pane?.classList.toggle("hidden", !isStep2);

  if (pill1) {
    pill1.classList.toggle("is-active", !isStep2);
    pill1.classList.toggle("is-done", isStep2);
    pill1.setAttribute("aria-current", !isStep2 ? "step" : "false");
  }
  if (pill2) {
    pill2.classList.toggle("is-active", isStep2);
    pill2.setAttribute("aria-current", isStep2 ? "step" : "false");
  }

  renderSelectedServiceSummary();
  updateSubmitButtonState();
}

function setBookingStep(step, shouldScroll = false) {
  citizenState.bookingStep = step === 2 ? 2 : 1;
  renderBookingStepUI();
  if (shouldScroll) {
    const formCard = document.getElementById("booking-form-card");
    if (formCard) {
      formCard.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}

function resetBookingWizardToStep1() {
  citizenState.bookingStep = 1;
  citizenState.hasPickedService = false;
  renderServiceSelector();
  renderBookingStepUI();
}

/* ============================================================================
 * NAVIGATION & COLLAPSIBLE LIVE BOARD HELPERS
 * ========================================================================== */

function renderNavigationTabs() {
  const buttons = document.querySelectorAll("#citizen-nav-switcher .nav-pill-btn[data-nav-view]");
  buttons.forEach((btn) => {
    const isActive = btn.dataset.navView === citizenState.activeView;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-current", isActive ? "page" : "false");
  });

  const countBadge = document.getElementById("nav-ticket-count-badge");
  if (countBadge) {
    const count = citizenState.myTickets.length;
    countBadge.textContent = String(count);
    countBadge.classList.toggle("hidden", count === 0);
  }
}

function switchActiveView(viewName, shouldScroll = true) {
  if (viewName !== "booking" && viewName !== "ticket") return;
  citizenState.activeView = viewName;
  renderNavigationTabs();
  renderCitizenTicket();
  if (shouldScroll) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

function setLiveBoardOpen(isOpen) {
  citizenState.isLiveBoardOpen = Boolean(isOpen);
  const panel = document.getElementById("live-board-panel");
  const toggleBtn = document.getElementById("btn-toggle-live-board");
  const labelEl = document.getElementById("live-board-btn-label");
  const chevronEl = document.getElementById("live-board-chevron");

  if (panel) panel.classList.toggle("hidden", !citizenState.isLiveBoardOpen);
  if (toggleBtn) toggleBtn.setAttribute("aria-expanded", String(citizenState.isLiveBoardOpen));
  if (labelEl) labelEl.textContent = citizenState.isLiveBoardOpen ? "ซ่อนสถานะคิวสด" : "ดูสถานะคิวสด";
  if (chevronEl) chevronEl.classList.toggle("is-open", citizenState.isLiveBoardOpen);
}

/* ============================================================================
 * TICKET LIFECYCLE HELPERS (ตรวจจับคิวที่เสร็จสิ้นหรือถูกรีเซ็ต)
 * ========================================================================== */

function getBoardResetEpochForType(board, queueType) {
  return Math.max(
    Number(board?.reset_at?.[queueType] || 0),
    Number(board?.reset_all_at || 0)
  );
}

function getTicketInactiveReason(ticket, board) {
  if (!ticket || !QUEUE_TYPES[ticket.queue_type]) return "reset";

  const issuedCount = Number(board?.counters?.[ticket.queue_type] ?? 0);
  const ticketOrder = Number(ticket.order_number || 0);
  const boardResetEpoch = getBoardResetEpochForType(board, ticket.queue_type);
  const ticketResetEpoch = Number(ticket.board_reset_epoch || 0);

  if (ticketOrder > issuedCount) return "reset";
  if (boardResetEpoch > 0 && boardResetEpoch > ticketResetEpoch) return "reset";

  const isCompletedOnBoard = Boolean(
    board?.completed_orders?.[ticket.queue_type]?.[ticketOrder]
  );
  const metrics = calculateQueueWaitMetrics(ticket, board);

  if (isCompletedOnBoard || metrics.stage === "completed") return "completed";
  return null;
}

function pruneInactiveTicketsFromBoard(board) {
  if (!citizenState.hasLoadedBoard || citizenState.myTickets.length === 0) return;

  const remaining = [];
  const completedRemoved = [];
  const resetRemoved = [];

  citizenState.myTickets.forEach((ticket) => {
    const reason = getTicketInactiveReason(ticket, board);
    if (reason === "completed") {
      completedRemoved.push(ticket);
    } else if (reason === "reset") {
      resetRemoved.push(ticket);
    } else {
      remaining.push(ticket);
    }
  });

  const allRemoved = [...completedRemoved, ...resetRemoved];
  if (allRemoved.length === 0) return;

  allRemoved.forEach((removed) => {
    unregisterTicketBackgroundPush(removed, citizenState.todayKey).catch(() => {});
    try {
      sessionStorage.removeItem(
        `dsd_last_alert_${citizenState.todayKey}_${removed.queue_code}`
      );
    } catch {}
  });

  const activeWasRemoved =
    citizenState.myTicket &&
    allRemoved.some(
      (r) =>
        r.queue_type === citizenState.myTicket.queue_type &&
        r.queue_code === citizenState.myTicket.queue_code
    );

  citizenState.myTickets = remaining;

  if (activeWasRemoved) {
    stopRepeatingTurnAlert();
    document.getElementById("turn-alert-modal")?.classList.add("hidden");
    citizenState.myTicket = remaining[0] || null;
    citizenState.lastNotifiedSignature = "";
    resetRenderedTicketQrCache();
    if (remaining.length === 0) {
      citizenState.activeView = "booking";
      resetBookingWizardToStep1();
    }
  } else if (!citizenState.myTicket && remaining.length > 0) {
    citizenState.myTicket = remaining[0];
  }

  persistTicketsToStorage();
  renderNavigationTabs();

  if (completedRemoved.length > 0) {
    const codes = completedRemoved.map((t) => t.queue_code).join(", ");
    showToast(`คิว ${codes} เสร็จสิ้นการรับบริการเรียบร้อยแล้ว ขอบคุณที่ใช้บริการ`);
  } else if (resetRemoved.length > 0) {
    const codes = resetRemoved.map((t) => t.queue_code).join(", ");
    showToast(`ระบบล้างคิวเดิม (${codes}) เรียบร้อยแล้ว สามารถลงทะเบียนรับคิวใหม่ได้`);
  }
}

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

function openLookupModal() {
  const inputEl = document.getElementById("lookup-phone-input");
  if (inputEl) inputEl.value = "";
  document.getElementById("lookup-modal")?.classList.remove("hidden");
  inputEl?.focus();
}

function updateCitizenAlertButtonUI() {
  const btn = document.getElementById("btn-enable-audio");
  if (!btn) return;

  const pushReady = isPushRegisteredForTicket(citizenState.myTicket, citizenState.todayKey);
  if (pushReady) {
    btn.className = "btn btn-success btn-full";
    btn.innerHTML = `${SVG_ICONS.bellActive}<span>เปิดแจ้งเตือนล็อกหน้าจอ + เสียงแล้ว</span>`;
  } else if (isAudioUnlocked()) {
    btn.className = "btn btn-success btn-full";
    btn.innerHTML = `${SVG_ICONS.bellActive}<span>เปิดเสียงและสั่นแล้ว (แตะเปิดแจ้งเตือนล็อกจอ)</span>`;
  } else {
    btn.className = "btn btn-gold btn-full";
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

async function syncBackgroundPushSubscription(showFeedbackToast = false, targetTickets = null) {
  const list =
    Array.isArray(targetTickets) && targetTickets.length > 0
      ? targetTickets
      : citizenState.myTickets.length > 0
        ? citizenState.myTickets
        : citizenState.myTicket
          ? [citizenState.myTicket]
          : [];

  if (list.length === 0) return;

  let lastResult = { status: "skipped" };
  for (const ticket of list) {
    lastResult = await registerTicketForBackgroundPush(ticket, citizenState.todayKey);
    if (lastResult.status !== "subscribed") break;
  }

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
    error: `ลงทะเบียนแจ้งเตือนล็อกจอไม่สำเร็จ: ${lastResult.message || "ไม่ทราบสาเหตุ"}`
  };

  if (feedbackMessages[lastResult.status]) {
    showToast(feedbackMessages[lastResult.status]);
  }
}

/* ============================================================================
 * MULTI-TICKET SWITCHER & AUTO-FOCUS WHEN CALLED
 * ========================================================================== */

function renderMultiTicketControls() {
  const switcher = document.getElementById("my-tickets-switcher");
  if (!switcher) return;

  if (citizenState.myTickets.length > 1) {
    switcher.classList.remove("hidden");
    switcher.innerHTML = citizenState.myTickets
      .map((t) => {
        const typeCfg = QUEUE_TYPES[t.queue_type];
        const isCurrent =
          citizenState.myTicket &&
          citizenState.myTicket.queue_type === t.queue_type &&
          citizenState.myTicket.queue_code === t.queue_code;
        return `
          <button
            type="button"
            class="btn btn-xs ${isCurrent ? "btn-primary" : "btn-outline"}"
            data-switch-queue-type="${escapeHtml(t.queue_type)}"
          >
            <span>${escapeHtml(t.queue_code)} • ${escapeHtml(typeCfg?.shortLabel || t.queue_type)}</span>
          </button>
        `;
      })
      .join("");
  } else {
    switcher.classList.add("hidden");
    switcher.innerHTML = "";
  }
}

function focusAnyNewlyCalledTicket() {
  if (citizenState.myTickets.length === 0) return;

  for (const ticket of citizenState.myTickets) {
    if (!QUEUE_TYPES[ticket.queue_type]) continue;
    const metrics = calculateQueueWaitMetrics(ticket, citizenState.publicBoard);
    if (metrics.stage !== "serving") continue;

    const lastCallAt = Number(citizenState.publicBoard.last_call_at?.[ticket.queue_type] || 0);
    const signature = `${ticket.queue_code}_serving_${lastCallAt}`;
    const sessionKey = `dsd_last_alert_${citizenState.todayKey}_${ticket.queue_code}`;
    let storedSignature = "";
    try {
      storedSignature = sessionStorage.getItem(sessionKey) || "";
    } catch {}

    if (storedSignature !== signature) {
      citizenState.myTicket = ticket;
      citizenState.activeView = "ticket";
      resetRenderedTicketQrCache();
      try {
        localStorage.setItem(`dsd_ticket_${citizenState.todayKey}`, JSON.stringify(ticket));
      } catch {}
      renderNavigationTabs();
      break;
    }
  }
}

/* ============================================================================
 * RENDER FUNCTIONS (ดึงข้อมูลทั้งหมดจาก QUEUE_TYPES ใน config.js)
 * ========================================================================== */

function renderLiveBoard() {
  const board = citizenState.publicBoard;
  const container = document.getElementById("live-board-container");
  const typesList = Object.values(QUEUE_TYPES);
  let totalWaitingAll = 0;

  if (container) {
    container.innerHTML = typesList
      .map((type) => {
        const servingCode = board.serving_code?.[type.key] ?? "-";
        const issuedCount = board.counters?.[type.key] ?? 0;
        const quotaUsed = board.counters?.[type.quotaKey] ?? 0;
        const quotaPercent = Math.min(100, Math.round((quotaUsed / type.maxDailyQuota) * 100));
        const isFull = quotaUsed >= type.maxDailyQuota;
        const avgMinutes = board.avg_wait_minutes?.[type.key] ?? type.defaultAvgMinutes;
        const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));
        totalWaitingAll += waitingNow;
        const estimatedNewWait = (waitingNow + 1) * avgMinutes;

        return `
          <div class="live-box ${type.isGoldTheme ? "gold-accent" : ""}">
            <div>
              <div class="live-box-top">
                <div class="live-label-wrap">
                  <span class="live-label-icon" aria-hidden="true">${getServiceIconSvg(type.key)}</span>
                  <div class="live-label" title="${escapeHtml(type.label)}">${escapeHtml(type.shortLabel)}</div>
                </div>
                <span class="live-now-tag ${servingCode === "-" ? "is-idle" : ""}">${servingCode === "-" ? "รอเรียก" : "กำลังเรียก"}</span>
              </div>
              <div class="live-code tabular-nums">${escapeHtml(servingCode)}</div>
              <div class="quota-progress-track">
                <div class="quota-progress-fill ${isFull ? "is-full" : ""}" style="width: ${quotaPercent}%"></div>
              </div>
            </div>
            <div>
              <div class="live-meta-row tabular-nums">
                <span>รอรับบริการ <strong>${waitingNow}</strong> คิว</span>
                <span>${escapeHtml(type.quotaLabel || "โควตา")} <strong>${quotaUsed}/${type.maxDailyQuota}</strong></span>
              </div>
              <div class="wait-badge tabular-nums">
                ${SVG_ICONS.clock}
                <span>เฉลี่ย ${avgMinutes} นาที/คิว • จองตอนนี้รอ ~${estimatedNewWait} น.</span>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  const totalWaitingBadge = document.getElementById("live-total-waiting-badge");
  if (totalWaitingBadge) {
    totalWaitingBadge.textContent = `รอ ${totalWaitingAll}`;
    totalWaitingBadge.classList.toggle("has-waiting", totalWaitingAll > 0);
  }

  renderServiceSelector();
  renderSelectedServiceSummary();
  renderOnlineBookingAvailability();
}

function renderServiceSelector() {
  const container = document.getElementById("service-selector");
  if (!container) return;

  const board = citizenState.publicBoard;

  container.innerHTML = Object.values(QUEUE_TYPES)
    .map((type) => {
      const issuedCount = board.counters?.[type.key] ?? 0;
      const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));
      const quotaUsed = board.counters?.[type.quotaKey] ?? 0;
      const isFull = quotaUsed >= type.maxDailyQuota;
      const isActive =
        citizenState.hasPickedService && citizenState.selectedBookingType === type.key;

      let cornerBadgeHtml = "";
      if (isActive && !isFull) {
        cornerBadgeHtml = `
          <span class="service-check-badge" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          </span>
        `;
      } else if (!isFull) {
        cornerBadgeHtml = `
          <span class="service-go-badge" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </span>
        `;
      }

      return `
        <div
          class="service-option ${isActive ? "active" : ""} ${isFull ? "is-full" : ""} ${type.isGoldTheme ? "is-gold" : ""}"
          data-queue-type="${escapeHtml(type.key)}"
          role="button"
          tabindex="${isFull ? "-1" : "0"}"
          aria-disabled="${isFull ? "true" : "false"}"
        >
          <div class="service-icon-box" aria-hidden="true">${getServiceIconSvg(type.key)}</div>
          <div class="service-content">
            <div class="service-name">${escapeHtml(type.label || type.shortLabel)}</div>
            <div class="service-desc">${escapeHtml(type.description)}</div>
            <div class="service-quota-row">
              <div class="service-meta-left tabular-nums">
                <span>${escapeHtml(type.quotaLabel || "โควตา")} ${quotaUsed}/${type.maxDailyQuota}</span>
                <span class="service-wait-chip ${waitingNow > 0 ? "has-wait" : ""}">รอ ${waitingNow} คิว</span>
              </div>
              <span class="status-chip ${isFull ? "chip-full" : "chip-open"}">${isFull ? "เต็มแล้ว" : "ว่าง"}</span>
            </div>
          </div>
          ${cornerBadgeHtml}
        </div>
      `;
    })
    .join("");

  updateSubmitButtonState();
}

function renderOnlineBookingAvailability() {
  const closedBanner = document.getElementById("booking-closed-banner");
  const bookingFormCard = document.getElementById("booking-form-card");
  const heroBadge = document.getElementById("hero-booking-status-badge");
  const heroBadgeText = document.getElementById("hero-booking-status-text");

  if (!citizenState.hasLoadedBoard) {
    closedBanner?.classList.add("hidden");
    return;
  }

  const isOpen = isOnlineBookingOpen(citizenState.publicBoard);
  const closeMeta = getBookingCloseMeta(citizenState.publicBoard);

  closedBanner?.classList.toggle("hidden", isOpen);
  bookingFormCard?.classList.toggle("hidden", !isOpen);

  if (heroBadge) heroBadge.classList.toggle("is-closed", !isOpen);
  if (heroBadgeText) {
    heroBadgeText.textContent = isOpen
      ? "เปิดลงทะเบียนคิวออนไลน์ • สำนักงานพัฒนาฝีมือแรงงานลำพูน"
      : `${closeMeta.badge} • สำนักงานพัฒนาฝีมือแรงงานลำพูน`;
  }

  if (!isOpen) {
    const badgeEl = document.getElementById("booking-closed-badge");
    const titleEl = document.getElementById("booking-closed-title");
    const descEl = document.getElementById("booking-closed-desc");
    if (badgeEl) badgeEl.textContent = closeMeta.badge;
    if (titleEl) titleEl.textContent = closeMeta.title;
    if (descEl) descEl.textContent = closeMeta.description;
  }
}

function updateSubmitButtonState() {
  const submitBtn = document.getElementById("btn-submit-booking");
  if (!submitBtn) return;
  if (!citizenState.hasLoadedBoard) {
    submitBtn.disabled = true;
    submitBtn.textContent = "กำลังตรวจสอบสถานะระบบ...";
    return;
  }
  if (!isOnlineBookingOpen(citizenState.publicBoard)) {
    submitBtn.disabled = true;
    submitBtn.textContent = "ขณะนี้ปิดรับลงทะเบียนคิวออนไลน์";
    return;
  }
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
  const bookingSection = document.getElementById("booking-section");
  const ticketCard = document.getElementById("my-ticket-card");
  const emptyTicketCard = document.getElementById("no-ticket-empty-state");

  const hasValidTicket = Boolean(
    citizenState.myTicket && QUEUE_TYPES[citizenState.myTicket.queue_type]
  );

  const showBooking = citizenState.activeView === "booking";
  const showTicket = citizenState.activeView === "ticket" && hasValidTicket;
  const showEmpty = citizenState.activeView === "ticket" && !hasValidTicket;

  bookingSection?.classList.toggle("hidden", !showBooking);
  ticketCard?.classList.toggle("hidden", !showTicket);
  emptyTicketCard?.classList.toggle("hidden", !showEmpty);

  renderNavigationTabs();

  if (!hasValidTicket) {
    ticketCard?.classList.remove("ticket-alert-pulse");
    stopRepeatingTurnAlert();
    return;
  }

  renderMultiTicketControls();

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
  const stepBooked = document.getElementById("step-booked");
  const stepNear = document.getElementById("step-near");
  const stepServing = document.getElementById("step-serving");
  if (!stepBooked || !stepNear || !stepServing) return;

  stepBooked.className = "progress-step done";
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
  const statusPill = document.getElementById("ticket-status-pill");
  const waitBox = document.getElementById("ticket-wait-box");
  const headlineEl = document.getElementById("ticket-status-headline");
  const waitTimePill = document.getElementById("ticket-wait-time-pill");
  const detailEl = document.getElementById("ticket-wait-detail");
  const rateBadgeEl = document.getElementById("ticket-rate-badge");

  waitBox.className = "wait-status-box";
  if (statusPill) statusPill.className = "ticket-status-pill";
  ticketCard.classList.toggle("ticket-alert-pulse", metrics.stage === "serving");
  rateBadgeEl.textContent = `~${metrics.avgMinutes} นาที / คิว`;

  const lastCallAt = Number(citizenState.publicBoard.last_call_at?.[ticket.queue_type] || 0);

  const stageRenderer = {
    serving: () => {
      waitBox.classList.add("is-serving");
      if (statusPill) {
        statusPill.classList.add("is-serving");
        statusPill.textContent = "ถึงคิวแล้ว";
      }
      if (waitTimePill) waitTimePill.textContent = "เชิญรับบริการ";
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
      if (statusPill) statusPill.textContent = "ใกล้ถึงคิว";
      if (waitTimePill) waitTimePill.textContent = `~${metrics.waitMinutes} นาที`;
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
      if (statusPill) {
        statusPill.classList.add("is-completed");
        statusPill.textContent = "เสร็จสิ้น";
      }
      if (waitTimePill) waitTimePill.textContent = "เสร็จสิ้น";
      headlineEl.textContent = "เสร็จสิ้นการรับบริการเรียบร้อยแล้ว";
      detailEl.textContent = "ขอบคุณที่ใช้บริการสำนักงานพัฒนาฝีมือแรงงานลำพูน";
    },
    passed: () => {
      stopRepeatingTurnAlert();
      waitBox.classList.add("is-passed");
      if (statusPill) {
        statusPill.classList.add("is-passed");
        statusPill.textContent = "เลยลำดับคิว";
      }
      if (waitTimePill) waitTimePill.textContent = "เลยคิวแล้ว";
      headlineEl.textContent = "เลยลำดับคิวของท่านแล้ว";
      detailEl.textContent = "หากยังไม่ได้รับบริการ กรุณาติดต่อเจ้าหน้าที่ประชาสัมพันธ์เพื่อตรวจสอบคิว";
    },
    waiting: () => {
      stopRepeatingTurnAlert();
      if (statusPill) statusPill.textContent = "กำลังรอเรียก";
      if (waitTimePill) waitTimePill.textContent = `~${metrics.waitMinutes} นาที`;
      headlineEl.textContent =
        metrics.peopleAhead === 0
          ? "ท่านเป็นคิวถัดไป"
          : `เหลืออีก ${metrics.peopleAhead} คิวก่อนถึงท่าน`;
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

function persistTicketsToStorage() {
  try {
    if (citizenState.myTickets.length > 0) {
      localStorage.setItem(
        `dsd_tickets_${citizenState.todayKey}`,
        JSON.stringify(citizenState.myTickets)
      );
    } else {
      localStorage.removeItem(`dsd_tickets_${citizenState.todayKey}`);
    }

    if (citizenState.myTicket) {
      localStorage.setItem(
        `dsd_ticket_${citizenState.todayKey}`,
        JSON.stringify(citizenState.myTicket)
      );
    } else {
      localStorage.removeItem(`dsd_ticket_${citizenState.todayKey}`);
    }
  } catch {}
}

function stampTicketWithBoardEpoch(ticket) {
  return {
    ...ticket,
    board_reset_epoch: getBoardResetEpochForType(citizenState.publicBoard, ticket.queue_type)
  };
}

function upsertTicketsLocally(ticketsInput, activeTicket = null, { scrollToTicket = false } = {}) {
  const incomingList = (Array.isArray(ticketsInput) ? ticketsInput : [ticketsInput])
    .filter((t) => t && QUEUE_TYPES[t.queue_type])
    .map((t) => stampTicketWithBoardEpoch(t));

  if (incomingList.length === 0) return;

  const byType = new Map();
  citizenState.myTickets.forEach((t) => {
    if (t && QUEUE_TYPES[t.queue_type]) byType.set(t.queue_type, t);
  });
  incomingList.forEach((t) => {
    byType.set(t.queue_type, t);
  });

  citizenState.myTickets = Array.from(byType.values());
  const chosenActive =
    activeTicket && QUEUE_TYPES[activeTicket.queue_type]
      ? byType.get(activeTicket.queue_type)
      : incomingList[incomingList.length - 1];
  citizenState.myTicket = chosenActive || citizenState.myTickets[0] || null;
  citizenState.lastNotifiedSignature = "";

  if (citizenState.myTicket) {
    try {
      sessionStorage.removeItem(
        `dsd_last_alert_${citizenState.todayKey}_${citizenState.myTicket.queue_code}`
      );
    } catch {}
  }

  resetRenderedTicketQrCache();
  persistTicketsToStorage();
  setLiveBoardOpen(false);
  switchActiveView("ticket", scrollToTicket);

  if ("Notification" in window && Notification.permission === "granted") {
    syncBackgroundPushSubscription(false, incomingList);
  }
}

function restoreMyTicketFromStorage() {
  const byType = new Map();

  try {
    const rawList = localStorage.getItem(`dsd_tickets_${citizenState.todayKey}`);
    if (rawList) {
      const parsedList = JSON.parse(rawList);
      if (Array.isArray(parsedList)) {
        parsedList.forEach((t) => {
          if (t && QUEUE_TYPES[t.queue_type]) byType.set(t.queue_type, t);
        });
      }
    }
  } catch {}

  let activeTicket = null;
  try {
    const rawSingle = localStorage.getItem(`dsd_ticket_${citizenState.todayKey}`);
    if (rawSingle) {
      const parsedSingle = JSON.parse(rawSingle);
      if (parsedSingle && QUEUE_TYPES[parsedSingle.queue_type]) {
        byType.set(parsedSingle.queue_type, parsedSingle);
        activeTicket = parsedSingle;
      }
    }
  } catch {}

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
      byType.set(restoredFromQr.queue_type, restoredFromQr);
      activeTicket = restoredFromQr;
    }
  }

  citizenState.myTickets = Array.from(byType.values());
  citizenState.myTicket = activeTicket || citizenState.myTickets[0] || null;
  citizenState.activeView = citizenState.myTicket ? "ticket" : "booking";
  persistTicketsToStorage();
}

/* ============================================================================
 * EVENT LISTENERS & BOOTSTRAP
 * ========================================================================== */

function handleSelectServiceCard(queueType) {
  if (!QUEUE_TYPES[queueType]) return;
  if (isQuotaFullForType(queueType, citizenState.publicBoard)) {
    showToast("โควตาบริการประเภทนี้เต็มแล้วสำหรับวันนี้ กรุณาเลือกบริการอื่น");
    return;
  }
  citizenState.selectedBookingType = queueType;
  citizenState.hasPickedService = true;
  renderServiceSelector();
  setBookingStep(2, true);
}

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

  // แท็บสลับ 2 หน้า (จองคิว / บัตรคิวของฉัน)
  document.getElementById("citizen-nav-switcher")?.addEventListener("click", (event) => {
    const navBtn = event.target.closest(".nav-pill-btn[data-nav-view]");
    if (!navBtn) return;
    switchActiveView(navBtn.dataset.navView, true);
  });

  // ปุ่มกาง/พับ กระดานสถานะคิวสด
  document.getElementById("btn-toggle-live-board")?.addEventListener("click", () => {
    setLiveBoardOpen(!citizenState.isLiveBoardOpen);
  });
  document.getElementById("btn-close-live-board")?.addEventListener("click", () => {
    setLiveBoardOpen(false);
  });

  // ปุ่มในหน้า Empty State และกล่องแจ้งปิดระบบ
  document.getElementById("btn-empty-go-booking")?.addEventListener("click", () => {
    resetBookingWizardToStep1();
    switchActiveView("booking", true);
  });
  document.getElementById("btn-empty-open-lookup")?.addEventListener("click", openLookupModal);
  document.getElementById("btn-closed-open-lookup")?.addEventListener("click", openLookupModal);

  // ปุ่มย้อนกลับจากขั้นตอนที่ 2 -> ขั้นตอนที่ 1 (เลือกบริการใหม่)
  document.getElementById("btn-back-to-step-1")?.addEventListener("click", () => {
    setBookingStep(1, true);
  });
  document.getElementById("wizard-step-pill-1")?.addEventListener("click", () => {
    if (citizenState.bookingStep === 2) {
      setBookingStep(1, true);
    }
  });

  // สลับดูบัตรคิวเมื่อมีหลายคิว
  document.getElementById("my-tickets-switcher")?.addEventListener("click", (event) => {
    const switchBtn = event.target.closest("button[data-switch-queue-type]");
    if (!switchBtn) return;
    const targetType = switchBtn.dataset.switchQueueType;
    const found = citizenState.myTickets.find((t) => t.queue_type === targetType);
    if (!found) return;
    citizenState.myTicket = found;
    citizenState.lastNotifiedSignature = "";
    resetRenderedTicketQrCache();
    persistTicketsToStorage();
    renderCitizenTicket();
  });

  ["input-phone", "lookup-phone-input"].forEach((id) => {
    document.getElementById(id)?.addEventListener("input", (event) => {
      event.target.value = sanitizePhoneDigits(event.target.value);
    });
  });

  document.getElementById("btn-test-voice")?.addEventListener("click", () => {
    unlockDeviceAlerts({
      playTestTone: true,
      speakMessage: "สวัสดีค่ะ ระบบแจ้งเตือนคิว สำนักงานพัฒนาฝีมือแรงงานลำพูน พร้อมให้บริการแล้วค่ะ",
      onStateChange: updateCitizenAlertButtonUI
    });
  });

  const serviceSelectorEl = document.getElementById("service-selector");
  serviceSelectorEl?.addEventListener("click", (event) => {
    const card = event.target.closest(".service-option[data-queue-type]");
    if (!card) return;
    handleSelectServiceCard(card.dataset.queueType);
  });
  serviceSelectorEl?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const card = event.target.closest(".service-option[data-queue-type]");
    if (!card) return;
    event.preventDefault();
    handleSelectServiceCard(card.dataset.queueType);
  });

  document.getElementById("citizen-booking-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (citizenState.isSubmittingBooking) return;

    if (!isOnlineBookingOpen(citizenState.publicBoard)) {
      const closeMeta = getBookingCloseMeta(citizenState.publicBoard);
      return showToast(`${closeMeta.title} (${closeMeta.badge})`);
    }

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
      resetBookingWizardToStep1();
      upsertTicketsLocally(booking, booking, { scrollToTicket: true });
      event.target.reset();
      showToast(`ลงทะเบียนสำเร็จ ท่านได้รับหมายเลขคิว ${booking.queue_code}`);
    } catch (error) {
      if (error?.code === "ALREADY_BOOKED" && error.existingTicket) {
        const inactiveReason = citizenState.hasLoadedBoard
          ? getTicketInactiveReason(
              stampTicketWithBoardEpoch(error.existingTicket),
              citizenState.publicBoard
            )
          : null;

        if (inactiveReason === "completed") {
          showToast(`คิว ${error.existingTicket.queue_code} ของท่านเสร็จสิ้นการรับบริการแล้วในวันนี้`);
        } else {
          resetBookingWizardToStep1();
          upsertTicketsLocally(error.existingTicket, error.existingTicket, { scrollToTicket: true });
          event.target.reset();
          showToast(error.message);
        }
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

  // ปุ่มจองคิวเพิ่ม -> สลับไปแท็บจองคิวและเริ่มที่ขั้นตอนที่ 1 (บัตรคิวเดิมยังคงอยู่ครบ)
  document.getElementById("btn-book-another").addEventListener("click", () => {
    resetBookingWizardToStep1();
    switchActiveView("booking", true);
    showToast("เลือกบริการที่ต้องการจองเพิ่มได้เลย บัตรคิวเดิมยังอยู่ในแท็บ 'บัตรคิวของฉัน'");
  });

  document.getElementById("btn-open-lookup")?.addEventListener("click", openLookupModal);
  document.getElementById("btn-close-lookup")?.addEventListener("click", closeAllModals);

  document.getElementById("btn-confirm-lookup")?.addEventListener("click", async () => {
    unlockDeviceAlerts({
      playTestTone: false,
      onStateChange: updateCitizenAlertButtonUI
    });
    const inputEl = document.getElementById("lookup-phone-input");
    const phone = sanitizePhoneDigits(inputEl?.value || "");
    if (!/^0\d{9}$/.test(phone)) return showToast("กรุณากรอกเบอร์โทร 10 หลักให้ถูกต้อง");

    const btn = document.getElementById("btn-confirm-lookup");
    btn.disabled = true;
    btn.textContent = "กำลังค้นหา...";
    try {
      const foundList = await findTicketsByPhone(citizenState.todayKey, phone);
      if (!foundList || foundList.length === 0) {
        return showToast("ไม่พบข้อมูลการจองคิวของเบอร์นี้ในวันนี้");
      }

      const activeList = citizenState.hasLoadedBoard
        ? foundList.filter(
            (t) =>
              !getTicketInactiveReason(stampTicketWithBoardEpoch(t), citizenState.publicBoard)
          )
        : foundList;

      if (activeList.length === 0) {
        closeAllModals();
        return showToast("บัตรคิวของเบอร์นี้เสร็จสิ้นการรับบริการหรือถูกรีเซ็ตไปแล้ว");
      }

      upsertTicketsLocally(activeList, activeList[activeList.length - 1], { scrollToTicket: true });
      closeAllModals();
      showToast(
        activeList.length === 1
          ? `กู้คืนบัตรคิว ${activeList[0].queue_code} สำเร็จ`
          : `พบบัตรคิวของท่านทั้งหมด ${activeList.length} รายการ สามารถสลับดูด้านบนบัตรคิวได้`
      );
    } catch {
      showToast("ไม่สามารถค้นหาคิวได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      btn.disabled = false;
      btn.textContent = "ค้นหาคิว";
    }
  });

  document.getElementById("btn-confirm-modal-ok")?.addEventListener("click", async () => {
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
  document.getElementById("btn-confirm-modal-cancel")?.addEventListener("click", closeAllModals);
}

function updateHeaderDateTime() {
  const timeText = formatThaiClockNow(false);
  const dateEl = document.getElementById("header-date-label");
  const clockEl = document.getElementById("header-live-clock");
  const mobileClockEl = document.getElementById("header-live-clock-mobile");
  if (dateEl) dateEl.textContent = formatThaiDateShort();
  if (clockEl) clockEl.textContent = timeText;
  if (mobileClockEl) mobileClockEl.textContent = timeText;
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
  renderBookingStepUI();
  renderCitizenTicket();
  bindCitizenEvents();

  if (citizenState.myTickets.length > 0 && "Notification" in window && Notification.permission === "granted") {
    syncBackgroundPushSubscription(false);
  }

  subscribePublicBoard(citizenState.todayKey, (board) => {
    citizenState.publicBoard = board;
    citizenState.hasLoadedBoard = true;
    pruneInactiveTicketsFromBoard(board);
    focusAnyNewlyCalledTicket();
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
