/* ============================================================================
 * ADMIN PAGE CONTROLLER (admin.html)
 * TOP 3-TAB WORKSPACE + BOOKING GATE CONTROL + ROLE-GATED ADMIN MANAGEMENT
 * ========================================================================== */

import {
  QUEUE_TYPES,
  DEFAULT_QUEUE_TYPE_KEY,
  STATUS_META,
  SVG_ICONS,
  CLOCK_REFRESH_INTERVAL_MS,
  PUSH_API_ENDPOINT
} from "./config.js";
import {
  BOOKING_CLOSE_REASONS,
  isOnlineBookingOpen,
  getBookingCloseMeta,
  getPageUrl,
  getTodayDateKey,
  formatThaiDateShort,
  formatThaiClockNow,
  createEmptyPublicBoard,
  sanitizePhoneDigits,
  escapeHtml,
  showToast
} from "./utils.js";
import {
  database,
  auth,
  ref,
  set,
  update,
  onValue,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  verifyIsRegisteredAdmin,
  subscribePublicBoard,
  setOnlineBookingStatus,
  reserveQueueSlot,
  callNextWaitingQueue,
  recallCurrentServingQueue,
  resetQueueTypeForToday,
  createAdditionalAdminAccount
} from "./firebase.js";
import {
  preloadThaiFemaleVoice,
  unlockDeviceAlerts,
  announceCalledBooking
} from "./alerts.js";

const adminState = {
  todayKey: getTodayDateKey(),
  activeWorkspace: "queues", // "queues" | "live" | "settings"
  isCreateAdminFormOpen: false,
  activeAdminTab: DEFAULT_QUEUE_TYPE_KEY,
  adminSearchQuery: "",
  currentAdminUser: null,
  currentAdminRole: null,
  adminUnsubscribers: [],
  editingAdminUid: null,
  pendingConfirmCallback: null,
  publicBoard: createEmptyPublicBoard(),
  hasLoadedBoard: false,
  lastSyncedCloseReason: null,
  isUpdatingBookingGate: false,
  adminBookings: [],
  adminList: []
};

/* ============================================================================
 * ONLINE BOOKING GATE CONTROL (เปิด–ปิดรับลงทะเบียนคิวออนไลน์)
 * ========================================================================== */

function populateBookingCloseReasonSelect() {
  const selectEl = document.getElementById("select-booking-close-reason");
  if (!selectEl) return;
  selectEl.innerHTML = Object.values(BOOKING_CLOSE_REASONS)
    .map(
      (reason) =>
        `<option value="${escapeHtml(reason.key)}">${escapeHtml(reason.adminLabel)}</option>`
    )
    .join("");
}

function formatBookingUpdatedAt(timestamp) {
  const num = Number(timestamp || 0);
  if (!Number.isFinite(num) || num <= 0) return "";
  const date = new Date(num);
  if (Number.isNaN(date.getTime())) return "";
  const timeStr = date.toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok"
  });
  return `อัปเดตล่าสุด ${timeStr} น.`;
}

function renderBookingGateControl() {
  const bar = document.getElementById("booking-gate-bar");
  const statusTextEl = document.getElementById("booking-gate-status-text");
  const updatedAtEl = document.getElementById("booking-gate-updated-at");
  const reasonLabelEl = document.getElementById("booking-gate-reason-label");
  const reasonSelect = document.getElementById("select-booking-close-reason");
  const updateReasonBtn = document.getElementById("btn-update-close-reason");
  const toggleBtn = document.getElementById("btn-toggle-booking-gate");

  if (!bar || !statusTextEl || !reasonSelect || !toggleBtn) return;

  if (!adminState.hasLoadedBoard) {
    bar.className = "booking-gate-bar is-loading";
    statusTextEl.textContent = "กำลังตรวจสอบสถานะการรับจองออนไลน์...";
    updatedAtEl?.classList.add("hidden");
    reasonSelect.disabled = true;
    updateReasonBtn?.classList.add("hidden");
    toggleBtn.disabled = true;
    toggleBtn.className = "btn btn-primary btn-sm";
    toggleBtn.textContent = "กำลังโหลด...";
    return;
  }

  const isOpen = isOnlineBookingOpen(adminState.publicBoard);
  const closeMeta = getBookingCloseMeta(adminState.publicBoard);

  // ซิงก์ dropdown เฉพาะตอนค่าบนเซิร์ฟเวอร์เปลี่ยน เพื่อไม่ทับตัวเลือกที่เจ้าหน้าที่กำลังเลือกค้างไว้
  if (adminState.lastSyncedCloseReason !== closeMeta.key) {
    reasonSelect.value = closeMeta.key;
    adminState.lastSyncedCloseReason = closeMeta.key;
  }

  const updatedText = formatBookingUpdatedAt(adminState.publicBoard.booking_status_updated_at);
  if (updatedAtEl) {
    updatedAtEl.textContent = updatedText;
    updatedAtEl.classList.toggle("hidden", !updatedText);
  }

  const busy = adminState.isUpdatingBookingGate;
  reasonSelect.disabled = busy;
  toggleBtn.disabled = busy;

  if (isOpen) {
    bar.className = "booking-gate-bar is-open";
    statusTextEl.textContent = "เปิดรับลงทะเบียนคิวออนไลน์อยู่";
    if (reasonLabelEl) reasonLabelEl.textContent = "เหตุผลเมื่อปิด:";
    updateReasonBtn?.classList.add("hidden");
    toggleBtn.className = "btn btn-danger btn-sm";
    toggleBtn.textContent = busy ? "กำลังบันทึก..." : "ปิดรับจองออนไลน์";
  } else {
    bar.className = "booking-gate-bar is-closed";
    statusTextEl.textContent = `ปิดรับจองออนไลน์ • ${closeMeta.badge}`;
    if (reasonLabelEl) reasonLabelEl.textContent = "เหตุผลที่แสดง:";
    const hasPendingReasonChange = reasonSelect.value !== closeMeta.key;
    if (updateReasonBtn) {
      updateReasonBtn.classList.toggle("hidden", !hasPendingReasonChange);
      updateReasonBtn.disabled = busy;
    }
    toggleBtn.className = "btn btn-success btn-sm";
    toggleBtn.textContent = busy ? "กำลังบันทึก..." : "เปิดรับจองออนไลน์";
  }
}

