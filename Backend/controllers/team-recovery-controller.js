import { error } from '../http.js';

export function createTeamRecoveryController(game) {
  return {
    async list(_req, res) {
      return res.json(await game.organizerTeams());
    },
    async replaceCode(req, res) {
      const { teamId } = req.params;
      const { expectedVersion, reason } = req.body ?? {};
      if (!/^[1-9]\d{0,9}$/.test(teamId) || Number(teamId) > 2147483647 ||
          !Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion >= 2147483647 ||
          typeof reason !== 'string' || !reason.trim() || reason.length > 300) {
        return error(res, 400, 'validation_error', 'Provide a team ID, current code version, and a reason of up to 300 characters.');
      }
      const result = await game.replaceAccessCode(Number(teamId), expectedVersion, reason.trim());
      if (result.missing) return error(res, 404, 'not_found', 'Team not found.');
      if (result.conflict) return error(res, 409, 'code_conflict', 'The code has changed. Refresh the team before replacing it.');
      return res.json(result);
    },
  };
}
