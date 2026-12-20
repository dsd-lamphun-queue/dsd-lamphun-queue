/* ============================================================================
 * TV DISPLAY PAGE CONTROLLER (tv.html)
 * MODERN DSD DEEP BLUE & GOLD THEME + ONLINE BOOKING STATUS SYNC + RECALL AUDIO
 * ========================================================================== */

import { QUEUE_TYPES, SVG_ICONS } from "./config.js";
import {
  isOnlineBookingOpen,
  getBookingCloseMeta,
  getPageUrl,
  getTodayDateKey,
  formatThaiDateShort,
  formatThaiClockNow,
  createEmptyPublicBoard,
  escapeHtml,
  showToast
} from "./utils.js";
import { subscribePublicBoard } from "./firebase.js";
import {
  preloadThaiFemaleVoice,
  formatQueueCodeForSpeech,
  unlockDeviceAlerts,
  announceWithThaiFemaleVoice
} from "./alerts.js";

const DEFAULT_TV_FOOTER = {
  title: "ขอเชิญผู้รับบริการติดตามลำดับคิวบนหน้าจอนี้หรือบนโทรศัพท์มือถือของท่าน",
  desc: "กรุณาเตรียมเอกสารและรอรับบริการใกล้เคาน์เตอร์เมื่อเหลือไม่เกิน 2 คิว เพื่อความสะดวกรวดเร็วในการให้บริการ",
  qrTitle: "สแกนจองคิวออนไลน์",
  qrSubtitle: "รับบัตรคิวและรับแจ้งเตือนบนมือถือ"
};

const tvState = {
  todayKey: getTodayDateKey(),
  tvAudioEnabled: false,
  hasLoadedBoard: false,
  tvBoardInitialized: false,
  prevTvServingCodes: {},
  prevTvLastCallAt: {},
  publicBoard: createEmptyPublicBoard()
};

function renderTvBookingStatus() {
  const pill = document.getElementById("tv-booking-pill");
  const pillText = document.getElementById("tv-booking-pill-text");
  const footer = document.getElementById("tv-footer");
  const footerTitle = document.getElementById("tv-footer-title");
  const footerDesc = document.getElementById("tv-footer-desc");
  const qrBox = document.getElementById("tv-qr-box");
  const qrBadge = document.getElementById("tv-qr-badge");
  const qrTitle = document.getElementById("tv-qr-title");
  const qrSubtitle = document.getElementById("tv-qr-subtitle");

  if (!tvState.hasLoadedBoard) {
    if (pill) pill.className = "tv-booking-pill is-loading";
    if (pillText) pillText.textContent = "กำลังตรวจสอบสถานะรับจอง...";
    return;
  }

  const isOpen = isOnlineBookingOpen(tvState.publicBoard);
  const closeMeta = getBookingCloseMeta(tvState.publicBoard);

  if (isOpen) {
    if (pill) pill.className = "tv-booking-pill is-open";
    if (pillText) pillText.textContent = "เปิดรับจองคิวออนไลน์";
    footer?.classList.remove("is-booking-closed");
    if (footerTitle) footerTitle.textContent = DEFAULT_TV_FOOTER.title;
    if (footerDesc) footerDesc.textContent = DEFAULT_TV_FOOTER.desc;
    qrBox?.classList.remove("is-booking-closed");
    qrBadge?.classList.add("hidden");
    if (qrTitle) qrTitle.textContent = DEFAULT_TV_FOOTER.qrTitle;
    if (qrSubtitle) qrSubtitle.textContent = DEFAULT_TV_FOOTER.qrSubtitle;
  } else {
    if (pill) pill.className = "tv-booking-pill is-closed";
    if (pillText) pillText.textContent = `ปิดรับจองออนไลน์ • ${closeMeta.badge}`;
    footer?.classList.add("is-booking-closed");
    if (footerTitle) footerTitle.textContent = closeMeta.title;
    if (footerDesc) footerDesc.textContent = closeMeta.description;
    qrBox?.classList.add("is-booking-closed");
    if (qrBadge) {
      qrBadge.textContent = closeMeta.badge;
      qrBadge.classList.remove("hidden");
    }
    if (qrTitle) qrTitle.textContent = "สแกนเช็กสถานะคิวเดิม";
    if (qrSubtitle) qrSubtitle.textContent = "สำหรับผู้ที่มีบัตรคิวอยู่แล้ว";
  }
}

