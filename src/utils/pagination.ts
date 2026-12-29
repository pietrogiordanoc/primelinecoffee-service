export type PageToken = number | 'start-ellipsis' | 'end-ellipsis';

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / Math.max(1, pageSize)));
}

export function clampPage(page: number, total: number, pageSize: number): number {
  return Math.min(pageCount(total, pageSize), Math.max(1, Math.trunc(page)));
}

export function pageWindow(totalPages: number, page: number): PageToken[] {
  const count = Math.max(1, Math.trunc(totalPages));
  const current = Math.min(count, Math.max(1, Math.trunc(page)));
  if (count <= 7) return Array.from({ length: count }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, 'end-ellipsis', count];
  if (current >= count - 3) return [1, 'start-ellipsis', count - 4, count - 3, count - 2, count - 1, count];
  return [1, 'start-ellipsis', current - 1, current, current + 1, 'end-ellipsis', count];
}

export function resultRange(total: number, pageSize: number, page: number): [number, number] {
  if (total <= 0) return [0, 0];
  const start = (clampPage(page, total, pageSize) - 1) * pageSize;
  return [start + 1, Math.min(total, start + pageSize)];
}
