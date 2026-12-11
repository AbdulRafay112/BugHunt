import { error } from '../http.js';

const validTeamId = value => /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2147483647;
const validReason = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 300;

export function createTeamRecoveryController(game) {
  return {
    async list(_req, res) {
      return res.json(await game.organizerTeams());
    },
    async disqualify(req, res) {
      const { teamId } = req.params;
      const { reason } = req.body ?? {};
      if (!validTeamId(teamId) || !validReason(reason)) {
        return error(res, 400, 'validation_error', 'Provide a team ID and a reason of up to 300 characters.');
      }
      const result = await game.disqualifyTeam(Number(teamId), reason.trim(), req.organizer);
      if (result === 'missing') return error(res, 404, 'not_found', 'Team not found.');
      if (result === 'conflict') return error(res, 409, 'team_disqualified', 'This team is already disqualified.');
      return res.status(204).end();
    },
    async restore(req, res) {
      const { teamId } = req.params;
      const { reason } = req.body ?? {};
      if (!validTeamId(teamId) || !validReason(reason)) {
        return error(res, 400, 'validation_error', 'Provide a team ID and a reason of up to 300 characters.');
      }
      const result = await game.restoreTeam(Number(teamId), reason.trim(), req.organizer);
      if (result === 'missing') return error(res, 404, 'not_found', 'Team not found.');
      if (result === 'conflict') return error(res, 409, 'restore_conflict', 'Only a team disqualified by tab switches can be restored.');
      return res.status(204).end();
    },
    async replaceCode(req, res) {
      const { teamId } = req.params;
      const { expectedVersion, reason } = req.body ?? {};
      if (!validTeamId(teamId) ||
          !Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion >= 2147483647 ||
          !validReason(reason)) {
        return error(res, 400, 'validation_error', 'Provide a team ID, current code version, and a reason of up to 300 characters.');
      }
      const result = await game.replaceAccessCode(Number(teamId), expectedVersion, reason.trim(), req.organizer);
      if (result.missing) return error(res, 404, 'not_found', 'Team not found.');
      if (result.conflict) return error(res, 409, 'code_conflict', 'The code has changed. Refresh the team before replacing it.');
      return res.json(result);
    },
    async releaseSession(req, res) {
      const { teamId } = req.params;
      const { sessionId, reason } = req.body ?? {};
      if (!validTeamId(teamId) || !validReason(reason) ||
          typeof sessionId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(sessionId)) {
        return error(res, 400, 'validation_error', 'Provide a valid team ID, session ID and reason.');
      }
      const result = await game.releaseTeamSession(Number(teamId), sessionId, reason.trim(), req.organizer);
      if (result === 'missing') return error(res, 404, 'not_found', 'Team not found.');
      if (result === 'conflict') return error(res, 409, 'session_conflict', 'The active session changed. Refresh the roster.');
      return res.status(204).end();
    },
  };
}
