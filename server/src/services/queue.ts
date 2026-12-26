import { v4 as uuidv4 } from 'uuid';
import { AutoReachDatabase } from '../db';
import { Campaign, ChannelDefinition, DistributionJob } from '../types';
import { generateChannelCaption } from './gemini';

export function buildTrackingUrl(slug: string): string {
  const base = (process.env.PUBLIC_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
  return `${base}/r/${slug}`;
}

/**
 * Schedules distribution jobs for an active campaign across authorized channels.
 * Prevents duplicate submissions via SHA-256 deduplication hash.
 */
export async function enqueueCampaignJobs(
  db: AutoReachDatabase,
  campaign: Campaign
): Promise<{ created: DistributionJob[]; skippedDuplicates: number }> {
  const created: DistributionJob[] = [];
  let skippedDuplicates = 0;

  if (!campaign.analysis) {
    return { created, skippedDuplicates };
  }

  const eligibleChannels = db
    .listChannels()
    .filter((ch) => ch.supportsAutoPublish && ch.active);

  const nowMs = Date.now();
  let offsetMinutes = 0;

  for (const ch of eligibleChannels) {
    const slug = `${campaign.id.slice(0, 6)}-${ch.id.slice(0, 6)}-${uuidv4().slice(0, 6)}`;
    const trackingUrl = buildTrackingUrl(slug);
    const captionData = await generateChannelCaption(
      campaign.metadata,
      campaign.analysis,
      ch,
      trackingUrl
    );
    const dedupeHash = AutoReachDatabase.makeDedupeHash(
      campaign.id,
      ch.id,
      captionData.caption
    );

    if (db.hasDuplicateJob(dedupeHash)) {
      skippedDuplicates += 1;
      db.addLog({
        campaignId: campaign.id,
        level: 'info',
        category: 'queue',
        message: `Prevented duplicate submission for ${ch.name}.`,
      });
      continue;
    }

    const isConnected = ch.status === 'connected';
    const scheduledFor = new Date(nowMs + offsetMinutes * 60_000).toISOString();
    offsetMinutes += 5;

    const job: DistributionJob = {
      id: uuidv4(),
      campaignId: campaign.id,
      channelId: ch.id,
      channelName: ch.name,
      trackingSlug: slug,
      trackingUrl,
      caption: captionData.caption,
      hashtags: captionData.hashtags,
      dedupeHash,
      scheduledFor,
      status: isConnected ? 'scheduled' : 'skipped_disconnected',
      attempts: 0,
      maxAttempts: 3,
      costUsd: ch.estimatedCostPerPostUsd,
      externalPostId: null,
      externalPostUrl: null,
      errorMessage: isConnected
        ? null
        : `Channel "${ch.name}" is not connected. Add ${ch.envKeys.join(', ')} in .env to enable automated publishing.`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      executedAt: null,
    };

    db.createJob(job);
    created.push(job);
  }

  db.addLog({
    campaignId: campaign.id,
    level: 'success',
    category: 'queue',
    message: `Prepared ${created.length} channel distribution jobs (${created.filter((j) => j.status === 'scheduled').length} scheduled, ${created.filter((j) => j.status === 'skipped_disconnected').length} awaiting API credentials, ${skippedDuplicates} duplicates prevented).`,
  });

  return { created, skippedDuplicates };
}

/**
 * Dispatches a single scheduled job ONLY to genuinely configured official webhooks/APIs.
 * Never simulates fake external posts.
 */
async function dispatchToAuthorizedChannel(
  job: DistributionJob,
  channel: ChannelDefinition
): Promise<{ ok: boolean; externalPostId?: string; externalPostUrl?: string; error?: string }> {
  if (channel.status !== 'connected') {
    return {
      ok: false,
      error: `Integration disconnected: missing ${channel.envKeys.join(', ')}`,
    };
  }

  try {
    if (channel.id === 'discord_webhooks' && process.env.DISCORD_WEBHOOK_URL) {
      const res = await fetch(process.env.DISCORD_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: job.caption }),
      });
      if (!res.ok) return { ok: false, error: `Discord webhook HTTP ${res.status}` };
      return { ok: true, externalPostId: `discord-${Date.now()}` };
    }

    if (channel.id === 'slack_communities' && process.env.SLACK_WEBHOOK_URL) {
      const res = await fetch(process.env.SLACK_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: job.caption }),
      });
      if (!res.ok) return { ok: false, error: `Slack webhook HTTP ${res.status}` };
      return { ok: true, externalPostId: `slack-${Date.now()}` };
    }

    if (
      channel.id === 'wordpress_publishers' &&
      process.env.WORDPRESS_SITE_URL &&
      process.env.WORDPRESS_USERNAME &&
      process.env.WORDPRESS_APP_PASSWORD
    ) {
      const auth = Buffer.from(
        `${process.env.WORDPRESS_USERNAME}:${process.env.WORDPRESS_APP_PASSWORD}`
      ).toString('base64');
      const endpoint = `${process.env.WORDPRESS_SITE_URL.replace(/\/$/, '')}/wp-json/wp/v2/posts`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: job.caption.slice(0, 80),
          content: job.caption,
          status: 'draft', // Safe default: draft for publisher approval
        }),
      });
      if (!res.ok) return { ok: false, error: `WordPress API HTTP ${res.status}` };
      const post = (await res.json()) as { id?: number; link?: string };
      return {
        ok: true,
        externalPostId: post.id ? String(post.id) : undefined,
        externalPostUrl: post.link,
      };
    }

    return {
      ok: false,
      error: `OAuth publisher adapter for "${channel.name}" requires live user authorization tokens.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network dispatch failure',
    };
  }
}

export async function processDueQueueJobs(db: AutoReachDatabase): Promise<number> {
  const now = Date.now();
  const due = db
    .listJobs()
    .filter(
      (j) =>
        (j.status === 'scheduled' || j.status === 'queued') &&
        new Date(j.scheduledFor).getTime() <= now
    );

  let processed = 0;

  for (const job of due) {
    const campaign = db.getCampaign(job.campaignId);
    if (!campaign || campaign.status !== 'active' || !campaign.automationEnabled) {
      continue;
    }

    const channel = db.getChannel(job.channelId);
    if (!channel || !channel.active || channel.status !== 'connected') {
      db.updateJob(job.id, {
        status: 'skipped_disconnected',
        errorMessage: 'Channel is disconnected or disabled.',
      });
      continue;
    }

    // Anti-spam daily rate limit
    const sentToday = db.countPostsTodayForChannel(channel.id);
    if (sentToday >= channel.rateLimitPerDay) {
      const tomorrow = new Date();
      tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
      tomorrow.setUTCHours(9, 0, 0, 0);
      db.updateJob(job.id, {
        scheduledFor: tomorrow.toISOString(),
        errorMessage: `Daily rate limit (${channel.rateLimitPerDay}/day) reached; rescheduled.`,
      });
      db.addLog({
        campaignId: job.campaignId,
        level: 'warning',
        category: 'queue',
        message: `Rate limit reached for ${channel.name}; job rescheduled to avoid spam.`,
      });
      continue;
    }

    db.updateJob(job.id, { status: 'processing', attempts: job.attempts + 1 });
    const outcome = await dispatchToAuthorizedChannel(job, channel);
    processed += 1;

    if (outcome.ok) {
      db.updateJob(job.id, {
        status: 'published',
        externalPostId: outcome.externalPostId || null,
        externalPostUrl: outcome.externalPostUrl || null,
        errorMessage: null,
        executedAt: new Date().toISOString(),
      });
      db.addLog({
        campaignId: job.campaignId,
        level: 'success',
        category: 'distribution',
        message: `Published promotional post to ${channel.name}.`,
      });
    } else {
      const exhausted = job.attempts + 1 >= job.maxAttempts;
      db.updateJob(job.id, {
        status: exhausted ? 'failed' : 'scheduled',
        scheduledFor: exhausted
          ? job.scheduledFor
          : new Date(Date.now() + 10 * 60_000).toISOString(),
        errorMessage: outcome.error || 'Dispatch failed',
      });
      db.addLog({
        campaignId: job.campaignId,
        level: exhausted ? 'error' : 'warning',
        category: 'distribution',
        message: `${channel.name} dispatch failed: ${outcome.error || 'Unknown error'}`,
      });
    }
  }

  return processed;
}
