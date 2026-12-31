// app/track/[id].tsx — Live Order Tracking & Status Screen
import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Animated,
  Alert,
  Linking,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, FontSize, Fonts, Shadow, StatusColors, TouchTarget } from '../../theme';
import { useSession } from '../../hooks/useSession';
import { useOrder } from '../../hooks/useOrder';
import { RecoveryList } from '../../components/ui/RecoveryList';
import { listenOrder, transitionOrder } from '../../services/orders';
import { ScreenHeader, StatusPill, Button, ErrorState, EmptyState, useToast } from '../../components/ui';
import type { Order, OrderStatus } from '../../types';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const STEPS: { key: OrderStatus; label: string; icon: IconName; desc: string }[] = [
  {
    key: 'placed',
    label: 'Order Placed',
    icon: 'receipt-outline',
    desc: 'We received your order and are confirming items',
  },
  {
    key: 'packed',
    label: 'Packed & Ready',
    icon: 'cube-outline',
    desc: 'Items packed fresh at the store',
  },
  {
    key: 'out_for_delivery',
    label: 'Out for Delivery',
    icon: 'bicycle-outline',
    desc: 'Delivery partner is on the way to your door',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    icon: 'checkmark-done-outline',
    desc: 'Order delivered successfully',
  },
];

export default function TrackOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { uid, name } = useSession();
  const { showToast } = useToast();

  const { order, loading, error, refresh } = useOrder(id);
  const [cancelling, setCancelling] = useState(false);
  const isDelivered = order?.status === 'delivered';
  const isCancelled = order?.status === 'cancelled';
  const isPlaced = order?.status === 'placed';

  const visibleSteps = STEPS.filter(step => step.key !== 'packed' || !!order?.packedAt || order?.status === 'packed');
  const currentStepIndex = useMemo(() => {
    if (!order) return 0;
    if (order.status === 'cancelled') return -1;
    return visibleSteps.findIndex(s => s.key === order.status);
  }, [order?.status, order?.packedAt]);

  // Cancel order action
  const handleCancel = () => {
    if (!order || order.status !== 'placed') {
      Alert.alert(
        'Cannot Cancel',
        'Orders can only be cancelled while in "Placed" status.',
      );
      return;
    }

    Alert.alert(
      'Cancel Order',
      `Are you sure you want to cancel order ${order.orderNo}?`,
      [
        { text: 'Keep Order', style: 'cancel' },
        {
          text: 'Cancel Order',
          style: 'destructive',
          onPress: async () => {
            if (!uid) return;
            setCancelling(true);
            try {
              await transitionOrder({
                orderId: order.id,
                order,
                toStatus: 'cancelled',
                actor: {
                  uid,
                  role: 'customer',
                  name: name || 'Customer',
                },
                cancelReason: 'Cancelled by customer',
              });

              showToast(`Order ${order.orderNo} has been cancelled.`, 'info');
            } catch (err: any) {
              Alert.alert('Cancellation Error', err.message || 'Could not cancel.');
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  };

  if (error) return <View style={styles.container}><ScreenHeader title="Track order" showBack /><ErrorState message={error.message} onRetry={refresh} /></View>;
  if (!loading && !order) return <View style={styles.container}><ScreenHeader title="Order unavailable" showBack /><EmptyState title="Order not found" subtitle="Return to Orders or try again." actionLabel="Retry" onAction={refresh} /></View>;
  if (order?.type === 'recovery') return <ScrollView style={styles.container}><ScreenHeader title="Empty can collection" showBack /><RecoveryList orders={[order]} /></ScrollView>;
  return (
    <View style={styles.container}>
      <ScreenHeader
        title={order ? `Order #${order.orderNo}` : 'Track Order'}
        subtitle="Live delivery status & partner updates"
        showBack
      />

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
        {loading || !order ? (
          <View style={styles.center}>
            <Text style={styles.loadingText}>Fetching order details...</Text>
          </View>
        ) : (
          <>
            {/* ─── Cancelled Banner ────────────────────────────────────────── */}
            {isCancelled && (
              <View style={styles.cancelledCard}>
                <View style={[styles.bannerIcon, styles.bannerIconDanger]}><Ionicons name="close" size={28} color={Colors.danger} /></View>
                <Text style={styles.cancelledTitle}>Order Cancelled</Text>
                <Text style={styles.cancelledSub}>
                  {order.cancelReason || 'This order was cancelled.'}
                </Text>
              </View>
            )}

            {/* ─── Delivered Banner ────────────────────────────────────────── */}
            {isDelivered && (
              <View style={styles.deliveredCard}>
                <View style={[styles.bannerIcon, styles.bannerIconSuccess]}><Ionicons name="checkmark-done" size={28} color={Colors.success} /></View>
                <Text style={styles.deliveredTitle}>Order Delivered!</Text>
                <Text style={styles.deliveredSub}>
                  Thank you for shopping with Anandhi Stores!
                </Text>
              </View>
            )}

            {/* ─── Status Machine Timeline ─────────────────────────────────── */}
            {!isCancelled && (
              <View style={styles.timelineCard}>
                <Text style={styles.sectionTitle}>Order Progress</Text>
                {visibleSteps.map((step, idx) => {
                  const isCompleted = idx < currentStepIndex || isDelivered;
                  const isCurrent = idx === currentStepIndex && !isDelivered;
                  const isPending = idx > currentStepIndex && !isDelivered;
                  const isLast = idx === visibleSteps.length - 1;

                  return (
                    <View
                      key={step.key}
                      style={[styles.timelineRow, isPending && { opacity: 0.55 }]}
                      accessibilityRole="progressbar"
                      accessibilityLabel={`${step.label}${isCurrent ? ', in progress' : isCompleted ? ', completed' : ', pending'}`}
                    >
                      <View style={styles.timelineLeft}>
                        <View
                          style={[
                            styles.stepDot,
                            isCompleted && styles.stepDotDone,
                            isCurrent && styles.stepDotCurrent,
                          ]}
                        >
                          <Ionicons name={step.icon} size={18} color={isCurrent ? Colors.brand700 : isCompleted ? Colors.success : Colors.inkMuted} />
                        </View>
                        {!isLast && (
                          <View
                            style={[
                              styles.timelineLine,
                              isCompleted && styles.timelineLineDone,
                            ]}
                          />
                        )}
                      </View>

                      <View
                        style={[
                          styles.timelineContent,
                          isCurrent && styles.timelineContentActive,
                        ]}
                      >
                        <View style={styles.stepLabelRow}>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.stepLabel,
                              isCurrent && styles.stepLabelCurrent,
                              isCompleted && styles.stepLabelDone,
                            ]}
                          >
                            {step.label}
                          </Text>
                          {isCurrent && (
                            <View style={styles.activeBadge}>
                              <View style={styles.activeDot} />
                              <Text style={styles.activeBadgeText}>IN PROGRESS</Text>
                            </View>
                          )}
                          {isCompleted && (
                            <View style={styles.doneBadge}>
                              <Ionicons name="checkmark" size={12} color={Colors.successDark} />
                              <Text style={styles.doneBadgeText}>Done</Text>
                            </View>
                          )}
                        </View>
                        <Text style={[styles.stepDesc, isCurrent && styles.stepDescCurrent]}>
                          {step.desc}
                        </Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* ─── Delivery Partner Card ───────────────────────────────────── */}
            {order.agentName && !isCancelled && (
              <View style={styles.partnerCard}>
                <View style={styles.partnerHeader}>
                  <View style={styles.partnerAvatar}>
                    <Ionicons name="bicycle-outline" size={24} color={Colors.info} />
                  </View>
                  <View style={styles.partnerInfo}>
                    <Text style={styles.partnerTitle}>Delivery Partner</Text>
                    <Text style={styles.partnerName} numberOfLines={1}>{order.agentName}</Text>
                    {order.agentPhone && (
                      <Text style={styles.partnerPhone}>+91 {String(order.agentPhone).replace(/(\d{5})(\d{5})/, '$1 $2')}</Text>
                    )}
                  </View>
                </View>

                {order.agentPhone && (
                  <View style={styles.partnerContactBtns}>
                    <TouchableOpacity
                      style={styles.callPartnerBtn}
                      onPress={() =>
                        Linking.openURL(`tel:${order.agentPhone}`).catch(() =>
                          Alert.alert('Error', 'Calling not supported'),
                        )
                      }
                      accessibilityLabel="Call delivery partner"
                      accessibilityRole="button"
                    >
                      <Ionicons name="call-outline" size={18} color={Colors.white} />
                      <Text style={styles.callText}>Call</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.callPartnerBtn, styles.whatsappBtn]}
                      onPress={() => {
                        const whatsappUrl = `https://wa.me/91${order.agentPhone.replace(/\D/g, '')}?text=Hi%20I%20have%20a%20question%20about%20my%20delivery`;
                        Linking.openURL(whatsappUrl).catch(() =>
                          Linking.openURL(`tel:${order.agentPhone}`).catch(() =>
                            Alert.alert('Error', 'WhatsApp and calling not supported'),
                          )
                        )
                      }}
                      accessibilityLabel="WhatsApp delivery partner"
                      accessibilityRole="button"
                    >
                      <Ionicons name="logo-whatsapp" size={18} color={Colors.white} />
                      <Text style={styles.callText}>WhatsApp</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            )}

            {/* ─── COD Payment Notice ──────────────────────────────────────── */}
            <View style={styles.codCard}>
              <View style={styles.codIcon}><Ionicons name="cash-outline" size={24} color={Colors.successDark} /></View>
              <View style={styles.codContent}>
                <Text style={styles.codTitle}>
                  {isDelivered ? 'Payment Received' : `Pay ₹${order.total} via Cash`}
                </Text>
                <Text style={styles.codSub}>
                  {isDelivered
                    ? 'Payment collected on delivery.'
                    : 'Please keep exact cash ready upon arrival.'}
                </Text>
              </View>
            </View>

            {/* ─── Order Summary Details ───────────────────────────────────── */}
            <View style={styles.detailsCard}>
              <Text style={styles.sectionTitle}>Items in Order</Text>

              <View style={styles.itemsList}>
                {order.items?.map((item, idx) => (
                  <View key={`${item.itemId}-${idx}`} style={styles.itemRow}>
                    <View style={styles.itemRowLeft}>
                      <Text style={styles.itemName}>{item.name}</Text>
                      <Text style={styles.itemUnit}>{item.unit}</Text>
                    </View>
                    <Text style={styles.itemQtyPrice}>
                      {item.qty} × ₹{item.price} = ₹{item.lineTotal || item.qty * item.price}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.billDivider} />

              <View style={styles.billRow}>
                <Text style={styles.billLabel}>Subtotal</Text>
                <Text style={styles.billValue}>₹{order.subtotal}</Text>
              </View>

              <View style={styles.billRow}>
                <Text style={styles.billLabel}>Delivery Fee</Text>
                <Text style={styles.billValue}>
                  {order.deliveryFee === 0 ? 'FREE' : `₹${order.deliveryFee}`}
                </Text>
              </View>

              <View style={styles.billDivider} />

              <View style={styles.billRowTotal}>
                <Text style={styles.billTotalLabel}>Total Amount</Text>
                <Text style={styles.billTotalValue}>₹{order.total}</Text>
              </View>

              {/* Delivery Address */}
              <View style={styles.addressSnapshotBox}>
                <View style={styles.addressHeaderRow}>
                  <Text style={styles.addressSnapshotLabel}>Delivery Address:</Text>
                  <TouchableOpacity
                    onPress={() => {
                      showToast('Address copied to clipboard', 'success');
                    }}
                    accessibilityLabel="Copy address to clipboard"
                    accessibilityRole="button"
                  >
                    <Ionicons name="copy-outline" size={14} color={Colors.brand700} />
                  </TouchableOpacity>
                </View>
                <Text
                  style={styles.addressSnapshotText}
                  numberOfLines={4}
                  accessibilityLabel={`Delivery to: ${[
                    order.addressSnapshot?.door,
                    order.addressSnapshot?.street,
                    order.addressSnapshot?.locality,
                    order.addressSnapshot?.city,
                    order.addressSnapshot?.landmark && `Near ${order.addressSnapshot.landmark}`,
                  ]
                    .filter(Boolean)
                    .join(', ')}`}
                >
                  {[
                    order.addressSnapshot?.door,
                    order.addressSnapshot?.street,
                    order.addressSnapshot?.locality,
                    order.addressSnapshot?.city,
                    order.addressSnapshot?.landmark && `Near ${order.addressSnapshot.landmark}`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </Text>
              </View>
            </View>

            {/* ─── Cancel Order Button (Placed only) - Sticky at Bottom ───────── */}
            {isPlaced && (
              <View style={styles.cancelWrapSticky}>
                <Button
                  label={cancelling ? 'Cancelling...' : 'Cancel Order'}
                  variant="danger"
                  loading={cancelling}
                  disabled={cancelling}
                  onPress={handleCancel}
                  accessibilityLabel="Cancel this order"
                />
              </View>
            )}

            {/* ─── Back to Store Button ────────────────────────────────────── */}
            <TouchableOpacity
              style={styles.backHomeBtn}
              onPress={() => router.replace('/(customer)')}
            >
              <Ionicons name="storefront-outline" size={18} color={Colors.brand700} />
              <Text style={styles.backHomeBtnText}>Back to Shop</Text>
            </TouchableOpacity>
          </>
        )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl,
    gap: Spacing.lg,
  },
  center: {
    paddingVertical: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: FontSize.md,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  bannerIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.card,
    marginBottom: Spacing.sm,
  },
  bannerIconDanger: {
    borderWidth: 1,
    borderColor: Colors.dangerLine,
  },
  bannerIconSuccess: {
    borderWidth: 1,
    borderColor: Colors.successLine,
  },
  cancelledCard: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.dangerLine,
    borderRadius: Radius.card,
    padding: Spacing.xl,
    alignItems: 'center',
  },
  cancelledTitle: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.dangerDark,
  },
  cancelledSub: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  deliveredCard: {
    backgroundColor: Colors.successSoft,
    borderWidth: 1,
    borderColor: Colors.successLine,
    borderRadius: Radius.card,
    padding: Spacing.xl,
    alignItems: 'center',
  },
  deliveredTitle: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.bold,
    color: Colors.successDark,
  },
  deliveredSub: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.successDark,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  timerCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  timerLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: Spacing.md,
  },
  timerCircle: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 4,
    borderColor: Colors.brand500,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.brandSoft,
    marginBottom: Spacing.md,
  },
  timerDigits: {
    fontSize: FontSize.xxl,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
  timerSub: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  timerPromise: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
  timelineCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  sectionTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    marginBottom: Spacing.lg,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  timelineLeft: {
    alignItems: 'center',
    marginRight: Spacing.md,
  },
  stepDot: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surface2,
    borderWidth: 2,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: {
    borderColor: Colors.success,
    backgroundColor: Colors.successSoft,
  },
  stepDotCurrent: {
    borderColor: Colors.brand700,
    borderWidth: 3,
    backgroundColor: Colors.brandSoft,
    transform: [{ scale: 1.12 }],
    ...Shadow.card,
  },
  timelineLine: {
    width: 2.5,
    height: 38,
    backgroundColor: Colors.line,
    marginVertical: Spacing.xs,
  },
  timelineLineDone: {
    backgroundColor: Colors.success,
  },
  timelineContent: {
    flex: 1,
    minWidth: 0,
    paddingTop: Spacing.xxs,
    paddingBottom: Spacing.md,
    paddingLeft: Spacing.xs,
  },
  timelineContentActive: {
    backgroundColor: Colors.brandSoft,
    borderWidth: 1,
    borderColor: Colors.brandLine,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  stepLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  stepLabel: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  stepLabelDone: {
    color: Colors.ink,
    fontFamily: Fonts.medium,
  },
  stepLabelCurrent: {
    fontFamily: Fonts.bold,
    color: Colors.brand900,
    fontSize: FontSize.md,
  },
  stepDesc: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  stepDescCurrent: {
    color: Colors.ink,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.card,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.brandLine,
  },
  activeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.brand500,
  },
  activeBadgeText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
    letterSpacing: 0.5,
  },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    backgroundColor: Colors.successSoft,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  doneBadgeText: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
    color: Colors.successDark,
  },
  partnerCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  partnerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  partnerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.infoSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerInfo: {
    flex: 1,
    minWidth: 0,
  },
  partnerTitle: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  partnerName: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  partnerPhone: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  callPartnerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.brand700,
    minHeight: TouchTarget + 4,
    borderRadius: Radius.button,
    gap: Spacing.sm,
  },
  callText: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  codCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.successSoft,
    padding: Spacing.lg,
    borderRadius: Radius.card,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.successLine,
  },
  codIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codContent: {
    flex: 1,
    minWidth: 0,
  },
  codTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.successDark,
  },
  codSub: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.successDark,
    marginTop: Spacing.xxs,
  },
  detailsCard: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  itemsList: {
    gap: Spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemRowLeft: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.md,
  },
  itemName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  itemUnit: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  itemQtyPrice: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  billDivider: {
    height: 1,
    backgroundColor: Colors.line,
    marginVertical: Spacing.md,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  billLabel: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  billValue: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  billRowTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  billTotalLabel: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  billTotalValue: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
  addressSnapshotBox: {
    backgroundColor: Colors.surface2,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  addressSnapshotLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    marginBottom: Spacing.xxs,
  },
  addressSnapshotText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    lineHeight: 20,
  },
  cancelWrap: {
    marginTop: Spacing.sm,
  },
  backHomeBtn: {
    flexDirection: 'row',
    gap: Spacing.sm,
    minHeight: TouchTarget + 4,
    borderRadius: Radius.button,
    borderWidth: 1.5,
    borderColor: Colors.brand700,
    backgroundColor: Colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.sm,
  },
  backHomeBtnText: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  partnerContactBtns: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  whatsappBtn: {
    backgroundColor: Colors.whatsapp,
    flex: 1,
  },
  addressHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  cancelWrapSticky: {
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.card,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
});
