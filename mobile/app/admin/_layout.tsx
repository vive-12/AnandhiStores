import React, { useEffect, useState, useRef } from 'react';
import { Text, View, StyleSheet, TouchableOpacity, Modal, PanResponder, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, Tabs, usePathname, useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useSession } from '../../hooks/useSession';
import { Ionicons } from '@expo/vector-icons';
import { Colors, FontSize, Fonts, Spacing, Radius } from '../../theme';
import { listenAdminOrders } from '../../services/orders';
import type { Order } from '../../types';

const ADMIN_TABS = [
  'alerts',     // Dashboard
  'analytics',  // Analytics
  'profiles',   // Profiles (Customers + Delivery Agents)
  'inventory',  // Inventory (Products & Stock + Offers)
  'cans',       // Cans
  'qr',         // QR
];

export default function AdminLayout() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const currentTab = pathname.split('/').filter(Boolean)[1] || 'alerts';
  const currentTabRef = useRef(currentTab);

  useEffect(() => {
    currentTabRef.current = currentTab;
  }, [currentTab]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      // Bubble phase only (no capture): horizontal lists, sliders, swipe-to-confirm
      // and bottom sheets inside a screen get the gesture first. Only a clear,
      // mostly-horizontal swipe on empty space changes tab.
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return (
          Math.abs(gestureState.dx) > 60 &&
          Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 3
        );
      },
      onMoveShouldSetPanResponderCapture: () => false,
      onPanResponderRelease: (_, gestureState) => {
        const threshold = 40;
        const curTab = currentTabRef.current;
        const idx = ADMIN_TABS.indexOf(curTab);
        if (idx === -1) return;

        // Swiping right-to-left: finger moves towards left (dx < 0) -> Go to NEXT tab
        if (gestureState.dx < -threshold || (gestureState.dx < -25 && gestureState.vx < -0.3)) {
          if (idx < ADMIN_TABS.length - 1) {
            const nextTab = ADMIN_TABS[idx + 1];
            Haptics.selectionAsync();
            router.navigate(`/admin/${nextTab}` as any);
          }
        }
        // Swiping left-to-right: finger moves towards right (dx > 0) -> Go to PREVIOUS tab
        else if (gestureState.dx > threshold || (gestureState.dx > 25 && gestureState.vx > 0.3)) {
          if (idx > 0) {
            const prevTab = ADMIN_TABS[idx - 1];
            Haptics.selectionAsync();
            router.navigate(`/admin/${prevTab}` as any);
          }
        }
      },
    })
  ).current;

  const { uid, role, isLoading } = useSession();
  const [newOrderAlert, setNewOrderAlert] = useState<Order | null>(null);
  const dismissedIdsRef = useRef<Set<string>>(new Set());

  // ── New order alert (sync row 4) ─────────────────────────────────────────
  useEffect(() => {
    if (isLoading || !uid || role !== 'admin') return;

    let isInitialSnapshot = true;

    return listenAdminOrders(
      placed => {
        if (isInitialSnapshot) {
          // On login / app launch, mark already existing placed orders as seen
          // so admin is NOT interrupted by popups for past orders
          placed.forEach(o => dismissedIdsRef.current.add(o.id));
          isInitialSnapshot = false;
          return;
        }

        const fresh = placed.find(o => !dismissedIdsRef.current.has(o.id));
        if (fresh) {
          if (fresh.type === 'recovery') {
            dismissedIdsRef.current.add(fresh.id);
            return;
          }
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          setNewOrderAlert(fresh);
        }
      },
      () => {},
      'placed',
    );
  }, [uid, role, isLoading]);

  const dismiss = () => {
    if (newOrderAlert) {
      dismissedIdsRef.current.add(newOrderAlert.id);
    }
    setNewOrderAlert(null);
  };

  // ── Auth guard (strictly after all hooks) ─────────────────────────────────
  if (isLoading) return <View style={{ flex: 1, backgroundColor: Colors.brand900 }} />;
  if (!uid || role !== 'admin') return <Redirect href="/auth/login" />;


  const bottomInset = Math.max(insets.bottom, Platform.OS === 'ios' ? 24 : 14);
  const tabHeight = 58 + bottomInset;

  return (
    <View style={{ flex: 1 }} {...panResponder.panHandlers}>
      <Tabs id="admin-tabs" screenOptions={{
        headerShown:             false,
        tabBarActiveTintColor:   Colors.white,
        tabBarInactiveTintColor: Colors.onBrandSoft,
        tabBarStyle: {
          backgroundColor: Colors.brand900,
          borderTopColor: Colors.brand900,
          height: tabHeight,
          paddingBottom: bottomInset,
          paddingTop: 8,
          paddingLeft: Math.max(insets.left, 4),
          paddingRight: Math.max(insets.right, 4),
        },
        tabBarLabelStyle: {
          fontSize: FontSize.xxs,
          fontFamily: Fonts.bold,
          marginTop: 2,
        },
      }}>
        <Tabs.Screen name="alerts" options={{ tabBarLabel: 'Dashboard', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'grid' : 'grid-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="analytics" options={{ tabBarLabel: 'Analytics', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'bar-chart' : 'bar-chart-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="profiles" options={{ tabBarLabel: 'Profiles', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'people' : 'people-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="inventory" options={{ tabBarLabel: 'Inventory', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'cube' : 'cube-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="cans" options={{ tabBarLabel: 'Cans', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'water' : 'water-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="qr" options={{ tabBarLabel: 'QR', tabBarIcon: ({ color, focused }) => <Ionicons name={focused ? 'qr-code' : 'qr-code-outline'} size={22} color={color} /> }} />
        <Tabs.Screen name="agents"    options={{ href: null }} />
        <Tabs.Screen name="offers"    options={{ href: null }} />
        <Tabs.Screen name="settings"  options={{ href: null }} />
      </Tabs>

      {/* New-order in-app alert (sync row 4) */}
      {newOrderAlert && (
        <Modal
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={dismiss}
        >
          <View style={s.overlay}>
            <View style={s.card}>
              <View style={s.bellCircle}>
                <Ionicons name="notifications" size={32} color={Colors.brand700} />
              </View>
              <Text style={s.alertTitle}>New order!</Text>
              <Text style={s.alertMsg}>
                {newOrderAlert.orderNo ?? `Order #${newOrderAlert.id.slice(-4)}`}
                {' — '}{newOrderAlert.customerName}
              </Text>
              <Text style={s.alertSub}>₹{newOrderAlert.total}</Text>
              <TouchableOpacity style={s.btn} accessibilityRole="button" onPress={() => { dismiss(); router.navigate('/admin/alerts'); }}>
                <Text style={s.btnTxt}>View orders</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  overlay:    { flex: 1, backgroundColor: Colors.overlay, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },
  card:       { backgroundColor: Colors.card, borderRadius: Radius.card, padding: Spacing.xl, width: '100%', alignItems: 'center' },
  bellCircle: { width: 64, height: 64, borderRadius: Radius.chip, backgroundColor: Colors.brandSoft, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md },
  alertTitle: { fontSize: FontSize.lg, fontFamily: Fonts.heavy, color: Colors.ink, marginBottom: Spacing.xs },
  alertMsg:   { fontSize: FontSize.md, fontFamily: Fonts.medium, color: Colors.ink, textAlign: 'center' },
  alertSub:   { fontSize: FontSize.lg, fontFamily: Fonts.heavy, color: Colors.brand700, marginTop: Spacing.xs, marginBottom: Spacing.xl },
  btn:        { backgroundColor: Colors.brand700, borderRadius: Radius.button, minHeight: 52, justifyContent: 'center', paddingHorizontal: Spacing.xl, width: '100%', alignItems: 'center' },
  btnTxt:     { color: Colors.white, fontSize: FontSize.md, fontFamily: Fonts.bold },
});
