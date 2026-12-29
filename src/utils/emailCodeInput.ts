/** Accept a six-digit code or one unambiguous six-digit group in pasted mail. */
export function parsePastedEmailCode(text: string): string | null {
  const trimmed=text.trim();
  if (/^\d{6}$/.test(trimmed)) return trimmed;
  if (/^[\d\s-]+$/.test(trimmed)) {
    const digits=trimmed.replace(/\D/g,'');
    if(digits.length===6)return digits;
  }
  const matches=[...trimmed.matchAll(/(?:^|[^\d])(\d{6})(?=$|[^\d])/g)].map(match=>match[1]);
  const unique=[...new Set(matches)];
  return unique.length===1?unique[0]:null;
}