async function applyOnlineBookingStatus(isOpen, reasonKey) {
  if (adminState.isUpdatingBookingGate) return;
  const safeReasonKey = BOOKING_CLOSE_REASONS[reasonKey] ? reasonKey : "outside_hours";

  adminState.isUpdatingBookingGate = true;
  renderBookingGateControl();
  try {
    await setOnlineBookingStatus(adminState.todayKey, isOpen, safeReasonKey);
    adminState.lastSyncedCloseReason = safeReasonKey;
    if (isOpen) {
      showToast("เปิดระบบรับลงทะเบียนคิวออนไลน์เรียบร้อยแล้ว");
    } else {
      showToast(`ปิดรับจองคิวออนไลน์แล้ว (${BOOKING_CLOSE_REASONS[safeReasonKey].badge})`);
    }
  } catch (error) {
    showToast(`ไม่สามารถอัปเดตสถานะการรับจองได้: ${error.message}`);
  } finally {
    adminState.isUpdatingBookingGate = false;
    renderBookingGateControl();
  }
}

/* ============================================================================
 * WORKSPACE NAVIGATION & COLLAPSIBLE ADMIN FORM HELPERS
 * ========================================================================== */

function switchAdminWorkspace(workspaceKey) {
  if (!["queues", "live", "settings"].includes(workspaceKey)) return;
  adminState.activeWorkspace = workspaceKey;

  const panels = {
    queues: document.getElementById("admin-panel-queues"),
    live: document.getElementById("admin-panel-live"),
    settings: document.getElementById("admin-panel-settings")
  };

  Object.entries(panels).forEach(([key, panelEl]) => {
    panelEl?.classList.toggle("hidden", key !== workspaceKey);
  });

  document
    .querySelectorAll("#admin-workspace-nav .workspace-tab-btn[data-workspace]")
    .forEach((btn) => {
      const isActive = btn.dataset.workspace === workspaceKey;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-current", isActive ? "page" : "false");
    });
}

