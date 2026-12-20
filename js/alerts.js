/* ============================================================================
 * SPEECH, CHIME, VIBRATION, WAKE LOCK & NOTIFICATION SERVICE
 * ========================================================================== */

import { QUEUE_TYPES, PHONETIC_THAI_MAP } from "./config.js";
import { showToast } from "./utils.js";

const alertState = {
  cachedThaiFemaleVoice: null,
  sharedAudioCtx: null,
  wakeLockSentinel: null,
  repeatAlertTimer: null,
  audioUnlocked: false
};

export function isAudioUnlocked() {
  return alertState.audioUnlocked;
}

export function selectClearThaiFemaleVoice() {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const thaiVoices = voices.filter((voice) => voice.lang.toLowerCase().includes("th"));
  if (thaiVoices.length === 0) return null;

  const femalePriorityKeywords = [
    "premwadee", "kanya", "google ภาษาไทย", "google thai", "achara", "narisa", "female"
  ];
  const maleExcludeKeywords = ["pattara", "niwat", "male"];

  for (const keyword of femalePriorityKeywords) {
    const matched = thaiVoices.find((voice) => voice.name.toLowerCase().includes(keyword));
    if (matched) return matched;
  }

  return (
    thaiVoices.find((voice) =>
      !maleExcludeKeywords.some((keyword) => voice.name.toLowerCase().includes(keyword))
    ) ?? null
  );
}

export function preloadThaiFemaleVoice() {
  if (!("speechSynthesis" in window)) return;
  const loadVoice = () => {
    alertState.cachedThaiFemaleVoice = selectClearThaiFemaleVoice();
  };
  loadVoice();
  window.speechSynthesis.onvoiceschanged = loadVoice;
}

export function formatQueueCodeForSpeech(queueCode) {
  return String(queueCode)
    .toUpperCase()
    .split("")
    .map((char) => PHONETIC_THAI_MAP[char] ?? char)
    .join(" ");
}

function ensureAudioContextReady() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!alertState.sharedAudioCtx || alertState.sharedAudioCtx.state === "closed") {
      alertState.sharedAudioCtx = new AudioCtx();
    }
    if (alertState.sharedAudioCtx.state === "suspended") {
      alertState.sharedAudioCtx.resume();
    }
    return alertState.sharedAudioCtx;
  } catch {
    return null;
  }
}

export function triggerDeviceVibration(pattern) {
  try {
    if ("vibrate" in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {}
}

export function playNotificationChime(mode = "near") {
  const audioCtx = ensureAudioContextReady();
  if (!audioCtx) return;

  try {
    const sequences = {
      unlock: [{ freq: 880, delay: 0, dur: 0.16, vol: 0.1 }],
      near: [
        { freq: 880, delay: 0, dur: 0.35, vol: 0.22 },
        { freq: 1174.66, delay: 0.18, dur: 0.45, vol: 0.22 }
      ],
      serving: [
        { freq: 1046.5, delay: 0, dur: 0.24, vol: 0.28 },
        { freq: 1318.51, delay: 0.18, dur: 0.24, vol: 0.28 },
        { freq: 1567.98, delay: 0.36, dur: 0.5, vol: 0.3 },
        { freq: 1046.5, delay: 1.0, dur: 0.24, vol: 0.28 },
        { freq: 1318.51, delay: 1.18, dur: 0.24, vol: 0.28 },
        { freq: 1567.98, delay: 1.36, dur: 0.55, vol: 0.3 }
      ]
    };

    const notes = sequences[mode] ?? sequences.near;
    notes.forEach(({ freq, delay, dur, vol }) => {
      const oscillator = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      const startTime = audioCtx.currentTime + delay;
      oscillator.type = mode === "serving" ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(freq, startTime);
      gainNode.gain.setValueAtTime(vol, startTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
      oscillator.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + dur);
    });
  } catch {}
}

export async function requestScreenWakeLock() {
  try {
    if ("wakeLock" in navigator && !alertState.wakeLockSentinel) {
      alertState.wakeLockSentinel = await navigator.wakeLock.request("screen");
      alertState.wakeLockSentinel.addEventListener("release", () => {
        alertState.wakeLockSentinel = null;
      });
    }
  } catch {}
}

export function releaseScreenWakeLock() {
  try {
    if (alertState.wakeLockSentinel) {
      alertState.wakeLockSentinel.release();
      alertState.wakeLockSentinel = null;
    }
  } catch {}
}

export async function unlockDeviceAlerts({
  playTestTone = false,
  speakMessage = "",
  requestOsBanner = false,
  isTvMode = false,
  onStateChange = null
} = {}) {
  alertState.audioUnlocked = true;
  ensureAudioContextReady();
  playNotificationChime(playTestTone ? "near" : "unlock");
  triggerDeviceVibration(playTestTone ? [120, 80, 120] : 50);

  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      const warmUp = new SpeechSynthesisUtterance(speakMessage || " ");
      warmUp.lang = "th-TH";
      warmUp.volume = speakMessage ? 1 : 0;
      warmUp.rate = 0.9;
      warmUp.pitch = 1.08;
      const voice = alertState.cachedThaiFemaleVoice || selectClearThaiFemaleVoice();
      if (voice) {
        alertState.cachedThaiFemaleVoice = voice;
        warmUp.voice = voice;
      }
      window.speechSynthesis.speak(warmUp);
    } catch {}
  }

  if (typeof onStateChange === "function") {
    onStateChange(alertState.audioUnlocked);
  }

  if (isTvMode) return;

  requestScreenWakeLock();

  if ("Notification" in window) {
    if (Notification.permission === "default") {
      try {
        const permission = await Notification.requestPermission();
        if (requestOsBanner) {
          if (permission === "granted") {
            showToast("อนุญาตป้ายแจ้งเตือน เสียง และระบบสั่นเรียบร้อยแล้ว");
          } else if (permission === "denied") {
            showToast("ระบบถูกบล็อกป้ายแจ้งเตือน กรุณาเปิดสิทธิ์แจ้งเตือนที่การตั้งค่าเบราว์เซอร์");
          }
        }
      } catch {}
    } else if (requestOsBanner && Notification.permission === "denied") {
      showToast("ป้ายแจ้งเตือนถูกปิดกั้นอยู่ กรุณากดรูปกุญแจข้างแถบเว็บเพื่อเปิดสิทธิ์ 'การแจ้งเตือน'");
    } else if (requestOsBanner && Notification.permission === "granted") {
      showToast("เปิดป้ายแจ้งเตือนบนหน้าจอ เสียง และระบบสั่นเรียบร้อยแล้ว");
    }
  } else if (requestOsBanner) {
    showToast("เปิดเสียงและสั่นแล้ว (บน iPhone หากต้องการป้ายแจ้งเตือน ให้กดแชร์ > เพิ่มไปยังหน้าจอโฮม)");
  }
}

