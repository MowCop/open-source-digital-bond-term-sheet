import type { RateType } from './dealWorkspace';
import { TEMPLATE_LABELS } from './fieldStatus';

/** Only complete recognised rate labels; never store arbitrary text as a type. */
export function completeRateType(text: string): { type: RateType; label: string } | undefined {
  const prefix = text.trim().toLowerCase();
  if (!prefix) return undefined;
  const matches = (Object.keys(TEMPLATE_LABELS) as RateType[])
    .filter(type => TEMPLATE_LABELS[type].toLowerCase().startsWith(prefix));
  const type = matches.length === 1 ? matches[0] : undefined;
  return type ? { type, label: TEMPLATE_LABELS[type] } : undefined;
}