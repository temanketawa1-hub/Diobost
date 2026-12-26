import React from 'react';
import { Activity, ShieldCheck, BarChart3, Zap } from 'lucide-react';
import { OverviewResponse } from '../types';

interface Props {
  data: OverviewResponse | null;
  onRefresh: () => void;
  onNavigateLaunch: () => void;
}

export const Dashboard: React.FC<Props> = ({ data, onRefresh, onNavigateLaunch }) => {
  if (!data) {
    return <div className="card">Loading live analytics from Auto Reach Engine backend...</div>;
  }

  const { totals, automation, channelStats, recentLogs } = data;
  const maxClicks = Math.max(1, ...channelStats.map((c) => Math.max(c.verifiedTraffic, c.referralClicks)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="grid-4">
        <div className="card">
          <div className="kpi-label">Total Referral Clicks</div>
          <div className="kpi-value">{totals.totalReferralClicks.toLocaleString()}</div>
          <div className="kpi-meta">{totals.totalInvalidBlocked} invalid/bot hits blocked</div>
        </div>
        <div className="card">
          <div className="kpi-label">Verified Campaign Traffic</div>
          <div className="kpi-value" style={{ color: '#7eb3ff' }}>
            {totals.totalVerifiedTraffic.toLocaleString()}
          </div>
          <div className="kpi-meta">Real visitors via /r/:slug tracker</div>
        </div>
        <div className="card">
          <div className="kpi-label">Actual TikTok Views</div>
          <div className="kpi-value">
            {totals.tikTokViewsAvailable && totals.totalActualTikTokViews !== null
              ? totals.totalActualTikTokViews.toLocaleString()
              : '—'}
          </div>
          <div className="kpi-meta">
            {totals.tikTokViewsAvailable
              ? 'Official TikTok Display API'
              : 'API disconnected (never simulated)'}
          </div>
        </div>
        <div className="card">
          <div className="kpi-label">Distribution Costs</div>
          <div className="kpi-value">${totals.totalCostUsd.toFixed(2)}</div>
          <div className="kpi-meta">{totals.activeCampaigns} active / {totals.campaigns} total campaigns</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <BarChart3 size={17} color="#2f81ff" />
              <h3 style={{ fontSize: 15.5 }}>Channel Contribution</h3>
            </div>
            <span className="badge badge-muted">Real Tracked Traffic</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {channelStats.map((ch) => {
              const pct = (ch.verifiedTraffic / maxClicks) * 100;
              return (
                <div key={ch.channelId}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong>{ch.channelName}</strong>
                      <span className={`badge ${ch.status === 'connected' ? 'badge-ok' : 'badge-warn'}`}>
                        {ch.status === 'connected' ? 'Connected' : 'API Key Needed'}
                      </span>
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {ch.verifiedTraffic} verified / {ch.referralClicks} clicks
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${ch.verifiedTraffic > 0 ? Math.max(4, pct) : 0}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Zap size={17} color="#2f81ff" />
                <h3 style={{ fontSize: 15.5 }}>Target Progress & Automation</h3>
              </div>
              <span className={`badge ${automation.schedulerRunning ? 'badge-ok' : 'badge-warn'}`}>
                {automation.schedulerRunning ? 'Engine Running' : 'Scheduler Stopped'}
              </span>
            </div>

            <div style={{ fontSize: 32, fontWeight: 700, fontFamily: 'Space Grotesk, sans-serif' }}>
              {totals.completionPct}%
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginBottom: 10 }}>
              Campaign objective total: {totals.totalTargetViews.toLocaleString()} views (objective, not guaranteed)
            </div>
            <div className="progress-track" style={{ height: 10 }}>
              <div className="progress-fill" style={{ width: `${totals.completionPct}%` }} />
            </div>

            <div className="grid-2" style={{ marginTop: 16 }}>
              <div className="card-elevated">
                <div className="kpi-label">Scheduled Jobs</div>
                <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{automation.queuedJobs}</div>
              </div>
              <div className="card-elevated">
                <div className="kpi-label">Published Posts</div>
                <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{automation.publishedJobs}</div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={onNavigateLaunch}>Launch New Campaign</button>
            <button className="btn" onClick={onRefresh}>Refresh Live Metrics</button>
          </div>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Activity size={17} color="#2f81ff" />
            <h3 style={{ fontSize: 15.5 }}>Recent Campaign Activity History</h3>
          </div>
          <span className="badge badge-blue"><ShieldCheck size={12} /> Zero Fake Data</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Category</th>
                <th>Level</th>
                <th>Event</th>
              </tr>
            </thead>
            <tbody>
              {recentLogs.slice(0, 8).map((log) => (
                <tr key={log.id}>
                  <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </td>
                  <td><span className="badge badge-muted">{log.category}</span></td>
                  <td>
                    <span
                      className={`badge ${
                        log.level === 'success'
                          ? 'badge-ok'
                          : log.level === 'warning'
                          ? 'badge-warn'
                          : log.level === 'error'
                          ? 'badge-err'
                          : 'badge-blue'
                      }`}
                    >
                      {log.level}
                    </span>
                  </td>
                  <td>{log.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
