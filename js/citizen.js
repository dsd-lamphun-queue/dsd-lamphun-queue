/* ============================================================================
 * CITIZEN PAGE CONTROLLER (index.html) - COMPACT BOARD, QUICK LOOKUP & MULTI-TICKET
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

const citizenState = {
  todayKey: getTodayDateKey(),
  selectedBookingType: DEFAULT_QUEUE_TYPE_KEY,
  publicBoard: createEmptyPublicBoard(),
  hasLoadedBoard: false,
  isLiveBoardExpanded: false,
  myTicket: null,
  myTickets: [],
  isBookingAnother: false,
  isSubmittingBooking: false,
  pendingConfirmCallback: null,
  lastNotifiedSignature: "",
  lastTurnSpeechText: "",
  deferredInstallPrompt: null
};

/* ============================================================================
 * COMPACT COLLAPSIBLE LIVE BOARD & QUICK LOOKUP UI (ไม่กระทบ HTML/CSS เดิม)
 * ========================================================================== */

function injectCompactCitizenStyles() {
  if (document.getElementById("dsd-compact-ui-style")) return;

  const styleEl = document.createElement("style");
  styleEl.id = "dsd-compact-ui-style";
  styleEl.textContent = `
    .dsd-board-collapsed {
      display: none !important;
    }

    .dsd-live-toggle-panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 12px;
    }

    .dsd-live-toggle-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 14px;
      background: linear-gradient(135deg, #f8f5ff 0%, #f3ecff 100%);
      border: 1px solid #e2d4f8;
      cursor: pointer;
      user-select: none;
    }

    .dsd-live-toggle-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .dsd-live-dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: #16a34a;
      box-shadow: 0 0 0 4px rgba(22, 163, 74, 0.18);
      flex-shrink: 0;
    }

    .dsd-live-toggle-title {
      font-weight: 700;
      font-size: 0.94rem;
      color: var(--dsd-purple-900, #3b1366);
      line-height: 1.25;
    }

    .dsd-live-toggle-sub {
      font-size: 0.76rem;
      color: var(--slate-500, #64748b);
    }

    .dsd-live-toggle-btn {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 12px;
      border-radius: 999px;
      border: 1px solid #d4bdf5;
      background: #ffffff;
      color: var(--dsd-purple-900, #4c1d95);
      font-size: 0.8rem;
      font-weight: 700;
      font-family: inherit;
      cursor: pointer;
      white-space: nowrap;
      flex-shrink: 0;
      transition: background 0.15s ease, transform 0.15s ease;
    }

    .dsd-live-toggle-btn:hover {
      background: #f5effe;
    }

    .dsd-live-chevron {
      display: inline-flex;
      transition: transform 0.2s ease;
    }

    .dsd-live-chevron.is-open {
      transform: rotate(180deg);
    }

    .dsd-live-mini-strip {
      display: flex;
      gap: 8px;
      overflow-x: auto;
      padding-bottom: 4px;
      -webkit-overflow-scrolling: touch;
      scrollbar-width: thin;
    }

    .dsd-live-mini-chip {
      flex: 0 0 auto;
      min-width: 122px;
      max-width: 165px;
      padding: 8px 10px;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-top: 3px solid var(--dsd-purple-700, #5b21b6);
      display: flex;
      flex-direction: column;
      gap: 2px;
      cursor: pointer;
      text-align: left;
      font-family: inherit;
    }

    .dsd-live-mini-chip.is-gold {
      border-top-color: #d97706;
    }

    .dsd-mini-name {
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--slate-600, #475569);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .dsd-mini-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px;
    }

    .dsd-mini-code {
      font-size: 1.08rem;
      font-weight: 800;
      color: var(--dsd-purple-900, #3b1366);
      letter-spacing: 0.02em;
    }

    .dsd-live-mini-chip.is-gold .dsd-mini-code {
      color: #b45309;
    }

    .dsd-mini-wait {
      font-size: 0.72rem;
      color: var(--slate-500, #64748b);
      white-space: nowrap;
    }

    .dsd-quick-lookup-card {
      background: linear-gradient(135deg, #fffdf7 0%, #faf5ff 100%);
      border: 1.5px solid #e4d4fa;
      border-radius: 18px;
      padding: 14px 16px;
      margin-bottom: 16px;
      box-shadow: 0 4px 14px rgba(59, 19, 102, 0.06);
    }

    .dsd-quick-lookup-head {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 10px;
    }

    .dsd-quick-lookup-icon {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      background: var(--dsd-purple-900, #4c1d95);
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .dsd-quick-lookup-title {
      font-size: 0.96rem;
      font-weight: 700;
      color: var(--dsd-purple-900, #3b1366);
      line-height: 1.25;
    }

    .dsd-quick-lookup-desc {
      font-size: 0.78rem;
      color: var(--slate-600, #475569);
      margin-top: 2px;
    }

    .dsd-quick-lookup-form {
      display: flex;
      gap: 8px;
      align-items: stretch;
    }

    .dsd-quick-lookup-input {
      flex: 1 1 auto;
      min-width: 0;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1.5px solid #d8c7f2;
      background: #ffffff;
      font-size: 0.95rem;
      font-family: inherit;
      color: var(--slate-900, #0f172a);
      outline: none;
    }

    .dsd-quick-lookup-input:focus {
      border-color: var(--dsd-purple-700, #6d28d9);
      box-shadow: 0 0 0 3px rgba(109, 40, 217, 0.14);
    }

    .dsd-quick-lookup-btn {
      flex: 0 0 auto;
      padding: 10px 16px;
      border-radius: 12px;
      white-space: nowrap;
      font-weight: 700;
    }

    @media (max-width: 420px) {
      .dsd-live-toggle-bar {
        padding: 9px 10px;
      }
      .dsd-quick-lookup-form {
        flex-direction: column;
      }
      .dsd-quick-lookup-btn {
        width: 100%;
      }
    }
  `;
  document.head.appendChild(styleEl);
}

