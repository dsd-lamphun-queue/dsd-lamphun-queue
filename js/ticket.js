/* ============================================================================
 * E-TICKET QR CODE & SAVE IMAGE SERVICE
 * ========================================================================== */

import { QUEUE_TYPES } from "./config.js";
import { getPageUrl, formatThaiDateShort, showToast } from "./utils.js";

let lastRenderedQrKey = "";

export function resetRenderedTicketQrCache() {
  lastRenderedQrKey = "";
}

export function buildTicketTrackingUrl(ticket, todayKey) {
  const params = new URLSearchParams({
    q: ticket.queue_code,
    t: ticket.queue_type,
    n: String(ticket.order_number),
    d: todayKey
  });
  return `${getPageUrl("index.html")}?${params.toString()}`;
}

export function renderTicketQrCode(ticket, todayKey) {
  const qrKey = `${ticket.queue_code}_${ticket.queue_type}_${todayKey}`;
  if (lastRenderedQrKey === qrKey) return;
  lastRenderedQrKey = qrKey;

  const holder = document.getElementById("ticket-qr-holder");
  if (!holder || typeof QRCode === "undefined") return;

  holder.innerHTML = "";
  new QRCode(holder, {
    text: buildTicketTrackingUrl(ticket, todayKey),
    width: 136,
    height: 136,
    colorDark: "#240a42",
    colorLight: "#ffffff"
  });
}

function loadImageSafely(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRectPath(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

export async function saveTicketAsImage(ticket, todayKey) {
  if (!ticket) return;
  const typeConfig = QUEUE_TYPES[ticket.queue_type];
  if (!typeConfig) return;

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const width = 900;
  const height = 1260;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#f4f1f8";
  ctx.fillRect(0, 0, width, height);

  const cardX = 50;
  const cardY = 48;
  const cardW = width - 100;
  const cardH = height - 96;

  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.clip();

  const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 230);
  grad.addColorStop(0, "#240a42");
  grad.addColorStop(1, "#5b2191");
  ctx.fillStyle = grad;
  ctx.fillRect(cardX, cardY, cardW, 230);

  ctx.fillStyle = "#d4a017";
  ctx.fillRect(cardX, cardY + 230, cardW, 8);

  const logoImg = await loadImageSafely("./logo.png");
  if (logoImg) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cardX + 94, cardY + 115, 50, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#eab83a";
    ctx.stroke();
    ctx.clip();
    ctx.drawImage(logoImg, cardX + 52, cardY + 73, 84, 84);
    ctx.restore();
  }

  const textLeft = logoImg ? cardX + 166 : cardX + 56;
  ctx.fillStyle = "#f6e7b8";
  ctx.font = "600 22px 'Sarabun', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("บัตรคิวอิเล็กทรอนิกส์ (E-TICKET)", textLeft, cardY + 86);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 32px 'Prompt', sans-serif";
  ctx.fillText("สำนักงานพัฒนาฝีมือแรงงานลำพูน", textLeft, cardY + 132);

  ctx.fillStyle = "#e8ddf7";
  ctx.font = "500 23px 'Sarabun', sans-serif";
  ctx.fillText(`วันที่ ${formatThaiDateShort()} • ${typeConfig.shortLabel}`, textLeft, cardY + 174);

  ctx.textAlign = "center";
  ctx.fillStyle = "#6e637f";
  ctx.font = "700 26px 'Sarabun', sans-serif";
  ctx.fillText("หมายเลขคิวของท่าน", width / 2, cardY + 318);

  ctx.fillStyle = "#36105e";
  ctx.font = "800 156px 'Prompt', sans-serif";
  ctx.fillText(ticket.queue_code, width / 2, cardY + 468);

  ctx.fillStyle = "#423752";
  ctx.font = "700 28px 'Sarabun', sans-serif";
  const holderLine = ticket.first_name
    ? `ผู้รับบริการ: คุณ ${ticket.first_name} ${ticket.last_name === "-" ? "" : ticket.last_name}`
    : typeConfig.label;
  ctx.fillText(holderLine.trim(), width / 2, cardY + 530);

  ctx.fillStyle = "#5b2191";
  ctx.font = "600 24px 'Sarabun', sans-serif";
  ctx.fillText(typeConfig.counterName, width / 2, cardY + 572);

  const dividerY = cardY + 628;
  ctx.save();
  ctx.strokeStyle = "#d8cee6";
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(cardX + 36, dividerY);
  ctx.lineTo(cardX + cardW - 36, dividerY);
  ctx.stroke();
  ctx.restore();

  const qrSize = 270;
  const qrBoxX = (width - (qrSize + 44)) / 2;
  const qrBoxY = dividerY + 48;
  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrSize + 44, qrSize + 44, 22);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#e8e1f2";
  ctx.stroke();

  const qrSourceCanvas = document.querySelector("#ticket-qr-holder canvas");
  const qrSourceImg = document.querySelector("#ticket-qr-holder img");
  if (qrSourceCanvas) {
    ctx.drawImage(qrSourceCanvas, qrBoxX + 22, qrBoxY + 22, qrSize, qrSize);
  } else if (qrSourceImg && qrSourceImg.complete) {
    ctx.drawImage(qrSourceImg, qrBoxX + 22, qrBoxY + 22, qrSize, qrSize);
  }

  ctx.fillStyle = "#423752";
  ctx.font = "700 24px 'Sarabun', sans-serif";
  ctx.fillText("สแกน QR Code เพื่อเปิดติดตามสถานะคิวแบบเรียลไทม์", width / 2, qrBoxY + qrSize + 92);

  ctx.fillStyle = "#6e637f";
  ctx.font = "500 21px 'Sarabun', sans-serif";
  ctx.fillText("กรุณาแสดงบัตรคิวนี้ต่อเจ้าหน้าที่เมื่อถึงลำดับของท่าน", width / 2, qrBoxY + qrSize + 130);

  ctx.restore();

  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#5b2191";
  ctx.stroke();

  [cardX, cardX + cardW].forEach((cx) => {
    ctx.beginPath();
    ctx.arc(cx, cardY + 628, 22, 0, Math.PI * 2);
    ctx.fillStyle = "#f4f1f8";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#5b2191";
    ctx.stroke();
  });

  const filename = `DSD_Ticket_${ticket.queue_code}_${todayKey}.png`;
  canvas.toBlob((blob) => {
    if (!blob) {
      showToast("ไม่สามารถสร้างไฟล์ภาพบัตรคิวได้");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(`บันทึกภาพบัตรคิว ${ticket.queue_code} เรียบร้อยแล้ว`);
  }, "image/png");
}