//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Router } from "express";
import { eq } from "drizzle-orm";
import { db, customersTable, stationsTable } from "@workspace/db";

const router = Router();

router.get("/:qrCode", async (req, res) => {
  const { qrCode } = req.params;

  const rows = await db
    .select({
      id: customersTable.id,
      fullName: customersTable.fullName,
      phone: customersTable.phone,
      points: customersTable.points,
      qrCode: customersTable.qrCode,
      stationName: stationsTable.name,
    })
    .from(customersTable)
    .leftJoin(stationsTable, eq(customersTable.stationId, stationsTable.id))
    .where(eq(customersTable.qrCode, qrCode))
    .limit(1);

  if (!rows[0]) {
    return res.status(404).send(notFoundHtml());
  }

  const customer = rows[0];
  return res.send(landingHtml(customer));
});

function notFoundHtml(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>R1 Loyalty — Not Found</title>
  <style>
    body { margin: 0; font-family: 'Inter', sans-serif; background: #F2F3F5; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
    .card { background: #F2F3F5; border-radius: 24px; padding: 40px 32px; text-align: center; box-shadow: 8px 8px 16px #d1d2d4, -8px -8px 16px #ffffff; max-width: 360px; }
    h1 { color: #F53838; font-size: 1.5rem; margin-bottom: 8px; }
    p { color: #6b7280; font-size: 0.95rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>QR Code Not Found</h1>
    <p>This QR code is not registered in the R1 Loyalty system.</p>
    <p style="margin-top:24px;font-size:0.8rem;color:#9ca3af;">Please approach station staff for assistance.</p>
  </div>
</body>
</html>`;
}

interface CustomerRow {
  id: number;
  fullName: string;
  phone: string;
  points: number;
  qrCode: string;
  stationName: string | null;
}

function landingHtml(c: CustomerRow): string {
  const pts = Number(c.points ?? 0).toLocaleString("en-PH", { maximumFractionDigits: 0 });
  const safeName = escHtml(c.fullName);
  const safePhone = escHtml(c.phone);
  const safeStation = escHtml(c.stationName ?? "R1 Fuel Station");
  const safeQr = escHtml(c.qrCode);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>R1 Loyalty — ${safeName}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;900&display=swap" rel="stylesheet" />
  <script src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js"></script>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', system-ui, sans-serif;
      background: #F2F3F5;
      min-height: 100vh;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 24px 16px 48px;
    }
    .container {
      width: 100%;
      max-width: 400px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .nm {
      background: #F2F3F5;
      border-radius: 20px;
      box-shadow: 8px 8px 18px #d1d2d4, -8px -8px 18px #ffffff;
    }
    .nm-inset {
      background: #F2F3F5;
      border-radius: 16px;
      box-shadow: inset 4px 4px 10px #d1d2d4, inset -4px -4px 10px #ffffff;
    }

    /* Logo */
    .logo-block {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 28px 24px 20px;
    }
    .logo-placeholder {
      width: 80px;
      height: 80px;
      border-radius: 20px;
      background: #F2F3F5;
      box-shadow: 6px 6px 14px #d1d2d4, -6px -6px 14px #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 12px;
    }
    .logo-placeholder svg { opacity: 0.25; }
    .brand-name {
      font-size: 1.3rem;
      font-weight: 900;
      color: #F53838;
      letter-spacing: -0.5px;
    }
    .station-name {
      font-size: 0.85rem;
      font-weight: 600;
      color: #6b7280;
      margin-top: 2px;
    }

    /* Info card */
    .info-card { padding: 20px 24px; }
    .label {
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #9ca3af;
      margin-bottom: 2px;
    }
    .value {
      font-size: 1rem;
      font-weight: 600;
      color: #1f2937;
    }
    .info-row { margin-bottom: 12px; }
    .info-row:last-child { margin-bottom: 0; }

    /* Points */
    .points-card {
      padding: 28px 24px;
      text-align: center;
    }
    .points-label {
      font-size: 0.75rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: #9ca3af;
      margin-bottom: 8px;
    }
    .points-value {
      font-size: 4rem;
      font-weight: 900;
      color: #F53838;
      line-height: 1;
      letter-spacing: -2px;
    }
    .points-unit {
      font-size: 0.9rem;
      font-weight: 600;
      color: #F53838;
      opacity: 0.7;
      margin-top: 4px;
    }

    /* QR */
    .qr-card {
      padding: 24px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }
    .qr-label {
      font-size: 0.7rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: #9ca3af;
    }
    #qr-canvas {
      padding: 12px;
      background: #F2F3F5;
      border-radius: 12px;
      box-shadow: inset 3px 3px 8px #d1d2d4, inset -3px -3px 8px #ffffff;
      pointer-events: none;
      user-select: none;
      -webkit-user-select: none;
    }
    .qr-code-text {
      font-size: 0.75rem;
      color: #9ca3af;
      font-family: monospace;
      letter-spacing: 0.05em;
    }

    /* Footer */
    .footer {
      text-align: center;
      padding: 8px 16px;
      font-size: 0.72rem;
      color: #9ca3af;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div class="container">

    <!-- Logo / Brand -->
    <div class="nm logo-block">
      <div class="logo-placeholder">
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect width="40" height="40" rx="10" fill="#F53838" fill-opacity="0.15"/>
          <path d="M20 8L32 14V26L20 32L8 26V14L20 8Z" stroke="#F53838" stroke-width="2.5" fill="none"/>
          <circle cx="20" cy="20" r="4" fill="#F53838"/>
        </svg>
      </div>
      <div class="brand-name">R1 Loyalty</div>
      <div class="station-name">${safeStation}</div>
    </div>

    <!-- Customer Info -->
    <div class="nm info-card">
      <div class="info-row">
        <div class="label">Customer Name</div>
        <div class="value">${safeName}</div>
      </div>
      <div class="info-row">
        <div class="label">Registered Mobile</div>
        <div class="value">${safePhone}</div>
      </div>
    </div>

    <!-- Points Balance -->
    <div class="nm points-card">
      <div class="points-label">⭐ Current Points Balance</div>
      <div class="points-value">${pts}</div>
      <div class="points-unit">loyalty points</div>
    </div>

    <!-- QR Code -->
    <div class="nm qr-card">
      <div class="qr-label">Loyalty QR Code</div>
      <div id="qr-canvas" aria-label="Loyalty QR Code"></div>
      <div class="qr-code-text">${safeQr}</div>
    </div>

    <!-- Footer -->
    <div class="footer">
      For inquiries, please approach station staff.
    </div>

  </div>

  <script>
    (function() {
      try {
        new QRCode(document.getElementById("qr-canvas"), {
          text: ${JSON.stringify(c.qrCode)},
          width: 200,
          height: 200,
          colorDark: "#1f2937",
          colorLight: "#F2F3F5",
          correctLevel: QRCode.CorrectLevel.M,
        });
      } catch(e) {
        document.getElementById("qr-canvas").textContent = ${JSON.stringify(c.qrCode)};
      }
    })();
  </script>
</body>
</html>`;
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export default router;
