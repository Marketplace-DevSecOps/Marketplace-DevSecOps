// Format the server's exact decimal string without conversion or rounding.
export function formatMAD(value: string): string {
  const [whole, fraction = '00'] = value.split('.');
  return whole!.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f') + ',' + fraction + ' MAD';
}
export function catalogueColumns(width: number, fontScale: number): number {
  if (fontScale >= 1.5 || width < 350) return 1;
  return width >= 700 ? 3 : 2;
}
