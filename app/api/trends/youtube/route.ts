interface YouTubeSearchResponse {
  items?: Array<{
    id?: {
      videoId?: string;
    };
  }>;
  error?: {
    message?: string;
  };
}

interface YouTubeVideosResponse {
  items?: Array<{
    id: string;
    snippet: {
      title: string;
      description: string;
      channelTitle: string;
      publishedAt: string;
      thumbnails?: {
        high?: {
          url?: string;
        };
        medium?: {
          url?: string;
        };
        default?: {
          url?: string;
        };
      };
    };
    statistics?: {
      viewCount?: string;
      likeCount?: string;
      commentCount?: string;
    };
  }>;
  error?: {
    message?: string;
  };
}

const MEME_WORDS = [
  "밈",
  "짤",
  "쇼츠",
  "shorts",
  "챌린지",
  "유행",
  "패러디",
  "레전드",
  "ㅋㅋ",
];

function toNumber(value?: string): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export async function GET(request: Request) {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    return Response.json(
      {
        error: "YOUTUBE_API_KEY 환경변수가 설정되지 않았습니다.",
      },
      {
        status: 500,
      },
    );
  }

  const { searchParams } = new URL(request.url);
  const keyword = searchParams.get("keyword")?.trim();

  if (!keyword) {
    return Response.json(
      {
        error: "keyword가 필요합니다.",
        example: "/api/trends/youtube?keyword=검색어",
      },
      {
        status: 400,
      },
    );
  }

  try {
    const publishedAfter = new Date(
      Date.now() - 7 * 24 * 60 * 60 * 1000,
    ).toISOString();

    const searchQuery = new URLSearchParams({
      part: "snippet",
      type: "video",
      q: keyword,
      maxResults: "10",
      order: "viewCount",
      publishedAfter,
      regionCode: "KR",
      relevanceLanguage: "ko",
      videoDuration: "short",
      key: apiKey,
    });

    const searchResponse = await fetch(
      `https://www.googleapis.com/youtube/v3/search?${searchQuery}`,
      {
        next: {
          revalidate: 3600,
        },
      },
    );

    const searchData =
      (await searchResponse.json()) as YouTubeSearchResponse;

    if (!searchResponse.ok) {
      throw new Error(
        searchData.error?.message ?? "YouTube 검색 요청 실패",
      );
    }

    const videoIds = (searchData.items ?? [])
      .map((item) => item.id?.videoId)
      .filter((id): id is string => Boolean(id));

    if (videoIds.length === 0) {
      return Response.json({
        keyword,
        videoCount: 0,
        totalViews: 0,
        totalLikes: 0,
        totalComments: 0,
        memeWordMatches: 0,
        likelyMeme: false,
        videos: [],
      });
    }

    const videoQuery = new URLSearchParams({
      part: "snippet,statistics",
      id: videoIds.join(","),
      key: apiKey,
    });

    const videoResponse = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?${videoQuery}`,
      {
        next: {
          revalidate: 3600,
        },
      },
    );

    const videoData =
      (await videoResponse.json()) as YouTubeVideosResponse;

    if (!videoResponse.ok) {
      throw new Error(
        videoData.error?.message ?? "YouTube 영상 정보 요청 실패",
      );
    }

    const videos = (videoData.items ?? []).map((video) => {
      const views = toNumber(video.statistics?.viewCount);
      const likes = toNumber(video.statistics?.likeCount);
      const comments = toNumber(video.statistics?.commentCount);

      const titleLower = video.snippet.title.toLowerCase();

      const memeWordMatches = MEME_WORDS.filter((word) =>
        titleLower.includes(word.toLowerCase()),
      ).length;

      return {
        id: video.id,
        title: video.snippet.title,
        channelTitle: video.snippet.channelTitle,
        publishedAt: video.snippet.publishedAt,
        thumbnail:
          video.snippet.thumbnails?.high?.url ??
          video.snippet.thumbnails?.medium?.url ??
          video.snippet.thumbnails?.default?.url ??
          null,
        views,
        likes,
        comments,
        memeWordMatches,
        url: `https://www.youtube.com/watch?v=${video.id}`,
      };
    });

    const totalViews = videos.reduce(
      (sum, video) => sum + video.views,
      0,
    );

    const totalLikes = videos.reduce(
      (sum, video) => sum + video.likes,
      0,
    );

    const totalComments = videos.reduce(
      (sum, video) => sum + video.comments,
      0,
    );

    const memeWordMatches = videos.reduce(
      (sum, video) => sum + video.memeWordMatches,
      0,
    );

    const likelyMeme =
      videos.length >= 3 &&
      totalViews >= 50_000 &&
      memeWordMatches >= 2;

    return Response.json({
      keyword,
      checkedPeriodDays: 7,
      videoCount: videos.length,
      totalViews,
      totalLikes,
      totalComments,
      memeWordMatches,
      likelyMeme,
      videos,
    });
  } catch (error) {
    console.error("[YOUTUBE_TREND_CHECK]", error);

    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "YouTube 데이터를 불러오지 못했습니다.",
      },
      {
        status: 500,
      },
    );
  }
}