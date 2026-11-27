// The size of the scene, for the report of `tools/bench3d.mjs`.

/**
 * @typedef {import('three').Object3D & { isMesh?: boolean; isInstancedMesh?: boolean; count?: number;
 *   geometry?: import('three').BufferGeometry; material?: unknown }} Node
 */

/** In the page: the counts of what the scene holds and shows, and what the driver holds. Null: no 3D world. */
export function sceneSize() {
  const { board } = globalThis.__b3;
  if (!board.three) {
    return null;
  }
  const counts = { objects: 0, meshes: 0, instances: 0, shown: 0, casters: 0, tris: 0 };
  const mats = new Set();
  const walk = (/** @type {Node} */ node, /** @type {boolean} */ seen) => {
    counts.objects += 1;
    const on = seen && node.visible;
    const { geometry } = node;
    if (node.isMesh === true && geometry) {
      counts.meshes += 1;
      const n = node.count ?? 1;
      const points = geometry.index ? geometry.index.count : (geometry.attributes['position']?.count ?? 0);
      if (node.isInstancedMesh === true) {
        counts.instances += n;
      }
      if (on) {
        counts.shown += 1;
        counts.tris += (points / 3) * n;
        counts.casters += node.castShadow ? 1 : 0;
      }
      for (const m of [node.material].flat()) {
        mats.add(m);
      }
    }
    for (const child of node.children) {
      walk(child, on);
    }
  };
  walk(board.scene, true);
  const { memory, programs } = board.renderer.info;
  return {
    ...counts,
    tris: Math.round(counts.tris),
    materials: mats.size,
    geometries: memory.geometries,
    textures: memory.textures,
    programs: programs?.length ?? 0,
  };
}
