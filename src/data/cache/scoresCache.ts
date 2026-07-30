import type { Assessment, ScoreEntry } from '../../types';
import type { ScoreEnrollment, ScoreRosterMap, ScoreVersionMap } from '../../useScores';
import { getFirebaseCachePolicy } from '../../firebase/persistence';

export const SCORE_CACHE_KEY = 'ltn-scores-cache-v3';

export type ScoreCachePayload = {
  assessments: Assessment[];
  scores: ScoreEntry[];
  enrollments: ScoreEnrollment[];
  rosters: ScoreRosterMap;
  versions: ScoreVersionMap;
  contractVersion: string;
  cachedAt: string;
};

export function readScoreCache(cacheKey: string, contract: string): ScoreCachePayload | null {
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.assessments) || !Array.isArray(parsed.scores) || !Array.isArray(parsed.enrollments)) return null;
    const cachedAt = String(parsed.cachedAt || '');
    const cachedAtMs = Date.parse(cachedAt);
    if (String(parsed.contractVersion || '') !== contract) return null;
    if (!Number.isFinite(cachedAtMs) || Date.now() - cachedAtMs > getFirebaseCachePolicy('admin').maxAgeMs) return null;
    return {
      assessments: parsed.assessments,
      scores: parsed.scores,
      enrollments: parsed.enrollments,
      rosters: parsed.rosters && typeof parsed.rosters === 'object' && !Array.isArray(parsed.rosters) ? parsed.rosters : {},
      versions: parsed.versions && typeof parsed.versions === 'object' && !Array.isArray(parsed.versions) ? parsed.versions : {},
      contractVersion: String(parsed.contractVersion || ''),
      cachedAt,
    };
  } catch {
    return null;
  }
}

export function writeScoreCache(cacheKey: string, payload: Omit<ScoreCachePayload, 'cachedAt'>) {
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ ...payload, cachedAt: new Date().toISOString() }));
  } catch {}
}
