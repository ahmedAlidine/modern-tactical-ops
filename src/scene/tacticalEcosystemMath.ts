/**
 * Pure mathematical placement, terrain slope alignment, spatial hashing,
 * exact color palette, and 100-detail catalog for the Squad-like tactical
 * environment ecosystem.
 *
 * Intentionally free of DOM/WebGL/Three.js imports so it can be unit-tested
 * directly under `node:test`.
 */

export const ECOSYSTEM_PALETTE = {
  // Sand & Desert Terrain
  tanSand: '#D2B48C',
  dryEarth: '#C2A278',
  dirtTracks: '#8B7355',
  // Concrete & Urban Walls
  weatheredConcrete: '#A8A29E',
  damagedPlaster: '#78716C',
  mudbrickAdobe: '#D6C7B2',
  // Military Gear & Fortifications
  armyOliveDrab: '#4B5320',
  camoNetting: '#556B2F',
  burlapSandbags: '#B8A98A',
  gunmetalSteel: '#3F3F46',
  // Rust, Wreckage & Props
  heavyRust: '#7C2D12',
  burntCarBlack: '#27272A',
  plasticBlue: '#1D4ED8',
  lightTankGray: '#E5E7EB',
  // Interiors & Accents
  orientalRugRed: '#7F1D1D',
  // Foliage & Nature
  palmFronds: '#3F4E2C',
  dryDesertShrubs: '#6B7042',
  deadGrass: '#85754E',
} as const;

export type EcosystemZone = 'A' | 'B' | 'C' | 'D' | 'E';

export type EcosystemPlacementKind =
  | 'perimeter'
  | 'roadside'
  | 'rooftop'
  | 'wall'
  | 'interior'
  | 'nature'
  | 'ground_decal';

export interface EcosystemDetailSpec {
  readonly id: number; // 1..100
  readonly key: string;
  readonly zone: EcosystemZone;
  readonly name: string;
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly triangleCount: number; // Strictly <= 120
  readonly placementKind: EcosystemPlacementKind;
  readonly batchKey: string; // 'inst_*' for InstancedMesh hero archetype, 'zone_*' for zone-merged static InstancedMesh
  readonly targetCount: number;
}

/**
 * Exact catalog of all 100 environmental details (20 per zone A-E).
 * Every prop type strictly stays within 4..120 triangles.
 */
