import { reddit } from '@devvit/web/server';
import { boardNumber, todayKey } from '../../shared/detour';

export const createPost = async () => {
  const date = todayKey();
  return await reddit.submitCustomPost({
    title: `Daily Detour #${boardNumber(date)} — today's trail is open! 🧭`,
  });
};
