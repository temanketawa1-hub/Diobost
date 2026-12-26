import React, { useState } from 'react';
import { Sparkles, Play, CheckCircle2, AlertCircle, Link2 } from 'lucide-react';
import { api } from '../api';
import { ContentAnalysis, TikTokMetadata } from '../types';

const TARGET_PRESETS = [1000, 5000, 10000, 50000];

interface Props {
  onLaunched: () => void;
}

export const LaunchFlow: React.FC<Props> = ({ onLaunched }) => {
  const [url, setUrl] = useState('');
  const [targetViews, setTargetViews] = useState<number>(5000);
  const [customMode, setCustomMode] = useState(false);
  const [customValue, setCustomValue] = useState('25000');
  const [analyzing, setAnalyzing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metadata, setMetadata] = useState<TikTokMetadata | null>(null);
  const [analysis, setAnalysis] = useState<ContentAnalysis | null>(null);
  const [officialViews, setOfficialViews] = useState<number | null>(null);

  const resolvedTarget = customMode ? Number(customValue) : targetViews;

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAnalyzing(true);
    try {
      const res = await api.analyzeUrl(url.trim());
      setMetadata(res.metadata);
      setAnalysis(res.analysis);
      setOfficialViews(res.actualTikTokViews);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to analyze URL');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleStart = async () => {
    setError(null);
    if (!url.trim()) {
      setError('Enter a TikTok video URL first.');
      return;
    }
    if (!Number.isFinite(resolvedTarget) || resolvedTarget < 100) {
      setError('Target objective must be at least 100 views.');
      return;
    }
    setStarting(true);
    try {
      await api.createCampaign({
        url: url.trim(),
        targetViews: resolvedTarget,
        autoStart: true,
        cachedMetadata: metadata || undefined,
        cachedAnalysis: analysis || undefined,
      });
      onLaunched();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start campaign');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Link2 size={18} color="#2f81ff" />
          <h2 style={{ fontSize: 17 }}>1. Enter TikTok Video URL</h2>
        </div>
        <form onSubmit={handleAnalyze} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            className="input"
            style={{ flex: '1 1 320px' }}
            placeholder="https://www.tiktok.com/@username/video/7401234567890123456"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
          />
          <button className="btn" type="submit" disabled={analyzing || !url.trim()}>
            <Sparkles size={15} />
            {analyzing ? 'Analyzing...' : 'Analyze Content'}
          </button>
        </form>
        {error && (
          <div
            style={{
              marginTop: 12,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              color: '#fca5a5',
              fontSize: 13,
            }}
          >
            <AlertCircle size={15} />
            {error}
          </div>
        )}
      </div>

      {(metadata && analysis) && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <CheckCircle2 size={18} color="#22c55e" />
              <h2 style={{ fontSize: 17 }}>2. Content Intelligence Brief</h2>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="badge badge-blue">
                Metadata: {metadata.source === 'tiktok_oembed' ? 'TikTok oEmbed' : 'URL Parser Fallback'}
              </span>
              <span className={`badge ${analysis.analysisSource === 'gemini_api' ? 'badge-ok' : 'badge-warn'}`}>
                {analysis.analysisSource === 'gemini_api'
                  ? `Gemini API (${analysis.modelUsed})`
                  : 'Local Fallback (Gemini Key Not Set)'}
              </span>
            </div>
          </div>

          <div className="grid-2">
            <div className="card-elevated">
              <div className="kpi-label">Detected Video</div>
              <div style={{ fontSize: 16, fontWeight: 600, marginTop: 6 }}>{metadata.title}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                {metadata.authorName} {metadata.authorHandle ? `(${metadata.authorHandle})` : ''}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 10 }}>
                Topic: <strong style={{ color: 'var(--text-primary)' }}>{analysis.topic}</strong>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 8, lineHeight: 1.5 }}>
                {analysis.summary}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
                Official TikTok Views:{' '}
                <strong style={{ color: officialViews !== null ? '#6ee7a0' : 'var(--accent-silver)' }}>
                  {officialViews !== null ? officialViews.toLocaleString() : 'Unavailable (Connect TikTok API)'}
                </strong>
              </div>
            </div>

            <div className="card-elevated">
              <div className="kpi-label">Target Audiences & Channels</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                {analysis.targetAudiences.map((aud) => (
                  <div
                    key={aud.segment}
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}
                  >
                    <span>{aud.segment}</span>
                    <span className="badge badge-muted">{Math.round(aud.relevanceScore * 100)}% match</span>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 14 }}>
                {analysis.hashtags.map((tag) => (
                  <span key={tag} className="badge badge-blue">
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div style={{ marginBottom: 14 }}>
          <h2 style={{ fontSize: 17 }}>3. Select View Target Objective</h2>
          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            Targets represent campaign objectives for organic reach — not guaranteed results. Auto Reach Engine never uses fake views, bots, or automated playback.
          </p>
        </div>

        <div className="target-pills" style={{ marginBottom: 14 }}>
          {TARGET_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className={`target-pill ${!customMode && targetViews === preset ? 'selected' : ''}`}
              onClick={() => {
                setCustomMode(false);
                setTargetViews(preset);
              }}
            >
              {preset.toLocaleString()} views
            </button>
          ))}
          <button
            type="button"
            className={`target-pill ${customMode ? 'selected' : ''}`}
            onClick={() => setCustomMode(true)}
          >
            Custom target
          </button>
        </div>

        {customMode && (
          <div style={{ maxWidth: 240, marginBottom: 16 }}>
            <input
              type="number"
              min={100}
              max={10000000}
              className="input"
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
              placeholder="Enter custom view target"
            />
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div className="notice" style={{ flex: '1 1 320px' }}>
            Clicking <strong>START</strong> creates the campaign, prepares tailored non-spam captions per channel, queues authorized distribution jobs with SHA-256 deduplication, and activates the Smart Distribution Engine.
          </div>
          <button
            className="btn btn-primary"
            style={{ padding: '14px 28px', fontSize: 14.5 }}
            onClick={handleStart}
            disabled={starting || !url.trim()}
          >
            <Play size={16} />
            {starting ? 'Starting Engine...' : 'START AUTO REACH'}
          </button>
        </div>
      </div>
    </div>
  );
};
