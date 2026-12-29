export interface CatalogPart {
  id: string;
  code: string;
  description: string;
  is_active: boolean;
}
export interface UsedPart {
  name: string;
  quantity: number;
  source?: 'catalog' | 'other';
  catalog_part_id?: string;
  code?: string;
}
export function normalizeSearch(value: string) {
  return value.trim().replace(/[%_\\]/g, ' ');
}
export function catalogSelection(part: CatalogPart, quantity = 1): UsedPart {
  return { name: part.description, quantity, source: 'catalog', catalog_part_id: part.id, code: part.code };
}
export function isManualPart(part: unknown): part is UsedPart {
  return Boolean(part && typeof part === 'object' && (part as UsedPart).source === 'other');
}
export function manualParts(formData: unknown): UsedPart[] {
  const data = formData as { equipmentRecords?: Array<{ parts_used?: unknown[] }> } | null;
  if (!Array.isArray(data?.equipmentRecords)) return [];
  return data.equipmentRecords.flatMap(equipment => Array.isArray(equipment?.parts_used) ? equipment.parts_used.filter(isManualPart) : []);
}
export function invalidUsedPart(part: UsedPart) {
  return !part.name.trim() || !Number.isInteger(part.quantity) || part.quantity < 1;
}
export type ImportPart = Pick<CatalogPart, 'code' | 'description'>;
export function parsePartsRows(rows: unknown[][]): ImportPart[] {
  const headers = rows[0]?.map(value => String(value ?? '').trim().toLowerCase());
  if (!headers) throw new Error('Empty sheet');
  const codeIndex = headers.findIndex(value => ['item id', 'code', 'part number', 'part #'].includes(value));
  const nameIndex = headers.findIndex(value => ['item name', 'description', 'part name'].includes(value));
  if (codeIndex < 0 || nameIndex < 0) throw new Error('The sheet must contain Item ID and Item name (or Code and Description).');
  const parts = new Map<string, ImportPart>();
  rows.slice(1).forEach((row, i) => {
    const code = String(row[codeIndex] ?? '').trim();
    const description = String(row[nameIndex] ?? '').trim();
    if (!code && !description) return;
    if (!code || !description) throw new Error(`Row ${i + 2}: both code and description are required.`);
    const key = code.toLowerCase();
    const previous = parts.get(key);
    if (previous && previous.description !== description) throw new Error(`Row ${i + 2}: conflicting descriptions for ${code}.`);
    if (!previous) parts.set(key, { code, description });
  });
  return [...parts.values()];
}
