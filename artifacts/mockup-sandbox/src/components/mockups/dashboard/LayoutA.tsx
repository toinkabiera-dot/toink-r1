//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Search, UserPlus, QrCode, History, Gauge, BarChart3, ChevronRight, ArrowUpDown } from "lucide-react";

// ── Shared neumorphic design tokens matching R1 Loyalty color scheme ───────
// Background: #e8eaf0  Primary: #e53e3e (red)  Text: #1a202c

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;900&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #e8eaf0; font-family: 'Inter', sans-serif; }
  .neu { background: #e8eaf0; border-radius: 20px; box-shadow: 8px 8px 16px #c5c7cc, -8px -8px 16px #ffffff; }
  .neu-inset { background: #e8eaf0; border-radius: 16px; box-shadow: inset 6px 6px 12px #c5c7cc, inset -6px -6px 12px #ffffff; }
  .neu-circle { background: #e8eaf0; border-radius: 50%; box-shadow: 10px 10px 20px #c5c7cc, -10px -10px 20px #ffffff; }
  .primary { color: #e53e3e; }
  .primary-bg { background: #e53e3e; }
  .primary-glow { box-shadow: 0 0 24px rgba(229,62,62,0.45), 8px 8px 20px #c5c7cc, -8px -8px 20px #ffffff; }
  .muted { color: #718096; }
  .fg { color: #1a202c; }
`;

const customers = [
  { name: "Maria Santos", phone: "+63 917 123 4567", pts: "1,240.500" },
  { name: "Juan dela Cruz", phone: "+63 918 765 4321", pts: "875.250" },
  { name: "Ana Reyes",     phone: "+63 919 222 3333", pts: "432.000" },
  { name: "Carlo Lim",    phone: "+63 920 444 5555", pts: "198.750" },
];

export function LayoutA() {
  return (
    <>
      <style>{css}</style>
      <div style={{ minHeight: "100vh", background: "#e8eaf0", display: "flex", flexDirection: "column", padding: "0 0 24px" }}>

        {/* ── Top Header ── */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 20px 12px" }}>
          <div>
            <p style={{ fontSize: 10, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", color: "#718096" }}>STATION</p>
            <p style={{ fontSize: 22, fontWeight: 900, color: "#1a202c", lineHeight: 1.2 }}>Demo Station</p>
          </div>
          <div className="neu" style={{ width: 48, height: 48, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 14 }}>
            <span style={{ fontSize: 20 }}>⛽</span>
          </div>
        </div>

        {/* ── Hero: Find / Scan (LARGE, CENTERED) ── */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "12px 20px 20px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#718096", letterSpacing: 1, textTransform: "uppercase", marginBottom: 14 }}>Main Action</div>
          <button
            className="neu primary-glow"
            style={{
              width: 160, height: 160, borderRadius: "50%",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              border: "none", cursor: "pointer", gap: 8,
              transition: "all 0.2s",
            }}
          >
            <QrCode size={56} color="#e53e3e" />
            <span style={{ fontSize: 14, fontWeight: 900, color: "#e53e3e" }}>Find / Scan</span>
          </button>
        </div>

        {/* ── Quick Action Row: Add Customer + 3 others ── */}
        <div style={{ padding: "0 16px 16px", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10 }}>
          {[
            { icon: <UserPlus size={22} color="#e53e3e" />, label: "Add\nCustomer" },
            { icon: <History size={22} color="#e53e3e" />, label: "History" },
            { icon: <Gauge size={22} color="#e53e3e" />, label: "Fuel\nLevel" },
            { icon: <BarChart3 size={22} color="#e53e3e" />, label: "Performance" },
          ].map((item, i) => (
            <button key={i} className="neu" style={{
              border: "none", cursor: "pointer", padding: "12px 6px",
              display: "flex", flexDirection: "column", alignItems: "center", gap: 8,
              borderRadius: 18, background: "#e8eaf0",
            }}>
              <div style={{
                width: 44, height: 44, borderRadius: "50%",
                background: "rgba(229,62,62,0.10)",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                {item.icon}
              </div>
              <span style={{ fontSize: 10, fontWeight: 700, color: "#1a202c", textAlign: "center", lineHeight: 1.3, whiteSpace: "pre-line" }}>
                {item.label}
              </span>
            </button>
          ))}
        </div>

        {/* ── Search Bar ── */}
        <div style={{ padding: "0 16px 12px", position: "relative" }}>
          <div className="neu-inset" style={{ display: "flex", alignItems: "center", height: 48, borderRadius: 24, padding: "0 16px", gap: 10 }}>
            <Search size={18} color="#718096" />
            <span style={{ fontSize: 14, color: "#a0aec0", fontWeight: 500 }}>Search name or phone…</span>
          </div>
        </div>

        {/* ── Customers Label ── */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 20px 10px" }}>
          <span style={{ fontSize: 16, fontWeight: 900, color: "#1a202c" }}>Customers</span>
          <button style={{ display: "flex", alignItems: "center", gap: 4, border: "none", background: "none", cursor: "pointer", color: "#718096", fontSize: 12, fontWeight: 600 }}>
            <ArrowUpDown size={13} /> Sort
          </button>
        </div>

        {/* ── Customer Feed ── */}
        <div style={{ padding: "0 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          {customers.map((c, i) => (
            <button key={i} className="neu" style={{
              border: "none", cursor: "pointer", padding: "14px 16px",
              display: "flex", alignItems: "center", justifyContent: "space-between",
              borderRadius: 20, background: "#e8eaf0", width: "100%",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{
                  width: 42, height: 42, borderRadius: "50%",
                  background: "rgba(229,62,62,0.12)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontWeight: 900, fontSize: 16, color: "#e53e3e", flexShrink: 0,
                }}>
                  {c.name[0]}
                </div>
                <div style={{ textAlign: "left" }}>
                  <div style={{ fontWeight: 700, fontSize: 14, color: "#1a202c" }}>{c.name}</div>
                  <div style={{ fontSize: 11, color: "#718096" }}>{c.phone}</div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontWeight: 900, fontSize: 15, color: "#e53e3e" }}>{c.pts}</div>
                  <div style={{ fontSize: 9, fontWeight: 700, color: "#718096", textTransform: "uppercase", letterSpacing: 1 }}>pts</div>
                </div>
                <ChevronRight size={16} color="#a0aec0" />
              </div>
            </button>
          ))}
        </div>

      </div>
    </>
  );
}
