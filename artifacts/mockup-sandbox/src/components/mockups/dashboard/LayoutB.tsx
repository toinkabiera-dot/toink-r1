//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { Search, UserPlus, QrCode, History, Gauge, BarChart3, ChevronRight, ArrowUpDown, Zap } from "lucide-react";

const css = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;900&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: #e8eaf0; font-family: 'Inter', sans-serif; }
  .neu { background: #e8eaf0; border-radius: 20px; box-shadow: 8px 8px 16px #c5c7cc, -8px -8px 16px #ffffff; }
  .neu-inset { background: #e8eaf0; border-radius: 16px; box-shadow: inset 6px 6px 12px #c5c7cc, inset -6px -6px 12px #ffffff; }
  .primary-glow { box-shadow: 0 0 30px rgba(229,62,62,0.5), 10px 10px 24px #c5c7cc, -10px -10px 24px #ffffff; }
  .header-neu { background: #e8eaf0; box-shadow: 0 4px 16px #c5c7cc, 0 -2px 8px #ffffff; }
`;

const shortcuts = [
  { icon: <UserPlus size={20} color="#e53e3e" />, label: "Add\nCustomer" },
  { icon: <History size={20} color="#e53e3e" />, label: "History" },
  { icon: <Gauge size={20} color="#e53e3e" />, label: "Fuel\nLevel" },
  { icon: <BarChart3 size={20} color="#e53e3e" />, label: "Performance" },
];

const customers = [
  { name: "Maria Santos",  phone: "+63 917 123 4567", pts: "1,240.500", initial: "M" },
  { name: "Juan dela Cruz", phone: "+63 918 765 4321", pts: "875.250",  initial: "J" },
  { name: "Ana Reyes",     phone: "+63 919 222 3333", pts: "432.000",  initial: "A" },
  { name: "Carlo Lim",    phone: "+63 920 444 5555", pts: "198.750",  initial: "C" },
];

export function LayoutB() {
  return (
    <>
      <style>{css}</style>
      <div style={{ minHeight: "100vh", background: "#e8eaf0", display: "flex", flexDirection: "column" }}>

        {/* ── Facebook-style sticky top bar ── */}
        <div className="header-neu" style={{ padding: "14px 18px 10px", display: "flex", alignItems: "center", justifyContent: "space-between", position: "sticky", top: 0, zIndex: 10 }}>
          <div>
            <p style={{ fontSize: 9, fontWeight: 800, letterSpacing: 2.5, textTransform: "uppercase", color: "#a0aec0" }}>STATION</p>
            <p style={{ fontSize: 20, fontWeight: 900, color: "#1a202c" }}>Demo Station</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="neu" style={{ width: 38, height: 38, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Zap size={18} color="#e53e3e" />
            </div>
            <div className="neu" style={{ width: 38, height: 38, borderRadius: "50%", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 18 }}>⛽</span>
            </div>
          </div>
        </div>

        {/* ── Hero Scan Button — Facebook "Create Post" card style ── */}
        <div style={{ padding: "16px 16px 10px" }}>
          <div className="neu" style={{ borderRadius: 24, padding: "20px 16px", display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#a0aec0", letterSpacing: 1.5, textTransform: "uppercase" }}>MAIN ACTION</div>
            <button
              className="primary-glow"
              style={{
                width: 136, height: 136, borderRadius: "50%",
                background: "linear-gradient(135deg, #e53e3e 0%, #c53030 100%)",
                border: "none", cursor: "pointer",
                display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                gap: 6,
              }}
            >
              <QrCode size={48} color="#ffffff" />
              <span style={{ fontSize: 13, fontWeight: 900, color: "#ffffff", letterSpacing: 0.3 }}>Find / Scan</span>
            </button>
          </div>
        </div>

        {/* ── Facebook "shortcuts" row ── */}
        <div style={{ padding: "0 16px 12px" }}>
          <div className="neu" style={{ borderRadius: 20, padding: "12px 8px", display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 0 }}>
            {shortcuts.map((s, i) => (
              <button key={i} style={{
                border: "none", background: "none", cursor: "pointer",
                display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: "6px 4px",
              }}>
                <div style={{
                  width: 46, height: 46, borderRadius: 14,
                  background: "rgba(229,62,62,0.10)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  {s.icon}
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, color: "#1a202c", textAlign: "center", lineHeight: 1.3, whiteSpace: "pre-line" }}>
                  {s.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* ── Divider ── */}
        <div style={{ height: 1, margin: "0 16px 12px", background: "linear-gradient(90deg, transparent, #c5c7cc, transparent)" }} />

        {/* ── Search (Facebook-style rounded pill) ── */}
        <div style={{ padding: "0 16px 10px" }}>
          <div className="neu-inset" style={{ display: "flex", alignItems: "center", height: 44, borderRadius: 22, padding: "0 16px", gap: 10 }}>
            <Search size={16} color="#718096" />
            <span style={{ fontSize: 13, color: "#a0aec0", fontWeight: 500 }}>Search name or phone…</span>
          </div>
        </div>

        {/* ── Customers header ── */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "2px 20px 10px" }}>
          <span style={{ fontSize: 15, fontWeight: 900, color: "#1a202c" }}>Customers</span>
          <button style={{ display: "flex", alignItems: "center", gap: 4, border: "none", background: "none", cursor: "pointer", color: "#718096", fontSize: 11, fontWeight: 600 }}>
            <ArrowUpDown size={12} /> Sort
          </button>
        </div>

        {/* ── Customer Feed (Facebook post cards) ── */}
        <div style={{ padding: "0 16px 24px", display: "flex", flexDirection: "column", gap: 10 }}>
          {customers.map((c, i) => (
            <button key={i} className="neu" style={{
              border: "none", cursor: "pointer",
              padding: "14px 16px",
              display: "flex", alignItems: "center", justifyContent: "space-between",
              borderRadius: 20, background: "#e8eaf0", width: "100%",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                {/* Avatar circle */}
                <div style={{
                  width: 44, height: 44, borderRadius: "50%",
                  background: "linear-gradient(135deg, #e53e3e, #c53030)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontWeight: 900, fontSize: 17, color: "#fff", flexShrink: 0,
                  boxShadow: "3px 3px 8px #c5c7cc, -2px -2px 6px #ffffff",
                }}>
                  {c.initial}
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
