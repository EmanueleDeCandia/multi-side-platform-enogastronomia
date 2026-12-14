// ── MF-12: sperimentazione A/B delle campagne ────────────────────────────────
// Modulo puro: assegnazione deterministica della variante, statistica del test.
// Nessun accesso allo stato: lo usano sia il servizio sia i test.

import type { CampaignExperiment, ExperimentVariant } from './types';

/**
 * Hash FNV-1a a 32 bit: stabile tra runtime e processi, serve solo a smistare
 * il traffico. Non è crittografico e non deve esserlo.
 */
export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** Intero 0..99 stabile per coppia (esperimento, chiave visitatore). */
export function stableBucket(experimentId: string, key: string): number {
  const normalized = (key || 'anonimo').trim().toLowerCase();
  return fnv1a32(`${experimentId}:${normalized}`) % 100;
}

/**
 * Variante assegnata a una chiave visitatore. È "sticky": la stessa chiave
 * ottiene sempre la stessa variante finché non cambia lo split.
 */
export function pickVariant(experimentId: string, key: string, splitBPct: number): ExperimentVariant {
  const split = Math.min(95, Math.max(5, Math.round(splitBPct)));
  return stableBucket(experimentId, key) < split ? 'B' : 'A';
}

/** L'esperimento accetta nuove esposizioni solo se è in corso. */
export function experimentIsLive(experiment: CampaignExperiment | null | undefined): boolean {
  return Boolean(experiment && experiment.status === 'running');
}

export function variantConfig(
  experiment: CampaignExperiment,
  key: ExperimentVariant,
): CampaignExperiment['variants'][ExperimentVariant] {
  return experiment.variants[key];
}

/** Funzione di ripartizione della normale standard (Abramowitz-Stegun 7.1.26). */
export function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = sign * (1 - poly * Math.exp(-x * x));
  return 0.5 * (1 + erf);
}

/**
 * Confidenza (0..100) che la differenza tra le due proporzioni non sia rumore.
 * Test z a due proporzioni, confidenza unilaterale nella direzione osservata:
 * 95 significa "c'è il 5% di probabilità che il divario sia casuale".
 */
export function twoProportionConfidence(
  convertedA: number,
  totalA: number,
  convertedB: number,
  totalB: number,
): number {
  if (totalA <= 0 || totalB <= 0) return 0;
  const pA = convertedA / totalA;
  const pB = convertedB / totalB;
  const pooled = (convertedA + convertedB) / (totalA + totalB);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / totalA + 1 / totalB));
  if (!(se > 0)) return 0;
  const z = (pB - pA) / se;
  return Math.round(normalCdf(Math.abs(z)) * 1000) / 10;
}

/** Incremento relativo di B rispetto ad A, in percentuale (null se A è zero). */
export function relativeLift(baseline: number, candidate: number): number | null {
  if (!(baseline > 0)) return null;
  return Math.round(((candidate - baseline) / baseline) * 1000) / 10;
}
