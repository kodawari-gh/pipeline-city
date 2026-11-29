// What each kind of case wears (case3d.ts).
import type * as casedecorTypes from '@/features/room/render/shell/casedecor';
import type * as ctxTypes from './ctx';
import { gamerDress } from './gamer';
import type * as lowerTypes from './lower';
import { oemFront } from './oemFront';
import { oemSide } from './oemSide';
import { matteDress, showDress } from './plain';

export const DRESS: Record<casedecorTypes.CaseKind, (c: ctxTypes.CaseCtx, lower: lowerTypes.LowerPanel) => void> = {
  oem: (c, lower) => {
    oemSide(c, lower);
    oemFront(c);
  },
  matte: matteDress,
  gamer: gamerDress,
  show: showDress,
};
