import type { DisplayNameFormat } from '../enums';

const firstChar = (w: string) => Array.from(w)[0]!.toUpperCase();

export function formatDisplayName(name: string, format: DisplayNameFormat): string {
  if (format === 'token_only') return '';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (format === 'masked') return words.map((w) => `${firstChar(w)}***`).join(' ');
  const first = words[0]!;
  if (words.length === 1) return first;
  return `${first} ${firstChar(words[words.length - 1]!)}.`;
}
