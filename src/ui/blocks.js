// "Keep going": lets the learner chain extra blocks on the same day.

import { extraFor, BLOCK_SIZE, planSession } from '../core/planner.js';

export async function getExtra(ctx, today) {
  return extraFor((await ctx.store.get('kv', 'extra'))?.value, today);
}

/** Can another block be studied today? (false in the final week, or when nothing new is left) */
export function canKeepGoing(ctx, today, extra) {
  return planSession(ctx.content, ctx.states, today, ctx.settings, extra + BLOCK_SIZE).queue.length > 0;
}

export async function addBlock(ctx, today) {
  const extra = await getExtra(ctx, today);
  await ctx.store.put('kv', { key: 'extra', value: { day: today, n: extra + BLOCK_SIZE } });
  await ctx.store.put('kv', { key: 'session', value: null });
  ctx.go('review');
}
