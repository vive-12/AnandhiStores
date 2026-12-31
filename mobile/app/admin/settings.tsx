// app/admin/settings.tsx — Store Settings & Configuration screen for Admin
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Spacing, Radius, FontSize, Shadow, Fonts, TouchTarget } from '../../theme';
import { useSettings } from '../../hooks/useSettings';
import { saveSettings } from '../../services/settings';
import { SUPPORT_PHONE as DEFAULT_SUPPORT_PHONE } from '../../services/accountHelp';
import { ScreenHeader, Button, useToast, ErrorState } from '../../components/ui';
import type { Settings } from '../../types';

export default function AdminSettingsScreen({ onBack }: { onBack?: () => void } = {}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { settings, loading, error, refresh } = useSettings();

  const [instantDeliveryEnabled, setInstantDeliveryEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form states
  const [minOrderValue, setMinOrderValue] = useState('99');
  const [deliveryFee, setDeliveryFee] = useState('20');
  const [freeDeliveryAbove, setFreeDeliveryAbove] = useState('299');
  const [openTime, setOpenTime] = useState('07:00');
  const [closeTime, setCloseTime] = useState('21:00');
  const [isStoreOpenOverride, setIsStoreOpenOverride] = useState<null | true | false>(null);
  const [slots, setSlots] = useState<string[]>(['5 min', 'Morning 7–9 AM', 'Evening 5–7 PM']);
  const [newSlotInput, setNewSlotInput] = useState('');
  const [agentFeePerDelivery, setAgentFeePerDelivery] = useState('30');
  const [supportPhone, setSupportPhone] = useState(DEFAULT_SUPPORT_PHONE);

  // Populate from Firestore
  useEffect(() => {
    if (settings) {
      setInstantDeliveryEnabled(settings.instantDeliveryEnabled !== false);
      setMinOrderValue(String(settings.minOrderValue ?? 99));
      setDeliveryFee(String(settings.deliveryFee ?? 20));
      setFreeDeliveryAbove(String(settings.freeDeliveryAbove ?? 299));
      setOpenTime(settings.openTime || '07:00');
      setCloseTime(settings.closeTime || '21:00');
      setIsStoreOpenOverride(settings.isStoreOpenOverride ?? null);
      if (Array.isArray(settings.slots) && settings.slots.length > 0) {
        setSlots(settings.slots.map(s => (typeof s === 'string' && s.trim().toUpperCase() === 'ASAP' ? '5 min' : s)));
      }
      setAgentFeePerDelivery(String(settings.agentFeePerDelivery ?? 30));
      setSupportPhone(settings.supportPhone || DEFAULT_SUPPORT_PHONE);
    }
  }, [settings]);

  // Add a new delivery slot
  const handleAddSlot = () => {
    const trimmed = newSlotInput.trim();
    if (!trimmed) return;
    if (slots.includes(trimmed)) {
      showToast('Slot already exists', 'info');
      return;
    }
    setSlots(prev => [...prev, trimmed]);
    setNewSlotInput('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  // Remove a delivery slot
  const handleRemoveSlot = (indexToRemove: number) => {
    if (slots.length <= 1) {
      Alert.alert('Required', 'At least one delivery slot is required.');
      return;
    }
    setSlots(prev => prev.filter((_, idx) => idx !== indexToRemove));
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  // Move slot up
  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    setSlots(prev => {
      const copy = [...prev];
      const temp = copy[index - 1];
      copy[index - 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
    Haptics.selectionAsync();
  };

  // Move slot down
  const handleMoveDown = (index: number) => {
    if (index === slots.length - 1) return;
    setSlots(prev => {
      const copy = [...prev];
      const temp = copy[index + 1];
      copy[index + 1] = copy[index];
      copy[index] = temp;
      return copy;
    });
    Haptics.selectionAsync();
  };

  // Validate and Save
  const handleSave = async () => {
    if (saving) return;

    const minOrder = parseFloat(minOrderValue);
    const fee = parseFloat(deliveryFee);
    const freeAbove = parseFloat(freeDeliveryAbove);
    const agentFee = parseFloat(agentFeePerDelivery);

    if (isNaN(minOrder) || minOrder < 0) {
      Alert.alert('Invalid Input', 'Please enter a valid minimum order value.');
      return;
    }
    if (isNaN(fee) || fee < 0) {
      Alert.alert('Invalid Input', 'Please enter a valid delivery fee.');
      return;
    }
    if (isNaN(freeAbove) || freeAbove < 0) {
      Alert.alert('Invalid Input', 'Please enter a valid free delivery threshold.');
      return;
    }
    if (isNaN(agentFee) || agentFee < 0) {
      Alert.alert('Invalid Input', 'Please enter a valid agent delivery fee.');
      return;
    }

    // Time validation (HH:mm)
    const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
    if (!timeRegex.test(openTime.trim()) || !timeRegex.test(closeTime.trim())) {
      Alert.alert('Invalid Time', 'Store hours must be in 24-hour HH:mm format (e.g. 07:00, 21:30).');
      return;
    }

    const cleanSupportPhone = supportPhone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanSupportPhone)) {
      Alert.alert('Invalid Phone', 'Enter a valid 10-digit mobile number for customer support.');
      return;
    }

    if (slots.length === 0) {
      Alert.alert('Delivery Slots', 'Please add at least one delivery slot.');
      return;
    }

    setSaving(true);
    try {
      const updatedSettings: Settings = {
        instantDeliveryEnabled,
        supportPhone: cleanSupportPhone,
        minOrderValue: minOrder,
        deliveryFee: fee,
        freeDeliveryAbove: freeAbove,
        openTime: openTime.trim(),
        closeTime: closeTime.trim(),
        isStoreOpenOverride,
        slots,
        agentFeePerDelivery: agentFee,
      };

      await saveSettings(updatedSettings);

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast('Store settings updated.', 'success');
      router.back();
    } catch (err: any) {
      console.error('Failed to save settings:', err);
      showToast(err.message || 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Store Settings"
        subtitle="Delivery fees, hours, slots & payouts"
        showBack
        onBack={onBack}
      />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.scroll}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
        {error ? <ErrorState message={error.message} onRetry={refresh} /> : loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color={Colors.brand700} />
            <Text style={styles.loadingText}>Loading settings...</Text>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <View style={styles.switchRow}>
                <View style={styles.switchRowText}>
                  <Text style={styles.cardTitle}>Instant delivery</Text>
                  <Text style={[styles.cardSubtitle, { marginBottom: 0 }]}>Turn off immediate orders when busy. Scheduled windows remain available.</Text>
                </View>
                <Switch
                  trackColor={{ false: Colors.lineStrong, true: Colors.brand500 }}
                  thumbColor={Colors.white}
                  value={instantDeliveryEnabled}
                  onValueChange={setInstantDeliveryEnabled}
                  accessibilityRole="switch"
                  accessibilityLabel="Instant delivery"
                  accessibilityState={{ checked: instantDeliveryEnabled }}
                  accessibilityHint={instantDeliveryEnabled ? 'Enabled. Turn off to disable immediate orders.' : 'Disabled. Turn on to allow immediate orders.'}
                />
              </View>
            </View>
            {/* ─── Store Operational Status (Override) ────────────────────── */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Instant delivery hours override</Text>
              <Text style={styles.cardSubtitle}>
                Control immediate ordering outside normal hours. Scheduled windows remain available.
              </Text>

              <View style={styles.overrideOptions}>
                {/* Auto Mode */}
                <TouchableOpacity
                  style={[
                    styles.overrideBtn,
                    isStoreOpenOverride === null && styles.overrideBtnActive,
                  ]}
                  onPress={() => setIsStoreOpenOverride(null)}
                  accessibilityRole="radio"
                  accessibilityLabel="Auto hours override"
                  accessibilityState={{ selected: isStoreOpenOverride === null }}
                  accessibilityHint="Follow store hours setting automatically"
                >
                  <Ionicons
                    name="time-outline"
                    size={20}
                    color={isStoreOpenOverride === null ? Colors.brand700 : Colors.inkSoft}
                  />
                  <Text
                    style={[
                      styles.overrideBtnText,
                      isStoreOpenOverride === null && styles.overrideBtnTextActive,
                    ]}
                  >
                    Auto (Hours)
                  </Text>
                </TouchableOpacity>

                {/* Force Open */}
                <TouchableOpacity
                  style={[
                    styles.overrideBtn,
                    isStoreOpenOverride === true && styles.overrideBtnOpenActive,
                  ]}
                  onPress={() => setIsStoreOpenOverride(true)}
                  accessibilityRole="radio"
                  accessibilityLabel="Force store open"
                  accessibilityState={{ selected: isStoreOpenOverride === true }}
                  accessibilityHint="Allow instant orders regardless of hours"
                >
                  <Ionicons name="radio-button-on" size={20} color={Colors.success} />
                  <Text
                    style={[
                      styles.overrideBtnText,
                      isStoreOpenOverride === true && styles.overrideBtnTextActive,
                    ]}
                  >
                    Force Open
                  </Text>
                </TouchableOpacity>

                {/* Force Closed */}
                <TouchableOpacity
                  style={[
                    styles.overrideBtn,
                    isStoreOpenOverride === false && styles.overrideBtnClosedActive,
                  ]}
                  onPress={() => setIsStoreOpenOverride(false)}
                  accessibilityRole="radio"
                  accessibilityLabel="Force store closed"
                  accessibilityState={{ selected: isStoreOpenOverride === false }}
                  accessibilityHint="Disable instant orders regardless of hours"
                >
                  <Ionicons name="radio-button-on" size={20} color={Colors.danger} />
                  <Text
                    style={[
                      styles.overrideBtnText,
                      isStoreOpenOverride === false && styles.overrideBtnTextActive,
                    ]}
                  >
                    Force Closed
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* ─── Operating Hours (IST) ─────────────────────────────────── */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Daily Store Hours (IST)</Text>
              <Text style={styles.cardSubtitle}>
                Format: 24-hour HH:mm (e.g. 07:00 to 21:00)
              </Text>

              <View style={styles.rowFields}>
                <View style={[styles.fieldGroup, { flex: 1 }]}>
                  <Text style={styles.fieldLabel}>Opening Time</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="07:00"
                    placeholderTextColor={Colors.inkMuted}
                    value={openTime}
                    onChangeText={setOpenTime}
                    maxLength={5}
                    accessibilityLabel="Store opening time"
                    accessibilityHint={`Current opening time: ${openTime}. Format: HH:mm (24-hour)`}
                  />
                </View>

                <View style={[styles.fieldGroup, { flex: 1 }]}>
                  <Text style={styles.fieldLabel}>Closing Time</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="21:00"
                    placeholderTextColor={Colors.inkMuted}
                    value={closeTime}
                    onChangeText={setCloseTime}
                    maxLength={5}
                    accessibilityLabel="Store closing time"
                    accessibilityHint={`Current closing time: ${closeTime}. Format: HH:mm (24-hour)`}
                  />
                </View>
              </View>
            </View>

            {/* ─── Order Pricing & Delivery Rules ─────────────────────────── */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Order Value & Delivery Charges</Text>
              <Text style={styles.cardSubtitle}>
                Updated values apply live to active carts and checkout.
              </Text>

              <View style={styles.formGrid}>
                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Minimum Order Value (₹)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="99"
                    placeholderTextColor={Colors.inkMuted}
                    keyboardType="numeric"
                    value={minOrderValue}
                    onChangeText={setMinOrderValue}
                    accessibilityLabel="Minimum order value"
                    accessibilityHint={`Current minimum: ₹${minOrderValue}. Checkout disabled below this amount.`}
                  />
                  <Text style={styles.fieldHint}>
                    Checkout is disabled if the item subtotal is below this amount.
                  </Text>
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Standard Delivery Fee (₹)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="20"
                    placeholderTextColor={Colors.inkMuted}
                    keyboardType="numeric"
                    value={deliveryFee}
                    onChangeText={setDeliveryFee}
                    accessibilityLabel="Standard delivery fee"
                    accessibilityHint={`Current fee: ₹${deliveryFee} per delivery`}
                  />
                </View>

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Free Delivery Threshold (₹)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="299"
                    placeholderTextColor={Colors.inkMuted}
                    keyboardType="numeric"
                    value={freeDeliveryAbove}
                    onChangeText={setFreeDeliveryAbove}
                    accessibilityLabel="Free delivery threshold"
                    accessibilityHint={`Current threshold: ₹${freeDeliveryAbove}. Orders above this get free delivery.`}
                  />
                  <Text style={styles.fieldHint}>
                    Subtotals above this qualify for free delivery with a progress bar.
                  </Text>
                </View>
              </View>
            </View>

            {/* ─── Agent Payout / Commission ──────────────────────────────── */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Delivery Agent Payout</Text>
              <Text style={styles.cardSubtitle}>
                Fixed commission credited to the agent per completed order.
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Agent Fee per Delivery (₹)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="30"
                  placeholderTextColor={Colors.inkMuted}
                  keyboardType="numeric"
                  value={agentFeePerDelivery}
                  onChangeText={setAgentFeePerDelivery}
                  accessibilityLabel="Agent delivery fee"
                  accessibilityHint={`Current agent commission: ₹${agentFeePerDelivery} per delivery. Applies to future orders.`}
                />
                <Text style={styles.fieldHint}>
                  Applies to future order assignments (stored as a snapshot on the order).
                </Text>
              </View>
            </View>

            {/* ─── Customer Support Contact ───────────────────────────────── */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Customer Support</Text>
              <Text style={styles.cardSubtitle}>
                Number customers reach from the Call and WhatsApp buttons.
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Support Phone (10 digits)</Text>
                <TextInput
                  style={styles.input}
                  placeholder={DEFAULT_SUPPORT_PHONE}
                  placeholderTextColor={Colors.inkMuted}
                  keyboardType="phone-pad"
                  maxLength={10}
                  value={supportPhone}
                  onChangeText={setSupportPhone}
                  accessibilityLabel="Customer support phone"
                  accessibilityHint={`Current support number: ${supportPhone || DEFAULT_SUPPORT_PHONE}. Enter 10-digit mobile number.`}
                />
                <Text style={styles.fieldHint}>
                  Updates the customer Home, Account and sign-in help buttons immediately.
                </Text>
              </View>
            </View>

            {/* ─── Delivery Slot Labels ───────────────────────────────────── */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Delivery Slots</Text>
              <Text style={styles.cardSubtitle}>
                Add, reorder, or remove slot options presented at checkout.
              </Text>

              <View style={styles.slotList}>
                {slots.map((slot, idx) => (
                  <View key={`${slot}-${idx}`} style={styles.slotRow}>
                    <View style={styles.slotReorderControls}>
                      <TouchableOpacity
                        onPress={() => handleMoveUp(idx)}
                        disabled={idx === 0}
                        style={[styles.reorderBtn, idx === 0 && styles.reorderBtnDisabled]}
                        hitSlop={{ top: 4, bottom: 2, left: 10, right: 10 }}
                        accessibilityLabel="Move slot up"
                      >
                        <Ionicons name="chevron-up" size={16} color={Colors.ink} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleMoveDown(idx)}
                        disabled={idx === slots.length - 1}
                        style={[
                          styles.reorderBtn,
                          idx === slots.length - 1 && styles.reorderBtnDisabled,
                        ]}
                        hitSlop={{ top: 2, bottom: 4, left: 10, right: 10 }}
                        accessibilityLabel="Move slot down"
                      >
                        <Ionicons name="chevron-down" size={16} color={Colors.ink} />
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.slotLabel} numberOfLines={2}>{slot}</Text>

                    <TouchableOpacity
                      onPress={() => handleRemoveSlot(idx)}
                      style={styles.removeSlotBtn}
                      hitSlop={8}
                      accessibilityLabel="Remove slot"
                    >
                      <Ionicons name="close" size={16} color={Colors.danger} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>

              {/* Add New Slot Input */}
              <View style={styles.addSlotRow}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="e.g. Afternoon 1–3 PM"
                  placeholderTextColor={Colors.inkMuted}
                  value={newSlotInput}
                  onChangeText={setNewSlotInput}
                  onSubmitEditing={handleAddSlot}
                  accessibilityLabel="New delivery slot"
                  accessibilityHint="Enter new delivery slot time window (e.g. Afternoon 1–3 PM)"
                />
                <TouchableOpacity
                  style={styles.addSlotBtn}
                  onPress={handleAddSlot}
                  disabled={!newSlotInput.trim()}
                  accessibilityLabel="Add delivery slot"
                  accessibilityHint={newSlotInput.trim() ? `Add ${newSlotInput} as new slot` : 'Enter slot name to add'}
                >
                  <Ionicons name="add" size={18} color={Colors.white} />
                  <Text style={styles.addSlotBtnText}>Add</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* ─── Save Button ────────────────────────────────────────────── */}
            <View style={styles.saveWrap}>
              <Button
                label={saving ? 'Saving Settings...' : 'Save Settings'}
                variant="primary"
                loading={saving}
                disabled={saving}
                onPress={handleSave}
              />
            </View>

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
  loadingBox: {
    paddingVertical: 100,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
  },
  loadingText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  card: {
    backgroundColor: Colors.card,
    borderRadius: Radius.card,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.line,
    ...Shadow.card,
  },
  cardTitle: {
    fontSize: FontSize.md,
    fontFamily: Fonts.bold,
    color: Colors.ink,
    marginBottom: Spacing.xxs,
  },
  cardSubtitle: {
    fontSize: FontSize.xs,
    lineHeight: 16,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
    marginBottom: Spacing.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  switchRowText: {
    flex: 1,
    minWidth: 0,
  },
  overrideOptions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  overrideBtn: {
    flex: 1,
    minHeight: TouchTarget + Spacing.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radius.button,
    backgroundColor: Colors.bg,
    borderWidth: 1,
    borderColor: Colors.line,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  overrideBtnActive: {
    borderColor: Colors.brand700,
    backgroundColor: Colors.brandSoft,
  },
  overrideBtnOpenActive: {
    borderColor: Colors.success,
    backgroundColor: Colors.successSoft,
  },
  overrideBtnClosedActive: {
    borderColor: Colors.danger,
    backgroundColor: Colors.dangerSoft,
  },
  overrideBtnText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.inkSoft,
    textAlign: 'center',
  },
  overrideBtnTextActive: {
    fontFamily: Fonts.bold,
    color: Colors.ink,
  },
  rowFields: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  formGrid: {
    gap: Spacing.md,
  },
  fieldGroup: {
    gap: Spacing.xs,
  },
  fieldLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.ink,
  },
  fieldHint: {
    fontSize: FontSize.xxs,
    lineHeight: 15,
    fontFamily: Fonts.regular,
    color: Colors.inkSoft,
  },
  input: {
    minHeight: TouchTarget,
    backgroundColor: Colors.card,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.lineStrong,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: FontSize.sm,
    fontFamily: Fonts.regular,
    color: Colors.ink,
  },
  slotList: {
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  slotReorderControls: {
    flexDirection: 'column',
    marginRight: Spacing.sm,
  },
  reorderBtn: {
    paddingHorizontal: Spacing.xs,
    paddingVertical: Spacing.sm,
    minHeight: TouchTarget - Spacing.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  reorderBtnDisabled: {
    opacity: 0.25,
  },
  slotLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: FontSize.sm,
    fontFamily: Fonts.medium,
    color: Colors.ink,
    marginRight: Spacing.sm,
  },
  removeSlotBtn: {
    minWidth: TouchTarget,
    minHeight: TouchTarget,
    borderRadius: Radius.chip,
    backgroundColor: Colors.dangerSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSlotRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  addSlotBtn: {
    flexDirection: 'row',
    gap: Spacing.xs,
    minHeight: TouchTarget,
    backgroundColor: Colors.brand700,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addSlotBtnText: {
    fontSize: FontSize.sm,
    fontFamily: Fonts.bold,
    color: Colors.white,
  },
  saveWrap: {
    marginTop: Spacing.sm,
  },
});
