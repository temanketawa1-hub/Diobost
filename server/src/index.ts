import path from 'path';
import fs from 'fs';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import { AutoReachDatabase } from './db';
import { AutomationScheduler } from './services/scheduler';
import { createApiRouter } from './routes/api';
import { validateIncomingClick } from './services/trafficGuard';
import { optimizeCampaignStrategy } from './services/optimizer';

dotenv.config();

const PORT = Number(process.env.PORT || 4000);

export function createApp(dbPath?: string) {
  const db = new AutoReachDatabase(dbPath);
  const scheduler = new AutomationScheduler(db);
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  // Real referral tracking redirect endpoint: /r/:slug
  // Screens for bots/duplicate rapid clicks, records verified referral traffic, and redirects cleanly.
  app.get('/r/:slug', (req, res) => {
    const slug = req.params.slug;
    const job = db.getJobBySlug(slug);
    if (!job) {
      res.status(404).json({ error: 'Tracking link not found.' });
      return;
    }

    const campaign = db.getCampaign(job.campaignId);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }

    const clientIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const userAgent = req.headers['user-agent'] || '';
    const referer = req.headers.referer || null;

    const validation = validateIncomingClick(db, clientIp, userAgent, slug);
    db.recordClick({
      id: uuidv4(),
      campaignId: campaign.id,
      jobId: job.id,
      channelId: job.channelId,
      trackingSlug: slug,
      ipHash: validation.ipHash,
      userAgent: userAgent.slice(0, 200),
      referer,
      isValid: validation.isValid,
      invalidReason: validation.invalidReason,
      timestamp: new Date().toISOString(),
    });

    if (!validation.isValid) {
      db.addLog({
        campaignId: campaign.id,
        level: 'warning',
        category: 'traffic_guard',
        message: `Blocked invalid referral click on ${job.channelName} (${validation.invalidReason}).`,
      });
    }

    optimizeCampaignStrategy(db, campaign.id);

    const targetUrl = new URL(campaign.tiktokUrl);
    targetUrl.searchParams.set('utm_source', job.channelId);
    targetUrl.searchParams.set('utm_medium', 'auto_reach_engine');
    targetUrl.searchParams.set('utm_campaign', campaign.id.slice(0, 8));
    res.redirect(302, targetUrl.toString());
  });

  app.use('/api', createApiRouter(db, scheduler));

  // Serve built React frontend in production
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/r/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return { app, db, scheduler };
}

if (require.main === module) {
  const { app, scheduler } = createApp();
  scheduler.start();
  app.listen(PORT, () => {
    console.log(`Auto Reach Engine server running on http://localhost:${PORT}`);
  });
}
