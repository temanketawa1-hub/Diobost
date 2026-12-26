import {
  ActivityLog,
  Campaign,
  ChannelDefinition,
  ContentAnalysis,
  DistributionJob,
  OverviewResponse,
  TikTokMetadata,
} from './types';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = ((import.meta as any).env?.VITE_API_BASE as string | undefined) || '';
  const res = await fetch(`${base}/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  overview: () => request<OverviewResponse>('/analytics/overview'),
  analyzeUrl: (url: string) =>
    request<{
      metadata: TikTokMetadata;
      analysis: ContentAnalysis;
      actualTikTokViews: number | null;
      tikTokViewsSource: 'tiktok_official_api' | 'unavailable';
    }>('/analyze', { method: 'POST', body: JSON.stringify({ url }) }),
  listCampaigns: () => request<{ campaigns: Campaign[] }>('/campaigns'),
  createCampaign: (payload: {
    url: string;
    targetViews: number;
    autoStart: boolean;
    cachedMetadata?: TikTokMetadata;
    cachedAnalysis?: ContentAnalysis;
  }) =>
    request<{
      campaign: Campaign;
      jobsCreated: number;
      duplicatesPrevented: number;
    }>('/campaigns', { method: 'POST', body: JSON.stringify(payload) }),
  campaignAction: (id: string, action: 'start' | 'pause' | 'stop') =>
    request<{ campaign: Campaign }>(`/campaigns/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ action }),
    }),
  optimizeCampaign: (id: string) =>
    request<{ campaign: Campaign }>(`/campaigns/${id}/optimize`, { method: 'POST' }),
  deleteCampaign: (id: string) =>
    request<{ deleted: boolean }>(`/campaigns/${id}`, { method: 'DELETE' }),
  listJobs: (campaignId?: string) =>
    request<{ jobs: DistributionJob[] }>(
      campaignId ? `/jobs?campaignId=${encodeURIComponent(campaignId)}` : '/jobs'
    ),
  runQueueTick: () =>
    request<{ processed: number; lastTickAt: string | null }>('/jobs/run-tick', {
      method: 'POST',
    }),
  listChannels: () => request<{ channels: ChannelDefinition[] }>('/channels'),
  updateChannel: (id: string, patch: { active?: boolean; rateLimitPerDay?: number }) =>
    request<{ channel: ChannelDefinition }>(`/channels/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  listLogs: (limit = 100) => request<{ logs: ActivityLog[] }>(`/logs?limit=${limit}`),
  getSettings: () => request<{ settings: Record<string, unknown> }>('/settings'),
  updateSettings: (patch: Record<string, unknown>) =>
    request<{ settings: Record<string, unknown> }>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
};
