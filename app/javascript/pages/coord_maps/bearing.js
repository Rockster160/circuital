import Map from "pages/coord_maps/map";

// Which way a bearing points, and how that lands on the screen.
//
// Bearings are measured the way the game writes them: from south, turning
// towards west. 0 is south, 90 west, ±180 north, -90 east. Anything that
// faces a direction - where you are, an entity wandering about - reads one
// the same way, so it is worked out in one place.

export function heading(yaw) {
  if (yaw === null || yaw === undefined) {
    return null;
  }
  const radians = (yaw * Math.PI) / 180;
  // Rounded so a right angle comes out as a clean 1 or 0 rather than a speck
  // of float dust, which would read as "facing very slightly east"
  const clean = (value) => Math.round(value * 1e10) / 1e10 + 0;

  return { x: clean(-Math.sin(radians)), y: 0, z: clean(Math.cos(radians)) };
}

// Flattened into the plane on screen
export function planeFacing(yaw) {
  const map = Map.instance;
  const facing = heading(yaw);
  if (!facing) {
    return null;
  }

  const dh = facing[map.horizontalAxis] || 0;
  const dv = (facing[map.verticalAxis] || 0) * map.verticalSign;

  // Looking straight along the axis you are looking down: nothing to point
  return dh === 0 && dv === 0 ? null : [dh, dv];
}

// The angle to turn a marker by, before the view itself is turned
export function flatAngle(yaw) {
  const facing = planeFacing(yaw);

  return facing ? Math.atan2(facing[1], facing[0]) : null;
}
