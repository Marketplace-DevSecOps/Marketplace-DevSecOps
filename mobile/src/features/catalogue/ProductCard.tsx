import { memo } from 'react';
import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ProductDto } from '../../schemas/api';
import { AppText } from '../../components/AppText';
import { ProductImages } from '../../components/ProductImages';
import { routeHref, safeLink } from '../../navigation/destinations';
import { theme } from '../../theme/theme';

export const ProductCard = memo(function ProductCard({ product }: { product: ProductDto }) {
  const link = safeLink({ pathname: '/products/[id]', params: { id: product.id } });
  if (!link) return null;
  const price = product.price + ' ' + product.currency;
  return (
    <Link href={routeHref(link)} withAnchor asChild>
      <Pressable accessible accessibilityRole="link"
        accessibilityLabel={product.title + '. Prix : ' + price + '. Vendeur : ' + product.seller.displayName + '.'}
        accessibilityHint="Ouvre le détail du produit."
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <View style={styles.content}>
          <ProductImages images={product.images} first title={product.title} />
          <AppText variant="label" style={styles.title}>{product.title}</AppText>
          <AppText variant="label" style={styles.price}>{price}</AppText>
          <AppText variant="muted">Vendeur : {product.seller.displayName}</AppText>
          <AppText variant="muted">Voir le détail</AppText>
        </View>
      </Pressable>
    </Link>
  );
});
const styles = StyleSheet.create({
  card: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border,
    borderRadius: theme.radius, padding: theme.space.md, minHeight: 120 },
  content: { gap: theme.space.sm },
  title: { fontSize: 20, lineHeight: 28 },
  price: { color: theme.colors.primary, fontSize: 20, lineHeight: 28 },
  pressed: { opacity: 0.75 },
});
