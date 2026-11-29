import type { JSX } from 'preact';
import { useEffect } from 'preact/hooks';
import type { Icon } from '@/core/ui/kit/Icons';
import { BUILD_PRESETS } from '@/features/board/sim/buildspecs';
import type * as buildspecs from '@/features/board/sim/buildspecs';
import { presetKey } from '@/features/board/sim/buildpreset';
import { pips, presetBits } from './buildhud';
import { buildStillUrl, loadBuildStills } from './buildstills';
import { SaveSlot, SavedBuilds, Thumb } from './BuildStartSaved';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;
type IconKey = Parameters<typeof Icon>[0]['name'];

/**
 * One way to start: from nothing up to everything. `lit` is how many of the five pips it lights. `pic`: the key of its baked picture (`PICTURE_KEYS`);
 * Empty has none (it puts nothing on the stage): its row has a dashed frame of the same size.
 */
interface Start {
  key: string;
  pic?: string;
  icon: IconKey;
  name: string;
  note: string;
  lit: number;
  title: string;
  said: string;
  run: (s: Stage) => Promise<unknown>;
}

const PRESET_ICON: Record<string, IconKey> = { Budget: 'dollar', Gaming: 'card', Workstation: 'cpu' };

const STARTS: readonly Start[] = [
  {
    key: 'empty',
    icon: 'box',
    name: 'Empty',
    note: 'Nothing on the stage',
    lit: 0,
    title: 'Clear the stage: bring a case in from the shelf, then the board, then the parts',
    said: 'Cleared the stage. Pick a case from the shelf.',
    run: async (s) => {
      await s.clear();
    },
  },
  ...BUILD_PRESETS.map((p): Start => ({
    key: p.name,
    pic: presetKey(p),
    icon: PRESET_ICON[p.name] ?? 'layers',
    name: p.name,
    note: presetBits(p).join(' · '),
    lit: pips(p.level * 10, 10),
    title: `Build a ${p.name.toLowerCase()} machine: ${presetBits(p).join(', ')}`,
    said: `Built the ${p.name} machine`,
    run: async (s) => {
      await s.buildPreset(p);
    },
  })),
  {
    key: 'full',
    pic: 'full',
    icon: 'star',
    name: 'Full rig',
    note: 'Every part the case holds',
    lit: 5,
    title: 'Fit every part',
    said: 'Fitted every part',
    run: async (s) => {
      await s.reset();
    },
  },
];

/** Five pips: how high up the tiers a starting point reaches (none for an empty case). */
function Pips({ lit, label }: { lit: number; label: string }) {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- the pips are drawn by styles, there is no image file
    <span class="bld-pips" role="img" aria-label={label}>
      {Array.from({ length: 5 }, (_, i) => (
        <i key={i} class={i < lit ? 'on' : ''} />
      ))}
    </span>
  );
}

/** One ready-made machine's row. */
function StartRow({ start: s, off, onClick }: { start: Start; off: boolean; onClick: () => void }) {
  return (
    <button type="button" class="bld-srow" disabled={off} title={s.title} onClick={onClick}>
      <Thumb
        src={s.pic === undefined ? null : buildStillUrl(s.pic)}
        icon={s.icon}
        size={s.pic === undefined ? 18 : 14}
        frame={s.pic === undefined}
      />
      <span class="bld-smain">
        <span class="bld-sline">
          <b>{s.name}</b>
          <Pips
            lit={s.lit}
            label={s.lit ? `Parts ${Math.round((s.lit / 5) * 100)}% of the way up the tiers` : 'No parts'}
          />
        </span>
        <em>{s.note}</em>
      </span>
    </button>
  );
}

interface StartProps {
  stage: Stage | null;
  saved: buildspecs.SavedBuild[];
  setSaved: (s: buildspecs.SavedBuild[]) => void;
  /** Busy or no stage yet: nothing here answers. */
  off: boolean;
  /** Is anything fitted (an empty machine has nothing to save). */
  hasParts: boolean;
  /** The machine was replaced: what was done, in a few words. */
  done: (line: string) => void;
}

/** Run a start (it may take a while), then say it is done. */
async function runThenSay(run: () => unknown, say: () => void): Promise<void> {
  await run();
  say();
}

/**
 * The ways to start, in the right panel: Empty, the ready-made machines (`BUILD_PRESETS`) and the full rig as one list that rises from nothing to
 * everything, then the builds the player saved, then Save. Each one replaces the machine (Undo puts it back, `BuildStage.undo`), so `done` says what
 * was done and the panel folds this away.
 */
export function BuildStart({ stage, saved, setSaved, off, hasParts, done }: StartProps): JSX.Element {
  useEffect(() => {
    loadBuildStills();
  }, []);

  const go = (line: string, run: () => unknown): void => {
    void runThenSay(run, () => {
      done(line);
    });
  };

  return (
    <section class="bld-start" aria-label="Start from">
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a fieldset brings its own box styles */}
      <div class="bld-starts" role="group" aria-label="Ready-made machines">
        {STARTS.map((s) => (
          <StartRow
            key={s.key}
            start={s}
            off={off}
            onClick={() => {
              go(s.said, async () => {
                if (stage) {
                  await s.run(stage);
                }
              });
            }}
          />
        ))}
      </div>
      <SavedBuilds stage={stage} saved={saved} setSaved={setSaved} off={off} go={go} />
      <SaveSlot stage={stage} saved={saved} setSaved={setSaved} off={off} hasParts={hasParts} />
    </section>
  );
}
