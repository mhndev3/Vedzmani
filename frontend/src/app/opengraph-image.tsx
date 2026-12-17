import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Vedzmani | ودزمانی، فروشگاه اینترنتی پوشاک مردانه";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  let mikhak: ArrayBuffer | undefined;
  try {
    const fontUrl =
      "https://cdn.jsdelivr.net/gh/aminabedi68/Mikhak@3.4/fonts/webfonts/variable/Mikhak-FD%5BDSTY,KSHD,wght%5D.woff2";
    const response = await fetch(fontUrl);
    if (response.ok) mikhak = await response.arrayBuffer();
  } catch {
    // Keep the social image available even if the optional font CDN is unavailable.
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
          color: "#111111",
          fontFamily: mikhak ? "Mikhak" : "Arial",
          position: "relative",
          padding: "72px",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 54,
            left: 64,
            right: 64,
            height: 2,
            background: "#111111",
            opacity: 0.12,
            display: "flex",
          }}
        />
        <div
          style={{
            fontFamily: "Arial",
            fontSize: 92,
            fontWeight: 700,
            letterSpacing: "-3px",
            display: "flex",
            lineHeight: 1.1,
          }}
        >
          Vedzmani
        </div>
        <div
          style={{
            fontSize: 76,
            fontWeight: 700,
            marginTop: 24,
            display: "flex",
            lineHeight: 1.35,
          }}
          dir="rtl"
        >
          ودزمانی
        </div>
        <div
          style={{
            width: 88,
            height: 4,
            background: "#111111",
            marginTop: 30,
            marginBottom: 26,
            display: "flex",
          }}
        />
        <div
          style={{
            fontSize: 34,
            fontWeight: 500,
            display: "flex",
            lineHeight: 1.5,
          }}
          dir="rtl"
        >
          فروشگاه اینترنتی پوشاک مردانه
        </div>
        <div
          style={{
            position: "absolute",
            bottom: 52,
            left: 64,
            right: 64,
            height: 2,
            background: "#111111",
            opacity: 0.12,
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: 18,
            fontFamily: "Arial",
            fontSize: 18,
            letterSpacing: "1px",
            color: "#666666",
            display: "flex",
          }}
        >
          VEDZMANI.IR
        </div>
      </div>
    ),
    {
      ...size,
      fonts: mikhak
        ? [
            { name: "Mikhak", data: mikhak, style: "normal", weight: 400 },
            { name: "Mikhak", data: mikhak, style: "normal", weight: 700 },
          ]
        : [],
    },
  );
}
