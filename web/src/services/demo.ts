import type { Product } from '../domain';

export const demoProducts: Product[] = [
  { id: 'p1', title: 'Appareil photo argentique', description: 'Un compagnon idéal pour capturer les petits moments. Très bon état, objectif inclus.', price: '850.00', currency: 'MAD', category: 'Électronique', seller: 'Yasmine', active: true },
  { id: 'p2', title: 'Chaise en bois vintage', description: 'Chaise restaurée à la main, bois de cèdre. Quelques marques qui racontent son histoire.', price: '420.00', currency: 'MAD', category: 'Maison', seller: 'Omar', active: true },
  { id: 'p3', title: 'Vélo de ville', description: 'Vélo révisé, prêt pour les trajets du quotidien. Taille moyenne.', price: '1250.00', currency: 'MAD', category: 'Sport', seller: 'Salma', active: true },
  { id: 'p4', title: 'Collection de livres', description: 'Romans et essais en français, vendus ensemble.', price: '180.00', currency: 'MAD', category: 'Livres', seller: 'Mehdi', active: true },
];

const key = 'marketplace-demo-products-v1';
export function readDemoProducts(): Product[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) || 'null');
    if (!Array.isArray(value) || !value.every((item) => item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.description === 'string' && typeof item.price === 'string' && typeof item.seller === 'string' && typeof item.active === 'boolean')) return demoProducts;
    return value as Product[];
  } catch { return demoProducts; }
}
export function writeDemoProducts(products: Product[]): void {
  try { sessionStorage.setItem(key, JSON.stringify(products)); } catch { /* Storage can be disabled; memory state remains usable. */ }
}
