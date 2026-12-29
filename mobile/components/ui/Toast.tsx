// components/ui/Toast.tsx
// In-app toast notifications — success, error, info.
// Usage: const { showToast } = useToast();  (from ToastProvider in root layout)
import React, { createContext, useContext, useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, Animated as RNAnimated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, FontSize, Fonts, Motion, Radius, Shadow, Spacing } from '../../theme';

type ToastType = 'success' | 'error' | 'info';

interface ToastMessage {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

const COLORS: Record<ToastType, string> = {
  success: Colors.successDark,
  error:   Colors.dangerDark,
  info:    Colors.brand900,
};

const ICONS: Record<ToastType, React.ComponentProps<typeof Ionicons>['name']> = {
  success: 'checkmark-circle',
  error:   'alert-circle',
  info:    'information-circle',
};

function ToastItem({ toast, onDone }: { toast: ToastMessage; onDone: (id: number) => void }) {
  const opacity = useRef(new RNAnimated.Value(0)).current;
  const translateY = useRef(new RNAnimated.Value(-20)).current;

  React.useEffect(() => {
    RNAnimated.parallel([
      RNAnimated.timing(opacity, { toValue: 1, duration: Motion.normal, useNativeDriver: true }),
      RNAnimated.spring(translateY, {
        toValue: 0,
        useNativeDriver: true,
        damping: Motion.spring.damping,
        stiffness: Motion.spring.stiffness,
      }),
    ]).start();

    const timer = setTimeout(() => {
      RNAnimated.parallel([
        RNAnimated.timing(opacity, { toValue: 0, duration: Motion.fast, useNativeDriver: true }),
        RNAnimated.timing(translateY, { toValue: -20, duration: Motion.fast, useNativeDriver: true }),
      ]).start(() => onDone(toast.id));
    }, 2800);

    return () => clearTimeout(timer);
  }, []);

  const bg = COLORS[toast.type];

  return (
    <RNAnimated.View
      style={[styles.toast, { backgroundColor: bg, opacity, transform: [{ translateY }] }]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Ionicons name={ICONS[toast.type]} size={22} color={Colors.white} />
      <Text style={styles.msg} numberOfLines={3}>{toast.message}</Text>
    </RNAnimated.View>
  );
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const counter = useRef(0);
  const lastToastRef = useRef<{ message: string; at: number } | null>(null);
  const insets = useSafeAreaInsets();

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const now = Date.now();
    const last = lastToastRef.current;
    if (last?.message === message && now - last.at < 1800) return;
    lastToastRef.current = { message, at: now };
    const id = counter.current++;
    setToast({ id, type, message });
  }, []);

  const onDone = useCallback((id: number) => {
    setToast(current => current?.id === id ? null : current);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <View style={[styles.container, { top: insets.top + Spacing.sm }]} pointerEvents="none">
        {toast ? <ToastItem key={toast.id} toast={toast} onDone={onDone} /> : null}
      </View>
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 9999,
    elevation: 12,
    gap: Spacing.sm,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    minHeight: 52,
    gap: Spacing.md,
    ...Shadow.elevated,
  },
  msg: {
    color: Colors.white,
    fontSize: FontSize.sm,
    lineHeight: 20,
    fontFamily: Fonts.medium,
    flex: 1,
    minWidth: 0,
  },
});
