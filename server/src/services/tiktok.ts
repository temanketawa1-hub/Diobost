import { TikTokMetadata } from '../types';

const TIKTOK_URL_PATTERN =
  /^https?:\/\/(www\.|vm\.|vt\.|m\.)?tiktok\.com\/(@[\w.-]+\/video\/(\d+)|[\w-]+)\/?(\?.*)?$/i;

export function isValidTikTokUrl(input: string): boolean {
  if (!input || typeof input !== 'string') return false;
  return TIKTOK_URL_PATTERN.test(input.trim());
}

export function parseTikTokUrl(rawUrl: string): {
  normalizedUrl: string;
  authorHandle: string | null;
  videoId: string | null;
} {
  const normalizedUrl = rawUrl.trim().split('#')[0];
  const match = normalizedUrl.match(/tiktok\.com\/(@[\w.-]+)\/video\/(\d+)/i);
  if (match) {
    return {
      normalizedUrl,
      authorHandle: match[1],
      videoId: match[2],
    };
  }
  return {
    normalizedUrl,
    authorHandle: null,
    videoId: null,
  };
}

/**
 * Fetches legitimate public metadata via TikTok's official oEmbed endpoint.
 * Never uses automated video playback, headless scraping, or unauthorized bots.
 */
export async function fetchTikTokMetadata(rawUrl: string): Promise<TikTokMetadata> {
  const parsed = parseTikTokUrl(rawUrl);
  const now = new Date().toISOString();

  try {
    const endpoint = `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsed.normalizedUrl)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AutoReachEngine/1.0 (+authorized-oembed-client)',
      },
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        author_unique_id?: string;
        thumbnail_url?: string;
        html?: string;
      };

      return {
        url: parsed.normalizedUrl,
        videoId: parsed.videoId,
        authorHandle: data.author_unique_id ? `@${data.author_unique_id}` : parsed.authorHandle,
        authorName: data.author_name || parsed.authorHandle || 'Creator',
        title: (data.title || '').trim() || `TikTok video ${parsed.videoId || ''}`.trim(),
        thumbnailUrl: data.thumbnail_url || null,
        embedHtml: data.html || null,
        source: 'tiktok_oembed',
        fetchedAt: now,
      };
    }
  } catch {
    // Graceful fallback to URL parsing when network/oEmbed is unavailable
  }

  return {
    url: parsed.normalizedUrl,
    videoId: parsed.videoId,
    authorHandle: parsed.authorHandle,
    authorName: parsed.authorHandle || 'Unknown Creator',
    title: parsed.videoId
      ? `TikTok Video #${parsed.videoId}`
      : 'TikTok Video (Metadata Pending)',
    thumbnailUrl: null,
    embedHtml: null,
    source: 'url_parser_fallback',
    fetchedAt: now,
  };
}

/**
 * Fetches actual TikTok views ONLY when an official TikTok Display API token is configured.
 * Returns null if unavailable — never fabricates or simulates view counts.
 */
export async function fetchOfficialTikTokViews(videoId: string | null): Promise<{
  views: number | null;
  source: 'tiktok_official_api' | 'unavailable';
}> {
  const token = process.env.TIKTOK_ACCESS_TOKEN?.trim();
  if (!token || !videoId) {
    return { views: null, source: 'unavailable' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const res = await fetch('https://open.tiktokapis.com/v2/video/query/?fields=id,view_count', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        filters: { video_ids: [videoId] },
      }),
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        data?: { videos?: Array<{ id: string; view_count?: number }> };
      };
      const match = json.data?.videos?.find((v) => v.id === videoId);
      if (typeof match?.view_count === 'number') {
        return { views: match.view_count, source: 'tiktok_official_api' };
      }
    }
  } catch {
    // Official API unreachable — report unavailable transparently
  }

  return { views: null, source: 'unavailable' };
}
