// components/ui/EmptyState.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './Button';
import { Colors, FontSize, Fonts, Radius, Spacing } from '../../theme';

interface EmptyStateProps {
  /** Legacy: emoji/text glyph. Still rendered if given and no iconName is set. */
  icon?: string;
  /** Preferred: Ionicons glyph name, e.g. "cart-outline". */
  iconName?: React.ComponentProps<typeof Ionicons>['name'];
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ icon, iconName, title, subtitle, actionLabel, onAction }: EmptyStateProps) {
  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        {iconName || !icon ? (
          <Ionicons name={iconName ?? 'file-tray-outline'} size={36} color={Colors.brand700} />
        ) : (
          <Text style={styles.emoji}>{icon}</Text>
        )}
      </View>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {actionLabel && onAction ? (
        <View style={styles.action}>
          <Button label={actionLabel} onPress={onAction} variant="secondary" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.xxl,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: Radius.chip,
    backgroundColor: Colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  emoji: { fontSize: FontSize.xxl },
  title: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    textAlign: 'center',
    marginBottom: Spacing.sm,
  },
  subtitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
    lineHeight: 22,
  },
  action: { marginTop: Spacing.xl, minWidth: 200, maxWidth: '100%' },
});
