// components/ui/ErrorState.tsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from './Button';
import { Colors, FontSize, Fonts, Radius, Spacing } from '../../theme';

interface ErrorStateProps {
  message?: string;
  onRetry?: () => void;
  /** Optional Ionicons glyph name (defaults to a warning icon). */
  iconName?: React.ComponentProps<typeof Ionicons>['name'];
}

export function ErrorState({
  message = 'Something went wrong.',
  onRetry,
  iconName = 'alert-circle-outline',
}: ErrorStateProps) {
  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        <Ionicons name={iconName} size={36} color={Colors.danger} />
      </View>
      <Text style={styles.title}>Oops!</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry ? (
        <View style={styles.action}>
          <Button label="Try again" onPress={onRetry} variant="ghost" />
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
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: Radius.chip,
    backgroundColor: Colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  title: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    marginBottom: Spacing.sm,
  },
  message: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
    lineHeight: 22,
  },
  action: { marginTop: Spacing.xl, minWidth: 180, maxWidth: '100%' },
});
