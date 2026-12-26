export type IntegrationStatus =
  | 'connected'
  | 'api_key_required'
  | 'disconnected'
  | 'public_oembed';

export interface TikTokMetadata {
  url: string;
  videoId: string | null;
  authorHandle: string | null;
  authorName: string | null;
  title: string;
  thumbnailUrl: string | null;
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
  targetAudiences: Array<{ segment: string; interest: string; relevanceScore: number }>;
  recommendedPublishers: Array<{ name: string; type: string; reason: string; channelId: string }>;
  analysisSource: 'gemini_api' | 'local_fallback';
  modelUsed: string | null;
  analyzedAt: string;
}

export interface ChannelDefinition {
  id: string;
  name: string;
  category: string;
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
  weight: number;
  status: 'active' | 'paused_low_perf' | 'disconnected' | 'rate_limited';
  referralClicks: number;
  verifiedTraffic: number;
  invalidTrafficBlocked: number;
  postsPublished: number;
  costUsd: number;
  conversionRate: number;
}

export interface Campaign {
  id: string;
  tiktokUrl: string;
  metadata: TikTokMetadata;
  analysis: ContentAnalysis | null;
  targetViews: number;
  actualTikTokViews: number | null;
  tikTokViewsSource: 'tiktok_official_api' | 'unavailable';
  status: 'draft' | 'analyzing' | 'active' | 'paused' | 'completed' | 'stopped';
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
  scheduledFor: string;
  status:
    | 'queued'
    | 'scheduled'
    | 'processing'
    | 'published'
    | 'skipped_duplicate'
    | 'skipped_disconnected'
    | 'failed'
    | 'paused';
  attempts: number;
  costUsd: number;
  errorMessage: string | null;
  executedAt: string | null;
}

export interface ActivityLog {
  id: string;
  campaignId: string | null;
  level: 'info' | 'success' | 'warning' | 'error';
  category: string;
  message: string;
  timestamp: string;
}

export interface OverviewResponse {
  totals: {
    campaigns: number;
    activeCampaigns: number;
    totalReferralClicks: number;
    totalVerifiedTraffic: number;
    totalInvalidBlocked: number;
    totalActualTikTokViews: number | null;
    tikTokViewsAvailable: boolean;
    totalTargetViews: number;
    completionPct: number;
    totalCostUsd: number;
  };
  automation: {
    schedulerRunning: boolean;
    lastTickAt: string | null;
    queuedJobs: number;
    publishedJobs: number;
    disconnectedJobs: number;
  };
  channelStats: Array<{
    channelId: string;
    channelName: string;
    category: string;
    status: IntegrationStatus;
    referralClicks: number;
    verifiedTraffic: number;
    invalidBlocked: number;
    jobsScheduled: number;
    jobsPublished: number;
    jobsDisconnected: number;
  }>;
  recentLogs: ActivityLog[];
}
