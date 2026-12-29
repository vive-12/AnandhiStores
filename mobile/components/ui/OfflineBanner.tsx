// components/ui/OfflineBanner.tsx — NetInfo-based offline banner
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Spacing, FontSize, Fonts } from '../../theme';

export function OfflineBanner() {
  const [isOffline, setIsOffline] = useState(false);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    // Initial check
    NetInfo.fetch().then(state => {
      setIsOffline(state.isConnected === false);
    });

    // Subscribe to network state updates
    const unsubscribe = NetInfo.addEventListener(state => {
      setIsOffline(state.isConnected === false);
    });

    return () => unsubscribe();
  }, []);

  if (!isOffline) return null;

  return (
    <View
      style={[styles.banner, { paddingTop: Math.max(insets.top, Spacing.sm) + Spacing.xs }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.content}>
        <Ionicons name="cloud-offline-outline" size={18} color={Colors.white} />
        <Text style={styles.text}>
          You're offline. Reconnect before placing orders or recording collections.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: Colors.dangerDark,
    paddingBottom: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    zIndex: 9999,
    elevation: 10,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  text: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    lineHeight: 16,
    fontFamily: Fonts.medium,
    color: Colors.white,
    textAlign: 'center',
  },
});
