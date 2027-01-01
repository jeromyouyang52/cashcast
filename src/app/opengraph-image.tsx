import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const alt = "Cashcast — Daily Safe-to-Spend & Cashflow Weather Forecast";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  const days = [
    { label: "Today", temp: "$68", bg: "#fff6df", color: "#9c6200", status: "Sunny" },
    { label: "Tomorrow", temp: "$68", bg: "#fff6df", color: "#9c6200", status: "Sunny" },
    { label: "Thu", temp: "$54", bg: "#f1f2f4", color: "#4b5563", status: "Cloudy" },
    { label: "Fri · Rent", temp: "$140", bg: "#e7f0fd", color: "#1d4ed8", status: "Rain" },
    { label: "Mon · Pay", temp: "$1,420", bg: "#fff6df", color: "#9c6200", status: "Sunny" },
  ];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(155deg, #fffdf7 0%, #fff6df 52%, #eef4ff 100%)",
          color: "#1c1c1e",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
          <svg width="42" height="42" viewBox="0 0 24 24">
            <circle cx="15" cy="9" r="4.2" fill="#f2a516" />
            <path d="M6.5 19h10a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 7.1 11.5 3.8 3.8 0 0 0 6.5 19Z" fill="#1c1c1e" />
          </svg>
          <span style={{ fontSize: "34px", fontWeight: 700, letterSpacing: "-0.02em" }}>Cashcast</span>
          <span
            style={{
              marginLeft: "auto",
              fontSize: "20px",
              color: "#6e6e73",
              background: "#ffffff",
              padding: "8px 18px",
              borderRadius: "999px",
              border: "1px solid #e6e5e1",
            }}
          >
            Local-first · Multi-currency · AI Advisor
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ fontSize: "62px", fontWeight: 700, lineHeight: 1.1, letterSpacing: "-0.03em" }}>
            How much can you safely spend today?
          </div>
          <div style={{ fontSize: "28px", color: "#4b5563" }}>
            Turn balance, paydays & bills into a 30-to-90-day cashflow weather forecast. No bank login required.
          </div>
        </div>

        <div style={{ display: "flex", gap: "16px" }}>
          {days.map((d) => (
            <div
              key={d.label}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                padding: "18px 20px",
                borderRadius: "16px",
                background: d.bg,
                border: "1px solid rgba(0,0,0,0.06)",
              }}
            >
              <span style={{ fontSize: "18px", color: "#6e6e73", fontWeight: 600 }}>{d.label}</span>
              <span style={{ fontSize: "32px", fontWeight: 700 }}>{d.temp}</span>
              <span style={{ fontSize: "18px", fontWeight: 600, color: d.color }}>{d.status}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
