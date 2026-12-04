import { error } from '../http.js';

const actions = ['start', 'pause', 'resume', 'extend', 'end', 'extend-break'];
export function createRoundAdminController(game) {

  return async (req, res) => {
    if (req.method === 'GET') return res.json(await game.currentRound());
    const { roundNo, action } = req.params;
    if (!['1', '2'].includes(roundNo) || !actions.includes(action)) {
      return error(res, 404, 'not_found', 'Round action not found.');
    }
    const { minutes, expectedEndsAt, skipIntermission } = req.body ?? {};
    if (skipIntermission !== undefined && (roundNo !== '2' || action !== 'start' || typeof skipIntermission !== 'boolean')) {
      return error(res, 400, 'validation_error', 'Only Round 2 start accepts a boolean skipIntermission.');
    }
    if ((action === 'extend' || action === 'extend-break') && (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 60 ||
        typeof expectedEndsAt !== 'string' || !Number.isFinite(Date.parse(expectedEndsAt)))) {
      return error(res, 400, 'validation_error', 'Provide 1–60 minutes and the current endsAt timestamp.');
    }
    const { conflict, state } = await game.changeRound(Number(roundNo), action,
      { minutes, expectedEndsAt, skipIntermission, organizer: req.organizer });
    if (conflict) return error(res, 409, 'round_conflict', conflict);
    return res.json(state);
  };
}
