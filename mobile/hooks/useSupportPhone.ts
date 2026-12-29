// hooks/useSupportPhone.ts — Store support number, editable by admin in Store Settings.
// Falls back to the default number while settings load or if they cannot be read.
import { useSettings } from './useSettings';
import { SUPPORT_PHONE } from '../services/accountHelp';

export function supportPhoneFrom(value?: string | null): string {
  const clean = String(value || '').replace(/\D/g, '').slice(-10);
  return /^[6-9]\d{9}$/.test(clean) ? clean : SUPPORT_PHONE;
}

export function useSupportPhone(): string {
  const { settings } = useSettings();
  return supportPhoneFrom(settings?.supportPhone);
}
