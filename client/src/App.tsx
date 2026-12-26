import React, { useCallback, useEffect, useState } from 'react';
import {
  Rocket,
  LayoutDashboard,
  Layers,
  ListChecks,
  Plug,
  ScrollText,
  Settings,
} from 'lucide-react';
import { api } from './api';
import {
  ActivityLog,
  Campaign,
  ChannelDefinition,
  DistributionJob,
  OverviewResponse,
} from './types';
import { LaunchFlow } from './components/LaunchFlow';
import { Dashboard } from './components/Dashboard';
import {
  ActivityLogView,
  CampaignsView,
  ChannelsView,
  QueueView,
  SettingsView,
} from './components/ManagementViews';

type Tab = 'launch' | 'dashboard' | 'campaigns' | 'queue' | 'channels' | 'logs' | 'settings';

const NAV_ITEMS: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
  { id: 'launch', label: 'Launch Engine', icon: <Rocket size={16} /> },
  { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={16} /> },
  { id: 'campaigns', label: 'Campaigns', icon: <Layers size={16} /> },
  { id: 'queue', label: 'Job Queue', icon: <ListChecks size={16} /> },
  { id: 'channels', label: 'Integrations', icon: <Plug size={16} /> },
  { id: 'logs', label: 'Activity Log', icon: <ScrollText size={16} /> },
  { id: 'settings', label: 'Compliance', icon: <Settings size={16} /> },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('launch');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [jobs, setJobs] = useState<DistributionJob[]>([]);
  const [channels, setChannels] = useState<ChannelDefinition[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  const refreshAll = useCallback(async () => {
    try {
      const [ov, cp, jb, ch, lg] = await Promise.all([
        api.overview(),
        api.listCampaigns(),
        api.listJobs(),
        api.listChannels(),
        api.listLogs(120),
      ]);
      setOverview(ov);
      setCampaigns(cp.campaigns);
      setJobs(jb.jobs);
      setChannels(ch.channels);
      setLogs(lg.logs);
    } catch {
      // Backend may be starting up
    }
  }, []);

  useEffect(() => {
    void refreshAll();
    const timer = setInterval(() => void refreshAll(), 10000);
    return () => clearInterval(timer);
  }, [refreshAll]);

  const titles: Record<Tab, { title: string; subtitle: string }> = {
    launch: {
      title: 'Auto Reach Engine',
      subtitle: 'Enter a TikTok URL, select your view objective, and click START for autonomous organic distribution.',
    },
    dashboard: {
      title: 'Analytics Dashboard',
      subtitle: 'Verified referral traffic, official TikTok metrics, and channel allocation performance.',
    },
    campaigns: {
      title: 'Campaigns',
      subtitle: 'Manage autonomous distribution lifecycle and trigger smart rebalancing.',
    },
    queue: {
      title: 'Background Job Queue',
      subtitle: 'Anti-spam scheduled posts, deduplication status, and real tracking URLs.',
    },
    channels: {
      title: 'Authorized Integrations',
      subtitle: 'Live connection status for every official API and webhook connector.',
    },
    logs: {
      title: 'Activity History',
      subtitle: 'Audit log of content analyses, dispatches, bot blocks, and optimizer actions.',
    },
    settings: {
      title: 'Compliance & Guardrails',
      subtitle: 'Platform ethics, integration transparency, and traffic verification rules.',
    },
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">AR</div>
          <div>
            <div className="brand-name">AUTO REACH</div>
            <div className="brand-sub">Distribution Engine</div>
          </div>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              className={`nav-btn ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div style={{ marginTop: 'auto', padding: '12px', borderRadius: 10, background: 'var(--bg-elevated)', fontSize: 11.5, color: 'var(--text-muted)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span>Scheduler</span>
            <strong style={{ color: overview?.automation.schedulerRunning ? '#6ee7a0' : '#fcd34d' }}>
              {overview?.automation.schedulerRunning ? 'ACTIVE' : 'SYNCING'}
            </strong>
          </div>
          <div>Authorized channels only · Zero fake views</div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <h1 className="page-title">{titles[tab].title}</h1>
            <p className="page-subtitle">{titles[tab].subtitle}</p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="badge badge-blue">
              {overview?.totals.activeCampaigns ?? 0} Active Campaigns
            </span>
          </div>
        </header>

        {tab === 'launch' && (
          <LaunchFlow
            onLaunched={() => {
              void refreshAll();
              setTab('dashboard');
            }}
          />
        )}
        {tab === 'dashboard' && (
          <Dashboard
            data={overview}
            onRefresh={() => void refreshAll()}
            onNavigateLaunch={() => setTab('launch')}
          />
        )}
        {tab === 'campaigns' && (
          <CampaignsView
            campaigns={campaigns}
            onAction={async (id, action) => {
              await api.campaignAction(id, action);
              void refreshAll();
            }}
            onOptimize={async (id) => {
              await api.optimizeCampaign(id);
              void refreshAll();
            }}
            onDelete={async (id) => {
              await api.deleteCampaign(id);
              void refreshAll();
            }}
          />
        )}
        {tab === 'queue' && (
          <QueueView
            jobs={jobs}
            onRunTick={async () => {
              await api.runQueueTick();
              void refreshAll();
            }}
          />
        )}
        {tab === 'channels' && (
          <ChannelsView
            channels={channels}
            onToggle={async (id, active) => {
              await api.updateChannel(id, { active });
              void refreshAll();
            }}
          />
        )}
        {tab === 'logs' && <ActivityLogView logs={logs} />}
        {tab === 'settings' && <SettingsView />}
      </main>
    </div>
  );
}
