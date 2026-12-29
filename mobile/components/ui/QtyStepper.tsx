// components/ui/QtyStepper.tsx
// ADD button changes into - qty + stepper with immediate responsiveness and zero opacity glitch.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, Radius, FontSize, Fonts, Spacing } from '../../theme';

interface QtyStepperProps {
  qty: number;
  onAdd: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
  max?: number;
  disabled?: boolean;
}

export function QtyStepper({
  qty,
  onAdd,
  onIncrement,
  onDecrement,
  max = 20,
  disabled = false,
}: QtyStepperProps) {
  const handleAdd = () => {
    if (disabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onAdd();
  };

  const handleDecrement = () => {
    if (disabled) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onDecrement();
  };

  const handleIncrement = () => {
    if (disabled || qty >= max) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onIncrement();
  };

  if (qty <= 0) {
    return (
      <View style={styles.container}>
        <TouchableOpacity
          onPress={handleAdd}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="Add to cart"
          style={[styles.addBtn, disabled && styles.disabledBtn]}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.addTxt}>ADD</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.stepper}>
        <TouchableOpacity
          onPress={handleDecrement}
          accessibilityRole="button"
          accessibilityLabel="Decrease quantity"
          style={styles.stepTouch}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.stepBtn}>−</Text>
        </TouchableOpacity>
        <Text style={styles.qty} accessibilityLabel={`Current quantity ${qty}`}>{qty}</Text>
        <TouchableOpacity
          onPress={handleIncrement}
          disabled={qty >= max}
          accessibilityRole="button"
          accessibilityLabel="Increase quantity"
          style={styles.stepTouch}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={[styles.stepBtn, qty >= max && { color: Colors.onBrandSoft }]}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 92,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addBtn: {
    backgroundColor: Colors.card,
    borderColor: Colors.brand700,
    borderWidth: 1.5,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    height: 36,
    minWidth: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: { opacity: 0.4 },
  addTxt: {
    color: Colors.brand700,
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    letterSpacing: 0.8,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.brand700,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.xxs,
    height: 36,
    minWidth: 92,
    justifyContent: 'space-between',
  },
  stepTouch: {
    width: 32,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBtn: {
    color: Colors.white,
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    lineHeight: 22,
  },
  qty: {
    color: Colors.white,
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    minWidth: 20,
    textAlign: 'center',
  },
});
