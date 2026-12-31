// app/admin/profiles.tsx — Customer Profiles & Recent Order History for Admin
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
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import RNBottomSheet from '@gorhom/bottom-sheet';
import * as Haptics from 'expo-haptics';
import { Colors, Spacing, Radius, FontSize, Shadow, StatusColors, Fonts, TouchTarget, Motion } from '../../theme';
import AdminAgents from './agents';
import { AccountHelpPanel } from '../../components/ui/AccountHelpPanel';
import { useSession } from '../../hooks/useSession';
import { useCustomers } from '../../hooks/useCustomers';
import { useAdminOrders } from '../../hooks/useOrders';
import { blockUser, updateUser } from '../../services/users';
import { adminResetPin, adminChangePhone } from '../../services/auth';
import { openMapChoice } from '../../utils/openMap';
import {
  ScreenHeader,
  Card,
  StatusPill,
  Button,
  BottomSheet,
  EmptyState,
  ErrorState,
  CardSkeleton,
  useToast,
} from '../../components/ui';
import type { User, Order } from '../../types';

type ProfileTab = 'pending' | 'approved' | 'all';

export default function AdminProfiles() {
  const { showToast } = useToast();
  const { uid: adminUid } = useSession();
  const insets = useSafeAreaInsets();

  // Data hooks
  const { customers, loading: customersLoading, error: customersError, refresh: refreshCustomers } = useCustomers();
  const { orders, loading: ordersLoading, refresh: refreshOrders } = useAdminOrders();

  // Local UI State
  const [activeRole, setActiveRole] = useState<'customers' | 'agents'>('customers');
  const [tab, setTab] = useState<ProfileTab>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  React.useEffect(() => {
    if (!customersLoading && !ordersLoading) setRefreshing(false);
  }, [customersLoading, ordersLoading]);

  // Modals & Sheets State
  const [selectedUserForOrders, setSelectedUserForOrders] = useState<User | null>(null);
  const [pinModalUser, setPinModalUser] = useState<User | null>(null);
  const [isApproveMode, setIsApproveMode] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // BottomSheet Ref for Customer Orders
  const customerOrdersSheetRef = useRef<RNBottomSheet>(null);
  const profilesScrollViewRef = useRef<ScrollView>(null);

  // Scroll to top when profiles tab is focused
  useFocusEffect(
    useCallback(() => {
      profilesScrollViewRef.current?.scrollTo({ y: 0, animated: true });
    }, [])
  );

  // Map customer stats: total orders, total spent (delivered), last order date
  const customerStatsMap = useMemo(() => {
    const map: Record<
      string,
      { totalOrders: number; totalSpent: number; lastOrder: Order | null }
    > = {};

    for (const cust of customers) {
      map[cust.id] = { totalOrders: 0, totalSpent: 0, lastOrder: null };
    }

    for (const o of orders) {
      if (o.type === 'recovery') continue;
      const custId = o.customerId;
      if (!map[custId]) {
        map[custId] = { totalOrders: 0, totalSpent: 0, lastOrder: null };
      }
      map[custId].totalOrders += 1;

      if (o.status === 'delivered') {
        map[custId].totalSpent += o.total;
      }

      if (!map[custId].lastOrder) {
        map[custId].lastOrder = o;
      }
    }

    return map;
  }, [customers, orders]);

  // Orders placed by selected customer
  const selectedCustomerOrders = useMemo(() => {
    if (!selectedUserForOrders) return [];
    return orders.filter(o => o.type !== 'recovery' && o.customerId === selectedUserForOrders.id);
  }, [orders, selectedUserForOrders]);

  // Tab counts
  const pendingCount = useMemo(
    () => customers.filter(c => c.status === 'pending').length,
    [customers],
  );
  const approvedCount = useMemo(
    () => customers.filter(c => c.status === 'approved' || (c as any).status === 'active').length,
    [customers],
  );

  // Filtered customer list
  const filteredCustomers = useMemo(() => {
    return customers.filter(c => {
      // Tab filter
      if (tab === 'pending' && c.status !== 'pending') return false;
      if (tab === 'approved' && c.status !== 'approved' && (c as any).status !== 'active') return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const displayName = c.name || (c.first_name ? `${c.first_name} ${c.last_name || ''}`.trim() : '');
        const matchesName = displayName.toLowerCase().includes(q);
        const matchesPhone = (c.phone || '').includes(q);
        const matchesLocality = (c.address?.locality || '').toLowerCase().includes(q);
        return matchesName || matchesPhone || matchesLocality;
      }

      return true;
    });
  }, [customers, tab, searchQuery]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    refreshCustomers();
    refreshOrders();
  }, [refreshCustomers, refreshOrders]);

  // Open "View Orders" BottomSheet
  const handleOpenCustomerOrders = (user: User) => {
    setSelectedUserForOrders(user);
    customerOrdersSheetRef.current?.expand();
  };

  // Open PIN Dialog
  const handleOpenPinModal = (user: User, approve: boolean) => {
    if (!approve) {
      // Show confirmation for PIN reset
      Alert.alert(
        'Reset PIN',
        `Reset PIN for ${user.name}? Send them a new temporary PIN via SMS.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Reset PIN',
            style: 'destructive',
            onPress: () => {
              setPinModalUser(user);
              setIsApproveMode(approve);
              setPinInput('');
              setNewPhone(user.phone);
            },
          },
        ],
      );
    } else {
      setPinModalUser(user);
      setIsApproveMode(approve);
      setPinInput('');
      setNewPhone(user.phone);
    }
  };

  // Confirm PIN Save / Approval
  const handleSavePin = async () => {
    if (!pinModalUser) return;
    const pin = pinInput.trim();
    if (!/^\d{4}$/.test(pin)) {
      Alert.alert('Invalid PIN', 'PIN must be exactly 4 digits.');
      return;
    }

    setActionLoading(true);
    try {
      if (newPhone !== pinModalUser.phone) {
        await adminChangePhone(pinModalUser.id, newPhone, pin);
        showToast('Phone changed. Share the temporary PIN directly; all order links were kept.', 'success');
        setPinModalUser(null);
        return;
      }
      if (isApproveMode) {
        // Approve & set PIN (Sync row 2)
        await adminResetPin(pinModalUser.id, pinModalUser.phone, pin);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast(`Approved ${pinModalUser.name}. Share the one-time PIN securely; they must change it at sign-in.`, 'success');
      } else {
        // Reset PIN (Sync row 3)
        await adminResetPin(pinModalUser.id, pinModalUser.phone, pin);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        showToast(`PIN reset for ${pinModalUser.name}. They must change it at their next sign-in.`, 'success');
      }
      setPinModalUser(null);
    } catch (err: any) {
      console.error('PIN save error:', err);
      showToast(err.message || 'Could not update PIN.', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Toggle Block / Unblock customer
  const handleToggleBlock = (user: User) => {
    const isCurrentlyBlocked = user.status === 'blocked';
    Alert.alert(
      isCurrentlyBlocked ? 'Unblock Customer' : 'Block Customer',
      isCurrentlyBlocked
        ? `Unblock ${user.name} and restore ordering access?`
        : `Block ${user.name}? They will be immediately signed out and unable to place orders.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isCurrentlyBlocked ? 'Unblock' : 'Block',
          style: isCurrentlyBlocked ? 'default' : 'destructive',
          onPress: async () => {
            try {
              if (isCurrentlyBlocked) {
                await updateUser(user.id, { status: 'approved' });
                showToast(`Unblocked ${user.name}`, 'info');
              } else {
                await blockUser(user.id);
                showToast(`Blocked ${user.name}`, 'info');
              }
            } catch (err: any) {
              showToast(err.message || 'Action failed', 'error');
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title={activeRole === 'customers' ? 'Customer Profiles' : 'Delivery Agents'}
        subtitle={
          activeRole === 'customers'
            ? 'Customer approvals, addresses & recent purchase history'
            : 'Fleet onboarding, status & delivery performance'
        }
      />

      <AccountHelpPanel />
      {/* Top Role Switcher: Customers vs Delivery Agents */}
      <View style={[styles.roleSwitcher, { marginHorizontal: Math.max(insets.left, insets.right, Spacing.lg) }]}>
        <TouchableOpacity
          style={[styles.roleTab, activeRole === 'customers' && styles.roleTabActive]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveRole('customers');
          }}
          activeOpacity={0.8}
          accessibilityRole="tab"
          accessibilityLabel={`Customers tab, ${customers.length} customers`}
          accessibilityState={{ selected: activeRole === 'customers' }}
        >
          <Ionicons
            name="people-outline"
            size={16}
            color={activeRole === 'customers' ? Colors.brand700 : Colors.inkSoft}
          />
          <Text
            style={[
              styles.roleTabTxt,
              activeRole === 'customers' && styles.roleTabTxtActive,
            ]}
          >
            Customers ({customers.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.roleTab, activeRole === 'agents' && styles.roleTabActive]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveRole('agents');
          }}
          activeOpacity={0.8}
          accessibilityRole="tab"
          accessibilityLabel="Delivery Agents tab"
          accessibilityState={{ selected: activeRole === 'agents' }}
        >
          <Ionicons
            name="bicycle-outline"
            size={16}
            color={activeRole === 'agents' ? Colors.brand700 : Colors.inkSoft}
          />
          <Text
            style={[
              styles.roleTabTxt,
              activeRole === 'agents' && styles.roleTabTxtActive,
            ]}
          >
            Delivery Agents
          </Text>
        </TouchableOpacity>
      </View>

      {activeRole === 'agents' ? (
        <AdminAgents showHeader={false} />
      ) : (
        <>
          <ScrollView
            ref={profilesScrollViewRef}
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
            stickyHeaderIndices={[0]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[Colors.brand700]}
                tintColor={Colors.brand700}
              />
            }
          >
            {/* ─── Sticky Search Bar & Filter Tabs ───────────────────────────── */}
            <View style={styles.stickyHeaderWrap}>
              <View style={styles.searchBar}>
                <Ionicons name="search" size={18} color={Colors.inkSoft} style={styles.searchIcon} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search by name, phone, or locality..."
                  placeholderTextColor={Colors.inkSoft}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  clearButtonMode="while-editing"
                />
                {searchQuery.length > 0 && Platform.OS !== 'ios' && (
                  <TouchableOpacity
                    onPress={() => setSearchQuery('')}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                  >
                    <Ionicons name="close-circle" size={18} color={Colors.inkMuted} style={styles.clearSearch} />
                  </TouchableOpacity>
                )}
              </View>

              <View style={styles.tabsRow}>
                <TouchableOpacity
                  style={[styles.tabBtn, tab === 'pending' && styles.tabBtnActive]}
                  onPress={() => setTab('pending')}
                  accessibilityRole="tab"
                  accessibilityLabel={`Pending Approval, ${pendingCount} pending`}
                  accessibilityState={{ selected: tab === 'pending' }}
                >
                  <Text style={[styles.tabBtnText, tab === 'pending' && styles.tabBtnTextActive]}>
                    Pending Approval
                  </Text>
                  {pendingCount > 0 && (
                    <View style={styles.tabBadge}>
                      <Text style={styles.tabBadgeText}>{pendingCount}</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabBtn, tab === 'approved' && styles.tabBtnActive]}
                  onPress={() => setTab('approved')}
                  accessibilityRole="tab"
                  accessibilityLabel={`Approved customers, ${approvedCount} approved`}
                  accessibilityState={{ selected: tab === 'approved' }}
                >
                  <Text style={[styles.tabBtnText, tab === 'approved' && styles.tabBtnTextActive]}>
                    Approved ({approvedCount})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.tabBtn, tab === 'all' && styles.tabBtnActive]}
                  onPress={() => setTab('all')}
                  accessibilityRole="tab"
                  accessibilityLabel={`All customers, ${customers.length} total`}
                  accessibilityState={{ selected: tab === 'all' }}
                >
                  <Text style={[styles.tabBtnText, tab === 'all' && styles.tabBtnTextActive]}>
                    All ({customers.length})
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

        {/* ─── Loading Skeletons ───────────────────────────────────────────── */}
        {customersError ? (
          <ErrorState message={`Could not load customer profiles. ${customersError.message}`} onRetry={refreshCustomers} />
        ) : customersLoading && (
          <View style={styles.skeletonsWrap}>
            <CardSkeleton />
            <CardSkeleton />
          </View>
        )}

        {/* ─── Empty State ────────────────────────────────────────────────── */}
        {!customersLoading && filteredCustomers.length === 0 && (
          <EmptyState
            title={tab === 'pending' ? 'No pending approvals' : 'No customers found'}
            subtitle={
              searchQuery
                ? `No customers matching "${searchQuery}".`
                : tab === 'pending'
                ? 'All registered customers have been approved.'
                : 'No customers in this list.'
            }
            actionLabel="Reset Search"
            onAction={() => setSearchQuery('')}
          />
        )}

        {/* ─── Customers List ─────────────────────────────────────────────── */}
        {!customersLoading && filteredCustomers.length > 0 && (
          <View style={styles.profilesList}>
            {filteredCustomers.map(cust => {
              const isPending = cust.status === 'pending';
              const isBlocked = cust.status === 'blocked';
              const stats = customerStatsMap[cust.id] || { totalOrders: 0, totalSpent: 0, lastOrder: null };

              const joinedDate = cust.createdAt?.toMillis
                ? new Date(cust.createdAt.toMillis()).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })
                : 'Recently';

              const lastOrderText = stats.lastOrder
                ? stats.lastOrder.createdAt?.toMillis
                  ? new Date(stats.lastOrder.createdAt.toMillis()).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                    })
                  : 'Recent'
                : 'None';

              return (
                <View
                  key={cust.id}
                  style={[
                    styles.profileCard,
                    isPending && styles.profileCardPending,
                    isBlocked && styles.profileCardBlocked,
                  ]}
                >
                  {/* Top Row: Name, Status Badge, Reset PIN */}
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.custName}>
                        {cust.name || (cust.first_name ? `${cust.first_name} ${cust.last_name || ''}`.trim() : 'Customer')}
                      </Text>
                      <View style={styles.statusPillWrap}>
                        <View
                          style={[
                            styles.statusDot,
                            {
                              backgroundColor: isPending
                                ? Colors.warning
                                : isBlocked
                                ? Colors.danger
                                : Colors.success,
                            },
                          ]}
                        />
                        <Text
                          style={[
                            styles.statusText,
                            {
                              color: isPending
                                ? Colors.warning
                                : isBlocked
                                ? Colors.danger
                                : Colors.brand700,
                            },
                          ]}
                        >
                          {isPending
                            ? 'Pending Approval'
                            : isBlocked
                            ? 'Account Blocked'
                            : 'Approved Customer'}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      style={styles.keyIconBtn}
                      onPress={() => handleOpenPinModal(cust, false)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Reset PIN for ${cust.name}`}
                    >
                      <Ionicons name="key-outline" size={18} color={Colors.brand700} />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.divider} />

                  {/* Contact & Joined Info */}
                  <View style={styles.contactRow}>
                    <View style={styles.contactLeft}>
                      <Text style={styles.phoneText}>
                        <Ionicons name="call-outline" size={13} color={Colors.inkSoft} /> +91 {cust.phone}
                      </Text>
                      <Text style={styles.joinedText}>Joined: {joinedDate}</Text>
                    </View>

                    <TouchableOpacity
                      style={styles.callSmallBtn}
                      onPress={() => Linking.openURL(`tel:${cust.phone}`)}
                      accessibilityRole="button"
                      accessibilityLabel={`Call ${cust.name} at ${cust.phone}`}
                    >
                      <Text style={styles.callSmallBtnText}>Call</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Address Snapshot & Map Launcher */}
                  <View style={styles.addressBox}>
                    <View style={styles.addressTop}>
                      <Text style={styles.addressLabel}>DELIVERY ADDRESS</Text>
                      <TouchableOpacity
                        style={styles.openMapBtn}
                        onPress={() =>
                          openMapChoice(cust.address?.lat, cust.address?.lng, cust.name)
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Open delivery address for ${cust.name} in maps`}
                      >
                        <Text style={styles.openMapBtnText}>
                          <Ionicons name="map-outline" size={12} color={Colors.infoDark} /> Open in Maps
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.addressDetailsText}>
                      {[
                        cust.address?.door,
                        cust.address?.street,
                        cust.address?.locality,
                        cust.address?.city,
                        cust.address?.landmark && `Near ${cust.address.landmark}`,
                      ]
                        .filter(Boolean)
                        .join(', ') || 'No address specified'}
                    </Text>

                    {cust.address?.lat && cust.address?.lng ? (
                      <Text style={styles.gpsCoordsText}>
                        <Ionicons name="navigate-outline" size={12} color={Colors.inkSoft} /> GPS: {cust.address.lat.toFixed(5)}, {cust.address.lng.toFixed(5)}
                      </Text>
                    ) : null}
                  </View>

                  {/* Account Fees & Assigned Fleet (if configured) */}
                  {(cust.deliveryFee !== undefined || cust.canDeposit !== undefined || cust.assignedAgentName || (cust.pendingCans !== undefined && cust.pendingCans > 0)) && (
                    <View style={styles.feeBadgeRow}>
                      {cust.pendingCans !== undefined && cust.pendingCans > 0 && (
                        <View style={[styles.feeBadge, { backgroundColor: Colors.infoSoft, borderColor: Colors.infoLine, borderWidth: 1 }]}>
                          <Text style={[styles.feeBadgeTxt, { color: Colors.infoDark, fontFamily: Fonts.bold }]}>
                            <Ionicons name="water" size={12} color={Colors.infoDark} /> Holds {cust.pendingCans} Empty Can{cust.pendingCans > 1 ? 's' : ''}
                          </Text>
                        </View>
                      )}
                      {cust.deliveryFee !== undefined && (
                        <View style={styles.feeBadge}>
                          <Text style={styles.feeBadgeTxt}>
                            <Ionicons name="car-outline" size={12} color={Colors.inkSoft} /> Delivery Fee: ₹{cust.deliveryFee}
                          </Text>
                        </View>
                      )}
                      {cust.canDeposit !== undefined && (
                        <View style={styles.feeBadge}>
                          <Text style={styles.feeBadgeTxt}>
                            <Ionicons name="water-outline" size={12} color={Colors.inkSoft} /> Can Deposit: ₹{cust.canDeposit}
                          </Text>
                        </View>
                      )}
                      {cust.assignedAgentName && (
                        <View style={styles.feeBadge}>
                          <Text style={styles.feeBadgeTxt}>
                            <Ionicons name="bicycle" size={12} color={Colors.inkSoft} /> Agent: {cust.assignedAgentName}
                          </Text>
                        </View>
                      )}
                    </View>
                  )}

                  {/* ─── P16 Lifetime Stats ─────────────────────────────────── */}
                  <View style={styles.statsBanner}>
                    <View style={styles.statMetric}>
                      <Text style={styles.statMetricVal}>{stats.totalOrders}</Text>
                      <Text style={styles.statMetricLabel}>Recent orders</Text>
                    </View>

                    <View style={styles.metricDivider} />

                    <View style={styles.statMetric}>
                      <Text style={styles.statMetricVal}>₹{stats.totalSpent}</Text>
                      <Text style={styles.statMetricLabel}>Recent spend</Text>
                    </View>

                    <View style={styles.metricDivider} />

                    <View style={styles.statMetric}>
                      <Text style={[styles.statMetricVal, Number(cust.pendingCans || 0) > 0 && { color: Colors.info }]}>
                        {Number(cust.pendingCans || 0)}
                      </Text>
                      <Text style={styles.statMetricLabel}>Pending Cans</Text>
                    </View>

                    <View style={styles.metricDivider} />

                    <View style={styles.statMetric}>
                      <Text style={styles.statMetricVal}>{lastOrderText}</Text>
                      <Text style={styles.statMetricLabel}>Last Order</Text>
                    </View>
                  </View>

                  {/* Actions Bar */}
                  <View style={styles.actionsBar}>
                    {/* View Orders Action (P16) */}
                    <TouchableOpacity
                      style={styles.viewOrdersBtn}
                      onPress={() => handleOpenCustomerOrders(cust)}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${stats.totalOrders} orders from ${cust.name}`}
                    >
                      <Text style={styles.viewOrdersBtnText}>
                        View Orders ({stats.totalOrders}) <Ionicons name="chevron-forward" size={13} color={Colors.ink} />
                      </Text>
                    </TouchableOpacity>

                    {/* Block / Unblock Toggle */}
                    {!isPending && (
                      <TouchableOpacity
                        style={styles.blockBtn}
                        onPress={() => handleToggleBlock(cust)}
                        accessibilityRole="button"
                        accessibilityLabel={`${isBlocked ? 'Unblock' : 'Block'} ${cust.name}`}
                      >
                        <Text style={styles.blockBtnText}>
                          {isBlocked ? 'Unblock' : 'Block'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Pending Approval Hero Action (P14 / Sync row 2) */}
                  {isPending && (
                    <View style={styles.pendingActionWrap}>
                      <TouchableOpacity
                        style={styles.approveHeroBtn}
                        onPress={() => handleOpenPinModal(cust, true)}
                        accessibilityRole="button"
                        accessibilityLabel={`Approve ${cust.name} and set PIN`}
                      >
                        <Ionicons name="checkmark-circle" size={20} color={Colors.ink} />
                        <Text style={styles.approveHeroText}>
                          Approve & Set PIN (Done)
                        </Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* ─── P16 Customer Orders BottomSheet ──────────────────────────────── */}
      <BottomSheet
        ref={customerOrdersSheetRef}
        title={
          selectedUserForOrders
            ? `Orders: ${selectedUserForOrders.name}`
            : 'Customer Orders'
        }
        snapPoints={['65%', '90%']}
      >
        <View style={styles.sheetContent}>
          {selectedCustomerOrders.length === 0 ? (
            <EmptyState
              title="No orders placed"
              subtitle="This customer hasn't placed any orders yet."
            />
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.orderHistoryList}>
                {selectedCustomerOrders.map(order => (
                  <View key={order.id} style={styles.orderHistoryCard}>
                    <View style={styles.orderHistoryTop}>
                      <View>
                        <Text style={styles.orderHistoryNo}>Order #{order.orderNo}</Text>
                        <Text style={styles.orderHistoryDate}>
                          {order.createdAt?.toMillis
                            ? new Date(order.createdAt.toMillis()).toLocaleString()
                            : 'Recorded'}
                        </Text>
                      </View>
                      <StatusPill status={order.status} />
                    </View>

                    <View style={styles.divider} />

                    <View style={styles.orderHistoryItems}>
                      {order.items?.map((item, idx) => (
                        <View key={`${item.itemId}-${idx}`} style={styles.orderHistoryItemRow}>
                          <Text style={styles.orderHistoryItemName}>
                            {item.name} ({item.unit}) × {item.qty}
                          </Text>
                          <Text style={styles.orderHistoryItemPrice}>
                            ₹{item.lineTotal || item.qty * item.price}
                          </Text>
                        </View>
                      ))}
                    </View>

                    <View style={styles.orderHistoryBottom}>
                      <Text style={styles.orderHistoryAddress} numberOfLines={1}>
                        <Ionicons name="location-outline" size={12} color={Colors.inkSoft} /> {order.addressSnapshot?.locality || 'Chennai'}
                      </Text>
                      <Text style={styles.orderHistoryTotal}>₹{order.total} ({order.paymentMethod === 'upi_qr' ? 'UPI QR' : 'Cash'})</Text>
                    </View>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
        </View>
      </BottomSheet>

      {/* ─── PIN Setup / Reset Modal ───────────────────────────────────────── */}
      <Modal
        visible={!!pinModalUser}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPinModalUser(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              {isApproveMode ? 'Approve Customer & Set PIN' : 'Reset Customer PIN'}
            </Text>

            <Text style={styles.modalSub}>
              {isApproveMode
                ? `Set a one-time PIN for ${pinModalUser?.name} (+91 ${pinModalUser?.phone}). They must change it after signing in.`
                : `Set a one-time PIN for ${pinModalUser?.name}. They must change it after signing in.`}
            </Text>

            <Text style={styles.phoneText}>Phone (admin-assisted change, no SMS OTP)</Text>
              <TextInput value={newPhone} onChangeText={setNewPhone} keyboardType="phone-pad" maxLength={10} style={{ padding: Spacing.md, borderWidth: 1, borderColor: Colors.line }} />
              <TextInput
              style={styles.pinInputField}
              placeholder="e.g. 1234"
              placeholderTextColor={Colors.inkSoft}
              keyboardType="numeric"
              maxLength={4}
              value={pinInput}
              onChangeText={setPinInput}
              autoFocus
            />

            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setPinModalUser(null)}
                accessibilityRole="button"
                accessibilityLabel="Cancel PIN operation"
              >
                <Text style={styles.modalCancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSavePin}
                disabled={actionLoading || pinInput.length !== 4}
                accessibilityRole="button"
                accessibilityLabel={`${isApproveMode ? 'Approve' : 'Reset PIN'} for ${pinModalUser?.name}`}
              >
                <Text style={styles.modalSaveBtnText}>
                  {actionLoading ? 'Saving...' : isApproveMode ? 'Approve' : 'Reset PIN'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  // Role Switcher
  roleSwitcher: {
    flexDirection: 'row',
    backgroundColor: Colors.line,
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.sm,
    marginBottom: Spacing.sm,
    padding: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  roleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
  },
  roleTabActive: {
    backgroundColor: Colors.card,
    ...Shadow.card,
  },
  roleTabTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.inkSoft,
  },
  roleTabTxtActive: {
    color: Colors.brand700,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl * 3,
    gap: Spacing.lg,
  },
  stickyHeaderWrap: {
    backgroundColor: Colors.bg,
    marginHorizontal: -Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.sm,
    gap: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
    zIndex: 10,
    elevation: 3,
    shadowColor: Colors.black,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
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
  tabsRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.chip,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  tabBtnActive: {
    backgroundColor: Colors.brand700,
    borderColor: Colors.brand700,
  },
  tabBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  tabBtnTextActive: {
    color: Colors.white,
  },
  tabBadge: {
    backgroundColor: Colors.warning,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 1,
  },
  tabBadgeText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.heavy,
    color: Colors.white,
  },
  skeletonsWrap: {
    gap: Spacing.md,
  },
  profilesList: {
    gap: Spacing.lg,
  },
  profileCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  profileCardPending: {
    borderColor: Colors.warning,
    borderWidth: 1.5,
  },
  profileCardBlocked: {
    borderColor: Colors.danger,
    opacity: 0.75,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  custName: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  statusPillWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xxs,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
  },
  keyIconBtn: {
    minWidth: TouchTarget,
    minHeight: TouchTarget,
    borderRadius: TouchTarget / 2,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.line,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.line,
    marginVertical: Spacing.md,
  },
  contactRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  contactLeft: {
    flex: 1,
  },
  phoneText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  joinedText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  callSmallBtn: {
    minHeight: TouchTarget,
    backgroundColor: Colors.brandSoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.success,
    justifyContent: 'center',
  },
  callSmallBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
  addressBox: {
    backgroundColor: Colors.bg,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
    marginBottom: Spacing.md,
  },
  addressTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  addressLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.heavy,
    color: Colors.inkSoft,
    letterSpacing: 0.5,
  },
  openMapBtn: {
    minHeight: 32,
    backgroundColor: Colors.infoSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.xs,
    justifyContent: 'center',
  },
  openMapBtnText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
  },
  addressDetailsText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    lineHeight: 18,
  },
  gpsCoordsText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.brand700,
    marginTop: Spacing.xs,
  },
  statsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.accentSoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.accentLine,
  },
  statMetric: {
    flex: 1,
    alignItems: 'center',
  },
  statMetricVal: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.accentDark,
  },
  statMetricLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.accent,
    marginTop: 1,
    textTransform: 'uppercase',
  },
  metricDivider: {
    width: 1,
    height: 24,
    backgroundColor: Colors.accentLine,
  },
  actionsBar: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  viewOrdersBtn: {
    flex: 1,
    minHeight: TouchTarget,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewOrdersBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  blockBtn: {
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.button,
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  blockBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.danger,
  },
  pendingActionWrap: {
    marginTop: Spacing.sm,
  },
  approveHeroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.warning,
    paddingVertical: Spacing.md,
    borderRadius: Radius.button,
    gap: Spacing.xs,
    ...Shadow.card,
  },
  approveHeroText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  sheetContent: {
    padding: Spacing.lg,
  },
  orderHistoryList: {
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  orderHistoryCard: {
    backgroundColor: Colors.bg,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  orderHistoryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  orderHistoryNo: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  orderHistoryDate: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: 1,
  },
  orderHistoryItems: {
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  orderHistoryItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  orderHistoryItemName: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    flex: 1,
  },
  orderHistoryItemPrice: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  orderHistoryBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: Colors.line,
    paddingTop: Spacing.xs,
    marginTop: Spacing.xs,
  },
  orderHistoryAddress: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    flex: 1,
  },
  orderHistoryTotal: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.brand700,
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
    lineHeight: 18,
    marginBottom: Spacing.lg,
  },
  pinInputField: {
    backgroundColor: Colors.bg,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Colors.line,
    paddingVertical: Spacing.md,
    fontSize: FontSize.xl,
    fontFamily: Fonts.heavy,
    textAlign: 'center',
    letterSpacing: 10,
    color: Colors.ink,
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
    borderRadius: Radius.button,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  modalSaveBtn: {
    flex: 1.5,
    minHeight: TouchTarget,
    paddingVertical: Spacing.md,
    borderRadius: Radius.button,
    backgroundColor: Colors.brand700,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.heavy,
    color: Colors.white,
  },
  feeBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
  },
  feeBadge: {
    backgroundColor: Colors.surface2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  feeBadgeTxt: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
});
