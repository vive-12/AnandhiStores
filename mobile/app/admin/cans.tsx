// app/admin/cans.tsx — Water Can Tracking & Empty Can Recovery
import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Alert,
  Linking,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import RNBottomSheet from '@gorhom/bottom-sheet';
import { Colors, Spacing, Radius, FontSize, Shadow, StatusColors, Fonts, TouchTarget } from '../../theme';
import { useSession } from '../../hooks/useSession';
import { useCustomers } from '../../hooks/useCustomers';
import { useOnlineAgents } from '../../hooks/useAgents';
import { useRecoveryOrders } from '../../hooks/useOrders';
import { createOrder, getOrder, assignAgent } from '../../services/orders';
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

type CanTab = 'active' | 'customers' | 'history';

export default function CansOutsideScreen() {
  const { uid: adminUid, name: adminName } = useSession();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<CanTab>('active');
  const [assigning, setAssigning] = useState(false);

  // BottomSheet for assigning agent
  const assignSheetRef = useRef<RNBottomSheet>(null);
  const [targetCustomer, setTargetCustomer] = useState<User | null>(null);
  const [targetRecovery, setTargetRecovery] = useState<Order | null>(null);

  // Hooks
  const { customers, loading: customersLoading, error: customersError, refresh: refreshCustomers } = useCustomers();
  const { agents: onlineAgents, loading: agentsLoading, error: agentsError, refresh: refreshAgents } = useOnlineAgents();
  const { orders, loading: ordersLoading, error: ordersError, refresh: refreshRecoveries, loadMore: loadRecoveryHistory } = useRecoveryOrders();

  // Active recovery orders (placed, packed, out_for_delivery)
  const activeRecoveries = useMemo(() => {
    return orders.filter(
      o => o.type === 'recovery' && o.status !== 'delivered' && o.status !== 'cancelled',
    );
  }, [orders]);

  // Completed recovery runs (delivered empty cans)
  const completedRecoveries = useMemo(() => {
    return orders.filter(
      o => o.type === 'recovery' && o.status === 'delivered',
    );
  }, [orders]);

  // Map of active recovery cans per customer
  const activeRecoveryCansByCustomer = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const run of activeRecoveries) {
      if (run.customerId) {
        counts[run.customerId] = (counts[run.customerId] || 0) + Math.max(0, Number(run.pendingCansToCollect || 0));
      }
    }
    return counts;
  }, [activeRecoveries]);

  // Map of active recovery run per customer
  const activeRunByCustomerId = useMemo(() => {
    const map: Record<string, Order> = {};
    for (const run of activeRecoveries) {
      if (run.customerId && !map[run.customerId]) {
        map[run.customerId] = run;
      }
    }
    return map;
  }, [activeRecoveries]);

  // Outstanding cans customer holds that are NOT yet assigned to any recovery order
  const cansNotYetAssigned = useCallback((customer: User) => Math.max(
    0,
    Number(customer.pendingCans || 0) - (activeRecoveryCansByCustomer[customer.id] || 0),
  ), [activeRecoveryCansByCustomer]);

  // All customers who hold unreturned empty cans
  const customersHoldingCans = useMemo(() => {
    return customers.filter(c => Number(c.pendingCans || 0) > 0);
  }, [customers]);

  // Total cans currently with customers across town
  const totalCansOutside = useMemo(() => {
    const fromCustomers = customersHoldingCans.reduce((sum, c) => sum + Number(c.pendingCans || 0), 0);
    const fromActiveRuns = activeRecoveries.reduce((sum, r) => sum + Math.max(0, Number(r.pendingCansToCollect || 0)), 0);
    return Math.max(fromCustomers, fromActiveRuns);
  }, [customersHoldingCans, activeRecoveries]);

  // Open Assign Agent Sheet for customer
  const handleOpenAssignCustomer = (cust: User) => {
    Haptics.selectionAsync();
    setTargetCustomer(cust);
    setTargetRecovery(null);
    assignSheetRef.current?.expand();
  };

  // Open Reassign Agent Sheet for existing recovery run
  const handleOpenReassignRun = (rec: Order) => {
    Haptics.selectionAsync();
    setTargetCustomer(null);
    setTargetRecovery(rec);
    assignSheetRef.current?.expand();
  };

  // Select agent to perform collection
  const handleSelectAgent = async (agent: User) => {
    // Show confirmation dialog
    const confirmMessage = targetRecovery
      ? `Reassign recovery run to ${agent.name}?`
      : targetCustomer
      ? `Assign ${agent.name} to collect ${cansNotYetAssigned(targetCustomer)} cans from ${targetCustomer.name}?`
      : 'Assign this agent?';

    return new Promise<void>((resolve) => {
      Alert.alert(
        'Confirm Agent Assignment',
        confirmMessage,
        [
          { text: 'Cancel', onPress: () => resolve(), style: 'cancel' },
          {
            text: 'Assign',
            onPress: async () => {
              try {
                setAssigning(true);

                if (targetRecovery) {
                  // Reassign existing recovery run
                  await assignAgent({
                    orderId: targetRecovery.id,
                    order: targetRecovery,
                    agent: { uid: agent.id, name: agent.name, phone: agent.phone },
                    agentFee: 0,
                    customerId: targetRecovery.customerId,
                    adminUid: adminUid || 'admin',
                    oldAgentUid: targetRecovery.agentId,
                  });
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  showToast(`Recovery run reassigned to ${agent.name}`, 'success');
                } else if (targetCustomer) {
                  // Create a new recovery order
                  const cansCount = cansNotYetAssigned(targetCustomer);
                  if (cansCount <= 0) throw new Error('These cans are already on an active collection run.');
                  const recoveryId = await createOrder({
                    actor: {
                      uid: adminUid || 'admin',
                      role: 'admin',
                      name: adminName || 'Admin',
                    },
                    items: [],
                    addressSnapshot: {
                      door: targetCustomer.address?.door || '',
                      street: targetCustomer.address?.street || '',
                      locality: targetCustomer.address?.locality || '',
                      city: targetCustomer.address?.city || 'Chennai',
                      landmark: targetCustomer.address?.landmark || '',
                      lat: targetCustomer.address?.lat ?? null,
                      lng: targetCustomer.address?.lng ?? null,
                    },
                    customerId: targetCustomer.id,
                    customerName: targetCustomer.name,
                    customerPhone: targetCustomer.phone,
                    subtotal: 0,
                    deliveryFee: 0,
                    total: 0,
                    slot: { type: 'asap', label: 'Can Collection' },
                    notes: `Collect ${cansCount} empty 20L water cans`,
                    source: 'admin_manual',
                    adminUid: adminUid || 'admin',
                    type: 'recovery',
                    pendingCansToCollect: cansCount,
                  });

                  const recoveryOrder = await getOrder(recoveryId);
                  if (!recoveryOrder) throw new Error('Recovery run was created but could not be loaded for assignment.');
                  await assignAgent({
                    orderId: recoveryId,
                    order: recoveryOrder,
                    agent: { uid: agent.id, name: agent.name, phone: agent.phone },
                    agentFee: 0,
                    customerId: targetCustomer.id,
                    adminUid: adminUid || 'admin',
                    oldAgentUid: null,
                  });

                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  showToast(
                    `Can recovery run created and assigned to ${agent.name}!`,
                    'success',
                  );
                }

                assignSheetRef.current?.close();
                setTargetCustomer(null);
                setTargetRecovery(null);
              } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : 'Failed to assign agent';
                showToast(msg, 'error');
              } finally {
                setAssigning(false);
              }
              resolve();
            },
          },
        ]
      );
    });
  };

  const renderCustomerItem = ({ item }: { item: User }) => {
    const activeRun = activeRunByCustomerId[item.id];
    const unassignedCount = cansNotYetAssigned(item);
    const totalPending = Number(item.pendingCans || 0);

    return (
      <View style={s.card}>
        <View style={s.cardHeader}>
          <View style={s.cardHeaderMain}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' }}>
              <Text style={s.nameTxt} numberOfLines={1}>{item.name}</Text>
              {activeRun ? (
                <View style={[s.badgeActiveRun, { backgroundColor: Colors.infoSoft, borderColor: Colors.infoLine, borderWidth: 1 }]}>
                  <Text style={[s.badgeActiveRunTxt, { color: Colors.infoDark }]}>Run #{activeRun.orderNo}</Text>
                </View>
              ) : (
                <View style={[s.badgeActiveRun, { backgroundColor: Colors.warningSoft, borderColor: Colors.warningLine, borderWidth: 1 }]}>
                  <Text style={[s.badgeActiveRunTxt, { color: Colors.warningDark }]}>Unassigned</Text>
                </View>
              )}
            </View>
            <View style={s.metaRow}>
              <Ionicons name="call-outline" size={13} color={Colors.inkSoft} />
              <Text style={s.phoneTxt}>{item.phone}</Text>
            </View>
            <View style={s.metaRow}>
              <Ionicons name="location-outline" size={13} color={Colors.inkSoft} />
              <Text style={s.addrTxt} numberOfLines={2}>
                {[item.address?.door, item.address?.street, item.address?.locality]
                  .filter(Boolean)
                  .join(', ') || 'No address saved'}
              </Text>
            </View>
          </View>

          <View style={s.canBadge}>
            <Ionicons name="water" size={16} color={Colors.info} />
            <Text style={s.canBadgeNum}>{totalPending}</Text>
            <Text style={s.canBadgeTxt}>held</Text>
          </View>
        </View>

        {/* Collection status breakdown */}
        {activeRun ? (
          <View style={s.customerRunNotice}>
            <Ionicons name="bicycle" size={16} color={Colors.info} />
            <View style={{ flex: 1 }}>
              <Text style={s.customerRunNoticeTitle} numberOfLines={1}>
                Collection assigned to {activeRun.agentName || 'Agent'}
              </Text>
              <Text style={s.customerRunNoticeSub}>
                Status: {activeRun.status === 'out_for_delivery' ? 'Partner En Route' : 'Assigned (Pickup Pending)'}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={s.cardFooter}>
          <TouchableOpacity
            style={s.callBtn}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => Linking.openURL(`tel:${item.phone}`)}
            accessibilityRole="button"
            accessibilityLabel={`Call ${item.name} at ${item.phone}`}
          >
            <Ionicons name="call-outline" size={14} color={Colors.brand700} />
            <Text style={s.callBtnTxt}>Call</Text>
          </TouchableOpacity>

          {item.address?.lat && item.address?.lng ? (
            <TouchableOpacity
              style={s.mapBtn}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => openMapChoice(item.address?.lat, item.address?.lng, item.name)}
              accessibilityRole="button"
              accessibilityLabel={`Open maps for ${item.name}`}
            >
              <Ionicons name="navigate-outline" size={14} color={Colors.brand700} />
              <Text style={s.mapBtnTxt}>Maps</Text>
            </TouchableOpacity>
          ) : null}

          {activeRun ? (
            <TouchableOpacity
              style={s.reassignBtn}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => handleOpenReassignRun(activeRun)}
              accessibilityRole="button"
              accessibilityLabel={`Reassign agent for ${item.name}, run ${activeRun.orderNo}`}
            >
              <Ionicons name="swap-horizontal" size={14} color={Colors.warningDark} />
              <Text style={s.reassignBtnTxt}>Reassign Agent</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={s.assignBtn}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => handleOpenAssignCustomer(item)}
              accessibilityRole="button"
              accessibilityLabel={`Assign collection run for ${item.name}, ${cansNotYetAssigned(item)} cans`}
            >
              <Ionicons name="bicycle" size={14} color={Colors.white} />
              <Text style={s.assignBtnTxt}>Assign Collection Run</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const renderRecoveryItem = ({ item }: { item: Order }) => (
    <View style={[s.card, s.activeCard]}>
      <View style={s.cardHeader}>
        <View style={s.cardHeaderMain}>
          <View style={s.orderNoRow}>
            <Text style={s.nameTxt}>{item.orderNo}</Text>
            <StatusPill status={item.status} />
          </View>
          <Text style={s.customerSub} numberOfLines={1}>Customer: {item.customerName}</Text>
          <Text style={s.agentSub}>Collected {item.emptyCansCollected || 0} · Outstanding {item.pendingCansToCollect || 0}</Text>
          <Text style={s.agentSub}>
            Assigned Agent: <Text style={{ fontFamily: Fonts.bold }}>{item.agentName || 'Pending'}</Text>
          </Text>
          <View style={s.metaRow}>
            <Ionicons name="location-outline" size={13} color={Colors.inkSoft} />
            <Text style={s.addrTxt} numberOfLines={1}>
              {item.addressSnapshot?.locality || item.addressSnapshot?.street || 'Chennai'}
            </Text>
          </View>
        </View>

        <View style={s.canBadge}>
          <Ionicons name="water" size={16} color={Colors.info} />
          <Text style={s.canBadgeNum}>{item.pendingCansToCollect}</Text>
          <Text style={s.canBadgeTxt}>to collect</Text>
        </View>
      </View>

      <View style={s.cardFooter}>
        <TouchableOpacity
          style={s.callBtn}
          hitSlop={{ top: 4, bottom: 4 }}
          onPress={() => Linking.openURL(`tel:${item.customerPhone}`)}
          accessibilityRole="button"
          accessibilityLabel={`Call customer ${item.customerName}`}
        >
          <Ionicons name="call-outline" size={14} color={Colors.brand700} />
          <Text style={s.callBtnTxt}>Call Customer</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={s.mapBtn}
          hitSlop={{ top: 4, bottom: 4 }}
          onPress={() =>
            openMapChoice(
              item.addressSnapshot?.lat,
              item.addressSnapshot?.lng,
              item.customerName,
            )
          }
          accessibilityRole="button"
          accessibilityLabel={`Open maps for recovery run ${item.orderNo}, ${item.customerName}`}
        >
          <Ionicons name="navigate-outline" size={14} color={Colors.brand700} />
          <Text style={s.mapBtnTxt}>Maps</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={s.reassignBtn}
          hitSlop={{ top: 4, bottom: 4 }}
          onPress={() => handleOpenReassignRun(item)}
          accessibilityRole="button"
          accessibilityLabel={`Reassign agent for recovery run ${item.orderNo}`}
        >
          <Ionicons name="swap-horizontal" size={14} color={Colors.warningDark} />
          <Text style={s.reassignBtnTxt}>Reassign Agent</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderHistoryItem = ({ item }: { item: Order }) => {
    const deliveredTime = item.deliveredAt?.toMillis
      ? new Date(item.deliveredAt.toMillis()).toLocaleString('en-IN', {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Delivered';

    return (
      <View style={[s.card, { borderColor: Colors.line }]}>
        <View style={s.cardHeader}>
          <View style={s.cardHeaderMain}>
            <View style={s.orderNoRow}>
              <Text style={s.nameTxt}>{item.orderNo}</Text>
              <View style={[s.badgeActiveRun, { backgroundColor: Colors.successSoft, borderColor: Colors.successLine, borderWidth: 1 }]}>
                <Ionicons name="checkmark-circle" size={12} color={Colors.successDark} />
                <Text style={[s.badgeActiveRunTxt, { color: Colors.successDark }]}>Collected</Text>
              </View>
            </View>
            <Text style={s.customerSub} numberOfLines={1}>Customer: {item.customerName}</Text>
            <Text style={s.agentSub}>
              Collected by: <Text style={{ fontFamily: Fonts.bold }}>{item.agentName || 'Agent'}</Text>
            </Text>
            <View style={s.metaRow}>
              <Ionicons name="location-outline" size={13} color={Colors.inkSoft} />
              <Text style={s.addrTxt} numberOfLines={1}>
                {item.addressSnapshot?.locality || item.addressSnapshot?.street || 'Chennai'} • {deliveredTime}
              </Text>
            </View>
          </View>

          <View style={[s.canBadge, { backgroundColor: Colors.successSoft, borderColor: Colors.successLine }]}>
            <Ionicons name="water" size={16} color={Colors.success} />
            <Text style={[s.canBadgeNum, { color: Colors.successDark }]}>
              {item.emptyCansCollected ?? 0}
            </Text>
            <Text style={[s.canBadgeTxt, { color: Colors.successDark }]}>collected</Text>
          </View>
        </View>

        <View style={s.cardFooter}>
          {item.customerPhone ? (
            <TouchableOpacity
              style={s.callBtn}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => Linking.openURL(`tel:${item.customerPhone}`)}
              accessibilityRole="button"
              accessibilityLabel={`Call customer ${item.customerName} for completed recovery run ${item.orderNo}`}
            >
              <Ionicons name="call-outline" size={14} color={Colors.brand700} />
              <Text style={s.callBtnTxt}>Call Customer</Text>
            </TouchableOpacity>
          ) : null}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
            <Ionicons name="shield-checkmark-outline" size={14} color={Colors.successDark} />
            <Text style={{ fontSize: FontSize.xs, color: Colors.successDark, fontFamily: Fonts.medium }}>
              Returned to Store
            </Text>
          </View>
        </View>
      </View>
    );
  };

  const loading = customersLoading || ordersLoading || agentsLoading;
  const onRefresh = () => { refreshCustomers(); refreshRecoveries(); refreshAgents(); };

  return (
    <View style={s.container}>
      <ScreenHeader
        title="Water Can Tracking"
        subtitle="Collections stay open until all cans are returned"
      />

      {/* Hero Stats Card */}
      <View style={s.heroCard}>
        <View style={s.heroLeft}>
          <Text style={s.heroLabel}>Total Empty Cans in Market</Text>
          <Text style={s.heroCount}>{totalCansOutside}</Text>
          <View style={{ gap: Spacing.xs }}>
            <Text style={s.heroSub}>{customersHoldingCans.length} customer{customersHoldingCans.length !== 1 ? 's' : ''} holding cans</Text>
            <Text style={s.heroSub}>{activeRecoveries.length} active collection run{activeRecoveries.length !== 1 ? 's' : ''}</Text>
            <Text style={s.heroSub}>{completedRecoveries.length} recovered</Text>
          </View>
        </View>
        <Ionicons name="water" size={48} color={Colors.white} style={{ opacity: 0.85, marginLeft: Spacing.md }} />
      </View>

      {/* Segmented Tabs */}
      <View style={s.tabsRow}>
        <TouchableOpacity
          style={[s.tabItem, activeTab === 'active' && s.tabItemActive]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('active');
          }}
          accessibilityRole="tab"
          accessibilityLabel={`Active Recovery Runs, ${activeRecoveries.length} runs`}
          accessibilitySelected={activeTab === 'active'}
        >
          <Text
            style={[s.tabTxt, activeTab === 'active' && s.tabTxtActive]}
            numberOfLines={2}
          >
            Active Runs ({activeRecoveries.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.tabItem, activeTab === 'customers' && s.tabItemActive]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('customers');
          }}
          accessibilityRole="tab"
          accessibilityLabel={`Customers with Cans, ${customersHoldingCans.length} customers`}
          accessibilitySelected={activeTab === 'customers'}
        >
          <Text
            style={[s.tabTxt, activeTab === 'customers' && s.tabTxtActive]}
            numberOfLines={2}
          >
            Customers with Cans ({customersHoldingCans.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.tabItem, activeTab === 'history' && s.tabItemActive]}
          onPress={() => {
            Haptics.selectionAsync();
            setActiveTab('history');
          }}
          accessibilityRole="tab"
          accessibilityLabel={`Collection History, ${completedRecoveries.length} completed`}
          accessibilitySelected={activeTab === 'history'}
        >
          <Text
            style={[s.tabTxt, activeTab === 'history' && s.tabTxtActive]}
            numberOfLines={2}
          >
            History ({completedRecoveries.length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* List */}
      {ordersError || customersError || agentsError ? (
        <ErrorState
          message={`Could not load can recovery data. ${(ordersError || customersError || agentsError)?.message || ''}`}
          onRetry={onRefresh}
        />
      ) : loading ? (
        <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
          <CardSkeleton />
          <CardSkeleton />
        </View>
      ) : activeTab === 'active' ? (
        <FlatList
          data={activeRecoveries}
          keyExtractor={item => item.id}
          renderItem={renderRecoveryItem}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={Colors.brand700} />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Active Recovery Runs"
              subtitle="Empty can collection runs assigned to delivery agents will appear here."
            />
          }
        />
      ) : activeTab === 'customers' ? (
        <FlatList
          data={customersHoldingCans}
          keyExtractor={item => item.id}
          renderItem={renderCustomerItem}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={onRefresh}
              tintColor={Colors.brand700}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="All Cans Accounted For!"
              subtitle="No customers currently hold uncollected water cans."
            />
          }
        />
      ) : (
        <FlatList
          data={completedRecoveries}
          keyExtractor={item => item.id}
          renderItem={renderHistoryItem}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={Colors.brand700} />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Completed Collections Yet"
              subtitle="Delivered and recovered empty cans will be archived here."
            />
          }
        />
      )}

      {activeTab === 'history' && (
        <View style={{ paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md }}>
          <Button label="Load older collection history" variant="secondary" onPress={loadRecoveryHistory} />
        </View>
      )}
      {/* Agent Selection BottomSheet */}
      <BottomSheet
        ref={assignSheetRef}
        snapPoints={['50%', '80%']}
        title={
          targetRecovery
            ? `Reassign ${targetRecovery.orderNo}`
            : targetCustomer
            ? `Collect ${cansNotYetAssigned(targetCustomer)} Cans from ${targetCustomer.name}`
            : 'Select Agent'
        }
      >
        <View style={s.sheetContent}>
          <Text style={s.sheetSubtitle}>
            Select an online delivery partner to dispatch for this run:
          </Text>

          {onlineAgents.length === 0 ? (
            <View style={s.noAgentsBox}>
              <Ionicons name="bicycle" size={32} color={Colors.inkSoft} />
              <Text style={s.noAgentsTxt}>
                No delivery agents are currently ONLINE.
              </Text>
              <Text style={s.noAgentsSub}>
                Wait for an agent to toggle their status online in their app.
              </Text>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={s.agentList}>
                {onlineAgents.map(ag => (
                  <TouchableOpacity
                    key={ag.id}
                    style={s.agentRow}
                    onPress={() => handleSelectAgent(ag)}
                    disabled={assigning}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={`Assign ${ag.name}, phone ${ag.phone}`}
                  >
                    <View style={s.agentAvatar}>
                      <Text style={s.agentAvatarTxt}>
                        {ag.name ? ag.name.charAt(0).toUpperCase() : 'A'}
                      </Text>
                    </View>

                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.agentName} numberOfLines={1}>{ag.name}</Text>
                      <Text style={s.agentPhone}>{ag.phone}</Text>
                    </View>

                    <View style={s.dispatchPill}>
                      <Text style={s.dispatchPillTxt}>Dispatch ›</Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          )}
        </View>
      </BottomSheet>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  heroCard: {
    margin: Spacing.lg,
    backgroundColor: Colors.info,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    ...Shadow.card,
  },
  heroLeft: {
    flex: 1,
  },
  heroLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.onBrandSoft,
  },
  heroCount: {
    fontSize: FontSize.xxl,
    fontFamily: Fonts.heavy,
    color: Colors.white,
    marginVertical: Spacing.xxs,
  },
  heroSub: {
    fontSize: FontSize.xs,
    lineHeight: 16,
    fontFamily: Fonts.regular,
    color: Colors.onBrandSoft,
  },

  // Tabs
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  tabItem: {
    flex: 1,
    minHeight: 40,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: Colors.brand700,
  },
  tabTxt: {
    textAlign: 'center',
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  tabTxtActive: {
    color: Colors.brand900,
    fontFamily: Fonts.bold,
  },

  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxl * 2,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
    gap: Spacing.sm,
  },
  activeCard: {
    borderColor: Colors.infoLine,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  cardHeaderMain: {
    flex: 1,
    minWidth: 0,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xxs,
  },
  nameTxt: {
    flexShrink: 1,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  phoneTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  customerSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
    marginTop: Spacing.xxs,
  },
  agentSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  addrTxt: {
    flex: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  canBadge: {
    minWidth: 64,
    backgroundColor: Colors.infoSoft,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.infoLine,
  },
  canBadgeNum: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.info,
  },
  canBadgeTxt: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
  },
  orderNoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget - Spacing.sm,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.brand700,
    gap: Spacing.xs,
  },
  callBtnTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  assignBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget - Spacing.sm,
    backgroundColor: Colors.brand700,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
  },
  assignBtnTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  reassignBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget - Spacing.sm,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.warningLine,
    backgroundColor: Colors.warningSoft,
    gap: Spacing.xs,
  },
  reassignBtnTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.warningDark,
  },

  // Sheet
  sheetContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl * 2,
    gap: Spacing.md,
  },
  sheetSubtitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  noAgentsBox: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.xs,
  },
  noAgentsTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  noAgentsSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
  },
  agentList: {
    gap: Spacing.sm,
  },
  agentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget + Spacing.md,
    backgroundColor: Colors.bg,
    padding: Spacing.sm,
    borderRadius: Radius.button,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  agentAvatar: {
    width: 36,
    height: 36,
    borderRadius: Radius.chip,
    backgroundColor: Colors.brand900,
    justifyContent: 'center',
    alignItems: 'center',
  },
  agentAvatarTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  agentName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  agentPhone: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  dispatchPill: {
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
  },
  dispatchPillTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  badgeActiveRun: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
  },
  badgeActiveRunTxt: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
  },
  customerRunNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.infoSoft,
    borderRadius: Radius.button,
    padding: Spacing.sm,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.infoLine,
    marginTop: Spacing.xs,
  },
  customerRunNoticeTitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.infoDark,
  },
  customerRunNoticeSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.infoDark,
    marginTop: Spacing.xxs,
  },
  mapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget - Spacing.sm,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.card,
    gap: Spacing.xs,
  },
  mapBtnTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
});
