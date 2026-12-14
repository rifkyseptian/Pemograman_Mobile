import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { registerPushDevice } from './notificationApi';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function registerCurrentDeviceForPush(accessToken: string): Promise<string> {
  if (Platform.OS === 'web') throw new Error('Push notification tersedia di aplikasi Android atau iOS.');
  if (!Constants.isDevice) throw new Error('Gunakan perangkat fisik untuk mendaftarkan push notification.');

  const permission = await Notifications.getPermissionsAsync();
  const granted = permission.granted || (await Notifications.requestPermissionsAsync()).granted;
  if (!granted) throw new Error('Izin notifikasi belum diberikan. Aktifkan izin dari pengaturan perangkat.');

  await Notifications.setNotificationChannelAsync('reminders', {
    name: 'Pengingat Agenda',
    importance: Notifications.AndroidImportance.DEFAULT,
    vibrationPattern: [0, 250, 250, 250],
  });
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('Project ID EAS belum diatur. Tambahkan expo.extra.eas.projectId untuk mengaktifkan push jarak jauh.');

  const expoPushToken = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await registerPushDevice(accessToken, expoPushToken, Platform.OS);
  return expoPushToken;
}
