import { getApiBase } from './config';

export class ApiError extends Error {
  constructor(message, { status = 0, code = null, retryAfterSeconds = null, data = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.data = data;
  }
}

export async function apiRequest(path, { method = 'GET', body, token, signal } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'include',
    signal,
    cache: 'no-store',
  });

  // Skip JSON parsing on 204 (e.g. PUT/DELETE /drafts)
  if (res.status === 204) {
    return null;
  }

  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = raw;
  }

  if (!res.ok) {
    const errObj = data && typeof data === 'object' ? data.error : null;
    const message =
      errObj?.message ||
      (data && typeof data === 'object' && data.message) ||
      `Request failed (${res.status})`;
    throw new ApiError(message, {
      status: res.status,
      code: errObj?.code || null,
      retryAfterSeconds: errObj?.retryAfterSeconds ?? null,
      data,
    });
  }

  return data;
}

// Team endpoints (Bug Hunt frontend integration guide)
export const teamApi = {
  health: () => apiRequest('/health'),
  login: (teamName, accessCode) =>
    apiRequest('/auth/login', { method: 'POST', body: { teamName, accessCode } }),
  logout: (token) => apiRequest('/auth/logout', { method: 'POST', token }),
  me: (token) => apiRequest('/me', { token }),
  setLanguage: (token, language) =>
    apiRequest('/me/language', { method: 'PUT', body: { language }, token }),
  currentRound: (token) => apiRequest('/rounds/current', { token }),
  summary: (token) => apiRequest('/me/summary', { token }),
  challenges: (token) => apiRequest('/challenges', { token }),
  challengeDetail: (token, id) => apiRequest(`/challenges/${id}`, { token }),
  getDraft: (token, id, language) =>
    apiRequest(`/drafts/${id}/${encodeURIComponent(language)}`, { token }),
  saveDraft: (token, id, language, code) =>
    apiRequest(`/drafts/${id}/${encodeURIComponent(language)}`, {
      method: 'PUT',
      body: { code },
      token,
    }),
  deleteDraft: (token, id, language) =>
    apiRequest(`/drafts/${id}/${encodeURIComponent(language)}`, {
      method: 'DELETE',
      token,
    }),
  submit: (token, { challengeId, language, code, idempotencyKey }) =>
    apiRequest('/submissions', {
      method: 'POST',
      body: { challengeId, language, code, idempotencyKey },
      token,
    }),
  submission: (token, submissionId) =>
    apiRequest(`/submissions/${submissionId}`, { token }),
  submissionsForChallenge: (token, challengeId) =>
    apiRequest(`/submissions?challengeId=${encodeURIComponent(challengeId)}`, { token }),
  leaderboard: (token) => apiRequest('/leaderboard', { token }),
  publicLeaderboard: () => apiRequest('/public/leaderboard'),
  publicProgress: () => apiRequest('/public/progress'),
};
