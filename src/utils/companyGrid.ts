export const COMPANY_GRID_DESKTOP_QUERY = '(min-width: 1024px)';
export const COMPANY_GRID_CLASS = 'grid grid-cols-1 items-start gap-1 md:grid-cols-2 md:gap-2 xl:grid-cols-3 2xl:grid-cols-4';

// Keep these thresholds in step with the Tailwind breakpoints above.
export function companyGridColumns(viewportWidth: number): number {
  return viewportWidth >= 1536 ? 4 : viewportWidth >= 1280 ? 3 : viewportWidth >= 768 ? 2 : 1;
}

// Desktop cards are normally about 56 px including their row gap. The
// fixed header, search controls, list heading and footer take ~260 px.
// Expanded company details/branch lists are allowed to extend naturally;
// never introduce a nested scroll area just to fit the grid.
export function fitCompanyPageSize(viewportWidth: number, viewportHeight: number): number {
  if (viewportWidth < 1024) return 10;
  const rows = Math.max(3, Math.floor((viewportHeight - 260) / 56));
  const columns = companyGridColumns(viewportWidth);
  return Math.min(120, rows * columns);
}

export function defaultCompanyPageSize(desktop: boolean): number {
  return desktop ? 24 : 10;
}
