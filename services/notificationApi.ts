import { API_BASE_URL } from './apiConfig';
import { fetchWithTimeout, readApiResponse } from './apiRequest';

async function notificationRequest<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetchWithTimeout(`${API_BASE_URL}/notifications${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
      Authorization: `Bearer ${token}`,
    },
  });
  return readApiResponse<T>(response);
}

export function registerPushDevice(token: string, pushToken: string, platform: string) {
  return notificationRequest<{ success: boolean }>('/devices', token, {
    method: 'POST', body: JSON.stringify({ pushToken, platform }),
  });
}

export function removePushDevices(token: string) {
  return notificationRequest<void>('/devices', token, { method: 'DELETE' });
}

export function sendPushToMyDevices(token: string, title: string, body: string) {
  return notificationRequest<{ success: boolean; sent: number; errors?: string[] }>('/send', token, {
    method: 'POST', body: JSON.stringify({ title, body, data: { screen: '/' } }),
  });
}
