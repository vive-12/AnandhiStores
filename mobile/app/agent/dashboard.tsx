// app/agent/dashboard.tsx — Delivery Agent Dashboard & Order Runs
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  SectionList,
  TouchableOpacity,
  Alert,
  Linking,
  Platform,
  RefreshControl,
  ScrollView,
  Modal,
  Animated,
  PanResponder,
  Dimensions,
} from 'react-native';
import { useRouter, Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import RNBottomSheet from '@gorhom/bottom-sheet';
import { Colors, Spacing, Radius, FontSize, Fonts, Shadow, StatusColors, TouchTarget, Type } from '../../theme';
import { useSession } from '../../hooks/useSession';
import { useAuthUser } from '../../hooks/useAuthUser';
import { useStats } from '../../hooks/useStats';
import { useAgentOrders } from '../../hooks/useOrders';
import { getSundayOfCurrentWeek, getFirstDayOfCurrentMonth, getISTDateKey } from '../../services/stats';
import { setAgentOnline } from '../../services/users';
import { logout } from '../../services/auth';
import { openMapChoice } from '../../utils/openMap';
import {
  Card,
  StatusPill,
  Button,
  BottomSheet,
  EmptyState,
  ErrorState,
  CardSkeleton,
  NotificationBell,
  useToast,
} from '../../components/ui';
import type { Order } from '../../types';

type AgentTab = 'assigned' | 'out' | 'completed';

export default function AgentDashboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { uid, name: sessionName, clearSession } = useSession();
  const { user: profileUser } = useAuthUser();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AgentTab>('assigned');
  const [togglingOnline, setTogglingOnline] = useState(false);

  // Earnings BottomSheet
  const earningsSheetRef = useRef<RNBottomSheet>(null);

  // Live orders assigned to this agent
  const { orders, loading: ordersLoading, error: ordersError, refresh: refreshOrders, loadMore, historyLimit } = useAgentOrders(uid);

  // Online status state
  const [isOnline, setIsOnline] = useState<boolean>(() => profileUser?.isOnline ?? true);

  // Drag slider state for online/offline toggle
  const sliderPan = useRef(new Animated.ValueXY()).current;
  const sliderWidth = useRef(200).current; // Width of the draggable area

  useEffect(() => {
    if (profileUser?.isOnline !== undefined) {
      setIsOnline(profileUser.isOnline);
    }
  }, [profileUser?.isOnline]);

  // Update slider position when isOnline changes
  useEffect(() => {
    Animated.timing(sliderPan.x, {
      toValue: isOnline ? sliderWidth / 2 : -sliderWidth / 2,
      duration: 300,
      useNativeDriver: false,
    }).start();
  }, [isOnline, sliderPan, sliderWidth]);

  const { getAgentPerformance, error: statsError } = useStats(32);
  const performance = getAgentPerformance(uid || '');
  const agentName = profileUser?.name || sessionName || 'Agent';

  // Partition orders by tab
  const assignedOrders = useMemo(() => {
    return orders.filter(o => o.status === 'placed' || o.status === 'packed');
  }, [orders]);

  const assignedRetailOrders = useMemo(() => {
    return assignedOrders.filter(o => o.type !== 'recovery');
  }, [assignedOrders]);

  const assignedRecoveryOrders = useMemo(() => {
    return assignedOrders.filter(o => o.type === 'recovery');
  }, [assignedOrders]);

  // Sub-filter inside Assigned tab: 'all' | 'retail' | 'recovery'
  const [completedKind, setCompletedKind] = useState<'retail' | 'recovery'>('retail');
  const [assignedSubFilter, setAssignedSubFilter] = useState<'all' | 'retail' | 'recovery'>('all');

  // Structured sections for Assigned tab
  const assignedSections = useMemo(() => {
    const list: {
      key: string;
      title: string;
      subtitle?: string;
      isRecovery: boolean;
      data: Order[];
    }[] = [];

    if (assignedSubFilter !== 'recovery' && assignedRetailOrders.length > 0) {
      list.push({
        key: 'retail',
        title: 'Delivery Orders',
        subtitle: 'Customer retail delivery orders',
        isRecovery: false,
        data: assignedRetailOrders,
      });
    }

    if (assignedSubFilter !== 'retail' && assignedRecoveryOrders.length > 0) {
      list.push({
        key: 'recovery',
        title: 'Can Recovery Runs',
        subtitle: 'Empty 20L water cans to collect from customer locations',
        isRecovery: true,
        data: assignedRecoveryOrders,
      });
    }

    return list;
  }, [assignedSubFilter, assignedRetailOrders, assignedRecoveryOrders]);

  const outOrders = useMemo(() => {
    return orders.filter(o => o.status === 'out_for_delivery');
  }, [orders]);

  const completedOrders = useMemo(() => {
    return orders.filter(o => o.status === 'delivered' && o.type !== 'recovery');
  }, [orders]);

  // Run timeframe state: 'today' | 'week' | 'month' | '7days' | '30days'
  type RunTimeframe = 'today' | 'week' | 'month' | '7days' | '30days';
  const [runTimeframe, setRunTimeframe] = useState<RunTimeframe>('today');
  const [clickTime, setClickTime] = useState<Date>(new Date());

  const parseOrderDate = useCallback((o: Order): Date | null => {
    const ts = o.deliveredAt || o.updatedAt || o.createdAt;
    if (!ts) return null;
    if (ts instanceof Date) return ts;
    if (typeof (ts as any).toDate === 'function') return (ts as any).toDate();
    if (typeof (ts as any).seconds === 'number') return new Date((ts as any).seconds * 1000);
    if (typeof ts === 'string' || typeof ts === 'number') return new Date(ts);
    return null;
  }, []);

  const todayCompletedOrders = useMemo(() => {
    const todayKey = getISTDateKey(clickTime);
    return completedOrders.filter(o => {
      const d = parseOrderDate(o);
      return d ? getISTDateKey(d) === todayKey && d <= clickTime : false;
    });
  }, [completedOrders, parseOrderDate, clickTime]);

  const weeklyCompletedOrders = useMemo(() => {
    const sundayMidnight = getSundayOfCurrentWeek(clickTime);
    return completedOrders.filter(o => {
      const d = parseOrderDate(o);
      return d ? d >= sundayMidnight && d <= clickTime : false;
    });
  }, [completedOrders, parseOrderDate, clickTime]);

  const monthlyCompletedOrders = useMemo(() => {
    const firstOfMonthMidnight = getFirstDayOfCurrentMonth(clickTime);
    return completedOrders.filter(o => {
      const d = parseOrderDate(o);
      return d ? d >= firstOfMonthMidnight && d <= clickTime : false;
    });
  }, [completedOrders, parseOrderDate, clickTime]);

  const todayCashFromOrders = useMemo(() => {
    return todayCompletedOrders.reduce((sum, o) => sum + (o.paymentMethod === 'COD' || o.paymentMethod === 'cash' ? o.total || 0 : 0), 0);
  }, [todayCompletedOrders]);

  const weeklyCashFromOrders = useMemo(() => {
    return weeklyCompletedOrders.reduce((sum, o) => sum + (o.paymentMethod === 'COD' || o.paymentMethod === 'cash' ? o.total || 0 : 0), 0);
  }, [weeklyCompletedOrders]);

  const monthlyCashFromOrders = useMemo(() => {
    return monthlyCompletedOrders.reduce((sum, o) => sum + (o.paymentMethod === 'COD' || o.paymentMethod === 'cash' ? o.total || 0 : 0), 0);
  }, [monthlyCompletedOrders]);

  // Use the agent's own delivered order records. This avoids a separate
  // stats_daily listener and keeps the dashboard scoped to data it already reads.
  const effectiveTodayDeliveries = performance.todayDeliveries;
  const effectiveWeeklyDeliveries = performance.weeklyDeliveries;
  const effectiveMonthlyDeliveries = performance.monthlyDeliveries;
  const effectiveTodayCash = performance.todayCash;

  // Filtered completed runs list based on active timeframe
  const filteredCompletedOrders = useMemo(() => {
    if (runTimeframe === 'today') return todayCompletedOrders;
    if (runTimeframe === 'week' || runTimeframe === '7days') return weeklyCompletedOrders;
    return monthlyCompletedOrders;
  }, [runTimeframe, todayCompletedOrders, weeklyCompletedOrders, monthlyCompletedOrders]);

  const completedRecoveries = orders.filter(o => o.type === 'recovery' && o.status === 'delivered').filter(o => { const d = parseOrderDate(o); if (!d) return false; const start = runTimeframe === 'today' ? new Date(getISTDateKey(clickTime) + 'T00:00:00+05:30') : runTimeframe === 'week' || runTimeframe === '7days' ? getSundayOfCurrentWeek(clickTime) : getFirstDayOfCurrentMonth(clickTime); return d >= start && d <= clickTime; });
  useEffect(() => setClickTime(new Date()), [orders]);
  const activeOrdersCount = assignedRetailOrders.length + outOrders.length;
  useEffect(() => { const timer = setInterval(() => setClickTime(new Date()), 30_000); return () => clearInterval(timer); }, []);

  // New assignment alert tracking
  // IMPORTANT: Firestore onSnapshot fires TWICE on first load (cache, then server).
  // We must skip the detection window until the initial snapshot settles,
  // otherwise every existing order looks "new" and the modal blocks the whole screen.
  const mountTimeRef      = useRef<number>(Date.now());
  const prevOrderIdsRef   = useRef<Set<string>>(new Set());
  const initialLoadDone   = useRef(false);
  const [newAssignmentAlert, setNewAssignmentAlert] = useState<Order | null>(null);

  useEffect(() => {
    if (ordersLoading) return;

    const currentIds = new Set(assignedOrders.map(o => o.id));

    if (!initialLoadDone.current) {
      // First real snapshot — seed the ref silently, don't alert.
      prevOrderIdsRef.current = currentIds;
      initialLoadDone.current = true;
      return;
    }

    // Subsequent snapshots — only alert for genuinely NEW order IDs created after mounting.
    for (const order of assignedOrders) {
      if (!prevOrderIdsRef.current.has(order.id)) {
        // Suppress intrusive modal popup for can recovery runs
        if (order.type === 'recovery') continue;

        const orderTime = parseOrderDate(order)?.getTime() ?? 0;
        if (orderTime > mountTimeRef.current - 5000) {
          console.log('[ALERT] New assignment alert triggered for order:', order.id, order.orderNo);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          setNewAssignmentAlert(order);
          break;
        }
      }
    }

    prevOrderIdsRef.current = currentIds;
  }, [assignedOrders, ordersLoading, parseOrderDate]);

  // PanResponder for drag slider
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (evt, gestureState) => {
        const dx = gestureState.dx;
        const clampedDx = Math.max(-sliderWidth / 2, Math.min(sliderWidth / 2, dx));
        sliderPan.x.setValue(clampedDx);
      },
      onPanResponderRelease: (evt, gestureState) => {
        const threshold = sliderWidth / 4;
        const willOnline = gestureState.dx > threshold;

        if (isOnline !== willOnline) {
          handleToggleOnline();
        } else {
          Animated.timing(sliderPan.x, {
            toValue: isOnline ? sliderWidth / 2 : -sliderWidth / 2,
            duration: 200,
            useNativeDriver: false,
          }).start();
        }
      },
    })
  ).current;

  // Online / Offline toggle (sync row 14)
  const handleToggleOnline = async () => {
    if (!uid) return;

    // Block going offline if active orders exist
    if (isOnline && activeOrdersCount > 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert(
        'Cannot Go Offline',
        `You currently have ${activeOrdersCount} active order${
          activeOrdersCount > 1 ? 's' : ''
        } assigned. You must complete or deliver all runs before going offline.`,
        [{ text: 'OK', style: 'default' }],
      );
      return;
    }

    const nextStatus = !isOnline;
    setIsOnline(nextStatus);

    try {
      setTogglingOnline(true);
      await setAgentOnline(uid, nextStatus);
      Haptics.selectionAsync();
    } catch (err: unknown) {
      setIsOnline(!nextStatus);
      showToast(err instanceof Error ? err.message : 'Could not update online status.', 'error');
    } finally {
      setTogglingOnline(false);
    }
  };

  // Logout - no confirmation (logout is quick and not dangerous)
  const handleLogout = async () => {
    try {
      // Navigate first, THEN clear session.
      // On Android, clearing Zustand state before navigation causes a
      // race where the layout guard fires before the router can redirect,
      // resulting in a frozen blank screen.
      router.replace('/auth/login');
      await logout();
      clearSession();
    } catch (e) {
      console.error('Logout error', e);
    }
  };

  // Call customer
  const handleCall = (phone: string) => {
    Linking.openURL(`tel:${phone}`).catch(() => {
      showToast('Could not open phone dialer', 'error');
    });
  };

  // Open maps
  const handleOpenMap = (order: Order) => {
    const lat = order.addressSnapshot?.lat ?? null;
    const lng = order.addressSnapshot?.lng ?? null;
    const addr = [
      order.addressSnapshot?.door,
      order.addressSnapshot?.street,
      order.addressSnapshot?.locality,
      order.addressSnapshot?.city,
    ]
      .filter(Boolean)
      .join(', ');

    openMapChoice(lat, lng, `${order.customerName}, ${addr}`);
  };

  // Render an order card
  const renderOrderCard = ({ item }: { item: Order }) => {
    const isReady = item.status === 'packed';
    const isOut = item.status === 'out_for_delivery';
    const isDelivered = item.status === 'delivered';
    const isRecovery = item.type === 'recovery';

    const placedTime = item.createdAt?.toMillis
      ? new Date(item.createdAt.toMillis()).toLocaleTimeString('en-IN', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';

    return (
      <TouchableOpacity
        style={[
          s.orderCard,
          isReady && s.orderCardReady,
          isOut && s.orderCardOut,
          isRecovery && s.orderCardRecovery,
        ]}
        onPress={() => router.push(`/agent/delivery/${item.id}`)}
        activeOpacity={0.85}
      >
        {/* Card Top Row */}
        <View style={s.cardTopRow}>
          <View style={s.cardTopLeft}>
            <View style={s.orderNoRow}>
              <Text style={s.orderNo} numberOfLines={1}>{item.orderNo}</Text>
              {isRecovery && (
                <View style={s.recoveryTag}>
                  <Ionicons name="water" size={12} color={Colors.info} />
                  <Text style={s.recoveryTagTxt}>Can Recovery</Text>
                </View>
              )}
            </View>
            <Text style={s.orderTime} numberOfLines={1}>
              {isRecovery ? 'Auto-assigned empty can run' : `Placed at ${placedTime}`}
            </Text>
          </View>

          <View style={s.cardTopRight}>
            <StatusPill status={item.status} />
            {isReady && !isRecovery && (
              <View style={s.readyPill}>
                <Ionicons name="cube" size={12} color={Colors.white} />
                <Text style={s.readyPillTxt}>Ready for Pickup</Text>
              </View>
            )}
            {item.status === 'placed' && !isRecovery && (
              <View style={s.packingPill}>
                <Ionicons name="time-outline" size={12} color={Colors.inkSoft} />
                <Text style={s.packingPillTxt}>Packing in store</Text>
              </View>
            )}
            {item.status === 'placed' && isRecovery && (
              <View style={[s.packingPill, s.packingPillRecovery]}>
                <Ionicons name="time-outline" size={12} color={Colors.infoDark} />
                <Text style={[s.packingPillTxt, { color: Colors.infoDark }]}>Pickup Pending</Text>
              </View>
            )}
          </View>
        </View>

        {/* Customer Box */}
        <View style={[s.customerBox, isRecovery && s.customerBoxRecovery]}>
          <View style={s.customerInfo}>
            <Text style={s.customerName} numberOfLines={1}>{item.customerName}</Text>
            <Text style={s.customerPhone} numberOfLines={1}>{item.customerPhone}</Text>
            <View style={s.localityRow}>
              <Ionicons name="location-sharp" size={14} color={isRecovery ? Colors.info : Colors.danger} />
              <Text style={s.localityText} numberOfLines={1}>
                {item.addressSnapshot?.locality || item.addressSnapshot?.street || 'Chennai'}
              </Text>
            </View>
          </View>

          {item.customerPhone ? (
            <TouchableOpacity
              style={[s.callBtn, isRecovery && { backgroundColor: Colors.info }]}
              onPress={() => handleCall(item.customerPhone)}
              accessibilityRole="button"
              accessibilityLabel={`Call ${item.customerName}`}
            >
              <Ionicons name="call" size={20} color={Colors.white} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Order Details / Cans info */}
        <View style={s.orderMeta}>
          {isRecovery ? (
            <View style={s.recoveryBannerBox}>
              <View style={s.recoveryCanIcon}>
                <Ionicons name="water" size={18} color={Colors.info} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.recoveryBannerTitle}>
                  Collect {item.pendingCansToCollect || 1} Empty 20L Water Can{Number(item.pendingCansToCollect || 1) > 1 ? 's' : ''}
                </Text>
                <Text style={s.recoveryBannerSub}>
                  {item.notes || 'Collect empty cans from customer and return to store'}
                </Text>
              </View>
            </View>
          ) : (
            <View style={s.infoRow}>
              <Ionicons name="basket-outline" size={16} color={Colors.inkSoft} />
              <Text style={s.infoText} numberOfLines={1}>
                {item.items && item.items.length > 0
                  ? item.items.map(i => `${i.qty}x ${i.name}`).join(', ')
                  : 'Grocery Items'}
              </Text>
            </View>
          )}

          {item.slot?.label && !isRecovery ? (
            <View style={s.infoRow}>
              <Ionicons name="time-outline" size={16} color={Colors.inkSoft} />
              <Text style={s.infoText}>Slot: {item.slot.label}</Text>
            </View>
          ) : null}
        </View>

        {/* Total & Action Bar */}
        <View style={s.cardFooter}>
          <View style={s.cardFooterLeft}>
            <Text style={s.codLabel}>{isRecovery ? 'Run Purpose' : 'Cash on Delivery'}</Text>
            {isRecovery ? (
              <View style={s.codRecoveryRow}>
                <Ionicons name="water" size={14} color={Colors.info} />
                <Text style={[s.codAmount, s.codAmountRecovery]} numberOfLines={1}>Can Pickup Only</Text>
              </View>
            ) : (
              <Text style={s.codAmount}>{`₹${item.total}`}</Text>
            )}
          </View>

          <View style={s.footerBtnGroup}>
            <TouchableOpacity
              style={[s.mapBtn, isRecovery && s.mapBtnRecovery]}
              onPress={() => handleOpenMap(item)}
              accessibilityRole="button"
              accessibilityLabel={`Open maps for ${item.customerName} at ${item.addressSnapshot?.locality || 'order location'}`}
            >
              <Ionicons name="navigate-outline" size={18} color={isRecovery ? Colors.infoDark : Colors.brand700} />
              <Text style={[s.mapBtnTxt, isRecovery && { color: Colors.infoDark }]}>Maps</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                s.actionBtn,
                isReady && { backgroundColor: Colors.brand700 },
                isOut && { backgroundColor: Colors.brand900 },
                isDelivered && { backgroundColor: Colors.surface2 },
                isRecovery && !isOut && !isDelivered && { backgroundColor: Colors.infoDark },
              ]}
              onPress={() => router.push(`/agent/delivery/${item.id}`)}
              accessibilityRole="button"
              accessibilityLabel={`${isDelivered ? 'View delivered' : isOut ? 'Continue' : isReady ? 'Start' : 'View'} ${isRecovery ? 'can pickup' : 'delivery'} order ${item.orderNo}`}
            >
              <Text
                style={[
                  s.actionBtnTxt,
                  isDelivered && { color: Colors.inkSoft },
                ]}
                numberOfLines={1}
              >
                {isDelivered
                  ? 'Delivered'
                  : isOut
                  ? (isRecovery ? 'Continue Pickup' : 'Continue Run')
                  : isReady
                  ? 'Start Pickup'
                  : (isRecovery ? 'Start Can Pickup' : 'View Order')}
              </Text>
              <Ionicons
                name="arrow-forward"
                size={16}
                color={isDelivered ? Colors.inkSoft : Colors.white}
              />
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const currentTabOrders =
    activeTab === 'assigned'
      ? assignedOrders
      : activeTab === 'out'
      ? outOrders
      : filteredCompletedOrders;

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={s.container}>
        {/* Top Header Bar (supports Notch & Dynamic Island) */}
        <View
          style={[
            s.header,
            {
              paddingTop: insets.top + Spacing.xs,
              paddingLeft: Math.max(insets.left, Spacing.lg),
              paddingRight: Math.max(insets.right, Spacing.lg),
            },
          ]}
        >
          <View style={s.headerLeft}>
            <Text style={s.greeting} numberOfLines={1}>Hello, {agentName}</Text>
          </View>

          <View style={s.headerRight}>
            <NotificationBell color={Colors.white} />

            {/* Earnings Button */}
            <TouchableOpacity
              style={s.earningsHeaderBtn}
              onPress={() => earningsSheetRef.current?.expand()}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="View earnings and collections"
            >
              <Ionicons name="wallet-outline" size={18} color={Colors.warning} />
              <Text style={s.earningsHeaderTxt}>Earnings</Text>
            </TouchableOpacity>

            {/* Logout Button */}
            <TouchableOpacity
              style={s.logoutBtn}
              onPress={() => {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                Alert.alert(
                  'Sign Out',
                  'Are you sure you want to sign out from your delivery account?',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Sign Out',
                      style: 'destructive',
                      onPress: handleLogout,
                    },
                  ],
                );
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Sign out from delivery account"
            >
              <Ionicons name="log-out-outline" size={20} color={Colors.white} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Online / Offline Status Toggle Banner */}
        <View style={[
          s.statusBanner,
          {
            backgroundColor: isOnline ? Colors.successSoft : Colors.dangerSoft,
            borderBottomColor: isOnline ? Colors.successLine : Colors.dangerLine
          }
        ]}>
          <View style={s.statusBannerLeft}>
            <View
              style={[
                s.statusPulseDot,
                { backgroundColor: isOnline ? Colors.success : Colors.danger },
              ]}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.statusBannerTitle}>
                {isOnline ? 'Online' : 'Offline'}
              </Text>
              <Text style={s.statusBannerSub} numberOfLines={2}>
                {isOnline
                  ? activeOrdersCount > 0
                    ? `${activeOrdersCount} delivery run${activeOrdersCount > 1 ? 's' : ''} in progress`
                    : 'Ready to accept runs'
                  : 'Drag right to go online'}
              </Text>
            </View>
          </View>

          {/* Drag Slider for Online/Offline */}
          <View
            style={s.sliderContainer}
            {...panResponder.panHandlers}
          >
            {/* Background bar */}
            <View style={[
              s.sliderBg,
              {
                backgroundColor: isOnline ? Colors.success : Colors.danger,
              }
            ]} />

            {/* Draggable handle */}
            <Animated.View
              style={[
                s.sliderHandle,
                {
                  transform: [{ translateX: sliderPan.x }],
                  backgroundColor: isOnline ? Colors.success : Colors.danger,
                },
              ]}
            >
              <Ionicons
                name={isOnline ? 'chevron-forward' : 'chevron-back'}
                size={20}
                color={Colors.white}
              />
            </Animated.View>
          </View>
        </View>

        {/* Tab Navigation */}
        <View style={s.tabsRow}>
          <TouchableOpacity
            style={[s.tabItem, activeTab === 'assigned' && s.tabItemActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setActiveTab('assigned');
            }}
            accessibilityRole="tab"
            accessibilityLabel={`Assigned runs, ${assignedOrders.length} orders`}
            accessibilityState={{ selected: activeTab === 'assigned' }}
          >
            <Text
              style={[
                s.tabText,
                activeTab === 'assigned' && s.tabTextActive,
              ]}
            >
              Assigned
            </Text>
            {assignedOrders.length > 0 && (
              <View
                style={[
                  s.tabBadge,
                  activeTab === 'assigned' && s.tabBadgeActive,
                ]}
              >
                <Text style={s.tabBadgeTxt}>{assignedOrders.length}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.tabItem, activeTab === 'out' && s.tabItemActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setActiveTab('out');
            }}
            accessibilityRole="tab"
            accessibilityLabel={`Out for delivery, ${outOrders.length} orders`}
            accessibilityState={{ selected: activeTab === 'out' }}
          >
            <Text
              style={[
                s.tabText,
                activeTab === 'out' && s.tabTextActive,
              ]}
            >
              Out for Delivery
            </Text>
            {outOrders.length > 0 && (
              <View
                style={[
                  s.tabBadge,
                  { backgroundColor: Colors.warningDark },
                ]}
              >
                <Text style={s.tabBadgeTxt}>{outOrders.length}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.tabItem, activeTab === 'completed' && s.tabItemActive]}
            onPress={() => {
              Haptics.selectionAsync();
              setActiveTab('completed');
            }}
            accessibilityRole="tab"
            accessibilityLabel={`Completed deliveries, ${completedOrders.length} orders`}
            accessibilityState={{ selected: activeTab === 'completed' }}
          >
            <Text
              style={[
                s.tabText,
                activeTab === 'completed' && s.tabTextActive,
              ]}
            >
              Retail Delivered
            </Text>
            {completedOrders.length > 0 && (
              <View
                style={[
                  s.tabBadge,
                  activeTab === 'completed' && s.tabBadgeActive,
                ]}
              >
                <Text style={s.tabBadgeTxt}>{completedOrders.length}</Text>
              </View>
            )}
          </TouchableOpacity>
        </View>

        {/* Run Timeframe Filter for Completed Tab */}
        {activeTab === 'completed' && (
          <View style={s.timeframeRow}>
            <TouchableOpacity
              style={[s.timeframeChip, runTimeframe === 'today' && s.timeframeChipActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setClickTime(new Date());
                setRunTimeframe('today');
              }}
              accessibilityRole="tab"
              accessibilityLabel={`Today's completed runs, ${effectiveTodayDeliveries} total`}
              accessibilityState={{ selected: runTimeframe === 'today' }}
            >
              <Text style={[s.timeframeChipTxt, runTimeframe === 'today' && s.timeframeChipTxtActive]}>
                Today ({effectiveTodayDeliveries})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.timeframeChip, (runTimeframe === 'week' || runTimeframe === '7days') && s.timeframeChipActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setClickTime(new Date());
                setRunTimeframe('week');
              }}
              accessibilityRole="tab"
              accessibilityLabel={`Weekly completed runs, ${effectiveWeeklyDeliveries} total`}
              accessibilityState={{ selected: runTimeframe === 'week' || runTimeframe === '7days' }}
            >
              <Text style={[s.timeframeChipTxt, (runTimeframe === 'week' || runTimeframe === '7days') && s.timeframeChipTxtActive]}>
                Weekly ({effectiveWeeklyDeliveries})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.timeframeChip, (runTimeframe === 'month' || runTimeframe === '30days') && s.timeframeChipActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setClickTime(new Date());
                setRunTimeframe('month');
              }}
              accessibilityRole="tab"
              accessibilityLabel={`Monthly completed runs, ${effectiveMonthlyDeliveries} total`}
              accessibilityState={{ selected: runTimeframe === 'month' || runTimeframe === '30days' }}
            >
              <Text style={[s.timeframeChipTxt, (runTimeframe === 'month' || runTimeframe === '30days') && s.timeframeChipTxtActive]}>
                Monthly ({effectiveMonthlyDeliveries})
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Sub-filter Bar for Assigned Tab (when both retail & recovery exist) */}
        {activeTab === 'assigned' && assignedRetailOrders.length > 0 && assignedRecoveryOrders.length > 0 && (
          <View style={s.subfilterBar}>
            <TouchableOpacity
              style={[s.subfilterChip, assignedSubFilter === 'all' && s.subfilterChipActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setAssignedSubFilter('all');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Filter all runs, ${assignedOrders.length} total`}
              accessibilityState={{ disabled: false }}
            >
              <Text style={[s.subfilterTxt, assignedSubFilter === 'all' && s.subfilterTxtActive]}>
                All Runs ({assignedOrders.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.subfilterChip, assignedSubFilter === 'retail' && s.subfilterChipActive]}
              onPress={() => {
                Haptics.selectionAsync();
                setAssignedSubFilter('retail');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Filter delivery runs, ${assignedRetailOrders.length} orders`}
              accessibilityState={{ disabled: false }}
            >
              <Text style={[s.subfilterTxt, assignedSubFilter === 'retail' && s.subfilterTxtActive]}>
                Deliveries ({assignedRetailOrders.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                s.subfilterChip,
                s.subfilterRecoveryChip,
                assignedSubFilter === 'recovery' && s.subfilterRecoveryChipActive,
              ]}
              onPress={() => {
                Haptics.selectionAsync();
                setAssignedSubFilter('recovery');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Filter can recovery runs, ${assignedRecoveryOrders.length} pickups`}
              accessibilityState={{ disabled: false }}
            >
              <Ionicons
                name="water"
                size={12}
                color={assignedSubFilter === 'recovery' ? Colors.white : Colors.infoDark}
              />
              <Text
                style={[
                  s.subfilterTxt,
                  { color: Colors.infoDark },
                  assignedSubFilter === 'recovery' && s.subfilterTxtActive,
                ]}
              >
                Can Recovery ({assignedRecoveryOrders.length})
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {activeTab === 'completed' && <View style={s.subfilterBar}><Button label="Delivery history" variant="secondary" style={s.historyBtn} textStyle={s.historyBtnTxt} onPress={() => setCompletedKind('retail')} /><Button label="Can collection history" variant="secondary" style={s.historyBtn} textStyle={s.historyBtnTxt} onPress={() => setCompletedKind('recovery')} /></View>}
        <Button label="Load older completed history" variant="ghost" style={s.loadOlderBtn} textStyle={s.historyBtnTxt} onPress={loadMore} />
        {/* Orders List */}
        {ordersError || statsError ? <ErrorState message={(ordersError || statsError).message} onRetry={refreshOrders} /> : ordersLoading ? (
          <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
            <CardSkeleton />
            <CardSkeleton />
          </View>
        ) : activeTab === 'assigned' ? (
          <SectionList
            sections={assignedSections}
            keyExtractor={item => item.id}
            renderItem={renderOrderCard}
            renderSectionHeader={({ section }) => (
              <View style={[s.sectionHeaderRow, section.isRecovery && s.recoverySectionHeaderRow]}>
                <View style={s.sectionHeaderLeft}>
                  <Ionicons
                    name={section.isRecovery ? 'water' : 'cube-outline'}
                    size={18}
                    color={section.isRecovery ? Colors.info : Colors.brand700}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[s.sectionHeaderTitle, section.isRecovery && { color: Colors.infoDark }]}>
                      {section.title} ({section.data.length})
                    </Text>
                    {section.subtitle ? (
                      <Text style={s.sectionHeaderSubtitle}>{section.subtitle}</Text>
                    ) : null}
                  </View>
                </View>
              </View>
            )}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              s.listContent,
              {
                paddingBottom: Math.max(insets.bottom, Spacing.lg) + 80,
                paddingLeft: Math.max(insets.left, Spacing.lg),
                paddingRight: Math.max(insets.right, Spacing.lg),
              },
            ]}
            ListEmptyComponent={
              <EmptyState
                title={
                  assignedSubFilter === 'recovery'
                    ? 'No Can Recovery Runs'
                    : assignedSubFilter === 'retail'
                    ? 'No Delivery Orders'
                    : 'No Assigned Runs'
                }
                subtitle={
                  isOnline
                    ? 'Stay online. New deliveries or empty can recovery pickups will appear here.'
                    : 'You are currently offline. Turn your status online to receive deliveries.'
                }
              />
            }
          />
        ) : (
          <FlatList
            data={activeTab === 'completed' && completedKind === 'recovery' ? completedRecoveries : currentTabOrders}
            keyExtractor={item => item.id}
            renderItem={renderOrderCard}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[
              s.listContent,
              {
                paddingBottom: Math.max(insets.bottom, Spacing.lg) + 80,
                paddingLeft: Math.max(insets.left, Spacing.lg),
                paddingRight: Math.max(insets.right, Spacing.lg),
              },
            ]}
            ListEmptyComponent={
              <EmptyState
                title={
                  activeTab === 'out'
                    ? 'No Deliveries in Transit'
                    : runTimeframe === 'today'
                    ? "No Completed Orders Today"
                    : runTimeframe === '7days'
                    ? "No Completed Orders in Last 7 Days"
                    : "No Completed Orders in Last 30 Days"
                }
                subtitle={
                  activeTab === 'out'
                    ? 'Orders marked as picked up will appear here.'
                    : 'Delivered orders will appear here for your cash handover.'
                }
              />
            }
          />
        )}

        {/* Earnings & Cash Bottom Sheet (P20) */}
        <BottomSheet
          ref={earningsSheetRef}
          snapPoints={['55%', '85%']}
          title="Collections & recent completed runs"
        >
          <View style={s.sheetContent}>
            {/* Cash Handover Notice */}
            <View style={s.cashHeroCard}>
              <Ionicons name="cash" size={28} color={Colors.successDark} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.cashHeroLabel}>
                  {runTimeframe === 'today'
                    ? 'Cash collected today (before handover)'
                    : runTimeframe === 'week' || runTimeframe === '7days'
                    ? 'Weekly COD Total'
                    : 'Monthly COD Total'}
                </Text>
                <Text style={s.cashHeroAmount}>
                  ₹{(runTimeframe === 'today'
                    ? effectiveTodayCash
                    : runTimeframe === 'week' || runTimeframe === '7days'
                    ? performance.weeklyCash
                    : performance.monthlyCash
                  ).toLocaleString('en-IN')}
                </Text>
                <Text style={s.cashHeroSub}>
                  Cash collected from {filteredCompletedOrders.filter(o => o.paymentMethod !== 'upi_qr').length} completed run
                  {filteredCompletedOrders.length !== 1 ? 's' : ''}
                </Text>
              </View>
            </View>

            {/* Delivery Counts Grid — Interactive Timeframe Switcher */}
            <View style={s.perfGrid}>
              <TouchableOpacity
                style={[s.perfBox, runTimeframe === 'today' && s.perfBoxActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setClickTime(new Date());
                  setRunTimeframe('today');
                }}
                activeOpacity={0.7}
                accessibilityRole="tab"
                accessibilityLabel={`Today's completed deliveries, ${effectiveTodayDeliveries} total`}
                accessibilityState={{ selected: runTimeframe === 'today' }}
              >
                <Text style={[s.perfLabel, runTimeframe === 'today' && s.perfLabelActive]}>Today</Text>
                <Text style={[s.perfVal, runTimeframe === 'today' && s.perfValActive]}>{effectiveTodayDeliveries}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.perfBox, (runTimeframe === 'week' || runTimeframe === '7days') && s.perfBoxActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setClickTime(new Date());
                  setRunTimeframe('week');
                }}
                activeOpacity={0.7}
                accessibilityRole="tab"
                accessibilityLabel={`Weekly completed deliveries, ${effectiveWeeklyDeliveries} total`}
                accessibilityState={{ selected: runTimeframe === 'week' || runTimeframe === '7days' }}
              >
                <Text style={[s.perfLabel, (runTimeframe === 'week' || runTimeframe === '7days') && s.perfLabelActive]}>Weekly</Text>
                <Text style={[s.perfVal, (runTimeframe === 'week' || runTimeframe === '7days') && s.perfValActive]}>{effectiveWeeklyDeliveries}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.perfBox, (runTimeframe === 'month' || runTimeframe === '30days') && s.perfBoxActive]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setClickTime(new Date());
                  setRunTimeframe('month');
                }}
                activeOpacity={0.7}
                accessibilityRole="tab"
                accessibilityLabel={`Monthly completed deliveries, ${effectiveMonthlyDeliveries} total`}
                accessibilityState={{ selected: runTimeframe === 'month' || runTimeframe === '30days' }}
              >
                <Text style={[s.perfLabel, (runTimeframe === 'month' || runTimeframe === '30days') && s.perfLabelActive]}>Monthly</Text>
                <Text style={[s.perfVal, (runTimeframe === 'month' || runTimeframe === '30days') && s.perfValActive]}>{effectiveMonthlyDeliveries}</Text>
              </TouchableOpacity>
            </View>

            {/* Today's Completed Runs with Cash Breakdown */}
            <View style={s.todayRunsSection}>
              <View style={s.runsSectionHeaderRow}>
                <Text style={s.todayRunsTitle}>
                  {runTimeframe === 'today'
                    ? "Today's Deliveries"
                    : runTimeframe === 'week' || runTimeframe === '7days'
                    ? "Weekly Runs"
                    : "Monthly Runs"}
                </Text>
                <Text style={s.periodCashTxt}>
                  ₹{(runTimeframe === 'today'
                    ? effectiveTodayCash
                    : runTimeframe === 'week' || runTimeframe === '7days'
                    ? weeklyCashFromOrders
                    : monthlyCashFromOrders
                  ).toLocaleString('en-IN')} Total
                </Text>
              </View>

              {filteredCompletedOrders.length === 0 ? (
                <View style={s.noRunsBox}>
                  <Text style={s.noRunsTxt}>
                    No runs completed {runTimeframe === 'today' ? 'today' : runTimeframe === 'week' || runTimeframe === '7days' ? 'this week' : 'this month'}.
                  </Text>
                </View>
              ) : (
                <View style={s.runsList}>
                  {filteredCompletedOrders.map(order => (
                    <View key={order.id} style={s.runItemRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.runOrderNo}>{order.orderNo}</Text>
                        <Text style={s.runCustomer} numberOfLines={1}>
                          {order.customerName}{' '}
                          {order.addressSnapshot?.locality ? `• ${order.addressSnapshot.locality}` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={s.runTotal}>₹{order.total}</Text>
                        <Text style={s.runCod}>{order.paymentMethod === 'upi_qr' ? 'UPI QR recorded' : 'Cash collected'}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        </BottomSheet>

        {/* New Assignment Modal Banner (sync row 5) */}
        {newAssignmentAlert && (
          <Modal
            transparent
            animationType="fade"
            statusBarTranslucent   // Android: render over status bar correctly
            onRequestClose={() => setNewAssignmentAlert(null)}
          >
            <View style={s.alertOverlay}>
              <View style={s.alertCard}>
                <View style={s.alertBell}>
                  <Ionicons name="notifications" size={32} color={Colors.brand700} />
                </View>
                <Text style={s.alertTitle}>New Delivery Assigned!</Text>
                <Text style={s.alertOrderNo}>{newAssignmentAlert.orderNo}</Text>
                <Text style={s.alertCustomer} numberOfLines={2}>
                  {newAssignmentAlert.customerName}
                </Text>
                <Text style={s.alertLocality}>
                  {newAssignmentAlert.addressSnapshot?.locality || 'Chennai'}
                </Text>
                <Text style={s.alertTotal}>
                  Collect ₹{newAssignmentAlert.total} (COD)
                </Text>

                <TouchableOpacity
                  style={s.alertAcceptBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Open new delivery run ${newAssignmentAlert.orderNo} for ${newAssignmentAlert.customerName}`}
                  onPress={() => {
                    const id = newAssignmentAlert.id;
                    setNewAssignmentAlert(null);
                    router.push(`/agent/delivery/${id}`);
                  }}
                >
                  <Text style={s.alertAcceptTxt}>Open Delivery Run</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={s.alertDismissBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss new delivery assignment"
                  onPress={() => setNewAssignmentAlert(null)}
                >
                  <Text style={s.alertDismissTxt}>Dismiss</Text>
                </TouchableOpacity>
              </View>
            </View>
          </Modal>
        )}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  header: {
    backgroundColor: Colors.brand900,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  headerLeft: {
    flex: 1,
    minWidth: 0,
  },
  greeting: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.heavy,
    color: Colors.white,
  },
  headerSubtitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.onBrandSoft,
    marginTop: Spacing.xxs,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 0,
  },
  earningsHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white + '1F', // 12% white on brand900
    paddingHorizontal: Spacing.md,
    minHeight: TouchTarget,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
  },
  earningsHeaderTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  logoutBtn: {
    width: TouchTarget,
    height: TouchTarget,
    borderRadius: Radius.chip,
    backgroundColor: Colors.white + '1F', // 12% white on brand900
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Status Banner
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    gap: Spacing.md,
    borderBottomWidth: 2,
  },
  statusBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
    minWidth: 0,
  },
  statusPulseDot: {
    width: 12,
    height: 12,
    borderRadius: Radius.chip,
  },
  statusBannerTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  statusBannerSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  toggleBtn: {
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.chip,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  toggleBtnOnline: {
    backgroundColor: Colors.dangerSoft,
    borderColor: Colors.dangerLine,
  },
  toggleBtnOffline: {
    backgroundColor: Colors.brand700,
    borderColor: Colors.brand700,
  },
  toggleBtnTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
    letterSpacing: 0.3,
  },
  toggleBtnTxtOnline: {
    color: Colors.dangerDark,
  },

  // Drag Slider for Online/Offline
  sliderContainer: {
    width: 200,
    height: 44,
    borderRadius: Radius.chip,
    overflow: 'hidden',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
    justifyContent: 'center',
    flexShrink: 0,
  },
  sliderBg: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: 0.15,
  },
  sliderHandle: {
    width: 40,
    height: 40,
    borderRadius: Radius.chip,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    opacity: 0.9,
  },

  // Tabs
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: Spacing.xs,
    gap: Spacing.xs,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: Colors.brand700,
  },
  tabText: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textAlign: 'center',
  },
  tabTextActive: {
    color: Colors.brand900,
    fontFamily: Fonts.bold,
  },
  tabBadge: {
    backgroundColor: Colors.inkMuted,
    borderRadius: Radius.chip,
    minWidth: 20,
    alignItems: 'center',
    paddingHorizontal: Spacing.xs + Spacing.xxs,
    paddingVertical: Spacing.xxs,
  },
  tabBadgeActive: {
    backgroundColor: Colors.brand700,
  },
  tabBadgeTxt: {
    ...Type.badge,
    color: Colors.white,
  },

  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxl * 2,
  },

  // Order Card
  orderCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
    gap: Spacing.md,
  },
  orderCardReady: {
    borderColor: Colors.success,
    borderWidth: 1.5,
  },
  orderCardOut: {
    borderColor: Colors.brand500,
    borderWidth: 1.5,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  cardTopLeft: {
    flex: 1,
    minWidth: 0,
  },
  cardTopRight: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  orderNoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  orderNo: {
    flexShrink: 1,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  recoveryTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.infoSoft,
    borderColor: Colors.infoLine,
    borderWidth: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  recoveryTagTxt: {
    ...Type.badge,
    color: Colors.infoDark,
  },
  orderTime: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  readyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.success,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  readyPillTxt: {
    ...Type.badge,
    color: Colors.white,
  },
  packingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  packingPillRecovery: {
    backgroundColor: Colors.infoSoft,
    borderColor: Colors.infoLine,
    borderWidth: 1,
  },
  packingPillTxt: {
    ...Type.badge,
    color: Colors.inkSoft,
  },

  // Customer box
  customerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bg,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  customerBoxRecovery: {
    backgroundColor: Colors.infoSoft,
    borderColor: Colors.infoLine,
  },
  customerInfo: {
    flex: 1,
    minWidth: 0,
  },
  customerName: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  customerPhone: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  localityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  localityText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
    flex: 1,
    minWidth: 0,
  },
  callBtn: {
    width: 48,
    height: 48,
    borderRadius: Radius.chip,
    backgroundColor: Colors.success,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },

  // Order meta
  orderMeta: {
    gap: Spacing.xs,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  infoText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    flex: 1,
    minWidth: 0,
  },

  // Footer
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  cardFooterLeft: {
    flexShrink: 1,
    minWidth: 0,
  },
  codLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  codAmount: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  codRecoveryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  codAmountRecovery: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    lineHeight: 20,
    fontFamily: Fonts.bold,
    color: Colors.infoDark,
  },
  footerBtnGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginLeft: 'auto',
  },
  mapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
    borderWidth: 1.5,
    borderColor: Colors.brandLine,
    backgroundColor: Colors.card,
    gap: Spacing.xs,
  },
  mapBtnRecovery: {
    borderColor: Colors.infoLine,
    backgroundColor: Colors.infoSoft,
  },
  mapBtnTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.brand700,
    minHeight: 48,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.button,
    gap: Spacing.sm,
  },
  actionBtnTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  historyBtn: {
    flex: 1,
    height: TouchTarget,
    paddingHorizontal: Spacing.sm,
  },
  historyBtnTxt: {
    fontSize: FontSize.sm,
  },
  loadOlderBtn: {
    height: TouchTarget,
    marginHorizontal: Spacing.lg,
    marginVertical: Spacing.sm,
  },

  // Bottom Sheet
  sheetScroll: {
    flex: 1,
  },
  sheetContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl * 2,
    gap: Spacing.lg,
  },
  cashHeroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.successSoft,
    padding: Spacing.lg,
    borderRadius: Radius.card,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.successLine,
  },
  cashHeroLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.successDark,
  },
  cashHeroAmount: {
    fontSize: FontSize.xxl,
    lineHeight: 38,
    fontFamily: Fonts.heavy,
    color: Colors.successDark,
    marginTop: Spacing.xxs,
  },
  cashHeroSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  timeframeRow: {
    flexDirection: 'row',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    backgroundColor: Colors.bg,
  },
  timeframeChip: {
    flex: 1,
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radius.chip,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeframeChipActive: {
    backgroundColor: Colors.brand700,
    borderColor: Colors.brand700,
  },
  timeframeChipTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textAlign: 'center',
  },
  timeframeChipTxtActive: {
    color: Colors.white,
    fontFamily: Fonts.bold,
  },
  perfGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  perfBox: {
    flex: 1,
    minHeight: 64,
    backgroundColor: Colors.card,
    borderRadius: Radius.md,
    padding: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.line,
  },
  perfBoxActive: {
    backgroundColor: Colors.brandSoft,
    borderColor: Colors.brand700,
  },
  perfLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  perfLabelActive: {
    color: Colors.brand700,
    fontFamily: Fonts.bold,
  },
  perfVal: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    marginTop: Spacing.xxs,
  },
  perfValActive: {
    color: Colors.brand700,
  },
  todayRunsSection: {
    gap: Spacing.sm,
  },
  runsSectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  todayRunsTitle: {
    flexShrink: 1,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  periodCashTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.successDark,
  },
  noRunsBox: {
    paddingVertical: Spacing.lg,
    alignItems: 'center',
  },
  noRunsTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
  },
  runsList: {
    gap: Spacing.sm,
  },
  runItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.card,
    padding: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  runOrderNo: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  runCustomer: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  runTotal: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  runCod: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.successDark,
  },

  // New assignment alert modal
  alertOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  alertCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.sheet,
    padding: Spacing.xl,
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    ...Shadow.elevated,
  },
  alertBell: {
    width: 64,
    height: 64,
    borderRadius: Radius.chip,
    backgroundColor: Colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  alertTitle: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    textAlign: 'center',
  },
  alertOrderNo: {
    fontSize: FontSize.xl,
    lineHeight: 32,
    fontFamily: Fonts.heavy,
    color: Colors.brand700,
    marginTop: Spacing.xs,
  },
  alertCustomer: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  alertLocality: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
  },
  alertTotal: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.warningDark,
    marginVertical: Spacing.lg,
    textAlign: 'center',
  },
  alertAcceptBtn: {
    backgroundColor: Colors.brand700,
    borderRadius: Radius.button,
    minHeight: 56,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  alertAcceptTxt: {
    color: Colors.white,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
  },
  alertDismissBtn: {
    minHeight: TouchTarget,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertDismissTxt: {
    color: Colors.inkSoft,
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
  },

  // Recovery card specific styles
  orderCardRecovery: {
    borderColor: Colors.infoLine,
    borderWidth: 1.5,
    backgroundColor: Colors.card,
  },
  recoveryBannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.infoSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.infoLine,
  },
  recoveryCanIcon: {
    width: 36,
    height: 36,
    borderRadius: Radius.chip,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recoveryBannerTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.infoDark,
  },
  recoveryBannerSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.infoDark,
    marginTop: Spacing.xxs,
  },

  // Sub-filter tabs inside assigned tab
  subfilterBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  subfilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.chip,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  subfilterChipActive: {
    backgroundColor: Colors.brand700,
    borderColor: Colors.brand700,
  },
  subfilterTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  subfilterTxtActive: {
    color: Colors.white,
    fontFamily: Fonts.bold,
  },
  subfilterRecoveryChip: {
    borderColor: Colors.infoLine,
    backgroundColor: Colors.infoSoft,
  },
  subfilterRecoveryChipActive: {
    backgroundColor: Colors.infoDark,
    borderColor: Colors.infoDark,
  },

  // Section Headers for Assigned tab
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.bg,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xxs,
    marginTop: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  recoverySectionHeaderRow: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.infoLine,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  sectionHeaderTitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  sectionHeaderSubtitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
});