export async function sendSystemNotification(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;

  const options = {
    body,
    icon: "./logo.png",
    badge: "./logo.png",
    tag: "dsd-lamphun-queue-alert",
    renotify: true,
    requireInteraction: true,
    vibrate: [400, 150, 400, 150, 600],
    data: { url: window.location.href }
  };

  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === "function") {
        await registration.showNotification(title, options);
        return;
      }
    }
    new Notification(title, options);
  } catch {
    try {
      new Notification(title, options);
    } catch {}
  }
}

export function announceWithThaiFemaleVoice(messageText, chimeMode = "near") {
  playNotificationChime(chimeMode);
  if (!("speechSynthesis" in window)) return;

  const femaleVoice = alertState.cachedThaiFemaleVoice || selectClearThaiFemaleVoice();
  if (femaleVoice) alertState.cachedThaiFemaleVoice = femaleVoice;

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(messageText);
    utterance.lang = "th-TH";
    utterance.rate = 0.88;
    utterance.pitch = 1.08;
    if (femaleVoice) utterance.voice = femaleVoice;

    const speechDelay = chimeMode === "serving" ? 850 : 380;
    setTimeout(() => {
      try {
        window.speechSynthesis.resume();
        window.speechSynthesis.speak(utterance);
      } catch {}
    }, speechDelay);
  } catch {}
}

export function announceCalledBooking(booking) {
  const typeConfig = QUEUE_TYPES[booking.queue_type];
  if (!typeConfig) return;
  const spokenCode = formatQueueCodeForSpeech(booking.queue_code);
  const lastNameSpoken = booking.last_name && booking.last_name !== "-" ? ` ${booking.last_name}` : "";
  const speechText = `ขอเชิญหมายเลข ${spokenCode} คุณ ${booking.first_name}${lastNameSpoken} ที่${typeConfig.counterName} ค่ะ`;
  announceWithThaiFemaleVoice(speechText, "near");
}

export function stopRepeatingTurnAlert() {
  if (alertState.repeatAlertTimer) {
    clearInterval(alertState.repeatAlertTimer);
    alertState.repeatAlertTimer = null;
  }
  triggerDeviceVibration(0);
}

export function startRepeatingTurnAlert(maxRepeats = 2, intervalMs = 6000) {
  stopRepeatingTurnAlert();
  let repeatCount = 0;
  alertState.repeatAlertTimer = setInterval(() => {
    repeatCount += 1;
    triggerDeviceVibration([350, 150, 350]);
    playNotificationChime("serving");
    if (repeatCount >= maxRepeats) {
      stopRepeatingTurnAlert();
    }
  }, intervalMs);
}