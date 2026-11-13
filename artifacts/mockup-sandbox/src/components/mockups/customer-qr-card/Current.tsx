export function Current() {
  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background: "#e9ebef",
      }}
    >
      <img
        src="/__mockup/images/customer-qr-card/current-card.png"
        alt="Current R1 customer QR card design"
        style={{
          display: "block",
          width: "min(420px, 100%)",
          height: "auto",
          boxShadow: "0 28px 70px rgba(20, 24, 32, .22)",
        }}
      />
    </main>
  );
}
