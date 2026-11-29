import type { JSX, RefObject } from 'preact';
import { Icon } from '@/core/ui/kit/Icons';
import type * as picker from './picker';
import { kindIcon, kindLabel, railLabel, railTag } from './shopdata';

interface TabProps {
  on: boolean;
  title: string;
  label: string;
  icon: picker.IconName;
  short: string;
  tag: string;
  onSelect: () => void;
}

/** One tag of the rail: the kind's icon, its short name and the three-letter tag. */
function RailTab({ on, title, label, icon, short, tag, onSelect }: TabProps): JSX.Element {
  return (
    <button
      type="button"
      role="tab"
      data-cue="ui_tab_switch"
      aria-selected={on}
      class={on ? 'on' : ''}
      title={title}
      aria-label={label}
      onClick={onSelect}
    >
      <Icon name={icon} size={14} />
      <span class="bld-rl" aria-hidden="true">
        {short}
      </span>
      <span class="bld-tag" aria-hidden="true">
        {tag}
      </span>
    </button>
  );
}

interface RailProps {
  box: RefObject<HTMLDivElement | null>;
  kinds: readonly string[];
  all: boolean;
  kind: string;
  setKind: (k: string) => void;
  count: (k: string) => number;
  total: number;
}

/** The shelf's rail of categories: a tag per kind, after an "all parts" tag when the screen offers one. */
export function ShelfRail({ box, kinds, all, kind, setKind, count, total }: RailProps): JSX.Element {
  return (
    <div class="bld-rail" role="tablist" aria-label="Part kinds" ref={box}>
      {all && (
        <RailTab
          on={kind === 'all'}
          title={`All parts (${total})`}
          label="All parts"
          icon="grid"
          short="All"
          tag="ALL"
          onSelect={() => {
            setKind('all');
          }}
        />
      )}
      {kinds.map((k) => (
        <RailTab
          key={k}
          on={k === kind}
          title={`${kindLabel(k)} (${count(k)})`}
          label={kindLabel(k)}
          icon={kindIcon(k)}
          short={railLabel(k)}
          tag={railTag(k)}
          onSelect={() => {
            setKind(k);
          }}
        />
      ))}
    </div>
  );
}
