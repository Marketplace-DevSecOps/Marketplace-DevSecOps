import { memo } from 'react';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ProductDto } from '../../schemas/api';
import { AppText } from '../../components/AppText';
import { ProductImages } from '../../components/ProductImages';
import { routeHref, safeLink } from '../../navigation/destinations';
import { theme } from '../../theme/theme';
import { formatMAD } from '../../theme/format';

export const ProductCard = memo(function ProductCard({ product }: { product: ProductDto }) {
  const { fontScale } = useWindowDimensions();
  const link = safeLink({ pathname: '/products/[id]', params: { id: product.id } });
  if (!link) return null;
  const price = formatMAD(product.price);
  return (
    <Link href={routeHref(link)} withAnchor asChild>
      <Pressable accessible accessibilityRole="link"
        accessibilityLabel={product.title + '. Prix : ' + price + '. Vendeur : ' + product.seller.displayName + '.'}
        accessibilityHint="Ouvre le détail du produit."
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <View style={styles.content}>
          <ProductImages images={product.images} first title={product.title} />
          <AppText variant="label" style={styles.price}>{price}</AppText>
          <AppText numberOfLines={fontScale >= 1.5 ? undefined : 2} style={styles.title}>{product.title}</AppText>
          <AppText variant="muted" numberOfLines={1}>{product.seller.displayName}</AppText>
        </View>
      </Pressable>
    </Link>
  );
});
const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 0 },
  content: { gap: 4 },
  title: { fontSize: 16, lineHeight: 24 },
  price: { color: theme.colors.text, fontSize: 17, lineHeight: 22, marginTop: 8 },
  pressed: { opacity: 0.75 },
});