function mountCollapsibleLiveBoardAndQuickLookup() {
  injectCompactCitizenStyles();

  const liveBoardEl = document.getElementById("live-board-container");
  if (liveBoardEl && liveBoardEl.parentElement && !document.getElementById("live-board-toggle-panel")) {
    const totalServices = Object.keys(QUEUE_TYPES).length;
    const togglePanel = document.createElement("div");
    togglePanel.id = "live-board-toggle-panel";
    togglePanel.className = "dsd-live-toggle-panel";
    togglePanel.innerHTML = `
      <div class="dsd-live-toggle-bar" id="btn-live-board-bar" role="button" tabindex="0" aria-expanded="false">
        <div class="dsd-live-toggle-left">
          <span class="dsd-live-dot" aria-hidden="true"></span>
          <div>
            <div class="dsd-live-toggle-title">สถานะคิวสด (${totalServices} บริการ)</div>
            <div class="dsd-live-toggle-sub" id="live-board-toggle-sub">แตะเพื่อกางดูรายละเอียดและโควตาทั้ง ${totalServices} กล่อง</div>
          </div>
        </div>
        <button type="button" class="dsd-live-toggle-btn" id="btn-toggle-live-board" aria-expanded="false">
          <span id="live-board-toggle-label">กางดูทั้งหมด</span>
          <span class="dsd-live-chevron" id="live-board-toggle-chevron" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
          </span>
        </button>
      </div>
      <div class="dsd-live-mini-strip" id="live-board-mini-strip" aria-label="สรุปคิวสดแบบย่อ"></div>
    `;
    liveBoardEl.parentElement.insertBefore(togglePanel, liveBoardEl);
  }

  const bookingCard = document.getElementById("booking-form-card");
  if (bookingCard && bookingCard.parentElement && !document.getElementById("quick-lookup-card")) {
    const quickLookupCard = document.createElement("section");
    quickLookupCard.id = "quick-lookup-card";
    quickLookupCard.className = "dsd-quick-lookup-card";
    quickLookupCard.innerHTML = `
      <div class="dsd-quick-lookup-head">
        <span class="dsd-quick-lookup-icon" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        </span>
        <div>
          <div class="dsd-quick-lookup-title">ค้นหาบัตรคิวเดิมด้วยเบอร์โทร</div>
          <div class="dsd-quick-lookup-desc">จองคิวไว้แล้วหรือปิดหน้าจอไป? กรอกเบอร์มือถือ 10 หลักเพื่อเปิดบัตรคิวทันที</div>
        </div>
      </div>
      <form id="quick-lookup-form" class="dsd-quick-lookup-form" novalidate>
        <input
          type="tel"
          id="quick-lookup-phone-input"
          class="dsd-quick-lookup-input tabular-nums"
          inputmode="numeric"
          maxlength="10"
          autocomplete="tel"
          placeholder="กรอกเบอร์มือถือ 10 หลัก (เช่น 0812345678)"
        />
        <button type="submit" id="btn-quick-lookup-submit" class="btn btn-primary dsd-quick-lookup-btn">
          ค้นหาคิว
        </button>
      </form>
    `;
    bookingCard.parentElement.insertBefore(quickLookupCard, bookingCard);
  }

  updateLiveBoardCollapseUI();
}

