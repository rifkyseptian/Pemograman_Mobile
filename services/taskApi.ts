import { TaskItem } from '../types';
import { secureStorage, SECURE_KEYS } from './secureStorage';
import { API_BASE_URL } from './apiConfig';
import { fetchWithTimeout, readApiResponse } from './apiRequest';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await secureStorage.getSensitiveItem<string>(SECURE_KEYS.AUTH_TOKEN);
  if (!token) throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.');
  const response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers, Authorization: `Bearer ${token}` },
  });
  return readApiResponse<T>(response);
}

export type NewTask = Omit<TaskItem, 'id' | 'completed'>;
export const getTasks = (signal?: AbortSignal) => request<TaskItem[]>('/tasks', { signal });
export const createTask = (task: NewTask) => request<TaskItem>('/tasks', { method: 'POST', body: JSON.stringify(task) });
export const updateTask = (id: string, task: NewTask) => request<TaskItem>(`/tasks/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(task) });
export const updateTaskStatus = (id: string, completed: boolean) => request<TaskItem>(`/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ completed }) });
export const removeTask = (id: string) => request<void>(`/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
