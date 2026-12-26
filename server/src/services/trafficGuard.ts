import crypto from 'crypto';
import { AutoReachDatabase } from '../db';

const KNOWN_BOT_PATTERNS = [
  /bot\b/i,
  /crawler/i,
  /spider/i,
  /headless/i,
  /selenium/i,
  /puppeteer/i,
  /playwright/i,
  /curl\//i,
  /wget\//i,
  /python-requests/i,
  /go-http-client/i,
  /scrapy/i,
  /phantomjs/i,
  /lighthouse/i,
];

export interface TrafficValidationResult {
  isValid: boolean;
  invalidReason: string | null;
  ipHash: string;
}

export function hashIp(ip: string): string {
  return crypto
    .createHash('sha256')
    .update(`auto-reach-salt:${ip || 'unknown'}`)
    .digest('hex')
    .slice(0, 16);
}

/**
 * Screens real incoming referral clicks for automated bot signatures and duplicate rapid hits.
 */
export function validateIncomingClick(
  db: AutoReachDatabase,
  ip: string,
  userAgent: string,
  trackingSlug: string
): TrafficValidationResult {
  const settings = db.getSettings();
  const ipHash = hashIp(ip);

  if (!userAgent || userAgent.trim().length < 8) {
    return {
      isValid: false,
      invalidReason: 'missing_or_short_user_agent',
      ipHash,
    };
  }

  if (settings.strictInvalidTrafficFilter) {
    for (const pattern of KNOWN_BOT_PATTERNS) {
      if (pattern.test(userAgent)) {
        return {
          isValid: false,
          invalidReason: 'automated_user_agent_detected',
          ipHash,
        };
      }
    }
  }

  const recent = db.getRecentClickForIpSlug(ipHash, trackingSlug);
  if (recent) {
    const elapsedSec = (Date.now() - new Date(recent.timestamp).getTime()) / 1000;
    if (elapsedSec < settings.minClickIntervalSeconds) {
      return {
        isValid: false,
        invalidReason: 'duplicate_rapid_click',
        ipHash,
      };
    }
  }

  return {
    isValid: true,
    invalidReason: null,
    ipHash,
  };
}
