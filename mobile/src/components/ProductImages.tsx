import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { ProductImageDto } from '../schemas/api';
import { safeImageUrls } from '../services/media';
import { theme } from '../theme/theme';
import { BrandMark } from './Brand';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
export function ProductImages({ images, first = false, title }: {
  images: readonly ProductImageDto[]; first?: boolean; title: string;
}) {
  const urls = safeImageUrls(images);
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const active = Math.min(index, Math.max(0, urls.length - 1));
  const uri = urls[first ? 0 : active];
  return <View>
    <View style={[styles.frame, first ? styles.thumb : styles.full]}>
      {uri && !failed.has(uri) ? <Image key={uri} testID="product-image" source={{ uri }} accessibilityLabel={'Photo : ' + title}
        style={styles.image} resizeMode={first ? 'cover' : 'contain'} onError={() => setFailed(old => new Set([...old, uri]))} />
        : <View style={styles.placeholder} accessible accessibilityLabel={'Photo indisponible : ' + title}>
          <BrandMark size={48} monochrome /><AppText variant="muted">Photo indisponible</AppText>
        </View>}
    </View>
    {!first && urls.length > 1 ? <View style={styles.controls}>
      <IconButton icon="back" label="Photo précédente" disabled={active === 0} onPress={() => setIndex(active - 1)} />
      <AppText variant="muted" accessibilityLiveRegion="polite">{active + 1}/{urls.length}</AppText>
      <IconButton icon="next" label="Photo suivante" disabled={active >= urls.length - 1} onPress={() => setIndex(active + 1)} />
    </View> : null}
  </View>;
}
const styles = StyleSheet.create({
  frame: { width: '100%', borderRadius: 12, backgroundColor: theme.colors.border, overflow: 'hidden' },
  thumb: { aspectRatio: 4 / 5 }, full: { aspectRatio: 1 },
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, backgroundColor: theme.colors.surface, alignItems: 'center', justifyContent: 'center', padding: 12, gap: 12 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
});
