// The feature code that the UI logic reads (logic.ts): the device specs and the network descriptions, in one place.

// oxlint-disable-next-line oxc/no-barrel-file -- the one door to the specs for the UI logic: every importer loads them anyway, and direct imports add core imports of feature code
export * as specs from '../../features/board/sim/specs';
export { BANDWIDTH_NERD, describeNet } from '../../features/network/ui/netdesc';
export { INERT_REGIONS } from '../../app/hover';
