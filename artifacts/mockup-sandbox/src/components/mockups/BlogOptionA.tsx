//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useState } from "react";

const posts = [
  {
    id: 1,
    tag: "Fuel Tips",
    title: "Top 5 Ways to Get More Points Every Fill-Up",
    snippet: "Did you know you can double your loyalty points on weekends? Here's how to maximize your rewards every time you visit R1 Gas.",
    date: "Aug 10, 2026",
    img: "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=800&q=70",
    body: [
      "At R1 Gas, we believe every peso you spend should work harder for you. That's why we built the R1 Loyalty Program — so you earn real rewards every time you fill up.",
      "1. Fill up on weekends. Every Saturday and Sunday, points are doubled automatically. No code needed — just enter your phone number at the pump.",
      "2. Refer a friend. When someone you refer makes their first fill-up, you both get bonus points. Share your referral link from the Rewards tab.",
      "3. Top up your tank, don't half-fill. Points are awarded per liter, so a full tank always earns more than two half-tanks.",
      "4. Check for promo days. We run bonus-point promotions on holidays and station anniversaries. Watch your notifications so you never miss one.",
      "5. Redeem wisely. Saving up to Gold or Diamond tier unlocks higher redemption values — check the Rewards tab to see your tier.",
    ],
  },
  {
    id: 2,
    tag: "Rewards",
    title: "New Branch Now Open in Davao — Earn Points There Too!",
    snippet: "We're excited to announce our newest R1 Gas station is officially open. All loyalty members can earn and redeem at the new location.",
    date: "Aug 5, 2026",
    img: "https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=800&q=70",
    body: [
      "Great news for our Davao customers! R1 Gas has officially opened its newest station, and your loyalty points work there from day one.",
      "Whether you're filling up diesel or premium, every liter earns you the same points as our other branches. Your account is already linked — just enter your number at the counter.",
      "Visit us at the new Davao branch and enjoy the same quality fuel and service you've come to expect from R1 Gas.",
    ],
  },
];

export default function BlogOptionA() {
  const [open, setOpen] = useState<typeof posts[0] | null>(null);

  return (
    <div style={{ width: 390, margin: "0 auto", background: "#f0f0f3", minHeight: "100vh", fontFamily: "'Segoe UI', sans-serif", position: "relative", overflowX: "hidden" }}>
      {/* LABEL */}
      <div style={{ background: "#E31837", color: "#fff", textAlign: "center", padding: "8px", fontSize: 13, fontWeight: 700, letterSpacing: .5 }}>
        OPTION A — Opens full post INSIDE the app
      </div>

      {/* CARD LIST */}
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", display: "flex", alignItems: "center", gap: 6 }}>📰 Latest from Our Blog</div>

        {posts.map(p => (
          <div key={p.id} onClick={() => setOpen(p)}
            style={{ background: "#f0f0f3", borderRadius: 18, overflow: "hidden", boxShadow: "6px 6px 14px #d1d1d4, -4px -4px 10px #ffffff", cursor: "pointer" }}>
            <img src={p.img} alt={p.title} style={{ width: "100%", height: 160, objectFit: "cover", display: "block" }} />
            <div style={{ padding: 14 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#E31837", textTransform: "uppercase", letterSpacing: .5 }}>{p.tag}</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#1a1a1a", margin: "4px 0 6px", lineHeight: 1.35 }}>{p.title}</div>
              <div style={{ fontSize: 12, color: "#666", lineHeight: 1.5 }}>{p.snippet}</div>
              <div style={{ fontSize: 11, color: "#999", marginTop: 8 }}>R1 Loyalty Blog · {p.date}</div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#E31837", marginTop: 8 }}>Read full article →</div>
            </div>
          </div>
        ))}
      </div>

      {/* FULL POST READER */}
      {open && (
        <div style={{
          position: "absolute", inset: 0, background: "#f0f0f3", zIndex: 10,
          display: "flex", flexDirection: "column", overflowY: "auto",
          animation: "slideIn .25s ease"
        }}>
          <style>{`@keyframes slideIn { from { transform: translateX(100%) } to { transform: translateX(0) } }`}</style>
          {/* Top bar */}
          <div style={{
            position: "sticky", top: 0, background: "#f0f0f3", zIndex: 1,
            padding: "14px 16px", display: "flex", alignItems: "center", gap: 10,
            boxShadow: "0 2px 8px rgba(0,0,0,.06)"
          }}>
            <button onClick={() => setOpen(null)} style={{
              width: 36, height: 36, borderRadius: "50%", border: "none", cursor: "pointer",
              background: "#f0f0f3", boxShadow: "3px 3px 8px #d1d1d4, -2px -2px 6px #ffffff",
              fontSize: 18, display: "flex", alignItems: "center", justifyContent: "center"
            }}>←</button>
            <span style={{ fontSize: 14, fontWeight: 700, color: "#1a1a1a" }}>Blog Post</span>
          </div>
          {/* Cover image */}
          <img src={open.img} alt={open.title} style={{ width: "100%", height: 220, objectFit: "cover", display: "block" }} />
          {/* Content */}
          <div style={{ padding: "20px 18px" }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#E31837", textTransform: "uppercase" }}>{open.tag}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: "#1a1a1a", margin: "8px 0 6px", lineHeight: 1.3 }}>{open.title}</div>
            <div style={{ fontSize: 11, color: "#999", marginBottom: 16 }}>R1 Loyalty Blog · {open.date}</div>
            {open.body.map((para, i) => (
              <p key={i} style={{ fontSize: 13.5, color: "#444", lineHeight: 1.75, marginBottom: 12 }}>{para}</p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
