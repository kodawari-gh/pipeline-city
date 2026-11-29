// What lies over Build my PC's stage: the benchmark sheet and the OS sheet, the picked part's card and the hover line.
import type { JSX } from 'preact';
import { TooltipBubble } from '@/core/ui/kit/Hover';
import { BuildBench } from './BuildBench';
import { BuildCard } from './BuildCard';
import { BuildOs } from './BuildOs';
import type * as hooks from './buildhooks';
import type * as buildmode3d from '../render/three/buildmode3d';

type Stage = buildmode3d.BuildStage;
type Sheets = ReturnType<typeof hooks.useSheets>;

/** The hover line of what a click or a drag does: for a part, a socket, the case's side panel, its power button, a cable's plug. */
const doesOf = (id: string, stage: Stage): string => {
  if (id === 'case.side') {
    return 'Click to open it';
  }
  if (id === 'power') {
    return stage.state.value.on ? 'Click to switch the machine off' : 'Click to switch the machine on';
  }
  if (id.startsWith('cable.')) {
    return (stage.signals.cables.peek().find((c) => c.id === id.slice(6))?.connected ?? true)
      ? 'Drag the plug out'
      : 'Drag the plug to its socket';
  }
  return stage.signals.parts.peek().some((d) => d.id === id)
    ? 'Click to pick it · drag it onto the shelf to take it out'
    : 'Drop a part here to fit it';
};

export function BuildSheets({ stage, sheets }: { stage: Stage; sheets: Sheets }): JSX.Element {
  const { bench, setBench, osSheet, setOsSheet } = sheets;
  return (
    <>
      {bench && (
        <BuildBench
          stage={stage}
          onClose={() => {
            setBench(false);
          }}
        />
      )}
      {osSheet && (
        <BuildOs
          stage={stage}
          onClose={() => {
            setOsSheet(false);
          }}
          onBench={() => {
            setOsSheet(false);
            setBench(true);
          }}
        />
      )}
    </>
  );
}

export interface PointedProps {
  stage: Stage;
  picked: string | null;
  /** A part is in the air, or a sheet is open: neither the card nor the hover line shows. */
  covered: boolean;
  busy: boolean;
  /** What the card keeps out from under. */
  avoid: () => (HTMLElement | null)[];
  /** The phone's bottom bar, which the card docks over. */
  sheet: (() => HTMLElement | null) | undefined;
}

export function BuildPointed({ stage, picked, covered, busy, avoid, sheet }: PointedProps): JSX.Element | null {
  const hover = stage.hover.value ?? null;
  if (covered) {
    return null;
  }
  return (
    <>
      {picked !== null && picked !== '' && <BuildCard stage={stage} id={picked} avoid={avoid} sheet={sheet} />}
      {hover && !busy && hover.id !== picked && (
        <TooltipBubble
          id={hover.id}
          x={hover.x}
          y={hover.y}
          s={stage.signals.snapshot.peek()}
          extra={doesOf(hover.id, stage)}
        />
      )}
    </>
  );
}
