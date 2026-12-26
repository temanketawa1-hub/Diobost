import { ChannelDefinition, ContentAnalysis, TikTokMetadata } from '../types';

export interface GeneratedCaption {
  channelId: string;
  caption: string;
  hashtags: string[];
}

function extractKeywords(text: string): string[] {
  const stopWords = new Set([
    'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'have', 'are',
    'was', 'were', 'will', 'what', 'when', 'where', 'how', 'why', 'into', 'just',
    'more', 'about', 'video', 'tiktok', 'yang', 'dan', 'untuk', 'dengan', 'dari',
    'ini', 'itu', 'pada', 'atau', 'bisa', 'juga', 'ada', 'ke', 'di',
  ]);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s#@_-]/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w) && !w.startsWith('http'));

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const t of tokens) {
    const clean = t.replace(/^[@#]/, '');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      unique.push(clean);
    }
    if (unique.length >= 8) break;
  }
  return unique.length > 0 ? unique : ['creator', 'shortform', 'trending', 'community'];
}

function buildFallbackAnalysis(metadata: TikTokMetadata, channels: ChannelDefinition[]): ContentAnalysis {
  const keywords = extractKeywords(`${metadata.title} ${metadata.authorName || ''}`);
  const primaryTopic = keywords.slice(0, 2).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' & ') || 'General Creator Content';
  const hashtags = keywords.slice(0, 5).map((k) => `#${k.replace(/[^a-z0-9]/gi, '')}`);

  const distributable = channels.filter((c) => c.supportsAutoPublish && c.active);

  return {
    topic: primaryTopic,
    summary: `Organic distribution brief prepared for "${metadata.title}" by ${metadata.authorName || metadata.authorHandle || 'creator'}. Gemini API key is not configured, so local keyword analysis was used.`,
    language: 'auto',
    tone: 'informative-engaging',
    keywords,
    hashtags,
    targetAudiences: [
      { segment: `${primaryTopic} Enthusiasts`, interest: keywords[0] || 'niche topics', relevanceScore: 0.9 },
      { segment: 'Short-Form Video Viewers', interest: 'curated discovery', relevanceScore: 0.78 },
      { segment: 'Community Discussion Readers', interest: keywords[1] || 'peer recommendations', relevanceScore: 0.72 },
    ],
    recommendedPublishers: distributable.slice(0, 5).map((ch) => ({
      name: ch.name,
      type: ch.category,
      reason: `Authorized channel suited for ${primaryTopic.toLowerCase()} referral traffic.`,
      channelId: ch.id,
    })),
    analysisSource: 'local_fallback',
    modelUsed: null,
    analyzedAt: new Date().toISOString(),
  };
}

function buildFallbackCaption(
  metadata: TikTokMetadata,
  analysis: ContentAnalysis,
  channel: ChannelDefinition,
  trackingUrl: string
): GeneratedCaption {
  const tags = analysis.hashtags.slice(0, 3);
  const tagString = tags.join(' ');
  const creator = metadata.authorHandle || metadata.authorName || 'Creator';

  switch (channel.id) {
    case 'reddit_communities':
      return {
        channelId: channel.id,
        caption: `[Discussion] ${metadata.title} — interesting take by ${creator}. What are your thoughts on ${analysis.topic.toLowerCase()}? Watch here: ${trackingUrl}`,
        hashtags: tags,
      };
    case 'x_social':
      return {
        channelId: channel.id,
        caption: `${metadata.title}\n\nVia ${creator} — worth a quick watch: ${trackingUrl} ${tagString}`.trim(),
        hashtags: tags,
      };
    case 'linkedin_pages':
      return {
        channelId: channel.id,
        caption: `Quick insight on ${analysis.topic}: "${metadata.title}" by ${creator}.\n\nExplore the full clip: ${trackingUrl}\n${tagString}`,
        hashtags: tags,
      };
    case 'discord_webhooks':
      return {
        channelId: channel.id,
        caption: `**New Featured Clip:** ${metadata.title}\nCreator: ${creator} | Topic: ${analysis.topic}\nWatch & share feedback: ${trackingUrl}`,
        hashtags: tags,
      };
    case 'wordpress_publishers':
      return {
        channelId: channel.id,
        caption: `${metadata.title} — Featured short-form briefing from ${creator} covering ${analysis.topic}. Original video link: ${trackingUrl}`,
        hashtags: tags,
      };
    case 'slack_communities':
      return {
        channelId: channel.id,
        caption: `New content ready for partner awareness: *${metadata.title}* (${creator}). Topic: ${analysis.topic}. Tracked link: ${trackingUrl}`,
        hashtags: tags,
      };
    default:
      return {
        channelId: channel.id,
        caption: `Check out "${metadata.title}" by ${creator} — ${trackingUrl} ${tagString}`.trim(),
        hashtags: tags,
      };
  }
}

