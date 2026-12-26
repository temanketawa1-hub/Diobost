import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { AutoReachDatabase } from '../db';
import { Campaign, CampaignChannelAllocation } from '../types';
import {
  fetchOfficialTikTokViews,
  fetchTikTokMetadata,
  isValidTikTokUrl,
} from '../services/tiktok';
import { analyzeContentWithGemini } from '../services/gemini';
import { enqueueCampaignJobs } from '../services/queue';
import { optimizeCampaignStrategy } from '../services/optimizer';
import { AutomationScheduler } from '../services/scheduler';

export function createApiRouter(
  db: AutoReachDatabase,
  scheduler: AutomationScheduler
): Router {
  const router = Router();

  // Health & system status
  router.get('/health', (_req: Request, res: Response) => {
    const channels = db.syncChannelConnectionStatuses();
    const connectedCount = channels.filter((c) => c.status === 'connected').length;
    res.json({
      ok: true,
      service: 'auto-reach-engine',
      timestamp: new Date().toISOString(),
      scheduler: scheduler.getStatus(),
      integrations: {
        total: channels.length,
        connected: connectedCount,
        gemini: channels.find((c) => c.id === 'gemini_ai')?.status || 'api_key_required',
        tiktok: channels.find((c) => c.id === 'tiktok_official')?.status || 'public_oembed',
      },
    });
  });

  // Aggregated analytics dashboard
  router.get('/analytics/overview', (_req: Request, res: Response) => {
    const campaigns = db.listCampaigns();
    const clicks = db.listClicks();
    const jobs = db.listJobs();
    const channels = db.listChannels();

    const totalReferralClicks = clicks.length;
    const totalVerifiedTraffic = clicks.filter((c) => c.isValid).length;
    const totalInvalidBlocked = clicks.filter((c) => !c.isValid).length;
    const totalCostUsd = Number(
      campaigns.reduce((sum, c) => sum + c.totalCostUsd, 0).toFixed(2)
    );
    const totalTargetViews = campaigns.reduce((sum, c) => sum + c.targetViews, 0);
    const officialViewsCampaigns = campaigns.filter((c) => c.actualTikTokViews !== null);
    const totalActualTikTokViews =
      officialViewsCampaigns.length > 0
        ? officialViewsCampaigns.reduce((sum, c) => sum + (c.actualTikTokViews || 0), 0)
        : null;

    const progressNumerator =
      totalActualTikTokViews !== null ? totalActualTikTokViews : totalVerifiedTraffic;
    const completionPct =
      totalTargetViews > 0
        ? Number(Math.min(100, (progressNumerator / totalTargetViews) * 100).toFixed(1))
        : 0;

    // Channel contributions across all campaigns
    const channelStats = channels
      .filter((ch) => ch.supportsAutoPublish)
      .map((ch) => {
        const chClicks = clicks.filter((k) => k.channelId === ch.id);
        const chJobs = jobs.filter((j) => j.channelId === ch.id);
        return {
          channelId: ch.id,
          channelName: ch.name,
          category: ch.category,
          status: ch.status,
          referralClicks: chClicks.length,
          verifiedTraffic: chClicks.filter((k) => k.isValid).length,
          invalidBlocked: chClicks.filter((k) => !k.isValid).length,
          jobsScheduled: chJobs.filter((j) => j.status === 'scheduled').length,
          jobsPublished: chJobs.filter((j) => j.status === 'published').length,
          jobsDisconnected: chJobs.filter((j) => j.status === 'skipped_disconnected').length,
        };
      });

    res.json({
      totals: {
        campaigns: campaigns.length,
        activeCampaigns: campaigns.filter((c) => c.status === 'active').length,
        totalReferralClicks,
        totalVerifiedTraffic,
        totalInvalidBlocked,
        totalActualTikTokViews,
        tikTokViewsAvailable: totalActualTikTokViews !== null,
        totalTargetViews,
        completionPct,
        totalCostUsd,
      },
      automation: {
        schedulerRunning: scheduler.getStatus().running,
        lastTickAt: scheduler.getStatus().lastTickAt,
        queuedJobs: jobs.filter((j) => j.status === 'queued' || j.status === 'scheduled').length,
        publishedJobs: jobs.filter((j) => j.status === 'published').length,
        disconnectedJobs: jobs.filter((j) => j.status === 'skipped_disconnected').length,
      },
      channelStats,
      recentLogs: db.listLogs(undefined, 25),
    });
  });

  // Step 1 & 2: Analyze a TikTok URL before starting a campaign
  router.post('/analyze', async (req: Request, res: Response) => {
    const { url } = req.body as { url?: string };
    if (!url || !isValidTikTokUrl(url)) {
      res.status(400).json({
        error: 'Please enter a valid TikTok video URL (e.g. https://www.tiktok.com/@creator/video/123456789).',
      });
      return;
    }

    const channels = db.syncChannelConnectionStatuses();
    const metadata = await fetchTikTokMetadata(url);
    const analysis = await analyzeContentWithGemini(metadata, channels);
    const officialViews = await fetchOfficialTikTokViews(metadata.videoId);

    db.addLog({
      campaignId: null,
      level: 'info',
      category: 'analysis',
      message: `Analyzed TikTok URL (${metadata.source} + ${analysis.analysisSource}): "${metadata.title}"`,
    });

    res.json({
      metadata,
      analysis,
      actualTikTokViews: officialViews.views,
      tikTokViewsSource: officialViews.source,
    });
  });

  // Campaigns CRUD & lifecycle
  router.get('/campaigns', (_req: Request, res: Response) => {
    res.json({ campaigns: db.listCampaigns() });
  });

  router.get('/campaigns/:id', (req: Request, res: Response) => {
    const campaign = db.getCampaign(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    res.json({
      campaign,
      jobs: db.listJobs(campaign.id),
      clicks: db.listClicks(campaign.id),
      logs: db.listLogs(campaign.id, 100),
    });
  });

  // Step 3 & 4: Create & START autonomous campaign
  router.post('/campaigns', async (req: Request, res: Response) => {
    const { url, targetViews, autoStart = true, cachedMetadata, cachedAnalysis } = req.body as {
      url?: string;
      targetViews?: number;
      autoStart?: boolean;
      cachedMetadata?: Campaign['metadata'];
      cachedAnalysis?: Campaign['analysis'];
    };

    if (!url || !isValidTikTokUrl(url)) {
      res.status(400).json({ error: 'Valid TikTok video URL is required.' });
      return;
    }

    const numericTarget = Number(targetViews);
    if (!Number.isFinite(numericTarget) || numericTarget < 100 || numericTarget > 10_000_000) {
      res.status(400).json({ error: 'Target views must be a number between 100 and 10,000,000.' });
      return;
    }

    const channels = db.syncChannelConnectionStatuses();
    const metadata = cachedMetadata?.url ? cachedMetadata : await fetchTikTokMetadata(url);
    const analysis =
      cachedAnalysis?.topic ? cachedAnalysis : await analyzeContentWithGemini(metadata, channels);
    const officialViews = await fetchOfficialTikTokViews(metadata.videoId);

    const distributable = channels.filter((c) => c.supportsAutoPublish && c.active);
    const totalBase = distributable.reduce((s, c) => s + c.relevanceBaseWeight, 0) || 1;

    const channelAllocations: CampaignChannelAllocation[] = distributable.map((ch) => ({
      channelId: ch.id,
      channelName: ch.name,
      weight: ch.status === 'connected' ? Number((ch.relevanceBaseWeight / totalBase).toFixed(3)) : 0,
      status: ch.status === 'connected' ? 'active' : 'disconnected',
      referralClicks: 0,
      verifiedTraffic: 0,
      invalidTrafficBlocked: 0,
      postsPublished: 0,
      costUsd: 0,
      conversionRate: 0,
      lastUpdatedAt: new Date().toISOString(),
    }));

    const now = new Date().toISOString();
    const campaign: Campaign = {
      id: uuidv4(),
      tiktokUrl: metadata.url,
      metadata,
      analysis,
      targetViews: Math.round(numericTarget),
      actualTikTokViews: officialViews.views,
      tikTokViewsSource: officialViews.source,
      status: autoStart ? 'active' : 'draft',
      automationEnabled: Boolean(autoStart),
      totalCostUsd: 0,
      createdAt: now,
      startedAt: autoStart ? now : null,
      updatedAt: now,
      channelAllocations,
    };

    db.createCampaign(campaign);
    db.addLog({
      campaignId: campaign.id,
      level: 'success',
      category: 'system',
      message: `Campaign created for "${metadata.title}" with objective ${campaign.targetViews.toLocaleString()} views (not guaranteed).`,
    });

    const queueResult = await enqueueCampaignJobs(db, campaign);
    if (autoStart) {
      await scheduler.runQueueTick();
      optimizeCampaignStrategy(db, campaign.id);
    }

    res.status(201).json({
      campaign: db.getCampaign(campaign.id),
      jobsCreated: queueResult.created.length,
      duplicatesPrevented: queueResult.skippedDuplicates,
    });
  });

  // Start / Pause / Stop / Resume campaign
  router.patch('/campaigns/:id/status', async (req: Request, res: Response) => {
    const { action } = req.body as { action?: 'start' | 'pause' | 'stop' };
    const campaign = db.getCampaign(req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    if (action === 'start') {
      const updated = db.updateCampaign(campaign.id, {
        status: 'active',
        automationEnabled: true,
        startedAt: campaign.startedAt || new Date().toISOString(),
      });
      db.addLog({
        campaignId: campaign.id,
        level: 'success',
        category: 'scheduler',
        message: 'Autonomous distribution engine started/resumed.',
      });
      await scheduler.runQueueTick();
      res.json({ campaign: updated });
      return;
    }

    if (action === 'pause') {
      const updated = db.updateCampaign(campaign.id, {
        status: 'paused',
        automationEnabled: false,
      });
      db.addLog({
        campaignId: campaign.id,
        level: 'warning',
        category: 'scheduler',
        message: 'Campaign paused by user.',
      });
      res.json({ campaign: updated });
      return;
    }

    if (action === 'stop') {
      const updated = db.updateCampaign(campaign.id, {
        status: 'stopped',
        automationEnabled: false,
      });
      db.addLog({
        campaignId: campaign.id,
        level: 'info',
        category: 'scheduler',
        message: 'Campaign stopped by user.',
      });
      res.json({ campaign: updated });
      return;
    }

    res.status(400).json({ error: 'Invalid action. Use "start", "pause", or "stop".' });
  });

  router.delete('/campaigns/:id', (req: Request, res: Response) => {
    const deleted = db.deleteCampaign(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    db.addLog({
      campaignId: null,
      level: 'info',
      category: 'system',
      message: `Deleted campaign ${req.params.id}.`,
    });
    res.json({ deleted: true });
  });

  // Trigger manual optimization pass
  router.post('/campaigns/:id/optimize', (req: Request, res: Response) => {
    const updated = optimizeCampaignStrategy(db, req.params.id);
    if (!updated) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    res.json({ campaign: updated });
  });

  // Jobs queue
  router.get('/jobs', (req: Request, res: Response) => {
    const campaignId = typeof req.query.campaignId === 'string' ? req.query.campaignId : undefined;
    res.json({ jobs: db.listJobs(campaignId) });
  });

  router.post('/jobs/run-tick', async (_req: Request, res: Response) => {
    const processed = await scheduler.runQueueTick();
    res.json({ processed, lastTickAt: scheduler.getStatus().lastTickAt });
  });

  // Channels & Integrations
  router.get('/channels', (_req: Request, res: Response) => {
    res.json({ channels: db.syncChannelConnectionStatuses() });
  });

  router.patch('/channels/:id', (req: Request, res: Response) => {
    const { active, rateLimitPerDay } = req.body as {
      active?: boolean;
      rateLimitPerDay?: number;
    };
    const updated = db.updateChannel(req.params.id, {
      ...(typeof active === 'boolean' ? { active } : {}),
      ...(typeof rateLimitPerDay === 'number' && rateLimitPerDay >= 1 && rateLimitPerDay <= 20
        ? { rateLimitPerDay }
        : {}),
    });
    if (!updated) {
      res.status(404).json({ error: 'Channel not found.' });
      return;
    }
    db.addLog({
      campaignId: null,
      level: 'info',
      category: 'integration',
      message: `Updated ${updated.name} (active=${updated.active}, max/day=${updated.rateLimitPerDay}).`,
    });
    res.json({ channel: updated });
  });

  // Activity logs
  router.get('/logs', (req: Request, res: Response) => {
    const campaignId = typeof req.query.campaignId === 'string' ? req.query.campaignId : undefined;
    const limit = Number(req.query.limit || 100);
    res.json({ logs: db.listLogs(campaignId, Math.min(250, Math.max(1, limit))) });
  });

  // Settings
  router.get('/settings', (_req: Request, res: Response) => {
    res.json({ settings: db.getSettings() });
  });

  router.patch('/settings', (req: Request, res: Response) => {
    const updated = db.updateSettings(req.body || {});
    db.addLog({
      campaignId: null,
      level: 'info',
      category: 'system',
      message: 'Engine automation settings updated.',
    });
    res.json({ settings: updated });
  });

  return router;
}
