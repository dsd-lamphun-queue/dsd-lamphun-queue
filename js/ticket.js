/* ============================================================================
 * E-TICKET QR CODE & SAVE IMAGE SERVICE (MODERN DSD BLUE & GOLD THEME)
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
    colorDark: "#0b3f6d",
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

  // พื้นหลังนอกบัตร (ตรงกับ --bg-page)
  ctx.fillStyle = "#f4f7fb";
  ctx.fillRect(0, 0, width, height);

  const cardX = 50;
  const cardY = 48;
  const cardW = width - 100;
  const cardH = height - 96;
  const cardRadius = 36;
  const dividerY = cardY + 628;

  // เงาใต้ตัวบัตร
  ctx.save();
  ctx.shadowColor = "rgba(11, 63, 109, 0.14)";
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardRadius);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardRadius);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.clip();

  // แถบหัวบัตรไล่เฉดสีฟ้า DSD
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + 230);
  headerGrad.addColorStop(0, "#064b83");
  headerGrad.addColorStop(0.55, "#01589f");
  headerGrad.addColorStop(1, "#006ec4");
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, cardY, cardW, 230);

  // แถบเส้นสีทองคาดใต้หัวบัตร
  const goldGrad = ctx.createLinearGradient(cardX, cardY + 230, cardX + cardW, cardY + 230);
  goldGrad.addColorStop(0, "#fbbf24");
  goldGrad.addColorStop(1, "#f59e0b");
  ctx.fillStyle = goldGrad;
  ctx.fillRect(cardX, cardY + 230, cardW, 8);

  // โลโก้หน่วยงาน (ทรงสี่เหลี่ยมมุมโค้งขอบทองเข้ากับ Header ใหม่)
  const logoImg = await loadImageSafely("./logo.png");
  if (logoImg) {
    const logoBoxSize = 96;
    const logoBoxX = cardX + 46;
    const logoBoxY = cardY + 67;
    ctx.save();
    drawRoundedRectPath(ctx, logoBoxX, logoBoxY, logoBoxSize, logoBoxSize, 24);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#fbbf24";
    ctx.stroke();
    ctx.clip();
    ctx.drawImage(logoImg, logoBoxX + 8, logoBoxY + 8, logoBoxSize - 16, logoBoxSize - 16);
    ctx.restore();
  }

  // ข้อความส่วนหัวบัตร
  const textLeft = logoImg ? cardX + 166 : cardX + 52;
  const headerTextMaxW = cardX + cardW - textLeft - 36;

  ctx.fillStyle = "#fde68a";
  ctx.font = "600 22px 'Prompt', 'Sarabun', sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("บัตรคิวอิเล็กทรอนิกส์ (E-TICKET)", textLeft, cardY + 86, headerTextMaxW);

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 32px 'Prompt', sans-serif";
  ctx.fillText("สำนักงานพัฒนาฝีมือแรงงานลำพูน", textLeft, cardY + 132, headerTextMaxW);

  ctx.fillStyle = "#e0effe";
  ctx.font = "500 22px 'Prompt', 'Sarabun', sans-serif";
  ctx.fillText(
    `วันที่ ${formatThaiDateShort()} • ${typeConfig.shortLabel}`,
    textLeft,
    cardY + 174,
    headerTextMaxW
  );

  // ส่วนหมายเลขคิว
  const bodyTextMaxW = cardW - 88;
  ctx.textAlign = "center";

  ctx.fillStyle = "#64748b";
  ctx.font = "600 26px 'Prompt', 'Sarabun', sans-serif";
  ctx.fillText("หมายเลขคิวของท่าน", width / 2, cardY + 314);

  ctx.fillStyle = "#0b3f6d";
  ctx.font = "800 156px 'Prompt', sans-serif";
  ctx.fillText(ticket.queue_code, width / 2, cardY + 462, bodyTextMaxW);

  ctx.fillStyle = "#334155";
  ctx.font = "600 27px 'Prompt', 'Sarabun', sans-serif";
  const holderLine = ticket.first_name
    ? `ผู้รับบริการ: คุณ ${ticket.first_name} ${ticket.last_name === "-" ? "" : ticket.last_name}`
    : typeConfig.label;
  ctx.fillText(holderLine.trim(), width / 2, cardY + 522, bodyTextMaxW);

  // ป้ายชื่อช่องบริการพื้นฟ้าอ่อน
  ctx.font = "600 23px 'Prompt', 'Sarabun', sans-serif";
  const counterText = typeConfig.counterName || "";
  if (counterText) {
    const measuredW = ctx.measureText(counterText).width;
    const pillW = Math.min(measuredW + 52, bodyTextMaxW);
    const pillH = 46;
    const pillX = (width - pillW) / 2;
    const pillY = cardY + 548;

    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 23);
    ctx.fillStyle = "#f0f7ff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#bae0fd";
    ctx.stroke();

    ctx.fillStyle = "#01589f";
    ctx.fillText(counterText, width / 2, pillY + 31, pillW - 28);
  }

  // เส้นปรุรอยฉีกบัตร
  ctx.save();
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(cardX + 36, dividerY);
  ctx.lineTo(cardX + cardW - 36, dividerY);
  ctx.stroke();
  ctx.restore();

  // กล่อง QR Code
  const qrSize = 270;
  const qrBoxSize = qrSize + 44;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = dividerY + 48;

  ctx.save();
  ctx.shadowColor = "rgba(15, 23, 42, 0.06)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 24);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 24);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#e2e8f0";
  ctx.stroke();

  const qrSourceCanvas = document.querySelector("#ticket-qr-holder canvas");
  const qrSourceImg = document.querySelector("#ticket-qr-holder img");
  if (qrSourceCanvas) {
    ctx.drawImage(qrSourceCanvas, qrBoxX + 22, qrBoxY + 22, qrSize, qrSize);
  } else if (qrSourceImg && qrSourceImg.complete) {
    ctx.drawImage(qrSourceImg, qrBoxX + 22, qrBoxY + 22, qrSize, qrSize);
  }

  // ข้อความท้ายบัตร
  ctx.fillStyle = "#334155";
  ctx.font = "600 23px 'Prompt', 'Sarabun', sans-serif";
  ctx.fillText(
    "สแกน QR Code เพื่อเปิดติดตามสถานะคิวแบบเรียลไทม์",
    width / 2,
    qrBoxY + qrSize + 92,
    bodyTextMaxW
  );

  ctx.fillStyle = "#64748b";
  ctx.font = "500 20px 'Prompt', 'Sarabun', sans-serif";
  ctx.fillText(
    "กรุณาแสดงบัตรคิวนี้ต่อเจ้าหน้าที่เมื่อถึงลำดับของท่าน",
    width / 2,
    qrBoxY + qrSize + 130,
    bodyTextMaxW
  );

  ctx.restore();

  // เส้นขอบบัตรด้านนอก
  drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, cardRadius);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#bae0fd";
  ctx.stroke();

  // รอยเว้าครึ่งวงกลมซ้าย–ขวาตรงเส้นปรุ
  [cardX, cardX + cardW].forEach((cx) => {
    ctx.beginPath();
    ctx.arc(cx, dividerY, 22, 0, Math.PI * 2);
    ctx.fillStyle = "#f4f7fb";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#bae0fd";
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
