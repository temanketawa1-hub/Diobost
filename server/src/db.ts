import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import {
  ActivityLog,
  Campaign,
  ChannelDefinition,
  DatabaseSchema,
  DistributionJob,
  IntegrationStatus,
  ReferralClick,
} from './types';

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'auto-reach-db.json');

function resolveStatusFromEnv(envKeys: string[]): IntegrationStatus {
  if (envKeys.length === 0) return 'disconnected';
  const allPresent = envKeys.every((k) => Boolean(process.env[k] && process.env[k]!.trim().length > 0));
  return allPresent ? 'connected' : 'api_key_required';
}

export function buildDefaultChannels(): ChannelDefinition[] {
  const now = new Date().toISOString();
  const maxDaily = Number(process.env.MAX_POSTS_PER_CHANNEL_PER_DAY || 3);

  return [
    {
      id: 'tiktok_official',
      name: 'TikTok Official API',
      category: 'social',
      description: 'Reads verified video metrics (views, likes, shares) via TikTok Display API. Public oEmbed is used for basic metadata when disconnected.',
      officialIntegration: 'TikTok Display API v2 / oEmbed',
      envKeys: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TIKTOK_ACCESS_TOKEN'],
      status: resolveStatusFromEnv(['TIKTOK_ACCESS_TOKEN']) === 'connected' ? 'connected' : 'public_oembed',
      supportsAutoPublish: false,
      rateLimitPerDay: 100,
      estimatedCostPerPostUsd: 0,
      relevanceBaseWeight: 0,
      active: true,
      lastCheckedAt: now,
    },
    {
      id: 'gemini_ai',
      name: 'Gemini Content Intelligence',
      category: 'social',
      description: 'Analyzes video context, identifies relevant audiences/publishers, and writes tailored promotional captions per channel.',
      officialIntegration: 'Google Gemini API (REST)',
      envKeys: ['GEMINI_API_KEY'],
      status: resolveStatusFromEnv(['GEMINI_API_KEY']),
      supportsAutoPublish: false,
      rateLimitPerDay: 1000,
      estimatedCostPerPostUsd: 0,
      relevanceBaseWeight: 0,
      active: true,
      lastCheckedAt: now,
    },
    {
      id: 'reddit_communities',
      name: 'Reddit Communities',
      category: 'community',
      description: 'Shares curated discussion posts to topic-matched subreddits via official Reddit OAuth API (anti-spam rate-limited).',
      officialIntegration: 'Reddit Data API (OAuth2)',
      envKeys: ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET'],
      status: resolveStatusFromEnv(['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET']),
      supportsAutoPublish: true,
      rateLimitPerDay: maxDaily,
      estimatedCostPerPostUsd: 0,
      relevanceBaseWeight: 0.24,
      active: true,
      lastCheckedAt: now,
    },
    {
      id: 'x_social',
      name: 'X (Twitter)',
      category: 'social',
      description: 'Publishes short-form teasers with tracked UTM referral links via official X API v2.',
      officialIntegration: 'X API v2',
      envKeys: ['X_ACCESS_TOKEN'],
      status: resolveStatusFromEnv(['X_ACCESS_TOKEN']),
      supportsAutoPublish: true,
      rateLimitPerDay: maxDaily,
      estimatedCostPerPostUsd: 0,
      relevanceBaseWeight: 0.2,
      active: true,
      lastCheckedAt: now,
    },
    {
      id: 'discord_webhooks',
      name: 'Discord Creator Hubs',
      category: 'messaging',
      description: 'Delivers rich video embeds to opt-in community servers via authorized Discord Webhooks.',
      officialIntegration: 'Discord Incoming Webhook',
      envKeys: ['DISCORD_WEBHOOK_URL'],
      status: resolveStatusFromEnv(['DISCORD_WEBHOOK_URL']),
      supportsAutoPublish: true,
      rateLimitPerDay: maxDaily,
      estimatedCostPerPostUsd: 0,
      relevanceBaseWeight: 0.18,
      active: true,
      lastCheckedAt: now,
    },
    {
      id: 'wordpress_publishers',
      name: 'WordPress Publisher Network',
      category: 'blog_media',
      description: 'Embeds video briefings and editorial summaries on connected WordPress media sites.',
      officialIntegration: 'WordPress REST API',
      envKeys: ['WORDPRESS_SITE_URL', 'WORDPRESS_USERNAME', 'WORDPRESS_APP_PASSWORD'],
      status: resolveStatusFromEnv(['WORDPRESS_SITE_URL', 'WORDPRESS_USERNAME', 'WORDPRESS_APP_PASSWORD']),
      supportsAutoPublish: true,
      rateLimitPerDay: 2,
      estimatedCostPerPostUsd: 0,
      relevanceBaseWeight: 0.16,
      active: true,
      lastCheckedAt: now,
    },
    {
      id: 'linkedin_pages',
      name: 'LinkedIn Pages',
      category: 'social',
      description: 'Distributes professional commentary and industry insights through LinkedIn Marketing API.',
      officialIntegration: 'LinkedIn Posts API',
      envKeys: ['LINKEDIN_ACCESS_TOKEN', 'LINKEDIN_AUTHOR_URN'],
      status: resolveStatusFromEnv(['LINKEDIN_ACCESS_TOKEN', 'LINKEDIN_AUTHOR_URN']),
      supportsAutoPublish: true,
      rateLimitPerDay: 2,
      estimatedCostPerPostUsd: 0,
      relevanceBaseWeight: 0.12,
      active: true,
      lastCheckedAt: now,
    },
    {
      id: 'slack_communities',
      name: 'Slack Partner Channels',
      category: 'messaging',
      description: 'Posts approved promotional announcements to media partner Slack workspaces.',
      officialIntegration: 'Slack Incoming Webhook',
      envKeys: ['SLACK_WEBHOOK_URL'],
      status: resolveStatusFromEnv(['SLACK_WEBHOOK_URL']),
      supportsAutoPublish: true,
      rateLimitPerDay: maxDaily,
      estimatedCostPerPostUsd: 0,
      relevanceBaseWeight: 0.1,
      active: true,
      lastCheckedAt: now,
    },
  ];
}

