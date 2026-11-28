import { autosaveAt, startSim } from '@/app/store';
import { savedBuilds } from '@/features/board/ui/savedbuilds';
import { galleryGroups } from '@/features/economy/ui/shop/shopdata';
import { saveSummary } from '../logic';
import { openNewGame } from './newGameState';
import { buildOpen, galleryOpen } from '../state';

// The rows of the Main menu's spine (MainMenu.tsx draws them).

export interface SpineRow {
  key: string;
  label: string;
  meta?: string;
  hero?: boolean;
  disabled?: boolean;
  run: () => void;
}

/** SPEC §5.1 meta of Build my PC: "no saved builds", "1 saved build" or "3 saved builds". */
const buildsText = (n: number) => (n === 0 ? 'no saved builds' : `${n} saved build${n === 1 ? '' : 's'}`);

/** SPEC §5.1 meta of Gallery: the live count of parts in the Gallery list ("75 parts"). The list does not change while the page runs, so it is counted once. */
let galleryCount: number | null = null;
const partsText = () => {
  galleryCount ??= galleryGroups().reduce((n, g) => n + g.items.length, 0);
  return `${galleryCount} part${galleryCount === 1 ? '' : 's'}`;
};

type Offer = NonNullable<Parameters<typeof startSim>[0]>;

/** Continue, the hero row of a menu with a save. */
function continueRow(offer: Offer): SpineRow {
  return {
    key: 'continue',
    label: 'Continue',
    meta: saveSummary(offer, autosaveAt.value, Date.now()),
    hero: true,
    run: () => {
      startSim(offer);
    },
  };
}

/** The spine's rows. Tags follow the stage order; the utility line takes the stage after the last row. */
export function menuRows(offer: Offer | null, ready: boolean): SpineRow[] {
  const rows: SpineRow[] = offer ? [continueRow(offer)] : [];
  rows.push(
    {
      key: 'new',
      label: 'New game',
      meta: offer ? 'Campaign · sandbox' : 'Campaign or sandbox',
      hero: !offer,
      run: () => {
        openNewGame();
      },
    },
    {
      key: 'build',
      label: 'Build my PC',
      meta: ready ? buildsText(savedBuilds().length) : 'after loading',
      disabled: !ready,
      run: () => {
        buildOpen.value = true;
      },
    },
    {
      key: 'gallery',
      label: 'Gallery',
      meta: ready ? partsText() : 'after loading',
      disabled: !ready,
      run: () => {
        galleryOpen.value = true;
      },
    },
  );
  return rows;
}