function setCreateAdminFormOpen(isOpen) {
  adminState.isCreateAdminFormOpen = Boolean(isOpen);
  const wrap = document.getElementById("create-admin-form-wrap");
  const toggleBtn = document.getElementById("btn-toggle-create-admin-form");
  wrap?.classList.toggle("hidden", !adminState.isCreateAdminFormOpen);
  if (toggleBtn) {
    toggleBtn.setAttribute("aria-expanded", String(adminState.isCreateAdminFormOpen));
    toggleBtn.innerHTML = adminState.isCreateAdminFormOpen
      ? `<span>ซ่อนฟอร์มเพิ่มบัญชี</span>`
      : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg><span>เพิ่มบัญชีเจ้าหน้าที่</span>`;
  }
}

/* ============================================================================
 * MODAL & FORM HELPERS
 * ========================================================================== */

function openConfirmActionModal(titleText, messageText, confirmButtonText, isDanger, onConfirm) {
  document.getElementById("confirm-modal-title").textContent = titleText;
  document.getElementById("confirm-modal-message").textContent = messageText;
  const okBtn = document.getElementById("btn-confirm-modal-ok");
  okBtn.textContent = confirmButtonText;
  okBtn.className = `btn ${isDanger ? "btn-danger" : "btn-success"} btn-full`;
  adminState.pendingConfirmCallback = onConfirm;
  document.getElementById("confirm-action-modal").classList.remove("hidden");
}

function closeAllModals() {
  ["walkin-modal", "qr-modal", "edit-admin-modal", "confirm-action-modal"].forEach((id) => {
    document.getElementById(id)?.classList.add("hidden");
  });
  adminState.pendingConfirmCallback = null;
}

function bindPasswordToggle(inputId, btnId) {
  const btn = document.getElementById(btnId);
  const input = document.getElementById(inputId);
  if (!btn || !input) return;
  btn.addEventListener("click", () => {
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    btn.innerHTML = isHidden ? SVG_ICONS.eyeOff : SVG_ICONS.eye;
  });
}

/* ============================================================================
 * EXCEL EXPORT SERVICE (DATA-DRIVEN FROM QUEUE_TYPES)
 * ========================================================================== */

function mapBookingsToExcelRows(bookings) {
  return bookings
    .sort((a, b) => a.order_number - b.order_number)
    .map((item) => ({
      "รหัสคิว": item.queue_code,
      "ประเภทบริการ": QUEUE_TYPES[item.queue_type]?.shortLabel ?? item.queue_type,
      "รอบบริการ": item.session_label,
      "ชื่อ": item.first_name,
      "นามสกุล": item.last_name,
      "เบอร์โทรศัพท์": item.phone,
      "ช่องทางรับคิว": item.is_walk_in ? "เจ้าหน้าที่ออกให้ (Walk-in)" : "สแกน QR ออนไลน์",
      "สถานะ": STATUS_META[item.status]?.label ?? item.status,
      "เวลารับคิว": new Date(item.created_at).toLocaleTimeString("th-TH")
    }));
}

function sanitizeExcelSheetName(rawName) {
  return String(rawName || "Queue")
    .replace(/[\\/?*[\]:]/g, "_")
    .trim()
    .slice(0, 31);
}

function exportDailyBookingsToExcel() {
  if (adminState.adminBookings.length === 0) {
    showToast("ยังไม่มีข้อมูลคิวสำหรับส่งออกในวันนี้");
    return;
  }

  const workbook = XLSX.utils.book_new();
  Object.values(QUEUE_TYPES).forEach((type) => {
    const rows = mapBookingsToExcelRows(
      adminState.adminBookings.filter((b) => b.queue_type === type.key)
    );
    const worksheet = XLSX.utils.json_to_sheet(
      rows.length > 0 ? rows : [{ "หมายเหตุ": "ไม่มีผู้รับบริการในประเภทนี้" }]
    );
    const sheetName = sanitizeExcelSheetName(type.excelSheetName || type.shortLabel);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  });

  XLSX.writeFile(workbook, `DSD_Lamphun_Queue_${adminState.todayKey}.xlsx`);
  showToast("ดาวน์โหลดไฟล์ Excel เรียบร้อยแล้ว");
}

/* ============================================================================
 * RENDER FUNCTIONS (DATA-DRIVEN)
 * ========================================================================== */

function populateWalkinQueueTypeSelect() {
  const selectEl = document.getElementById("walkin-queue-type");
  if (!selectEl) return;
  selectEl.innerHTML = Object.values(QUEUE_TYPES)
    .map(
      (type) =>
        `<option value="${escapeHtml(type.key)}">${escapeHtml(type.shortLabel)} (${escapeHtml(type.prefix)})</option>`
    )
    .join("");
}

function renderAdminLiveBoard() {
  const container = document.getElementById("live-board-container");
  const board = adminState.publicBoard;
  let totalWaitingAll = 0;

  const cardsHtml = Object.values(QUEUE_TYPES)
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
        <div class="live-box ${type.isGoldTheme ? "gold-accent" : ""}" data-jump-queue-type="${escapeHtml(type.key)}" title="คลิกเพื่อเปิดจัดการคิว ${escapeHtml(type.shortLabel)}">
          <div>
            <div class="live-box-top">
              <div class="live-label">${escapeHtml(type.shortLabel)}</div>
              <span class="live-now-tag ${servingCode === "-" ? "is-idle" : ""}">${servingCode === "-" ? "รอเรียกคิว" : "กำลังเรียก"}</span>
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

  if (container) container.innerHTML = cardsHtml;

  const navBadge = document.getElementById("admin-nav-waiting-badge");
  if (navBadge) {
    navBadge.textContent = String(totalWaitingAll);
    navBadge.classList.toggle("has-waiting", totalWaitingAll > 0);
  }
}

function renderAdminTabs() {
  const container = document.getElementById("admin-type-tabs");
  if (!container) return;

  container.innerHTML = Object.values(QUEUE_TYPES)
    .map((type) => {
      const waitingCount = adminState.adminBookings.filter(
        (b) => b.queue_type === type.key && b.status === "waiting"
      ).length;
      const isActive = adminState.activeAdminTab === type.key;

      return `
        <button type="button" class="tab-btn ${isActive ? "active" : ""}" data-admin-type="${escapeHtml(type.key)}">
          ${escapeHtml(type.shortLabel)}
          <span class="tab-badge tabular-nums">${waitingCount}</span>
        </button>
      `;
    })
    .join("");
}

function renderAdminQueueTable() {
  renderAdminTabs();

  const activeConfig = QUEUE_TYPES[adminState.activeAdminTab];
  const resetActiveBtn = document.getElementById("btn-reset-active-type");
  if (resetActiveBtn) {
    resetActiveBtn.textContent = `รีเซ็ตคิวเฉพาะ: ${activeConfig?.shortLabel || adminState.activeAdminTab}`;
  }

  const tabItems = adminState.adminBookings
    .filter((item) => item.queue_type === adminState.activeAdminTab)
    .sort((a, b) => a.order_number - b.order_number);

  document.getElementById("kpi-total").textContent = String(tabItems.length);
  document.getElementById("kpi-waiting").textContent = String(
    tabItems.filter((i) => i.status === "waiting").length
  );
  document.getElementById("kpi-serving").textContent = String(
    tabItems.filter((i) => i.status === "serving").length
  );
  document.getElementById("kpi-completed").textContent = String(
    tabItems.filter((i) => i.status === "completed").length
  );

  const avgSelect = document.getElementById("select-avg-wait");
  const currentAvg =
    adminState.publicBoard.avg_wait_minutes?.[adminState.activeAdminTab] ??
    activeConfig?.defaultAvgMinutes ??
    10;
  avgSelect.value = String(currentAvg);

  const keyword = adminState.adminSearchQuery.trim().toLowerCase();
  const filtered = keyword
    ? tabItems.filter((item) =>
        `${item.queue_code} ${item.first_name} ${item.last_name} ${item.phone}`
          .toLowerCase()
          .includes(keyword)
      )
    : tabItems;

  const tbody = document.getElementById("admin-queue-tbody");
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding: 28px; color:var(--slate-500);">${keyword ? "ไม่พบคิวที่ตรงกับคำค้นหา" : "ยังไม่มีผู้จองคิวในประเภทนี้"}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const meta = STATUS_META[item.status] ?? { label: item.status, chipClass: "" };
      let actionsHtml = "-";
      if (item.status === "serving") {
        actionsHtml = `<button type="button" class="btn btn-success btn-xs" data-complete-id="${escapeHtml(item.booking_id)}">${SVG_ICONS.check}<span>เสร็จสิ้น</span></button>`;
      } else if (item.status === "waiting") {
        actionsHtml = `<button type="button" class="btn btn-outline btn-xs" data-skip-id="${escapeHtml(item.booking_id)}">ข้ามคิว</button>`;
      } else if (item.status === "skipped") {
        actionsHtml = `<button type="button" class="btn btn-gold btn-xs" data-restore-id="${escapeHtml(item.booking_id)}">${SVG_ICONS.restore}<span>คืนคิว</span></button>`;
      }

      return `
        <tr class="${item.status === "serving" ? "row-serving" : ""}">
          <td><strong class="font-display tabular-nums" style="color:var(--dsd-900);">${escapeHtml(item.queue_code)}</strong></td>
          <td>${escapeHtml(item.first_name)} ${escapeHtml(item.last_name)}</td>
          <td class="tabular-nums">${escapeHtml(item.phone)}</td>
          <td>${item.is_walk_in ? "Walk-in" : "QR ออนไลน์"}</td>
          <td><span class="status-chip ${meta.chipClass}">${meta.label}</span></td>
          <td>${actionsHtml}</td>
        </tr>
      `;
    })
    .join("");
}

function renderAdminListTable() {
  const tbody = document.getElementById("admin-list-tbody");
  if (!tbody) return;
  const isSuperAdmin = adminState.currentAdminRole === "super_admin";

  tbody.innerHTML = adminState.adminList
    .map((admin) => {
      const isSuper = admin.role === "super_admin";
      const actionHtml =
        isSuperAdmin && !isSuper
          ? `
            <button type="button" class="btn btn-outline btn-xs" style="margin-right:4px;" data-edit-admin-uid="${escapeHtml(admin.admin_uid)}">แก้ไข</button>
            <button type="button" class="btn btn-ghost-danger btn-xs" data-delete-admin-uid="${escapeHtml(admin.admin_uid)}">ลบสิทธิ์</button>
          `
          : "-";

      return `
        <tr>
          <td><strong>${escapeHtml(admin.display_name || "-")}</strong></td>
          <td>${escapeHtml(admin.email)}</td>
          <td><span class="status-chip ${isSuper ? "chip-super" : "chip-staff"}">${isSuper ? "แอดมินหลัก" : "เจ้าหน้าที่"}</span></td>
          <td>${actionHtml}</td>
        </tr>
      `;
    })
    .join("");
}

/* ============================================================================
 * REALTIME SUBSCRIPTIONS (เชื่อมต่อเฉพาะหลังยืนยันสิทธิ์เจ้าหน้าที่แล้วเท่านั้น)
 * ========================================================================== */

function unsubscribeAdminDataRealtime() {
  adminState.adminUnsubscribers.forEach((unsub) => {
    try {
      unsub();
    } catch {}
  });
  adminState.adminUnsubscribers = [];
  adminState.publicBoard = createEmptyPublicBoard();
  adminState.hasLoadedBoard = false;
  adminState.lastSyncedCloseReason = null;
  adminState.isUpdatingBookingGate = false;
  adminState.adminBookings = [];
  adminState.adminList = [];
  renderBookingGateControl();
}

function subscribeAdminDataRealtime() {
  unsubscribeAdminDataRealtime();

  const unsubBoard = subscribePublicBoard(adminState.todayKey, (board) => {
    adminState.publicBoard = board;
    adminState.hasLoadedBoard = true;
    renderBookingGateControl();
    renderAdminLiveBoard();
    renderAdminQueueTable();
  });

  const unsubBookings = onValue(ref(database, `private_bookings/${adminState.todayKey}`), (snapshot) => {
    const raw = snapshot.val() ?? {};
    adminState.adminBookings = Object.values(raw);
    renderAdminQueueTable();
  });

  adminState.adminUnsubscribers.push(unsubBoard, unsubBookings);

  // โหลดรายชื่อบัญชีผู้ดูแลเฉพาะเมื่อสิทธิ์เป็นแอดมินหลักเท่านั้น
  if (adminState.currentAdminRole === "super_admin") {
    const unsubAdmins = onValue(ref(database, "admins"), (snapshot) => {
      const raw = snapshot.val() ?? {};
      adminState.adminList = Object.values(raw);
      renderAdminListTable();
    });
    adminState.adminUnsubscribers.push(unsubAdmins);
  }
}

/* ============================================================================
 * EVENT LISTENERS & BOOTSTRAP
 * ========================================================================== */

async function triggerServerQueuePush(booking, { recallOnly = false } = {}) {
  if (!PUSH_API_ENDPOINT || !booking || !auth.currentUser) return;
  const typeConfig = QUEUE_TYPES[booking.queue_type];
  if (!typeConfig) return;

  try {
    const idToken = await auth.currentUser.getIdToken();
    const avgMinutes =
      adminState.publicBoard.avg_wait_minutes?.[booking.queue_type] ??
      typeConfig.defaultAvgMinutes;

    await fetch(PUSH_API_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`
      },
      body: JSON.stringify({
        todayKey: adminState.todayKey,
        queueType: booking.queue_type,
        calledOrder: Number(booking.order_number),
        calledCode: booking.queue_code,
        counterName: typeConfig.counterName,
        avgMinutes: Number(avgMinutes),
        calledAt: Number(booking.called_at || Date.now()),
        recallOnly
      })
    });
  } catch (error) {
    console.warn("[Admin Push Trigger] Skipped:", error.message);
  }
}

