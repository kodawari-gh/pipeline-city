// The player's own builds in the "Start from" list (`BuildStart`): their rows, and the way to save the machine.
import type { JSX, RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon } from '@/core/ui/kit/Icons';
import { specSheet } from '@/features/board/sim/buildspecs';
import type * as buildspecs from '@/features/board/sim/buildspecs';
import { freeName, plural } from './buildhud';
import { deleteBuild, saveBuild } from './savedbuilds';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;
type IconKey = Parameters<typeof Icon>[0]['name'];

const money = (n: number): string => `$${n.toLocaleString('en-US')}`;

/** The size of the picture kept with a saved build (the 4:3 of a thumbnail, as the baked ones). */
const THUMB = { w: 320, h: 240 };

/**
 * A row's picture: the machine as a thumbnail (a baked one, or the one kept with a saved build), else the row's icon (the pictures load, or there is none).
 * `frame`: no picture is coming (Empty): a dashed frame of the picture's size holds the icon, so the rows keep their height.
 */
export function Thumb({
  src,
  icon,
  size = 14,
  frame = false,
}: {
  src: string | null | undefined;
  icon: IconKey;
  size?: number;
  frame?: boolean;
}): JSX.Element {
  const empty = frame ? 'pic vacant' : '';
  const pic = src !== null && src !== undefined && src !== '';
  return (
    <span class={`bld-sico ${pic ? 'pic' : empty}`}>
      {pic ? (
        <img src={src} alt="" width={THUMB.w} height={THUMB.h} decoding="async" draggable={false} />
      ) : (
        <Icon name={icon} size={size} />
      )}
    </span>
  );
}

interface Saved {
  stage: Stage | null;
  saved: buildspecs.SavedBuild[];
  setSaved: (s: buildspecs.SavedBuild[]) => void;
  /** Busy or no stage yet: nothing here answers. */
  off: boolean;
}

interface RowProps {
  build: buildspecs.SavedBuild;
  off: boolean;
  /** The delete waits for a second press. */
  askDelete: boolean;
  onLoad: () => void;
  onDelete: () => void;
  onBlur: () => void;
}

function SavedRow({ build: b, off, askDelete, onLoad, onDelete, onBlur }: RowProps): JSX.Element {
  const sheet = specSheet({
    boardTier: b.layout.boardTier,
    caseTier: b.layout.caseTier,
    specs: b.layout.parts.map((p) => p.spec),
  });
  return (
    <div class="bld-svrow">
      <button type="button" class="bld-srow" disabled={off} title={`Build ${b.name} again`} onClick={onLoad}>
        <Thumb src={b.thumb} icon="save" size={13} />
        <span class="bld-smain">
          <b>{b.name}</b>
          <em>
            {plural(sheet.parts, 'part')} · {money(sheet.budget)}
          </em>
        </span>
      </button>
      <button
        type="button"
        class={`bld-del ${askDelete ? 'sure' : ''}`}
        aria-label={`Delete ${b.name}`}
        title={askDelete ? 'Press again to delete it' : 'Delete this saved build'}
        onBlur={onBlur}
        onClick={onDelete}
      >
        {askDelete ? 'Delete?' : <Icon name="close" size={10} />}
      </button>
    </div>
  );
}

/** The builds the player saved. `go`: replace the machine, then say what was done. */
export function SavedBuilds({
  stage,
  saved,
  setSaved,
  off,
  go,
}: Saved & { go: (line: string, run: () => unknown) => void }): JSX.Element | null {
  // the saved build whose delete waits for a second press
  const [sure, setSure] = useState<string | null>(null);
  if (saved.length === 0) {
    return null;
  }
  const remove = (name: string) => {
    if (sure !== name) {
      setSure(name);
      return;
    }
    setSaved(deleteBuild(name));
    setSure(null);
  };
  return (
    <>
      <span class="bld-sub">Your builds</span>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a group of rows, not a form's fieldset */}
      <div class="bld-starts" role="group" aria-label="Saved builds">
        {saved.map((b) => (
          <SavedRow
            key={b.name}
            build={b}
            off={off}
            askDelete={sure === b.name}
            onLoad={() => {
              go(`Loaded ${b.name}`, async () => stage?.loadLayout(b.layout, b.name));
            }}
            onDelete={() => {
              remove(b.name);
            }}
            onBlur={() => {
              setSure(null);
            }}
          />
        ))}
      </div>
    </>
  );
}

interface FormProps {
  input: RefObject<HTMLInputElement | null>;
  naming: string;
  setNaming: (name: string | null) => void;
  /** A build has the typed name. */
  taken: boolean;
  onSubmit: (e: Event) => void;
}

function SaveForm({ input, naming, setNaming, taken, onSubmit }: FormProps): JSX.Element {
  return (
    <form class="bld-saveform" onSubmit={onSubmit}>
      <input
        ref={input}
        value={naming}
        maxLength={28}
        aria-label="Name of the build"
        placeholder="Name this build"
        onInput={(e) => {
          setNaming(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            setNaming(null);
          }
        }}
      />
      <button
        type="submit"
        disabled={!naming.trim()}
        title={taken ? 'A build has this name: it is replaced' : 'Keep this machine under this name'}
      >
        {taken ? 'Replace' : 'Save'}
      </button>
      <button
        type="button"
        aria-label="Cancel"
        title="Cancel"
        onClick={() => {
          setNaming(null);
        }}
      >
        <Icon name="close" size={10} />
      </button>
    </form>
  );
}

/** The machine's picture, or none when the capture fails. */
async function picture(stage: Stage): Promise<string | null> {
  try {
    return await stage.capture(THUMB.w, THUMB.h, { type: 'image/webp', quality: 0.8 });
  } catch {
    return null;
  }
}

/** Keeps the machine as it stands now under `name`, with a picture of it: a save without one still keeps the build. */
async function keepBuild(stage: Stage, name: string, done: (saved: buildspecs.SavedBuild[]) => void): Promise<void> {
  const { layout } = stage;
  const thumb = await picture(stage);
  done(saveBuild(name, layout, thumb));
}

/** "Save this machine…", then the form that names it. `hasParts`: an empty machine has nothing to save. */
export function SaveSlot({ stage, saved, setSaved, off, hasParts }: Saved & { hasParts: boolean }): JSX.Element {
  // the name being typed for a new saved build (null: not saving)
  const [naming, setNaming] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const saving = naming !== null;
  useEffect(() => {
    if (saving) {
      input.current?.focus();
      input.current?.select();
    }
  }, [saving]);
  const name = (naming ?? '').trim();
  const submit = (e: Event) => {
    e.preventDefault();
    if (!name || !stage) {
      return;
    }
    void keepBuild(stage, name, (next) => {
      setSaved(next);
      setNaming(null);
    });
  };
  if (saving) {
    const taken = saved.some((b) => b.name === name);
    return <SaveForm input={input} naming={naming} setNaming={setNaming} taken={taken} onSubmit={submit} />;
  }
  return (
    <button
      type="button"
      class="bld-save"
      disabled={off || !hasParts}
      title={hasParts ? 'Keep this machine under a name' : 'Fit some parts first'}
      onClick={() => {
        setNaming(freeName(saved.map((b) => b.name)));
      }}
    >
      <Icon name="save" size={12} />
      Save this machine…
    </button>
  );
}
