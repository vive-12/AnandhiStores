// app/admin/alerts.tsx — Admin Operations Dashboard & Order Management
import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  Linking,
  Platform,
  RefreshControl,
  Modal,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import RNBottomSheet from '@gorhom/bottom-sheet';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Colors, Spacing, Radius, FontSize, Shadow, StatusColors, Fonts, TouchTarget, Motion } from '../../theme';
import { useSession } from '../../hooks/useSession';
import { useAdminOrders, useRecoveryOrders } from '../../hooks/useOrders';
import { useAgents } from '../../hooks/useAgents';
import { useItems } from '../../hooks/useItems';
import { useCustomers } from '../../hooks/useCustomers';
import { useSettings } from '../../hooks/useSettings';
import AdminSettingsScreen from './settings';
import { useStats } from '../../hooks/useStats';
import { getISTDateKey } from '../../services/stats';
import { assignAgent, transitionOrder, createOrder } from '../../services/orders';
import { logout } from '../../services/auth';
import { openMapChoice } from '../../utils/openMap';
import {
  ScreenHeader,
  Card,
  StatusPill,
  Button,
  BottomSheet,
  QtyStepper,
  EmptyState,
  ErrorState,
  CardSkeleton,
  NotificationBell,
  useToast,
} from '../../components/ui';
import type { Order, OrderStatus, User, OrderItem, AddressSnapshot, OrderSlot } from '../../types';

type SegmentFilter = 'all' | 'unassigned' | 'active' | 'delivered' | 'cancelled';