export interface RemoteStore {
  url: string;   // SUPABASE_URL
  key: string;   // SUPABASE_SERVICE_ROLE_KEY (hanya di server)
}

const REMOTE_TABLE = 'aue_state';
const REMOTE_ROW = 'main';

function remoteHeaders(remote: RemoteStore): Record<string, string> {
  return { apikey: remote.key, Authorization: 'Bearer ' + remote.key, 'Content-Type': 'application/json' };
}

function freshDatabase(): DatabaseSchema {
  return {
    version: 1,
    campaigns: [],
    channels: buildDefaultChannels(),
    jobs: [],
    clicks: [],
    logs: [
      {
        id: uuidv4(),
        campaignId: null,
        level: 'info',
        category: 'system',
        message: 'Auto Reach Engine database initialized. All integrations reflect live environment status.',
        timestamp: new Date().toISOString(),
      },
    ],
    settings: {
      schedulerIntervalMs: Number(process.env.SCHEDULER_INTERVAL_MS || 15000),
      workerIntervalMs: Number(process.env.QUEUE_WORKER_INTERVAL_MS || 5000),
      maxPostsPerChannelPerDay: Number(process.env.MAX_POSTS_PER_CHANNEL_PER_DAY || 3),
      minClickIntervalSeconds: Number(process.env.MIN_CLICK_INTERVAL_SECONDS || 10),
      autoPauseUnderperforming: true,
      strictInvalidTrafficFilter: true,
      updatedAt: new Date().toISOString(),
    },
  };
}

export class AutoReachDatabase {
  private filePath: string;
  private remote: RemoteStore | null;
  private dirty = false;
  private data: DatabaseSchema;

