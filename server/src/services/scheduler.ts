import { AutoReachDatabase } from '../db';
import { optimizeCampaignStrategy } from './optimizer';
import { processDueQueueJobs } from './queue';
import { fetchOfficialTikTokViews } from './tiktok';

export class AutomationScheduler {
  private db: AutoReachDatabase;
  private workerTimer: NodeJS.Timeout | null = null;
  private optimizerTimer: NodeJS.Timeout | null = null;
  private running = false;
  private lastTickAt: string | null = null;

  constructor(db: AutoReachDatabase) {
    this.db = db;
  }

  public start(): void {
    if (this.running) return;
    this.running = true;

    const settings = this.db.getSettings();
    this.workerTimer = setInterval(() => {
      void this.runQueueTick();
    }, Math.max(2000, settings.workerIntervalMs));

    this.optimizerTimer = setInterval(() => {
      void this.runOptimizationTick();
    }, Math.max(5000, settings.schedulerIntervalMs));

    this.db.addLog({
      campaignId: null,
      level: 'info',
      category: 'scheduler',
      message: `Automation scheduler started (queue ${settings.workerIntervalMs / 1000}s, optimizer ${settings.schedulerIntervalMs / 1000}s).`,
    });
  }

  public stop(): void {
    if (this.workerTimer) clearInterval(this.workerTimer);
    if (this.optimizerTimer) clearInterval(this.optimizerTimer);
    this.workerTimer = null;
    this.optimizerTimer = null;
    this.running = false;
  }

  public getStatus() {
    return {
      running: this.running,
      lastTickAt: this.lastTickAt,
    };
  }

  public async runQueueTick(): Promise<number> {
    this.lastTickAt = new Date().toISOString();
    return processDueQueueJobs(this.db);
  }

  public async runOptimizationTick(): Promise<void> {
    this.lastTickAt = new Date().toISOString();
    const activeCampaigns = this.db
      .listCampaigns()
      .filter((c) => c.status === 'active' && c.automationEnabled);

    for (const campaign of activeCampaigns) {
      // Check official TikTok API for actual view count when configured
      if (campaign.metadata.videoId) {
        const official = await fetchOfficialTikTokViews(campaign.metadata.videoId);
        if (official.source === 'tiktok_official_api' && official.views !== null) {
          this.db.updateCampaign(campaign.id, {
            actualTikTokViews: official.views,
            tikTokViewsSource: 'tiktok_official_api',
          });
        }
      }
      optimizeCampaignStrategy(this.db, campaign.id);
    }
  }
}
