export const COMPANY_GRID_DESKTOP_QUERY = '(min-width: 1024px)';
export const COMPANY_GRID_CLASS = 'grid grid-cols-1 items-start gap-1 md:grid-cols-2 md:gap-2 xl:grid-cols-3 2xl:grid-cols-4';
export function defaultCompanyPageSize(desktop: boolean): number {
  return desktop ? 24 : 10;
}
