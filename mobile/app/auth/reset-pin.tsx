// app/auth/reset-pin.tsx — Customer-initiated PIN reset (after admin triggers it)
import React, { useState, useCallback } from 'react';
import {
  View, Text, TextInput, StyleSheet, KeyboardAvoidingView, Platform, TouchableOpacity,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/ui/Toast';
import { useSession } from '../../hooks/useSession';
import { changePin, loginWithPhone } from '../../services/auth';
import { isValidPin } from '../../utils/compute';
import { AccountSupport } from '../../components/ui/AccountSupport';
import { Colors, FontSize, Spacing, Radius, Fonts } from '../../theme';

export default function ResetPinScreen() {
  const router = useRouter();
  const { showToast } = useToast();
  const { uid, phone, mustChangePin, setSession } = useSession();

  const [attempts, setAttempts] = useState(0);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [newPinErr, setNewPinErr] = useState('');
  const [confErr, setConfErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleReset = useCallback(async () => {
    let ok = true;
    if (!isValidPin(newPin)) { setNewPinErr('PIN must be exactly 4 digits'); ok = false; }
    else setNewPinErr('');
    if (newPin !== confirmPin) { setConfErr('PINs do not match'); ok = false; }
    else setConfErr('');
    if (!ok || submitting) return;
    if (!uid || !phone) {
      showToast('Sign in first. An admin can reset a forgotten PIN from Profiles or Agents.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await changePin(uid, phone, currentPin, newPin);
      showToast('PIN updated successfully', 'success');
      // Now log them in with new PIN
      const user = await loginWithPhone({ phone, pin: newPin });
      setSession(user);
      setCurrentPin(''); setNewPin(''); setConfirmPin('');
      router.replace(user.role === 'admin' ? '/admin/alerts' : user.role === 'agent' ? '/agent/dashboard' : '/(customer)');
    } catch (e: any) {
      setAttempts(e.attempts || 0);
      showToast(e.message ?? 'Failed to reset PIN.', 'error');
    } finally {
      setSubmitting(false);
    }
  }, [uid, phone, currentPin, newPin, confirmPin, submitting, setSession, showToast]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
      <View style={styles.container}>
        <Text style={styles.title}>Set new PIN</Text>
        <Text style={styles.subtitle}>{mustChangePin ? 'Your admin issued a one-time PIN. Enter it, then choose a private 4-digit PIN to continue.' : 'Enter your current PIN, then choose a new 4-digit PIN.'}</Text>

        {!mustChangePin && (
          <View style={styles.constraintBox}>
            <Text style={styles.constraintLabel}>Constraint: Must be exactly 4 digits (0-9)</Text>
            <TouchableOpacity onPress={() => router.push('/auth/login')} style={styles.forgotLink} accessibilityLabel="Forgot current PIN? Contact support" accessibilityRole="button">
              <Ionicons name="help-circle-outline" size={14} color={Colors.brand700} />
              <Text style={styles.forgotLinkText}>Forgot current PIN? Contact support</Text>
            </TouchableOpacity>
          </View>
        )}

        {attempts >= 3 && <AccountSupport />}

        <View style={styles.field}>
          <Text style={styles.label}>{mustChangePin ? 'Admin-issued PIN' : 'Current PIN'}</Text>
          <TextInput
            style={styles.input}
            placeholder="• • • •"
            placeholderTextColor={Colors.inkMuted}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            value={currentPin}
            onChangeText={setCurrentPin}
            accessibilityLabel={mustChangePin ? 'Admin-issued PIN' : 'Current PIN, 4 digits'}
          />
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>New PIN - Exactly 4 digits</Text>
          <TextInput
            style={[styles.input, newPinErr ? styles.inputErr : null]}
            placeholder="• • • •"
            placeholderTextColor={Colors.inkMuted}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            value={newPin}
            onChangeText={v => { setNewPin(v); setNewPinErr(''); }}
            accessibilityLabel="New PIN, 4 digits"
          />
          {newPinErr ? <Text style={styles.errTxt}>{newPinErr}</Text> : null}
        </View>

        <View style={styles.field}>
          <Text style={styles.label}>Confirm new PIN</Text>
          <TextInput
            style={[styles.input, confErr ? styles.inputErr : null]}
            placeholder="• • • •"
            placeholderTextColor={Colors.inkMuted}
            keyboardType="number-pad"
            secureTextEntry
            maxLength={4}
            value={confirmPin}
            onChangeText={v => { setConfirmPin(v); setConfErr(''); }}
            accessibilityLabel="Confirm new PIN, must match above"
          />
          {confErr ? <Text style={styles.errTxt}>{confErr}</Text> : null}
        </View>

        <View style={{ marginTop: Spacing.xl }}>
          <Button label="Save new PIN" onPress={handleReset} loading={submitting} disabled={submitting} />
          {!uid && (
            <Button
              label="Go to Sign In"
              onPress={() => router.replace('/auth/login')}
              variant="secondary"
              style={{ marginTop: Spacing.md }}
            />
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: Colors.bg },
  container: { flex: 1, padding: Spacing.xl, justifyContent: 'center' },
  title: { fontSize: FontSize.xl, fontFamily: Fonts.heavy, color: Colors.brand900, lineHeight: 32, marginBottom: Spacing.xs },
  subtitle: { fontSize: FontSize.sm, fontFamily: Fonts.regular, color: Colors.inkSoft, marginBottom: Spacing.xxl },
  field: { marginBottom: Spacing.lg },
  label: { fontSize: FontSize.sm, fontFamily: Fonts.medium, color: Colors.ink, marginBottom: Spacing.xs },
  input: {
    height: 52, borderWidth: 1.5, borderColor: Colors.lineStrong, borderRadius: Radius.button,
    paddingHorizontal: Spacing.lg, fontSize: FontSize.md, fontFamily: Fonts.regular,
    color: Colors.ink, backgroundColor: Colors.card, letterSpacing: 8,
  },
  inputErr: { borderColor: Colors.danger, backgroundColor: Colors.dangerSoft },
  errTxt: { fontSize: FontSize.xs, color: Colors.dangerDark, fontFamily: Fonts.regular, marginTop: Spacing.xs },
  constraintBox: {
    backgroundColor: Colors.infoSoft,
    padding: Spacing.md,
    borderRadius: Radius.button,
    marginBottom: Spacing.lg,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.infoLine,
  },
  constraintLabel: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.infoDark,
    fontStyle: 'italic',
  },
  forgotLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  forgotLinkText: {
    fontSize: FontSize.xs,
    fontFamily: Fonts.medium,
    color: Colors.brand700,
  },
});
