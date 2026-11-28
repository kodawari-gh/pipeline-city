// The working details of the 3D cases (case3d.ts): what a real case has round its box, by kind. The rear wall with its openings (the expansion
// slot row behind its retention bar and thumbscrews, the exhaust fan behind a honeycomb grille, or the Mini's punched grille), the board's I/O
// shield with its ports where the plugs go in, the front's intake (mesh or hex over the front fans, the Micro's side gaps, the Mini's grille),
// the top controls (the power button and the status lights of each kind, the front ports). The inside of the case is casetray3d.ts. Airflow reads
// from outside: in at the front and under the PSU, out at the rear fan and the top. The parts are in `casedetail/`.

export { JACK, kindTone, USB_TONGUE, type Frame } from './casedetail/common';
export { rearFanScrews, rearWall, SLOT_BLANK } from './casedetail/rear';
export { bayFrame, fanMountPlates, GROMMETS, hinges } from './casedetail/inner';
export { frontWall } from './casedetail/front';
export { psuFilter, psuIntake } from './casedetail/floor';
export { ioShield } from './casedetail/shield';
export { controls } from './casedetail/controls';
export { type Controls } from './casedetail/controlPanel';