export async function analyzeContentWithGemini(
  metadata: TikTokMetadata,
  channels: ChannelDefinition[]
): Promise<ContentAnalysis> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

  if (!apiKey) {
    return buildFallbackAnalysis(metadata, channels);
  }

  const distributable = channels.filter((c) => c.supportsAutoPublish);
  const channelList = distributable.map((c) => `${c.id}: ${c.name} (${c.category})`).join('\n');

  const prompt = `You are the content intelligence module for Auto Reach Engine, a legitimate organic content distribution platform.
Analyze this TikTok video metadata and respond with STRICT JSON only (no markdown fences).

Video URL: ${metadata.url}
Title/Caption: ${metadata.title}
Author: ${metadata.authorName || ''} (${metadata.authorHandle || ''})

Available authorized channels:
${channelList}

Return JSON matching this exact schema:
{
  "topic": "concise topic string",
  "summary": "2-sentence organic distribution brief",
  "language": "ISO code e.g. en or id",
  "tone": "tone descriptor",
  "keywords": ["up to 8 lowercase keywords"],
  "hashtags": ["up to 5 hashtags with #"],
  "targetAudiences": [
    { "segment": "name", "interest": "interest", "relevanceScore": 0.9 }
  ],
  "recommendedPublishers": [
    { "name": "channel or community name", "type": "category", "reason": "short reason", "channelId": "one of the listed channel IDs" }
  ]
}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json',
          },
        }),
      }
    );
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const parsed = JSON.parse(rawText) as Partial<ContentAnalysis>;
      if (parsed.topic && parsed.summary && Array.isArray(parsed.targetAudiences)) {
        return {
          topic: parsed.topic,
          summary: parsed.summary,
          language: parsed.language || 'auto',
          tone: parsed.tone || 'engaging',
          keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 8) : [],
          hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.slice(0, 5) : [],
          targetAudiences: parsed.targetAudiences.slice(0, 5),
          recommendedPublishers: Array.isArray(parsed.recommendedPublishers)
            ? parsed.recommendedPublishers.slice(0, 6)
            : [],
          analysisSource: 'gemini_api',
          modelUsed: model,
          analyzedAt: new Date().toISOString(),
        };
      }
    }
  } catch {
    // Fall back deterministically if Gemini API request fails
  }

  return buildFallbackAnalysis(metadata, channels);
}

export async function generateChannelCaption(
  metadata: TikTokMetadata,
  analysis: ContentAnalysis,
  channel: ChannelDefinition,
  trackingUrl: string
): Promise<GeneratedCaption> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';

  if (!apiKey) {
    return buildFallbackCaption(metadata, analysis, channel, trackingUrl);
  }

  const prompt = `Write one authentic, non-spammy promotional caption tailored for ${channel.name} (${channel.category}).
Video title: ${metadata.title}
Creator: ${metadata.authorHandle || metadata.authorName || 'Creator'}
Topic: ${analysis.topic}
Tone: ${analysis.tone}
Must include this exact tracking URL: ${trackingUrl}
Avoid clickbait, fake urgency, or engagement bait.
Return JSON only: { "caption": "...", "hashtags": ["#tag1", "#tag2"] }`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.5, responseMimeType: 'application/json' },
        }),
      }
    );
    clearTimeout(timer);

    if (res.ok) {
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const parsed = JSON.parse(raw) as { caption?: string; hashtags?: string[] };
      if (parsed.caption) {
        return {
          channelId: channel.id,
          caption: parsed.caption.includes(trackingUrl)
            ? parsed.caption
            : `${parsed.caption} ${trackingUrl}`,
          hashtags: Array.isArray(parsed.hashtags) ? parsed.hashtags.slice(0, 4) : analysis.hashtags.slice(0, 3),
        };
      }
    }
  } catch {
    // Fall back safely
  }

  return buildFallbackCaption(metadata, analysis, channel, trackingUrl);
}
