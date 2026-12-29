// components/ui/ScreenHeader.tsx
// Curved brand900 header with title and optional subtitle + back button.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Fonts, Spacing, Radius, TouchTarget } from '../../theme';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  right?: React.ReactNode;
}

export function ScreenHeader({ title, subtitle, showBack = false, onBack, right }: ScreenHeaderProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      router.back();
    }
  };

  return (
    <View style={[styles.header, { paddingTop: insets.top + Spacing.sm }]}>
      <StatusBar barStyle="light-content" {...(Platform.OS === 'android' ? { backgroundColor: Colors.brand900 } : {})} />
      <View style={styles.row}>
        {showBack ? (
          <TouchableOpacity
            onPress={handleBack}
            style={styles.backBtn}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="chevron-back" size={26} color={Colors.white} />
          </TouchableOpacity>
        ) : (
          <View style={styles.sideSpacer} />
        )}
        <View style={styles.center}>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        <View style={styles.rightSlot}>{right ?? <View style={styles.sideSpacer} />}</View>
      </View>
      {/* Curved bottom */}
      <View style={styles.curve} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: Colors.brand900,
    paddingBottom: 28,
    paddingHorizontal: Spacing.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: Spacing.md,
  },
  backBtn: {
    width: TouchTarget,
    height: TouchTarget,
    justifyContent: 'center',
  },
  sideSpacer: { width: TouchTarget },
  center: { flex: 1, alignItems: 'center', paddingHorizontal: Spacing.sm },
  title: {
    color: Colors.white,
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
  },
  subtitle: {
    color: Colors.onBrandSoft,
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    marginTop: Spacing.xxs,
  },
  // Grows to fit its content (e.g. bell + menu) so it never overlaps the title.
  rightSlot: { minWidth: TouchTarget, alignItems: 'flex-end', justifyContent: 'center' },
  curve: {
    position: 'absolute',
    bottom: -20,
    left: 0,
    right: 0,
    height: 24,
    backgroundColor: Colors.bg,
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
  },
});
