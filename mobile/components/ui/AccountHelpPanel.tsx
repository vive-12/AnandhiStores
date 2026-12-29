import React, { useEffect, useState } from 'react';
import { View, Text, TextInput, Linking, ScrollView } from 'react-native';
import { listenAccountHelp, clearPinFailures, AccountHelp } from '../../services/accountHelp';
import { findUserByPhone } from '../../services/users';
import { adminResetPin } from '../../services/auth';
import { Button } from './Button';
import { Colors, Spacing, FontSize, Fonts, Radius, TouchTarget } from '../../theme';
export function AccountHelpPanel() {
  const [rows, setRows] = useState<AccountHelp[]>([]);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => listenAccountHelp(setRows, e => setError(e.message)), []);
  const reset = async () => {
    if (!selected || !/^\d{4}$/.test(pin) || busy) return;
    setBusy(true); setError('');
    try {
      const user = await findUserByPhone(selected);
      if (!user) throw new Error('No profile found for this phone. Contact them before creating an account.');
      await adminResetPin(user.id, user.phone, pin);
      await clearPinFailures(selected);
      setPin(''); setSelected(null);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not reset PIN.'); }
    finally { setBusy(false); }
  };
  return <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ padding: Spacing.md, gap: Spacing.sm }}>
    <Text style={{ color: Colors.ink, fontSize: FontSize.md, fontFamily: Fonts.bold }}>PIN help requests ({rows.length})</Text>
    {error ? <Text style={{ color: Colors.dangerDark, fontFamily: Fonts.regular, fontSize: FontSize.sm }}>{error}</Text> : null}
    {rows.length === 0 && <Text style={{ color: Colors.inkSoft, fontFamily: Fonts.regular, fontSize: FontSize.sm }}>No unresolved requests.</Text>}
    {rows.map(row => <View key={row.id} style={{ gap: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.line }}>
      <Text style={{ color: Colors.ink, fontFamily: Fonts.regular, fontSize: FontSize.sm, lineHeight: 20 }}>{row.name || row.phone} · {row.phone} · {row.attempts} attempts · {row.context === 'login' ? 'Sign-in' : 'Change PIN'}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
        <Button label="Call" onPress={() => { Linking.openURL('tel:+91' + row.phone).catch(() => {}); }} />
        <Button label="Set temporary PIN" onPress={() => { setSelected(row.phone); setPin(''); }} />
        <Button label="Resolved" variant="secondary" onPress={() => { clearPinFailures(row.phone).catch(e => setError(e.message)); }} />
      </View>
    </View>)}
    {selected && <View style={{ gap: Spacing.sm }}>
      <Text style={{ color: Colors.ink, fontFamily: Fonts.regular, fontSize: FontSize.sm, lineHeight: 20 }}>Temporary PIN for {selected}. Share it directly; their orders remain linked.</Text>
      <TextInput accessibilityLabel="Temporary PIN" secureTextEntry maxLength={4} keyboardType="number-pad" value={pin} onChangeText={setPin} style={{ borderWidth: 1, borderColor: Colors.lineStrong, borderRadius: Radius.md, backgroundColor: Colors.card, minHeight: TouchTarget, paddingHorizontal: Spacing.md, color: Colors.ink, fontFamily: Fonts.medium, fontSize: FontSize.md }} placeholderTextColor={Colors.inkMuted} />
      <Button label="Reset PIN" loading={busy} disabled={pin.length !== 4 || busy} onPress={reset} />
    </View>}
  </ScrollView>;
}
