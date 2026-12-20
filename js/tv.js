/* ============================================================================
 * TV DISPLAY PAGE CONTROLLER (tv.html)
 * MODERN DSD DEEP BLUE & GOLD THEME
 * ========================================================================== */

import { QUEUE_TYPES, SVG_ICONS } from "./config.js";
import {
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

const tvState = {
  todayKey: getTodayDateKey(),
  tvAudioEnabled: false,
  tvBoardInitialized: false,
  prevTvServingCodes: {},
  publicBoard: createEmptyPublicBoard()
};

function renderTvDisplayBoard() {
  const board = tvState.publicBoard;
  const grid = document.getElementById("tv-board-grid");
  if (!grid) return;

  const changedAnnouncements = [];

  grid.innerHTML = Object.values(QUEUE_TYPES)
    .map((type) => {
      const servingCode = board.serving_code?.[type.key] ?? "-";
      const isIdle = servingCode === "-";
      const prevCode = tvState.prevTvServingCodes[type.key];
      const hasChangedToActive =
        tvState.tvBoardInitialized && !isIdle && servingCode !== prevCode;

      if (hasChangedToActive) {
        changedAnnouncements.push({ type, servingCode });
      }
      tvState.prevTvServingCodes[type.key] = servingCode;

      const issuedCount = board.counters?.[type.key] ?? 0;
      const avgMinutes = board.avg_wait_minutes?.[type.key] ?? type.defaultAvgMinutes;
      const waitingNow = Math.max(0, issuedCount - (board.serving?.[type.key] ?? 0));

      return `
        <div class="tv-card ${type.isGoldTheme ? "tv-gold" : ""} ${isIdle ? "tv-idle" : "tv-active"} ${hasChangedToActive ? "tv-flash" : ""}">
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

  tvState.tvBoardInitialized = true;

  if (tvState.tvAudioEnabled && changedAnnouncements.length > 0) {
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
  renderTvDisplayBoard();

  subscribePublicBoard(tvState.todayKey, (board) => {
    tvState.publicBoard = board;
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
