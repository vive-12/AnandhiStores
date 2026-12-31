// app/agent/delivery/[id].tsx — Active Delivery Run & Status Actions
import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
  Platform,
  Modal,
  Image,
  KeyboardAvoidingView,
} from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Colors, Spacing, Radius, FontSize, Fonts, Shadow, StatusColors, TouchTarget, Type } from '../../../theme';
import { useSession } from '../../../hooks/useSession';
import { useQRCodes } from '../../../hooks/useQRCodes';
import { listenOrder, transitionOrder, updateOrderChecklist } from '../../../services/orders';
import { openMapChoice } from '../../../utils/openMap';
import {
  Card,
  StatusPill,
  Button,
  SwipeToConfirm,
  EmptyState,
  CardSkeleton,
  useToast,
} from '../../../components/ui';
import type { Order, Actor, PaymentMethod, QRCodeItem } from '../../../types';

export default function ActiveDeliveryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { uid, name: sessionName } = useSession();
  const { showToast } = useToast();
  const { defaultQR } = useQRCodes();
  const [selectedQR, setSelectedQR] = useState<QRCodeItem | null>(null);
  const paymentQR = selectedQR || defaultQR;

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [updating, setUpdating] = useState(false);

  // Item checklist
  const [checkedItems, setCheckedItems] = useState<Record<number, boolean>>({});

  // Empty cans tracking
  const [emptyCansCollected, setEmptyCansCollected] = useState(0);

  // Delivery confirmation & QR modal
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [deliveryPaymentMethod, setDeliveryPaymentMethod] = useState<PaymentMethod>('cash');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    setOrder(null);
    setCheckedItems({});
    setEmptyCansCollected(0);
    setSelectedQR(null);

    // Load cached checklist from AsyncStorage immediately
    AsyncStorage.getItem(`@order_checklist_${id}`)
      .then(raw => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            const loaded: Record<string | number, boolean> = {};
            Object.entries(parsed).forEach(([k, v]) => {
              loaded[k] = Boolean(v);
              const numKey = Number(k);
              if (!isNaN(numKey)) loaded[numKey] = Boolean(v);
            });
            setCheckedItems(loaded);
          } catch (_) {}
        }
      })
      .catch(() => {});

    const unsub = listenOrder(
      id,
      orderData => {
        setOrder(orderData);

        if (orderData?.checkedItems) {
          const loaded: Record<string | number, boolean> = {};
          Object.entries(orderData.checkedItems).forEach(([k, v]) => {
            loaded[k] = Boolean(v);
            const numKey = Number(k);
            if (!isNaN(numKey)) loaded[numKey] = Boolean(v);
          });
          setCheckedItems(loaded);
          AsyncStorage.setItem(`@order_checklist_${id}`, JSON.stringify(loaded)).catch(() => {});
        }
        setLoading(false);
      },
      err => {
        console.error('Error listening to order:', err);
        setError(err);
        setLoading(false);
      },
    );

    return unsub;
  }, [id]);

  const actor: Actor = useMemo(() => ({
    uid: uid || 'agent',
    role: 'agent',
    name: sessionName || 'Delivery Agent',
  }), [uid, sessionName]);

  // Check if order contains water cans
  const hasWaterCans = useMemo(() => {
    if (!order) return false;
    if (order.type === 'recovery') return true;
    return (order.items || []).some(
      i =>
        i.isWaterCan === true || i.unit?.toLowerCase() === 'can',
    );
  }, [order]);

  const totalCansDelivered = useMemo(() => {
    if (!order || !order.items) return 0;
    return order.items
      .filter(
        i =>
          i.isWaterCan === true || i.unit?.toLowerCase() === 'can',
      )
      .reduce((sum, i) => sum + i.qty, 0);
  }, [order]);

  // Upper limit on empty cans customer can return (based on cans placed in order or pending recovery cans)
  const maxReturnLimit = useMemo(() => {
    if (!order) return 0;
    if (order.type === 'recovery') {
      return order.pendingCansToCollect || 1;
    }
    return totalCansDelivered;
  }, [order, totalCansDelivered]);

  // Keep empty cans collected strictly clamped within [0, maxReturnLimit]
  useEffect(() => {
    if (maxReturnLimit > 0 && emptyCansCollected > maxReturnLimit) {
      setEmptyCansCollected(maxReturnLimit);
    }
  }, [maxReturnLimit, emptyCansCollected]);

  // Call customer
  const handleCall = () => {
    if (!order?.customerPhone) return;
    Linking.openURL(`tel:${order.customerPhone}`).catch(() => {
      showToast('Could not open phone dialer', 'error');
    });
  };

  // Open in Maps
  const handleOpenMaps = () => {
    if (!order) return;
    const lat = order.addressSnapshot?.lat ?? null;
    const lng = order.addressSnapshot?.lng ?? null;
    const label = `${order.customerName}, ${order.addressSnapshot?.street || ''}`;
    openMapChoice(lat, lng, label);
  };

  // Total checklist items required for retail orders
  const checklistItems = useMemo(() => {
    return order?.items || [];
  }, [order?.items]);

  const totalChecklistCount = checklistItems.length;

  const checkedCount = useMemo(() => {
    if (!checklistItems.length) return 0;
    return checklistItems.filter((_, idx) => !!checkedItems[idx] || !!(checkedItems as any)[String(idx)]).length;
  }, [checklistItems, checkedItems]);

  const allChecklistItemsChecked = useMemo(() => {
    // Recovery orders do not have product checklist items
    if (order?.type === 'recovery') return true;
    if (totalChecklistCount === 0) return true;
    return checkedCount >= totalChecklistCount;
  }, [order?.type, totalChecklistCount, checkedCount]);

  // Toggle item checklist (persisted to AsyncStorage & Firestore, editable ONLY before delivered)
  const toggleItemCheck = async (idx: number) => {
    if (isDelivered) {
      showToast('Order is delivered. Checklist is locked.', 'info');
      return;
    }
    Haptics.selectionAsync();
    const currentVal = !!checkedItems[idx] || !!(checkedItems as any)[String(idx)];
    const newVal = !currentVal;
    const updated: Record<string | number, boolean> = {
      ...checkedItems,
      [idx]: newVal,
      [String(idx)]: newVal,
    };
    setCheckedItems(loaded => ({ ...loaded, [idx]: newVal, [String(idx)]: newVal }));
    if (order?.id) {
      AsyncStorage.setItem(`@order_checklist_${order.id}`, JSON.stringify(updated)).catch(() => {});
      try {
        await updateOrderChecklist(order.id, updated);
      } catch (e) {
        console.error('Failed to sync checklist to Firestore:', e);
      }
    }
  };

  // Toggle all items at once for faster agent verification
  const handleToggleCheckAll = async () => {
    if (isDelivered || !order?.items?.length) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const targetVal = !allChecklistItemsChecked;
    const updated: Record<string | number, boolean> = {};
    order.items.forEach((_, idx) => {
      updated[idx] = targetVal;
      updated[String(idx)] = targetVal;
    });
    setCheckedItems(updated);
    if (order?.id) {
      AsyncStorage.setItem(`@order_checklist_${order.id}`, JSON.stringify(updated)).catch(() => {});
      try {
        await updateOrderChecklist(order.id, updated);
      } catch (e) {
        console.error('Failed to sync checklist to Firestore:', e);
      }
    }
    showToast(targetVal ? 'All items marked as checked' : 'All items unchecked', 'info');
  };

  // Action: Mark Picked Up
  const handleMarkPickedUp = async () => {
    if (!order) return;

    if (order.status !== 'placed' && order.status !== 'packed') {
      showToast('This order cannot be picked up right now.', 'info');
      return;
    }

    // Strict checklist enforcement: Must check off all items before pickup
    if (!allChecklistItemsChecked) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert(
        'Checklist Incomplete',
        `You cannot pick up this order without verifying the products.\n\nPlease check off all ${totalChecklistCount} items on the checklist before starting delivery.\n\nCurrently checked: ${checkedCount} of ${totalChecklistCount}`,
        [{ text: 'OK' }]
      );
      showToast(`Please check all ${totalChecklistCount} items before pickup`, 'error');
      return;
    }

    // Confirmation before marking picked up
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    Alert.alert(
      'Confirm Pickup',
      `Start delivery for order #${order.orderNo}?\n\nCustomer: ${order.customerName}\nLocation: ${order.addressSnapshot?.locality || 'Chennai'}\n\nYou'll start the delivery route after confirmation.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Start Delivery',
          style: 'default',
          onPress: async () => {
            try {
              setUpdating(true);
              await transitionOrder({
                orderId: order.id,
                order,
                toStatus: 'out_for_delivery',
                actor,
                checkedItems,
              });

              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              showToast('Order picked up! Now Out for Delivery.', 'success');
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : 'Failed to update order';
              showToast(msg, 'error');
            } finally {
              setUpdating(false);
            }
          },
        },
      ],
    );
  };

  // Action: Prompt Swipe confirmation
  const handleSwipeDelivered = () => {
    // Safety check: Cannot deliver without completing checklist
    if (!allChecklistItemsChecked) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert(
        'Checklist Incomplete',
        `All ${totalChecklistCount} items must be verified and checked off on the checklist before marking the order as delivered.\n\nCurrently checked: ${checkedCount} of ${totalChecklistCount}`,
        [{ text: 'OK' }]
      );
      showToast('Checklist incomplete. Please check all items.', 'error');
      return;
    }
    setSelectedQR(defaultQR);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    if (order?.type === 'recovery') {
      if (emptyCansCollected <= 0) { showToast('Keep this run open until cans are collected.', 'info'); return; }
      Alert.alert('Record empty cans', 'Record ' + emptyCansCollected + ' cans? Any remainder stays open for a later visit.', [{ text: 'Back' }, { text: 'Record collection', onPress: () => handleConfirmDelivered('cash') }]);
    } else setShowConfirmModal(true);
  };

  // Action: Confirm and Mark Delivered
  const handleConfirmDelivered = async (method: PaymentMethod = deliveryPaymentMethod) => {
    if (!order) return;

    // Safety guard
    if (!allChecklistItemsChecked) {
      showToast('Checklist incomplete. Please check all items.', 'error');
      return;
    }

    try {
      setUpdating(true);
      setShowConfirmModal(false);
      setShowQRModal(false);

      if (method === 'upi_qr' && (!paymentQR?.upiId || !paymentQR.imageUrl)) throw new Error('Admin must upload a payment QR and UPI ID first. Use cash for now.');
      const isUpi = order.type !== 'recovery' && method === 'upi_qr';
      await transitionOrder({
        orderId: order.id,
        order,
        toStatus: 'delivered',
        actor,
        checkedItems,
        emptyCansCollected: hasWaterCans ? emptyCansCollected : undefined,
        paymentMethod: method,
        qrId: isUpi ? (paymentQR?.id || null) : null,
        qrUpiId: isUpi ? paymentQR?.upiId || null : null,
        qrLabel: isUpi ? (paymentQR?.name || 'Store UPI QR') : null,
      });

      setEmptyCansCollected(0);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        order.type === 'recovery' ? 'Collection recorded. Any remaining cans stay open.' : isUpi
          ? 'Order delivered and UPI QR payment recorded.'
          : 'Order delivered and cash collected.',
        'success',
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to mark delivered';
      showToast(msg, 'error');
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <View style={s.container}>
        <Stack.Screen options={{ title: 'Loading Run...' }} />
        <View style={{ padding: Spacing.lg, gap: Spacing.md }}>
          <CardSkeleton />
          <CardSkeleton />
        </View>
      </View>
    );
  }

  if (error || !order) {
    return (
      <View style={s.container}>
        <Stack.Screen options={{ title: 'Order Not Found' }} />
        <View style={s.centerContent}>
          <EmptyState
            title="Order Not Found"
            subtitle="This order may have been reassigned, cancelled, or does not exist."
            actionLabel="Back to Dashboard"
            onAction={() => router.replace('/agent/dashboard')}
          />
        </View>
      </View>
    );
  }

  // Check if reassigned away from this agent
  const isAssignedToCurrentAgent = order.agentId === uid;
  if (!isAssignedToCurrentAgent) {
    return (
      <View style={s.container}>
        <Stack.Screen options={{ title: 'Order Reassigned' }} />
        <View style={s.centerContent}>
          <EmptyState
            title="Run Reassigned"
            subtitle="This order is no longer assigned to your account."
            actionLabel="Return to Dashboard"
            onAction={() => router.replace('/agent/dashboard')}
          />
        </View>
      </View>
    );
  }

  const isDelivered = order.status === 'delivered';
  const isOut = order.status === 'out_for_delivery';
  const isPacked = order.status === 'packed';
  const isPlaced = order.status === 'placed';
  const isRecovery = order.type === 'recovery';

  return (
    <>
      <Stack.Screen
        options={{
          title: `${isRecovery ? 'Can Recovery' : 'Delivery'} ${order.orderNo}`,
          headerBackTitle: 'Dashboard',
        }}
      />

      <ScrollView
        style={s.container}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Prominent COD Cash Banner (P18) */}
        <View style={[s.codHeroBanner, isDelivered && s.codHeroBannerDelivered]}>
          <View style={s.codHeroLeft}>
            <View style={s.cashIconBadge}>
              <Ionicons
                name={isDelivered ? 'checkmark-circle' : 'cash'}
                size={28}
                color={Colors.white}
              />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.codHeroTitle}>
                {isDelivered
                  ? 'DELIVERY COMPLETED'
                  : isRecovery
                  ? 'EMPTY CAN COLLECTION'
                  : 'COLLECT CASH OR VERIFY QR PAYMENT'}
              </Text>
              <Text style={s.codHeroAmount}>
                {isRecovery && order.total === 0 ? 'Collect Empty Cans' : `₹${order.total}`}
              </Text>
              <Text style={s.codHeroNote}>
                {isDelivered
                  ? (isRecovery ? 'All empty cans collected. No sale or payment recorded.' : 'Delivery completed; payment recorded.')
                  : 'Collect cash or verify the payment to the store QR. No payment gateway is used.'}
              </Text>
            </View>
          </View>
        </View>

        {/* Customer Information Card */}
        <Card style={s.card}>
          <View style={s.cardHeaderRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.customerName} numberOfLines={2}>{order.customerName}</Text>
              <Text style={s.customerPhone} numberOfLines={1}>{order.customerPhone}</Text>
            </View>
            <StatusPill status={order.status} />
          </View>

          {/* Address Details */}
          <View style={s.addressBox}>
            <Ionicons name="location" size={18} color={Colors.danger} style={{ marginTop: Spacing.xxs }} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.addressText}>
                {[
                  order.addressSnapshot?.door,
                  order.addressSnapshot?.street,
                  order.addressSnapshot?.locality,
                  order.addressSnapshot?.city,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </Text>
              {order.addressSnapshot?.landmark ? (
                <Text style={s.landmarkText}>
                  Landmark: {order.addressSnapshot.landmark}
                </Text>
              ) : null}
            </View>
          </View>

          {/* Delivery Slot & Notes */}
          <View style={s.slotNotesRow}>
            {order.slot?.label && (
              <View style={s.badgeItem}>
                <Ionicons name="time-outline" size={14} color={Colors.inkSoft} />
                <Text style={s.badgeItemText} numberOfLines={1}>{order.slot.label}</Text>
              </View>
            )}
            {order.notes ? (
              <View style={[s.badgeItem, s.noteBadge]}>
                <Ionicons name="chatbubble-ellipses-outline" size={14} color={Colors.warningDark} />
                <Text style={[s.badgeItemText, s.noteBadgeText]}>
                  Note: {order.notes}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Action Buttons: Call & Maps */}
          <View style={s.actionRow}>
            <TouchableOpacity
              style={s.callBtn}
              onPress={handleCall}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Call customer ${order.customerName}`}
            >
              <Ionicons name="call" size={20} color={Colors.white} />
              <Text style={s.callBtnTxt} numberOfLines={1}>Call Customer</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={s.mapBtn}
              onPress={handleOpenMaps}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={`Open maps to ${order.customerName}'s location`}
            >
              <Ionicons name="navigate" size={20} color={Colors.brand700} />
              <Text style={s.mapBtnTxt} numberOfLines={1}>
                {Platform.OS === 'ios' ? 'Apple Maps' : 'Google Maps'}
              </Text>
            </TouchableOpacity>
          </View>
        </Card>

        {/* Can Recovery & Empties Counter: Only visible once Out for Delivery or Delivered */}
        {hasWaterCans && (isOut || isDelivered) && (
          <Card style={s.canCard}>
            <View style={s.canHeader}>
              <Ionicons name="water" size={24} color={Colors.info} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.canTitle}>Empty Water Cans to Return</Text>
                <Text style={s.canSubtitle}>
                  {totalCansDelivered > 0
                    ? `Customer ordered ${totalCansDelivered} fresh water can${
                        totalCansDelivered > 1 ? 's' : ''
                      }. Max limit: up to ${totalCansDelivered} empty can${
                        totalCansDelivered > 1 ? 's' : ''
                      } can be returned for refill.`
                    : `Collection run for ${order.pendingCansToCollect || 1} pending empty can${(order.pendingCansToCollect || 1) > 1 ? 's' : ''}.`}
                </Text>
              </View>
            </View>

            <View style={s.canCounterRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.canCounterLabel}>Empty Cans Collected:</Text>
                <Text style={s.canLimitHint}>
                  {maxReturnLimit > 0
                    ? `Max limit: ${maxReturnLimit} can${maxReturnLimit > 1 ? 's' : ''} (ordered)`
                    : 'No cans in order'}
                </Text>
              </View>
              <View style={s.stepper}>
                <TouchableOpacity
                  style={[s.stepBtn, (emptyCansCollected <= 0 || isDelivered) && s.stepBtnDisabled]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setEmptyCansCollected(prev => Math.max(0, prev - 1));
                  }}
                  disabled={emptyCansCollected <= 0 || isDelivered}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Decrease empty cans collected"
                >
                  <Ionicons name="remove" size={22} color={Colors.white} />
                </TouchableOpacity>

                <Text style={s.stepValue} accessibilityLabel={`${emptyCansCollected} empty cans collected`}>
                  {emptyCansCollected}
                </Text>

                <TouchableOpacity
                  style={[
                    s.stepBtn,
                    (emptyCansCollected >= maxReturnLimit || isDelivered) && s.stepBtnDisabled,
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setEmptyCansCollected(prev => Math.min(maxReturnLimit, prev + 1));
                  }}
                  disabled={emptyCansCollected >= maxReturnLimit || isDelivered}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Increase empty cans collected"
                >
                  <Ionicons name="add" size={22} color={Colors.white} />
                </TouchableOpacity>
              </View>
            </View>
          </Card>
        )}

        {/* Items Checklist (P18) */}
        {order.items && order.items.length > 0 && (
          <Card style={s.card}>
            <View style={s.sectionHeaderRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={s.sectionTitleRow}>
                  <Text style={s.sectionTitle}>Order Checklist ({order.items.length})</Text>
                  <View
                    style={[
                      s.checklistStatusBadge,
                      allChecklistItemsChecked ? s.checklistBadgeDone : s.checklistBadgePending,
                    ]}
                  >
                    <Ionicons
                      name={allChecklistItemsChecked ? 'checkmark-circle' : 'time-outline'}
                      size={12}
                      color={allChecklistItemsChecked ? Colors.successDark : Colors.warningDark}
                    />
                    <Text
                      style={[
                        s.checklistBadgeTxt,
                        allChecklistItemsChecked ? s.checklistBadgeTxtDone : s.checklistBadgeTxtPending,
                      ]}
                    >
                      {checkedCount}/{totalChecklistCount} Checked
                    </Text>
                  </View>
                </View>
                <Text style={s.sectionSubtitle}>
                  {isDelivered
                    ? 'Checklist locked (Order delivered)'
                    : allChecklistItemsChecked
                    ? 'All items verified and ready for delivery'
                    : 'Tap items to check off before picking up'}
                </Text>
              </View>

              {!isDelivered && (
                <TouchableOpacity
                  style={s.checkAllBtn}
                  onPress={handleToggleCheckAll}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={allChecklistItemsChecked ? 'Uncheck all items' : 'Check all items'}
                >
                  <Text style={s.checkAllBtnTxt}>
                    {allChecklistItemsChecked ? 'Uncheck All' : 'Check All'}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <View style={s.checklist}>
              {order.items.map((item, idx) => {
                const isChecked = !!checkedItems[idx] || !!(checkedItems as any)[String(idx)];
                return (
                  <TouchableOpacity
                    key={`${item.itemId}-${idx}`}
                    style={[
                      s.checkItemRow,
                      isChecked && s.checkItemRowChecked,
                      isDelivered && { opacity: 0.8 },
                    ]}
                    onPress={() => toggleItemCheck(idx)}
                    disabled={isDelivered}
                    activeOpacity={0.8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isChecked }}
                    accessibilityLabel={`Item ${item.name}, quantity ${item.qty}`}
                  >
                    <View style={[s.checkbox, isChecked && s.checkboxChecked]}>
                      {isChecked && (
                        <Ionicons name="checkmark" size={16} color={Colors.white} />
                      )}
                    </View>

                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={[s.itemName, isChecked && s.itemNameChecked]} numberOfLines={2}>
                        {item.name}
                      </Text>
                      {item.unit ? <Text style={s.itemUnit}>{item.unit}</Text> : null}
                    </View>

                    <View style={{ alignItems: 'flex-end', flexShrink: 0 }}>
                      <Text style={s.itemQty}>Qty: {item.qty}</Text>
                      <Text style={s.itemTotal}>₹{item.lineTotal}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </Card>
        )}

        {/* Bill Breakdown Card */}
        <Card style={s.card}>
          <Text style={s.sectionTitle}>Payment Summary</Text>
          <View style={s.billRow}>
            <Text style={s.billLabel}>Items Subtotal</Text>
            <Text style={s.billVal}>₹{order.subtotal}</Text>
          </View>
          <View style={s.billRow}>
            <Text style={s.billLabel}>Delivery Charge</Text>
            <Text style={s.billVal}>₹{order.deliveryFee}</Text>
          </View>
          <View style={s.billDivider} />
          <View style={s.billRow}>
            <Text style={s.billTotalLabel}>Order total</Text>
            <Text style={s.billTotalVal}>₹{order.total}</Text>
          </View>
          {order.agentFee !== null && order.agentFee !== undefined && (
            <View style={s.agentFeeTag}>
              <Ionicons name="gift-outline" size={14} color={Colors.successDark} />
              <Text style={s.agentFeeTxt}>Your payout for this run: ₹{order.agentFee}</Text>
            </View>
          )}
        </Card>

        {/* Status Action Buttons (P19) */}
        <View style={s.actionSection}>
          {(isPlaced || isPacked) && (
            <View style={{ gap: Spacing.xs }}>
              {!allChecklistItemsChecked && (
                <View style={s.checklistWarningBanner}>
                  <Ionicons name="alert-circle" size={18} color={Colors.warningDark} />
                  <Text style={s.checklistWarningTxt}>
                    Please check off all items on the checklist above ({checkedCount}/{totalChecklistCount} checked) before picking up.
                  </Text>
                </View>
              )}
              <Button
                label={
                  updating
                    ? 'Updating...'
                    : !allChecklistItemsChecked
                    ? `Pick Up (${checkedCount}/${totalChecklistCount} Checked)`
                    : 'Pick Up & Start Delivery'
                }
                onPress={handleMarkPickedUp}
                loading={updating}
                variant={allChecklistItemsChecked ? 'primary' : 'secondary'}
              />
            </View>
          )}

          {isOut && (
            <View style={s.swipeContainer}>
              {/* Recovery has no sale/payment step. */}
              {!isRecovery && (<TouchableOpacity
                style={s.qrTriggerBtn}
                onPress={() => {
                  if (!paymentQR?.imageUrl || !paymentQR.upiId) { showToast('Admin must upload the payment QR and its UPI ID. Collect cash for now.', 'info'); return; }
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  setSelectedQR(current => current || defaultQR); setShowQRModal(true);
                }}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Show store UPI QR code for ₹${order.total} payment from ${order.customerName}`}
              >
                <View style={s.qrTriggerLeft}>
                  <View style={s.qrIconCircle}>
                    <Ionicons name="qr-code" size={22} color={Colors.white} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.qrTriggerTitle}>Customer paying online via UPI?</Text>
                    <Text style={s.qrTriggerSub}>
                      Tap for Store QR Code (GPay / PhonePe / Paytm)
                    </Text>
                  </View>
                </View>
                <View style={s.qrActionBadge}>
                  <Text style={s.qrActionBadgeTxt}>QR</Text>
                  <Ionicons name="chevron-forward" size={14} color={Colors.white} />
                </View>
              </TouchableOpacity>)}

              <Text style={s.swipeInstruction}>
                Slide right after arriving at customer's doorstep:
              </Text>
              {!allChecklistItemsChecked && (
                <View style={[s.checklistWarningBanner, { marginBottom: Spacing.xs }]}>
                  <Ionicons name="alert-circle" size={18} color={Colors.warningDark} />
                  <Text style={s.checklistWarningTxt}>
                    Check off all items on the checklist above ({checkedCount}/{totalChecklistCount} checked) before delivery.
                  </Text>
                </View>
              )}
              <SwipeToConfirm
                label={allChecklistItemsChecked ? (isRecovery ? "Slide to record collected cans" : "Slide to Mark Delivered") : `Check All Items (${checkedCount}/${totalChecklistCount})`}
                onConfirm={handleSwipeDelivered}
                disabled={updating || !allChecklistItemsChecked}
              />
            </View>
          )}

          {isDelivered && (
            <View style={s.deliveredSuccessBox}>
              <Ionicons name="checkmark-circle" size={40} color={Colors.success} />
              <Text style={s.deliveredTitle}>{isRecovery ? 'All empty cans collected' : 'Order delivered'}</Text>
              <Text style={s.deliveredSub}>
                Delivered at{' '}
                {order.deliveredAt?.toMillis
                  ? new Date(order.deliveredAt.toMillis()).toLocaleTimeString('en-IN', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : 'just now'}
                {' • '}
                {order.paymentMethod === 'upi_qr'
                  ? `UPI QR (${order.qrLabel || 'Store QR'})`
                  : 'Cash Collected'}
              </Text>
              {hasWaterCans && order.emptyCansCollected !== undefined && (
                <Text style={s.deliveredCans}>
                  Empty Cans Collected: {order.emptyCansCollected}
                </Text>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Customer Scan-to-Pay QR Modal */}
      <Modal
        visible={showQRModal}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setShowQRModal(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.qrSheetCard}>
            <View style={s.qrSheetHeader}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.qrSheetTitle}>Scan to Pay UPI</Text>
                <Text style={s.qrSheetSub} numberOfLines={1}>
                  {paymentQR?.name || 'Primary Store QR'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setShowQRModal(false)}
                style={s.sheetCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close QR code display"
                hitSlop={8}
              >
                <Ionicons name="close" size={24} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            <View style={s.qrAmountBanner}>
              <Text style={s.qrAmountLabel}>EXACT AMOUNT TO COLLECT</Text>
              <Text style={s.qrAmountVal}>₹{order.total}</Text>
            </View>

            <View style={s.qrCodeWrapper}>
              <Image
                source={{
                  uri:
                    paymentQR?.imageUrl || ''
                }}
                style={s.qrCodeImg}
              />
              <Text style={s.qrUpiText}>UPI: {paymentQR?.upiId || 'anandhistores@okaxis'}</Text>
              <Text style={s.qrPayeeText}>Payee: {paymentQR?.merchantName || 'Anandhi Stores'}</Text>
              <Text style={s.qrAppHint}>
                Ask customer to scan using Google Pay, PhonePe, Paytm, or any UPI app
              </Text>
            </View>

            {hasWaterCans && (
              <View style={s.modalCanBanner}>
                <Ionicons name="water" size={16} color={Colors.info} />
                <Text style={s.modalCanTxt}>
                  Empty cans collected: <Text style={s.modalBold}>{emptyCansCollected} / {maxReturnLimit}</Text>
                </Text>
              </View>
            )}

            <View style={s.modalBtnStack}>
              <Button
                label={updating ? 'Confirming...' : 'I verified the QR payment • Complete run'}
                onPress={() => handleConfirmDelivered('upi_qr')}
                loading={updating}
                variant="primary"
              />

              <TouchableOpacity
                style={s.modalCancelBtn}
                accessibilityRole="button"
                accessibilityLabel="Cancel QR payment and collect cash instead"
                onPress={() => setShowQRModal(false)}
              >
                <Text style={s.modalCancelTxt}>Cancel (Customer will pay cash)</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Delivery Confirmation Modal with Payment Choice */}
      <Modal
        visible={showConfirmModal}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setShowConfirmModal(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <View style={s.modalIconCircle}>
              <Ionicons
                name={deliveryPaymentMethod === 'upi_qr' ? 'qr-code' : 'cash'}
                size={36}
                color={Colors.brand700}
              />
            </View>
            <Text style={s.modalTitle}>Confirm Order Delivery</Text>
            <Text style={s.modalMsg}>
              Collect <Text style={s.modalBold}>₹{order.total}</Text> from{' '}
              <Text style={s.modalBold}>{order.customerName}</Text>
            </Text>

            {/* Payment Mode Selector */}
            <View style={s.paymentMethodToggleRow}>
              <TouchableOpacity
                style={[
                  s.paymentToggleBtn,
                  deliveryPaymentMethod === 'cash' && s.paymentToggleBtnActive,
                ]}
                onPress={() => setDeliveryPaymentMethod('cash')}
                activeOpacity={0.8}
                accessibilityRole="radio"
                accessibilityLabel="Collect cash payment"
                accessibilityState={{ selected: deliveryPaymentMethod === 'cash' }}
              >
                <Ionicons
                  name="cash-outline"
                  size={16}
                  color={deliveryPaymentMethod === 'cash' ? Colors.brand700 : Colors.inkSoft}
                />
                <Text
                  style={[
                    s.paymentToggleTxt,
                    deliveryPaymentMethod === 'cash' && s.paymentToggleTxtActive,
                  ]}
                >
                  Cash
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  s.paymentToggleBtn,
                  deliveryPaymentMethod === 'upi_qr' && s.paymentToggleBtnActive,
                ]}
                disabled={!paymentQR?.imageUrl || !paymentQR.upiId}
                onPress={() => setDeliveryPaymentMethod('upi_qr')}
                activeOpacity={0.8}
                accessibilityRole="radio"
                accessibilityLabel="Collect UPI QR payment"
                accessibilityState={{ selected: deliveryPaymentMethod === 'upi_qr', disabled: !paymentQR?.imageUrl || !paymentQR.upiId }}
              >
                <Ionicons
                  name="qr-code-outline"
                  size={16}
                  color={deliveryPaymentMethod === 'upi_qr' ? Colors.brand700 : Colors.inkSoft}
                />
                <Text
                  style={[
                    s.paymentToggleTxt,
                    deliveryPaymentMethod === 'upi_qr' && s.paymentToggleTxtActive,
                  ]}
                >
                  UPI QR
                </Text>
              </TouchableOpacity>
            </View>

            {deliveryPaymentMethod === 'upi_qr' && (
              <TouchableOpacity
                style={s.modalQrPrompt}
                onPress={() => {
                  setShowConfirmModal(false);
                  setSelectedQR(current => current || defaultQR); setShowQRModal(true);
                }}
              >
                <Ionicons name="scan-circle-outline" size={22} color={Colors.brand700} />
                <Text style={s.modalQrPromptTxt} numberOfLines={2}>
                  Need to show QR? Tap to open QR Code Screen
                </Text>
              </TouchableOpacity>
            )}

            {hasWaterCans && (
              <View style={s.modalCanBanner}>
                <Ionicons name="water" size={16} color={Colors.info} />
                <Text style={s.modalCanTxt}>
                  Empty cans collected: <Text style={s.modalBold}>{emptyCansCollected} / {maxReturnLimit}</Text>
                </Text>
              </View>
            )}

            <View style={s.modalBtnStack}>
              <Button
                label={
                  updating
                    ? 'Confirming...'
                    : deliveryPaymentMethod === 'upi_qr'
                    ? 'Confirm UPI QR Payment'
                    : 'Confirm Cash Collected'
                }
                onPress={() => {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                  Alert.alert(
                    `Confirm ${deliveryPaymentMethod === 'upi_qr' ? 'UPI QR' : 'Cash'} Payment`,
                    `Mark order #${order.orderNo} as delivered?\n\nCollected: ₹${order.total}\nCustomer: ${order.customerName}\nPayment: ${deliveryPaymentMethod === 'upi_qr' ? 'UPI QR' : 'Cash'}`,
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Confirm Delivery',
                        style: 'default',
                        onPress: () => handleConfirmDelivered(deliveryPaymentMethod),
                      },
                    ],
                  );
                }}
                loading={updating}
                variant="primary"
              />

              <TouchableOpacity
                style={s.modalCancelBtn}
                accessibilityRole="button"
                accessibilityLabel="Cancel delivery confirmation"
                onPress={() => setShowConfirmModal(false)}
              >
                <Text style={s.modalCancelTxt}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl * 2,
    gap: Spacing.lg,
  },
  centerContent: {
    flex: 1,
    padding: Spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },

  // COD Banner
  codHeroBanner: {
    backgroundColor: Colors.brand900,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    ...Shadow.elevated,
  },
  codHeroBannerDelivered: {
    backgroundColor: Colors.successDark,
  },
  codHeroLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  cashIconBadge: {
    width: 52,
    height: 52,
    borderRadius: Radius.chip,
    backgroundColor: Colors.white + '29', // 16% white on the solid banner
    justifyContent: 'center',
    alignItems: 'center',
  },
  codHeroTitle: {
    ...Type.badge,
    color: Colors.onBrandSoft,
    letterSpacing: 0.6,
  },
  codHeroAmount: {
    fontSize: FontSize.xxl,
    lineHeight: 38,
    fontFamily: Fonts.heavy,
    color: Colors.white,
    marginTop: Spacing.xxs,
  },
  codHeroNote: {
    fontSize: FontSize.xs,
    lineHeight: 16,
    fontFamily: Fonts.regular,
    color: Colors.onBrandSoft,
    marginTop: Spacing.xs,
  },

  // Card
  card: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  customerName: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  customerPhone: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  addressBox: {
    flexDirection: 'row',
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.line,
    padding: Spacing.md,
    borderRadius: Radius.md,
    gap: Spacing.sm,
  },
  addressText: {
    fontSize: FontSize.md,
    fontFamily: Fonts.medium,
    color: Colors.ink,
    lineHeight: 22,
  },
  landmarkText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xs,
  },
  slotNotesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  badgeItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface2,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
    maxWidth: '100%',
  },
  badgeItemText: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  noteBadge: {
    backgroundColor: Colors.warningSoft,
    borderWidth: 1,
    borderColor: Colors.warningLine,
  },
  noteBadgeText: {
    color: Colors.warningDark,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  callBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.success,
    minHeight: 52,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.button,
    gap: Spacing.sm,
  },
  callBtnTxt: {
    flexShrink: 1,
    color: Colors.white,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
  },
  mapBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Colors.brand700,
    backgroundColor: Colors.card,
    minHeight: 52,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.button,
    gap: Spacing.sm,
  },
  mapBtnTxt: {
    flexShrink: 1,
    color: Colors.brand700,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
  },

  // Cans Card
  canCard: {
    padding: Spacing.lg,
    gap: Spacing.md,
    borderColor: Colors.infoLine,
    borderWidth: 1,
  },
  canHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  canTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  canSubtitle: {
    fontSize: FontSize.xs,
    lineHeight: 16,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  canCounterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.infoSoft,
    padding: Spacing.md,
    borderRadius: Radius.md,
  },
  canCounterLabel: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
  },
  canLimitHint: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.infoDark,
    marginTop: Spacing.xxs,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flexShrink: 0,
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: Radius.chip,
    backgroundColor: Colors.infoDark,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepBtnDisabled: {
    opacity: 0.35,
  },
  stepBtnTxt: {
    color: Colors.white,
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
  },
  stepValue: {
    fontSize: FontSize.xl,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    minWidth: 32,
    textAlign: 'center',
  },

  // Checklist
  sectionHeader: {
    marginBottom: Spacing.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  checklistStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
    borderWidth: 1,
  },
  checklistBadgePending: {
    backgroundColor: Colors.warningSoft,
    borderColor: Colors.warningLine,
  },
  checklistBadgeDone: {
    backgroundColor: Colors.successSoft,
    borderColor: Colors.successLine,
  },
  checklistBadgeTxt: {
    ...Type.badge,
  },
  checklistBadgeTxtPending: {
    color: Colors.warningDark,
  },
  checklistBadgeTxtDone: {
    color: Colors.successDark,
  },
  checkAllBtn: {
    backgroundColor: Colors.brandSoft,
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.brandLine,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  checkAllBtnTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  checklistWarningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    backgroundColor: Colors.warningSoft,
    padding: Spacing.md,
    borderRadius: Radius.md,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.warningLine,
  },
  checklistWarningTxt: {
    flex: 1,
    fontSize: FontSize.sm,
    lineHeight: 20,
    fontFamily: Fonts.medium,
    color: Colors.warningDark,
  },
  sectionTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  sectionSubtitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xs,
  },
  checklist: {
    gap: Spacing.sm,
  },
  checkItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
    minHeight: 56,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    gap: Spacing.md,
  },
  checkItemRowChecked: {
    backgroundColor: Colors.successSoft,
    borderColor: Colors.successLine,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: Radius.sm,
    borderWidth: 2,
    borderColor: Colors.lineStrong,
    backgroundColor: Colors.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxChecked: {
    backgroundColor: Colors.success,
    borderColor: Colors.success,
  },
  itemName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  itemNameChecked: {
    textDecorationLine: 'line-through',
    color: Colors.inkSoft,
  },
  itemUnit: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  itemQty: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  itemTotal: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },

  // Bill
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.xxs,
  },
  billLabel: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  billVal: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  billDivider: {
    height: 1,
    backgroundColor: Colors.line,
    marginVertical: Spacing.xs,
  },
  billTotalLabel: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  billTotalVal: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  agentFeeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.successSoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    gap: Spacing.xs,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  agentFeeTxt: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.successDark,
  },

  // Actions
  actionSection: {
    gap: Spacing.md,
  },
  waitingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.warningSoft,
    padding: Spacing.md,
    borderRadius: Radius.card,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.warningLine,
  },
  waitingTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.warningDark,
  },
  waitingSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.warningDark,
    marginTop: Spacing.xxs,
  },
  swipeContainer: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  swipeInstruction: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textAlign: 'center',
  },
  deliveredSuccessBox: {
    alignItems: 'center',
    backgroundColor: Colors.successSoft,
    borderWidth: 1,
    borderColor: Colors.successLine,
    padding: Spacing.xl,
    borderRadius: Radius.card,
    gap: Spacing.xs,
  },
  deliveredTitle: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.successDark,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  deliveredSub: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
  },
  deliveredCans: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.infoDark,
    marginTop: Spacing.xs,
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: Colors.card,
    borderRadius: Radius.sheet,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
    ...Shadow.elevated,
  },
  modalIconCircle: {
    width: 72,
    height: 72,
    borderRadius: Radius.chip,
    backgroundColor: Colors.brandSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    textAlign: 'center',
  },
  modalMsg: {
    fontSize: FontSize.md,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
    lineHeight: 22,
  },
  modalBold: {
    color: Colors.ink,
    fontFamily: Fonts.bold,
  },
  modalCanBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.infoSoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.chip,
    gap: Spacing.sm,
    maxWidth: '100%',
  },
  modalCanTxt: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
  },
  modalBtnStack: {
    width: '100%',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  modalCancelBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: TouchTarget,
  },
  modalCancelTxt: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textAlign: 'center',
  },

  // QR Button & Modal Styles
  qrTriggerBtn: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    backgroundColor: Colors.card,
    borderWidth: 1.5,
    borderColor: Colors.brandLine,
    borderRadius: Radius.card,
    padding: Spacing.md,
    minHeight: 64,
    marginBottom: Spacing.sm,
    ...Shadow.card,
  },
  qrTriggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    flex: 1,
    minWidth: 0,
  },
  qrIconCircle: {
    width: 44,
    height: 44,
    borderRadius: Radius.chip,
    backgroundColor: Colors.brand700,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qrTriggerTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand900,
  },
  qrTriggerSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  qrActionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
    flexShrink: 0,
  },
  qrActionBadgeTxt: {
    ...Type.badge,
    color: Colors.white,
  },

  // QR Modal Sheet
  qrSheetCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: Colors.card,
    borderRadius: Radius.sheet,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.md,
    maxHeight: '92%',
    ...Shadow.elevated,
  },
  qrSheetHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  sheetCloseBtn: {
    width: TouchTarget,
    height: TouchTarget,
    borderRadius: Radius.chip,
    backgroundColor: Colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrSheetTitle: {
    fontSize: FontSize.lg,
    lineHeight: 26,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  qrSheetSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  qrAmountBanner: {
    width: '100%',
    backgroundColor: Colors.brand900,
    borderRadius: Radius.card,
    padding: Spacing.md,
    alignItems: 'center',
  },
  qrAmountLabel: {
    ...Type.badge,
    color: Colors.onBrandSoft,
    letterSpacing: 0.8,
  },
  qrAmountVal: {
    fontSize: FontSize.xxl,
    lineHeight: 38,
    fontFamily: Fonts.heavy,
    color: Colors.white,
    marginTop: Spacing.xxs,
  },
  qrCodeWrapper: {
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: Colors.white,
    borderRadius: Radius.card,
    borderWidth: 1,
    borderColor: Colors.line,
    width: '100%',
  },
  qrCodeImg: {
    width: 220,
    height: 220,
    marginBottom: Spacing.sm,
    borderRadius: Radius.sm,
  },
  qrUpiText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand900,
    textAlign: 'center',
  },
  qrPayeeText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
    textAlign: 'center',
  },
  qrAppHint: {
    fontSize: FontSize.xs,
    lineHeight: 16,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.sm,
    textAlign: 'center',
  },

  // Payment Toggle in Confirm Modal
  paymentMethodToggleRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    width: '100%',
    marginTop: Spacing.xs,
  },
  paymentToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    minHeight: 52,
    borderRadius: Radius.button,
    borderWidth: 1.5,
    borderColor: Colors.line,
    backgroundColor: Colors.card,
  },
  paymentToggleBtnActive: {
    borderColor: Colors.brand700,
    backgroundColor: Colors.brandSoft,
  },
  paymentToggleTxt: {
    fontSize: FontSize.md,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  paymentToggleTxtActive: {
    color: Colors.brand700,
    fontFamily: Fonts.bold,
  },
  modalQrPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.sm,
    alignSelf: 'stretch',
  },
  modalQrPromptTxt: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
    textDecorationLine: 'underline',
  },
});
