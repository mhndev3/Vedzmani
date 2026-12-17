import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Vedzmani | ودزمانی، فروشگاه آنلاین مد";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const API_BASE =
  process.env.API_INTERNAL_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:8000";

type HomepageBanner = {
  desktop_image?: string;
  alt_text?: string;
};

function toDataUrl(bytes: Uint8Array, contentType: string): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${contentType};base64,${btoa(binary)}`;
}

async function getHomepageBanner(): Promise<{ src: string; alt: string } | null> {
  try {
    const response = await fetch(`${API_BASE}/api/catalog/homepage-banners/`, {
      headers: { Accept: "application/json", "X-Forwarded-Proto": "https" },
      cache: "no-store",
    });
    if (!response.ok) return null;

    const data = (await response.json()) as {
      banners?: HomepageBanner[];
      groups?: { slug?: string; position?: number; banners?: HomepageBanner[] }[];
    };
    const groups = [...(data.groups ?? [])].sort(
      (a, b) => (a.position ?? 0) - (b.position ?? 0),
    );
    const mainGroup = groups.find((group) => group.slug === "main") ?? groups[0];
    const banner = mainGroup?.banners?.[0] ?? data.banners?.[0];
    if (!banner?.desktop_image) return null;

    const imageUrl = new URL(banner.desktop_image, API_BASE).toString();
    const imageResponse = await fetch(imageUrl, { cache: "no-store" });
    if (!imageResponse.ok) return null;
    const contentType = imageResponse.headers.get("content-type") ?? "image/jpeg";
    if (!contentType.startsWith("image/")) return null;
    const bytes = new Uint8Array(await imageResponse.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 8 * 1024 * 1024) return null;

    return { src: toDataUrl(bytes, contentType), alt: banner.alt_text || "بنر اصلی فروشگاه ودزمانی" };
  } catch {
    return null;
  }
}

export default async function OpenGraphImage() {
  const banner = await getHomepageBanner();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          background: "#ffffff",
          color: "#111111",
          padding: "30px 48px 24px",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div
          style={{
            height: 160,
            width: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div style={{ display: "flex", fontSize: 64, fontWeight: 700, lineHeight: 1.05 }}>
            Vedzmani
          </div>
          <div
            dir="rtl"
            style={{ display: "flex", fontSize: 52, fontWeight: 700, marginTop: 4, lineHeight: 1.1 }}
          >
            ودزمانی
          </div>
          <div
            dir="rtl"
            style={{ display: "flex", fontSize: 27, fontWeight: 500, marginTop: 5 }}
          >
            فروشگاه آنلاین مد
          </div>
        </div>
        <div
          style={{
            width: "100%",
            height: 390,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
            borderRadius: 16,
            background: "#ffffff",
          }}
        >
          {banner ? (
            <img
              src={banner.src}
              alt={banner.alt}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            <div
              style={{
                display: "flex",
                width: "100%",
                height: "100%",
                alignItems: "center",
                justifyContent: "center",
                border: "2px solid #eeeeee",
                fontSize: 30,
                color: "#222222",
              }}
            >
              VEDZMANI.IR
            </div>
          )}
        </div>
      </div>
    ),
    { ...size },
  );
}
