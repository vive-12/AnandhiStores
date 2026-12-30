// app/admin/analytics.tsx — Store Analytics & Insights
import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Dimensions,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Colors, Spacing, Radius, FontSize, Shadow, StatusColors, Fonts, TouchTarget, Motion } from '../../theme';
import { useStats, AnalyticsRange, DailyBreakdownItem } from '../../hooks/useStats';
import { useItems } from '../../hooks/useItems';
import {
  ScreenHeader,
  Card,
  CardSkeleton,
  EmptyState,
  ErrorState,
} from '../../components/ui';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function AnalyticsScreen() {
  const router = useRouter();
  const [range, setRange] = useState<AnalyticsRange>('today');
  const [selectedDay, setSelectedDay] = useState<DailyBreakdownItem | null>(null);
  const [clickTime, setClickTime] = useState<Date>(new Date());
  const scrollViewRef = useRef<ScrollView>(null);

  // Scroll to top when analytics tab is focused
  useFocusEffect(
    useCallback(() => {
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    }, [])
  );

  const { loading: statsLoading, error: statsError, refresh, computeMetrics } = useStats(30);
  const { items, loading: itemsLoading } = useItems();

  const metrics = useMemo(() => {
    return computeMetrics(range, clickTime);
  }, [computeMetrics, range, clickTime]);

  const {
    revenue,
    deliveredCount,
    cancelledCount,
    recoveryCount = 0,
    cancelledRecoveryCount = 0,
    aov,
    upiRevenue = 0,
    upiOrders = 0,
    codRevenue = 0,
    itemQtyMap,
    dailyBreakdown,
  } = metrics;

  // Resolve top 5 items by quantity
  const topItems = useMemo(() => {
    const itemMap = new Map(items.map(it => [it.id, it]));

    const entries = Object.entries(itemQtyMap)
      .map(([itemId, qty]) => {
        const itemInfo = itemMap.get(itemId);
        return {
          id: itemId,
          name: itemInfo?.name || `Item (${itemId.slice(0, 5)})`,
          unit: itemInfo?.unit || '',
          price: itemInfo?.price || 0,
          qty,
        };
      })
      .filter(item => item.qty > 0)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 5);

    return entries;
  }, [items, itemQtyMap]);

  // Max values for chart scaling
  const maxRevenue = useMemo(() => {
    const max = Math.max(...dailyBreakdown.map(d => d.revenue), 0);
    return max > 0 ? max : 100;
  }, [dailyBreakdown]);

  const maxItemQty = useMemo(() => {
    if (topItems.length === 0) return 1;
    return Math.max(...topItems.map(i => i.qty), 1);
  }, [topItems]);

  const handleRangeChange = (newRange: AnalyticsRange) => {
    Haptics.selectionAsync();
    setClickTime(new Date());
    setRange(newRange);
    setSelectedDay(null);
  };

  const handleRefresh = async () => {
    setClickTime(new Date());
    await refresh();
  };

  const totalAttempted = deliveredCount + cancelledCount;
  const fulfillmentRate = totalAttempted > 0
    ? Math.round((deliveredCount / totalAttempted) * 100)
    : 100;

  if (statsError) {
    return (
      <View style={s.container}>
        <ScreenHeader title="Analytics & Insights" subtitle="Track store performance" />
        <View style={s.content}>
          <ErrorState message={`Could not load analytics data. ${statsError.message}`} onRetry={handleRefresh} />
        </View>
      </View>
    );
  }

  return (
    <View style={s.container}>
      <ScreenHeader
        title="Analytics & Insights"
        subtitle="Live performance metrics & sales"
      />

      <ScrollView
        ref={scrollViewRef}
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={statsLoading && !dailyBreakdown.length}
            onRefresh={handleRefresh}
            tintColor={Colors.brand700}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* Range Switcher */}
        <View style={s.rangeBar}>
          <TouchableOpacity
            style={[s.rangeChip, range === 'today' && s.rangeChipActive]}
            onPress={() => handleRangeChange('today')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Filter sales for Today"
          >
            <Text style={[s.rangeText, range === 'today' && s.rangeTextActive]}>
              Today
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.rangeChip, (range === 'week' || range === '7days') && s.rangeChipActive]}
            onPress={() => handleRangeChange('week')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Filter sales for Weekly"
          >
            <Text style={[s.rangeText, (range === 'week' || range === '7days') && s.rangeTextActive]}>
              Weekly
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.rangeChip, (range === 'month' || range === '30days') && s.rangeChipActive]}
            onPress={() => handleRangeChange('month')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Filter sales for Monthly"
          >
            <Text style={[s.rangeText, (range === 'month' || range === '30days') && s.rangeTextActive]}>
              Monthly
            </Text>
          </TouchableOpacity>
        </View>

        {statsLoading && !dailyBreakdown.length ? (
          <View style={s.loadingContainer}>
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </View>
        ) : (
          <>
            {/* KPI Cards Grid */}
            <View style={s.kpiGrid}>
              {/* Revenue Card */}
              <View style={[s.kpiCard, { borderLeftColor: Colors.brand700, borderLeftWidth: 4 }]}>
                <View style={s.kpiHeader}>
                  <Text style={s.kpiLabel}>Total Revenue</Text>
                  <View style={[s.iconBadge, { backgroundColor: Colors.brandSoft }]}>
                    <Ionicons name="cash-outline" size={18} color={Colors.brand700} />
                  </View>
                </View>
                <Text style={s.kpiValue}>₹{revenue.toLocaleString('en-IN')}</Text>
                <Text style={s.kpiNote}>
                  COD ₹{codRevenue.toLocaleString('en-IN')} • UPI ₹{upiRevenue.toLocaleString('en-IN')}
                </Text>
              </View>

              {/* Delivered Orders */}
              <View style={[s.kpiCard, { borderLeftColor: Colors.success, borderLeftWidth: 4 }]}>
                <View style={s.kpiHeader}>
                  <Text style={s.kpiLabel}>Delivered</Text>
                  <View style={[s.iconBadge, { backgroundColor: Colors.brandSoft }]}>
                    <Ionicons name="checkmark-done-circle-outline" size={18} color={Colors.success} />
                  </View>
                </View>
                <Text style={s.kpiValue}>{deliveredCount}</Text>
                <Text style={s.kpiNote}>Orders completed</Text>
              </View>

              {/* Average Order Value (AOV) */}
              <View style={[s.kpiCard, { borderLeftColor: Colors.warning, borderLeftWidth: 4 }]}>
                <View style={s.kpiHeader}>
                  <Text style={s.kpiLabel}>Avg Order Value</Text>
                  <View style={[s.iconBadge, { backgroundColor: Colors.warningSoft }]}>
                    <Ionicons name="receipt-outline" size={18} color={Colors.warning} />
                  </View>
                </View>
                <Text style={s.kpiValue}>₹{aov.toLocaleString('en-IN')}</Text>
                <Text style={s.kpiNote}>Revenue / order</Text>
              </View>

              {/* Cancelled Orders */}
              <View style={[s.kpiCard, { borderLeftColor: Colors.danger, borderLeftWidth: 4 }]}>
                <View style={s.kpiHeader}>
                  <Text style={s.kpiLabel}>Cancelled</Text>
                  <View style={[s.iconBadge, { backgroundColor: Colors.dangerSoft }]}>
                    <Ionicons name="close-circle-outline" size={18} color={Colors.danger} />
                  </View>
                </View>
                <Text style={[s.kpiValue, { color: cancelledCount > 0 ? Colors.danger : Colors.ink }]}>
                  {cancelledCount}
                </Text>
                <Text style={s.kpiNote}>Lost orders</Text>
              </View>

              {/* Can recovery operations are reported apart from retail sales. */}
              <View style={[s.kpiCard, { borderLeftColor: Colors.info, borderLeftWidth: 4 }]}>
                <View style={s.kpiHeader}>
                  <Text style={s.kpiLabel}>Can Recoveries</Text>
                  <View style={[s.iconBadge, { backgroundColor: Colors.infoSoft }]}>
                    <Ionicons name="water-outline" size={18} color={Colors.info} />
                  </View>
                </View>
                <Text style={s.kpiValue}>{recoveryCount}</Text>
                <Text style={s.kpiNote}>{cancelledRecoveryCount} cancelled; excluded from sales</Text>
              </View>
            </View>

            {/* Payment Mode Breakdown Card (Cash vs UPI QR) */}
            <Card style={s.paymentSplitCard}>
              <View style={s.sectionHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={s.sectionTitle}>Payment Breakdown</Text>
                  <Text style={s.sectionSubtitle}>
                    {range === 'today'
                      ? 'Today sales distribution by payment method'
                      : range === 'week' || range === '7days'
                      ? 'Weekly sales distribution by payment method'
                      : 'Monthly sales distribution by payment method'}
                  </Text>
                </View>
              </View>

              <View style={s.paymentSplitRow}>
                {/* Cash COD */}
                <View style={s.paymentSplitBox}>
                  <View style={s.paymentSplitIcon}>
                    <Ionicons name="cash-outline" size={20} color={Colors.brand700} />
                  </View>
                  <Text style={s.paymentSplitAmount}>₹{codRevenue.toLocaleString('en-IN')}</Text>
                  <Text style={s.paymentSplitLabel}>Cash on Delivery</Text>
                  <Text style={s.paymentSplitSub}>
                    {revenue > 0 ? `${Math.round((codRevenue / revenue) * 100)}% of sales` : '0%'}
                  </Text>
                </View>

                <View style={s.paymentSplitDivider} />

                {/* UPI QR */}
                <View style={s.paymentSplitBox}>
                  <View style={[s.paymentSplitIcon, { backgroundColor: Colors.accentSoft }]}>
                    <Ionicons name="qr-code-outline" size={20} color={Colors.accent} />
                  </View>
                  <Text style={s.paymentSplitAmount}>₹{upiRevenue.toLocaleString('en-IN')}</Text>
                  <Text style={s.paymentSplitLabel}>Store UPI QR</Text>
                  <Text style={s.paymentSplitSub}>
                    {upiOrders} orders {revenue > 0 ? `(${Math.round((upiRevenue / revenue) * 100)}%)` : ''}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Performance Highlights Bar */}
            <Card style={s.highlightCard}>
              <View style={s.highlightRow}>
                <View style={s.highlightItem}>
                  <Text style={s.highlightTitle}>Fulfillment Rate</Text>
                  <Text style={[s.highlightValue, { color: Colors.brand700 }]}>
                    {fulfillmentRate}%
                  </Text>
                </View>
                <View style={s.highlightDivider} />
                <View style={s.highlightItem}>
                  <Text style={s.highlightTitle}>Total Orders</Text>
                  <Text style={s.highlightValue}>{totalAttempted}</Text>
                </View>
                <View style={s.highlightDivider} />
                <View style={s.highlightItem}>
                  <Text style={s.highlightTitle}>Timeframe</Text>
                  <Text style={s.highlightValue} numberOfLines={1}>
                    {range === 'today'
                      ? 'Today'
                      : range === 'week' || range === '7days'
                      ? 'Weekly'
                      : 'Monthly'}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Daily Trend Chart (Per-day figures starting from 12 AM) */}
            <Card style={s.chartCard}>
              <View style={s.sectionHeader}>
                <View>
                  <Text style={s.sectionTitle}>
                    {range === 'today'
                      ? "Today's Delivery Sales"
                      : range === 'week' || range === '7days'
                      ? 'Weekly Daily Sales'
                      : 'Monthly Daily Sales'}
                  </Text>
                  <Text style={s.sectionSubtitle}>
                    {range === 'today'
                      ? 'Per-day sales recorded today'
                      : range === 'week' || range === '7days'
                      ? '7-Day breakdown (Sun to Sat)'
                      : `Per-day breakdown (${dailyBreakdown.length} days recorded)`}
                  </Text>
                </View>
                <Ionicons name="bar-chart-outline" size={20} color={Colors.brand700} />
              </View>

              {/* Selected Day Tooltip */}
              {selectedDay && (
                <View style={s.dayTooltip}>
                  <Text style={s.tooltipDate}>{selectedDay.fullLabel || selectedDay.date}</Text>
                  <Text style={s.tooltipDetails}>
                    Total: <Text style={s.bold}>₹{selectedDay.revenue.toLocaleString('en-IN')}</Text> | COD: <Text style={s.bold}>₹{selectedDay.codRevenue.toLocaleString('en-IN')}</Text> | UPI: <Text style={s.bold}>₹{selectedDay.upiRevenue.toLocaleString('en-IN')}</Text> | Orders: <Text style={s.bold}>{selectedDay.orders}</Text>
                  </Text>
                </View>
              )}

              {/* View-based Bar Chart with Y-Axis guides */}
              <View style={s.chartWrapper}>
                {/* Horizontal reference lines & Y-axis labels */}
                <View style={s.axisContainer}>
                  <View style={s.axisRow}>
                    <Text style={s.axisLabel}>
                      ₹{maxRevenue > 0 ? maxRevenue.toLocaleString('en-IN') : '0'}
                    </Text>
                    <View style={s.axisLine} />
                  </View>
                  <View style={s.axisRow}>
                    <Text style={s.axisLabel}>
                      ₹{maxRevenue > 0 ? Math.round(maxRevenue / 2).toLocaleString('en-IN') : '0'}
                    </Text>
                    <View style={[s.axisLine, s.axisLineDashed]} />
                  </View>
                  <View style={s.axisRow}>
                    <Text style={s.axisLabel}>₹0</Text>
                    <View style={s.axisLine} />
                  </View>
                </View>

                {/* Bars */}
                <View
                  style={[
                    s.chartContainer,
                    range === 'today' && { justifyContent: 'center', paddingLeft: 0 },
                  ]}
                >
                  {dailyBreakdown.map((item, idx) => {
                    const heightPercent = maxRevenue > 0
                      ? Math.max(Math.round((item.revenue / maxRevenue) * 95), 8)
                      : 8;

                    const isSelected = selectedDay?.date === item.date && range !== 'today';

                    return (
                      <TouchableOpacity
                        key={item.date}
                        style={[
                          s.barColumn,
                          range === 'today' && { flex: 0, width: 84, maxWidth: 84 },
                        ]}
                        onPress={() => {
                          if (range === 'today') return;
                          Haptics.selectionAsync();
                          setSelectedDay(isSelected ? null : item);
                        }}
                        activeOpacity={range === 'today' ? 1 : 0.7}
                      >
                        <View style={s.barTrack}>
                          {/* Exact Value above bar for single day or selected */}
                          {(range === 'today' || isSelected) && item.revenue > 0 && (
                            <Text style={s.barValueAbove} numberOfLines={1}>
                              ₹{item.revenue.toLocaleString('en-IN')}
                            </Text>
                          )}
                          <View
                            style={[
                              s.barFill,
                              { height: heightPercent },
                              isSelected && s.barFillSelected,
                              item.revenue === 0 && s.barFillZero,
                              range === 'today' && { width: 44, maxWidth: 44, borderRadius: Radius.sm },
                            ]}
                          />
                        </View>
                        <Text
                          style={[
                            s.barLabel,
                            isSelected && s.barLabelSelected,
                            range === '30days' && idx % 5 !== 0 && s.barLabelHidden,
                          ]}
                          numberOfLines={1}
                        >
                          {item.label}
                        </Text>
                        {range === 'today' && (
                          <Text style={s.barSubLabel}>{item.orders} orders</Text>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </Card>

            {/* Top 5 Items Section */}
            <Card style={s.topItemsCard}>
              <View style={s.sectionHeader}>
                <View>
                  <Text style={s.sectionTitle}>Top Selling Items</Text>
                  <Text style={s.sectionSubtitle}>Ranked by quantity delivered</Text>
                </View>
                <Ionicons name="trophy-outline" size={20} color={Colors.warning} />
              </View>

              {itemsLoading && topItems.length === 0 ? (
                <View style={{ paddingVertical: Spacing.md }}>
                  <CardSkeleton />
                </View>
              ) : topItems.length === 0 ? (
                <View style={s.noItemsBox}>
                  <Ionicons name="cube-outline" size={36} color={Colors.inkSoft} style={{ marginBottom: Spacing.sm }} />
                  <Text style={s.noItemsText}>No items delivered yet in this period</Text>
                </View>
              ) : (
                <View style={s.topItemsList}>
                  {topItems.map((item, index) => {
                    const widthPercent = Math.max(Math.round((item.qty / maxItemQty) * 100), 5);
                    const rankColors = [Colors.warning, Colors.inkMuted, Colors.warningDark, Colors.brand700, Colors.brand700];

                    return (
                      <View key={item.id} style={s.topItemRow}>
                        <View style={s.topItemHeader}>
                          <View style={s.rankBadgeWrap}>
                            <View style={[s.rankBadge, { backgroundColor: rankColors[index] || Colors.brand700 }]}>
                              <Text style={s.rankNumber}>#{index + 1}</Text>
                            </View>
                            <View style={s.itemInfo}>
                              <Text style={s.itemName} numberOfLines={1}>{item.name}</Text>
                              {item.unit ? <Text style={s.itemUnit}>{item.unit}</Text> : null}
                            </View>
                          </View>
                          <Text style={s.itemQty}>{item.qty} units</Text>
                        </View>

                        {/* Bar progress */}
                        <View style={s.itemProgressTrack}>
                          <View
                            style={[
                              s.itemProgressFill,
                              {
                                width: `${widthPercent}%`,
                                backgroundColor: index === 0 ? Colors.warning : Colors.brand700,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </Card>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  content: {
    flex: 1,
    padding: Spacing.lg,
  },
  rangeBar: {
    flexDirection: 'row',
    backgroundColor: Colors.card,
    padding: Spacing.xs,
    borderRadius: Radius.chip,
    borderWidth: 1,
    borderColor: Colors.line,
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
    ...Shadow.card,
  },
  rangeChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: Radius.chip - 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  rangeChipActive: {
    backgroundColor: Colors.brand900,
  },
  rangeText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
  },
  rangeTextActive: {
    color: Colors.white,
    fontFamily: Fonts.heavy,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl * 2,
    gap: Spacing.lg,
  },
  loadingContainer: {
    gap: Spacing.md,
  },

  // Payment Breakdown Card
  paymentSplitCard: {
    padding: Spacing.md,
  },
  paymentSplitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.xs,
  },
  paymentSplitBox: {
    flex: 1,
    alignItems: 'center',
  },
  paymentSplitIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.brandSoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  paymentSplitAmount: {
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  paymentSplitLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  paymentSplitSub: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: 1,
  },
  paymentSplitDivider: {
    width: 1,
    height: 50,
    backgroundColor: Colors.line,
    marginHorizontal: Spacing.md,
  },

  // KPI Grid
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  kpiCard: {
    width: (SCREEN_WIDTH - Spacing.lg * 2 - Spacing.md) / 2,
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.md,
    ...Shadow.card,
  },
  kpiHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  kpiLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    flex: 1,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  kpiValue: {
    fontSize: FontSize.xl,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
    marginTop: Spacing.xxs,
  },
  kpiNote: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },

  // Highlights
  highlightCard: {
    padding: Spacing.md,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  highlightItem: {
    flex: 1,
    alignItems: 'center',
  },
  highlightTitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginBottom: Spacing.xxs,
  },
  highlightValue: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  highlightDivider: {
    width: 1,
    height: 28,
    backgroundColor: Colors.line,
  },

  // Chart
  chartCard: {
    padding: Spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: Spacing.md,
  },
  sectionTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  sectionSubtitle: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  dayTooltip: {
    backgroundColor: Colors.brand900,
    borderRadius: Radius.button,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    marginBottom: Spacing.sm,
    alignSelf: 'flex-start',
  },
  tooltipDate: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.white,
  },
  tooltipDetails: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.onBrandSoft,
  },
  bold: {
    fontFamily: Fonts.heavy,
    color: Colors.warning,
  },
  chartWrapper: {
    position: 'relative',
    height: 155,
    marginTop: Spacing.sm,
  },
  axisContainer: {
    position: 'absolute',
    top: 14,
    bottom: 22,
    left: 0,
    right: 0,
    justifyContent: 'space-between',
    zIndex: 0,
  },
  axisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  axisLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    width: 38,
    textAlign: 'right',
  },
  axisLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.line,
  },
  axisLineDashed: {
    opacity: 0.5,
  },
  chartContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: '100%',
    paddingLeft: 44,
    paddingRight: Spacing.xs,
    zIndex: 1,
    gap: Spacing.xs,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
    height: '100%',
    justifyContent: 'flex-end',
    maxWidth: 36,
  },
  barTrack: {
    flex: 1,
    width: '100%',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: Spacing.xxs,
  },
  barValueAbove: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.heavy,
    color: Colors.brand700,
    marginBottom: Spacing.xs,
    textAlign: 'center',
  },
  barFill: {
    width: '75%',
    maxWidth: 24,
    backgroundColor: Colors.brand700,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    minHeight: 6,
  },
  barFillSelected: {
    backgroundColor: Colors.brand900,
    borderWidth: 1.5,
    borderColor: Colors.successLine,
  },
  barFillZero: {
    backgroundColor: Colors.line,
  },
  barLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  barLabelSelected: {
    color: Colors.brand900,
    fontFamily: Fonts.heavy,
  },
  barLabelHidden: {
    opacity: 0,
  },
  barSubLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginTop: 1,
  },

  // Top Items
  topItemsCard: {
    padding: Spacing.md,
  },
  noItemsBox: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
  },
  noItemsText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  topItemsList: {
    gap: Spacing.md,
  },
  topItemRow: {
    gap: Spacing.xs,
  },
  topItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rankBadgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  rankBadge: {
    width: 22,
    height: 22,
    borderRadius: Radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  rankNumber: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.heavy,
    color: Colors.white,
  },
  itemInfo: {
    flex: 1,
  },
  itemName: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  itemUnit: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  itemQty: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
  itemProgressTrack: {
    height: 6,
    backgroundColor: Colors.bg,
    borderRadius: 3,
    overflow: 'hidden',
  },
  itemProgressFill: {
    height: '100%',
    borderRadius: 3,
  },
  qrBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.card,
    borderWidth: 1.5,
    borderColor: Colors.brand700,
    borderRadius: Radius.card,
    padding: Spacing.md,
    ...Shadow.card,
  },
  qrBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  qrBannerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.brand700,
    justifyContent: 'center',
    alignItems: 'center',
  },
  qrBannerTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
  qrBannerSub: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  qrBannerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    backgroundColor: Colors.warning,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.chip,
  },
  qrBannerActionTxt: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.heavy,
    color: Colors.brand900,
  },
});