  // customPath: mode file (lokal dan tes). remote: mode Supabase (Vercel), data dimuat dari openRemote().
  constructor(customPath?: string, remote?: RemoteStore | null, initial?: DatabaseSchema) {
    this.remote = remote || null;
    this.filePath = this.remote ? '' : customPath || process.env.DATABASE_PATH || DEFAULT_DB_PATH;
    if (initial) {
      this.data = initial;
    } else if (this.remote) {
      this.data = freshDatabase();
      this.dirty = true;
    } else {
      this.data = this.load();
    }
    this.syncChannelConnectionStatuses();
  }

  // Muat status terakhir dari Supabase. Kalau belum ada, mulai dari database kosong.
  public static async openRemote(remote: RemoteStore): Promise<AutoReachDatabase> {
    const r = await fetch(remote.url + '/rest/v1/' + REMOTE_TABLE + '?select=data&id=eq.' + REMOTE_ROW, { headers: remoteHeaders(remote) });
    if (!r.ok) throw new Error('Database baca: ' + r.status);
    const rows = (await r.json()) as Array<{ data: DatabaseSchema }>;
    const data = rows[0] ? rows[0].data : undefined;
    const valid = !!data && Array.isArray(data.campaigns) && Array.isArray(data.jobs);
    return new AutoReachDatabase(undefined, remote, valid ? data : undefined);
  }

  // Simpan perubahan ke Supabase. Dipanggil di akhir setiap permintaan (mode Vercel).
  public async flush(): Promise<void> {
    if (!this.remote || !this.dirty) return;
    this.dirty = false;
    const r = await fetch(this.remote.url + '/rest/v1/' + REMOTE_TABLE + '?on_conflict=id', {
      method: 'POST',
      headers: { ...remoteHeaders(this.remote), Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([{ id: REMOTE_ROW, data: this.data, updated_at: new Date().toISOString() }]),
    });
    if (!r.ok) {
      this.dirty = true;
      throw new Error('Database simpan: ' + r.status);
    }
  }

  private load(): DatabaseSchema {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseSchema;
        if (parsed && Array.isArray(parsed.campaigns) && Array.isArray(parsed.jobs)) {
          return parsed;
        }
      } catch {
        // Fall through to fresh database
      }
    }

