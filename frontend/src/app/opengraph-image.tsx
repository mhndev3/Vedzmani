import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Vedzmani homepage banner";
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
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return `data:${contentType};base64,${btoa(binary)}`;
}

async function getHomepageBanner(): Promise<string | null> {
  try {
    const response = await fetch(`${API_BASE}/api/catalog/homepage-banners/`, {
      headers: { Accept: "application/json" },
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

    const type = imageResponse.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return null;
    const bytes = await imageResponse.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > 8 * 1024 * 1024) return null;

    return toDataUrl(new Uint8Array(bytes), type);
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
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
        }}
      >
        {banner ? (
          <img
            src={banner}
            alt="بنر اصلی فروشگاه"
            style={{ width: "100%", height: "100%", objectFit: "contain" }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "#ffffff",
            }}
          />
        )}
      </div>
    ),
    { ...size },
  );
}