function updateLiveBoardCollapseUI() {
  const liveBoardEl = document.getElementById("live-board-container");
  const miniStripEl = document.getElementById("live-board-mini-strip");
  const barEl = document.getElementById("btn-live-board-bar");
  const btnEl = document.getElementById("btn-toggle-live-board");
  const labelEl = document.getElementById("live-board-toggle-label");
  const subEl = document.getElementById("live-board-toggle-sub");
  const chevronEl = document.getElementById("live-board-toggle-chevron");

  const isOpen = citizenState.isLiveBoardExpanded;
  const totalServices = Object.keys(QUEUE_TYPES).length;

  if (liveBoardEl) {
    liveBoardEl.classList.toggle("dsd-board-collapsed", !isOpen);
  }
  if (miniStripEl) {
    miniStripEl.classList.toggle("hidden", isOpen);
  }
  if (barEl) {
    barEl.setAttribute("aria-expanded", String(isOpen));
  }
  if (btnEl) {
    btnEl.setAttribute("aria-expanded", String(isOpen));
  }
  if (labelEl) {
    labelEl.textContent = isOpen ? "ยุบกระดาน" : "กางดูทั้งหมด";
  }
  if (subEl) {
    subEl.textContent = isOpen
      ? `กำลังแสดงรายละเอียดครบทั้ง ${totalServices} บริการ`
      : `แตะเพื่อกางดูรายละเอียดและโควตาทั้ง ${totalServices} กล่อง`;
  }
  if (chevronEl) {
    chevronEl.classList.toggle("is-open", isOpen);
  }
}

function toggleLiveBoardExpanded(forceState = null) {
  citizenState.isLiveBoardExpanded =
    typeof forceState === "boolean" ? forceState : !citizenState.isLiveBoardExpanded;
  updateLiveBoardCollapseUI();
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

  if (ticketOrder > issuedCount) {
    return "reset";
  }

  if (boardResetEpoch > 0 && boardResetEpoch > ticketResetEpoch) {
    return "reset";
  }

  const isCompletedOnBoard = Boolean(
    board?.completed_orders?.[ticket.queue_type]?.[ticketOrder]
  );
  const metrics = calculateQueueWaitMetrics(ticket, board);

  if (isCompletedOnBoard || metrics.stage === "completed") {
    return "completed";
  }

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
      citizenState.isBookingAnother = false;
    }
  } else if (!citizenState.myTicket && remaining.length > 0) {
    citizenState.myTicket = remaining[0];
  }

  persistTicketsToStorage();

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
 * SHARED PHONE LOOKUP FLOW (ใช้ร่วมกันทั้งกล่องค้นหาด่วนและหน้าต่างค้นหาเดิม)
 * ========================================================================== */

