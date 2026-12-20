import { Image, StyleSheet } from 'react-native';
import type { ProductImageDto } from '../schemas/api';
import { safeImageUrls } from '../services/media';
import { theme } from '../theme/theme';
export function ProductImages({ images, first = false, title }: {
  images: readonly ProductImageDto[]; first?: boolean; title: string;
}) {
  const urls = safeImageUrls(images);
  return <>{(first ? urls.slice(0, 1) : urls).map((uri) => (
    <Image key={uri} testID="product-image" source={{ uri }} accessibilityLabel={'Photo : ' + title}
      style={first ? styles.thumb : styles.full} resizeMode="cover" />
  ))}</>;
}
const styles = StyleSheet.create({
  thumb: { width: '100%', height: 160, borderRadius: theme.radius, backgroundColor: theme.colors.border },
  full: { width: '100%', aspectRatio: 4 / 3, borderRadius: theme.radius, backgroundColor: theme.colors.border },
});
