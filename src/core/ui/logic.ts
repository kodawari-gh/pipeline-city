// Pure UI logic: formatting, stats helpers, hint triggers, device descriptions, HUD status text. No DOM, no signals.

// The parts live by topic in logic*.ts; this module re-exports them.

export { fmtClock, fmtMoney, fmtNum, fmtTicks, KIND_LABEL } from './logicFormat';
export type { Level } from './logicFormat';
export { cacheHitRate, clockWarning, cpiIpc, powerLevel, stallsByCause, tempLevel, totalStalls } from './logicStats';
export { fillToasts, HINTS, newHints, triggeredHints } from './logicHints';
export type { Hint } from './logicHints';
export { cpuFeatures, describeSpec } from './logicSpecDesc';
export { VRM_IDS } from './logicBoardDesc';
export { describeId } from './logicDescribe';
export { billChip, fmtAgo, friendlyError, isOsActivity, saveSummary, statusChip } from './logicStatus';
export type { ChipLevel } from './logicStatus';
export { fitFilterFor, fitsFilter, inventoryGroups, stackItems } from './logicInventory';
export type { Stack } from './logicInventory';