async function executePhoneLookup(rawPhone, triggerBtn, { closeModalAfter = false, clearInputEl = null } = {}) {
  unlockDeviceAlerts({
    playTestTone: false,
    onStateChange: updateCitizenAlertButtonUI
  });

  const phone = sanitizePhoneDigits(rawPhone);
  if (!/^0\d{9}$/.test(phone)) {
    return showToast("กรุณากรอกเบอร์โทร 10 หลักให้ถูกต้อง");
  }

  const originalBtnText = triggerBtn ? triggerBtn.textContent : "";
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = "กำลังค้นหา...";
  }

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
      if (closeModalAfter) closeAllModals();
      return showToast("บัตรคิวของเบอร์นี้เสร็จสิ้นการรับบริการหรือถูกรีเซ็ตไปแล้ว");
    }

    upsertTicketsLocally(activeList, activeList[activeList.length - 1], { scrollToTicket: true });
    if (clearInputEl) clearInputEl.value = "";
    if (closeModalAfter) closeAllModals();

    showToast(
      activeList.length === 1
        ? `กู้คืนบัตรคิว ${activeList[0].queue_code} สำเร็จ`
        : `พบบัตรคิวของท่านทั้งหมด ${activeList.length} รายการ สามารถกดสลับดูด้านบนบัตรคิวได้`
    );
  } catch {
    showToast("ไม่สามารถค้นหาคิวได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง");
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = originalBtnText || "ค้นหาคิว";
    }
  }
}

/* ============================================================================
 * MULTI-TICKET CONTROLS (สร้างอัตโนมัติ ไม่ต้องแก้ index.html)
 * ========================================================================== */

function renderMultiTicketControls() {
  const ticketCard = document.getElementById("my-ticket-card");
  if (ticketCard) {
    let switcher = document.getElementById("my-tickets-switcher");
    if (!switcher) {
      switcher = document.createElement("div");
      switcher.id = "my-tickets-switcher";
      switcher.style.cssText =
        "display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px; padding-bottom:12px; border-bottom:1px dashed var(--slate-200);";
      ticketCard.prepend(switcher);
    }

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
              class="btn btn-sm ${isCurrent ? "btn-primary" : "btn-outline"}"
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

  const bookingCard = document.getElementById("booking-form-card");
  if (bookingCard) {
    let returnBar = document.getElementById("return-to-tickets-bar");
    if (!returnBar) {
      returnBar = document.createElement("div");
      returnBar.id = "return-to-tickets-bar";
      returnBar.style.cssText = "margin-bottom:14px;";
      bookingCard.prepend(returnBar);
    }

    if (citizenState.isBookingAnother && citizenState.myTickets.length > 0) {
      returnBar.classList.remove("hidden");
      returnBar.innerHTML = `
        <button type="button" id="btn-return-my-tickets" class="btn btn-outline btn-sm btn-full">
          ${SVG_ICONS.arrowLeft}
          <span>กลับไปดูบัตรคิวของฉัน (${citizenState.myTickets.length} คิว)</span>
        </button>
      `;
    } else {
      returnBar.classList.add("hidden");
      returnBar.innerHTML = "";
    }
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
      citizenState.isBookingAnother = false;
      resetRenderedTicketQrCache();
      try {
        localStorage.setItem(`dsd_ticket_${citizenState.todayKey}`, JSON.stringify(ticket));
      } catch {}
      break;
    }
  }
}

/* ============================================================================
 * RENDER FUNCTIONS (DATA-DRIVEN FROM QUEUE_TYPES)
 * ========================================================================== */

