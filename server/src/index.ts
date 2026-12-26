import path from 'path';
import fs from 'fs';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';
import { AutoReachDatabase, RemoteStore } from './db';
import { AutomationScheduler } from './services/scheduler';
import { createApiRouter } from './routes/api';
import { validateIncomingClick } from './services/trafficGuard';
import { optimizeCampaignStrategy } from './services/optimizer';

dotenv.config();

const PORT = Number(process.env.PORT || 4000);

// Bagian aplikasi yang sama untuk lokal (server Node) dan Vercel (fungsi serverless).
export function buildApp(db: AutoReachDatabase, scheduler: AutomationScheduler) {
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

  // Pemicu berkala dari luar (pg_cron di Supabase, lihat supabase/aue_v1.sql). Wajib pakai CRON_SECRET.
  app.post('/api/cron', async (req, res) => {
    const secret = process.env.CRON_SECRET || '';
    if (!secret || req.headers.authorization !== 'Bearer ' + secret) {
      res.status(401).json({ error: 'Tidak berwenang' });
      return;
    }
    const processed = await scheduler.runQueueTick();
    await scheduler.runOptimizationTick();
    res.json({ ok: true, processed, at: new Date().toISOString() });
  });

  app.use('/api', createApiRouter(db, scheduler));

  // Frontend React (hanya kalau folder build-nya ada, misalnya saat jalan lokal)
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

  return app;
}

// Mode lokal dan tes: database di file JSON.
export function createApp(dbPath?: string) {
  const db = new AutoReachDatabase(dbPath);
  const scheduler = new AutomationScheduler(db);
  return { app: buildApp(db, scheduler), db, scheduler };
}

// Mode Vercel: tiap permintaan memuat status dari Supabase, lalu menyimpannya lagi setelah respons selesai.
export async function handleRemote(req: any, res: any): Promise<void> {
  const remote: RemoteStore = { url: process.env.SUPABASE_URL || '', key: process.env.SUPABASE_SERVICE_ROLE_KEY || '' };
  if (!remote.url || !remote.key) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum diisi di Vercel.' }));
    return;
  }
  // Rewrite /r/:slug diteruskan sebagai /api/r?slug=... (lihat vercel.json), dikembalikan ke bentuk aslinya di sini.
  const u = new URL(req.url || '/', 'http://localhost');
  if (u.pathname === '/api/r') req.url = '/r/' + encodeURIComponent(u.searchParams.get('slug') || '');

  const db = await AutoReachDatabase.openRemote(remote);
  const scheduler = new AutomationScheduler(db);
  const app = buildApp(db, scheduler);
  const done = new Promise<void>((resolve) => {
    res.on('finish', () => resolve());
    res.on('close', () => resolve());
  });
  app(req, res);
  await done;
  await db.flush().catch((e: Error) => console.log('flush:', e.message));
}

if (require.main === module) {
  const { app, scheduler } = createApp();
  scheduler.start();
  app.listen(PORT, () => {
    console.log(`Auto Reach Engine server running on http://localhost:${PORT}`);
  });
}
