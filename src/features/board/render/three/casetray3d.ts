// The inside of the 3D cases (case3d.ts), as a case looks with nothing in it (docs/render/case.md "The empty case"). The tray: a sheet with real holes
// in it (the CPU cut-out, punched vents and lacing slots) over a thin back panel, a stamped panel under the board with its standoff marks, stiffening
// beads, tie-down bridges, Velcro straps, and rubber cable holes where the leads come through. The frame: riveted flanges round the tray, a rolled lip
// round the side opening with rubber bumpers and the receivers of the door's hooks, and the door's own hem and hooks. All at real scale, by kind.
// The parts are in `casetray/`.
export { rivetM, screwM, strapTone } from './casetray/common';
export { traySheet } from './casetray/sheet';
export { trayDetail } from './casetray/detail';
export { isPanelId, leadHole, PANEL_IDS, panelId } from './casetray/leadLooks';
export { panelRigs } from './casetray/rigs';
export { leadCoil } from './casetray/coil';
export { doorInner, frameDetail } from './casetray/frame';