    const fresh = freshDatabase();
    this.persist(fresh);
    return fresh;
  }

  private persist(next: DatabaseSchema = this.data): void {
    if (this.remote) {
      this.dirty = true; // disimpan di flush()
      return;
    }
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  public syncChannelConnectionStatuses(): ChannelDefinition[] {
    const defaults = buildDefaultChannels();
    const byId = new Map(this.data.channels.map((c) => [c.id, c]));
    const merged = defaults.map((def) => {
      const existing = byId.get(def.id);
      return {
        ...def,
        active: existing ? existing.active : def.active,
        rateLimitPerDay: existing ? existing.rateLimitPerDay : def.rateLimitPerDay,
        lastCheckedAt: new Date().toISOString(),
      };
    });
    this.data.channels = merged;
    this.persist();
    return merged;
  }

  public getState(): DatabaseSchema {
    return this.data;
  }

  public getSettings() {
    return this.data.settings;
  }

  public updateSettings(patch: Partial<DatabaseSchema['settings']>) {
    this.data.settings = {
      ...this.data.settings,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.data.settings;
  }

  // --- Channels ---
  public listChannels(): ChannelDefinition[] {
    return this.data.channels;
  }

  public getChannel(id: string): ChannelDefinition | undefined {
    return this.data.channels.find((c) => c.id === id);
  }

  public updateChannel(id: string, patch: Partial<Pick<ChannelDefinition, 'active' | 'rateLimitPerDay'>>): ChannelDefinition | null {
    const idx = this.data.channels.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    this.data.channels[idx] = {
      ...this.data.channels[idx],
      ...patch,
      lastCheckedAt: new Date().toISOString(),
    };
    this.persist();
    return this.data.channels[idx];
  }

  // --- Campaigns ---
  public listCampaigns(): Campaign[] {
    return [...this.data.campaigns].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  public getCampaign(id: string): Campaign | undefined {
    return this.data.campaigns.find((c) => c.id === id);
  }

  public createCampaign(campaign: Campaign): Campaign {
    this.data.campaigns.unshift(campaign);
    this.persist();
    return campaign;
  }

  public updateCampaign(id: string, patch: Partial<Campaign>): Campaign | null {
    const idx = this.data.campaigns.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    this.data.campaigns[idx] = {
      ...this.data.campaigns[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.data.campaigns[idx];
  }

  public deleteCampaign(id: string): boolean {
    const before = this.data.campaigns.length;
    this.data.campaigns = this.data.campaigns.filter((c) => c.id !== id);
    this.data.jobs = this.data.jobs.filter((j) => j.campaignId !== id);
    this.data.clicks = this.data.clicks.filter((k) => k.campaignId !== id);
    const changed = this.data.campaigns.length !== before;
    if (changed) this.persist();
    return changed;
  }

  // --- Jobs ---
  public listJobs(campaignId?: string): DistributionJob[] {
    const list = campaignId
      ? this.data.jobs.filter((j) => j.campaignId === campaignId)
      : this.data.jobs;
    return [...list].sort(
      (a, b) => new Date(a.scheduledFor).getTime() - new Date(b.scheduledFor).getTime()
    );
  }

  public getJob(id: string): DistributionJob | undefined {
    return this.data.jobs.find((j) => j.id === id);
  }

  public getJobBySlug(slug: string): DistributionJob | undefined {
    return this.data.jobs.find((j) => j.trackingSlug === slug);
  }

  public hasDuplicateJob(dedupeHash: string): boolean {
    return this.data.jobs.some(
      (j) =>
        j.dedupeHash === dedupeHash &&
        ['queued', 'scheduled', 'processing', 'published'].includes(j.status)
    );
  }

  public countPostsTodayForChannel(channelId: string): number {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    return this.data.jobs.filter(
      (j) =>
        j.channelId === channelId &&
        j.status === 'published' &&
        j.executedAt &&
        new Date(j.executedAt).getTime() >= startOfDay.getTime()
    ).length;
  }

  public createJob(job: DistributionJob): DistributionJob {
    this.data.jobs.push(job);
    this.persist();
    return job;
  }

  public updateJob(id: string, patch: Partial<DistributionJob>): DistributionJob | null {
    const idx = this.data.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return null;
    this.data.jobs[idx] = {
      ...this.data.jobs[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.persist();
    return this.data.jobs[idx];
  }

  // --- Clicks ---
  public listClicks(campaignId?: string): ReferralClick[] {
    if (!campaignId) return this.data.clicks;
    return this.data.clicks.filter((c) => c.campaignId === campaignId);
  }

  public recordClick(click: ReferralClick): ReferralClick {
    this.data.clicks.push(click);
    this.persist();
    return click;
  }

  public getRecentClickForIpSlug(ipHash: string, slug: string): ReferralClick | undefined {
    for (let i = this.data.clicks.length - 1; i >= 0; i--) {
      const c = this.data.clicks[i];
      if (c.ipHash === ipHash && c.trackingSlug === slug) return c;
    }
    return undefined;
  }

  // --- Activity Logs ---
  public listLogs(campaignId?: string, limit = 100): ActivityLog[] {
    const filtered = campaignId
      ? this.data.logs.filter((l) => l.campaignId === campaignId)
      : this.data.logs;
    return [...filtered]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, limit);
  }

  public addLog(
    entry: Omit<ActivityLog, 'id' | 'timestamp'>
  ): ActivityLog {
    const log: ActivityLog = {
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.data.logs.unshift(log);
    if (this.data.logs.length > 500) {
      this.data.logs = this.data.logs.slice(0, 500);
    }
    this.persist();
    return log;
  }

  // --- Helper ---
  public static makeDedupeHash(campaignId: string, channelId: string, caption: string): string {
    return crypto
      .createHash('sha256')
      .update(`${campaignId}|${channelId}|${caption.trim().toLowerCase()}`)
      .digest('hex')
      .slice(0, 20);
  }
}
