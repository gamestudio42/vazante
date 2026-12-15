# Validation pass after PR #56

Scope: M8 validation and evidence for the pending v0.5 gates. No new gameplay or balance changes.

## Automated baseline

Run `pnpm check` and `pnpm build` from the reviewed commit. Record the commit, date and results.
`packages/simulation/test/support.test.ts` covers rejected mortar calls, salvo timing, expenditure,
friendly casualties, rubble/visibility and deterministic save/load with shells in flight.
Construction tests cover placement, route changes and defensive survival. Renderer support tests
cover presentation geometry. These tests do not establish human balance or GPU performance.

## Dense visible-horde render gate

The current `pnpm --filter @vazante/desktop bench:city` is a baseline, not this gate: it records
world population, not the number of agents actually visible. Do not approve the gate from it.

The synthetic `bench:dense` harness now provides a deterministic open-field load and records
on-screen agent centres throughout the measurement (see `benchmarks.md`). It is not pixel-occlusion
measurement or an urban workload. Before closing the gate, review that distinction and record the
reference-machine runs with an agreed representative workload. Keep the authoritative worker
simulation running. Do not bypass fog/culling silently or substitute strategic icons for tactical
models. Record camera, zoom, graphics settings and fixture setup with the result.

On the reference laptop, record CPU, GPU actually used, OS, display count/refresh, viewport,
pixel ratio and commit. Keep the window focused and unobscured. Warm up models and shaders,
then collect at least three comparable runs with at least 5,000 agents visible throughout the
sample. Record FPS, p50/p95/worst frame, tick time and visible count minimum. Software rendering
is useful for correctness only, not acceptance of the hardware gate.

Acceptance remains the roadmap's 60 FPS with 5,000 visible. If the workload is not maintained,
mark the run invalid. If a valid reference-machine run fails, stop and review architecture with
Marcel before implementing sector LOD, as required by AGENTS.md. No gate result is claimed here.

## Human construction and mortar playtest

Use fixed seeds and record difficulty, scenario, commit, settings and input device. Play at least
O Último Comboio and an Operation. Compare runs with and without mortar; do not infer balance
from one seed or from the existing bot, which uses neither mortar nor construction.

1. Build HESCO, a wall, a gate and an MG nest. Check placement feedback, builders reaching the
   site, changes to walking routes, gate operation and nest ammunition during an attack.
2. Call a salvo on a distant horde. Check aim/cancel, delay, remaining salvos, cooldown feedback,
   impact readability and whether it changes the outcome without making defences irrelevant.
3. In a separate disposable run, call danger close and attack a small building. Check the warning,
   friendly losses, rubble, sight lines and whether infantry/trucks can understand the new routes.
4. Save while shells are in flight, reload and continue. Check expenditure and destroyed buildings
   remain consistent; do not expect lost soldiers to return.
5. Repeat the input flow on touch, including portrait/landscape and direct-control exit. Record
   obscured controls or accidental calls separately from balance complaints.
6. Export the local playtest log from Settings. Attach notes/screenshots for mortar usage,
   construction costs, remaining resources, losses, outcome and confusing moments; the log alone
   does not capture every decision or why the player made it.

Open decisions: salvo budget, requisition sizes with construction, tactical value of defences,
and readability of blocked/interrupted movement. Change tuning only after reviewing evidence.
