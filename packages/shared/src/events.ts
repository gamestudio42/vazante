export type SimEventType =
  | 'command_rejected'
  | 'shot'
  | 'zombie_killed'
  | 'zombie_scream'
  | 'zombie_burst'
  | 'soldier_hit'
  | 'soldier_bitten'
  | 'soldier_died'
  | 'soldier_turned'
  | 'zombie_risen'
  | 'out_of_ammo'
  | 'reloading'
  | 'squad_arrived'
  | 'squad_contact'
  | 'soldier_panicked'
  | 'direct_control'
  | 'structure_placed'
  | 'structure_built'
  | 'structure_destroyed'
  | 'gate_toggled'
  | 'convoy_blocked'
  | 'cargo_delivered'
  | 'civilians_boarded'
  | 'civilians_delivered'
  | 'objective_done'
  | 'night_survived'
  | 'soldier_cured'
  /** A medic is treating this soldier: at most once a second per medic. */
  | 'soldier_healed'
  | 'squad_recruited'
  | 'site_secured'
  | 'site_lost'
  | 'vehicle_destroyed'
  | 'vehicle_repaired'
  | 'truck_bought'
  | 'nest_empty'
  | 'ammo_low'
  | 'ammo_out'
  | 'vehicle_hit'
  | 'wave_warning'
  | 'wave_started'
  | 'district_lost'
  | 'district_held'
  /** Fire support called: x, y = aim point, value = ticks to the first shell, reason 'danger_close' when friendlies are near. */
  | 'support_called'
  /** A mortar shell lands at x, y. */
  | 'shell_impact'
  /** A building fell into rubble: source = building id, x, y = its centre. */
  | 'building_collapsed'
  | 'mission_won'
  | 'mission_lost';

export interface SimEvent {
  tick: number;
  type: SimEventType;
  source?: number;
  target?: number;
  x?: number;
  y?: number;
  /** Shot end point, for tracers. */
  x2?: number;
  y2?: number;
  value?: number;
  reason?: string;
}
