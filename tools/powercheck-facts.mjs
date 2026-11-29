// What `tools/powercheck.mjs` makes of the power lens's values, and what a machine must show.

/** The cables the script pulls out: the 24-pin, the 8-pin and the card's lead. */
export const PULLED = ['atx', 'cpu', 'pcie'];
/** The most milliseconds a frame of the lens may take (it is about 0.05 on the real GPU's machine). */
const MAX_MS = 1;

/** @typedef {NonNullable<ReturnType<typeof import('./powercheck-page.mjs').readLens>>} Lens */
/** @typedef {ReturnType<typeof factsOf>} Facts */

/**
 * The state of every line of each cable, and whether the ring on its socket is open (null: it has no ring).
 * @param {Lens} lens
 * @param {string[]} wanted the cables and leads that must show
 */
function perCable(lens, wanted) {
  const statesOf = (/** @type {string} */ id) =>
    lens.lines.map((l, k) => (l.cable === id ? (lens.state[k] ?? -1) : -1)).filter((v) => v >= 0);
  const ringOf = (/** @type {string} */ id) => lens.rings.indexOf(id);
  return {
    noLine: wanted.filter((id) => !lens.lines.some((l) => l.cable === id && l.kind === 'cable')),
    noRing: wanted.filter((id) => ringOf(id) === -1),
    states: Object.fromEntries(wanted.map((id) => [id, statesOf(id)])),
    ringsOf: Object.fromEntries(wanted.map((id) => [id, lens.open[ringOf(id)] ?? null])),
  };
}

/**
 * The numbers and names the checks read.
 * @param {Lens} lens
 */
export function factsOf(lens) {
  // (a data cable has no line: the lens leaves it out)
  const powerWires = lens.wires.filter((x) => x.id !== 'video' && x.id !== 'lan');
  const wanted = [...powerWires.map((x) => x.id), ...lens.drives.map((id) => `${id}:power`)];
  return {
    ...perCable(lens, wanted),
    finite: lens.finite,
    cables: lens.lines.filter((l) => l.kind === 'cable').length,
    traces: lens.lines.filter((l) => l.kind === 'trace').length,
    rings: lens.rings.length,
    connected: powerWires.filter((x) => !x.connected).map((x) => x.id),
    missing: lens.state.filter((v) => v === 2).length,
    open: lens.open.filter((v) => v === 1).length,
    on: lens.state.filter((v) => v === 1).length,
    tags: lens.tags.map((t) => t.text),
    tones: lens.tags.map((t) => t.tone),
    glow: lens.parts.filter((v) => v > 0).length,
    parts: lens.parts.length,
    strips: lens.strips,
    cost: lens.cost,
    // (the plates of the hubs and the source, and the role of each part: source white, hub cyan, use amber)
    plates: lens.plates,
    nodeRoles: lens.nodeRoles,
    nodeMissing: lens.nodeState.filter((v) => v === 2).length,
    roles: lens.roles,
  };
}

/** The pair's numbers in one line of words. @param {Facts} a */
export function summaryOf(a) {
  return `${a.cables} cable lines, ${a.traces} copper, ${a.rings} rings, ${a.strips} strips, ${a.tags.length} words, ${a.glow}/${a.parts} parts glow, ${a.cost.toFixed(2)} ms`;
}

/**
 * The words of the checks that failed.
 * @param {[boolean, string][]} checks a failed flag and the words for it
 */
function failed(checks) {
  return checks.filter(([bad]) => bad).map(([, text]) => text);
}

/** What the lines and rings of a machine with every cable in do not show that they must. @param {Facts} a */
function wiringProblems(a) {
  return failed([
    [!a.finite, 'a line has a point or a level that is not a number'],
    [a.cables === 0, 'no real cable has a line'],
    [a.traces === 0, 'no copper has a line'],
    [a.noLine.length > 0, `no line for: ${a.noLine.join(', ')}`],
    [a.noRing.length > 0, `no ring on the socket of: ${a.noRing.join(', ')}`],
    // (a cable that is out in the sim, such as a card's lead before it is plugged, shows as missing: that is the lens being right)
    [
      a.connected.length === 0 && (a.missing > 0 || a.open > 0),
      `every cable is in, but ${a.missing} strips are missing and ${a.open} rings open`,
    ],
    [!(a.on > 0), 'no line carries power'],
  ]);
}

/** What the words, plates, roles and cost of a machine with every cable in do not show that they must. @param {Facts} a */
function signProblems(a) {
  return failed([
    ...['WALL', 'SUPPLY', 'CPU', 'RAM'].map(
      (w) => /** @type {[boolean, string]} */ ([!a.tags.some((t) => t.startsWith(w)), `no ${w} words`]),
    ),
    [!a.tags.includes(''), 'no scale pill'],
    // (three roles: the wall is a source, the supply and the regulators hand on, the parts use; a plate lies under each hub and the wall)
    [!a.nodeRoles.includes('source'), 'no plate for the wall (the source)'],
    [!a.nodeRoles.includes('hub'), 'no plate for a hub (the regulators, the fan hub)'],
    [a.plates !== a.nodeRoles.length, `${a.nodeRoles.length} plates in the shape, ${a.plates} drawn`],
    [!a.roles.includes('hub'), 'no part has the role hub'],
    [!a.roles.includes('use'), 'no part has the role use'],
    [!(a.glow > 0), 'no part glows'],
    [a.cost > MAX_MS, `a frame of the lens takes ${a.cost.toFixed(2)} ms (at most ${MAX_MS})`],
  ]);
}

/** What a machine with every cable in does not show that it must. @param {Facts} a */
export function wiredProblems(a) {
  return [...wiringProblems(a), ...signProblems(a)];
}

/** What the lines and rings of the pulled cables do not show that they must. @param {Facts} out */
function leadProblems(out) {
  // (the cards' leads are `pcie`, or `pcie1`.. with more than one card: only those the machine has are checked)
  return PULLED.flatMap((id) => {
    const states = out.states[id];
    if (states === undefined) {
      return [];
    }
    return failed([
      [!states.every((v) => v === 2), `${id} is out, but not all its lines are drawn as missing (${states.join('')})`],
      [out.ringsOf[id] !== 1, `${id} is out, but its ring is not open`],
    ]);
  });
}

/** What a machine with the 24-pin, the 8-pin and the card's lead out does not show that it must. @param {Facts} out */
export function pulledProblems(out) {
  return [
    ...leadProblems(out),
    ...failed([
      [!out.tags.includes('NO MAIN POWER'), 'the 24-pin is out, but there are no NO MAIN POWER words'],
      [!out.tags.includes('NO CPU POWER'), 'the 8-pin is out, but there are no NO CPU POWER words'],
      [!out.tones.includes('warn'), 'a cable is out, but no words are in the warning tone'],
      // (the 24-pin and the 8-pin feed the regulators: their plates show as missing)
      [!(out.nodeMissing > 0), 'the 24-pin and the 8-pin are out, but no plate shows as missing'],
      [!out.finite, 'a line has a point or a level that is not a number once the cables are out'],
    ]),
  ];
}
