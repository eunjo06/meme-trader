import { XMLParser } from "fast-xml-parser";

export const runtime = "nodejs";
export const revalidate = 600;

const RSS_URL = "https://trends.google.com/trending/rss?geo=KR";

function parseTraffic(value: string): number {
  const raw = value
    .replace(/[,+\s]/g, "")
    .replace(/검색|회/g, "")
    .toUpperCase();

  if (raw.includes("억")) {
    return Number.parseFloat(raw.replace("억", "")) * 100_000_000;
  }

  if (raw.includes("만")) {
    return Number.parseFloat(raw.replace("만", "")) * 10_000;
  }

  if (raw.includes("천")) {
    return Number.parseFloat(raw.replace("천", "")) * 1_000;
  }

  const match = raw.match(/^([\d.]+)([KMB])?$/);

  if (!match) return 0;

  const number = Number(match[1]);
  const unit = match[2];

  if (unit === "K") return number * 1_000;
  if (unit === "M") return number * 1_000_000;
  if (unit === "B") return number * 1_000_000_000;

  return number;
}

export async function GET() {
  try {
    const response = await fetch(RSS_URL, {
      headers: {
        "User-Agent": "MemeExchange/1.0",
        "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
      },
      next: {
        revalidate: 600,
      },
    });

    if (!response.ok) {
      throw new Error(`Google RSS 오류: ${response.status}`);
    }

    const xml = await response.text();

    const parser = new XMLParser({
      ignoreAttributes: false,
      trimValues: true,
    });

    const parsed = parser.parse(xml);

    const rawItems = parsed?.rss?.channel?.item ?? [];
    const items = Array.isArray(rawItems) ? rawItems : [rawItems];

    const trends = items.map((item: Record<string, unknown>, index: number) => {
      const trafficLabel = String(item["ht:approx_traffic"] ?? "0");

      return {
        rank: index + 1,
        keyword: String(item.title ?? ""),
        traffic: parseTraffic(trafficLabel),
        trafficLabel,
        publishedAt: item.pubDate
          ? new Date(String(item.pubDate)).toISOString()
          : null,
        image: item["ht:picture"] ?? null,
      };
    });

    return Response.json({
      updatedAt: new Date().toISOString(),
      count: trends.length,
      trends,
    });
  } catch (error) {
    console.error("[GOOGLE_TRENDS_RSS]", error);

    return Response.json(
      {
        error: "구글 급상승 검색어를 불러오지 못했습니다.",
      },
      {
        status: 500,
      },
    );
  }
}