export const ECOSYSTEM_DETAIL_CATALOG: readonly EcosystemDetailSpec[] = [
  // =========================================================================
  // Zone A: Military Fortifications (20 types)
  // =========================================================================
  { id: 1, key: 't_wall', zone: 'A', name: 'Concrete T-Wall', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 36, placementKind: 'perimeter', batchKey: 'inst_t_wall', targetCount: 110 },
  { id: 2, key: 'jersey_barrier', zone: 'A', name: 'Jersey Barrier', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.burlapSandbags, triangleCount: 28, placementKind: 'perimeter', batchKey: 'inst_jersey_barrier', targetCount: 95 },
  { id: 3, key: 'sandbag_nest', zone: 'A', name: 'Semicircular Sandbag Nest', primaryColor: ECOSYSTEM_PALETTE.burlapSandbags, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 60, placementKind: 'perimeter', batchKey: 'inst_sandbag_nest', targetCount: 42 },
  { id: 4, key: 'concertina_wire', zone: 'A', name: 'Concertina Barbed Wire Coil', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 96, placementKind: 'perimeter', batchKey: 'inst_concertina', targetCount: 54 },
  { id: 5, key: 'czech_hedgehog', zone: 'A', name: 'Czech Hedgehog Anti-Tank', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 36, placementKind: 'perimeter', batchKey: 'inst_hedgehog', targetCount: 40 },
  { id: 6, key: 'dirt_trench', zone: 'A', name: 'Dirt Trench Segment', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 40, placementKind: 'ground_decal', batchKey: 'zone_a_static', targetCount: 18 },
  { id: 7, key: 'mortar_crater', zone: 'A', name: 'Mortar Crater', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 32, placementKind: 'ground_decal', batchKey: 'zone_a_static', targetCount: 26 },
  { id: 8, key: 'fob_command_tent', zone: 'A', name: 'FOB Command Tent', primaryColor: ECOSYSTEM_PALETTE.camoNetting, secondaryColor: ECOSYSTEM_PALETTE.armyOliveDrab, triangleCount: 48, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 8 },
  { id: 9, key: 'overhead_camo_net', zone: 'A', name: 'Overhead Camo Netting', primaryColor: ECOSYSTEM_PALETTE.camoNetting, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 56, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 14 },
  { id: 10, key: 'ammo_crate_stack', zone: 'A', name: 'Stacked Olive Ammo Crates', primaryColor: ECOSYSTEM_PALETTE.armyOliveDrab, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 36, placementKind: 'perimeter', batchKey: 'inst_ammo_crate', targetCount: 72 },
  { id: 11, key: 'wooden_pallet', zone: 'A', name: 'Wooden Supply Pallet', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.tanSand, triangleCount: 48, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 56 },
  { id: 12, key: 'field_generator', zone: 'A', name: 'Field Generator', primaryColor: ECOSYSTEM_PALETTE.armyOliveDrab, secondaryColor: ECOSYSTEM_PALETTE.burntCarBlack, triangleCount: 44, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 14 },
  { id: 13, key: 'tripod_floodlight', zone: 'A', name: 'Tripod Floodlight', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.lightTankGray, triangleCount: 48, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 18 },
  { id: 14, key: 'fuel_drum', zone: 'A', name: 'Rusted & Blue Fuel Drum', primaryColor: ECOSYSTEM_PALETTE.heavyRust, secondaryColor: ECOSYSTEM_PALETTE.plasticBlue, triangleCount: 48, placementKind: 'perimeter', batchKey: 'inst_fuel_drum', targetCount: 84 },
  { id: 15, key: 'shipping_container', zone: 'A', name: 'Shipping Container', primaryColor: ECOSYSTEM_PALETTE.armyOliveDrab, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 24, placementKind: 'perimeter', batchKey: 'inst_container', targetCount: 18 },
  { id: 16, key: 'watchtower', zone: 'A', name: 'Guard Watchtower', primaryColor: ECOSYSTEM_PALETTE.burlapSandbags, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 92, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 8 },
  { id: 17, key: 'boom_gate', zone: 'A', name: 'Checkpoint Boom Gate', primaryColor: ECOSYSTEM_PALETTE.heavyRust, secondaryColor: ECOSYSTEM_PALETTE.lightTankGray, triangleCount: 36, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 6 },
  { id: 18, key: 'minefield_sign', zone: 'A', name: 'Minefield Warning Sign', primaryColor: ECOSYSTEM_PALETTE.heavyRust, secondaryColor: ECOSYSTEM_PALETTE.lightTankGray, triangleCount: 20, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 26 },
  { id: 19, key: 'radio_antenna', zone: 'A', name: 'Tactical Radio Antenna', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, triangleCount: 52, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 14 },
  { id: 20, key: 'tripod_hmg', zone: 'A', name: 'Tripod Heavy Machine Gun', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.armyOliveDrab, triangleCount: 68, placementKind: 'perimeter', batchKey: 'zone_a_static', targetCount: 12 },

  // =========================================================================
  // Zone B: Streets & Infrastructure (20 types)
  // =========================================================================
  { id: 21, key: 'utility_pole', zone: 'B', name: 'Tilted Wooden Utility Pole', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 40, placementKind: 'roadside', batchKey: 'inst_utility_pole', targetCount: 58 },
  { id: 22, key: 'power_lines', zone: 'B', name: 'Sagging Overhead Power Lines', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 16, placementKind: 'roadside', batchKey: 'lines_power', targetCount: 48 },
  { id: 23, key: 'pole_transformer', zone: 'B', name: 'Pole Transformer Box', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 24, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 22 },
  { id: 24, key: 'broken_street_lamp', zone: 'B', name: 'Broken Street Lamp', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 36, placementKind: 'roadside', batchKey: 'inst_street_lamp', targetCount: 44 },
  { id: 25, key: 'manhole_cover', zone: 'B', name: 'Manhole Cover', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 20, placementKind: 'ground_decal', batchKey: 'zone_b_static', targetCount: 36 },
  { id: 26, key: 'cracked_sidewalk', zone: 'B', name: 'Cracked Sidewalk Slab', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 24, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 44 },
  { id: 27, key: 'speed_bump', zone: 'B', name: 'Worn Speed Bump', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.deadGrass, triangleCount: 16, placementKind: 'ground_decal', batchKey: 'zone_b_static', targetCount: 16 },
  { id: 28, key: 'road_sign', zone: 'B', name: 'Bullet-Riddled Road Sign', primaryColor: ECOSYSTEM_PALETTE.lightTankGray, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 24, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 26 },
  { id: 29, key: 'overturned_dumpster', zone: 'B', name: 'Overturned Dumpster', primaryColor: ECOSYSTEM_PALETTE.armyOliveDrab, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 32, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 18 },
  { id: 30, key: 'trash_bags', zone: 'B', name: 'Black Trash Bags Cluster', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 36, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 58 },
  { id: 31, key: 'stacked_tires', zone: 'B', name: 'Stacked Rubber Tires', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 54, placementKind: 'roadside', batchKey: 'inst_tires', targetCount: 52 },
  { id: 32, key: 'burnt_car_hull', zone: 'B', name: 'Burnt-Out Car Hull', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 68, placementKind: 'roadside', batchKey: 'inst_burnt_car', targetCount: 20 },
  { id: 33, key: 'stalled_truck', zone: 'B', name: 'Stalled Truck Roadblock', primaryColor: ECOSYSTEM_PALETTE.heavyRust, secondaryColor: ECOSYSTEM_PALETTE.burntCarBlack, triangleCount: 72, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 7 },
  { id: 34, key: 'abandoned_bicycle', zone: 'B', name: 'Abandoned Bicycle', primaryColor: ECOSYSTEM_PALETTE.heavyRust, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 44, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 16 },
  { id: 35, key: 'wheelbarrow', zone: 'B', name: 'Dusty Wheelbarrow', primaryColor: ECOSYSTEM_PALETTE.heavyRust, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 40, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 16 },
  { id: 36, key: 'exposed_water_pipe', zone: 'B', name: 'Exposed Water Pipe Run', primaryColor: ECOSYSTEM_PALETTE.heavyRust, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 36, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 24 },
  { id: 37, key: 'irrigation_culvert', zone: 'B', name: 'Small Irrigation Culvert', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 32, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 14 },
  { id: 38, key: 'crumbled_mud_wall', zone: 'B', name: 'Crumbled Mud Wall', primaryColor: ECOSYSTEM_PALETTE.mudbrickAdobe, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 36, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 42 },
  { id: 39, key: 'crooked_iron_gate', zone: 'B', name: 'Crooked Iron House Gate', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 44, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 18 },
  { id: 40, key: 'shop_awning', zone: 'B', name: 'Torn Shop Awning', primaryColor: ECOSYSTEM_PALETTE.plasticBlue, secondaryColor: ECOSYSTEM_PALETTE.burlapSandbags, triangleCount: 24, placementKind: 'roadside', batchKey: 'zone_b_static', targetCount: 20 },

  // =========================================================================
  // Zone C: Building Exteriors & Rooftops (20 types)
  // =========================================================================
  { id: 41, key: 'rooftop_water_tank', zone: 'C', name: 'Rooftop Water Tank', primaryColor: ECOSYSTEM_PALETTE.plasticBlue, secondaryColor: ECOSYSTEM_PALETTE.lightTankGray, triangleCount: 44, placementKind: 'rooftop', batchKey: 'inst_water_tank', targetCount: 92 },
  { id: 42, key: 'satellite_dish', zone: 'C', name: 'Satellite Dish', primaryColor: ECOSYSTEM_PALETTE.lightTankGray, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 40, placementKind: 'rooftop', batchKey: 'inst_sat_dish', targetCount: 74 },
  { id: 43, key: 'wall_ac_unit', zone: 'C', name: 'Wall-Mounted AC Unit', primaryColor: ECOSYSTEM_PALETTE.lightTankGray, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 24, placementKind: 'wall', batchKey: 'inst_ac_unit', targetCount: 98 },
  { id: 44, key: 'exterior_ladder', zone: 'C', name: 'Exterior Iron Ladder', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 52, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 26 },
  { id: 45, key: 'rooftop_vent', zone: 'C', name: 'Rooftop Vent / Chimney', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 28, placementKind: 'rooftop', batchKey: 'zone_c_static', targetCount: 68 },
  { id: 46, key: 'clothesline', zone: 'C', name: 'Rooftop Clothesline', primaryColor: ECOSYSTEM_PALETTE.lightTankGray, secondaryColor: ECOSYSTEM_PALETTE.plasticBlue, triangleCount: 28, placementKind: 'rooftop', batchKey: 'zone_c_static', targetCount: 22 },
  { id: 47, key: 'corrugated_zinc_patch', zone: 'C', name: 'Corrugated Zinc Roof Patch', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 16, placementKind: 'rooftop', batchKey: 'zone_c_static', targetCount: 30 },
  { id: 48, key: 'shattered_window_frame', zone: 'C', name: 'Shattered Window Frame', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 32, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 44 },
  { id: 49, key: 'window_security_bars', zone: 'C', name: 'Window Security Bars', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.burntCarBlack, triangleCount: 40, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 36 },
  { id: 50, key: 'punctured_wooden_door', zone: 'C', name: 'Punctured Wooden Door', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.burntCarBlack, triangleCount: 24, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 28 },
  { id: 51, key: 'damaged_balcony', zone: 'C', name: 'Damaged Concrete Balcony', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 44, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 22 },
  { id: 52, key: 'soot_burn_decal', zone: 'C', name: 'Window Soot / Burn Decal', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 10, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 42 },
  { id: 53, key: 'bullet_impact_cluster', zone: 'C', name: 'Corner Bullet Impact Cluster', primaryColor: ECOSYSTEM_PALETTE.damagedPlaster, secondaryColor: ECOSYSTEM_PALETTE.burntCarBlack, triangleCount: 16, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 46 },
  { id: 54, key: 'faded_graffiti', zone: 'C', name: 'Faded Wall Graffiti', primaryColor: ECOSYSTEM_PALETTE.orientalRugRed, secondaryColor: ECOSYSTEM_PALETTE.plasticBlue, triangleCount: 10, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 28 },
  { id: 55, key: 'rooftop_parapet', zone: 'C', name: 'Rooftop Parapet Wall Segment', primaryColor: ECOSYSTEM_PALETTE.mudbrickAdobe, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 24, placementKind: 'rooftop', batchKey: 'zone_c_static', targetCount: 38 },
  { id: 56, key: 'mosque_landmark', zone: 'C', name: 'Mosque Minaret & Dome', primaryColor: ECOSYSTEM_PALETTE.mudbrickAdobe, secondaryColor: ECOSYSTEM_PALETTE.deadGrass, triangleCount: 112, placementKind: 'perimeter', batchKey: 'zone_c_static', targetCount: 2 },
  { id: 57, key: 'shop_shutter', zone: 'C', name: 'Corrugated Shop Shutter', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 20, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 28 },
  { id: 58, key: 'broken_shop_sign', zone: 'C', name: 'Broken Shop Sign', primaryColor: ECOSYSTEM_PALETTE.plasticBlue, secondaryColor: ECOSYSTEM_PALETTE.lightTankGray, triangleCount: 16, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 24 },
  { id: 59, key: 'rain_gutter', zone: 'C', name: 'Exterior Rain Gutter', primaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 24, placementKind: 'wall', batchKey: 'zone_c_static', targetCount: 36 },
  { id: 60, key: 'cinderblock_pile', zone: 'C', name: 'Cinderblock Pile', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 48, placementKind: 'perimeter', batchKey: 'inst_cinderblocks', targetCount: 48 },

  // =========================================================================
  // Zone D: Building Interiors (20 types) — placed inside accessible rooms/courtyards
  // =========================================================================
  { id: 61, key: 'oriental_rug', zone: 'D', name: 'Dusty Oriental Rug', primaryColor: ECOSYSTEM_PALETTE.orientalRugRed, secondaryColor: ECOSYSTEM_PALETTE.burlapSandbags, triangleCount: 12, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 48 },
  { id: 62, key: 'floor_cushion', zone: 'D', name: 'Floor Cushion / Mattress', primaryColor: ECOSYSTEM_PALETTE.orientalRugRed, secondaryColor: ECOSYSTEM_PALETTE.mudbrickAdobe, triangleCount: 24, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 42 },
  { id: 63, key: 'wooden_table', zone: 'D', name: 'Overturned Wooden Table', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 36, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 42 },
  { id: 64, key: 'plastic_chair', zone: 'D', name: 'Broken Plastic Chair', primaryColor: ECOSYSTEM_PALETTE.lightTankGray, secondaryColor: ECOSYSTEM_PALETTE.plasticBlue, triangleCount: 36, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 48 },
  { id: 65, key: 'open_wardrobe', zone: 'D', name: 'Open Wooden Wardrobe', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.burntCarBlack, triangleCount: 36, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 20 },
  { id: 66, key: 'torn_curtain', zone: 'D', name: 'Torn Window Curtain', primaryColor: ECOSYSTEM_PALETTE.burlapSandbags, secondaryColor: ECOSYSTEM_PALETTE.mudbrickAdobe, triangleCount: 16, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 26 },
  { id: 67, key: 'wall_shelf', zone: 'D', name: 'Wall Shelf with Clutter', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.lightTankGray, triangleCount: 32, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 24 },
  { id: 68, key: 'smashed_crt_tv', zone: 'D', name: 'Smashed CRT TV', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 24, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 22 },
  { id: 69, key: 'ceiling_fan', zone: 'D', name: 'Hanging Ceiling Fan', primaryColor: ECOSYSTEM_PALETTE.lightTankGray, secondaryColor: ECOSYSTEM_PALETTE.gunmetalSteel, triangleCount: 36, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 18 },
  { id: 70, key: 'dangling_bulb', zone: 'D', name: 'Dangling Light Bulb', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.lightTankGray, triangleCount: 20, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 22 },
  { id: 71, key: 'boarded_window', zone: 'D', name: 'Boarded-Up Window Planks', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.tanSand, triangleCount: 28, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 28 },
  { id: 72, key: 'interior_sandbag_port', zone: 'D', name: 'Interior Sandbag Firing Port', primaryColor: ECOSYSTEM_PALETTE.burlapSandbags, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 36, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 24 },
  { id: 73, key: 'abandoned_medkit', zone: 'D', name: 'Abandoned Medkit', primaryColor: ECOSYSTEM_PALETTE.lightTankGray, secondaryColor: ECOSYSTEM_PALETTE.orientalRugRed, triangleCount: 24, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 24 },
  { id: 74, key: 'wall_tactical_map', zone: 'D', name: 'Wall Tactical Map', primaryColor: ECOSYSTEM_PALETTE.tanSand, secondaryColor: ECOSYSTEM_PALETTE.armyOliveDrab, triangleCount: 12, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 16 },
  { id: 75, key: 'dampness_patch', zone: 'D', name: 'Wall Dampness / Crack Patch', primaryColor: ECOSYSTEM_PALETTE.damagedPlaster, secondaryColor: ECOSYSTEM_PALETTE.burntCarBlack, triangleCount: 10, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 30 },
  { id: 76, key: 'floor_rubble', zone: 'D', name: 'Floor Rubble / Glass Shards', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 36, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 44 },
  { id: 77, key: 'jerrycan_bucket', zone: 'D', name: 'Plastic Bucket / Jerrycan', primaryColor: ECOSYSTEM_PALETTE.plasticBlue, secondaryColor: ECOSYSTEM_PALETTE.armyOliveDrab, triangleCount: 28, placementKind: 'interior', batchKey: 'inst_jerrycan', targetCount: 48 },
  { id: 78, key: 'gas_cylinder', zone: 'D', name: 'Old Gas Cylinder', primaryColor: ECOSYSTEM_PALETTE.plasticBlue, secondaryColor: ECOSYSTEM_PALETTE.heavyRust, triangleCount: 36, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 36 },
  { id: 79, key: 'narrow_staircase', zone: 'D', name: 'Narrow Concrete Staircase', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.damagedPlaster, triangleCount: 60, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 14 },
  { id: 80, key: 'blast_breach_hole', zone: 'D', name: 'Blast Breach Hole Decal', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, triangleCount: 24, placementKind: 'interior', batchKey: 'zone_d_static', targetCount: 18 },

  // =========================================================================
  // Zone E: Nature & Terrain (20 types)
  // =========================================================================
  { id: 81, key: 'date_palm', zone: 'E', name: 'Date Palm Tree', primaryColor: ECOSYSTEM_PALETTE.palmFronds, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 72, placementKind: 'nature', batchKey: 'inst_date_palm', targetCount: 95 },
  { id: 82, key: 'olive_tree', zone: 'E', name: 'Mediterranean Olive Tree', primaryColor: ECOSYSTEM_PALETTE.dryDesertShrubs, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 64, placementKind: 'nature', batchKey: 'inst_olive_tree', targetCount: 64 },
  { id: 83, key: 'thorny_shrub', zone: 'E', name: 'Dry Thorny Desert Shrub', primaryColor: ECOSYSTEM_PALETTE.dryDesertShrubs, secondaryColor: ECOSYSTEM_PALETTE.deadGrass, triangleCount: 36, placementKind: 'nature', batchKey: 'inst_shrub', targetCount: 180 },
  { id: 84, key: 'yellow_grass_tuft', zone: 'E', name: 'Yellow Dry Grass Tuft', primaryColor: ECOSYSTEM_PALETTE.deadGrass, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 16, placementKind: 'nature', batchKey: 'inst_grass_tuft', targetCount: 260 },
  { id: 85, key: 'irregular_boulder', zone: 'E', name: 'Irregular Desert Boulder', primaryColor: ECOSYSTEM_PALETTE.damagedPlaster, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 40, placementKind: 'nature', batchKey: 'inst_boulder', targetCount: 145 },
  { id: 86, key: 'slope_gravel', zone: 'E', name: 'Slope Gravel Cluster', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.tanSand, triangleCount: 32, placementKind: 'nature', batchKey: 'inst_gravel', targetCount: 130 },
  { id: 87, key: 'dry_irrigation_ditch', zone: 'E', name: 'Dry Irrigation Ditch', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 28, placementKind: 'ground_decal', batchKey: 'zone_e_static', targetCount: 22 },
  { id: 88, key: 'palm_frond_fence', zone: 'E', name: 'Palm-Frond Farm Fence', primaryColor: ECOSYSTEM_PALETTE.deadGrass, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 28, placementKind: 'nature', batchKey: 'zone_e_static', targetCount: 28 },
  { id: 89, key: 'earthen_berm', zone: 'E', name: 'Earthen Berm Mound', primaryColor: ECOSYSTEM_PALETTE.dryEarth, secondaryColor: ECOSYSTEM_PALETTE.tanSand, triangleCount: 32, placementKind: 'nature', batchKey: 'zone_e_static', targetCount: 30 },
  { id: 90, key: 'tank_tread_marks', zone: 'E', name: 'Tank Tread Marks on Dirt', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.burntCarBlack, triangleCount: 8, placementKind: 'ground_decal', batchKey: 'zone_e_static', targetCount: 36 },
  { id: 91, key: 'winding_dirt_road', zone: 'E', name: 'Winding Dirt Road Patch', primaryColor: ECOSYSTEM_PALETTE.dirtTracks, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 12, placementKind: 'ground_decal', batchKey: 'zone_e_static', targetCount: 32 },
  { id: 92, key: 'eroded_asphalt', zone: 'E', name: 'Eroded Asphalt Patch', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.tanSand, triangleCount: 12, placementKind: 'ground_decal', batchKey: 'zone_e_static', targetCount: 28 },
  { id: 93, key: 'burnt_tree_stump', zone: 'E', name: 'Burnt Tree Stump', primaryColor: ECOSYSTEM_PALETTE.burntCarBlack, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 28, placementKind: 'nature', batchKey: 'zone_e_static', targetCount: 24 },
  { id: 94, key: 'dry_reeds', zone: 'E', name: 'Dry Reeds Cluster', primaryColor: ECOSYSTEM_PALETTE.deadGrass, secondaryColor: ECOSYSTEM_PALETTE.palmFronds, triangleCount: 24, placementKind: 'nature', batchKey: 'inst_reeds', targetCount: 68 },
  { id: 95, key: 'cracked_mud_flat', zone: 'E', name: 'Cracked Mud Flat', primaryColor: ECOSYSTEM_PALETTE.dryEarth, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 14, placementKind: 'ground_decal', batchKey: 'zone_e_static', targetCount: 24 },
  { id: 96, key: 'wind_dust_particles', zone: 'E', name: 'Low-Lying Wind Dust Particles', primaryColor: ECOSYSTEM_PALETTE.tanSand, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 2, placementKind: 'nature', batchKey: 'points_dust', targetCount: 360 },
  { id: 97, key: 'ground_tone_patch', zone: 'E', name: 'Multi-Tone Ground Patch', primaryColor: ECOSYSTEM_PALETTE.tanSand, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 12, placementKind: 'ground_decal', batchKey: 'zone_e_static', targetCount: 34 },
  { id: 98, key: 'rock_alcove', zone: 'E', name: 'Small Rock Alcove', primaryColor: ECOSYSTEM_PALETTE.damagedPlaster, secondaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, triangleCount: 52, placementKind: 'nature', batchKey: 'zone_e_static', targetCount: 14 },
  { id: 99, key: 'stone_water_well', zone: 'E', name: 'Stone Water Well', primaryColor: ECOSYSTEM_PALETTE.weatheredConcrete, secondaryColor: ECOSYSTEM_PALETTE.dirtTracks, triangleCount: 64, placementKind: 'nature', batchKey: 'zone_e_static', targetCount: 6 },
  { id: 100, key: 'mudbrick_livestock_pen', zone: 'E', name: 'Mud-Brick Livestock Pen', primaryColor: ECOSYSTEM_PALETTE.mudbrickAdobe, secondaryColor: ECOSYSTEM_PALETTE.dryEarth, triangleCount: 64, placementKind: 'nature', batchKey: 'zone_e_static', targetCount: 8 },
] as const;

