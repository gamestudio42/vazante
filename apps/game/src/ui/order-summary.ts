import type { SquadView } from '@vazante/shared';

/** Read-only current intention. Partial paths and queued legs are not distance estimates. */
export function orderSummary(q: SquadView): { x: number; y: number; distance: number; queued: number } | null {
  if (!q.alive || q.order.kind !== 'move') return null;
  const { x, y } = q.order.to;
  return { x, y, distance: Math.round(Math.hypot(x - q.anchorX, y - q.anchorY)), queued: q.via.length / 2 };
}
