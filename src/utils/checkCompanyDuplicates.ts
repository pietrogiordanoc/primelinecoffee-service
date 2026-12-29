import { staffAuthHeaders } from '@/lib/staffAuth';
import type { DuplicateCheckResult } from '@/types';

export async function checkCompanyDuplicates(
  name: string,
  city?: string,
  phone?: string,
): Promise<DuplicateCheckResult[]> {
  const response = await fetch('/.netlify/functions/check-duplicate-customer', {
    method: 'POST',
    headers: await staffAuthHeaders(),
    body: JSON.stringify({ name, city, phone }),
  });

  if (!response.ok) throw new Error('Duplicate check unavailable');

  const result = await response.json();
  if (!Array.isArray(result.allMatches) ||
      typeof result.hasDuplicates !== 'boolean' ||
      result.hasDuplicates !== (result.allMatches.length > 0) ||
      !result.allMatches.every((match: DuplicateCheckResult) =>
        match && typeof match.id === 'string' &&
        typeof match.name === 'string' &&
        typeof match.similarity_score === 'number' &&
        typeof match.match_reason === 'string')) {
    throw new Error('Invalid duplicate check response');
  }

  return result.allMatches;
}
