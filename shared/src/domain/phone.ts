/** Normalise an Indian mobile number to E.164 (+91XXXXXXXXXX), or null if invalid. */
export function normalizeIndianPhone(input: string): string | null {
  const s = input.trim();
  if (!/^\+?[\d\s\-().]+$/.test(s)) return null;
  if (s.includes('+') && !s.startsWith('+')) return null;
  let digits = s.replace(/\D/g, '');
  if (s.startsWith('+')) {
    if (!digits.startsWith('91')) return null;
    digits = digits.slice(2);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

export function phoneLast4(e164: string): string {
  return e164.slice(-4);
}

export function maskPhone(e164: string): string {
  return `+91•••••${phoneLast4(e164)}`;
}
