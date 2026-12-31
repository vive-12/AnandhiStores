// app/admin/agents.tsx — Delivery Agent Fleet & Performance
import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Linking,
  RefreshControl,
  ScrollView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import RNBottomSheet from '@gorhom/bottom-sheet';
import { Colors, Spacing, Radius, FontSize, Shadow, StatusColors, Fonts, TouchTarget, Motion } from '../../theme';
import { useSession } from '../../hooks/useSession';
import { useAgents } from '../../hooks/useAgents';
import { useStats } from '../../hooks/useStats';
import { useAdminOrders } from '../../hooks/useOrders';
import { createAgent, adminResetPin } from '../../services/auth';
import { deleteAgent } from '../../services/users';
import {
  ScreenHeader,
  Card,
  Button,
  BottomSheet,
  EmptyState,
  ErrorState,
  CardSkeleton,
  useToast,
} from '../../components/ui';
import type { User, Order } from '../../types';

interface AdminAgentsProps {
  showHeader?: boolean;
}

export default function AdminAgents({ showHeader = true }: AdminAgentsProps = {}) {
  const { uid: adminUid } = useSession();
  const { showToast } = useToast();

  const { agents, loading: agentsLoading, error: agentsError, refresh: refreshAgents } = useAgents();
  const { loading: statsLoading, refresh: refreshStats, getAgentPerformance } = useStats(30);
  const { orders, refresh: refreshOrders } = useAdminOrders();

  // Selected agent for detail sheet
  const [selectedAgent, setSelectedAgent] = useState<User | null>(null);
  const detailSheetRef = useRef<RNBottomSheet>(null);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPin, setNewPin] = useState('');
  const [creating, setCreating] = useState(false);

  const [resetModalAgent, setResetModalAgent] = useState<User | null>(null);
  const [resetPinValue, setResetPinValue] = useState('');
  const [resetting, setResetting] = useState(false);
  const [deletingAgentId, setDeletingAgentId] = useState<string | null>(null);

  // Map active orders by agentId
  const activeOrdersByAgent = useMemo(() => {
    const map = new Map<string, Order[]>();
    for (const order of orders) {
      if (
        order.agentId &&
        ['placed', 'packed', 'out_for_delivery'].includes(order.status)
      ) {
        const list = map.get(order.agentId) || [];
        list.push(order);
        map.set(order.agentId, list);
      }
    }
    return map;
  }, [orders]);

  // Map delivered orders by agentId (for detail sheet)
  const deliveredOrdersByAgent = useMemo(() => {
    const map = new Map<string, Order[]>();
    for (const order of orders) {
      if (order.agentId && order.status === 'delivered') {
        const list = map.get(order.agentId) || [];
        list.push(order);
        map.set(order.agentId, list);
      }
    }
    return map;
  }, [orders]);

  // Overall fleet stats
  const fleetSummary = useMemo(() => {
    const total = agents.length;
    let onlineCount = 0;
    let freeCount = 0;
    let totalActiveOrders = 0;

    for (const ag of agents) {
      const activeCount = activeOrdersByAgent.get(ag.id)?.length || 0;
      totalActiveOrders += activeCount;
      if (ag.isOnline) {
        onlineCount++;
        if (activeCount === 0) freeCount++;
      }
    }

    return { total, onlineCount, freeCount, totalActiveOrders };
  }, [agents, activeOrdersByAgent]);

  // Open detail sheet
  const handleOpenDetail = (agent: User) => {
    Haptics.selectionAsync();
    setSelectedAgent(agent);
    detailSheetRef.current?.expand();
  };

  // Call Agent
  const handleCall = (phone: string) => {
    Linking.openURL(`tel:${phone}`).catch(() => {
      showToast('Could not open phone dialer', 'error');
    });
  };

  // Create Agent
  const handleCreateAgent = async () => {
    const trimmedName = newName.trim();
    const trimmedPhone = newPhone.trim();

    if (!trimmedName) {
      showToast('Please enter agent name', 'error');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(trimmedPhone)) {
      showToast('Enter valid 10-digit phone number (starts with 6-9)', 'error');
      return;
    }
    if (!/^\d{4}$/.test(newPin)) {
      showToast('PIN must be exactly 4 digits', 'error');
      return;
    }

    try {
      setCreating(true);
      await createAgent({
        name: trimmedName,
        phone: trimmedPhone,
        pin: newPin,
        adminUid: adminUid || 'admin',
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast('Agent added successfully!', 'success');
      setShowAddModal(false);
      setNewName('');
      setNewPhone('');
      setNewPin('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create agent';
      showToast(msg, 'error');
    } finally {
      setCreating(false);
    }
  };

  // Reset PIN
  const handleResetPin = async () => {
    if (!resetModalAgent) return;
    if (!/^\d{4}$/.test(resetPinValue)) {
      showToast('PIN must be exactly 4 digits', 'error');
      return;
    }

    // Show confirmation dialog
    Alert.alert(
      'Reset Agent PIN',
      `Reset ${resetModalAgent.name}'s PIN to ${resetPinValue}? They will need to change it at their next sign-in.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset PIN',
          style: 'destructive',
          onPress: async () => {
            try {
              setResetting(true);
              await adminResetPin(resetModalAgent.id, resetModalAgent.phone, resetPinValue);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              showToast(`PIN reset for ${resetModalAgent.name}`, 'success');
              setResetModalAgent(null);
              setResetPinValue('');
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Failed to reset PIN';
              showToast(msg, 'error');
            } finally {
              setResetting(false);
            }
          },
        },
      ],
    );
  };

  // Delete Agent
  const handleDeleteAgent = (agent: User) => {
    // Safety check: ensure agent has no active unfulfilled delivery runs
    const activeOrders = activeOrdersByAgent.get(agent.id) || [];
    if (activeOrders.length > 0) {
      Alert.alert(
        'Cannot Delete Agent',
        `${agent.name} currently has ${activeOrders.length} active delivery run${activeOrders.length > 1 ? 's' : ''} in progress (#${activeOrders.map(o => o.orderNo).slice(0, 3).join(', ')}). Please reassign or complete these orders before deleting this agent.`,
        [{ text: 'OK' }],
      );
      return;
    }

    Alert.alert(
      'Permanently Remove Delivery Agent',
      `Permanently delete ${agent.name} (${agent.phone})? This cannot be undone. Their delivered order history and revenue stats will be preserved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove Agent',
          style: 'destructive',
          onPress: async () => {
            try {
              setDeletingAgentId(agent.id);
              await deleteAgent(agent.id, agent.phone);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              detailSheetRef.current?.close();
              setSelectedAgent(null);
              showToast(`Agent ${agent.name} deactivated successfully`, 'success');
              refreshAgents();
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Failed to delete agent';
              showToast(msg, 'error');
            } finally {
              setDeletingAgentId(null);
            }
          },
        },
      ],
    );
  };

  const renderAgentItem = ({ item }: { item: User }) => {
    const perf = getAgentPerformance(item.id);
    const activeOrders = activeOrdersByAgent.get(item.id) || [];
    const activeCount = activeOrders.length;

    let statusText = 'Offline';
    let statusBg: string = Colors.line;
    let statusColor: string = Colors.inkSoft;

    if (item.isOnline) {
      if (activeCount === 0) {
        statusText = 'Free (Online)';
        statusBg = Colors.successSoft;
        statusColor = Colors.successDark;
      } else {
        statusText = `${activeCount} Active Order${activeCount > 1 ? 's' : ''}`;
        statusBg = Colors.warningSoft;
        statusColor = Colors.warningDark;
      }
    }

    return (
      <TouchableOpacity
        style={s.agentCard}
        onPress={() => handleOpenDetail(item)}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${item.phone}, ${statusText}`}
      >
        {/* Card Header */}
        <View style={s.cardHeader}>
          <View style={s.avatarWrap}>
            <View style={[s.avatar, item.isOnline && s.avatarOnline]}>
              <Text style={s.avatarText}>
                {item.name ? item.name.charAt(0).toUpperCase() : 'A'}
              </Text>
            </View>
            <View style={s.agentMeta}>
              <Text style={s.agentName} numberOfLines={1}>{item.name}</Text>
              <Text style={s.agentPhone} numberOfLines={1}>{item.phone}</Text>
            </View>
          </View>

          {/* Status Badge */}
          <View style={[s.statusBadge, { backgroundColor: statusBg }]}>
            <View
              style={[
                s.statusDot,
                { backgroundColor: item.isOnline ? Colors.success : Colors.inkSoft },
              ]}
            />
            <Text
              style={[s.statusBadgeText, { color: statusColor }]}
              numberOfLines={1}
              accessibilityLabel={`Status: ${statusText}`}
            >
              {statusText}
            </Text>
          </View>
        </View>

        {/* Real Metrics Strip */}
        <View style={s.metricsRow}>
          <View style={s.metricBox}>
            <Text style={s.metricVal}>{perf.todayDeliveries}</Text>
            <Text style={s.metricLabel}>Today</Text>
          </View>
          <View style={s.metricDivider} />
          <View style={s.metricBox}>
            <Text style={s.metricVal}>{perf.weeklyDeliveries}</Text>
            <Text style={s.metricLabel}>7 Days</Text>
          </View>
          <View style={s.metricDivider} />
          <View style={s.metricBox}>
            <Text style={s.metricVal}>{perf.monthlyDeliveries}</Text>
            <Text style={s.metricLabel}>30 Days</Text>
          </View>
          <View style={s.metricDivider} />
          <View style={s.metricBox}>
            <Text style={[s.metricVal, { color: Colors.brand700 }]}>
              ₹{perf.todayCash}
            </Text>
            <Text style={s.metricLabel}>Cash Today</Text>
          </View>
        </View>

        {/* Quick Action Footer */}
        <View style={s.cardFooter}>
          <TouchableOpacity
            style={s.footerCallBtn}
            onPress={() => handleCall(item.phone)}
            accessibilityRole="button"
            accessibilityLabel={`Call ${item.name}`}
            hitSlop={{ top: 4, bottom: 4 }}
          >
            <Ionicons name="call-outline" size={15} color={Colors.brand700} />
            <Text style={s.footerCallTxt}>Call</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.footerResetBtn}
            onPress={() => {
              setResetModalAgent(item);
              setResetPinValue('');
            }}
            accessibilityRole="button"
            accessibilityLabel={`Reset PIN for ${item.name}`}
            hitSlop={{ top: 4, bottom: 4 }}
          >
            <Ionicons name="key-outline" size={15} color={Colors.warningDark} />
            <Text style={s.footerResetTxt}>Reset PIN</Text>
          </TouchableOpacity>

          <View style={s.detailHint}>
            <Text style={s.detailHintTxt}>Details</Text>
            <Ionicons name="chevron-forward" size={14} color={Colors.inkSoft} />
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const selectedAgentPerf = selectedAgent
    ? getAgentPerformance(selectedAgent.id)
    : null;

  const selectedAgentDeliveries = selectedAgent
    ? deliveredOrdersByAgent.get(selectedAgent.id) || []
    : [];

  return (
    <View style={s.container}>
      {showHeader && (
        <ScreenHeader
          title="Delivery Fleet"
          subtitle="Manage agents, verify cash & track runs"
        />
      )}

      {/* Fleet Summary Strip */}
      <View style={s.summaryStrip}>
        <View style={s.summaryItem}>
          <Text style={s.summaryVal}>{fleetSummary.total}</Text>
          <Text style={s.summaryLabel}>Total Fleet</Text>
        </View>
        <View style={s.summaryDiv} />
        <View style={s.summaryItem}>
          <Text style={[s.summaryVal, { color: Colors.success }]}>
            {fleetSummary.onlineCount}
          </Text>
          <Text style={s.summaryLabel}>Online</Text>
        </View>
        <View style={s.summaryDiv} />
        <View style={s.summaryItem}>
          <Text style={[s.summaryVal, { color: Colors.brand700 }]}>
            {fleetSummary.freeCount}
          </Text>
          <Text style={s.summaryLabel}>Free Now</Text>
        </View>
        <View style={s.summaryDiv} />
        <View style={s.summaryItem}>
          <Text style={[s.summaryVal, { color: Colors.ink }]}>
            {fleetSummary.totalActiveOrders}
          </Text>
          <Text style={s.summaryLabel}>Active Runs</Text>
        </View>
      </View>

      {/* Add Agent Bar */}
      <View style={s.actionBar}>
        <Text style={s.fleetCountText} numberOfLines={1}>
          {agents.length} Registered Agent{agents.length !== 1 ? 's' : ''}
        </Text>
        <TouchableOpacity
          style={s.addBtn}
          onPress={() => setShowAddModal(true)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Add new delivery agent"
        >
          <Ionicons name="person-add-outline" size={16} color={Colors.white} />
          <Text style={s.addBtnText}>Add Agent</Text>
        </TouchableOpacity>
      </View>

      {/* Agents List */}
      {agentsError ? <ErrorState message={agentsError.message} onRetry={refreshAgents} /> : agentsLoading ? (
        <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </View>
      ) : (
        <FlatList
          data={agents}
          keyExtractor={item => item.id}
          renderItem={renderAgentItem}
          contentContainerStyle={s.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={statsLoading}
              onRefresh={() => { refreshStats(); refreshAgents(); refreshOrders(); }}
              tintColor={Colors.brand700}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No Delivery Agents"
              subtitle="Add your first delivery agent to start assigning and delivering orders."
              actionLabel="+ Add New Agent"
              onAction={() => setShowAddModal(true)}
            />
          }
        />
      )}

      {/* Agent Detail Sheet */}
      <BottomSheet
        ref={detailSheetRef}
        snapPoints={['55%', '85%']}
        title={selectedAgent ? `${selectedAgent.name}'s Profile` : 'Agent Details'}
        onClose={() => setSelectedAgent(null)}
      >
        {selectedAgent && selectedAgentPerf && (
          <ScrollView
            style={s.sheetScroll}
            contentContainerStyle={s.sheetScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Agent Header Card */}
            <View style={s.sheetHeader}>
              <View style={s.sheetAvatarWrap}>
                <View style={[s.sheetAvatar, selectedAgent.isOnline && s.avatarOnline]}>
                  <Text style={s.sheetAvatarTxt}>
                    {selectedAgent.name ? selectedAgent.name.charAt(0).toUpperCase() : 'A'}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.sheetName} numberOfLines={1}>{selectedAgent.name}</Text>
                  <Text style={s.sheetPhone} numberOfLines={1}>{selectedAgent.phone}</Text>
                </View>
              </View>

              <View style={s.sheetActionRow}>
                <TouchableOpacity
                  style={s.sheetActionBtn}
                  onPress={() => handleCall(selectedAgent.phone)}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${selectedAgent.name}`}
                >
                  <Ionicons name="call" size={15} color={Colors.brand700} />
                  <Text style={s.sheetActionTxt}>Call</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[s.sheetActionBtn, { borderColor: Colors.warningLine, backgroundColor: Colors.warningSoft }]}
                  onPress={() => {
                    detailSheetRef.current?.close();
                    setResetModalAgent(selectedAgent);
                    setResetPinValue('');
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Reset PIN for ${selectedAgent.name}`}
                >
                  <Ionicons name="key" size={15} color={Colors.warningDark} />
                  <Text style={[s.sheetActionTxt, { color: Colors.warningDark }]} numberOfLines={1}>Reset PIN</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[s.sheetActionBtn, { borderColor: Colors.dangerLine, backgroundColor: Colors.dangerSoft }]}
                  onPress={() => handleDeleteAgent(selectedAgent)}
                  disabled={deletingAgentId === selectedAgent.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Delete ${selectedAgent.name}`}
                >
                  <Ionicons name="trash-outline" size={15} color={Colors.danger} />
                  <Text style={[s.sheetActionTxt, { color: Colors.dangerDark }]}>Delete</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Performance Card */}
            <Card style={s.sheetPerfCard}>
              <Text style={s.sheetPerfTitle}>Live Performance Breakdown</Text>

              <View style={s.sheetPerfGrid}>
                <View style={s.sheetPerfItem}>
                  <Text style={s.sheetPerfLabel}>Cash Collected (Today)</Text>
                  <Text style={[s.sheetPerfVal, { color: Colors.brand700 }]}>
                    ₹{selectedAgentPerf.todayCash.toLocaleString('en-IN')}
                  </Text>
                </View>

                <View style={s.sheetPerfItem}>
                  <Text style={s.sheetPerfLabel}>Today Deliveries</Text>
                  <Text style={s.sheetPerfVal}>{selectedAgentPerf.todayDeliveries}</Text>
                </View>

                <View style={s.sheetPerfItem}>
                  <Text style={s.sheetPerfLabel}>Past 7 Days</Text>
                  <Text style={s.sheetPerfVal}>{selectedAgentPerf.weeklyDeliveries}</Text>
                </View>

                <View style={s.sheetPerfItem}>
                  <Text style={s.sheetPerfLabel}>Past 30 Days</Text>
                  <Text style={s.sheetPerfVal}>{selectedAgentPerf.monthlyDeliveries}</Text>
                </View>
              </View>
            </Card>

            {/* Recent Deliveries Section */}
            <View style={s.recentSection}>
              <Text style={s.recentSectionTitle}>Recent Deliveries</Text>
              {selectedAgentDeliveries.length === 0 ? (
                <View style={s.emptyDeliveriesBox}>
                  <Ionicons name="cube-outline" size={28} color={Colors.inkSoft} />
                  <Text style={s.emptyDeliveriesText}>No delivered orders on record yet</Text>
                </View>
              ) : (
                <View style={s.deliveriesList}>
                  {selectedAgentDeliveries.slice(0, 15).map(o => (
                    <View key={o.id} style={s.deliveryRow}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.deliveryOrderNo}>{o.orderNo}</Text>
                        <Text style={s.deliveryCustomer} numberOfLines={1}>
                          {o.customerName} {o.addressSnapshot?.locality ? `• ${o.addressSnapshot.locality}` : ''}
                        </Text>
                        {o.deliveredAt && (
                          <Text style={s.deliveryTime}>
                            {new Date(
                              o.deliveredAt.toMillis ? o.deliveredAt.toMillis() : Date.now()
                            ).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </Text>
                        )}
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={s.deliveryTotal}>₹{o.total}</Text>
                        <Text style={s.deliveryCodBadge}>COD</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {/* Danger Zone: Delete Agent */}
            <View style={s.dangerZone}>
              <View style={s.dangerZoneHeader}>
                <Ionicons name="warning-outline" size={16} color={Colors.danger} />
                <Text style={s.dangerZoneTitle}>Danger Zone</Text>
              </View>
              <Text style={s.dangerZoneDesc}>
                Deleting this delivery agent will permanently remove them from the active fleet. Their past delivered order history and revenue stats will be safely preserved.
              </Text>
              <TouchableOpacity
                style={s.deleteAgentBtn}
                onPress={() => handleDeleteAgent(selectedAgent)}
                disabled={deletingAgentId === selectedAgent.id}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Delete delivery agent ${selectedAgent.name}`}
              >
                <Ionicons name="trash-outline" size={16} color={Colors.white} />
                <Text style={s.deleteAgentBtnText}>
                  {deletingAgentId === selectedAgent.id ? 'Deleting Agent...' : 'Delete Delivery Agent'}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        )}
      </BottomSheet>

      {/* Add Agent Modal */}
      <Modal
        visible={showAddModal}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setShowAddModal(false)}
      >
        <KeyboardAvoidingView
          style={s.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Add Delivery Agent</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={Colors.inkSoft} />
              </TouchableOpacity>
            </View>

            <Text style={s.modalSubtitle}>
              Agents sign in with their phone and a one-time PIN. They must change it at first sign-in.
            </Text>

            <View style={s.inputGroup}>
              <Text style={s.inputLabel}>Agent Full Name</Text>
              <TextInput
                style={s.textInput}
                placeholder="e.g. Ramesh Kumar"
                placeholderTextColor={Colors.inkSoft}
                value={newName}
                onChangeText={setNewName}
                accessibilityLabel="Agent full name input"
                accessibilityHint="Enter the delivery agent's full name"
              />
            </View>

            <View style={s.inputGroup}>
              <Text style={s.inputLabel}>Phone Number</Text>
              <TextInput
                style={s.textInput}
                placeholder="10-digit mobile number"
                placeholderTextColor={Colors.inkSoft}
                keyboardType="phone-pad"
                maxLength={10}
                value={newPhone}
                onChangeText={setNewPhone}
                accessibilityLabel="Phone number input"
                accessibilityHint="Enter 10-digit mobile number starting with 6-9"
              />
            </View>

            <View style={s.inputGroup}>
              <Text style={s.inputLabel}>Initial 4-Digit PIN</Text>
              <TextInput
                style={[s.textInput, { letterSpacing: 8, textAlign: 'center' }]}
                placeholder="••••"
                placeholderTextColor={Colors.inkSoft}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={4}
                value={newPin}
                onChangeText={setNewPin}
                accessibilityLabel="PIN input"
                accessibilityHint="Enter 4-digit PIN"
              />
            </View>

            <View style={s.modalBtnRow}>
              <Button
                label={creating ? 'Creating...' : 'Create Agent'}
                onPress={handleCreateAgent}
                loading={creating}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Reset PIN Modal */}
      <Modal
        visible={!!resetModalAgent}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setResetModalAgent(null)}
      >
        <KeyboardAvoidingView
          style={s.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={s.modalContent}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Reset Agent PIN</Text>
              <TouchableOpacity onPress={() => setResetModalAgent(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={Colors.inkSoft} />
              </TouchableOpacity>
            </View>

            <Text style={s.modalSubtitle}>
              Set a one-time PIN for {resetModalAgent?.name} ({resetModalAgent?.phone}). They must change it at next sign-in.
            </Text>

            <View style={s.inputGroup}>
              <Text style={s.inputLabel}>New 4-Digit PIN</Text>
              <TextInput
                style={[s.textInput, { letterSpacing: 8, textAlign: 'center', fontSize: FontSize.xl }]}
                placeholder="••••"
                placeholderTextColor={Colors.inkSoft}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={4}
                value={resetPinValue}
                onChangeText={setResetPinValue}
                autoFocus
                accessibilityLabel="New PIN input"
                accessibilityHint="Enter 4-digit PIN for agent"
              />
            </View>

            <View style={s.modalBtnRow}>
              <Button
                label={resetting ? 'Updating...' : 'Update PIN'}
                onPress={handleResetPin}
                loading={resetting}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },

  // Summary strip
  summaryStrip: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.line,
  },
  summaryItem: {
    flex: 1,
    alignItems: 'center',
  },
  summaryVal: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  summaryLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  summaryDiv: {
    width: 1,
    height: 24,
    backgroundColor: Colors.line,
    alignSelf: 'center',
  },

  // Action bar
  actionBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  fleetCountText: {
    flexShrink: 1,
    marginRight: Spacing.sm,
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    minHeight: TouchTarget,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
  },
  addBtnText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },

  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxl * 2,
  },

  // Agent Card
  agentCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
    gap: Spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  avatarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.bg,
    borderWidth: 2,
    borderColor: Colors.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarOnline: {
    borderColor: Colors.success,
  },
  avatarText: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.brand900,
  },
  agentMeta: {
    flex: 1,
    minWidth: 0,
  },
  agentName: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  agentPhone: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
    flexShrink: 1,
    maxWidth: '50%',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    flexShrink: 1,
  },

  // Metrics
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bg,
    borderRadius: Radius.button,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
  },
  metricBox: {
    flex: 1,
    alignItems: 'center',
  },
  metricVal: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  metricLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  metricDivider: {
    width: 1,
    height: 20,
    backgroundColor: Colors.line,
  },

  // Footer
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  footerCallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.sm,
  },
  footerCallTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
  footerResetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.sm,
  },
  footerResetTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.warningDark,
  },
  detailHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
  },
  detailHintTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },

  // Sheet
  sheetScroll: {
    flex: 1,
  },
  sheetScrollContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl * 2,
    gap: Spacing.lg,
  },
  sheetHeader: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.line,
    gap: Spacing.md,
  },
  sheetAvatarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  sheetAvatar: {
    width: 48,
    height: 48,
    borderRadius: Radius.sheet,
    backgroundColor: Colors.bg,
    borderWidth: 2,
    borderColor: Colors.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetAvatarTxt: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.brand900,
  },
  sheetName: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  sheetPhone: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  sheetActionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  sheetActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    minHeight: TouchTarget,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Colors.brandLine,
    backgroundColor: Colors.brandSoft,
    gap: Spacing.xs,
  },
  sheetActionTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  sheetPerfCard: {
    padding: Spacing.md,
  },
  sheetPerfTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    marginBottom: Spacing.sm,
  },
  sheetPerfGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  sheetPerfItem: {
    width: '48%',
    backgroundColor: Colors.bg,
    padding: Spacing.sm,
    borderRadius: Radius.button,
  },
  sheetPerfLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  sheetPerfVal: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    marginTop: Spacing.xxs,
  },

  // Recent deliveries
  recentSection: {
    gap: Spacing.sm,
  },
  recentSectionTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  emptyDeliveriesBox: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.xs,
  },
  emptyDeliveriesText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  deliveriesList: {
    gap: Spacing.xs,
  },
  deliveryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.card,
    padding: Spacing.sm,
    borderRadius: Radius.button,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  deliveryOrderNo: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  deliveryCustomer: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  deliveryTime: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  deliveryTotal: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
  deliveryCodBadge: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
    color: Colors.warningDark,
    marginTop: Spacing.xxs,
  },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalContent: {
    width: '100%',
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.xl,
    gap: Spacing.md,
    ...Shadow.card,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  modalSubtitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  inputGroup: {
    gap: Spacing.xs,
  },
  inputLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  textInput: {
    borderWidth: 1,
    borderColor: Colors.line,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    minHeight: TouchTarget,
    fontSize: FontSize.md,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    backgroundColor: Colors.bg,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  dangerZone: {
    marginTop: Spacing.xl,
    padding: Spacing.md,
    borderRadius: Radius.card,
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.dangerLine,
    gap: Spacing.xs,
  },
  dangerZoneHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  dangerZoneTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.dangerDark,
  },
  dangerZoneDesc: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    lineHeight: 18,
    marginBottom: Spacing.xs,
  },
  deleteAgentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.danger,
    paddingVertical: Spacing.md,
    minHeight: TouchTarget,
    borderRadius: Radius.button,
    elevation: 3,
    shadowColor: Colors.danger,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  deleteAgentBtnText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
});