export default function AdminAlerts() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { uid, name: adminName, phone: adminPhone, clearSession } = useSession();
  const { showToast } = useToast();

  const handleLogout = useCallback(() => {
    Alert.alert(
      'Admin Log Out',
      'Are you sure you want to sign out of the Admin panel?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Log Out',
          style: 'destructive',
          onPress: async () => {
            try {
              router.replace('/auth/login');
              await logout();
              clearSession();
            } catch (err) {
              console.error('Logout error:', err);
            }
          },
        },
      ],
    );
  }, [clearSession, router]);

  // Data Hooks
  const { orders, loading: ordersLoading, error: ordersError, refresh: refreshOrders, loadMore, historyLimit } = useAdminOrders();
  const { orders: recoveryOrders } = useRecoveryOrders();
  const { agents } = useAgents();
  const { items } = useItems();
  const { customers } = useCustomers();
  const { settings } = useSettings();
  const { computeMetrics } = useStats(32);
  const dailyMetrics = computeMetrics('today');
  const retailOrders = useMemo(() => orders.filter(order => order.type !== 'recovery'), [orders]);
  const activeRecoveryCount = useMemo(() => {
    return recoveryOrders.filter(o => o.type === 'recovery' && o.status !== 'delivered' && o.status !== 'cancelled').length;
  }, [recoveryOrders]);

  // Local UI State
  const [segment, setSegment] = useState<SegmentFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [adminMenuVisible, setAdminMenuVisible] = useState(false);
  const [settingsVisible, setSettingsVisible] = useState(false);

  // Selected Order for Action Sheets
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [assigningAgentId, setAssigningAgentId] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Cancellation Modal State
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  // Manual Order Sheet State
  const [manualOrderVisible, setManualOrderVisible] = useState(false);
  const [manualCustomerMode, setManualCustomerMode] = useState<'existing' | 'walkin'>('existing');
  const [manualCustomerSearch, setManualCustomerSearch] = useState('');
  const [manualSelectedCustomer, setManualSelectedCustomer] = useState<User | null>(null);
  const [manualWalkinName, setManualWalkinName] = useState('');
  const [manualWalkinPhone, setManualWalkinPhone] = useState('');
  const [manualWalkinDoor, setManualWalkinDoor] = useState('');
  const [manualWalkinStreet, setManualWalkinStreet] = useState('');
  const [manualWalkinLocality, setManualWalkinLocality] = useState('');
  const [manualCart, setManualCart] = useState<Record<string, number>>({});
  const [manualDeliveryFee, setManualDeliveryFee] = useState('20');
  const [manualSlot, setManualSlot] = useState('5 min');
  const [manualNotes, setManualNotes] = useState('');
  const [manualAgentId, setManualAgentId] = useState<string | null>(null);
  const [manualPlacing, setManualPlacing] = useState(false);
  const [manualItemSearch, setManualItemSearch] = useState('');

  // BottomSheet Refs
  const assignSheetRef = useRef<RNBottomSheet>(null);
  const detailSheetRef = useRef<RNBottomSheet>(null);

  // Agent active orders count calculation
  const agentActiveOrdersMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of agents) map[a.id] = 0;
    for (const o of orders) {
      if (o.agentId && (o.type !== 'recovery' || o.status === 'out_for_delivery') && (o.status === 'placed' || o.status === 'packed' || o.status === 'out_for_delivery')) {
        map[o.agentId] = (map[o.agentId] || 0) + 1;
      }
    }
    return map;
  }, [agents, orders]);

  // Online agents sorted: free first, then busy
  const sortedAgents = useMemo(() => {
    return [...agents].sort((a, b) => {
      if (a.isOnline && !b.isOnline) return -1;
      if (!a.isOnline && b.isOnline) return 1;
      const aCount = agentActiveOrdersMap[a.id] || 0;
      const bCount = agentActiveOrdersMap[b.id] || 0;
      return aCount - bCount;
    });
  }, [agents, agentActiveOrdersMap]);

  // Store & Order Stats
  const stats = useMemo(() => {
    const active = retailOrders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled');
    const today = getISTDateKey(new Date());
    const deliveredToday = retailOrders.filter(o => {
      if (o.status !== 'delivered' || !o.deliveredAt) return false;
      try {
        const timeMs = o.deliveredAt.toMillis ? o.deliveredAt.toMillis() : new Date(o.deliveredAt as any).getTime();
        return getISTDateKey(new Date(timeMs)) === today;
      } catch (_) {
        return false;
      }
    }).length;

    const freeAgents = agents.filter(a => a.isOnline && (agentActiveOrdersMap[a.id] || 0) === 0).length;

    return {
      total: retailOrders.length,
      active: active.length,
      deliveredToday: dailyMetrics.deliveredCount,
      freeAgents,
    };
  }, [retailOrders, agents, agentActiveOrdersMap, dailyMetrics.deliveredCount]);

  // Unassigned placed orders
  const unassignedOrders = useMemo(() => {
    return retailOrders.filter(o => o.status === 'placed' && !o.agentId);
  }, [retailOrders]);

  // Filtered orders list
  const filteredOrders = useMemo(() => {
    return retailOrders.filter(order => {
      // Segment filter
      if (segment === 'unassigned' && (order.status !== 'placed' || order.agentId)) return false;
      if (segment === 'active' && (order.status === 'delivered' || order.status === 'cancelled')) return false;
      if (segment === 'delivered' && order.status !== 'delivered') return false;
      if (segment === 'cancelled' && order.status !== 'cancelled') return false;

      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchesNo = order.orderNo?.toLowerCase().includes(query) || order.id.toLowerCase().includes(query);
        const matchesName = order.customerName?.toLowerCase().includes(query);
        const matchesPhone = order.customerPhone?.toLowerCase().includes(query);
        return matchesNo || matchesName || matchesPhone;
      }

      return true;
    });
  }, [retailOrders, segment, searchQuery]);

  const onRefresh = useCallback(() => refreshOrders(), [refreshOrders]);

  // Format timestamp helper
  const formatTimeAgo = (order: Order) => {
    try {
      const timeMs = order.createdAt?.toMillis ? order.createdAt.toMillis() : Date.now();
      const mins = Math.floor((Date.now() - timeMs) / 60000);
      if (mins < 1) return 'Just now';
      if (mins < 60) return `${mins}m ago`;
      const hrs = Math.floor(mins / 60);
      if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
      return `${Math.floor(hrs / 24)}d ago`;
    } catch (_) {
      return 'Recently';
    }
  };

  // Open Assign Agent Sheet
  const handleOpenAssign = (order: Order) => {
    setSelectedOrder(order);
    setAssigningAgentId(order.agentId || null);
    assignSheetRef.current?.expand();
  };

  // Open Order Detail Sheet
  const handleOpenDetail = (order: Order) => {
    setSelectedOrder(order);
    detailSheetRef.current?.expand();
  };

  // Assign agent action
  const handleConfirmAssign = async (markPacked: boolean) => {
    if (!selectedOrder || !assigningAgentId) {
      showToast('Select an agent first', 'info');
      return;
    }

    const agent = agents.find(a => a.id === assigningAgentId);
    if (!agent) {
      showToast('Agent not found', 'error');
      return;
    }

    setActionLoading(true);
    try {
      const agentFee = settings?.agentFeePerDelivery ?? 30;

      await assignAgent({
        orderId: selectedOrder.id,
        order: selectedOrder,
        agent: {
          uid: agent.id,
          name: agent.name,
          phone: agent.phone,
        },
        agentFee,
        customerId: selectedOrder.customerId,
        adminUid: uid || 'admin',
        oldAgentUid: selectedOrder.agentId,
      });

      if (markPacked && selectedOrder.status === 'placed') {
        await transitionOrder({
          orderId: selectedOrder.id,
          order: selectedOrder,
          toStatus: 'packed',
          actor: {
            uid: uid || 'admin',
            role: 'admin',
            name: adminName || 'Admin',
          },
        });
      }

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        markPacked
          ? `Assigned to ${agent.name} and marked Ready for Pickup!`
          : `Assigned to ${agent.name}`,
        'success',
      );
      assignSheetRef.current?.close();
      setSelectedOrder(null);
    } catch (err: any) {
      console.error('Assign agent error:', err);
      const isMissing =
        err?.message?.includes('No document to update') ||
        err?.message?.includes('not found') ||
        err?.code === 'not-found';

      if (isMissing) {
        showToast('This order has been completed or removed.', 'info');
        assignSheetRef.current?.close();
        setSelectedOrder(null);
      } else {
        showToast(err.message || 'Could not assign agent.', 'error');
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Mark order packed
  const handleMarkPacked = async (order: Order) => {
    if (order.status !== 'placed') return;

    Alert.alert(
      'Mark Ready for Pickup',
      `Mark order #${order.orderNo} as ready for pickup? The customer will be notified.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Mark Ready',
          style: 'default',
          onPress: async () => {
            setActionLoading(true);
            try {
              await transitionOrder({
                orderId: order.id,
                order,
                toStatus: 'packed',
                actor: {
                  uid: uid || 'admin',
                  role: 'admin',
                  name: adminName || 'Admin',
                },
              });

              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              showToast(`Order #${order.orderNo} marked Ready for Pickup.`, 'success');
            } catch (err: any) {
              console.error('Mark packed error:', err);
              showToast(err.message || 'Could not mark order packed.', 'error');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ],
    );
  };

  // Open Cancel Dialog
  const handlePromptCancel = (order: Order) => {
    setSelectedOrder(order);
    setCancelReason('');
    setCancelModalVisible(true);
  };

  // Confirm Order Cancellation
  const handleConfirmCancel = async () => {
    if (!selectedOrder) return;
    const reason = cancelReason.trim();
    if (!reason) {
      Alert.alert('Reason Required', 'Please provide a reason for cancelling this order.');
      return;
    }

    setActionLoading(true);
    try {
      await transitionOrder({
        orderId: selectedOrder.id,
        order: selectedOrder,
        toStatus: 'cancelled',
        actor: {
          uid: uid || 'admin',
          role: 'admin',
          name: adminName || 'Admin',
        },
        cancelReason: reason,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      showToast(`Order #${selectedOrder.orderNo} cancelled`, 'info');
      setCancelModalVisible(false);
      detailSheetRef.current?.close();
    } catch (err: any) {
      console.error('Cancel order error:', err);
      showToast(err.message || 'Could not cancel order.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Manual Order Creation (P15)
  const handleCreateManualOrder = async () => {
    const cartKeys = Object.keys(manualCart).filter(k => (manualCart[k] || 0) > 0);
    if (cartKeys.length === 0) {
      Alert.alert('Items Required', 'Please add at least one item to this order.');
      return;
    }

    let customerName = '';
    let customerPhone = '';
    let customerId = 'walkin-customer';
    let addressSnapshot: AddressSnapshot;

    if (manualCustomerMode === 'existing') {
      if (!manualSelectedCustomer) {
        Alert.alert('Customer Required', 'Please search and select a customer.');
        return;
      }
      customerName = manualSelectedCustomer.name;
      customerPhone = manualSelectedCustomer.phone;
      customerId = manualSelectedCustomer.id;
      addressSnapshot = {
        door: manualSelectedCustomer.address?.door || '',
        street: manualSelectedCustomer.address?.street || '',
        locality: manualSelectedCustomer.address?.locality || '',
        city: manualSelectedCustomer.address?.city || 'Chennai',
        landmark: manualSelectedCustomer.address?.landmark || '',
        lat: manualSelectedCustomer.address?.lat ?? null,
        lng: manualSelectedCustomer.address?.lng ?? null,
      };
    } else {
      if (!manualWalkinName.trim() || !manualWalkinPhone.trim() || !manualWalkinLocality.trim()) {
        Alert.alert('Missing Details', 'Please enter customer name, phone, and locality.');
        return;
      }
      customerName = manualWalkinName.trim();
      customerPhone = manualWalkinPhone.trim();
      addressSnapshot = {
        door: manualWalkinDoor.trim(),
        street: manualWalkinStreet.trim(),
        locality: manualWalkinLocality.trim(),
        city: 'Chennai',
        landmark: '',
        lat: null,
        lng: null,
      };
    }

    // Build Order Items
    const orderItems: OrderItem[] = [];
    let subtotal = 0;
    for (const itemId of cartKeys) {
      const item = items.find(i => i.id === itemId);
      if (item) {
        const qty = manualCart[itemId];
        const lineTotal = item.price * qty;
        subtotal += lineTotal;
        orderItems.push({
          itemId: item.id,
          name: item.name,
          unit: item.unit,
          price: item.price,
          qty,
          lineTotal,
        });
      }
    }

    const fee = parseFloat(manualDeliveryFee) || 0;
    const total = subtotal + fee;

    setManualPlacing(true);
    try {
      const isImmediate = (manualSlot || '').toLowerCase().includes('asap') || (manualSlot || '').toLowerCase().includes('5 min');
      const slot: OrderSlot = {
        type: isImmediate ? 'asap' : 'scheduled',
        label: manualSlot,
      };

      const newOrderId = await createOrder({
        actor: {
          uid: uid || 'admin',
          role: 'admin',
          name: adminName || 'Admin',
        },
        items: orderItems,
        addressSnapshot,
        customerName,
        customerPhone,
        customerId,
        subtotal,
        deliveryFee: fee,
        total,
        slot,
        notes: manualNotes.trim(),
        source: 'admin_manual',
        adminUid: uid || 'admin',
      });

      // If an agent was pre-selected, assign immediately
      if (manualAgentId) {
        const ag = agents.find(a => a.id === manualAgentId);
        if (ag) {
          const fakeOrder = {
            id: newOrderId,
            orderNo: 'AS-NEW',
            customerId,
            customerName,
            customerPhone,
            addressSnapshot,
            items: orderItems,
            subtotal,
            deliveryFee: fee,
            total,
            paymentMethod: 'COD' as const,
            slot,
            notes: manualNotes.trim(),
            status: 'placed' as const,
            agentId: null,
            agentName: null,
            agentPhone: null,
            agentFee: null,
            source: 'admin_manual' as const,
            cancelReason: null,
            cancelledBy: null,
            statusHistory: [],
            createdAt: {} as any,
            updatedAt: {} as any,
            packedAt: null,
            pickedUpAt: null,
            deliveredAt: null,
            cancelledAt: null,
          };
          await assignAgent({
            orderId: newOrderId,
            order: fakeOrder,
            agent: { uid: ag.id, name: ag.name, phone: ag.phone },
            agentFee: settings?.agentFeePerDelivery ?? 30,
            customerId,
            adminUid: uid || 'admin',
            oldAgentUid: null,
          });
        }
      }

      showToast('Manual order created successfully.', 'success');
      setManualOrderVisible(false);
      setManualCart({});
      setManualSelectedCustomer(null);
      setManualWalkinName('');
      setManualWalkinPhone('');
      setManualWalkinLocality('');
      setManualItemSearch('');
      setManualCustomerSearch('');
    } catch (err: any) {
      console.error('Manual order error:', err);
      showToast(err.message || 'Could not create order.', 'error');
    } finally {
      setManualPlacing(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* ─── Top Admin Header (supports Notch & Dynamic Island) ──────────── */}
      <View style={[styles.topHeader, { paddingTop: insets.top + Spacing.xs }]}>
        <TouchableOpacity
          style={styles.storeHeaderLeft}
          onPress={() => setAdminMenuVisible(true)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Anandhi Stores Options & Log Out"
        >
          <View style={styles.storeTitleRow}>
            <Text style={styles.adminTitle}>Anandhi Stores</Text>
            <Ionicons name="chevron-down" size={16} color={Colors.brand900} style={{ marginLeft: Spacing.xs }} />
          </View>
          <Text style={styles.adminSub}>Live Store Operations & Orders</Text>
        </TouchableOpacity>

        <View style={styles.bellWrap}>
          <NotificationBell color={Colors.brand900} size={22} />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.content,
          {
            paddingBottom: Math.max(insets.bottom, 16) + 120,
            paddingLeft: Math.max(insets.left, Spacing.lg),
            paddingRight: Math.max(insets.right, Spacing.lg),
          },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={ordersLoading}
            onRefresh={onRefresh}
            colors={[Colors.brand700]}
            tintColor={Colors.brand700}
          />
        }
      >
        {/* ─── Stats Grid (Tappable Filters) ──────────────────────────────── */}
        <View style={styles.statsGrid}>
          <TouchableOpacity
            style={[styles.statBox, segment === 'all' && styles.statBoxActive]}
            onPress={() => setSegment('all')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Filter all orders, total ${stats.total}`}
          >
            <Text style={[styles.statVal, { color: Colors.info }]}>{stats.total}</Text>
            <Text style={styles.statLabel}>Recent history + all active</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.statBox, segment === 'active' && styles.statBoxActive]}
            onPress={() => setSegment('active')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Filter active orders, total ${stats.active}`}
          >
            <Text style={[styles.statVal, { color: Colors.accent }]}>{stats.active}</Text>
            <Text style={styles.statLabel}>Active Orders</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.statBox, segment === 'delivered' && styles.statBoxActive]}
            onPress={() => setSegment('delivered')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Filter delivered orders, total ${stats.deliveredToday}`}
          >
            <Text style={[styles.statVal, { color: Colors.success }]}>{stats.deliveredToday}</Text>
            <Text style={styles.statLabel}>Today Delivered</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.statBox, segment === 'unassigned' && styles.statBoxActive]}
            onPress={() => setSegment('unassigned')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Filter unassigned orders, total ${unassignedOrders.length}`}
          >
            <Text style={[styles.statVal, { color: Colors.warning }]}>{unassignedOrders.length}</Text>
            <Text style={styles.statLabel}>Unassigned</Text>
          </TouchableOpacity>
        </View>

        {/* ─── Unassigned Orders Urgent Banner ────────────────────────────── */}
        {unassignedOrders.length > 0 && segment !== 'unassigned' && (
          <TouchableOpacity
            style={styles.urgentBanner}
            onPress={() => setSegment('unassigned')}
            activeOpacity={0.9}
          >
            <Ionicons name="alert-circle" size={28} color={Colors.warningDark} />
            <View style={styles.urgentTextWrap}>
              <Text style={styles.urgentTitle}>
                {unassignedOrders.length} Unassigned Order{unassignedOrders.length > 1 ? 's' : ''}
              </Text>
              <Text style={styles.urgentSub}>Tap to assign delivery agents immediately</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={Colors.warningDark} />
          </TouchableOpacity>
        )}

        {/* ─── Can Recovery Runs Quick Alert ─────────────────────────────────── */}
        {activeRecoveryCount > 0 && (
          <TouchableOpacity
            style={styles.cansQuickBanner}
            onPress={() => router.navigate('/admin/cans')}
            activeOpacity={0.88}
          >
            <View style={styles.cansQuickLeft}>
              <View style={styles.cansQuickIconBadge}>
                <Ionicons name="water" size={18} color={Colors.info} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cansQuickTitle}>
                  {activeRecoveryCount} Can Recovery Run{activeRecoveryCount > 1 ? 's' : ''} in Progress
                </Text>
                <Text style={styles.cansQuickSub}>
                  Empty water cans assigned to fleet for pickup • Tap to view tracking
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color={Colors.info} />
          </TouchableOpacity>
        )}

        {/* ─── Search Bar ─────────────────────────────────────────────────── */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color={Colors.inkSoft} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by Order #, Customer Name, Phone..."
            placeholderTextColor={Colors.inkSoft}
            value={searchQuery}
            onChangeText={setSearchQuery}
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 && Platform.OS !== 'ios' && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={Colors.inkMuted} style={styles.clearSearch} />
            </TouchableOpacity>
          )}
        </View>

        {/* ─── Filter Segments Pills ──────────────────────────────────────── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.segmentsRow}
        >
          {(['all', 'unassigned', 'active', 'delivered', 'cancelled'] as SegmentFilter[]).map(seg => (
            <TouchableOpacity
              key={seg}
              style={[styles.segChip, segment === seg && styles.segChipActive]}
              onPress={() => setSegment(seg)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityLabel={`Filter ${seg} orders`}
              accessibilityState={{ selected: segment === seg }}
            >
              <Text style={[styles.segChipText, segment === seg && styles.segChipTextActive]}>
                {seg.charAt(0).toUpperCase() + seg.slice(1)}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Button label="Load older completed history" variant="secondary" onPress={loadMore} />
        {/* ─── Loading Skeletons ───────────────────────────────────────────── */}
        {ordersLoading && (
          <View style={styles.skeletonsWrap}>
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </View>
        )}

        {!ordersLoading && ordersError && (
          <ErrorState message="Could not load orders." onRetry={refreshOrders} />
        )}

        {/* ─── Empty State ────────────────────────────────────────────────── */}
        {!ordersLoading && filteredOrders.length === 0 && (
          <EmptyState
            title="No orders found"
            subtitle={
              searchQuery
                ? `No orders matching "${searchQuery}".`
                : `There are currently no orders in the "${segment}" view.`
            }
            actionLabel="Reset Filter"
            onAction={() => {
              setSegment('all');
              setSearchQuery('');
            }}
          />
        )}

        {/* ─── Orders List ────────────────────────────────────────────────── */}
        {!ordersLoading && filteredOrders.length > 0 && (
          <View style={styles.ordersList}>
            {filteredOrders.map(order => {
              const isPlaced = order.status === 'placed';
              const isPacked = order.status === 'packed';
              const isDelivered = order.status === 'delivered';
              const isCancelled = order.status === 'cancelled';
              const isUnassigned = !order.agentId && !isDelivered && !isCancelled;

              return (
                <View
                  key={order.id}
                  style={[
                    styles.orderCard,
                    isUnassigned && styles.orderCardUnassigned,
                  ]}
                >
                  {/* Card Header: Order No, Elapsed Time, Status */}
                  <View style={styles.cardHeader}>
                    <View>
                      <View style={styles.orderNoRow}>
                        <Text style={styles.orderNo}>Order #{order.orderNo}</Text>
                        {order.source === 'admin_manual' && (
                          <View style={styles.manualBadge}>
                            <Text style={styles.manualBadgeText}>Manual</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.elapsedTime}>{formatTimeAgo(order)}</Text>
                    </View>

                    <StatusPill status={order.status} />
                  </View>

                  <View style={styles.divider} />

                  {/* Customer Info & Quick Phone Call */}
                  <View style={styles.customerRow}>
                    <View style={styles.customerLeft}>
                      <Text style={styles.customerName}>{order.customerName}</Text>
                      <Text style={styles.customerPhone}>+91 {order.customerPhone}</Text>
                    </View>

                    {order.customerPhone ? (
                      <TouchableOpacity
                        style={styles.callBtn}
                        onPress={() => Linking.openURL(`tel:${order.customerPhone}`)}
                        accessibilityRole="button"
                        accessibilityLabel={`Call customer ${order.customerName}`}
                      >
                        <View style={styles.iconRow}>
                          <Ionicons name="call" size={14} color={Colors.brand700} />
                          <Text style={styles.callBtnText}>Call</Text>
                        </View>
                      </TouchableOpacity>
                    ) : null}
                  </View>

                  {/* Address Snapshot with Maps Launcher */}
                  <View style={styles.addressRow}>
                    <Ionicons name="location-outline" size={15} color={Colors.inkSoft} style={styles.addressIcon} />
                    <Text style={styles.addressText} numberOfLines={2}>
                      {[
                        order.addressSnapshot?.door,
                        order.addressSnapshot?.street,
                        order.addressSnapshot?.locality,
                      ]
                        .filter(Boolean)
                        .join(', ') || 'Address not specified'}
                    </Text>

                    <TouchableOpacity
                      style={styles.mapBtn}
                      onPress={() =>
                        openMapChoice(
                          order.addressSnapshot?.lat,
                          order.addressSnapshot?.lng,
                          order.customerName,
                        )
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Open maps for delivery to ${order.customerName}`}
                    >
                      <Text style={styles.mapBtnText}>Maps ↗</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Items Summary & Total COD */}
                  <View style={styles.itemsSummaryBox}>
                    <Text style={styles.itemsSummaryText} numberOfLines={1}>
                      {order.items?.map(i => `${i.qty}× ${i.name}`).join(', ') || 'Items'}
                    </Text>
                    <Text style={styles.totalAmount}>₹{order.total} ({order.paymentMethod === 'upi_qr' ? 'UPI QR' : 'Cash'})</Text>
                  </View>

                  {/* Water Can Exchange Badge if applicable */}
                  {(() => {
                    const cansDelivered = (order.items || [])
                      .filter(i => i.name.toLowerCase().includes('can') || (i.unit && i.unit.toLowerCase().includes('can')))
                      .reduce((sum, i) => sum + i.qty, 0);

                    if (cansDelivered <= 0) return null;

                    const emptyReturned = order.emptyCansCollected ?? 0;
                    const unreturned = Math.max(0, cansDelivered - emptyReturned);

                    return (
                      <View style={styles.canBadgeRow}>
                        <Ionicons name="water" size={13} color={Colors.info} />
                        <Text style={styles.canBadgeTxt}>
                          {order.status === 'delivered'
                            ? `${cansDelivered} Cans Delivered • ${emptyReturned} Returned${
                                unreturned > 0 ? ` • ${unreturned} Can Unreturned (Recovery Assigned)` : ' • All Returned'
                              }`
                            : `${cansDelivered} Water Can${cansDelivered > 1 ? 's' : ''} to Deliver`}
                        </Text>
                      </View>
                    );
                  })()}

                  {/* Delivery Partner Box */}
                  <View style={styles.agentBox}>
                    <View style={styles.agentBoxLeft}>
                      <Ionicons
                        name={order.agentName ? 'bicycle' : 'hourglass-outline'}
                        size={22}
                        color={order.agentName ? Colors.brand700 : Colors.warningDark}
                      />
                      <View>
                        <Text style={styles.agentLabel}>
                          {order.agentName ? 'Assigned Partner' : 'Partner Status'}
                        </Text>
                        <Text style={styles.agentName}>
                          {order.agentName ? `${order.agentName}` : 'Unassigned'}
                        </Text>
                      </View>
                    </View>

                    {order.agentPhone && (
                      <TouchableOpacity
                        style={styles.agentCallBtn}
                        onPress={() => Linking.openURL(`tel:${order.agentPhone}`)}
                        accessibilityRole="button"
                        accessibilityLabel={`Call delivery agent ${order.agentName}`}
                      >
                        <Ionicons name="call" size={18} color={Colors.brand700} />
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Operational Action Buttons */}
                  <View style={styles.actionsGrid}>
                    {/* Assign or Reassign */}
                    {!isDelivered && !isCancelled && (
                      <TouchableOpacity
                        style={[
                          styles.actionBtn,
                          isUnassigned ? styles.actionBtnAssignUrgent : styles.actionBtnSecondary,
                        ]}
                        onPress={() => handleOpenAssign(order)}
                        accessibilityRole="button"
                        accessibilityLabel={`${order.agentId ? 'Reassign' : 'Assign'} delivery agent for order ${order.orderNo}`}
                      >
                        <Text
                          style={
                            isUnassigned ? styles.actionBtnTextUrgent : styles.actionBtnTextSecondary
                          }
                        >
                          {order.agentId ? 'Reassign Agent' : 'Assign Agent'}
                        </Text>
                      </TouchableOpacity>
                    )}

                    {/* Mark Packed */}
                    {isPlaced && (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.actionBtnPacked]}
                        onPress={() => handleMarkPacked(order)}
                        accessibilityRole="button"
                        accessibilityLabel={`Mark order ${order.orderNo} ready for pickup`}
                      >
                        <View style={styles.iconRow}>
                          <Ionicons name="cube-outline" size={15} color={Colors.accentDark} />
                          <Text style={styles.actionBtnTextPacked}>Ready for Pickup</Text>
                        </View>
                      </TouchableOpacity>
                    )}

                    {/* Cancel Order */}
                    {!isDelivered && !isCancelled && (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.actionBtnCancel]}
                        onPress={() => handlePromptCancel(order)}
                        accessibilityRole="button"
                        accessibilityLabel={`Cancel order ${order.orderNo}`}
                      >
                        <View style={styles.iconRow}>
                          <Ionicons name="close-circle-outline" size={15} color={Colors.danger} />
                          <Text style={styles.actionBtnTextCancel}>Cancel</Text>
                        </View>
                      </TouchableOpacity>
                    )}

                    {/* Order Details */}
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnDetails]}
                      onPress={() => handleOpenDetail(order)}
                      accessibilityRole="button"
                      accessibilityLabel={`View details for order ${order.orderNo}`}
                    >
                      <Text style={styles.actionBtnTextDetails}>Details ℹ️</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* ─── Assign Agent BottomSheet ─────────────────────────────────────── */}
      <BottomSheet
        ref={assignSheetRef}
        title={selectedOrder?.agentId ? 'Reassign Delivery Agent' : 'Assign Delivery Agent'}
        snapPoints={['55%', '85%']}
        onClose={() => {
          assignSheetRef.current?.close();
          setSelectedOrder(null);
        }}
      >
        <View style={styles.sheetContent}>
          {selectedOrder && (
            <View style={styles.sheetOrderSummary}>
              <Text style={styles.sheetOrderNo}>
                Order #{selectedOrder.orderNo} • ₹{selectedOrder.total}
              </Text>
              <Text style={styles.sheetCustomer}>
                {selectedOrder.customerName} ({selectedOrder.addressSnapshot?.locality || 'Chennai'})
              </Text>
            </View>
          )}

          <Text style={styles.sheetSubtitle}>Choose an approved online partner. Waiting can collections are listed separately.</Text>

          {/* Agents List */}
          <ScrollView style={styles.sheetAgentList}>
            {sortedAgents.map(ag => {
              const activeCount = agentActiveOrdersMap[ag.id] || 0;
              const isSelected = assigningAgentId === ag.id;
              const isOnline = ag.isOnline;

              return (
                <TouchableOpacity
                  key={ag.id}
                  style={[
                    styles.agentSelectRow,
                    isSelected && styles.agentSelectRowActive,
                    !isOnline && styles.agentSelectRowOffline,
                  ]}
                  disabled={!isOnline}
                  onPress={() => setAssigningAgentId(ag.id)}
                  accessibilityRole="radio"
                  accessibilityLabel={`${ag.name}, ${ag.phone}${isOnline ? activeCount === 0 ? ', free' : `, ${activeCount} active` : ', offline'}`}
                  accessibilityState={{ selected: isSelected, disabled: !isOnline }}
                >
                  <View style={styles.agentSelectLeft}>
                    <View style={[styles.agentSelectAvatar, { backgroundColor: isOnline ? Colors.success : Colors.inkMuted }]} />
                    <View>
                      <Text style={styles.agentSelectName}>{ag.name}</Text>
                      <Text style={styles.agentSelectPhone}>+91 {ag.phone}</Text>
                    </View>
                  </View>

                  <View style={styles.agentSelectRight}>
                    {isOnline ? (
                      activeCount === 0 ? (
                        <View style={styles.freeBadge}>
                          <Text style={styles.freeBadgeText}>FREE</Text>
                        </View>
                      ) : (
                        <Text style={styles.activeOrdersBadge}>{activeCount} active</Text>
                      )
                    ) : (
                      <Text style={styles.offlineText}>Offline</Text>
                    )}
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Action Buttons */}
          <View style={styles.sheetButtonsWrap}>
            <Button
              label={actionLoading ? 'Assigning...' : 'Assign Agent'}
              variant="secondary"
              disabled={actionLoading || !assigningAgentId}
              onPress={() => handleConfirmAssign(false)}
            />

            {selectedOrder?.status === 'placed' && (
              <Button
                label={actionLoading ? 'Saving...' : 'Assign & Mark Ready'}
                variant="primary"
                disabled={actionLoading || !assigningAgentId}
                onPress={() => handleConfirmAssign(true)}
              />
            )}

            <Button
              label="Close"
              variant="ghost"
              disabled={actionLoading}
              onPress={() => {
                assignSheetRef.current?.close();
                setSelectedOrder(null);
              }}
            />
          </View>
        </View>
      </BottomSheet>

      {/* ─── Order Detail BottomSheet ──────────────────────────────────────── */}
      <BottomSheet
        ref={detailSheetRef}
        title="Order Details"
        snapPoints={['65%', '90%']}
        onClose={() => {
          detailSheetRef.current?.close();
          setSelectedOrder(null);
        }}
      >
        <View style={styles.sheetContent}>
          {selectedOrder && (
            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Header Info */}
              <View style={styles.detailHeader}>
                <View>
                  <Text style={styles.detailOrderNo}>Order #{selectedOrder.orderNo}</Text>
                  <Text style={styles.detailDate}>Placed {formatTimeAgo(selectedOrder)}</Text>
                </View>
                <StatusPill status={selectedOrder.status} />
              </View>

              {/* Customer Card */}
              <View style={styles.detailSectionCard}>
                <Text style={styles.detailSectionTitle}>Customer & Address</Text>
                <Text style={styles.detailTextBold}>{selectedOrder.customerName}</Text>
                <Text style={styles.detailText}>+91 {selectedOrder.customerPhone}</Text>
                <Text style={styles.detailText}>
                  {[
                    selectedOrder.addressSnapshot?.door,
                    selectedOrder.addressSnapshot?.street,
                    selectedOrder.addressSnapshot?.locality,
                    selectedOrder.addressSnapshot?.city,
                    selectedOrder.addressSnapshot?.landmark && `(Near ${selectedOrder.addressSnapshot.landmark})`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </Text>
              </View>

              {/* Items Breakdown */}
              <View style={styles.detailSectionCard}>
                <Text style={styles.detailSectionTitle}>Items Ordered</Text>
                {selectedOrder.items?.map((item, idx) => (
                  <View key={`${item.itemId}-${idx}`} style={styles.detailItemRow}>
                    <Text style={styles.detailItemName}>
                      {item.name} ({item.unit}) × {item.qty}
                    </Text>
                    <Text style={styles.detailItemTotal}>₹{item.lineTotal || item.qty * item.price}</Text>
                  </View>
                ))}

                <View style={styles.divider} />

                <View style={styles.detailBillRow}>
                  <Text style={styles.detailBillLabel}>Subtotal</Text>
                  <Text style={styles.detailBillVal}>₹{selectedOrder.subtotal}</Text>
                </View>
                <View style={styles.detailBillRow}>
                  <Text style={styles.detailBillLabel}>Delivery Fee</Text>
                  <Text style={styles.detailBillVal}>
                    {selectedOrder.deliveryFee === 0 ? 'FREE' : `₹${selectedOrder.deliveryFee}`}
                  </Text>
                </View>
                <View style={styles.detailBillRowTotal}>
                  <Text style={styles.detailBillTotalLabel}>Total (Cash on Delivery)</Text>
                  <Text style={styles.detailBillTotalVal}>₹{selectedOrder.total}</Text>
                </View>
              </View>

              {/* Water Can Exchange Card if order contained water cans */}
              {(() => {
                const cansDelivered = (selectedOrder.items || [])
                  .filter(i => i.name.toLowerCase().includes('can') || (i.unit && i.unit.toLowerCase().includes('can')))
                  .reduce((sum, i) => sum + i.qty, 0);

                if (cansDelivered <= 0) return null;

                const emptyReturned = selectedOrder.emptyCansCollected ?? 0;
                const unreturned = Math.max(0, cansDelivered - emptyReturned);

                return (
                  <View style={styles.detailSectionCard}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, marginBottom: Spacing.sm }}>
                      <Ionicons name="water" size={18} color={Colors.info} />
                      <Text style={styles.detailSectionTitle}>Water Can Exchange & Balance</Text>
                    </View>

                    <View style={styles.detailBillRow}>
                      <Text style={styles.detailBillLabel}>Water Cans Delivered</Text>
                      <Text style={styles.detailBillVal}>{cansDelivered} 20L Cans</Text>
                    </View>
                    <View style={styles.detailBillRow}>
                      <Text style={styles.detailBillLabel}>Empty Cans Returned by Customer</Text>
                      <Text style={[styles.detailBillVal, { color: Colors.brand700, fontWeight: '700' }]}>
                        {emptyReturned} Cans
                      </Text>
                    </View>
                    <View style={styles.detailBillRowTotal}>
                      <Text style={styles.detailBillTotalLabel}>Unreturned / Pending Cans</Text>
                      <Text
                        style={[
                          styles.detailBillTotalVal,
                          { color: unreturned > 0 ? Colors.danger : Colors.brand700 },
                        ]}
                      >
                        {unreturned} {unreturned === 1 ? 'can' : 'cans'}
                      </Text>
                    </View>

                    {unreturned > 0 && (
                      <View style={styles.recoveryNoticeCard}>
                        <Text style={styles.recoveryNoticeTxt}>
                          An automatic can recovery run was created for {unreturned} empty can{unreturned > 1 ? 's' : ''} and assigned to {selectedOrder.agentName || 'the delivery partner'}.
                        </Text>
                        <TouchableOpacity
                          style={styles.openCansSectionBtn}
                          onPress={() => {
                            detailSheetRef.current?.close();
                            router.navigate('/admin/cans');
                          }}
                          accessibilityRole="button"
                          accessibilityLabel="View can tracking for this order"
                        >
                          <View style={styles.iconRow}>
                            <Text style={styles.openCansSectionBtnTxt}>View in Can Tracking</Text>
                            <Ionicons name="chevron-forward" size={14} color={Colors.white} />
                          </View>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })()}

              {/* Delivery Partner */}
              <View style={styles.detailSectionCard}>
                <Text style={styles.detailSectionTitle}>Delivery Partner</Text>
                <Text style={styles.detailTextBold}>
                  {selectedOrder.agentName ? `${selectedOrder.agentName}` : 'No partner assigned'}
                </Text>
                {selectedOrder.agentPhone && (
                  <Text style={styles.detailText}>+91 {selectedOrder.agentPhone}</Text>
                )}
              </View>

              {/* Status History Timeline */}
              <View style={styles.detailSectionCard}>
                <Text style={styles.detailSectionTitle}>Status Audit Log</Text>
                {selectedOrder.statusHistory?.map((entry, idx) => (
                  <View key={idx} style={styles.historyRow}>
                    <Text style={styles.historyDot}>●</Text>
                    <View style={styles.historyContent}>
                      <Text style={styles.historyStatus}>
                        {entry.status.toUpperCase()} by {entry.byRole}
                      </Text>
                      <Text style={styles.historyTime}>
                        {entry.at && typeof entry.at.toDate === 'function'
                          ? entry.at.toDate().toLocaleString()
                          : 'Recorded'}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>

              {/* Cancel Reason if Cancelled */}
              {selectedOrder.status === 'cancelled' && (
                <View style={styles.cancelledBox}>
                  <Text style={styles.cancelledBoxTitle}>Cancellation Reason:</Text>
                  <Text style={styles.cancelledBoxText}>
                    {selectedOrder.cancelReason || 'No reason specified'}
                  </Text>
                </View>
              )}
            </ScrollView>
          )}
        </View>
      </BottomSheet>

      {/* ─── Cancel Order Modal ───────────────────────────────────────────── */}
      <Modal
        visible={cancelModalVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setCancelModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Cancel Order #{selectedOrder?.orderNo}</Text>
            <Text style={styles.modalSub}>
              Please enter the reason for cancellation. This will be visible to the customer.
            </Text>

            <TextInput
              style={styles.modalInput}
              placeholder="e.g. Out of stock, Customer requested, Address unreachable"
              placeholderTextColor={Colors.inkSoft}
              value={cancelReason}
              onChangeText={setCancelReason}
              multiline
              numberOfLines={3}
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setCancelModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Dismiss cancellation dialog"
              >
                <Text style={styles.modalCancelBtnText}>Dismiss</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={handleConfirmCancel}
                disabled={actionLoading}
                accessibilityRole="button"
                accessibilityLabel={`Confirm cancellation of order ${selectedOrder?.orderNo}`}
              >
                <Text style={styles.modalConfirmBtnText}>
                  {actionLoading ? 'Cancelling...' : 'Confirm Cancel'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── Manual Order Modal (P15) ─────────────────────────────────────── */}
      <Modal
        visible={manualOrderVisible}
        animationType="slide"
        onRequestClose={() => setManualOrderVisible(false)}
      >
        <KeyboardAvoidingView style={styles.manualModalContainer} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScreenHeader
            title="Create Manual Order"
            subtitle="Search customers • Add items • Create order"
            showBack
            onBack={() => {
              setManualOrderVisible(false);
              setManualItemSearch('');
              setManualCustomerSearch('');
            }}
            right={
              <TouchableOpacity onPress={() => setManualOrderVisible(false)}>
                <Text style={{ color: Colors.white, fontSize: FontSize.md }}>Close</Text>
              </TouchableOpacity>
            }
          />

          <ScrollView style={styles.manualScroll} contentContainerStyle={styles.manualContent}>
            {/* Customer Mode Switch */}
            <View style={styles.modeTabs}>
              <TouchableOpacity
                style={[styles.modeTab, manualCustomerMode === 'existing' && styles.modeTabActive]}
                onPress={() => setManualCustomerMode('existing')}
                accessibilityRole="tab"
                accessibilityLabel="Select existing customer mode"
                accessibilityState={{ selected: manualCustomerMode === 'existing' }}
              >
                <Text style={[styles.modeTabText, manualCustomerMode === 'existing' && styles.modeTabTextActive]}>
                  Existing Customer
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeTab, manualCustomerMode === 'walkin' && styles.modeTabActive]}
                onPress={() => setManualCustomerMode('walkin')}
                accessibilityRole="tab"
                accessibilityLabel="Select walk-in customer mode"
                accessibilityState={{ selected: manualCustomerMode === 'walkin' }}
              >
                <Text style={[styles.modeTabText, manualCustomerMode === 'walkin' && styles.modeTabTextActive]}>
                  Walk-in / Phone
                </Text>
              </TouchableOpacity>
            </View>

            {/* Existing Customer Selector */}
            {manualCustomerMode === 'existing' ? (
              <View style={styles.formCard}>
                <Text style={styles.formTitle}>Select Customer</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Search customer by name or phone..."
                  placeholderTextColor={Colors.inkSoft}
                  value={manualCustomerSearch}
                  onChangeText={setManualCustomerSearch}
                />

                <ScrollView style={{ maxHeight: 150, marginTop: Spacing.sm }}>
                  {customers
                    .filter(
                      c =>
                        (c.name || '').toLowerCase().includes((manualCustomerSearch || '').toLowerCase()) ||
                        (c.phone || '').includes(manualCustomerSearch || ''),
                    )
                    .slice(0, 5)
                    .map(cust => (
                      <TouchableOpacity
                        key={cust.id}
                        style={[
                          styles.custRow,
                          manualSelectedCustomer?.id === cust.id && styles.custRowActive,
                        ]}
                        onPress={() => setManualSelectedCustomer(cust)}
                        accessibilityRole="radio"
                        accessibilityLabel={`Select customer ${cust.name}, ${cust.phone}`}
                        accessibilityState={{ selected: manualSelectedCustomer?.id === cust.id }}
                      >
                        <Text style={styles.custRowName}>{cust.name}</Text>
                        <Text style={styles.custRowPhone}>+91 {cust.phone}</Text>
                      </TouchableOpacity>
                    ))}
                </ScrollView>
              </View>
            ) : (
              <View style={styles.formCard}>
                <Text style={styles.formTitle}>Walk-in Customer Details</Text>
                <TextInput
                  style={[styles.input, { marginBottom: Spacing.sm }]}
                  placeholder="Customer Full Name *"
                  placeholderTextColor={Colors.inkSoft}
                  value={manualWalkinName}
                  onChangeText={setManualWalkinName}
                />
                <TextInput
                  style={[styles.input, { marginBottom: Spacing.sm }]}
                  placeholder="Phone Number (10 digits) *"
                  placeholderTextColor={Colors.inkSoft}
                  keyboardType="numeric"
                  value={manualWalkinPhone}
                  onChangeText={setManualWalkinPhone}
                />
                <TextInput
                  style={[styles.input, { marginBottom: Spacing.sm }]}
                  placeholder="Door / Flat No."
                  placeholderTextColor={Colors.inkSoft}
                  value={manualWalkinDoor}
                  onChangeText={setManualWalkinDoor}
                />
                <TextInput
                  style={[styles.input, { marginBottom: Spacing.sm }]}
                  placeholder="Street / Road"
                  placeholderTextColor={Colors.inkSoft}
                  value={manualWalkinStreet}
                  onChangeText={setManualWalkinStreet}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Locality / Area *"
                  placeholderTextColor={Colors.inkSoft}
                  value={manualWalkinLocality}
                  onChangeText={setManualWalkinLocality}
                />
                <Text style={{ fontSize: FontSize.xs, color: Colors.inkSoft, marginTop: Spacing.sm }}>
                  💡 Walk-in customers can set their password on first login
                </Text>
              </View>
            )}

            {/* Item Picker with Search */}
            <View style={styles.formCard}>
              <Text style={styles.formTitle}>Add Items to Order</Text>
              <TextInput
                style={[styles.input, { marginBottom: Spacing.md }]}
                placeholder="Search items by name..."
                placeholderTextColor={Colors.inkMuted}
                value={manualItemSearch}
                onChangeText={setManualItemSearch}
              />
              {items
                .filter(i => !i.isDeleted && (manualItemSearch === '' || i.name.toLowerCase().includes(manualItemSearch.toLowerCase())))
                .map(item => {
                  const qty = manualCart[item.id] || 0;
                  const isOutOfStock = !item.inStock;
                  return (
                    <View key={item.id} style={[styles.manualItemRow, isOutOfStock && { opacity: 0.6 }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.manualItemName}>{item.name}</Text>
                        <Text style={[styles.manualItemUnit, { color: isOutOfStock ? Colors.danger : Colors.inkSoft }]}>
                          {item.unit} • ₹{item.price} • {isOutOfStock ? '⚠ Out of Stock' : '✓ In Stock'}
                        </Text>
                      </View>
                      <QtyStepper
                        qty={qty}
                        onAdd={() => !isOutOfStock && setManualCart(prev => ({ ...prev, [item.id]: 1 }))}
                        onIncrement={() =>
                          !isOutOfStock && setManualCart(prev => ({ ...prev, [item.id]: (prev[item.id] || 0) + 1 }))
                        }
                        onDecrement={() =>
                          setManualCart(prev => ({
                            ...prev,
                            [item.id]: Math.max(0, (prev[item.id] || 0) - 1),
                          }))
                        }
                        disabled={isOutOfStock}
                      />
                    </View>
                  );
                })}
            </View>

            {/* Bill & Options */}
            <View style={styles.formCard}>
              <Text style={styles.formTitle}>Delivery Fee & Slot</Text>
              <View style={{ flexDirection: 'row', gap: Spacing.md, marginBottom: Spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Delivery Fee (₹)</Text>
                  <TextInput
                    style={styles.input}
                    value={manualDeliveryFee}
                    onChangeText={setManualDeliveryFee}
                    keyboardType="numeric"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>Delivery Slot</Text>
                  <TextInput
                    style={styles.input}
                    value={manualSlot}
                    onChangeText={setManualSlot}
                  />
                </View>
              </View>

              <Text style={styles.fieldLabel}>Order Notes</Text>
              <TextInput
                style={styles.input}
                placeholder="Optional delivery instructions"
                placeholderTextColor={Colors.inkSoft}
                value={manualNotes}
                onChangeText={setManualNotes}
              />
            </View>

            {/* Create Button */}
            <View style={{ marginTop: Spacing.sm, marginBottom: 40 }}>
              <Button
                label={manualPlacing ? 'Placing Order...' : 'Create Order (Cash on Delivery)'}
                variant="primary"
                loading={manualPlacing}
                disabled={manualPlacing}
                onPress={handleCreateManualOrder}
              />
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>


      {/* ─── Store Settings Modal (A-SETTINGS) ─────────────────────────── */}
      <Modal
        visible={settingsVisible}
        animationType="slide"
                onRequestClose={() => setSettingsVisible(false)}
      >
        <AdminSettingsScreen onBack={() => setSettingsVisible(false)} />
      </Modal>
      {/* ─── Store & Admin Options Modal (Logout & Settings) ───────────── */}
      <Modal
        visible={adminMenuVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setAdminMenuVisible(false)}
      >
        <View style={styles.menuOverlay}>
          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={() => setAdminMenuVisible(false)}
          />
          <View style={styles.menuSheet}>
            {/* Store Header */}
            <View style={styles.menuHeader}>
              <View style={styles.menuStoreBadge}>
                <Ionicons name="storefront" size={22} color={Colors.brand700} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuStoreTitle}>Anandhi Stores</Text>
                <Text style={styles.menuStoreSub}>
                  Logged in as {adminName || 'Store Admin'}{adminPhone ? ` • ${adminPhone}` : ''}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setAdminMenuVisible(false)}
                style={styles.menuCloseBtn}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close menu"
              >
                <Ionicons name="close" size={20} color={Colors.inkSoft} />
              </TouchableOpacity>
            </View>

            {/* Menu Options */}
            <View style={styles.menuList}>
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => {
                  setAdminMenuVisible(false);
                  setManualOrderVisible(true);
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.menuItemIcon, { backgroundColor: Colors.warningSoft }]}>
                  <Ionicons name="add-circle-outline" size={20} color={Colors.warning} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuItemTitle}>Create Manual Order</Text>
                  <Text style={styles.menuItemSub}>Place walk-in or customer phone orders</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.inkSoft} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => {
                  setAdminMenuVisible(false);
                  setSettingsVisible(true);
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.menuItemIcon, { backgroundColor: Colors.brandSoft }]}>
                  <Ionicons name="settings-outline" size={20} color={Colors.brand900} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuItemTitle}>Store Settings & Hours</Text>
                  <Text style={styles.menuItemSub}>Delivery slots, timings, store address</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.inkSoft} />
              </TouchableOpacity>

              <View style={styles.menuDivider} />

              <TouchableOpacity
                style={[styles.menuItem, styles.menuItemLogout]}
                onPress={() => {
                  setAdminMenuVisible(false);
                  setTimeout(() => handleLogout(), 250);
                }}
                activeOpacity={0.7}
              >
                <View style={[styles.menuItemIcon, { backgroundColor: Colors.dangerSoft }]}>
                  <Ionicons name="log-out-outline" size={20} color={Colors.danger} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.menuItemTitle, { color: Colors.danger }]}>Log Out</Text>
                  <Text style={styles.menuItemSub}>Sign out of Admin Dashboard safely</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.danger} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  storeHeaderLeft: {
    flex: 1,
    paddingRight: Spacing.xs,
  },
  storeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  adminTitle: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
  adminSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: 1,
  },
  bellWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  menuSheet: {
    backgroundColor: Colors.card,
    borderRadius: Radius.sheet,
    padding: Spacing.lg,
    width: '100%',
    maxWidth: 420,
    ...Shadow.card,
    elevation: 12,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  menuStoreBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.brandSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuStoreTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
  menuStoreSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  menuCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: Radius.card,
    backgroundColor: Colors.bg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuList: {
    paddingTop: Spacing.md,
    gap: Spacing.xs,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.card,
  },
  menuItemLogout: {
    backgroundColor: Colors.dangerSoft,
    marginTop: Spacing.xs,
  },
  menuItemIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuItemTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  menuItemSub: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: 1,
  },
  menuDivider: {
    height: 1,
    backgroundColor: Colors.line,
    marginVertical: Spacing.xs,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl * 3,
    gap: Spacing.lg,
  },
  statsGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  statBox: {
    flex: 1,
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadow.card,
  },
  statBoxActive: {
    borderColor: Colors.brand700,
    backgroundColor: Colors.brandSoft,
  },
  statVal: {
    fontSize: FontSize.xl,
    fontFamily: Fonts.heavy,
  },
  statLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
    textAlign: 'center',
  },
  urgentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: Colors.warning,
    borderRadius: Radius.card,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  urgentTextWrap: {
    flex: 1,
  },
  urgentTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.warningDark,
  },
  urgentSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.warningDark,
    marginTop: Spacing.xxs,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.md,
    height: 44,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  searchIcon: {
    marginRight: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: FontSize.sm,
    color: Colors.ink,
  },
  clearSearch: {
    padding: Spacing.xs,
  },
  segmentsRow: {
    flexDirection: 'row',
    gap: Spacing.xs + 2,
    paddingRight: Spacing.lg,
  },
  segChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  segChipActive: {
    backgroundColor: Colors.brand700,
    borderColor: Colors.brand700,
  },
  segChipText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  segChipTextActive: {
    color: Colors.white,
  },
  skeletonsWrap: {
    gap: Spacing.md,
  },
  ordersList: {
    gap: Spacing.lg,
  },
  orderCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    marginBottom: Spacing.md,
    ...Shadow.card,
  },
  orderCardUnassigned: {
    borderColor: Colors.warning,
    borderWidth: 1.5,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderNoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  orderNo: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  manualBadge: {
    backgroundColor: Colors.infoSoft,
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
  },
  manualBadgeText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
  },
  elapsedTime: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.line,
    marginVertical: Spacing.md,
  },
  customerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  customerLeft: {
    flex: 1,
  },
  customerName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  customerPhone: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: 1,
  },
  callBtn: {
    backgroundColor: Colors.brandSoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.brandLine,
    minHeight: TouchTarget,
    justifyContent: 'center',
  },
  callBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.bg,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    marginBottom: Spacing.sm,
    gap: Spacing.sm,
  },
  addressText: {
    flex: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.ink,
  },
  mapBtn: {
    backgroundColor: Colors.infoSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.xs,
  },
  mapBtnText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
  },
  itemsSummaryBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  itemsSummaryText: {
    flex: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginRight: Spacing.md,
  },
  totalAmount: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.brand700,
  },
  agentBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.bg,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    marginBottom: Spacing.md,
  },
  agentBoxLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  agentLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textTransform: 'uppercase',
  },
  agentName: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  agentCallBtn: {
    width: TouchTarget,
    height: TouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.md,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  actionBtn: {
    width: '48%',
    flexGrow: 1,
    paddingVertical: Spacing.md,
    borderRadius: Radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnAssignUrgent: {
    backgroundColor: Colors.warning,
  },
  actionBtnTextUrgent: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  actionBtnSecondary: {
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  actionBtnTextSecondary: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  actionBtnPacked: {
    backgroundColor: Colors.accentSoft,
    borderWidth: 1,
    borderColor: Colors.accent,
  },
  actionBtnTextPacked: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.accentDark,
  },
  actionBtnCancel: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.danger,
  },
  actionBtnTextCancel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.danger,
  },
  actionBtnDetails: {
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  actionBtnTextDetails: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  sheetContent: {
    padding: Spacing.lg,
  },
  sheetOrderSummary: {
    backgroundColor: Colors.bg,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    marginBottom: Spacing.md,
  },
  sheetOrderNo: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  sheetCustomer: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  sheetSubtitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginBottom: Spacing.sm,
  },
  sheetAgentList: {
    maxHeight: 280,
    marginBottom: Spacing.lg,
  },
  agentSelectRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.line,
    marginBottom: Spacing.xs,
  },
  agentSelectRowActive: {
    borderColor: Colors.brand700,
    backgroundColor: Colors.brandSoft,
  },
  agentSelectRowOffline: {
    opacity: 0.5,
  },
  agentSelectLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  agentSelectAvatar: {
    width: 10,
    height: 10,
    borderRadius: Radius.chip,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  addressIcon: {
    marginRight: Spacing.xs,
  },
  agentSelectName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  agentSelectPhone: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  agentSelectRight: {},
  freeBadge: {
    backgroundColor: Colors.brandSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
  },
  freeBadgeText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.heavy,
    color: Colors.success,
  },
  activeOrdersBadge: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.accent,
  },
  offlineText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  sheetButtonsWrap: {
    gap: Spacing.sm,
    marginBottom: Spacing.xl,
  },
  detailHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.lg,
  },
  detailOrderNo: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  detailDate: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  detailSectionCard: {
    backgroundColor: Colors.bg,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  detailSectionTitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.inkSoft,
    textTransform: 'uppercase',
    marginBottom: Spacing.sm,
  },
  detailTextBold: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  detailText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    marginTop: Spacing.xxs,
  },
  detailItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  detailItemName: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  detailItemTotal: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  detailBillRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  detailBillLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  detailBillVal: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  detailBillRowTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.xs,
  },
  detailBillTotalLabel: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  detailBillTotalVal: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.brand700,
  },
  historyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  historyDot: {
    fontSize: FontSize.xxs,
    color: Colors.brand700,
    marginTop: Spacing.xxs,
  },
  historyContent: {
    flex: 1,
  },
  historyStatus: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  historyTime: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  cancelledBox: {
    backgroundColor: Colors.dangerSoft,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    marginBottom: Spacing.xl,
  },
  cancelledBoxTitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.danger,
  },
  cancelledBoxText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.danger,
    marginTop: Spacing.xxs,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
  },
  modalCard: {
    width: '100%',
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.xl,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  modalTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    marginBottom: Spacing.xs,
  },
  modalSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginBottom: Spacing.md,
  },
  modalInput: {
    backgroundColor: Colors.bg,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.line,
    padding: Spacing.md,
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    textAlignVertical: 'top',
    minHeight: 80,
    marginBottom: Spacing.lg,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: TouchTarget,
    paddingVertical: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.button,
    backgroundColor: Colors.bg,
  },
  modalCancelBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  modalConfirmBtn: {
    flex: 1.5,
    minHeight: TouchTarget,
    paddingVertical: Spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.button,
    backgroundColor: Colors.danger,
  },
  modalConfirmBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.white,
  },
  manualModalContainer: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  manualScroll: {
    flex: 1,
  },
  manualContent: {
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  modeTabs: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    borderRadius: Radius.button,
    padding: Spacing.xs,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  modeTab: {
    flex: 1,
    paddingVertical: Spacing.md,
    alignItems: 'center',
    borderRadius: Radius.sm,
  },
  modeTabActive: {
    backgroundColor: Colors.brand700,
  },
  modeTabText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  modeTabTextActive: {
    color: Colors.white,
  },
  formCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  formTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    marginBottom: Spacing.md,
  },
  input: {
    backgroundColor: Colors.bg,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.line,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.ink,
  },
  custRow: {
    padding: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  custRowActive: {
    backgroundColor: Colors.brandSoft,
  },
  custRowName: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  custRowPhone: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  manualItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  manualItemName: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  manualItemUnit: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  fieldLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginBottom: Spacing.xs,
  },

  // Can recovery tracking & summary styles
  cansQuickBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.infoSoft,
    borderRadius: Radius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.infoLine,
    marginBottom: Spacing.sm,
  },
  cansQuickLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  cansQuickIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.infoSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cansQuickTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.infoDark,
  },
  cansQuickSub: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.info,
    marginTop: 1,
  },
  canBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.infoSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.infoLine,
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  canBadgeTxt: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
  },
  recoveryNoticeCard: {
    backgroundColor: Colors.infoSoft,
    borderRadius: Radius.button,
    padding: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.infoLine,
    marginTop: Spacing.sm,
    gap: Spacing.xs,
  },
  recoveryNoticeTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.infoDark,
    lineHeight: 18,
  },
  openCansSectionBtn: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.info,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    marginTop: Spacing.xxs,
  },
  openCansSectionBtnTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
});
