export interface DenseSample { visible: number; submitted: number; focused: boolean; tactical: boolean; cameraStable: boolean; speed: number }

/** Synthetic render-load result, never a claim about pixel occlusion or city gameplay. */
export function assessDenseRun(samples: readonly DenseSample[], fps: number, gpu: string, ticks: number, seconds: number) {
  const reasons: string[] = [];
  const minVisible = samples.length ? Math.min(...samples.map(s => s.visible)) : 0;
  const maxSubmitted = samples.length ? Math.max(...samples.map(s => s.submitted)) : 0;
  if (!samples.length || minVisible < 5000) reasons.push('insufficient-visible-agents');
  if (samples.some(s => !s.focused)) reasons.push('window-not-focused');
  if (samples.some(s => !s.cameraStable)) reasons.push('camera-moved');
  if (samples.some(s => !s.tactical)) reasons.push('not-tactical');
  if (samples.some(s => s.speed !== 1) || ticks < seconds * 9) reasons.push('simulation-not-keeping-up');
  if (!Number.isFinite(seconds) || seconds < 20) reasons.push('sample-too-short');
  if (/swiftshader|llvmpipe|software|unknown/i.test(gpu) || !gpu) reasons.push('hardware-gpu-unverified');
  if (!Number.isFinite(fps) || fps <= 0) reasons.push('invalid-timing');
  return { status: reasons.length ? 'invalid' : fps >= 60 ? 'pass' : 'fail', reasons, minVisible, maxSubmitted,
    metric: 'fog-filtered submitted agents with centers inside the camera clip volume; no pixel-occlusion claim',
    scope: 'synthetic open-field render load; urban gate requires a separate reference-machine review' };
}
