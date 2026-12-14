import Constants, { ExecutionEnvironment } from 'expo-constants';

export async function recognizeScheduleText(imageUri: string): Promise<string> {
  // expo-ocr-kit contains native code that is not bundled in Expo Go. Keep it
  // out of module initialization so the rest of the app can open in Expo Go.
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    throw new Error('Pemindaian OCR memerlukan development build. Di Expo Go, isi jadwal secara manual atau jalankan aplikasi dengan development build.');
  }

  const { recognizeText } = await import('expo-ocr-kit');
  const result = await recognizeText(imageUri);
  return result.text.trim();
}
