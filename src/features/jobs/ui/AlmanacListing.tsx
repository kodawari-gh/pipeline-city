/* oxlint-disable typescript/no-non-null-assertion -- every listed line has its tokens */
/* oxlint-disable react/no-array-index-key -- the lines and tokens of a program have no id, and the list is replaced whole */
// The two ways the code window shows a program: the listing of its words, and its source text.
import type { JSX } from 'preact';
import type * as jobcodeTypes from '../sim/jobcode';
import { highlightLines } from '../../tutorial/ui/highlight';
import type * as highlightTypes from '../../tutorial/ui/highlight';

const hex = (n: number, w: number) => n.toString(16).padStart(w, '0');

/** Pieces of code as coloured spans; an instruction carries its class so a mnemonic reads as arithmetic, load, store, multiply or branch at a glance. */
function Code({ toks }: { toks: highlightTypes.Tok[] }) {
  return (
    <>
      {toks.map((t, i) => (
        <span key={i} class={`tk tk-${t.k}${t.cls ? ` op-${t.cls}` : ''}`}>
          {t.t}
        </span>
      ))}
    </>
  );
}

/** One word of the listing under its labels; `lg` is the log of the highest count, the full width of the heat bar. */
function Row({ l, toks, lg }: { l: jobcodeTypes.CodeLine; toks: highlightTypes.Tok[]; lg: number }) {
  return (
    <div class={`ln${l.count === 0 ? ' cold' : ''}`}>
      {l.labels
        .filter((n) => !/^k\d+_.*_(?:loop|done)$/u.test(n))
        .slice(0, 2)
        .map((n) => (
          <div key={n} class="lbl">
            {n}:
          </div>
        ))}
      <div class="ins">
        <span class="ad">{hex(l.addr, 4)}</span>
        <span class="wd">{hex(l.word, 8)}</span>
        <span class="tx">
          <Code toks={toks} />
        </span>
        <span class="hc" title={`${l.count} times`}>
          <i
            class={`bg-${l.cls}`}
            style={{ width: `${l.count ? Math.max(6, (Math.log(l.count + 1) / lg) * 100) : 0}%` }}
          />
        </span>
        <span class="ct">{l.count || ''}</span>
      </div>
    </div>
  );
}

/** The listing: each word of the program with its address, bytes, the instruction coloured by what it does, and how often it ran. */
export function Listing({
  lines,
  lang = 'asm',
}: {
  lines: jobcodeTypes.CodeLine[];
  lang?: highlightTypes.Lang;
}): JSX.Element {
  let lastExec = -1;
  for (const [i, l] of lines.entries()) {
    if (l.count > 0) {
      lastExec = i;
    }
  }
  const code = lines.slice(0, lastExec + 1);
  const dataWords = lines.length - code.length;
  const max = Math.max(1, ...code.map((l) => l.count)),
    lg = Math.log(max + 1);
  const toks = highlightLines(lang, code.map((l) => l.text).join('\n'));
  return (
    <div class="alm-code alm-listing" aria-label="Disassembly">
      {code.map((l, i) => (
        <Row key={l.addr} l={l} toks={toks[i]!} lg={lg} />
      ))}
      {dataWords > 0 && <div class="mute alm-data">+ {dataWords} words of data</div>}
    </div>
  );
}

export function Source({ lang, text }: { lang: highlightTypes.Lang; text: string }): JSX.Element {
  const lines = highlightLines(lang, text);
  return (
    <div class="alm-code alm-source">
      {lines.map((t, i) => (
        <div key={i} class="sl">
          <span class="no">{i + 1}</span>
          <span class="tx">
            <Code toks={t} />
          </span>
        </div>
      ))}
    </div>
  );
}
