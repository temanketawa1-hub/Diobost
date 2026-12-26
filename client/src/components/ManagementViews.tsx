import React from 'react';
import { Play, Pause, Square, Trash2, RefreshCw, Shield } from 'lucide-react';
import { ActivityLog, Campaign, ChannelDefinition, DistributionJob } from '../types';

export const CampaignsView: React.FC<{
  campaigns: Campaign[];
  onAction: (id: string, action: 'start' | 'pause' | 'stop') => void;
  onOptimize: (id: string) => void;
  onDelete: (id: string) => void;
}> = ({ campaigns, onAction, onOptimize, onDelete }) => (
  <div className="card">
    <h3 style={{ fontSize: 16, marginBottom: 14 }}>Managed Campaigns ({campaigns.length})</h3>
    {campaigns.length === 0 ? (
      <p style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>
        No campaigns yet. Use the Launch Engine tab to enter a TikTok URL, pick a target, and click START.
      </p>
    ) : (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Video</th>
              <th>Objective</th>
              <th>Verified Traffic</th>
              <th>TikTok Views</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {campaigns.map((c) => {
              const verified = c.channelAllocations.reduce((s, a) => s + a.verifiedTraffic, 0);
              return (
                <tr key={c.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{c.metadata.title}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 3 }}>
                      {c.analysis?.topic || 'Unanalyzed'} · {c.metadata.authorHandle || c.tiktokUrl}
                    </div>
                  </td>
                  <td>{c.targetViews.toLocaleString()}</td>
                  <td style={{ color: '#7eb3ff', fontWeight: 600 }}>{verified}</td>
                  <td>
                    {c.actualTikTokViews !== null ? c.actualTikTokViews.toLocaleString() : 'API Unavailable'}
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        c.status === 'active'
                          ? 'badge-ok'
                          : c.status === 'completed'
                          ? 'badge-blue'
                          : 'badge-warn'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {c.status !== 'active' && (
                        <button className="btn btn-sm" onClick={() => onAction(c.id, 'start')} title="Start/Resume">
                          <Play size={13} />
                        </button>
                      )}
                      {c.status === 'active' && (
                        <button className="btn btn-sm" onClick={() => onAction(c.id, 'pause')} title="Pause">
                          <Pause size={13} />
                        </button>
                      )}
                      <button className="btn btn-sm" onClick={() => onAction(c.id, 'stop')} title="Stop">
                        <Square size={13} />
                      </button>
                      <button className="btn btn-sm" onClick={() => onOptimize(c.id)} title="Run Smart Optimizer">
                        <RefreshCw size={13} />
                      </button>
                      <button className="btn btn-sm" onClick={() => onDelete(c.id)} title="Delete">
                        <Trash2 size={13} color="#fca5a5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </div>
);

export const QueueView: React.FC<{
  jobs: DistributionJob[];
  onRunTick: () => void;
}> = ({ jobs, onRunTick }) => (
  <div className="card">
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
      <h3 style={{ fontSize: 16 }}>Background Distribution Job Queue ({jobs.length})</h3>
      <button className="btn btn-primary btn-sm" onClick={onRunTick}>
        <RefreshCw size={13} /> Process Due Jobs Now
      </button>
    </div>
    {jobs.length === 0 ? (
      <p style={{ color: 'var(--text-secondary)', fontSize: 13.5 }}>Queue is empty.</p>
    ) : (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Channel</th>
              <th>Status</th>
              <th>Scheduled</th>
              <th>Generated Caption</th>
              <th>Tracking Link</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((j) => (
              <tr key={j.id}>
                <td><strong>{j.channelName}</strong></td>
                <td>
                  <span
                    className={`badge ${
                      j.status === 'published'
                        ? 'badge-ok'
                        : j.status === 'scheduled'
                        ? 'badge-blue'
                        : j.status === 'skipped_disconnected'
                        ? 'badge-warn'
                        : 'badge-err'
                    }`}
                  >
                    {j.status.replace('_', ' ')}
                  </span>
                </td>
                <td style={{ whiteSpace: 'nowrap', fontSize: 12, color: 'var(--text-muted)' }}>
                  {new Date(j.scheduledFor).toLocaleString()}
                </td>
                <td style={{ maxWidth: 360, fontSize: 12.5 }}>
                  {j.caption}
                  {j.errorMessage && (
                    <div style={{ color: '#fcd34d', fontSize: 11.5, marginTop: 4 }}>{j.errorMessage}</div>
                  )}
                </td>
                <td>
                  <a
                    href={j.trackingUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: '#7eb3ff', fontSize: 12 }}
                  >
                    /r/{j.trackingSlug}
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </div>
);

export const ChannelsView: React.FC<{
  channels: ChannelDefinition[];
  onToggle: (id: string, active: boolean) => void;
}> = ({ channels, onToggle }) => (
  <div className="grid-2">
    {channels.map((ch) => (
      <div className="card" key={ch.id} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <h3 style={{ fontSize: 15.5 }}>{ch.name}</h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{ch.officialIntegration}</div>
          </div>
          <span
            className={`badge ${
              ch.status === 'connected'
                ? 'badge-ok'
                : ch.status === 'public_oembed'
                ? 'badge-blue'
                : 'badge-warn'
            }`}
          >
            {ch.status === 'connected'
              ? 'Connected'
              : ch.status === 'public_oembed'
              ? 'Public oEmbed'
              : 'API Key Required'}
          </span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{ch.description}</p>
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          Required env keys: <code>{ch.envKeys.join(', ')}</code>
        </div>
        {ch.supportsAutoPublish && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Max {ch.rateLimitPerDay} posts/day (anti-spam)
            </span>
            <button className="btn btn-sm" onClick={() => onToggle(ch.id, !ch.active)}>
              {ch.active ? 'Disable Channel' : 'Enable Channel'}
            </button>
          </div>
        )}
      </div>
    ))}
  </div>
);

export const ActivityLogView: React.FC<{ logs: ActivityLog[] }> = ({ logs }) => (
  <div className="card">
    <h3 style={{ fontSize: 16, marginBottom: 14 }}>System & Campaign Activity History</h3>
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Category</th>
            <th>Level</th>
            <th>Message</th>
          </tr>
        </thead>
        <tbody>
          {logs.map((log) => (
            <tr key={log.id}>
              <td style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: 12 }}>
                {new Date(log.timestamp).toLocaleString()}
              </td>
              <td><span className="badge badge-muted">{log.category}</span></td>
              <td>
                <span className={`badge ${log.level === 'success' ? 'badge-ok' : log.level === 'warning' ? 'badge-warn' : log.level === 'error' ? 'badge-err' : 'badge-blue'}`}>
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
);

export const SettingsView: React.FC = () => (
  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Shield size={18} color="#2f81ff" />
      <h3 style={{ fontSize: 16 }}>Compliance Guardrails & Official Integration Policy</h3>
    </div>
    <ul style={{ paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
      <li>No fake view bots, fake accounts, automated video playback, or fake engagement are implemented anywhere in this codebase.</li>
      <li>Auto Reach Engine does not claim to control or manipulate TikTok's recommendation algorithm.</li>
      <li>All view targets (1,000 / 5,000 / 10,000 / 50,000 / Custom) are explicitly framed as campaign objectives, never guaranteed outcomes.</li>
      <li>Every integration reads its live credential state from <code>.env</code>; unconfigured APIs transparently display <strong>API Key Required</strong>.</li>
      <li>Referral clicks are verified through the built-in <code>/r/:slug</code> endpoint with bot User-Agent filtering and rapid duplicate click suppression.</li>
    </ul>
  </div>
);
