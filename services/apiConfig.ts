import { Platform } from 'react-native';
import Constants from 'expo-constants';

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL;

if (!__DEV__ && (!configuredApiUrl || !configuredApiUrl.startsWith('https://'))) {
  throw new Error('Build produksi memerlukan EXPO_PUBLIC_API_URL dengan HTTPS.');
}

const metroHost = Constants.expoConfig?.hostUri?.split(':')[0];
// Web preview shares the browser's localhost. Android emulator needs its host bridge;
// physical devices can reach the development machine through Expo's LAN host.
const localHost = Platform.OS === 'web'
  ? 'localhost'
  : Platform.OS === 'android' && !Constants.isDevice
    ? '10.0.2.2'
    : (metroHost || 'localhost');
export const API_BASE_URL = (configuredApiUrl ?? `http://${localHost}:3001/api`).replace(/\/$/, '');
