//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
const posts = [
  {
    id: 1,
    tag: "Fuel Tips",
    title: "Top 5 Ways to Get More Points Every Fill-Up",
    snippet: "Did you know you can double your loyalty points on weekends? Here's how to maximize your rewards every time you visit R1 Gas.",
    date: "Aug 10, 2026",
    img: "https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=800&q=70",
    url: "https://r1loyalty.blogspot.com/",
  },
  {
    id: 2,
    tag: "Rewards",
    title: "New Branch Now Open in Davao — Earn Points There Too!",
    snippet: "We're excited to announce our newest R1 Gas station is officially open. All loyalty members can earn and redeem at the new location.",
    date: "Aug 5, 2026",
    img: "https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=800&q=70",
    url: "https://r1loyalty.blogspot.com/",
  },
];

export default function BlogOptionB() {
  return (
    <div style={{ width: 390, margin: "0 auto", background: "#f0f0f3", minHeight: "100vh", fontFamily: "'Segoe UI', sans-serif" }}>
      {/* LABEL */}
      <div style={{ background: "#1a1a1a", color: "#fff", textAlign: "center", padding: "8px", fontSize: 13, fontWeight: 700, letterSpacing: .5 }}>
        OPTION B — Opens full post in BROWSER
      </div>

      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a", display: "flex", alignItems: "center", gap: 6 }}>📰 Latest from Our Blog</div>

        {posts.map(p => (
          <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer"
            style={{ background: "#f0f0f3", borderRadius: 18, overflow: "hidden", boxShadow: "6px 6px 14px #d1d1d4, -4px -4px 10px #ffffff", cursor: "pointer", textDecoration: "none", display: "block", color: "inherit" }}>
            <img src={p.img} alt={p.title} style={{ width: "100%", height: 160, objectFit: "cover", display: "block" }} />
            <div style={{ padding: 14 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "#E31837", textTransform: "uppercase", letterSpacing: .5 }}>{p.tag}</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: "#1a1a1a", margin: "4px 0 6px", lineHeight: 1.35 }}>{p.title}</div>
              <div style={{ fontSize: 12, color: "#666", lineHeight: 1.5 }}>{p.snippet}</div>
              <div style={{ fontSize: 11, color: "#999", marginTop: 8 }}>R1 Loyalty Blog · {p.date}</div>
              <div style={{
                display: "inline-flex", alignItems: "center", gap: 4,
                fontSize: 11, fontWeight: 700, color: "#fff",
                background: "#E31837", borderRadius: 20, padding: "4px 10px", marginTop: 10
              }}>↗ Open in browser</div>
            </div>
          </a>
        ))}

        <div style={{ textAlign: "center", fontSize: 11, color: "#999", padding: 4 }}>
          🌐 Tapping a card opens the full post on your Blogger site
        </div>
      </div>
    </div>
  );
}
