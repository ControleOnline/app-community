// The heaviest code of the import, read only when a spreadsheet is opened (on the web, a separate file).
// @e965/xlsx 0.20.3 is the npm copy of the official SheetJS release; npm's own "xlsx" stopped in a
// version with known vulnerabilities.
export const loadXlsx = () => import('@e965/xlsx');
