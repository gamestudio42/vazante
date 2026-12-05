/**
 * Fire support (GDD 4.8): an off-map mortar section answers a call on a ground point.
 * A call spends one salvo; its shells land `delayS` later, `spacingS` apart, scattered up to
 * `scatterM` around the point. Each shell hurts everything within `radiusM`, falling off to the edge.
 */
export const MORTAR = {
  /** Salvos available at the start of a mission. */
  salvos: 4,
  shells: 3,
  delayS: 7,
  spacingS: 0.6,
  scatterM: 6,
  cooldownS: 25,
  radiusM: 7,
  zombieDamage: 300,
  soldierDamage: 140,
  vehicleDamage: 120,
  structureDamage: 90,
  /** Building hit points taken per shell at the centre of the blast. */
  buildingDamage: 160,
  stress: 45,
  noise: 200,
  noiseRadiusM: 150,
  /** The call is accepted inside this distance of friendly soldiers, but flagged as danger close. */
  dangerCloseM: 25,
} as const;

/**
 * Buildings take structural damage from fire support. A building's hit points are its footprint
 * in cells times its height in metres times `hpPerCellMetre`, so a two-storey corner shop (2×2
 * cells, 8 m) falls to three or four shells and a tower block shrugs them off.
 */
export const BUILDING = {
  hpPerCellMetre: 6,
  /** A collapse makes noise like an explosion. */
  noise: 200,
  noiseRadiusM: 120,
  /** Stress on soldiers who see a building come down within this distance. */
  stress: 25,
  stressRadiusM: 40,
} as const;
