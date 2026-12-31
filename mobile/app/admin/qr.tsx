// app/admin/qr.tsx — Store UPI QR Codes & Sales Management Screen
import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  Modal,
  Image,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { preparePhoto } from '../../services/photos';
import * as Haptics from 'expo-haptics';
import { Colors, Spacing, Radius, FontSize, Shadow, Fonts, TouchTarget } from '../../theme';
import { useQRCodes } from '../../hooks/useQRCodes';
import { useStats } from '../../hooks/useStats';
import {
  saveQRCode,
  setDefaultQRCode,
  deleteQRCode,
  MAX_QR_CODES,
} from '../../services/qr';
import { ScreenHeader, Card, Button, useToast, CardSkeleton, ErrorState } from '../../components/ui';
import type { QRCodeItem } from '../../types';

export default function AdminQRScreen() {
  const { showToast } = useToast();
  const { qrCodes, defaultQR, loading, error, refresh } = useQRCodes();
  const { computeMetrics } = useStats();

  // Timeframe filter state: 'today' (12 AM) | 'week' (Sun 12 AM) | 'month' (1st 12 AM) | 'all'
  const [qrTimeframe, setQrTimeframe] = useState<'today' | 'week' | 'month' | 'all'>('week');
  const [clickTime, setClickTime] = useState<Date>(new Date());

  // Modal State for Add / Edit
  const [modalVisible, setModalVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [merchantName, setMerchantName] = useState('Anandhi Stores');
  const [imageUrl, setImageUrl] = useState('');
  const [makeDefault, setMakeDefault] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Preview QR Modal
  const [previewQR, setPreviewQR] = useState<QRCodeItem | null>(null);

  // Stats for the active timeframe
  const statsMetrics = useMemo(() => {
    if (qrTimeframe === 'all') return null;
    return computeMetrics(qrTimeframe, clickTime);
  }, [computeMetrics, qrTimeframe, clickTime]);

  // Aggregated Sales Metrics for active default QR (or overall if no default)
  const displayQRRevenue = useMemo(() => {
    if (defaultQR) {
      if (qrTimeframe === 'all') return defaultQR.totalSales || 0;
      return statsMetrics?.qrSalesMap?.[defaultQR.id] || 0;
    }
    if (qrTimeframe === 'all') {
      return qrCodes.reduce((sum, q) => sum + (q.totalSales || 0), 0);
    }
    return statsMetrics?.upiRevenue || 0;
  }, [qrCodes, defaultQR, qrTimeframe, statsMetrics]);

  const displayQROrders = useMemo(() => {
    if (defaultQR) {
      if (qrTimeframe === 'all') return defaultQR.orderCount || 0;
      return statsMetrics?.qrOrdersMap?.[defaultQR.id] || 0;
    }
    if (qrTimeframe === 'all') {
      return qrCodes.reduce((sum, q) => sum + (q.orderCount || 0), 0);
    }
    return statsMetrics?.upiOrders || 0;
  }, [qrCodes, defaultQR, qrTimeframe, statsMetrics]);

  const canAddMore = qrCodes.length < MAX_QR_CODES;

  const handleOpenAddModal = () => {
    if (!canAddMore) {
      Alert.alert(
        'Limit Reached',
        `You have saved all ${MAX_QR_CODES} allowed QR codes. Please delete or edit an existing QR code to add another.`,
      );
      return;
    }
    setEditingId(null);
    setName('');
    setUpiId('');
    setMerchantName('Anandhi Stores');
    setImageUrl('');
    setMakeDefault(qrCodes.length === 0);
    setModalVisible(true);
  };

  const handleOpenEditModal = (item: QRCodeItem) => {
    setEditingId(item.id);
    setName(item.name);
    setUpiId(item.upiId);
    setMerchantName(item.merchantName || 'Anandhi Stores');
    setImageUrl(item.imageUrl || '');
    setMakeDefault(Boolean(item.isDefault));
    setModalVisible(true);
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    const trimmedUpi = upiId.trim();

    if (!trimmedName) {
      showToast('Please enter a display name for the QR code', 'info');
      return;
    }
    if (!trimmedUpi || !trimmedUpi.includes('@')) {
      showToast('Please enter a valid UPI ID (e.g. storename@okaxis)', 'error');
      return;
    }

    try {
      setSubmitting(true);
      await saveQRCode({
        id: editingId || undefined,
        name: trimmedName,
        upiId: trimmedUpi,
        merchantName: merchantName.trim() || 'Anandhi Stores',
        imageUrl: imageUrl.trim() || undefined,
        isDefault: makeDefault,
      });

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast(
        editingId ? 'QR code updated successfully!' : 'New QR code saved!',
        'success',
      );
      setModalVisible(false);
      refresh();
    } catch (err: any) {
      showToast(err.message || 'Failed to save QR code', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetDefault = async (qr: QRCodeItem) => {
    if (qr.isDefault) return;
    try {
      Haptics.selectionAsync();
      await setDefaultQRCode(qr.id);
      showToast(`"${qr.name}" is now the active default QR!`, 'success');
      refresh();
    } catch (err: any) {
      showToast('Failed to update default QR', 'error');
    }
  };

  const handleDelete = (qr: QRCodeItem) => {
    if (qrCodes.length <= 1) {
      Alert.alert('Cannot Delete', 'At least one QR code is required for customer UPI payments.');
      return;
    }

    Alert.alert(
      'Permanently Delete QR Code',
      `Are you sure you want to permanently remove "${qr.name}"? This cannot be undone.\n\nPast sales entries will be preserved in your analytics.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteQRCode(qr.id);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
              showToast(`Deleted "${qr.name}"`, 'info');
              refresh();
            } catch (err) {
              showToast('Failed to delete QR code', 'error');
            }
          },
        },
      ],
    );
  };

  return (
    <View style={s.container}>
      <ScreenHeader
        title="QR Code Management"
      />

      {error && <ErrorState message={error.message} onRetry={refresh} />}
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Sales & Capacity Hero Banner */}
        <View style={s.heroCard}>
          {/* Timeframe Switcher */}
          <View style={s.qrTimeframeBar}>
            <TouchableOpacity
              style={[s.qrTfChip, qrTimeframe === 'today' && s.qrTfChipActive]}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                Haptics.selectionAsync();
                setClickTime(new Date());
                setQrTimeframe('today');
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Filter today QR sales"
            >
              <Text style={[s.qrTfTxt, qrTimeframe === 'today' && s.qrTfTxtActive]}>Today</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.qrTfChip, qrTimeframe === 'week' && s.qrTfChipActive]}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                Haptics.selectionAsync();
                setClickTime(new Date());
                setQrTimeframe('week');
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Filter weekly QR sales"
            >
              <Text style={[s.qrTfTxt, qrTimeframe === 'week' && s.qrTfTxtActive]}>Weekly</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.qrTfChip, qrTimeframe === 'month' && s.qrTfChipActive]}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                Haptics.selectionAsync();
                setClickTime(new Date());
                setQrTimeframe('month');
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Filter monthly QR sales"
            >
              <Text style={[s.qrTfTxt, qrTimeframe === 'month' && s.qrTfTxtActive]}>Monthly</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.qrTfChip, qrTimeframe === 'all' && s.qrTfChipActive]}
              hitSlop={{ top: 4, bottom: 4 }}
              onPress={() => {
                Haptics.selectionAsync();
                setClickTime(new Date());
                setQrTimeframe('all');
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="View all-time lifetime QR sales"
            >
              <Text style={[s.qrTfTxt, qrTimeframe === 'all' && s.qrTfTxtActive]}>All Time</Text>
            </TouchableOpacity>
          </View>

          {/* Revenue & Slot Capacity Row */}
          <View style={s.heroTop}>
            <View>
              <Text style={s.heroLabel}>REVENUE</Text>
              <Text style={s.heroRevenue}>₹{displayQRRevenue.toLocaleString('en-IN')}</Text>
            </View>
            <View style={s.capacityPill}>
              <Ionicons name="hardware-chip-outline" size={14} color={Colors.brand700} />
              <Text style={s.capacityTxt}>
                {qrCodes.length} / {MAX_QR_CODES} Slots Used
              </Text>
            </View>
          </View>

          {/* Stats Summary Row */}
          <View style={s.heroStatsRow}>
            <View style={s.heroStatItem}>
              <Text style={s.heroStatVal}>{displayQROrders}</Text>
              <Text style={s.heroStatSub}>Orders Paid via QR</Text>
            </View>
            <View style={s.heroStatDivider} />
            <View style={s.heroStatItem}>
              <Text style={s.heroStatVal} numberOfLines={1}>
                {defaultQR?.name || 'None'}
              </Text>
              <Text style={s.heroStatSub}>Active Default QR</Text>
            </View>
          </View>
        </View>

        {loading ? (
          <View style={{ gap: Spacing.md }}>
            <CardSkeleton />
            <CardSkeleton />
          </View>
        ) : qrCodes.length === 0 ? (
          <View style={s.emptyBox}>
            <Ionicons name="qr-code-outline" size={48} color={Colors.inkSoft} />
            <Text style={s.emptyTitle}>No QR Codes Configured</Text>
            <Text style={s.emptySub}>
              Tap the button below to add your primary Google Pay or PhonePe QR code.
            </Text>
            <Button label="+ Add First QR Code" onPress={handleOpenAddModal} />
          </View>
        ) : (
          qrCodes.map((item, idx) => {
            const qrImage = item.imageUrl || '';

            const rawTs = item.lastUsedAt as any;
            const lastUsedFormatted = rawTs
              ? (typeof rawTs.toDate === 'function'
                  ? rawTs.toDate()
                  : new Date(rawTs.seconds ? rawTs.seconds * 1000 : rawTs)
                ).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })
              : 'Never used';

            const periodSales = qrTimeframe === 'all'
              ? (item.totalSales || 0)
              : (statsMetrics?.qrSalesMap?.[item.id] || 0);

            const periodOrders = qrTimeframe === 'all'
              ? (item.orderCount || 0)
              : (statsMetrics?.qrOrdersMap?.[item.id] || 0);

            return (
              <Card
                key={item.id}
                style={[s.qrCard, item.isDefault && s.qrCardDefault]}
              >
                {/* Header Row */}
                <View style={s.qrCardTop}>
                  <View style={{ flex: 1 }}>
                    <View style={s.qrTitleRow}>
                      <Text
                        style={s.qrName}
                        numberOfLines={1}
                        accessibilityLabel={`QR Code: ${item.name}`}
                        accessibilityHint={`UPI ID: ${item.upiId}`}
                      >
                        {item.name}
                      </Text>
                      {item.isDefault && (
                        <View style={s.activeBadge}>
                          <Ionicons name="star" size={11} color={Colors.white} />
                          <Text style={s.activeBadgeTxt}>ACTIVE DEFAULT</Text>
                        </View>
                      )}
                    </View>
                    <Text
                      style={s.qrUpiId}
                      numberOfLines={1}
                      accessibilityLabel={`UPI ID: ${item.upiId}`}
                    >
                      {item.upiId}
                    </Text>
                  </View>

                  {/* Thumbnail */}
                  <TouchableOpacity
                    onPress={() => setPreviewQR(item)}
                    activeOpacity={0.8}
                    style={s.qrThumbContainer}
                    accessibilityRole="button"
                    accessibilityLabel="Preview enlarged QR code"
                  >
                    <Image source={{ uri: qrImage }} style={s.qrThumb} />
                    <View style={s.qrThumbZoom}>
                      <Ionicons name="scan-outline" size={12} color={Colors.white} />
                    </View>
                  </TouchableOpacity>
                </View>

                {/* Sales Tracking Box */}
                <View style={s.salesBox}>
                  <View style={s.salesCol}>
                    <Text style={s.salesVal}>₹{periodSales.toLocaleString('en-IN')}</Text>
                    <Text style={s.salesLabel} numberOfLines={1}>
                      {qrTimeframe === 'today'
                        ? 'Today Sales'
                        : qrTimeframe === 'week'
                        ? 'Weekly Sales'
                        : qrTimeframe === 'month'
                        ? 'Monthly Sales'
                        : 'All-Time Sales'}
                    </Text>
                  </View>
                  <View style={s.salesDivider} />
                  <View style={s.salesCol}>
                    <Text style={s.salesVal}>{periodOrders}</Text>
                    <Text style={s.salesLabel}>Orders Paid</Text>
                  </View>
                  <View style={s.salesDivider} />
                  <View style={s.salesCol}>
                    <Text style={s.salesVal}>₹{(item.totalSales || 0).toLocaleString('en-IN')}</Text>
                    <Text style={s.salesLabel}>All-Time Total</Text>
                  </View>
                </View>

                {/* Actions Footer */}
                <View style={s.qrActions}>
                  {!item.isDefault ? (
                    <TouchableOpacity
                      style={s.setDefaultBtn}
                      onPress={() => handleSetDefault(item)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel="Make this QR the active default"
                    >
                      <Ionicons name="checkmark-circle-outline" size={16} color={Colors.brand900} />
                      <Text style={s.setDefaultBtnTxt} numberOfLines={1}>Set as Default</Text>
                    </TouchableOpacity>
                  ) : (
                    <View style={s.defaultConfirmedTag}>
                      <Ionicons name="checkmark-done" size={16} color={Colors.brand700} />
                      <Text style={s.defaultConfirmedTxt} numberOfLines={1}>Active on Agent Screens</Text>
                    </View>
                  )}

                  <View style={s.qrActionRight}>
                    <TouchableOpacity
                      style={s.iconActionBtn}
                      onPress={() => handleOpenEditModal(item)}
                      accessibilityRole="button"
                      accessibilityLabel="Edit QR code details"
                    >
                      <Ionicons name="pencil" size={18} color={Colors.inkSoft} />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={s.iconActionBtn}
                      onPress={() => handleDelete(item)}
                      accessibilityRole="button"
                      accessibilityLabel="Delete QR code"
                    >
                      <Ionicons name="trash-outline" size={18} color={Colors.danger} />
                    </TouchableOpacity>
                  </View>
                </View>
              </Card>
            );
          })
        )}

        {/* Add QR Button at bottom */}
        {canAddMore && qrCodes.length > 0 && (
          <TouchableOpacity
            style={s.bottomAddBtn}
            onPress={handleOpenAddModal}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Add another QR code, ${MAX_QR_CODES - qrCodes.length} slots remaining`}
          >
            <Ionicons name="add-circle-outline" size={20} color={Colors.brand700} />
            <Text style={s.bottomAddTxt} numberOfLines={2}>
              Add Another QR Code ({MAX_QR_CODES - qrCodes.length} remaining)
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Add / Edit QR Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle} numberOfLines={1}>
                {editingId ? 'Edit QR Code' : 'Add New QR Code'}
              </Text>
              <TouchableOpacity
                onPress={() => setModalVisible(false)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Close QR code form"
              >
                <Ionicons name="close" size={24} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={s.modalForm}>
              <View style={s.field}>
                <Text style={s.label}>Display Name *</Text>
                <TextInput
                  style={s.input}
                  placeholder="e.g. Primary GPay, Counter Paytm"
                  placeholderTextColor={Colors.inkMuted}
                  value={name}
                  onChangeText={setName}
                  maxLength={40}
                  accessibilityLabel="Display name for this QR code"
                  accessibilityHint="Maximum 40 characters"
                />
              </View>

              <View style={s.field}>
                <Text style={s.label}>UPI ID (VPA) *</Text>
                <TextInput
                  style={s.input}
                  placeholder="e.g. anandhistores@okaxis"
                  placeholderTextColor={Colors.inkMuted}
                  value={upiId}
                  onChangeText={setUpiId}
                  autoCapitalize="none"
                  autoCorrect={false}
                  accessibilityLabel="UPI virtual payment address"
                  accessibilityHint="Format: username@bankname"
                />
              </View>

              <View style={s.field}>
                <Text style={s.label}>Merchant / Payee Name</Text>
                <TextInput
                  style={s.input}
                  placeholder="Anandhi Stores"
                  placeholderTextColor={Colors.inkMuted}
                  value={merchantName}
                  onChangeText={setMerchantName}
                  accessibilityLabel="Merchant or payee name"
                />
              </View>

              <View style={s.field}>
                <Button
                  label="Upload payment QR photo"
                  onPress={async () => { try { const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1] }); if (!result.canceled) setImageUrl(await preparePhoto(result.assets[0], 'qr')); } catch (error) { showToast(error instanceof Error ? error.message : 'Could not load QR', 'error'); } }}
                  accessibilityLabel="Choose QR code photo from gallery or camera"
                />
                <Text style={s.label}>Payment QR image (required)</Text>
                <TextInput
                  style={s.input}
                  placeholder={imageUrl.startsWith('data:') ? 'Uploaded QR attached' : 'Upload a QR or paste its image URL'}
                  placeholderTextColor={Colors.inkMuted}
                  value={imageUrl.startsWith('data:') ? '' : imageUrl}
                  onChangeText={setImageUrl}
                  autoCapitalize="none"
                  returnKeyType="done"
                  blurOnSubmit
                  accessibilityLabel="QR code image URL"
                  accessibilityHint={imageUrl.startsWith('data:') ? 'QR code photo has been uploaded' : 'Enter image URL or use upload button'}
                />
              </View>

              <TouchableOpacity
                style={s.toggleRow}
                onPress={() => setMakeDefault(!makeDefault)}
                activeOpacity={0.8}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: makeDefault }}
                accessibilityLabel="Set as active default QR for agent screens"
              >
                <Ionicons
                  name={makeDefault ? 'checkbox' : 'square-outline'}
                  size={24}
                  color={makeDefault ? Colors.brand700 : Colors.inkSoft}
                />
                <View style={{ flex: 1, marginLeft: Spacing.sm }}>
                  <Text style={s.toggleTitle}>Set as Active Default QR</Text>
                  <Text style={s.toggleSub}>
                    Agents will present this QR to customers during delivery
                  </Text>
                </View>
              </TouchableOpacity>

              <View style={s.modalBtnRow}>
                <Button
                  label={submitting ? 'Saving...' : editingId ? 'Update QR' : 'Save QR Code'}
                  onPress={handleSave}
                  loading={submitting}
                  disabled={submitting}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Enlarged QR Preview Modal */}
      <Modal
        visible={previewQR !== null}
        animationType="fade"
        transparent
        onRequestClose={() => setPreviewQR(null)}
      >
        <View style={s.previewOverlay}>
          <View style={s.previewCard}>
            <View style={s.previewTop}>
              <Text style={s.previewTitle} numberOfLines={1}>{previewQR?.name}</Text>
              <TouchableOpacity
                onPress={() => setPreviewQR(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel="Close preview"
              >
                <Ionicons name="close" size={24} color={Colors.ink} />
              </TouchableOpacity>
            </View>

            {previewQR && (
              <View style={s.previewBody}>
                <Image
                  source={{
                    uri:
                      previewQR.imageUrl || ''
                  }}
                  style={s.previewImage}
                />
                <Text style={s.previewUpi}>{previewQR.upiId}</Text>
                <Text style={s.previewPayee}>Payee: {previewQR.merchantName}</Text>
                <Text style={s.previewHint}>
                  Scan using Google Pay, PhonePe, Paytm, or BHIM UPI
                </Text>
              </View>
            )}

            <Button label="Close Preview" onPress={() => setPreviewQR(null)} variant="secondary" />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  content: {
    padding: Spacing.lg,
    paddingBottom: Spacing.xxl * 3,
    gap: Spacing.lg,
  },

  // Hero Card
  heroCard: {
    backgroundColor: Colors.brand900,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    ...Shadow.card,
  },
  qrTimeframeBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: Radius.button,
    padding: Spacing.xxs,
    marginBottom: Spacing.md,
    gap: Spacing.xs,
  },
  qrTfChip: {
    flex: 1,
    minHeight: TouchTarget - Spacing.sm,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.button - 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrTfChipActive: {
    backgroundColor: Colors.white,
  },
  qrTfTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.onBrandSoft,
  },
  qrTfTxtActive: {
    color: Colors.brand900,
    fontFamily: Fonts.bold,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  heroLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.onBrandSoft,
    letterSpacing: 1.2,
  },
  heroRevenue: {
    fontSize: FontSize.xxl,
    fontFamily: Fonts.heavy,
    color: Colors.white,
    marginTop: Spacing.xxs,
  },
  capacityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 1,
    backgroundColor: Colors.brandSoft,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.chip,
  },
  capacityTxt: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand900,
  },
  heroStatsRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: Radius.button,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
  },
  heroStatItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  heroStatVal: {
    fontSize: FontSize.md,
    fontFamily: Fonts.heavy,
    color: Colors.white,
  },
  heroStatSub: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.onBrandSoft,
    marginTop: Spacing.xxs,
  },
  heroStatDivider: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },

  // QR Cards
  qrCard: {
    padding: Spacing.md,
    borderRadius: Radius.card,
    backgroundColor: Colors.card,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  qrCardDefault: {
    borderColor: Colors.brand700,
    backgroundColor: Colors.brandSoft,
  },
  qrCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  qrTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  qrName: {
    flexShrink: 1,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xxs,
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.chip,
  },
  activeBadgeTxt: {
    color: Colors.white,
    fontSize: FontSize.xxs,
    fontFamily: Fonts.bold,
    letterSpacing: 0.4,
  },
  qrUpiId: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xs,
  },
  qrThumbContainer: {
    width: 64,
    height: 64,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.line,
    backgroundColor: Colors.card,
    overflow: 'hidden',
    position: 'relative',
  },
  qrThumb: {
    width: '100%',
    height: '100%',
  },
  qrThumbZoom: {
    position: 'absolute',
    bottom: Spacing.xxs,
    right: Spacing.xxs,
    backgroundColor: Colors.overlay,
    borderRadius: Radius.xs,
    padding: Spacing.xxs,
  },

  // Sales Box
  salesBox: {
    flexDirection: 'row',
    backgroundColor: Colors.bg,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    marginTop: Spacing.md,
  },
  salesCol: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  salesVal: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  salesLabel: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  salesDivider: {
    width: 1,
    backgroundColor: Colors.line,
  },

  // Actions
  qrActions: {
    gap: Spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.line,
  },
  setDefaultBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    flexShrink: 1,
    minHeight: TouchTarget,
    backgroundColor: Colors.brandSoft,
    borderWidth: 1,
    borderColor: Colors.brandLine,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.button,
  },
  setDefaultBtnTxt: {
    flexShrink: 1,
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },
  defaultConfirmedTag: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  defaultConfirmedTxt: {
    flexShrink: 1,
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
  qrActionRight: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  iconActionBtn: {
    width: TouchTarget,
    height: TouchTarget,
    borderRadius: Radius.chip,
    backgroundColor: Colors.bg,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.line,
  },

  bottomAddBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.xs,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.brand700,
    borderRadius: Radius.card,
    padding: Spacing.md,
    minHeight: TouchTarget + Spacing.sm,
    backgroundColor: Colors.brandSoft,
  },
  bottomAddTxt: {
    flexShrink: 1,
    textAlign: 'center',
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.brand700,
  },

  emptyBox: {
    alignItems: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
  },
  emptyTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  emptySub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    textAlign: 'center',
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.card,
    borderTopLeftRadius: Radius.sheet,
    borderTopRightRadius: Radius.sheet,
    maxHeight: '90%',
    padding: Spacing.lg,
  },
  modalHeader: {
    gap: Spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    flex: 1,
    fontSize: FontSize.lg,
    fontFamily: Fonts.heavy,
    color: Colors.ink,
  },
  modalForm: {
    gap: Spacing.md,
    paddingBottom: Spacing.xxl,
  },
  field: {
    gap: Spacing.xs,
  },
  label: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: Colors.lineStrong,
    borderRadius: Radius.button,
    paddingHorizontal: Spacing.md,
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.ink,
    backgroundColor: Colors.card,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: TouchTarget,
    paddingVertical: Spacing.xs,
  },
  toggleTitle: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  toggleSub: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  modalBtnRow: {
    marginTop: Spacing.sm,
  },

  // Preview Modal
  previewOverlay: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  previewCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    alignItems: 'center',
    ...Shadow.card,
  },
  previewTop: {
    gap: Spacing.md,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  previewTitle: {
    flex: 1,
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  previewBody: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  previewImage: {
    width: 240,
    height: 240,
    borderRadius: Radius.sm,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.line,
    marginBottom: Spacing.md,
  },
  previewUpi: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.brand900,
  },
  previewPayee: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    marginTop: Spacing.xxs,
  },
  previewHint: {
    fontSize: FontSize.xxs,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
});
