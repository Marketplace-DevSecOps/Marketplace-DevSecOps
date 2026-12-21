import { fireEvent, render, screen } from '@testing-library/react-native';
import { CatalogueList } from '../features/catalogue/CatalogueList';
import type { LoadProducts } from '../features/catalogue/catalogueController';
import type { LoadCategories } from '../features/catalogue/useCategories';
import { ProductDetail } from '../features/products/ProductDetail';
import type { LoadProduct } from '../features/products/useProduct';
import { productSchema, type ProductDto } from '../schemas/api';
import { safeImageUrls } from '../services/media';
import { MOCK_CATEGORY, MOCK_PRODUCTS } from '../services/mock/fixtures';
import { ProductImages } from '../components/ProductImages';
const BASE = 'https://api.example.test/api/v1';
const image = (n: number, url = 'https://api.example.test/media/products/p/' + n + '.webp') => ({
  id: '66666666-6666-4666-8666-66666666666' + n, url, width: 800, height: 600,
});
const withImages: ProductDto = { ...MOCK_PRODUCTS[0]!, images: [image(1), image(2)] };
it('keeps a labelled image slot when a permitted image fails', async () => {
  await render(<ProductImages images={[image(1)]} first title="Objet fictif" />);
  await fireEvent(screen.getByTestId('product-image'), 'error', {});
  expect(screen.queryByTestId('product-image')).toBeNull();
  expect(screen.getByLabelText('Photo indisponible : Objet fictif')).toBeVisible();
});
// Expo inlines EXPO_PUBLIC_* at build time, so the configured API base is mocked here.
jest.mock('../services/config', () => ({
  ...jest.requireActual('../services/config'),
  readApiConfig: () => ({ mode: 'real', baseURL: 'https://api.example.test/api/v1', timeoutMs: 15_000 }),
}));
it('accepts product images in the strict schema and defaults a missing field to an empty list', () => {
  const { images: _images, ...legacy } = withImages;
  expect(productSchema.parse(withImages).images).toHaveLength(2);
  expect(productSchema.parse(legacy).images).toEqual([]);
  expect(productSchema.safeParse({ ...withImages, images: [{ ...image(1), extra: true }] }).success).toBe(false);
  expect(productSchema.safeParse({ ...withImages, images: [{ ...image(1), width: 0 }] }).success).toBe(false);
});
it('keeps only https URLs under the configured API origin /media/', () => {
  const urls = safeImageUrls([
    image(1),
    image(2, 'http://api.example.test/media/x.webp'),
    image(3, 'https://evil.example/media/x.webp'),
    image(4, 'https://api.example.test/api/v1/users'),
    image(5, 'https://user:pw@api.example.test/media/x.webp'),
    image(6, 'javascript:alert(1)'),
    image(7, 'not a url'),
  ], BASE);
  expect(urls).toEqual(['https://api.example.test/media/products/p/1.webp']);
  expect(safeImageUrls([image(1)], 'http://localhost:3000/api/v1')).toEqual([]);
});
it('shows only the first image on a catalogue card', async () => {
  const load = jest.fn<ReturnType<LoadProducts>, Parameters<LoadProducts>>()
    .mockResolvedValue({ items: [withImages], nextCursor: null });
  await render(<CatalogueList load={load} source="real" />);
  const shown = await screen.findAllByTestId('product-image', { includeHiddenElements: true });
  expect(shown).toHaveLength(1);
  expect(shown[0]!.props.source).toEqual({ uri: image(1).url });
});
it('shows every safe image on the product detail and none for foreign hosts', async () => {
  const load = jest.fn<ReturnType<LoadProduct>, Parameters<LoadProduct>>().mockResolvedValue({
    ...withImages, images: [...withImages.images, image(3, 'https://evil.example/media/x.webp')],
  });
  const refs = jest.fn<ReturnType<LoadCategories>, Parameters<LoadCategories>>().mockResolvedValue({ items: [MOCK_CATEGORY] });
  await render(<ProductDetail id={withImages.id} load={load} loadCategories={refs} source="real" />);
  const shown = await screen.findAllByLabelText('Photo : ' + withImages.title);
  expect(shown.map((node) => node.props.source.uri)).toEqual([image(1).url]);
  await fireEvent.press(screen.getByRole('button', { name: 'Photo suivante' }));
  expect(screen.getByLabelText('Photo : ' + withImages.title).props.source.uri).toBe(image(2).url);
  expect(screen.getByRole('button', { name: 'Photo suivante' })).toBeDisabled();
});
