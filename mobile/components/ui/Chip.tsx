// components/ui/Chip.tsx
import React, { useCallback } from 'react';
import { Text, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Colors, Radius, FontSize, Fonts, Spacing, Motion } from '../../theme';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
}

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

export function Chip({ label, selected = false, onPress, style }: ChipProps) {
  const scale = useSharedValue(1);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const handlePressIn = useCallback(() => { scale.value = withSpring(Motion.pressScale, Motion.spring); }, [scale]);
  const handlePressOut = useCallback(() => { scale.value = withSpring(1, Motion.spring); }, [scale]);

  return (
    <AnimatedTouchable
      activeOpacity={0.8}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
      style={[
        styles.chip,
        selected ? styles.selected : styles.idle,
        animStyle,
        style,
      ]}
    >
      <Text style={[styles.label, { color: selected ? Colors.white : Colors.ink }]}>
        {label}
      </Text>
    </AnimatedTouchable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: Spacing.lg,
    minHeight: 36,
    justifyContent: 'center',
    borderRadius: Radius.chip,
    marginRight: Spacing.sm,
    borderWidth: 1,
  },
  idle: {
    backgroundColor: Colors.card,
    borderColor: Colors.line,
  },
  selected: {
    backgroundColor: Colors.brand700,
    borderColor: Colors.brand700,
  },
  label: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
  },
});