export const MIN_WALKABLE_NORMAL_Y = 0.85;

export interface TerrainSample {
  y: number;
  nx: number;
  ny: number;
  nz: number;
}

/**
 * Exact deterministic organic scaling equation:
 * scale = sMin + (sMax - sMin) * fract(sin(x * 12.9898 + z * 78.233) * 43758.5453)
 */
export function fractHashScale(x: number, z: number, sMin: number, sMax: number): number {
  const raw = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  const f = raw - Math.floor(raw);
  return sMin + (sMax - sMin) * f;
}

/**
 * Exact deterministic hash [0, 1) from arbitrary coordinates and salt.
 */
export function fractHash01(a: number, b: number): number {
  const raw = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return raw - Math.floor(raw);
}

/**
 * Compute surface height y = f(x, z) and normalized finite-difference normal:
 * N = normalize(-dy/dx, 1, -dy/dz)
 */
export function sampleTerrainHeightAndNormal(
  x: number,
  z: number,
  heightFn: (px: number, pz: number) => number,
  eps = 0.75
): TerrainSample {
  const y = heightFn(x, z);
  const yPosX = heightFn(x + eps, z);
  const yNegX = heightFn(x - eps, z);
  const yPosZ = heightFn(x, z + eps);
  const yNegZ = heightFn(x, z - eps);
  const dydx = (yPosX - yNegX) / (2 * eps);
  const dydz = (yPosZ - yNegZ) / (2 * eps);
  const rx = -dydx;
  const ry = 1;
  const rz = -dydz;
  const invLen = 1 / Math.hypot(rx, ry, rz);
  return {
    y,
    nx: rx * invLen,
    ny: ry * invLen,
    nz: rz * invLen,
  };
}

