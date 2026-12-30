// components/ui/NotificationBell.tsx — Bell icon with unread badge & side notifications drawer
import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Modal,
  Animated,
  Dimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Colors, Spacing, Radius, FontSize, Fonts, Motion, Shadow, TouchTarget, Type } from '../../theme';
import { useSession } from '../../hooks/useSession';
import { useNotifications } from '../../hooks/useNotifications';
import { markRead, markAllRead, deleteNotification, clearAllNotifications, registerDevicePushToken } from '../../services/notifications';
import { updateUser } from '../../services/users';
import { formatNotificationTime, isLongAbsence } from '../../utils/timeFormatter';
import type { AppNotification } from '../../types';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Safely resolve expo-notifications only if available (gracefully bypassed on web & Expo Go)
let NotificationsModule: typeof import('expo-notifications') | null = null;
try {
  if (Platform.OS !== 'web') {
    NotificationsModule = require('expo-notifications');
    if (NotificationsModule?.setNotificationHandler) {
      NotificationsModule.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        }),
      });
    }
  }
} catch {
  // Gracefully ignored in environments without native push support
}

interface NotificationBellProps {
  color?: string;
  size?: number;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const DRAWER_WIDTH = Math.min(SCREEN_WIDTH * 0.84, 350);

export function NotificationBell({ color = Colors.white, size = 22 }: NotificationBellProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { uid, role } = useSession();
  const { notifications } = useNotifications(uid);

  // All recent notifications (the listener is already capped). Older unread
  // notices stay visible so admin never misses yesterday's pending work.
  const todayNotifications = useMemo(() => {
    return notifications;
  }, [notifications]);

  const todayUnreadCount = useMemo(() => {
    return todayNotifications.filter(n => !n.read).length;
  }, [todayNotifications]);

  const [isOpen, setIsOpen] = useState(false);
  const slideAnim = useRef(new Animated.Value(DRAWER_WIDTH)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  // In-app banner for incoming notifications
  const [latestBanner, setLatestBanner] = useState<AppNotification | null>(null);
  const prevCountRef = useRef(todayUnreadCount);

  // Live in-app banner trigger for today's new notifications
  // Suppress popup if user was absent for >1 day (long absence)
  useEffect(() => {
    const previousCount = prevCountRef.current;
    // Update before any early return so the same notice cannot re-trigger the banner.
    prevCountRef.current = todayUnreadCount;

    if (todayNotifications.length > 0 && todayUnreadCount > previousCount) {
      const newest = todayNotifications[0];
      if (!newest.read) {
        // Check if this is a long absence (>1 day inactive)
        AsyncStorage.getItem('lastActivityTime').then(lastTime => {
          if (lastTime && !isLongAbsence(parseInt(lastTime), 1440)) {
            // Only show banner if NOT a long absence
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            setLatestBanner(newest);

            const timer = setTimeout(() => setLatestBanner(null), 4000);
            return () => clearTimeout(timer);
          }
        }).catch(() => {
          // If no last activity time, show the banner
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setLatestBanner(newest);

          const timer = setTimeout(() => setLatestBanner(null), 4000);
          return () => clearTimeout(timer);
        });
      }
    }
  }, [todayUnreadCount, todayNotifications]);

  const handleOpenDrawer = () => {
    Haptics.selectionAsync();
    setLatestBanner(null);
    setIsOpen(true);

    // Automatically mark today's notifications as read when clicked
    if (todayNotifications.some(n => !n.read)) {
      markAllRead(todayNotifications).catch(err => console.log('Auto mark read error', err));
    }

    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: Motion.normal,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: Motion.normal,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handleCloseDrawer = () => {
    // Automatically clear unread status when closing / unclicking
    if (todayNotifications.some(n => !n.read)) {
      markAllRead(todayNotifications).catch(err => console.log('Auto mark read error', err));
    }

    Animated.parallel([
      Animated.timing(slideAnim, {
        toValue: DRAWER_WIDTH,
        duration: Motion.fast,
        useNativeDriver: true,
      }),
      Animated.timing(fadeAnim, {
        toValue: 0,
        duration: Motion.fast,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setIsOpen(false);
    });
  };

  const handleToggle = () => {
    if (isOpen) {
      handleCloseDrawer();
    } else {
      handleOpenDrawer();
    }
  };

  const handleClearTodayAll = async () => {
    Haptics.selectionAsync();
    try {
      await clearAllNotifications(todayNotifications);
    } catch (e) {
      console.error('Failed to clear notifications', e);
    }
  };

  const handleDeleteOne = async (id: string) => {
    Haptics.selectionAsync();
    try {
      await deleteNotification(id);
    } catch (e) {
      console.error('Failed to delete notification', e);
    }
  };

  const handleTapNotification = async (item: AppNotification) => {
    Haptics.selectionAsync();
    try {
      if (!item.read) {
        await markRead(item.id);
      }
      handleCloseDrawer();

      // Navigate to destination
      if (item.orderId) {
        if (role === 'customer') {
          router.push(`/track/${item.orderId}`);
        } else if (role === 'agent') {
          router.push(`/agent/delivery/${item.orderId}`);
        } else if (role === 'admin') {
          router.push('/admin/alerts');
        }
      }
    } catch (e) {
      console.error('Error handling notification tap', e);
    }
  };

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'order_placed':
        return { name: 'cart' as const, color: Colors.warningDark, bg: Colors.warningSoft };
      case 'order_assigned':
        return { name: 'bicycle' as const, color: Colors.brand700, bg: Colors.brandSoft };
      case 'order_packed':
        return { name: 'cube' as const, color: Colors.accent, bg: Colors.accentSoft };
      case 'order_picked_up':
        return { name: 'navigate' as const, color: Colors.brand500, bg: Colors.brandSoft };
      case 'order_delivered':
        return { name: 'checkmark-circle' as const, color: Colors.success, bg: Colors.successSoft };
      case 'order_cancelled':
        return { name: 'close-circle' as const, color: Colors.danger, bg: Colors.dangerSoft };
      case 'customer_registered':
        return { name: 'person-add' as const, color: Colors.info, bg: Colors.infoSoft };
      default:
        return { name: 'notifications' as const, color: Colors.brand700, bg: Colors.brandSoft };
    }
  };

  const formatElapsed = (createdAt: any) => {
    return formatNotificationTime(createdAt);
  };

  return (
    <>
      {/* Bell Trigger */}
      <TouchableOpacity
        style={styles.bellBtn}
        onPress={handleToggle}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        activeOpacity={0.8}
        accessibilityLabel="Today's Notifications"
      >
        <Ionicons name="notifications-outline" size={size} color={color} />
        {todayUnreadCount > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {todayUnreadCount > 9 ? '9+' : todayUnreadCount}
            </Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Floating In-App Banner */}
      {latestBanner && (
        <TouchableOpacity
          style={[styles.floatingBanner, { top: insets.top + Spacing.sm }]}
          onPress={() => handleTapNotification(latestBanner)}
          activeOpacity={0.9}
        >
          <View style={styles.bannerIconWrap}>
            <Ionicons name="notifications" size={18} color={Colors.white} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.bannerTitle} numberOfLines={1}>{latestBanner.title}</Text>
            <Text style={styles.bannerBody} numberOfLines={1}>
              {latestBanner.body}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setLatestBanner(null)}
            style={styles.bannerClose}
            accessibilityRole="button"
            accessibilityLabel="Dismiss notification"
          >
            <Ionicons name="close" size={20} color={Colors.onBrandSoft} />
          </TouchableOpacity>
        </TouchableOpacity>
      )}

      {/* Notifications Side Drawer Modal */}
      <Modal
        visible={isOpen}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={handleCloseDrawer}
      >
        <View style={styles.modalOverlay}>
          {/* Dimmed backdrop covering the left area */}
          <Animated.View style={[styles.modalBackdrop, { opacity: fadeAnim }]}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={handleCloseDrawer}
            />
          </Animated.View>

          {/* Side Drawer sliding in from the right */}
          <Animated.View
            style={[
              styles.sideDrawer,
              {
                width: DRAWER_WIDTH,
                paddingTop: Math.max(insets.top, Spacing.lg),
                paddingBottom: Math.max(insets.bottom, Spacing.lg),
                transform: [{ translateX: slideAnim }],
              },
            ]}
          >
            {/* Drawer Header */}
            <View style={styles.drawerHeader}>
              <View style={styles.headerTitleRow}>
                <View style={styles.titleWithIcon}>
                  <View style={styles.headerIconCircle}>
                    <Ionicons name="notifications" size={18} color={Colors.brand700} />
                  </View>
                  <View style={{ flexShrink: 1, minWidth: 0 }}>
                    <Text style={styles.drawerTitle} numberOfLines={1}>Today's Orders</Text>
                    <Text style={styles.drawerSubDate} numberOfLines={1}>
                      {new Date().toLocaleDateString('en-IN', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'Asia/Kolkata' })}
                    </Text>
                  </View>
                </View>

                {/* Close toggle button on the side */}
                <TouchableOpacity
                  onPress={handleCloseDrawer}
                  style={styles.closeBtn}
                  accessibilityLabel="Close notifications"
                >
                  <Ionicons name="close" size={22} color={Colors.ink} />
                </TouchableOpacity>
              </View>

              <View style={styles.drawerHeaderMetaRow}>
                <Text style={styles.drawerCountTxt}>
                  {todayNotifications.length === 0
                    ? 'No orders today'
                    : `${todayNotifications.length} today`}
                </Text>
                {todayNotifications.length > 0 && (
                  <TouchableOpacity
                    onPress={handleClearTodayAll}
                    style={styles.clearBtnRow}
                    accessibilityRole="button"
                  >
                    <Ionicons name="trash-outline" size={16} color={Colors.danger} />
                    <Text style={styles.clearAllTxt}>Clear Today</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Notification items list */}
            {todayNotifications.length === 0 ? (
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="calendar-clear-outline" size={32} color={Colors.brand700} />
                </View>
                <Text style={styles.emptyTitle}>No Orders Today</Text>
                <Text style={styles.emptySub}>
                  Live order status updates and delivery alerts placed today will appear here.
                </Text>
              </View>
            ) : (
              <ScrollView
                style={styles.drawerScroll}
                contentContainerStyle={styles.drawerScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {todayNotifications.map(item => {
                  const iconMeta = getNotificationIcon(item.type);
                  return (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.notifItem, !item.read && styles.notifItemUnread]}
                      onPress={() => handleTapNotification(item)}
                      activeOpacity={0.8}
                    >
                      <View style={[styles.iconBox, { backgroundColor: iconMeta.bg }]}>
                        <Ionicons name={iconMeta.name} size={18} color={iconMeta.color} />
                      </View>

                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={styles.itemTitleRow}>
                          <Text style={[styles.itemTitle, !item.read && styles.itemTitleBold]} numberOfLines={1}>
                            {item.title}
                          </Text>
                          <Text style={styles.itemTime} numberOfLines={1}>{formatElapsed(item.createdAt)}</Text>
                        </View>
                        <Text style={styles.itemBody} numberOfLines={2}>
                          {item.body}
                        </Text>
                      </View>

                      {!item.read && (
                        <View style={styles.newTagBadge}>
                          <Text style={styles.newTagTxt}>NEW</Text>
                        </View>
                      )}

                      <TouchableOpacity
                        onPress={(e) => {
                          e.stopPropagation?.();
                          handleDeleteOne(item.id);
                        }}
                        style={styles.deleteBtn}
                        accessibilityLabel="Delete notification"
                      >
                        <Ionicons name="close-circle-outline" size={20} color={Colors.inkMuted} />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
          </Animated.View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bellBtn: {
    position: 'relative',
    minWidth: TouchTarget,
    minHeight: TouchTarget,
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge: {
    position: 'absolute',
    top: Spacing.xs,
    right: Spacing.xxs,
    backgroundColor: Colors.danger,
    borderRadius: Radius.chip,
    minWidth: 18,
    height: 18,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
    borderWidth: 1.5,
    borderColor: Colors.white,
  },
  badgeText: {
    color: Colors.white,
    fontSize: FontSize.xxs,
    lineHeight: 14,
    fontFamily: Fonts.bold,
  },

  // Floating Banner (top offset comes from safe-area insets inline)
  floatingBanner: {
    position: 'absolute',
    left: Spacing.md,
    right: Spacing.md,
    backgroundColor: Colors.brand900,
    borderRadius: Radius.card,
    paddingVertical: Spacing.sm,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    ...Shadow.elevated,
    zIndex: 9999,
  },
  bannerIconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.chip,
    backgroundColor: Colors.brand700,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bannerTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  bannerBody: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.onBrandSoft,
  },
  bannerClose: {
    width: TouchTarget,
    height: TouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Side Drawer Modal
  modalOverlay: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Colors.overlay,
  },
  sideDrawer: {
    height: '100%',
    backgroundColor: Colors.bg,
    borderTopLeftRadius: Radius.sheet,
    borderBottomLeftRadius: Radius.sheet,
    ...Shadow.elevated,
    elevation: 16,
    zIndex: 10,
    display: 'flex',
    flexDirection: 'column',
  },
  drawerHeader: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
    paddingBottom: Spacing.xs,
  },
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  titleWithIcon: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  headerIconCircle: {
    width: 36,
    height: 36,
    borderRadius: Radius.chip,
    backgroundColor: Colors.brandSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  drawerTitle: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  drawerSubDate: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
  closeBtn: {
    width: TouchTarget,
    height: TouchTarget,
    borderRadius: Radius.chip,
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drawerHeaderMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: TouchTarget,
  },
  drawerCountTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  clearBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.sm,
  },
  clearAllTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.dangerDark,
  },
  drawerScroll: {
    flex: 1,
  },
  drawerScrollContent: {
    padding: Spacing.md,
    gap: Spacing.sm,
    paddingBottom: Spacing.lg,
  },
  notifItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm,
    paddingLeft: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
    gap: Spacing.sm,
    minHeight: 64,
  },
  notifItemUnread: {
    backgroundColor: Colors.brandSoft,
    borderColor: Colors.brandLine,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: Radius.chip,
    justifyContent: 'center',
    alignItems: 'center',
  },
  itemTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  itemTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
    flex: 1,
    minWidth: 0,
  },
  itemTitleBold: {
    fontFamily: Fonts.bold,
  },
  itemTime: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    flexShrink: 0,
  },
  itemBody: {
    fontSize: FontSize.xs,
    lineHeight: 16,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  newTagBadge: {
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  newTagTxt: {
    ...Type.badge,
    color: Colors.white,
  },
  deleteBtn: {
    width: TouchTarget,
    height: TouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.xxl,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.xs,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: Radius.chip,
    backgroundColor: Colors.brandSoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  emptyTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  emptySub: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
    lineHeight: 20,
  },
});
