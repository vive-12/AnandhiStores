// components/ui/SwipeToConfirm.tsx
// Swipe-right-to-confirm slider — used for "Mark Delivered".
// Uses RNGH v2 Gesture API (compatible with Reanimated v4).
import React, { useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  runOnJS,
  interpolateColor,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Colors, FontSize, Fonts, Motion, Radius, Spacing } from '../../theme';

interface SwipeToConfirmProps {
  label?: string;
  onConfirm: () => void;
  disabled?: boolean;
}

const TRACK_WIDTH = 280;
const THUMB_SIZE = 52;
const TRACK_PAD = 4;
const MAX_SWIPE = TRACK_WIDTH - THUMB_SIZE - TRACK_PAD * 2;
const CONFIRM_THRESHOLD = MAX_SWIPE * 0.85;

export function SwipeToConfirm({
  label = 'Swipe to confirm',
  onConfirm,
  disabled = false,
}: SwipeToConfirmProps) {
  const x = useSharedValue(0);
  const confirmed = useSharedValue(false);
  const startX = useSharedValue(0);

  const triggerConfirm = useCallback(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onConfirm();
  }, [onConfirm]);

  const panGesture = Gesture.Pan()
    .enabled(!disabled)
    .onStart(() => {
      startX.value = x.value;
    })
    .onUpdate((e) => {
      if (confirmed.value) return;
      x.value = Math.max(0, Math.min(startX.value + e.translationX, MAX_SWIPE));
    })
    .onEnd(() => {
      if (confirmed.value) return;
      if (x.value >= CONFIRM_THRESHOLD) {
        x.value = withSpring(MAX_SWIPE, Motion.spring);
        confirmed.value = true;
        runOnJS(triggerConfirm)();
      } else {
        x.value = withSpring(0, Motion.spring);
      }
    });

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
    backgroundColor: interpolateColor(
      x.value,
      [0, MAX_SWIPE],
      [Colors.brand700, Colors.success],
    ),
  }));

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      x.value,
      [0, MAX_SWIPE],
      [Colors.brandSoft, Colors.successSoft],
    ),
  }));

  const labelOpacity = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [0, MAX_SWIPE * 0.4], [1, 0], Extrapolation.CLAMP),
  }));

  return (
    <View style={[styles.outer, disabled && { opacity: 0.5 }]}>
      <Animated.View style={[styles.track, trackStyle]}>
        <Animated.Text style={[styles.label, labelOpacity]} numberOfLines={1}>{label}</Animated.Text>
        <GestureDetector gesture={panGesture}>
          <Animated.View style={[styles.thumb, thumbStyle]}>
            <Ionicons name="chevron-forward" size={28} color={Colors.white} />
          </Animated.View>
        </GestureDetector>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { alignItems: 'center', paddingVertical: Spacing.sm },
  track: {
    width: TRACK_WIDTH,
    height: THUMB_SIZE + TRACK_PAD * 2,
    borderRadius: Radius.chip,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.brandLine,
    overflow: 'hidden',
  },
  label: {
    position: 'absolute',
    // Keep the label clear of the thumb's resting position so they never overlap.
    left: THUMB_SIZE + TRACK_PAD + Spacing.sm,
    right: Spacing.lg,
    textAlign: 'center',
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.brand900,
  },
  thumb: {
    position: 'absolute',
    left: TRACK_PAD,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
