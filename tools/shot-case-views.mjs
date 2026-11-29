// What `tools/shot-case.mjs` prints about the camera: the view it asked for, the view before and after, and whether it got there.

/** @typedef {import('@/core/render/three/camera').OrbitView} View */
/** @typedef {{ goal: View, view: View }} Views */

/**
 * @param {{ x: number, y: number, z: number }} a
 * @param {{ x: number, y: number, z: number }} b
 */
function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Prints the asked view and the camera before and after. Exit code 4: the camera did not reach the close-up.
 * @param {View} asked
 * @param {Views} before
 * @param {Views} after
 */
export function checkViews(asked, before, after) {
  const moved = distance(before.view, after.view);
  const atAsked =
    distance(after.view, asked) < Math.max(1, asked.height * 0.01) &&
    Math.abs(after.view.height - asked.height) < asked.height * 0.01;
  const { x, y, z, height, yaw, pitch } = asked;
  console.log('asked (view):', JSON.stringify({ x, y, z, height, yaw, pitch }));
  console.log('before goal:', JSON.stringify(before.goal));
  console.log('before view:', JSON.stringify(before.view));
  console.log(`after goal:  ${JSON.stringify(after.goal)}`);
  console.log(`after view:  ${JSON.stringify(after.view)}`);
  console.log(
    `camera moved ${moved.toFixed(0)} units from the overview; the view is the asked one: ${atAsked ? 'yes' : 'NO'}`,
  );
  if (!atAsked || moved < 1) {
    console.log('The camera did not reach the close-up: the picture is not the part. Check the printed views.');
    process.exitCode = 4;
  }
}
