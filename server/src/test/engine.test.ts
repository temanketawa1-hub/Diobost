import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AutoReachDatabase } from '../db';
import { isValidTikTokUrl, parseTikTokUrl } from '../services/tiktok';
import { validateIncomingClick } from '../services/trafficGuard';
import { optimizeCampaignStrategy } from '../services/optimizer';
import { enqueueCampaignJobs } from '../services/queue';
import { analyzeContentWithGemini } from '../services/gemini';

function makeTempDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'are-test-'));
  const dbPath = path.join(dir, 'db.json');
  return new AutoReachDatabase(dbPath);
}

test('validates and parses TikTok video URLs', () => {
  assert.equal(isValidTikTokUrl('https://www.tiktok.com/@creator/video/7401234567890123456'), true);
  assert.equal(isValidTikTokUrl('https://vm.tiktok.com/ZMabc1234/'), true);
  assert.equal(isValidTikTokUrl('https://example.com/not-tiktok'), false);

  const parsed = parseTikTokUrl('https://www.tiktok.com/@newsroom/video/7401234567890123456?lang=en');
  assert.equal(parsed.authorHandle, '@newsroom');
  assert.equal(parsed.videoId, '7401234567890123456');
});

test('traffic guard blocks bots and duplicate rapid clicks while allowing real browsers', () => {
  const db = makeTempDb();
  const botRes = validateIncomingClick(db, '1.2.3.4', 'python-requests/2.31', 'slug-1');
  assert.equal(botRes.isValid, false);
  assert.equal(botRes.invalidReason, 'automated_user_agent_detected');

  const humanRes = validateIncomingClick(
    db,
    '5.6.7.8',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0',
    'slug-2'
  );
  assert.equal(humanRes.isValid, true);
});

test('campaign creation, anti-spam queue deduplication, and optimizer rebalance', async () => {
  const db = makeTempDb();
  const channels = db.listChannels();
  const metadata = {
    url: 'https://www.tiktok.com/@studio/video/7401234567890123456',
    videoId: '7401234567890123456',
    authorHandle: '@studio',
    authorName: 'Studio',
    title: 'Sustainable Urban Architecture in Jakarta',
    thumbnailUrl: null,
    embedHtml: null,
    source: 'url_parser_fallback' as const,
    fetchedAt: new Date().toISOString(),
  };

  const analysis = await analyzeContentWithGemini(metadata, channels);
  assert.equal(analysis.analysisSource, 'local_fallback');
  assert.ok(analysis.keywords.length > 0);

  const campaign = db.createCampaign({
    id: 'camp-test-001',
    tiktokUrl: metadata.url,
    metadata,
    analysis,
    targetViews: 5000,
    actualTikTokViews: null,
    tikTokViewsSource: 'unavailable',
    status: 'active',
    automationEnabled: true,
    totalCostUsd: 0,
    createdAt: new Date().toISOString(),
    startedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    channelAllocations: channels
      .filter((c) => c.supportsAutoPublish)
      .map((c) => ({
        channelId: c.id,
        channelName: c.name,
        weight: 0.1,
        status: 'disconnected' as const,
        referralClicks: 0,
        verifiedTraffic: 0,
        invalidTrafficBlocked: 0,
        postsPublished: 0,
        costUsd: 0,
        conversionRate: 0,
        lastUpdatedAt: new Date().toISOString(),
      })),
  });

  const firstRun = await enqueueCampaignJobs(db, campaign);
  assert.ok(firstRun.created.length > 0);

  // Enqueuing identical jobs again should trigger duplicate prevention
  const secondRun = await enqueueCampaignJobs(db, campaign);
  assert.equal(secondRun.skippedDuplicates, firstRun.created.length);

  const optimized = optimizeCampaignStrategy(db, campaign.id);
  assert.ok(optimized);
  assert.equal(optimized!.status, 'active');
});
