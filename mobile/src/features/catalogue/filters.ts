import { productsQuery, type ProductsQuery } from '../../schemas/api';

export type CatalogueFilters = Omit<ProductsQuery, 'cursor' | 'limit'>;
export type FilterDraft = { q: string; categoryId: string; minPrice: string; maxPrice: string; sort: string };
export type FilterErrors = Partial<Record<keyof FilterDraft, string>>;
export const SEARCH_DELAY_MS = 350;
export const defaultDraft: FilterDraft = { q: '', categoryId: '', minPrice: '', maxPrice: '', sort: 'newest' };
export const sorts = [
  { value: 'newest', label: 'Plus récents' },
  { value: 'price_asc', label: 'Prix croissant' },
  { value: 'price_desc', label: 'Prix décroissant' },
] as const;

// Only string operations: no rounding or parsing a decimal into a binary float.
function decimal(raw: string): string | undefined {
  const value = raw.trim().replace(',', '.');
  if (!value) return undefined;
  if (!/^(0|[1-9]\d{0,6})(\.\d{1,2})?$/.test(value)) return value;
  const [whole, fraction = ''] = value.split('.');
  return whole + '.' + fraction.padEnd(2, '0');
}
export function validateFilters(draft: FilterDraft): { value: CatalogueFilters | null; errors: FilterErrors } {
  const parsed = productsQuery.safeParse({
    ...(draft.q.trim() ? { q: draft.q.trim() } : {}),
    ...(draft.categoryId ? { categoryId: draft.categoryId.toLowerCase() } : {}),
    ...(draft.minPrice.trim() ? { minPrice: decimal(draft.minPrice) } : {}),
    ...(draft.maxPrice.trim() ? { maxPrice: decimal(draft.maxPrice) } : {}), sort: draft.sort,
  });
  if (parsed.success) return { value: parsed.data, errors: {} };
  const errors: FilterErrors = {};
  const messages: Record<keyof FilterDraft, string> = {
    q: 'La recherche est limitée à 100 caractères.', categoryId: 'Choisissez une catégorie valide.',
    minPrice: 'Prix entre 0,01 et 1 000 000,00 MAD, avec au plus deux décimales.',
    maxPrice: 'Prix entre 0,01 et 1 000 000,00 MAD, supérieur ou égal au minimum.',
    sort: 'Choisissez un tri proposé.',
  };
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as keyof FilterDraft;
    if (Object.hasOwn(messages, field)) errors[field] = messages[field];
  }
  return { value: null, errors };
}
