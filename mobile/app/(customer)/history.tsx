// app/(customer)/history.tsx — Customer Order History & Reorder Screen
import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, FontSize, Fonts, Shadow, TouchTarget } from '../../theme';
import { useSession } from '../../hooks/useSession';
import { useCustomerOrders } from '../../hooks/useOrders';
import { useCart } from '../../hooks/useCart';
import { useOrderRatings } from '../../hooks/useRatings';
import { RecoveryList } from '../../components/ui/RecoveryList';
import { useAuthUser } from '../../hooks/useAuthUser';
import { useItems } from '../../hooks/useItems';
import { transitionOrder } from '../../services/orders';
import {
  ScreenHeader,
  Card,
  StatusPill,
  Button,
  EmptyState,
  CardSkeleton,
  ErrorState,
  NotificationBell,
  useToast,
} from '../../components/ui';
import type { Order } from '../../types';

export default function OrderHistoryScreen() {
  const router = useRouter();
  const { uid, name } = useSession();
  const { showToast } = useToast();
  const { orders, loading, error, refresh, loadMore, historyLimit } = useCustomerOrders(uid);
  const { addItem } = useCart();
  const { items } = useItems();
  const { user } = useAuthUser();
  const { submitRating } = useOrderRatings();
  const [view, setView] = useState<'purchases' | 'recovery'>('purchases');
  const purchases = orders.filter(o => o.type !== 'recovery');
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [ratingOrderId, setRatingOrderId] = useState<string | null>(null);
  const [ratingValue, setRatingValue] = useState(5);

  const onRefresh = useCallback(() => refresh(), [refresh]);

  // Format timestamp helper
  const formatDate = (order: Order) => {
    try {
      if (order.createdAt && typeof order.createdAt.toDate === 'function') {
        const d = order.createdAt.toDate();
        return d.toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      }
    } catch (_) {}
    return 'Recently';
  };

  // Reorder action: add items from this order into current cart
  const handleReorder = (order: Order) => {
    if (!order.items || order.items.length === 0) {
      showToast('No items in this order.', 'info');
      return;
    }

    let addedCount = 0;
    const unavailableItems: string[] = [];
    for (const item of order.items) {
      const available = items.find(i => i.id === item.itemId && i.inStock && !i.isDeleted);
      if (!available) {
        unavailableItems.push(item.name);
        continue;
      }
      for (let n = 0; n < item.qty; n++) addItem(item.itemId);
      addedCount += item.qty;
    }

    if (unavailableItems.length > 0) {
      showToast(`Added ${addedCount} items. Unavailable: ${unavailableItems.slice(0, 2).join(', ')}${unavailableItems.length > 2 ? ` +${unavailableItems.length - 2} more` : ''}`, 'info');
    } else {
      showToast(`Added ${addedCount} items from order ${order.orderNo} to cart.`, 'success');
    }

    // Navigate to Home to review cart
    router.push('/(customer)');
  };

  // Cancel order (allowed only if placed)
  const handleCancelOrder = (order: Order) => {
    if (order.status !== 'placed') {
      Alert.alert(
        'Cannot Cancel',
        'This order is already being processed or out for delivery. Please contact the store directly.',
      );
      return;
    }

    Alert.alert(
      'Cancel Order',
      `Are you sure you want to cancel order ${order.orderNo}? This action cannot be undone.`,
      [
        { text: 'Keep Order', style: 'cancel' },
        {
          text: 'Cancel Order',
          style: 'destructive',
          onPress: async () => {
            if (!uid) return;
            setCancellingId(order.id);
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
              console.error('Failed to cancel order:', err);
              showToast(err.message || 'Please check your connection and try again.', 'error');
            } finally {
              setCancellingId(null);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="My Orders"
        subtitle="Track live orders and view past purchases"
        right={<NotificationBell />}
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={onRefresh}
            colors={[Colors.brand700]}
            tintColor={Colors.brand700}
          />
        }
      >
        <View style={styles.segmentRow}>
          <Button
            label="Purchases"
            variant={view === 'purchases' ? 'primary' : 'secondary'}
            style={styles.segmentBtn}
            onPress={() => setView('purchases')}
            accessibilityRole="tab"
            accessibilityState={{ selected: view === 'purchases' }}
            accessibilityLabel="Purchases tab, shows order history"
          />
          <Button
            label="Empty cans"
            variant={view === 'recovery' ? 'primary' : 'secondary'}
            style={styles.segmentBtn}
            onPress={() => setView('recovery')}
            accessibilityRole="tab"
            accessibilityState={{ selected: view === 'recovery' }}
            accessibilityLabel="Empty cans tab, shows can collection status"
          />
        </View>
        {view === 'recovery' && <RecoveryList orders={orders} balance={user?.pendingCans} />}
        {error && <ErrorState message="Could not load order history." onRetry={refresh} />}
        {/* Loading Skeletons */}
        {loading && (
          <View style={styles.skeletonsContainer}>
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </View>
        )}

        {/* Empty State */}
        {!loading && view === 'purchases' && purchases.length === 0 && (
          <EmptyState
            title="No orders yet"
            subtitle="You haven't placed any orders with Anandhi Stores yet. Fresh groceries and water cans are just a tap away!"
            actionLabel="Start Shopping"
            onAction={() => router.push('/(customer)')}
          />
        )}

        {historyLimit < orders.length && (
          <Button label="Load older completed history" variant="ghost" style={styles.loadMoreBtn} onPress={loadMore} />
        )}
        {/* Orders List */}
        {!loading && view === 'purchases' && purchases.length > 0 && (
          <View style={styles.ordersList}>
            {purchases.map(order => {
              const isPlaced = order.status === 'placed';
              const isDelivered = order.status === 'delivered';
              const isCancelled = order.status === 'cancelled';
              const isActive = !isDelivered && !isCancelled;
              const isThisCancelling = cancellingId === order.id;

              return (
                <View key={order.id} style={styles.orderCard}>
                  {/* Card Header: Order No + Date + Status */}
                  <View style={styles.cardHeader}>
                    <View style={styles.cardHeaderText}>
                      <Text style={styles.orderNo} numberOfLines={1}>Order #{order.orderNo}</Text>
                      <Text style={styles.orderDate}>{formatDate(order)}</Text>
                    </View>
                    <StatusPill status={order.status} />
                  </View>

                  <View style={styles.divider} />

                  {/* Items List Snapshot */}
                  <View style={styles.itemsBox}>
                    {order.items?.map((item, idx) => (
                      <View key={`${item.itemId}-${idx}`} style={styles.itemRow}>
                        <Text style={styles.itemName} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <Text style={styles.itemQtyPrice}>
                          {item.qty} × ₹{item.price}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {/* Delivery Location & Total */}
                  <View style={styles.metaRow}>
                    <View style={styles.metaLeft}>
                      <Text style={styles.metaLabel}>
                        {order.status === 'delivered'
                          ? 'Delivered to'
                          : isCancelled
                          ? 'Delivery address'
                          : 'Delivering to'}
                      </Text>
                      <Text style={styles.metaValue} numberOfLines={1}>
                        {order.addressSnapshot?.locality ||
                          order.addressSnapshot?.street ||
                          order.addressSnapshot?.door ||
                          'Chennai'}
                      </Text>
                    </View>

                    <View style={styles.metaRight}>
                      <Text style={styles.metaLabel}>Order total</Text>
                      <Text style={styles.metaTotal}>₹{order.total}</Text>
                    </View>
                  </View>

                  {/* Partner Info if Assigned */}
                  {order.agentName && (
                    <View style={styles.agentBox}>
                      <Ionicons name="bicycle-outline" size={16} color={Colors.infoDark} />
                      <Text style={styles.agentText} numberOfLines={1}>
                        Delivery partner: <Text style={styles.agentName}>{order.agentName}</Text>
                      </Text>
                    </View>
                  )}

                  {/* Cancellation Reason if Cancelled */}
                  {isCancelled && order.cancelReason && (
                    <View style={styles.cancelBox}>
                      <Text style={styles.cancelText}>
                        Reason: {order.cancelReason}
                      </Text>
                    </View>
                  )}

                  {/* Rating Section for Delivered Orders */}
                  {isDelivered && !order.rated && (
                    <View style={styles.ratingPrompt}>
                      <Text style={styles.ratingLabel}>How was your delivery? 😊</Text>
                      <View style={styles.starContainer}>
                        {[1, 2, 3, 4, 5].map(star => (
                          <TouchableOpacity
                            key={star}
                            onPress={() => setRatingValue(star)}
                            style={styles.starBtn}
                          >
                            <Ionicons
                              name={star <= ratingValue ? 'star' : 'star-outline'}
                              size={28}
                              color={star <= ratingValue ? '#fbbf24' : Colors.line}
                            />
                          </TouchableOpacity>
                        ))}
                      </View>
                      <TouchableOpacity
                        style={styles.submitRatingBtn}
                        onPress={async () => {
                          try {
                            await submitRating(order.id, uid, name, ratingValue);
                            showToast('Thank you for rating! 🌟', 'success');
                            setRatingOrderId(null);
                          } catch (err) {
                            showToast('Failed to submit rating', 'error');
                          }
                        }}
                      >
                        <Text style={styles.submitRatingText}>Submit Rating</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Show Existing Rating */}
                  {isDelivered && order.rated && (
                    <View style={styles.ratingDone}>
                      <Ionicons name="star" size={20} color="#fbbf24" />
                      <Text style={styles.ratingDoneText}>Thank you for rating!</Text>
                    </View>
                  )}

                  {/* Card Actions */}
                  <View style={styles.actionsRow}>
                    {/* Live Tracker Button */}
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.trackBtn]}
                      onPress={() => router.push(`/track/${order.id}`)}
                    >
                      <Text style={styles.trackBtnText} numberOfLines={1}>
                        {isActive ? 'Live Tracking' : 'View Details'}
                      </Text>
                      {isActive && <Ionicons name="arrow-forward" size={14} color={Colors.white} />}
                    </TouchableOpacity>

                    {/* Reorder Button */}
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.reorderBtn]}
                      onPress={() => handleReorder(order)}
                    >
                      <Ionicons name="refresh" size={14} color={Colors.brand700} />
                      <Text style={styles.reorderBtnText} numberOfLines={1}>Reorder</Text>
                    </TouchableOpacity>

                    {/* Cancel Button (Placed only) */}
                    {isPlaced && (
                      <TouchableOpacity
                        style={[styles.actionBtn, styles.cancelBtn]}
                        disabled={isThisCancelling}
                        onPress={() => handleCancelOrder(order)}
                        accessibilityLabel={`Cancel order ${order.orderNo}`}
                        accessibilityRole="button"
                      >
                        <Text style={styles.cancelBtnText} numberOfLines={1}>
                          {isThisCancelling ? 'Cancelling...' : 'Cancel'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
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
  },
  segmentRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  segmentBtn: {
    flex: 1,
    height: TouchTarget,
    paddingHorizontal: Spacing.md,
  },
  loadMoreBtn: {
    height: TouchTarget,
    marginVertical: Spacing.md,
  },
  skeletonsContainer: {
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
    ...Shadow.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.sm,
  },
  cardHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  orderNo: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  orderDate: {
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
  itemsBox: {
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.md,
  },
  itemQtyPrice: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    backgroundColor: Colors.surface2,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    marginBottom: Spacing.md,
  },
  metaLeft: {
    flex: 1,
    minWidth: 0,
    marginRight: Spacing.md,
  },
  metaLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  metaValue: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
    marginTop: Spacing.xxs,
  },
  metaRight: {
    alignItems: 'flex-end',
  },
  metaTotal: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
    marginTop: Spacing.xxs,
  },
  agentBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.infoSoft,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    marginBottom: Spacing.md,
  },
  agentText: {
    flex: 1,
    minWidth: 0,
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.infoDark,
  },
  agentName: {
    fontFamily: Fonts.bold,
  },
  cancelBox: {
    backgroundColor: Colors.dangerSoft,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    marginBottom: Spacing.md,
  },
  cancelText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.dangerDark,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  actionBtn: {
    flex: 1,
    minHeight: TouchTarget,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.button,
    flexDirection: 'row',
    gap: Spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackBtn: {
    backgroundColor: Colors.brand700,
  },
  trackBtnText: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  reorderBtn: {
    backgroundColor: Colors.brandSoft,
    borderWidth: 1,
    borderColor: Colors.brandLine,
  },
  reorderBtnText: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  cancelBtn: {
    backgroundColor: Colors.dangerSoft,
    borderWidth: 1,
    borderColor: Colors.dangerLine,
    flex: 0.8,
  },
  cancelBtnText: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.dangerDark,
  },

  // Rating Section
  ratingPrompt: {
    backgroundColor: Colors.brandSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginTop: Spacing.sm,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.brandLine,
  },
  ratingLabel: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
    textAlign: 'center',
  },
  starContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  starBtn: {
    padding: Spacing.xs,
  },
  submitRatingBtn: {
    backgroundColor: Colors.brand700,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.button,
    alignItems: 'center',
  },
  submitRatingText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.white,
  },
  ratingDone: {
    flexDirection: 'row',
    backgroundColor: Colors.successSoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
    marginTop: Spacing.sm,
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.successLine,
  },
  ratingDoneText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.success,
  },
});
