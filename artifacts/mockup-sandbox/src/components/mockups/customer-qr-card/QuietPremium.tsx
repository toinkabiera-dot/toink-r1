export function QuietPremium() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: "32px 18px",
        background: "#e9ece7",
        color: "#222b29",
        fontFamily: "'DM Sans', 'Avenir Next', sans-serif",
      }}
    >
      <article
        style={{
          width: "min(100%, 390px)",
          minHeight: 670,
          boxSizing: "border-box",
          padding: "31px 30px 27px",
          borderRadius: 22,
          background: "#faf9f5",
          boxShadow: "0 22px 56px rgba(41, 54, 49, .12), 0 2px 8px rgba(41, 54, 49, .05)",
          display: "flex",
          flexDirection: "column",
          alignItems: "stretch",
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingBottom: 24,
            borderBottom: "1px solid #e8e7df",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <span
              aria-hidden="true"
              style={{
                width: 30,
                height: 30,
                borderRadius: 9,
                background: "#b64045",
                color: "#fffaf4",
                display: "grid",
                placeItems: "center",
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: "-.08em",
              }}
            >
              R1
            </span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: ".04em" }}>R1 REWARDS</div>
              <div style={{ marginTop: 2, fontSize: 10, color: "#858a83", letterSpacing: ".12em" }}>FUEL &amp; OIL</div>
            </div>
          </div>
          <span style={{ fontSize: 10, color: "#868a82", letterSpacing: ".12em", textTransform: "uppercase" }}>
            Member card
          </span>
        </header>

        <section style={{ paddingTop: 28, textAlign: "center" }}>
          <p
            style={{
              margin: "0 0 17px",
              color: "#737b72",
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: ".15em",
              textTransform: "uppercase",
            }}
          >
            Scan to earn &amp; redeem
          </p>
          <div
            style={{
              width: "min(100%, 276px)",
              boxSizing: "border-box",
              margin: "0 auto",
              padding: 14,
              background: "#fff",
              border: "1px solid #ebe9e1",
              borderRadius: 13,
            }}
          >
            <img
              src="/__mockup/images/customer-qr-card/demo-qr.png"
              alt="Customer loyalty QR code"
              style={{
                display: "block",
                width: "100%",
                height: "auto",
                imageRendering: "pixelated",
              }}
            />
          </div>
          <p style={{ margin: "14px 0 0", color: "#8a8e86", fontSize: 11, letterSpacing: ".02em" }}>
            Present this code at checkout
          </p>
        </section>

        <div style={{ marginTop: 25, borderTop: "1px solid #e8e7df" }} />

        <section style={{ paddingTop: 21 }}>
          <div style={{ color: "#8a8d84", fontSize: 10, fontWeight: 700, letterSpacing: ".16em", textTransform: "uppercase" }}>
            Card ID
          </div>
          <div
            style={{
              marginTop: 7,
              fontFamily: "'IBM Plex Mono', 'SFMono-Regular', monospace",
              fontSize: 15,
              fontWeight: 500,
              letterSpacing: ".015em",
              color: "#313936",
            }}
          >
            R1-1-DEM0123456
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 9 }}>
            <span style={{ color: "#8a8d84", fontSize: 10, fontWeight: 700, letterSpacing: ".13em" }}>PHONE</span>
            <span style={{ color: "#5f6963", fontSize: 13, letterSpacing: ".04em" }}>09xx xxx 0000</span>
          </div>
        </section>

        <footer
          style={{
            marginTop: "auto",
            paddingTop: 26,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div>
            <div style={{ color: "#8a8d84", fontSize: 10, fontWeight: 700, letterSpacing: ".14em", textTransform: "uppercase" }}>
              Member
            </div>
            <div style={{ marginTop: 5, color: "#27312d", fontSize: 20, fontWeight: 600, letterSpacing: "-.035em" }}>
              Demo Customer
            </div>
          </div>
          <span
            aria-hidden="true"
            style={{
              flex: "0 0 auto",
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: "#b64045",
              marginRight: 3,
            }}
          />
        </footer>
      </article>
    </main>
  );
}
