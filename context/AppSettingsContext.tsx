import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { useAuth } from './AuthContext';
import { LOCAL_KEYS, localStorage } from '../services/localStorage';

export type ReminderSettings = {
  classReminder: boolean;
  nightReminder: boolean;
  nightReminderTime: string;
};

const DEFAULT_SETTINGS: ReminderSettings = {
  classReminder: true,
  nightReminder: true,
  nightReminderTime: '20:00',
};

type SettingsContextValue = {
  settings: ReminderSettings;
  updateSettings: (updates: Partial<ReminderSettings>) => void;
  settingsLoaded: boolean;
  appState: AppStateStatus;
  foregroundVersion: number;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
  const { currentUser } = useAuth();
  const storageKey = `${LOCAL_KEYS.NOTIFICATION_SETTINGS}:${currentUser?.userId ?? 'guest'}`;
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [appState, setAppState] = useState<AppStateStatus>((AppState.currentState as AppStateStatus | null) ?? 'active');
  const [foregroundVersion, setForegroundVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setSettingsLoaded(false);
    void localStorage.getItem<Partial<ReminderSettings>>(storageKey).then((saved) => {
      if (!active) return;
      setSettings({ ...DEFAULT_SETTINGS, ...(saved ?? {}) });
      setSettingsLoaded(true);
    });
    return () => { active = false; };
  }, [storageKey]);

  useEffect(() => {
    if (!settingsLoaded) return;
    void localStorage.setItem(storageKey, settings);
  }, [settings, settingsLoaded, storageKey]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppState(nextState);
      if (nextState === 'active') setForegroundVersion((version) => version + 1);
    });
    return () => subscription.remove();
  }, []);

  const updateSettings = useCallback((updates: Partial<ReminderSettings>) => {
    setSettings((current) => ({ ...current, ...updates }));
  }, []);

  const value = useMemo(() => ({ settings, updateSettings, settingsLoaded, appState, foregroundVersion }), [settings, updateSettings, settingsLoaded, appState, foregroundVersion]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useAppSettings() {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useAppSettings harus digunakan di dalam AppSettingsProvider.');
  return context;
}