function renderTvDisplayBoard() {
  const board = tvState.publicBoard;
  const grid = document.getElementById("tv-board-grid");
  if (!grid) return;

  const changedAnnouncements = [];

  grid.innerHTML = Object.values(QUEUE_TYPES)
    .map((type) => {
      const servingCode = board.serving_code?.[type.key] ?? "-";
      const isIdle = servingCode === "-";
      const lastCallAt = Number(board.last_call_at?.[type.key] || 0);
      const prevCode = tvState.prevTvServingCodes[type.key];
      const prevCallAt = Number(tvState.prevTvLastCallAt[type.key] || 0);

      const isNewQueueCall =
        tvState.tvBoardInitialized && !isIdle && servingCode !== prevCode;
      const isRecallCurrent =
        tvState.tvBoardInitialized && !isIdle && lastCallAt > prevCallAt;
      const shouldHighlightAndSpeak = isNewQueueCall || isRecallCurrent;

      if (shouldHighlightAndSpeak) {
        changedAnnouncements.push({ type, servingCode, lastCallAt });
      }

      if (tvState.hasLoadedBoard) {
        tvState.prevTvServingCodes[type.key] = servingCode;
        tvState.prevTvLastCallAt[type.key] = lastCallAt;
      }

      const issuedCount = board.counters?.[type.key] ?? 0;
      const avgMinutes = board.avg_wait_minutes?.[type.key] ?? type.defaultAvgMinutes;
      const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));

      return `
        <div class="tv-card ${type.isGoldTheme ? "tv-gold" : ""} ${isIdle ? "tv-idle" : "tv-active"} ${shouldHighlightAndSpeak ? "tv-flash" : ""}">
          <div>
            <div class="tv-card-title">${escapeHtml(type.shortLabel)}</div>
            <div class="tv-card-counter">${escapeHtml(type.counterName)}</div>
          </div>
          <div class="tv-code-stage ${isIdle ? "is-idle" : ""}">
            <div class="tv-code-caption">${isIdle ? "รอเรียกคิวถัดไป" : "กำลังให้บริการหมายเลข"}</div>
            <div class="tv-code-huge tabular-nums">${escapeHtml(servingCode)}</div>
          </div>
          <div class="tv-card-stats tabular-nums">
            <div class="tv-stat-pill">
              <div class="tv-stat-label">คิวรอรับบริการ</div>
              <div class="tv-stat-num">${waitingNow} คิว</div>
            </div>
            <div class="tv-stat-pill">
              <div class="tv-stat-label">เวลารอเฉลี่ย</div>
              <div class="tv-stat-num">~${avgMinutes} นาที</div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  if (tvState.hasLoadedBoard) {
    tvState.tvBoardInitialized = true;
  }

  if (tvState.tvAudioEnabled && changedAnnouncements.length > 0) {
    changedAnnouncements.sort((a, b) => a.lastCallAt - b.lastCallAt);
    const latest = changedAnnouncements[changedAnnouncements.length - 1];
    const spokenCode = formatQueueCodeForSpeech(latest.servingCode);
    announceWithThaiFemaleVoice(
      `ขอเชิญหมายเลข ${spokenCode} ที่${latest.type.counterName} ค่ะ`,
      "serving"
    );
  }
}

function updateTvClock() {
  document.getElementById("tv-date-label").textContent = formatThaiDateShort();
  document.getElementById("tv-live-clock").textContent = `${formatThaiClockNow(true)} น.`;
}

function updateFullscreenButtonLabel() {
  const fsBtn = document.getElementById("btn-tv-fullscreen");
  const labelEl = fsBtn?.querySelector("span");
  if (!labelEl) return;
  labelEl.textContent = document.fullscreenElement ? "ออกจากเต็มหน้าจอ" : "เต็มหน้าจอ";
}

function bindTvEvents() {
  const qrHolder = document.getElementById("tv-qr-holder");
  if (qrHolder && typeof QRCode !== "undefined") {
    qrHolder.innerHTML = "";
    new QRCode(qrHolder, {
      text: getPageUrl("index.html"),
      width: 82,
      height: 82,
      colorDark: "#0b3f6d",
      colorLight: "#ffffff"
    });
  }

  document.getElementById("btn-tv-audio").addEventListener("click", () => {
    tvState.tvAudioEnabled = !tvState.tvAudioEnabled;
    const btn = document.getElementById("btn-tv-audio");
    if (tvState.tvAudioEnabled) {
      unlockDeviceAlerts({
        playTestTone: true,
        isTvMode: true,
        speakMessage: "เปิดระบบเสียงประกาศเรียกคิวบนหน้าจอแสดงผลเรียบร้อยแล้วค่ะ"
      });
      btn.className = "btn btn-success";
      btn.innerHTML = `${SVG_ICONS.volume}<span>เสียงประกาศเปิดอยู่</span>`;
    } else {
      window.speechSynthesis?.cancel();
      btn.className = "btn btn-gold";
      btn.innerHTML = `${SVG_ICONS.volume}<span>เปิดเสียงประกาศบนจอทีวี</span>`;
    }
  });

  document.getElementById("btn-tv-fullscreen").addEventListener("click", async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showToast("เบราว์เซอร์นี้ไม่รองรับการสลับโหมดเต็มหน้าจออัตโนมัติ (กด F11 แทนได้)");
    }
  });

  document.addEventListener("fullscreenchange", updateFullscreenButtonLabel);
}

function bootstrapTvApp() {
  preloadThaiFemaleVoice();
  updateTvClock();
  bindTvEvents();
  renderTvBookingStatus();
  renderTvDisplayBoard();

  subscribePublicBoard(tvState.todayKey, (board) => {
    tvState.publicBoard = board;
    tvState.hasLoadedBoard = true;
    renderTvBookingStatus();
    renderTvDisplayBoard();
  });

  setInterval(() => {
    if (getTodayDateKey() !== tvState.todayKey) {
      window.location.reload();
      return;
    }
    updateTvClock();
  }, 1000);
}

bootstrapTvApp();
