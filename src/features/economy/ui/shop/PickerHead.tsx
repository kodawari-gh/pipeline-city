import type { JSX } from 'preact';
import { selected } from '@/app/hover';
import { Icon } from '@/core/ui/kit/Icons';
import { openShopAt } from '@/core/ui/state';
import type * as picker from './picker';
import { PartArt } from './PartArt';
import { hasModel } from './shopdata';

/** The kinds whose card shows the part's picture. */
const ART_KINDS: ReadonlySet<picker.PickerModel['kind']> = new Set([
  'cpu',
  'ram',
  'psu',
  'cooler',
  'fan',
  'radiator',
  'display',
  'board',
  'vrm-sink',
  'ram-sink',
] as const);

const close = (): void => {
  selected.value = null;
};

/** The card's top: the close button, then the picture, the title, its tag and the 3D view of the part `artId`. */
export function PickerHead({ m, artId }: { m: picker.PickerModel; artId: string | null }): JSX.Element {
  const art = artId === '' ? null : artId;
  return (
    <>
      <button type="button" class="close" aria-label="Close" title="Close (Esc)" onClick={close}>
        <Icon name="close" size={11} />
      </button>
      <header class="phead">
        {art !== null && ART_KINDS.has(m.kind) && (
          <div class="part">
            <PartArt id={art} size={104} />
          </div>
        )}
        <div class="ptext">
          <div class="ptitle" title={m.nerd === '' ? m.plain : `${m.plain} ${m.nerd}`}>
            {m.title}
            {m.tag !== undefined && m.tag !== '' && (
              <>
                {' '}
                <span class="chip idle" title="The client is online now, so this key expires without a penalty.">
                  {m.tag}
                </span>
              </>
            )}
          </div>
          {art !== null && hasModel(m.kind) && (
            <button
              type="button"
              class="sc-3d"
              title="Look at it in 3D in the shop"
              onClick={() => {
                openShopAt(art);
              }}
            >
              <Icon name="box" size={12} /> 3D view
            </button>
          )}
        </div>
      </header>
    </>
  );
}