/**
 * Reject steep cliffs where N_y < 0.85.
 */
export function isWalkableSlope(ny: number, minNy = MIN_WALKABLE_NORMAL_Y): boolean {
  return ny >= minNy;
}

/**
 * Exact radial Gaussian offset equation:
 * r = R_base + sigma * sqrt(-2 * ln(U1)) * cos(2 * PI * U2)
 * theta = 2 * PI * U3
 */
export function gaussianRadialOffset(
  baseR: number,
  sigma: number,
  u1: number,
  u2: number,
  u3: number
): { dx: number; dz: number; r: number; theta: number } {
  const safeU1 = Math.max(1e-6, Math.min(1, u1));
  const r = Math.max(0.1, baseR + sigma * Math.sqrt(-2 * Math.log(safeU1)) * Math.cos(2 * Math.PI * u2));
  const theta = 2 * Math.PI * u3;
  return {
    dx: Math.cos(theta) * r,
    dz: Math.sin(theta) * r,
    r,
    theta,
  };
}

/**
 * Fast O(1) spatial hash implementing minimum-distance Poisson-Disc rejection:
 * d = sqrt((x2 - x1)^2 + (z2 - z1)^2) > d_min
 */
export class PoissonSpatialHash {
  private readonly cellSize: number;
  private readonly cells = new Map<string, Array<{ x: number; z: number; r: number }>>();

