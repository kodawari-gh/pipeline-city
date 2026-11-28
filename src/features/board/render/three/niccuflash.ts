// A network card's SPI flash east of the controller (niccopper.ts; turned: pin 1 at its north-west), its lines west to the chip's east edge.
import { must } from '../../../../core/render/must';
import { xJog } from './niccugeom';
import { qfnAt, qfnSide } from './niccupen';
import type { NicPlan } from './niccuplan';
import type { Pen, Pt } from './niccutypes';

/** Its pins' columns (west and east) and pin row `k`'s y. */
interface Flash {
  fw: number;
  fe: number;
  fy: (k: number) => number;
}
/** A line to the controller: its path from the flash's pin, and the height it leaves at. */
interface SpiLine {
  net: string;
  pts: Pt[];
  y: number;
}

function flashPads(pen: Pen, { fw, fe, fy }: Flash): void {
  const pins = [
    [fw, fy(0), 'SPI_CS#'],
    [fw, fy(1), 'SPI_DO'],
    [fw, fy(2), '+3V3'],
    [fw, fy(3), 'GND'],
    [fe, fy(3), 'SPI_DI'],
    [fe, fy(2), 'SPI_CLK'],
    [fe, fy(1), '+3V3'],
    [fe, fy(0), '+3V3'],
  ] as const;
  for (const [i, [x, y, net]] of pins.entries()) {
    pen.pad(`U2.${i + 1}`, net, { face: 'top', x, y, w: 1.55, h: 0.6 });
  }
}

/** WP# down to the plane; HOLD# to VCC, VCC to the plane and its capacitor. */
function flashSupply(pen: Pen, { fw, fe, fy }: Flash): void {
  const rail = (from: Pt, to: Pt): void => {
    pen.run('+3V3', [from, to]);
  };
  rail([fw, fy(2)], [fw - 1.4, fy(2)]);
  pen.via('+3V3', fw - 1.4, fy(2));
  rail([fe, fy(1)], [fe, fy(0)]);
  rail([fe, fy(0)], [fe + 1.5, fy(0)]);
  pen.via('+3V3', fe + 1.5, fy(0));
  const at = { x: fe + 1.5, y: fy(0) + 1.1 },
    [vc] = pen.part({ kind: 'cap', pkg: '0402', face: 'top', ...at, turn: true, nets: ['+3V3', 'GND'] });
  rail([fe + 1.5, fy(0)], vc);
}

/** CLK and DI under the body, out between and past the west pins. */
function spiLines(xF: number, { fw, fe, fy }: Flash): SpiLine[] {
  return [
    { net: 'SPI_CS#', pts: [[fw, fy(0)]], y: fy(0) },
    { net: 'SPI_DO', pts: [[fw, fy(1)]], y: fy(1) },
    {
      net: 'SPI_CLK',
      pts: [
        [fe, fy(2)],
        [xF + 1.2, fy(2)],
        [xF + 0.565, fy(2) + 0.635],
      ],
      y: fy(2) + 0.635,
    },
    {
      net: 'SPI_DI',
      pts: [
        [fe, fy(3)],
        [xF + 1.5, fy(3)],
        [xF + 0.75, fy(3) + 0.75],
      ],
      y: fy(3) + 0.75,
    },
  ];
}

function bgaEast(pen: Pen, plan: NicPlan, spi: SpiLine[]): void {
  const xe = plan.chip.x + plan.chip.w - 1;
  for (const l of spi) {
    pen.run(l.net, [...l.pts, [xe, l.y]]);
    pen.pad(`U1.${l.net}`, l.net, { face: 'top', x: xe, y: l.y, w: 0.4, h: 0.4 });
  }
}

function qfnEast(pen: Pen, plan: NicPlan, { spi, fw }: { spi: SpiLine[]; fw: number }): void {
  const { chip } = plan,
    xe = chip.x + chip.w - 0.05;
  for (const [i, l] of spi.entries()) {
    const p = must(l.pts.at(-1), 'SPI point'),
      jog = xJog(p, { xj: fw - 2.1, t: qfnAt(chip.y, 5 + i), x1: xe });
    pen.run(l.net, [...l.pts.slice(0, -1), ...jog]);
  }
  qfnSide(pen, chip, { side: 'E', on: spi.map((l, i) => [5 + i, l.net]) });
}

export function spiFlash(pen: Pen, plan: NicPlan): void {
  const { xF, yF } = plan,
    flash: Flash = { fw: xF - 2.7, fe: xF + 2.7, fy: (k) => yF + (k - 1.5) * 1.27 };
  flashPads(pen, flash);
  flashSupply(pen, flash);
  const spi = spiLines(xF, flash);
  if (plan.qfn) {
    qfnEast(pen, plan, { spi, fw: flash.fw });
  } else {
    bgaEast(pen, plan, spi);
  }
}
