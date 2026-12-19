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

export async function apiRequest(path, { method = 'GET', body, token, signal, keepalive } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['X-BugHunt-Team-Session'] = token;
  }

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'include',
    signal,
    keepalive,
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

export function submissionUnconfirmed(error) {
  if (error instanceof ApiError) return error.status >= 500;
  return error instanceof TypeError || error?.name === 'TimeoutError' || error?.name === 'AbortError';
}

async function submitCode(token, { challengeId, language, code, idempotencyKey }) {
  const send = async () => {
    const receipt = await apiRequest('/submissions', {
      method: 'POST', body: { challengeId, language, code, idempotencyKey }, token,
      signal: AbortSignal.timeout(10000),
    });
    if (receipt?.submissionId == null) throw new ApiError('Submission receipt missing.', { status: 502 });
    return receipt;
  };

  try {
    return await send();
  } catch (error) {
    if (!submissionUnconfirmed(error)) throw error;
    await new Promise(resolve => setTimeout(resolve, 400));
    return send();
  }
}

// Team endpoints (Bug Hunt frontend integration guide)
export const teamApi = {
  health: () => apiRequest('/health'),
  login: (teamName, accessCode) =>
    apiRequest('/auth/login', { method: 'POST', body: { teamName, accessCode } }),
  logout: (token) => apiRequest('/auth/logout', { method: 'POST', token }),
  endLegacySession: (token) => fetch('/api/auth/logout', {
    method: 'POST', credentials: 'omit', headers: { Authorization: `Bearer ${token}` },
  }),
  reportTabSwitch: (token, roundNo, eventId) =>
    apiRequest('/auth/tab-switch', { method: 'POST', token, body: { roundNo, eventId }, keepalive: true }),
  session: () => apiRequest('/auth/me'),
  me: async (token) => (await apiRequest('/auth/me', { token })).team,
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
  submit: submitCode,
  submission: (token, submissionId) =>
    apiRequest(`/submissions/${submissionId}`, { token }),
  submissionsForChallenge: (token, challengeId) =>
    apiRequest(`/submissions?challengeId=${encodeURIComponent(challengeId)}`, { token }),
  leaderboard: (token) => apiRequest('/leaderboard', { token }),
  publicLeaderboard: () => apiRequest('/public/leaderboard'),
  publicProgress: () => apiRequest('/public/progress'),
  latestAnnouncement: (token) => apiRequest('/announcements/latest', { token }),
};

// Organizer/admin API. Uses same-origin /api proxy and the server-managed HTTP-only cookie.
async function adminRequest(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json', 'X-BugHunt-Admin': '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${getApiBase()}${path}`, {
    method, headers, credentials: 'include', cache: 'no-store',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const raw = await res.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!res.ok) {
    const errObj = data && typeof data === 'object' ? data.error : null;
    throw new ApiError(errObj?.message || data?.message || `Request failed (${res.status})`, {
      status: res.status, code: errObj?.code || null,
      retryAfterSeconds: errObj?.retryAfterSeconds ?? null, data,
    });
  }
  return data;
}

export const adminApi = {
  me: () => adminRequest('/admin/me'),
  login: (username, password) => adminRequest('/admin/login', { method: 'POST', body: { username, password } }),
  logout: () => adminRequest('/admin/logout', { method: 'POST', body: {} }),
  overview: () => adminRequest('/admin/overview'),
  currentRound: () => adminRequest('/admin/rounds/current'),
  roundAction: (roundNo, action, body) => adminRequest(
    action === 'extend' ? `/admin/rounds/${roundNo}/extend` : `/admin/rounds/${roundNo}/${action}`,
    { method: 'POST', body: body || {} }
  ),
  teams: () => adminRequest('/admin/teams'),
  releaseSession: (teamId, sessionId, reason) => adminRequest(`/admin/teams/${teamId}/release-session`, {
    method: 'POST', body: { sessionId, reason },
  }),
  replaceCode: (teamId, expectedVersion, reason) => adminRequest(`/admin/teams/${teamId}/replace-code`, {
    method: 'POST', body: { expectedVersion, reason },
  }),
  disqualifyTeam: (teamId, reason) => adminRequest(`/admin/teams/${teamId}/disqualify`, {
    method: 'POST', body: { reason },
  }),
  judgeErrors: () => adminRequest('/admin/judge-errors'),
  restoreTeam: (teamId, reason) => adminRequest(`/admin/teams/${teamId}/restore`, {
    method: 'POST', body: { reason },
  }),
  retryJudgeErrors: () => adminRequest('/admin/judge-errors/retry', { method: 'POST' }),
  activity: () => adminRequest('/admin/activity'),
  sendAnnouncement: (message) => adminRequest('/admin/announcements', { method: 'POST', body: { message } }),
};