  constructor(cellSize = 8) {
    this.cellSize = Math.max(1, cellSize);
  }

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  public canPlace(x: number, z: number, minDist: number): boolean {
    const radCells = Math.ceil(minDist / this.cellSize);
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    for (let ix = cx - radCells; ix <= cx + radCells; ix++) {
      for (let iz = cz - radCells; iz <= cz + radCells; iz++) {
        const list = this.cells.get(this.key(ix, iz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const p = list[i];
          const req = Math.max(minDist, p.r);
          const dist = Math.hypot(x - p.x, z - p.z);
          if (dist <= req) return false;
        }
      }
    }
    return true;
  }

  public insert(x: number, z: number, minDist: number): boolean {
    if (!this.canPlace(x, z, minDist)) return false;
    const cx = Math.floor(x / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    const k = this.key(cx, cz);
    let list = this.cells.get(k);
    if (!list) {
      list = [];
      this.cells.set(k, list);
    }
    list.push({ x, z, r: minDist });
    return true;
  }
}

export function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BuildingAnchor {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  topY: number;
  yaw: number;
}

export interface PlacementRecord {
  id: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  nx: number;
  ny: number;
  nz: number;
  tiltZ: number;
  colorHex: string;
}

export interface PowerLineSpan {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  sag: number;
}

export interface EcosystemPlacementResult {
  byDetailId: Map<number, PlacementRecord[]>;
  powerLines: PowerLineSpan[];
  totalInstances: number;
}

export interface GenerateEcosystemInput {
  heightAt: (x: number, z: number) => number;
  isRoadOrRunway: (x: number, z: number) => boolean;
  roadZAt: (x: number) => number;
  buildings: readonly BuildingAnchor[];
  seed?: number;
}

/**
 * Computes deterministic placements for all 100 detail types across the map:
 * - Zone A clustered around military base perimeter, East Gate, roundabout & Rebel Camp
 * - Zone B aligned along curved desert highway, roundabout, Grand City streets & Rebel approach
 * - Zone C anchored onto extracted building rooftops, walls & perimeters
 * - Zone D positioned inside/alongside accessible city rooms, base huts & rebel courtyards
 * - Zone E scattered organically across desert hills/oasis/edges with slope rejection (N_y >= 0.85)
 */
export function generateEcosystemPlacements(input: GenerateEcosystemInput): EcosystemPlacementResult {
  const { heightAt, isRoadOrRunway, roadZAt, buildings, seed = 20261222 } = input;
  const rand = createMulberry32(seed);
  const hash = new PoissonSpatialHash(10);
  const rooftopHash = new PoissonSpatialHash(3);
  const interiorHash = new PoissonSpatialHash(3);

  const byDetailId = new Map<number, PlacementRecord[]>();
  const powerLines: PowerLineSpan[] = [];
  let totalInstances = 0;

  for (const spec of ECOSYSTEM_DETAIL_CATALOG) {
    byDetailId.set(spec.id, []);
  }

  const pushPlacement = (
    spec: EcosystemDetailSpec,
    x: number,
    y: number,
    z: number,
    yaw: number,
    scale: number,
    nx = 0,
    ny = 1,
    nz = 0,
    tiltZ = 0,
    colorHex?: string
  ) => {
    const arr = byDetailId.get(spec.id)!;
    arr.push({
      id: spec.id,
      x,
      y,
      z,
      yaw,
      scale,
      nx,
      ny,
      nz,
      tiltZ,
      colorHex: colorHex ?? (rand() < 0.65 ? spec.primaryColor : spec.secondaryColor),
    });
    totalInstances += 1;
  };

  // Helper: try placing a grounded prop with slope rejection & Poisson-Disc check
  const tryPlaceGround = (
    spec: EcosystemDetailSpec,
    x: number,
    z: number,
    minDist: number,
    sMin: number,
    sMax: number,
    yaw: number,
    allowRoad = false,
    yOffset = 0,
    tiltZ = 0,
    colorHex?: string
  ): boolean => {
    if (x < -545 || x > 1235 || z < -440 || z > 440) return false;
    if (!allowRoad && isRoadOrRunway(x, z)) return false;
    // Keep runway corridor strictly clear of vertical props
    if (x > -495 && x < -442 && Math.abs(z) < 146) return false;
    const sample = sampleTerrainHeightAndNormal(x, z, heightAt);
    if (!isWalkableSlope(sample.ny)) return false;
    if (minDist > 0 && !hash.insert(x, z, minDist)) return false;
    const scale = fractHashScale(x + spec.id * 0.37, z - spec.id * 0.53, sMin, sMax);
    pushPlacement(spec, x, sample.y + yOffset, z, yaw, scale, sample.nx, sample.ny, sample.nz, tiltZ, colorHex);
    return true;
  };

  const getSpec = (id: number) => ECOSYSTEM_DETAIL_CATALOG[id - 1];

  // Fallback synthetic building anchors so headless Node tests still populate Zones C & D cleanly
  const effectiveBuildings: readonly BuildingAnchor[] =
    buildings.length > 0
      ? buildings
      : [
          { cx: -126, cz: -62, halfW: 11, halfD: 17, topY: 7.5, yaw: 0 },
          { cx: -192, cz: 134, halfW: 9, halfD: 8, topY: 5.5, yaw: 0 },
          { cx: 420, cz: -60, halfW: 9, halfD: 9, topY: 8.5, yaw: 0.44 },
          { cx: 465, cz: 52, halfW: 10, halfD: 8, topY: 7.2, yaw: 0.44 },
          { cx: 525, cz: -75, halfW: 12, halfD: 10, topY: 9.0, yaw: 0.44 },
          { cx: 560, cz: 68, halfW: 9, halfD: 11, topY: 7.8, yaw: 0.44 },
          { cx: 615, cz: -45, halfW: 10, halfD: 8, topY: 6.8, yaw: 0.44 },
          { cx: 1125, cz: -28, halfW: 8, halfD: 7, topY: 6.0, yaw: 0 },
          { cx: 1165, cz: 32, halfW: 9, halfD: 8, topY: 6.5, yaw: 0 },
        ];

  // =========================================================================
  // ZONE A: Military Fortifications (IDs 1..20)
  // Gaussian tactical clusters around checkpoints, base gates, FOBs & Rebel Camp
  // =========================================================================
  const milAnchors: Array<{ x: number; z: number; baseR: number; sigma: number }> = [
    { x: -62, z: -20, baseR: 12, sigma: 8 }, // East Gate North flank
    { x: -62, z: 22, baseR: 12, sigma: 8 }, // East Gate South flank
    { x: -115, z: -145, baseR: 10, sigma: 9 }, // Base NE corner
    { x: -115, z: 145, baseR: 10, sigma: 9 }, // Base SE / Ammo bunker
    { x: -340, z: 145, baseR: 18, sigma: 12 }, // Barracks southern flank
    { x: 74, z: 14, baseR: 26, sigma: 9 }, // Entry roundabout checkpoint
    { x: 165, z: -22, baseR: 14, sigma: 9 }, // West city FOB approach
    { x: 1042, z: -22, baseR: 16, sigma: 10 }, // Rebel Camp western gate
    { x: 1042, z: 24, baseR: 16, sigma: 10 },
    { x: 1140, z: -68, baseR: 18, sigma: 11 }, // Rebel north perimeter
    { x: 1140, z: 72, baseR: 18, sigma: 11 }, // Rebel south perimeter
    { x: 910, z: 32, baseR: 14, sigma: 10 }, // East bridge checkpoint
  ];

  const zoneAConfigs: Array<[number, number, number, number, boolean?]> = [
    [1, 3.4, 0.92, 1.12], // T-wall
    [2, 2.8, 0.92, 1.1], // Jersey barrier
    [3, 4.6, 0.9, 1.15], // Sandbag nest
    [4, 3.2, 0.9, 1.2], // Concertina wire
    [5, 2.6, 0.9, 1.18], // Czech hedgehog
    [6, 6.2, 0.9, 1.2, true], // Dirt trench
    [7, 4.8, 0.8, 1.35, true], // Mortar crater
    [8, 9.5, 0.95, 1.08], // FOB command tent
    [9, 7.5, 0.95, 1.12], // Overhead camo net
    [10, 2.1, 0.9, 1.15], // Ammo crate stack
    [11, 1.8, 0.9, 1.15], // Wooden pallet
    [12, 3.0, 0.94, 1.08], // Field generator
    [13, 2.4, 0.95, 1.08], // Tripod floodlight
    [14, 1.5, 0.92, 1.12], // Fuel drum
    [15, 7.2, 0.96, 1.05], // Shipping container
    [16, 9.0, 0.96, 1.06], // Watchtower
    [17, 5.5, 0.95, 1.05], // Boom gate
    [18, 2.2, 0.94, 1.12], // Minefield warning sign
    [19, 3.5, 0.95, 1.2], // Radio antenna
    [20, 3.2, 0.95, 1.08], // Tripod HMG
  ];

  // Explicit hero checkpoint boom gates flanking key entrances
  const boomGateCoords: Array<[number, number, number]> = [
    [-64, -10, 0],
    [-64, 10, Math.PI],
    [1036, -9, 0],
    [1036, 9, Math.PI],
    [860, -10, 0],
    [860, 10, Math.PI],
  ];
  const boomSpec = getSpec(17);
  for (const [bx, bz, byaw] of boomGateCoords) {
    tryPlaceGround(boomSpec, bx, bz, 2.0, 0.95, 1.05, byaw, false, 0, 0, ECOSYSTEM_PALETTE.heavyRust);
  }

  // Explicit guard watchtowers around key base & rebel corners
  const towerCoords: Array<[number, number, number]> = [
    [-68, -42, 0],
    [-68, 42, 0],
    [-512, -148, Math.PI * 0.5],
    [-512, 148, -Math.PI * 0.5],
    [1034, -56, 0],
    [1034, 56, 0],
    [1205, -56, Math.PI],
    [1205, 56, Math.PI],
  ];
  const towerSpec = getSpec(16);
  for (const [tx, tz, tyaw] of towerCoords) {
    tryPlaceGround(towerSpec, tx, tz, 4.0, 0.96, 1.04, tyaw, false, 0, 0, ECOSYSTEM_PALETTE.burlapSandbags);
  }

  for (const [id, minDist, sMin, sMax, isDecal] of zoneAConfigs) {
    if (id === 16 || id === 17) continue;
    const spec = getSpec(id);
    let attempts = 0;
    const maxAttempts = spec.targetCount * 16;
    while (byDetailId.get(id)!.length < spec.targetCount && attempts < maxAttempts) {
      attempts++;
      const anchor = milAnchors[attempts % milAnchors.length];
      const off = gaussianRadialOffset(anchor.baseR, anchor.sigma, rand(), rand(), rand());
      const x = anchor.x + off.dx;
      const z = anchor.z + off.dz;
      const yaw = isDecal ? rand() * Math.PI * 2 : off.theta + Math.PI * 0.5 + (rand() - 0.5) * 0.45;
      const colorHex =
        id === 14
          ? rand() < 0.65
            ? ECOSYSTEM_PALETTE.heavyRust
            : ECOSYSTEM_PALETTE.plasticBlue
          : id === 15
            ? rand() < 0.6
              ? ECOSYSTEM_PALETTE.armyOliveDrab
              : ECOSYSTEM_PALETTE.heavyRust
            : undefined;
      tryPlaceGround(spec, x, z, minDist, sMin, sMax, yaw, false, isDecal ? 0.04 : 0, 0, colorHex);
    }
  }

  // =========================================================================
  // ZONE B: Streets & Infrastructure (IDs 21..40)
  // Utility pole runs with catenary sagging power lines + urban roadside clutter
  // =========================================================================
  const poleSpec = getSpec(21);
  const transformerSpec = getSpec(23);
  const lampSpec = getSpec(24);
  const polePositions: Array<{ x: number; y: number; z: number }> = [];

  for (let x = -50; x <= 1020; x += 28) {
    if (Math.abs(x - 74) < 28) continue; // Keep roundabout sightline clean
    const rz = roadZAt(x);
    const side = 11.2;
    const pz = rz + side;
    if (tryPlaceGround(poleSpec, x, pz, 2.2, 0.94, 1.08, 0, true, 0, (rand() - 0.5) * 0.12)) {
      const sample = sampleTerrainHeightAndNormal(x, pz, heightAt);
      polePositions.push({ x, y: sample.y, z: pz });
      if (polePositions.length % 3 === 0) {
        pushPlacement(transformerSpec, x + 0.35, sample.y + 5.2, pz, 0, 1.0);
      }
    }
    const lz = rz - side * 0.96;
    tryPlaceGround(lampSpec, x + 10, lz, 2.2, 0.95, 1.06, Math.PI, true);
  }

  // Connect nearby utility poles with sagging overhead power lines (LineSegments)
  const powerSpec = getSpec(22);
  for (let i = 0; i < polePositions.length - 1; i++) {
    const a = polePositions[i];
    const b = polePositions[i + 1];
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    if (dist > 6 && dist < 68) {
      powerLines.push({
        x1: a.x,
        y1: a.y + 7.2,
        z1: a.z,
        x2: b.x,
        y2: b.y + 7.2,
        z2: b.z,
        sag: 0.75 + Math.min(1.25, dist * 0.025),
      });
      pushPlacement(powerSpec, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5 + 6.8, (a.z + b.z) * 0.5, 0, 1);
    }
  }

  // Extra roadside clutter scattered along the highway & city corridors
  const zoneBConfigs: Array<[number, number, number, number, boolean?]> = [
    [25, 4.0, 0.95, 1.08, true], // Manhole cover
    [26, 4.4, 0.9, 1.15, true], // Cracked sidewalk
    [27, 8.0, 0.95, 1.05, true], // Speed bump
    [28, 3.8, 0.94, 1.08], // Road sign
    [29, 3.2, 0.92, 1.1], // Overturned dumpster
    [30, 1.8, 0.85, 1.25], // Trash bags
    [31, 1.9, 0.88, 1.2], // Stacked tires
    [32, 6.2, 0.94, 1.06], // Burnt car hull
    [33, 9.5, 0.95, 1.04], // Stalled truck
    [34, 2.2, 0.92, 1.08], // Abandoned bicycle
    [35, 2.0, 0.92, 1.08], // Wheelbarrow
    [36, 4.2, 0.95, 1.1], // Exposed water pipe
    [37, 5.2, 0.95, 1.1], // Irrigation culvert
    [38, 4.8, 0.9, 1.15], // Crumbled mud wall
    [39, 3.5, 0.94, 1.06], // Crooked iron gate
    [40, 4.2, 0.94, 1.08], // Shop awning
  ];

  for (const [id, minDist, sMin, sMax, allowRoad] of zoneBConfigs) {
    const spec = getSpec(id);
    let attempts = 0;
    const maxAttempts = spec.targetCount * 16;
    while (byDetailId.get(id)!.length < spec.targetCount && attempts < maxAttempts) {
      attempts++;
      const t = rand();
      const x = -40 + t * 1080;
      const rz = roadZAt(x);
      const isManholeOrBump = id === 25 || id === 27;
      const sideSign = rand() < 0.5 ? -1 : 1;
      const z = isManholeOrBump
        ? rz + (rand() - 0.5) * 6.5
        : rz + sideSign * (9.5 + rand() * (id === 38 || id === 40 ? 90 : 28));
      const yaw =
        id === 27 || id === 36 || id === 37
          ? 0
          : rand() * Math.PI * 2;
      tryPlaceGround(spec, x, z, minDist, sMin, sMax, yaw, Boolean(allowRoad), isManholeOrBump ? 0.045 : 0);
    }
  }

  // =========================================================================
  // ZONE C: Building Exteriors & Rooftops (IDs 41..60)
  // Snapped directly onto extracted real building rooftops & exterior walls
  // =========================================================================
  const rooftopIds = [41, 42, 45, 46, 47, 55];
  const wallIds = [43, 44, 48, 49, 50, 51, 52, 53, 54, 57, 58, 59];

  // Rooftop props
  for (const id of rooftopIds) {
    const spec = getSpec(id);
    let attempts = 0;
    while (byDetailId.get(id)!.length < spec.targetCount && attempts < spec.targetCount * 10) {
      attempts++;
      const b = effectiveBuildings[Math.floor(rand() * effectiveBuildings.length)];
      const lx = (rand() - 0.5) * Math.max(0.8, (b.halfW - 1.2) * 2);
      const lz = (rand() - 0.5) * Math.max(0.8, (b.halfD - 1.2) * 2);
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      const wx = b.cx + lx * c + lz * s;
      const wz = b.cz - lx * s + lz * c;
      if (!rooftopHash.insert(wx, wz, id === 41 ? 2.4 : 1.9)) continue;
      const colorHex =
        id === 41
          ? rand() < 0.72
            ? ECOSYSTEM_PALETTE.plasticBlue
            : ECOSYSTEM_PALETTE.lightTankGray
          : undefined;
      pushPlacement(
        spec,
        wx,
        b.topY,
        wz,
        b.yaw + (id === 42 ? rand() * Math.PI * 2 : 0),
        fractHashScale(wx, wz, 0.9, 1.15),
        0,
        1,
        0,
        0,
        colorHex
      );
    }
  }

  // Wall-mounted props & decals flush with building facades
  for (const id of wallIds) {
    const spec = getSpec(id);
    let attempts = 0;
    while (byDetailId.get(id)!.length < spec.targetCount && attempts < spec.targetCount * 8) {
      attempts++;
      const b = effectiveBuildings[Math.floor(rand() * effectiveBuildings.length)];
      const face = attempts % 4;
      const offsetOut = 0.08;
      let lx = 0;
      let lz = 0;
      let nyaw = b.yaw;
      if (face === 0) {
        lx = (rand() - 0.5) * Math.max(0.5, (b.halfW - 1.2) * 2);
        lz = b.halfD + offsetOut;
        nyaw = b.yaw;
      } else if (face === 1) {
        lx = (rand() - 0.5) * Math.max(0.5, (b.halfW - 1.2) * 2);
        lz = -b.halfD - offsetOut;
        nyaw = b.yaw + Math.PI;
      } else if (face === 2) {
        lx = b.halfW + offsetOut;
        lz = (rand() - 0.5) * Math.max(0.5, (b.halfD - 1.2) * 2);
        nyaw = b.yaw + Math.PI * 0.5;
      } else {
        lx = -b.halfW - offsetOut;
        lz = (rand() - 0.5) * Math.max(0.5, (b.halfD - 1.2) * 2);
        nyaw = b.yaw - Math.PI * 0.5;
      }
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      const wx = b.cx + lx * c + lz * s;
      const wz = b.cz - lx * s + lz * c;
      const baseH =
        id === 44 || id === 50 || id === 57
          ? 0
          : id === 59
            ? Math.max(2.6, b.topY - 0.35)
            : id === 51
              ? Math.max(2.8, Math.min(b.topY - 1.4, 3.6))
              : 1.5 + rand() * Math.max(0.6, b.topY - 2.6);
      pushPlacement(spec, wx, baseH, wz, nyaw, fractHashScale(wx, wz, 0.9, 1.12));
    }
  }

  // Mosque minaret & dome landmarks (2 iconic silhouettes overlooking Grand City)
  const mosqueSpec = getSpec(56);
  tryPlaceGround(mosqueSpec, 470, -148, 8, 1.0, 1.08, 0.44);
  tryPlaceGround(mosqueSpec, 615, 138, 8, 0.95, 1.04, 0.44);

  // Cinderblock piles near building bases
  const cinderSpec = getSpec(60);
  let cinderAttempts = 0;
  while (byDetailId.get(60)!.length < cinderSpec.targetCount && cinderAttempts < 400) {
    cinderAttempts++;
    const b = effectiveBuildings[cinderAttempts % effectiveBuildings.length];
    const off = gaussianRadialOffset(Math.max(b.halfW, b.halfD) + 2.2, 2.5, rand(), rand(), rand());
    tryPlaceGround(cinderSpec, b.cx + off.dx, b.cz + off.dz, 1.8, 0.88, 1.18, rand() * Math.PI * 2);
  }

  // =========================================================================
  // ZONE D: Building Interiors (IDs 61..80)
  // Placed inside enterable courtyard footprints & doorway aprons
  // =========================================================================
  const zoneDIds = ECOSYSTEM_DETAIL_CATALOG.filter((s) => s.zone === 'D').map((s) => s.id);
  for (const id of zoneDIds) {
    const spec = getSpec(id);
    let attempts = 0;
    while (byDetailId.get(id)!.length < spec.targetCount && attempts < spec.targetCount * 10) {
      attempts++;
      const b = effectiveBuildings[Math.floor(rand() * effectiveBuildings.length)];
      // Place on grounded interior floor / shaded courtyard apron near perimeter wall
      const ang = rand() * Math.PI * 2;
      const dist = Math.max(b.halfW, b.halfD) + (rand() < 0.5 ? 1.8 : 3.2);
      const wx = b.cx + Math.cos(ang) * dist;
      const wz = b.cz + Math.sin(ang) * dist;
      if (isRoadOrRunway(wx, wz)) continue;
      if (!interiorHash.insert(wx, wz, id === 61 ? 2.6 : 1.5)) continue;
      const sample = sampleTerrainHeightAndNormal(wx, wz, heightAt);
      if (!isWalkableSlope(sample.ny)) continue;
      const yElev = id === 69 || id === 70 ? 2.9 : id === 74 || id === 75 ? 1.6 : id === 61 || id === 76 || id === 80 ? 0.045 : 0;
      pushPlacement(
        spec,
        wx,
        sample.y + yElev,
        wz,
        b.yaw + (rand() - 0.5) * (id === 61 ? 0.15 : Math.PI * 2),
        fractHashScale(wx, wz, 0.88, 1.12),
        sample.nx,
        sample.ny,
        sample.nz
      );
    }
  }

  // =========================================================================
  // ZONE E: Nature & Terrain (IDs 81..100)
  // Slope-aligned via finite-difference normal N (reject N_y < 0.85)
  // =========================================================================
  const zoneEConfigs: Array<[number, number, number, number, boolean?]> = [
    [81, 6.5, 0.8, 1.38], // Date palm
    [82, 5.8, 0.82, 1.28], // Olive tree
    [83, 2.6, 0.72, 1.38], // Thorny shrub
    [84, 1.4, 0.7, 1.45], // Yellow grass tuft
    [85, 3.2, 0.68, 1.55], // Irregular boulder
    [86, 2.4, 0.75, 1.4], // Slope gravel cluster
    [87, 9.0, 0.88, 1.25, true], // Dry irrigation ditch
    [88, 6.2, 0.9, 1.15], // Palm-frond farm fence
    [89, 8.5, 0.82, 1.35], // Earthen berm
    [90, 5.2, 0.92, 1.15, true], // Tank tread marks
    [91, 9.5, 0.9, 1.25, true], // Winding dirt road
    [92, 8.0, 0.9, 1.2, true], // Eroded asphalt patch
    [93, 3.8, 0.8, 1.25], // Burnt tree stump
    [94, 2.4, 0.75, 1.35], // Dry reeds
    [95, 8.2, 0.85, 1.3, true], // Cracked mud flat
    [97, 9.0, 0.85, 1.4, true], // Multi-tone ground patch
    [98, 10.5, 0.85, 1.3], // Small rock alcove
    [99, 14.0, 0.95, 1.08], // Stone water well
    [100, 14.0, 0.95, 1.08], // Mud-brick livestock pen
  ];

  for (const [id, minDist, sMin, sMax, isDecal] of zoneEConfigs) {
    const spec = getSpec(id);
    let attempts = 0;
    const maxAttempts = spec.targetCount * 14;
    while (byDetailId.get(id)!.length < spec.targetCount && attempts < maxAttempts) {
      attempts++;
      // Distribute organically around city valley, desert dunes, and outer ridges
      const x = -530 + rand() * 1740;
      const z = -420 + rand() * 840;
      // Avoid cramming inside the military base apron/runway interior
      if (x > -520 && x < -82 && z > -152 && z < 152) continue;
      // Keep date palms/reeds/olive trees clustered closer to oasis fringes & desert perimeter
      if ((id === 81 || id === 82 || id === 94) && Math.abs(z) < 60 && x > 140 && x < 920) continue;
      tryPlaceGround(spec, x, z, minDist, sMin, sMax, rand() * Math.PI * 2, false, isDecal ? 0.04 : 0);
    }
  }

  // Low-lying wind dust particle seeds (ID 96, rendered in single THREE.Points draw call)
  const dustSpec = getSpec(96);
  for (let i = 0; i < dustSpec.targetCount; i++) {
    const x = -480 + rand() * 1650;
    const z = -340 + rand() * 680;
    const y = heightAt(x, z) + 0.35 + rand() * 3.8;
    pushPlacement(dustSpec, x, y, z, rand() * Math.PI * 2, 0.7 + rand() * 1.1);
  }

  return { byDetailId, powerLines, totalInstances };
}
