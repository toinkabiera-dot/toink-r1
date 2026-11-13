const gold = "#d5b46a";

export function ModernLuxury() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
        padding: 24,
        background:
          "radial-gradient(ellipse at 50% 38%, #38302a 0%, #19191b 46%, #101113 100%)",
      }}
    >
      <article
        style={{
          position: "relative",
          width: "min(440px, 100%)",
          aspectRatio: "600 / 820",
          overflow: "hidden",
          borderRadius: 28,
          color: "#f6f0e3",
          background:
            "linear-gradient(145deg, #29231f 0%, #151617 48%, #211c18 100%)",
          boxShadow:
            "0 36px 90px rgba(0,0,0,.58), inset 0 0 0 1px rgba(255,255,255,.12)",
          fontFamily: "'DM Sans', sans-serif",
        }}
      >
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            inset: 12,
            border: `1px solid rgba(213,180,106,.58)`,
            borderRadius: 20,
            pointerEvents: "none",
          }}
        />
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            width: 300,
            height: 300,
            right: -145,
            top: 150,
            border: `1px solid rgba(213,180,106,.12)`,
            borderRadius: "50%",
            boxShadow: "0 0 0 28px rgba(213,180,106,.035), 0 0 0 58px rgba(213,180,106,.025)",
          }}
        />

        <div
          style={{
            position: "relative",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "26px 32px 22px",
          }}
        >
          <div
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              color: gold,
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: ".24em",
              textTransform: "uppercase",
            }}
          >
            <span>R1 Loyalty</span>
            <span style={{ opacity: 0.7 }}>Member since 2026</span>
          </div>

          <img
            src="/__mockup/images/customer-qr-card/r1-logo.png"
            alt="R1 Fuel/Oil"
            style={{
              width: 62,
              height: 62,
              objectFit: "contain",
              marginTop: 12,
              filter: "drop-shadow(0 8px 18px rgba(0,0,0,.35))",
            }}
          />

          <p
            style={{
              margin: "12px 0 3px",
              color: "#bda36c",
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: ".3em",
              textTransform: "uppercase",
            }}
          >
            Private member card
          </p>
          <h1
            style={{
              margin: 0,
              color: "#fffaf0",
              fontFamily: "'Playfair Display', Georgia, serif",
              fontSize: "clamp(25px, 7vw, 34px)",
              fontWeight: 500,
              letterSpacing: ".01em",
              textAlign: "center",
            }}
          >
            Sample Member
          </h1>
          <p
            style={{
              margin: "5px 0 14px",
              color: "#c7c0b4",
              fontSize: 13,
              letterSpacing: ".08em",
            }}
          >
            09xx xxx 4567
          </p>

          <div
            style={{
              position: "relative",
              width: "min(220px, 68%)",
              aspectRatio: "1",
              display: "grid",
              placeItems: "center",
              padding: 13,
              borderRadius: 22,
              background:
                "linear-gradient(135deg, #f1dfae 0%, #aa8548 50%, #e4cc8c 100%)",
              boxShadow: "0 12px 35px rgba(0,0,0,.4)",
            }}
          >
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "grid",
                placeItems: "center",
                borderRadius: 13,
                background: "#fff",
              }}
            >
              <img
                src="/__mockup/images/customer-qr-card/demo-qr.png"
                alt="Scannable sample QR code for card ID R1-1-DEMO123456"
                style={{ width: "91%", height: "91%", imageRendering: "pixelated" }}
              />
            </div>
          </div>

          <div style={{ marginTop: 12, textAlign: "center" }}>
            <p
              style={{
                margin: 0,
                color: "#bda36c",
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: ".28em",
                textTransform: "uppercase",
              }}
            >
              Card ID
            </p>
            <p
              style={{
                margin: "5px 0 0",
                color: "#f8f3e7",
                fontFamily: "'Geist Mono', monospace",
                fontSize: 13,
                letterSpacing: ".08em",
              }}
            >
              R1-1-DEMO123456
            </p>
          </div>

          <div
            style={{
              marginTop: "auto",
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderTop: "1px solid rgba(213,180,106,.34)",
              paddingTop: 11,
              color: "#b8ad98",
              fontSize: 9,
              letterSpacing: ".16em",
              textTransform: "uppercase",
            }}
          >
            <span>NDF &amp; Sons Corp.</span>
            <span style={{ color: gold }}>Scan to earn</span>
          </div>
        </div>
      </article>
    </main>
  );
}
