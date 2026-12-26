import { AutoReachDatabase } from '../db';
import { Campaign, CampaignChannelAllocation } from '../types';

/**
 * Smart Distribution Engine:
 * Learns from verified referral traffic per channel, reallocates effort weights
 * toward top-performing authorized channels, and pauses channels showing poor performance
 * after a statistically meaningful sample of published posts.
 */
export function optimizeCampaignStrategy(
  db: AutoReachDatabase,
  campaignId: string
): Campaign | null {
  const campaign = db.getCampaign(campaignId);
  if (!campaign || campaign.status !== 'active' || !campaign.automationEnabled) {
    return campaign || null;
  }

  const settings = db.getSettings();
  const clicks = db.listClicks(campaignId);
  const jobs = db.listJobs(campaignId);

  const now = new Date().toISOString();
  let changed = false;

  const updated: CampaignChannelAllocation[] = campaign.channelAllocations.map((alloc) => {
    const ch = db.getChannel(alloc.channelId);
    const chClicks = clicks.filter((c) => c.channelId === alloc.channelId);
    const verified = chClicks.filter((c) => c.isValid).length;
    const blocked = chClicks.filter((c) => !c.isValid).length;
    const published = jobs.filter(
      (j) => j.channelId === alloc.channelId && j.status === 'published'
    ).length;
    const cost = jobs
      .filter((j) => j.channelId === alloc.channelId && j.status === 'published')
      .reduce((acc, j) => acc + j.costUsd, 0);

    const conversionRate = published > 0 ? Number((verified / published).toFixed(2)) : 0;

    let status = alloc.status;
    if (!ch || ch.status !== 'connected') {
      status = 'disconnected';
    } else if (
      settings.autoPauseUnderperforming &&
      published >= 3 &&
      verified === 0
    ) {
      if (status !== 'paused_low_perf') {
        changed = true;
        db.addLog({
          campaignId,
          level: 'warning',
          category: 'optimizer',
          message: `Paused ${alloc.channelName} after ${published} published posts with 0 verified referral clicks.`,
        });
      }
      status = 'paused_low_perf';
    } else if (status === 'disconnected' && ch.status === 'connected') {
      status = 'active';
      changed = true;
    }

    return {
      ...alloc,
      referralClicks: chClicks.length,
      verifiedTraffic: verified,
      invalidTrafficBlocked: blocked,
      postsPublished: published,
      costUsd: Number(cost.toFixed(2)),
      conversionRate,
      status,
      lastUpdatedAt: now,
    };
  });

  // Compute adaptive weights using smoothed performance score (base prior + verified clicks)
  const activePool = updated.filter((a) => a.status === 'active');
  if (activePool.length > 0) {
    const scores = activePool.map((a) => {
      const ch = db.getChannel(a.channelId);
      const prior = ch?.relevanceBaseWeight ?? 0.1;
      const performanceBoost = a.verifiedTraffic * 0.15;
      const invalidPenalty = Math.min(a.invalidTrafficBlocked * 0.03, 0.09);
      return Math.max(0.05, prior + performanceBoost - invalidPenalty);
    });
    const totalScore = scores.reduce((sum, s) => sum + s, 0);

    activePool.forEach((a, idx) => {
      const newWeight = Number((scores[idx] / totalScore).toFixed(3));
      if (Math.abs(newWeight - a.weight) >= 0.02) {
        changed = true;
      }
      a.weight = newWeight;
    });
  }

  updated.forEach((a) => {
    if (a.status !== 'active') {
      a.weight = 0;
    }
  });

  const totalCostUsd = Number(
    updated.reduce((sum, a) => sum + a.costUsd, 0).toFixed(2)
  );

  // Check if objective reached via verified traffic or official TikTok views
  const totalVerified = updated.reduce((sum, a) => sum + a.verifiedTraffic, 0);
  const progressValue =
    campaign.actualTikTokViews !== null
      ? campaign.actualTikTokViews
      : totalVerified;

  let nextStatus: Campaign['status'] = campaign.status;
  if (progressValue >= campaign.targetViews) {
    nextStatus = 'completed';
    db.addLog({
      campaignId,
      level: 'success',
      category: 'optimizer',
      message: `Campaign target of ${campaign.targetViews.toLocaleString()} reached based on ${
        campaign.actualTikTokViews !== null ? 'official TikTok views' : 'verified referral traffic'
      }.`,
    });
  } else if (changed) {
    db.addLog({
      campaignId,
      level: 'info',
      category: 'optimizer',
      message: 'Smart Distribution Engine rebalanced channel weights using latest verified performance data.',
    });
  }

  return db.updateCampaign(campaignId, {
    channelAllocations: updated,
    totalCostUsd,
    status: nextStatus,
  });
}
