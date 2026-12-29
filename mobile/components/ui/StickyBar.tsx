import React, { useEffect, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, withSpring, withTiming, useSharedValue } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Fonts, Radius, Spacing, Shadow, Motion, TouchTarget } from '../../theme';

interface StickyBarProps {
  itemCount: number;
  total: number;
  onPress: () => void;
}

export function StickyBar({ itemCount, total, onPress }: StickyBarProps) {
  const insets = useSafeAreaInsets();
  const translateY = useSharedValue(itemCount > 0 ? 0 : 140);
  // Keep showing the last count while the bar slides away, so the hide animation can play.
  const shown = useRef({ itemCount, total });
  if (itemCount > 0) shown.current = { itemCount, total };

  useEffect(() => {
    translateY.value = itemCount > 0
      ? withSpring(0, Motion.spring)
      : withTiming(140, { duration: Motion.normal });
  }, [itemCount]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const count = shown.current.itemCount;

  return (
    <Animated.View
      style={[
        styles.wrapper,
        {
          // Sits above the tab bar, which already handles the bottom safe area.
          paddingBottom: Spacing.md,
          paddingLeft: Math.max(insets.left, Spacing.lg),
          paddingRight: Math.max(insets.right, Spacing.lg),
        },
        animStyle,
      ]}
      pointerEvents={itemCount > 0 ? 'box-none' : 'none'}
    >
      <TouchableOpacity
        activeOpacity={0.9}
        onPress={onPress}
        style={styles.bar}
        accessibilityRole="button"
        accessibilityLabel={`View cart, ${count} items, Rs ${shown.current.total.toFixed(0)}`}
      >
        <View style={styles.left}>
          <View style={styles.badge}>
            <Text style={styles.badgeTxt}>{count}</Text>
          </View>
          <Text style={styles.itemsTxt}>
            {count === 1 ? '1 item' : `${count} items`}
          </Text>
        </View>
        <Text style={styles.total}>₹{shown.current.total.toFixed(0)}</Text>
        <View style={styles.ctaRow}>
          <Text style={styles.cta}>View cart</Text>
          <Ionicons name="chevron-forward" size={16} color={Colors.white} />
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.lg,
    backgroundColor: 'transparent',
  },
  bar: {
    backgroundColor: Colors.brand700,
    borderRadius: Radius.card,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget + Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    ...Shadow.elevated,
    gap: Spacing.sm,
  },
  left: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: Spacing.sm },
  badge: {
    backgroundColor: Colors.white,
    borderRadius: Radius.chip,
    minWidth: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
  },
  badgeTxt: { color: Colors.brand700, fontSize: FontSize.xs, fontFamily: Fonts.heavy },
  itemsTxt: { color: Colors.onBrandSoft, fontSize: FontSize.sm, fontFamily: Fonts.medium },
  total: { color: Colors.white, fontSize: FontSize.md, fontFamily: Fonts.heavy },
  ctaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xxs, marginLeft: Spacing.sm },
  cta: { color: Colors.white, fontSize: FontSize.sm, fontFamily: Fonts.bold },
});
