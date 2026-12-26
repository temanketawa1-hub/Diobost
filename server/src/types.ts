export type TargetPreset = 1000 | 5000 | 10000 | 50000;

export type CampaignStatus =
  | 'draft'
  | 'analyzing'
  | 'active'
  | 'paused'
  | 'completed'
  | 'stopped';

export type JobStatus =
  | 'queued'
  | 'scheduled'
  | 'processing'
  | 'published'
  | 'skipped_duplicate'
  | 'skipped_disconnected'
  | 'failed'
  | 'paused';

export type IntegrationStatus =
  | 'connected'
  | 'api_key_required'
  | 'disconnected'
  | 'public_oembed';

export type ChannelCategory =
  | 'social'
  | 'community'
  | 'blog_media'
  | 'messaging'
  | 'newsletter';

export interface TikTokMetadata {
  url: string;
  videoId: string | null;
  authorHandle: string | null;
  authorName: string | null;
  title: string;
  thumbnailUrl: string | null;
  embedHtml: string | null;
  source: 'tiktok_oembed' | 'url_parser_fallback';
  fetchedAt: string;
}

export interface ContentAnalysis {
  topic: string;
  summary: string;
  language: string;
  tone: string;
  keywords: string[];
  hashtags: string[];
  targetAudiences: Array<{
    segment: string;
    interest: string;
    relevanceScore: number;
  }>;
  recommendedPublishers: Array<{
    name: string;
    type: string;
    reason: string;
    channelId: string;
  }>;
  analysisSource: 'gemini_api' | 'local_fallback';
  modelUsed: string | null;
  analyzedAt: string;
}

export interface ChannelDefinition {
  id: string;
  name: string;
  category: ChannelCategory;
  description: string;
  officialIntegration: string;
  envKeys: string[];
  status: IntegrationStatus;
  supportsAutoPublish: boolean;
  rateLimitPerDay: number;
  estimatedCostPerPostUsd: number;
  relevanceBaseWeight: number;
  active: boolean;
  lastCheckedAt: string;
}

export interface CampaignChannelAllocation {
  channelId: string;
  channelName: string;
  weight: number; // 0..1 allocation share from smart optimizer
  status: 'active' | 'paused_low_perf' | 'disconnected' | 'rate_limited';
  referralClicks: number;
  verifiedTraffic: number;
  invalidTrafficBlocked: number;
  postsPublished: number;
  costUsd: number;
  conversionRate: number;
  lastUpdatedAt: string;
}

export interface Campaign {
  id: string;
  tiktokUrl: string;
  metadata: TikTokMetadata;
  analysis: ContentAnalysis | null;
  targetViews: number; // Campaign objective, NOT a guaranteed result
  actualTikTokViews: number | null; // Null unless official TikTok API provides it
  tikTokViewsSource: 'tiktok_official_api' | 'unavailable';
  status: CampaignStatus;
  automationEnabled: boolean;
  totalCostUsd: number;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string;
  channelAllocations: CampaignChannelAllocation[];
}

export interface DistributionJob {
  id: string;
  campaignId: string;
  channelId: string;
  channelName: string;
  trackingSlug: string;
  trackingUrl: string;
  caption: string;
  hashtags: string[];
  dedupeHash: string;
  scheduledFor: string;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  costUsd: number;
  externalPostId: string | null;
  externalPostUrl: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  executedAt: string | null;
}

export interface ReferralClick {
  id: string;
  campaignId: string;
  jobId: string;
  channelId: string;
  trackingSlug: string;
  ipHash: string;
  userAgent: string;
  referer: string | null;
  isValid: boolean;
  invalidReason: string | null;
  timestamp: string;
}

export interface ActivityLog {
  id: string;
  campaignId: string | null;
  level: 'info' | 'success' | 'warning' | 'error';
  category:
    | 'analysis'
    | 'scheduler'
    | 'queue'
    | 'distribution'
    | 'optimizer'
    | 'traffic_guard'
    | 'integration'
    | 'system';
  message: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface DatabaseSchema {
  version: number;
  campaigns: Campaign[];
  channels: ChannelDefinition[];
  jobs: DistributionJob[];
  clicks: ReferralClick[];
  logs: ActivityLog[];
  settings: {
    schedulerIntervalMs: number;
    workerIntervalMs: number;
    maxPostsPerChannelPerDay: number;
    minClickIntervalSeconds: number;
    autoPauseUnderperforming: boolean;
    strictInvalidTrafficFilter: boolean;
    updatedAt: string;
  };
}