function bindAdminEvents() {
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) closeAllModals();
    });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeAllModals();
  });

  // ควบคุมการเปิด–ปิดรับลงทะเบียนคิวออนไลน์
  document.getElementById("select-booking-close-reason")?.addEventListener("change", () => {
    renderBookingGateControl();
  });

  document.getElementById("btn-update-close-reason")?.addEventListener("click", async () => {
    if (!adminState.hasLoadedBoard || isOnlineBookingOpen(adminState.publicBoard)) return;
    const reasonKey = document.getElementById("select-booking-close-reason")?.value || "outside_hours";
    await applyOnlineBookingStatus(false, reasonKey);
  });

  document.getElementById("btn-toggle-booking-gate")?.addEventListener("click", () => {
    if (!adminState.hasLoadedBoard || adminState.isUpdatingBookingGate) return;

    const currentlyOpen = isOnlineBookingOpen(adminState.publicBoard);
    const reasonSelect = document.getElementById("select-booking-close-reason");
    const selectedReasonKey = reasonSelect?.value || "outside_hours";
    const meta = BOOKING_CLOSE_REASONS[selectedReasonKey] || BOOKING_CLOSE_REASONS.outside_hours;

    if (currentlyOpen) {
      openConfirmActionModal(
        "ยืนยันการปิดรับจองคิวออนไลน์",
        `ประชาชนที่สแกน QR Code จะไม่สามารถจองคิวใหม่ได้ชั่วคราว และจะแสดงข้อความ "${meta.badge}" (ผู้ที่มีบัตรคิวแล้วยังตรวจสอบสถานะได้ตามปกติ)`,
        "ยืนยันปิดรับจอง",
        true,
        async () => {
          await applyOnlineBookingStatus(false, meta.key);
        }
      );
    } else {
      openConfirmActionModal(
        "ยืนยันการเปิดรับจองคิวออนไลน์",
        "ระบบจะเปิดให้ประชาชนลงทะเบียนรับบัตรคิวออนไลน์ได้ทันที สำหรับทุกประเภทบริการที่โควตายังไม่เต็ม",
        "ยืนยันเปิดรับจอง",
        false,
        async () => {
          await applyOnlineBookingStatus(true, meta.key);
        }
      );
    }
  });

  // สลับเมนูหลัก 3 หมวด (จัดการคิว / ภาพรวมคิวสด / ตั้งค่าระบบ)
  document.getElementById("admin-workspace-nav")?.addEventListener("click", (event) => {
    const btn = event.target.closest(".workspace-tab-btn[data-workspace]");
    if (!btn) return;
    switchAdminWorkspace(btn.dataset.workspace);
  });

  // คลิกการ์ดในหน้าภาพรวมคิวสด -> กระโดดไปจัดการคิวประเภทนั้นทันที
  document.getElementById("live-board-container")?.addEventListener("click", (event) => {
    const card = event.target.closest(".live-box[data-jump-queue-type]");
    if (!card) return;
    const targetType = card.dataset.jumpQueueType;
    if (!QUEUE_TYPES[targetType]) return;
    adminState.activeAdminTab = targetType;
    renderAdminQueueTable();
    switchAdminWorkspace("queues");
  });

  // พับ/กางฟอร์มเพิ่มบัญชีเจ้าหน้าที่ในหน้าตั้งค่าระบบ
  document.getElementById("btn-toggle-create-admin-form")?.addEventListener("click", () => {
    setCreateAdminFormOpen(!adminState.isCreateAdminFormOpen);
    if (adminState.isCreateAdminFormOpen) {
      document.getElementById("new-admin-name")?.focus();
    }
  });

  document.getElementById("walkin-phone")?.addEventListener("input", (event) => {
    event.target.value = sanitizePhoneDigits(event.target.value);
  });

  bindPasswordToggle("admin-password", "btn-toggle-admin-login-pw");
  bindPasswordToggle("new-admin-password", "btn-toggle-new-admin-pw");

  // เข้าสู่ระบบเจ้าหน้าที่
  document.getElementById("admin-login-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("admin-email").value.trim();
    const password = document.getElementById("admin-password").value;
    const submitBtn = event.target.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "กำลังตรวจสอบสิทธิ์...";
    }

    try {
      const credential = await signInWithEmailAndPassword(auth, email, password);
      const adminProfile = await verifyIsRegisteredAdmin(credential.user.uid);
      if (!adminProfile) {
        await signOut(auth);
        return showToast("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแลระบบ กรุณาติดต่อผู้ดูแลหลัก");
      }
      event.target.reset();
      showToast("เข้าสู่ระบบเจ้าหน้าที่สำเร็จ");
    } catch {
      showToast("อีเมลหรือรหัสผ่านไม่ถูกต้อง");
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "เข้าสู่ระบบจัดการคิว";
      }
    }
  });

  // ออกจากระบบ
  document.getElementById("btn-admin-logout").addEventListener("click", async () => {
    unsubscribeAdminDataRealtime();
    await signOut(auth);
    showToast("ออกจากระบบเจ้าหน้าที่แล้ว");
  });

  // ทดสอบเสียงประกาศ
  document.getElementById("btn-test-voice").addEventListener("click", () => {
    unlockDeviceAlerts({
      playTestTone: true,
      speakMessage: "สวัสดีค่ะ ระบบเสียงประกาศเรียกคิวเจ้าหน้าที่ พร้อมใช้งานแล้วค่ะ"
    });
  });

  // เปิดจอทีวีแสดงผล (tv.html)
  document.getElementById("btn-open-tv").addEventListener("click", () => {
    window.open(getPageUrl("tv.html"), "_blank", "noopener");
  });

  // สลับแท็บประเภทคิวและค้นหา
  document.getElementById("admin-type-tabs").addEventListener("click", (event) => {
    const tabBtn = event.target.closest(".tab-btn[data-admin-type]");
    if (!tabBtn) return;
    adminState.activeAdminTab = tabBtn.dataset.adminType;
    renderAdminQueueTable();
  });

  document.getElementById("admin-search-input").addEventListener("input", (event) => {
    adminState.adminSearchQuery = event.target.value;
    renderAdminQueueTable();
  });

  // เรียกคิวถัดไป + ประกาศเสียง
  document.getElementById("btn-call-next").addEventListener("click", async () => {
    try {
      const result = await callNextWaitingQueue(
        adminState.todayKey,
        adminState.activeAdminTab,
        adminState.adminBookings,
        adminState.publicBoard
      );
      if (result.status === "called") {
        announceCalledBooking(result.booking);
        triggerServerQueuePush(result.booking, { recallOnly: false });
      } else if (result.status === "finished_only") {
        showToast("ปิดสถานะคิวปัจจุบันเป็นเสร็จสิ้นบริการแล้ว (ไม่มีคิวถัดไปรออยู่)");
      } else {
        showToast("ไม่มีคิวที่รอเรียกในประเภทนี้แล้วครับ");
      }
    } catch (error) {
      showToast(`ไม่สามารถเรียกคิวได้: ${error.message}`);
    }
  });

  // เรียกซ้ำคิวปัจจุบัน
  const recallBtn = document.getElementById("btn-recall-current");
  recallBtn.addEventListener("click", async () => {
    const servingItem = adminState.adminBookings.find(
      (item) => item.queue_type === adminState.activeAdminTab && item.status === "serving"
    );
    if (!servingItem) return showToast("ยังไม่มีคิวที่กำลังเรียกในขณะนี้");

    recallBtn.disabled = true;
    try {
      const updatedBooking = await recallCurrentServingQueue(adminState.todayKey, servingItem);
      announceCalledBooking(updatedBooking);
      triggerServerQueuePush(updatedBooking, { recallOnly: true });
      showToast(`ส่งสัญญาณเรียกซ้ำหมายเลข ${updatedBooking.queue_code} แล้ว`);
    } catch (error) {
      showToast(`ไม่สามารถเรียกซ้ำได้: ${error.message}`);
    } finally {
      setTimeout(() => {
        recallBtn.disabled = false;
      }, 3000);
    }
  });

  // Walk-in Modal
  document.getElementById("btn-walkin-modal").addEventListener("click", () => {
    document.getElementById("walkin-form").reset();
    document.getElementById("walkin-queue-type").value = adminState.activeAdminTab;
    document.getElementById("walkin-modal").classList.remove("hidden");
    document.getElementById("walkin-first-name").focus();
  });
  document.getElementById("btn-close-walkin").addEventListener("click", closeAllModals);

  document.getElementById("walkin-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const queueType = document.getElementById("walkin-queue-type").value;
    const firstName = document.getElementById("walkin-first-name").value.trim();
    const lastName = document.getElementById("walkin-last-name").value.trim() || "-";
    const phone = sanitizePhoneDigits(document.getElementById("walkin-phone").value) || "0000000000";

    if (!firstName) return showToast("กรุณาระบุชื่อผู้รับบริการ");
    try {
      const booking = await reserveQueueSlot(
        adminState.todayKey,
        queueType,
        { firstName, lastName, phone },
        true
      );
      closeAllModals();
      showToast(`ออกคิว Walk-in สำเร็จ: หมายเลข ${booking.queue_code}`);
    } catch (error) {
      showToast(error.message);
    }
  });

  // ปรับเวลารอเฉลี่ยต่อคิว
  document.getElementById("select-avg-wait").addEventListener("change", async (event) => {
    const minutes = Number(event.target.value);
    await set(
      ref(database, `public_board/${adminState.todayKey}/avg_wait_minutes/${adminState.activeAdminTab}`),
      minutes
    );
    showToast(`อัปเดตเวลารอเฉลี่ยเป็น ${minutes} นาที/คิว แล้ว`);
  });

  // จัดการรายแถว: เสร็จสิ้น / ข้ามคิว / คืนคิว
  document.getElementById("admin-queue-tbody").addEventListener("click", async (event) => {
    const completeBtn = event.target.closest("button[data-complete-id]");
    if (completeBtn) {
      const bookingId = completeBtn.dataset.completeId;
      const target = adminState.adminBookings.find((b) => b.booking_id === bookingId);
      const updates = {
        [`private_bookings/${adminState.todayKey}/${bookingId}/status`]: "completed"
      };
      if (target) {
        updates[
          `public_board/${adminState.todayKey}/completed_orders/${target.queue_type}/${target.order_number}`
        ] = true;
        if (adminState.publicBoard.serving_code?.[target.queue_type] === target.queue_code) {
          updates[`public_board/${adminState.todayKey}/serving_code/${target.queue_type}`] = "-";
        }
      }
      await update(ref(database), updates);
      return showToast("บันทึกสถานะเสร็จสิ้นบริการเรียบร้อยแล้ว");
    }

    const skipBtn = event.target.closest("button[data-skip-id]");
    if (skipBtn) {
      const bookingId = skipBtn.dataset.skipId;
      await update(ref(database, `private_bookings/${adminState.todayKey}/${bookingId}`), {
        status: "skipped"
      });
      return showToast("ปรับสถานะเป็นข้ามคิวเรียบร้อย");
    }

    const restoreBtn = event.target.closest("button[data-restore-id]");
    if (restoreBtn) {
      const bookingId = restoreBtn.dataset.restoreId;
      await update(ref(database, `private_bookings/${adminState.todayKey}/${bookingId}`), {
        status: "waiting"
      });
      return showToast("คืนสถานะกลับเป็นรอเรียกเรียบร้อยแล้ว");
    }
  });

  // รีเซ็ตคิวเฉพาะประเภทที่กำลังเปิดอยู่
  document.getElementById("btn-reset-active-type")?.addEventListener("click", () => {
    const targetTypeKey = adminState.activeAdminTab;
    const typeLabel = QUEUE_TYPES[targetTypeKey]?.shortLabel || targetTypeKey;

    openConfirmActionModal(
      `ยืนยันการรีเซ็ตคิวเฉพาะ "${typeLabel}"`,
      `ข้อมูลการจอง เลขคิว และการค้นหาเบอร์โทรของ "${typeLabel}" ในวันนี้จะถูกล้างและเริ่มนับ 0 ใหม่ (ไม่กระทบคิวของบริการประเภทอื่น)`,
      "ยืนยันรีเซ็ตเฉพาะประเภทนี้",
      true,
      async () => {
        await resetQueueTypeForToday(adminState.todayKey, targetTypeKey);

        try {
          const singleKey = `dsd_ticket_${adminState.todayKey}`;
          const listKey = `dsd_tickets_${adminState.todayKey}`;
          const saved = JSON.parse(localStorage.getItem(singleKey) || "null");
          if (saved && saved.queue_type === targetTypeKey) {
            localStorage.removeItem(singleKey);
          }
          const savedList = JSON.parse(localStorage.getItem(listKey) || "[]");
          if (Array.isArray(savedList)) {
            const remaining = savedList.filter((t) => t && t.queue_type !== targetTypeKey);
            localStorage.setItem(listKey, JSON.stringify(remaining));
          }
        } catch {}

        showToast(`รีเซ็ตคิวเฉพาะ "${typeLabel}" เรียบร้อยแล้ว`);
      }
    );
  });

  // จัดการบัญชีเจ้าหน้าที่ (เฉพาะแอดมินหลัก)
  document.getElementById("create-admin-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("new-admin-name").value;
    const email = document.getElementById("new-admin-email").value;
    const password = document.getElementById("new-admin-password").value;
    try {
      await createAdditionalAdminAccount(name, email, password);
      event.target.reset();
      setCreateAdminFormOpen(false);
      showToast(`เพิ่มบัญชีเจ้าหน้าที่ ${email} สำเร็จ`);
    } catch (error) {
      showToast(`ไม่สามารถเพิ่มบัญชีได้: ${error.message}`);
    }
  });

  document.getElementById("admin-list-tbody").addEventListener("click", (event) => {
    if (adminState.currentAdminRole !== "super_admin") return;

    const editBtn = event.target.closest("button[data-edit-admin-uid]");
    if (editBtn) {
      const targetAdmin = adminState.adminList.find((a) => a.admin_uid === editBtn.dataset.editAdminUid);
      if (!targetAdmin) return;
      adminState.editingAdminUid = targetAdmin.admin_uid;
      document.getElementById("edit-admin-email-display").value = targetAdmin.email;
      document.getElementById("edit-admin-name-input").value = targetAdmin.display_name || "";
      document.getElementById("edit-admin-modal").classList.remove("hidden");
      return;
    }

    const deleteBtn = event.target.closest("button[data-delete-admin-uid]");
    if (deleteBtn) {
      const targetAdmin = adminState.adminList.find((a) => a.admin_uid === deleteBtn.dataset.deleteAdminUid);
      if (!targetAdmin) return;
      openConfirmActionModal(
        "ยืนยันการลบสิทธิ์เจ้าหน้าที่",
        `คุณต้องการเพิกถอนสิทธิ์เจ้าหน้าที่ "${targetAdmin.display_name}" (${targetAdmin.email}) จริงหรือไม่?`,
        "ยืนยันการลบสิทธิ์",
        true,
        async () => {
          await set(ref(database, `admins/${targetAdmin.admin_uid}`), null);
          showToast(`ลบสิทธิ์เจ้าหน้าที่ ${targetAdmin.email} เรียบร้อยแล้ว`);
        }
      );
    }
  });

  document.getElementById("btn-save-edit-admin").addEventListener("click", () => {
    const newName = document.getElementById("edit-admin-name-input").value.trim();
    const targetEmail = document.getElementById("edit-admin-email-display").value;
    if (!newName) return showToast("กรุณาระบุชื่อเจ้าหน้าที่");

    document.getElementById("edit-admin-modal").classList.add("hidden");
    openConfirmActionModal(
      "ยืนยันการแก้ไขข้อมูล",
      `คุณต้องการแก้ไขชื่อเจ้าหน้าที่ (${targetEmail}) เป็น "${newName}" จริงหรือไม่?`,
      "ยืนยันการแก้ไข",
      false,
      async () => {
        await update(ref(database, `admins/${adminState.editingAdminUid}`), { display_name: newName });
        showToast("แก้ไขข้อมูลเจ้าหน้าที่เรียบร้อยแล้ว");
      }
    );
  });

  document.getElementById("btn-close-edit-admin").addEventListener("click", closeAllModals);

  document.getElementById("btn-confirm-modal-ok").addEventListener("click", async () => {
    const callback = adminState.pendingConfirmCallback;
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

  // ส่งออก Excel และป้าย QR Code (โทนน้ำเงิน DSD)
  document.getElementById("btn-export-excel").addEventListener("click", exportDailyBookingsToExcel);

  document.getElementById("btn-show-qr").addEventListener("click", () => {
    const citizenUrl = getPageUrl("index.html");
    const holder = document.getElementById("qr-canvas-holder");
    holder.innerHTML = "";
    new QRCode(holder, {
      text: citizenUrl,
      width: 230,
      height: 230,
      colorDark: "#0b3f6d",
      colorLight: "#ffffff"
    });
    document.getElementById("qr-url-text").textContent = citizenUrl;
    document.getElementById("qr-modal").classList.remove("hidden");
  });
  document.getElementById("btn-close-qr").addEventListener("click", closeAllModals);

  // รีเซ็ตคิววันนี้ทั้งหมด (ทุกประเภท)
  document.getElementById("btn-reset-today").addEventListener("click", () => {
    openConfirmActionModal(
      "ยืนยันการรีเซ็ตคิวทั้งหมดของวันนี้",
      "ข้อมูลการจองและหมายเลขคิวทั้งหมดทุกประเภทบริการของวันนี้จะถูกล้างและเริ่มนับ 0 ใหม่ พร้อมปรับสถานะเป็นปิดรับจองออนไลน์ชั่วคราว (แนะนำให้ส่งออก Excel เก็บไว้ก่อน)",
      "ยืนยันรีเซ็ตคิวทั้งหมด",
      true,
      async () => {
        const emptyBoard = {
          ...createEmptyPublicBoard(),
          booking_status_updated_at: Date.now(),
          reset_all_at: Date.now()
        };
        adminState.lastSyncedCloseReason = null;
        await set(ref(database, `public_board/${adminState.todayKey}`), emptyBoard);
        await set(ref(database, `private_bookings/${adminState.todayKey}`), null);
        await set(ref(database, `phone_lookup/${adminState.todayKey}`), null);
        await set(ref(database, `push_tokens/${adminState.todayKey}`), null);
        localStorage.removeItem(`dsd_ticket_${adminState.todayKey}`);
        localStorage.removeItem(`dsd_tickets_${adminState.todayKey}`);
        showToast("รีเซ็ตล้างคิววันนี้ทั้งหมดเรียบร้อยแล้ว (สถานะรับจองออนไลน์ถูกปิดไว้ชั่วคราว)");
      }
    );
  });
}

function updateHeaderDateTime() {
  document.getElementById("header-date-label").textContent = formatThaiDateShort();
  document.getElementById("header-live-clock").textContent = formatThaiClockNow(false);
}

function bootstrapAdminApp() {
  preloadThaiFemaleVoice();
  updateHeaderDateTime();
  populateWalkinQueueTypeSelect();
  populateBookingCloseReasonSelect();
  renderBookingGateControl();
  bindAdminEvents();

  onAuthStateChanged(auth, async (user) => {
    const adminProfile = user && !user.isAnonymous ? await verifyIsRegisteredAdmin(user.uid) : null;
    if (adminProfile) {
      adminState.currentAdminUser = user;
      adminState.currentAdminRole = adminProfile.role || "staff";
      const isSuperAdmin = adminState.currentAdminRole === "super_admin";
      const roleLabel = isSuperAdmin ? "แอดมินหลัก" : "เจ้าหน้าที่";

      document.getElementById("logged-in-admin-email").textContent = `${user.email} (${roleLabel})`;
      document
        .getElementById("admin-management-card")
        ?.classList.toggle("hidden", !isSuperAdmin);
      setCreateAdminFormOpen(false);
      switchAdminWorkspace("queues");

      document.getElementById("admin-login-card").classList.add("hidden");
      document.getElementById("admin-dashboard").classList.remove("hidden");
      subscribeAdminDataRealtime();
    } else {
      unsubscribeAdminDataRealtime();
      adminState.currentAdminUser = null;
      adminState.currentAdminRole = null;
      setCreateAdminFormOpen(false);
      switchAdminWorkspace("queues");
      document.getElementById("admin-login-card").classList.remove("hidden");
      document.getElementById("admin-dashboard").classList.add("hidden");
    }
  });

  setInterval(() => {
    if (getTodayDateKey() !== adminState.todayKey) {
      window.location.reload();
      return;
    }
    updateHeaderDateTime();
  }, CLOCK_REFRESH_INTERVAL_MS);
}

bootstrapAdminApp();