function renderLiveBoard() {
  const board = citizenState.publicBoard;
  const container = document.getElementById("live-board-container");
  const miniStrip = document.getElementById("live-board-mini-strip");
  const typesList = Object.values(QUEUE_TYPES);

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
  }

  if (miniStrip) {
    miniStrip.innerHTML = typesList
      .map((type) => {
        const servingCode = board.serving_code?.[type.key] ?? "-";
        const issuedCount = board.counters?.[type.key] ?? 0;
        const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));

        return `
          <button type="button" class="dsd-live-mini-chip ${type.isGoldTheme ? "is-gold" : ""}" data-expand-live-board="1">
            <span class="dsd-mini-name">${escapeHtml(type.shortLabel)}</span>
            <span class="dsd-mini-row">
              <span class="dsd-mini-code tabular-nums">${escapeHtml(servingCode)}</span>
              <span class="dsd-mini-wait tabular-nums">รอ ${waitingNow} คิว</span>
            </span>
          </button>
        `;
      })
      .join("");
  }

  updateLiveBoardCollapseUI();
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
  const quickLookupCard = document.getElementById("quick-lookup-card");

  const shouldShowBookingForm =
    citizenState.isBookingAnother ||
    !citizenState.myTicket ||
    !QUEUE_TYPES[citizenState.myTicket.queue_type];

  if (quickLookupCard) {
    quickLookupCard.classList.toggle("hidden", !shouldShowBookingForm);
  }

  if (shouldShowBookingForm) {
    bookingCard.classList.remove("hidden");
    ticketCard.classList.add("hidden");
    ticketCard.classList.remove("ticket-alert-pulse");
    stopRepeatingTurnAlert();
    renderMultiTicketControls();
    return;
  }

  bookingCard.classList.add("hidden");
  ticketCard.classList.remove("hidden");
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
  citizenState.isBookingAnother = false;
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
  renderCitizenTicket();

  if (scrollToTicket) {
    document.getElementById("my-ticket-card")?.scrollIntoView({
      behavior: "smooth",
      block: "start"
    });
  }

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
  persistTicketsToStorage();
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

  // ยุบ/กาง กระดานสถานะคิวสด
  const liveBoardBar = document.getElementById("btn-live-board-bar");
  liveBoardBar?.addEventListener("click", () => toggleLiveBoardExpanded());
  liveBoardBar?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      toggleLiveBoardExpanded();
    }
  });

  document.getElementById("live-board-mini-strip")?.addEventListener("click", (event) => {
    if (event.target.closest("[data-expand-live-board]")) {
      toggleLiveBoardExpanded(true);
    }
  });

  // กล่องค้นหาบัตรคิวเดิมแบบด่วน (Inline)
  document.getElementById("quick-lookup-form")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const inputEl = document.getElementById("quick-lookup-phone-input");
    const submitBtn = document.getElementById("btn-quick-lookup-submit");
    await executePhoneLookup(inputEl?.value || "", submitBtn, {
      closeModalAfter: false,
      clearInputEl: inputEl
    });
  });

  // สลับดูบัตรคิวเมื่อมีหลายคิว และปุ่มกลับไปดูบัตรคิวจากหน้าจองเพิ่ม
  document.getElementById("my-ticket-card")?.addEventListener("click", (event) => {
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

  document.getElementById("booking-form-card")?.addEventListener("click", (event) => {
    if (!event.target.closest("#btn-return-my-tickets")) return;
    citizenState.isBookingAnother = false;
    renderCitizenTicket();
  });

  ["input-phone", "lookup-phone-input", "quick-lookup-phone-input"].forEach((id) => {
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

  document.getElementById("btn-book-another").addEventListener("click", () => {
    openConfirmActionModal(
      "จองคิวบริการประเภทอื่นเพิ่ม",
      "ต้องการกลับไปหน้าลงทะเบียนเพื่อจองคิวประเภทอื่นเพิ่มหรือไม่? (บัตรคิวเดิมของท่านยังคงอยู่และสลับกลับมาดูได้ตลอดเวลา)",
      "ไปหน้าจองคิวเพิ่ม",
      false,
      () => {
        citizenState.isBookingAnother = true;
        renderCitizenTicket();
        document.getElementById("booking-form-card")?.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });
      }
    );
  });

  document.getElementById("btn-open-lookup")?.addEventListener("click", () => {
    document.getElementById("lookup-phone-input").value = "";
    document.getElementById("lookup-modal").classList.remove("hidden");
    document.getElementById("lookup-phone-input").focus();
  });
  document.getElementById("btn-close-lookup")?.addEventListener("click", closeAllModals);

  document.getElementById("btn-confirm-lookup")?.addEventListener("click", async () => {
    const inputEl = document.getElementById("lookup-phone-input");
    const btn = document.getElementById("btn-confirm-lookup");
    await executePhoneLookup(inputEl?.value || "", btn, {
      closeModalAfter: true,
      clearInputEl: inputEl
    });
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
  mountCollapsibleLiveBoardAndQuickLookup();
  restoreMyTicketFromStorage();
  renderLiveBoard();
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
