# Board rendering (Three.js; Pixi bakes the 2D art)

Code: `src/core/render/three/` and `src/features/*/render/three/` draw the world. `src/core/render/` holds the shared helpers and `src/features/*/render/` the feature art (the file tables give bare names). The 2D Pixi board view is removed. Pixi stays only to bake 2D art onto 3D parts (`src/features/board/render/three/bake.ts`). `src/features/board/render/board.ts` is the bridge the HTML UI uses (`anchorOf`, `flyTo`) to the 3D board.

This file is the hub: world layout, layers, theme, snapshot fields, known gaps and the last verification. Read the area file for the topic, not all of them:

| Topic                                                                                                                                                                | File                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| camera and flights, hover / selected ids, hit testing, drag and drop, tutorial rings, anchors                                                                        | [`render/interact.md`](render/interact.md)              |
| bus activity, boot visuals, power-off look, performance, trace and stepping                                                                                          | [`render/live.md`](render/live.md)                      |
| orderly routing, pin map, board tiers, cases and the VRM                                                                                                             | [`render/board.md`](render/board.md)                    |
| the case, the bay and the OS screen, far-zoom exterior (LOD), installed devices, rear I/O, PSU face                                                                  | [`render/case.md`](render/case.md)                      |
| router, wall plate, ethernet cable, NIC cards                                                                                                                        | [`render/net.md`](render/net.md)                        |
| the airflow lens: the 3D air as particles, the precomputed flow, collisions, heat exchange, water cooling, the supply's air                                          | [`render/air.md`](render/air.md)                        |
| the power lens: the real cables, the board's copper and the parts lit by what they draw, the pulses, the missing cables, the watts                                   | [`render/power.md`](render/power.md)                    |
| the network lens: the plan's line and the LAN lead lit by the link, the in and out comets, the limit words, the camera                                               | [`render/net.md`](render/net.md) ("The network lens")   |
| the room: desk props, key rack and mail, USB keys, wall cords                                                                                                        | [`render/room/room.md`](../src/features/room/room.md)   |
| the room's wall, floor, ceiling, desk, perspective, camera cap, baking                                                                                               | [`render/room/shell.md`](../src/features/room/shell.md) |
| the window, game-time clock, time of day, the room's light                                                                                                           | [`render/room/light.md`](../src/features/room/light.md) |
| the LOD0, LOD1, LOD2, stand-in and card scheme; the city's distance bands and Low cuts; the reveal bands of the chips                                                | [`render/lod.md`](render/lod.md)                        |
| the 3D renderer (Three.js, the game's view): presets and tiers, merges, cheap materials, city culling and the occlusion gate, `?debug` toggles, bench and shot tools | [`render/three.md`](render/three.md)                    |
| 3D room cloth (the hoodie): pattern pieces, the offline cloth solver, how to bake a model                                                                            | [`render/cloth.md`](render/cloth.md)                    |
| the 3D world's load: boot screen, shader link rules, menu, flight into the game                                                                                      | [`render/load.md`](render/load.md)                      |
| the CPU die and the memory map                                                                                                                                       | [`DIE.md`](../src/features/cpu/DIE.md)                  |

## Files

| File                                       | Role                                                                                                                                                                                                                                                               |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `board.ts`                                 | the bridge the HTML UI uses (`anchorOf`, `flyTo`) to the 3D board (`three/board3d.ts`)                                                                                                                                                                             |
| `theme.ts`                                 | theme tokens (below)                                                                                                                                                                                                                                               |
| `layout/layout.ts`                         | world coordinates (die floorplan, monitor, tray, router shelf) and the **tier-dependent** ones as live bindings (`setLayoutTier(boardTier, caseTier)`: board, DIMMs, VRMs, PSU, bay, case, world box), seeded PRNG, hover regions                                  |
| `thumbs.ts`                                | pictures of parts for the shop, inventory and picker: the baked 3D stills (`public/stills/`, `npm run stills`: `tools/stills.mjs`, `renderStill` in `viewer.ts`), else the real art (`thumbart.ts`) rendered in a worker (`thumbs.worker.ts`) to cached image URLs |
| `cpuplan.ts`, `cpufloor.ts`, `cpuplans.ts` | the **CPU die floorplans as data** (blocks, links, cell grids per architecture; pure geometry, tested), see [`DIE.md`](../src/features/cpu/DIE.md) for the other `plan*.ts` files                                                                                  |
| `dieart.ts`                                | the static art of a die from its plan: `dieFar` (blocks, stage frames, bond pads; baked with the CPU by `cpuArt`) and `dieNear` (trace bundles, cell arrays, names)                                                                                                |
| `dieview.ts`, `view*.ts`                   | the die in motion (`PlanView`): `dieview.ts` runs the view; one `view*.ts` file per job (wires, pulses, block glow, queue cells, symbols, stored state, scrubber, colour key)                                                                                      |
| `ink.ts`                                   | small Graphics / Text helpers                                                                                                                                                                                                                                      |

## World layout

```text
 monitor ---- video cable ---- [ motherboard ] | cable gutter
 (16:9, stand)   (HDMI)        rear I/O west   |  PSU cables rise to the east-edge connectors
 key tray, power plate below the monitor
                              [ PSU shroud, full width, readout panel, output sockets ]
```

The CPU socket is the origin. West of the board: the **monitor** (an 18.5 inch, at the machine's 23 units a mm: scaled `MONITOR_K` 3.0x, about as wide as the case is deep, its east edge `MONITOR_EAST` 2,300 west of the case's rear wall; it stands on its foot on the desk, so it **follows the desk top**, that is the case tier: `MONITOR`, `SCREEN`, the video socket and the router shelf are live bindings set by `setLayoutTier`), the **key rack** (`TRAY`: two rails of hooks with the USB sticks hanging on lanyards) on the wall above it, above it the router shelf (scaled 1.45x). The ISP's wall plate is under the desk by the power socket. There is no crate in the world: the inventory is an HTML menu (`src/core/ui`) that starts part drags with `beginPartDrag`. The board's size and everything under and around it depends on the tier (see "Board tiers, cases and the VRM" in [render/board.md](render/board.md)): the board's west edge is always x -2600 (`BD_X` in `boardlayout.ts`) and its top is tier-dependent (`CASE_TOP`, -3400, is a y value in `layout/layout.ts`); the PSU shroud sits `250` below its south edge, the drive bay east of the shroud. `WORLD` in `layout.ts` is the content box the overview fits: tight, from the monitor on the west to the case's east wall, from the router shelf (above the monitor) to the feet; it changes with the case, and the camera glides to the new overview when the case (or board tier) changes. The overview uses `OVERVIEW_MARGIN` (0.96); the device bake uses `WORLD` as its frame. On a board: rear I/O on the west edge (HDMI at the height of the video cable), the USB hub controller between I/O and CPU, the VRM row north of the CPU, the chipset south-east of the CPU (below the memory, east of the slots' ends), the DIMMs east, the memory VRM above them, PCIe slots south, M.2 south-east, the 24-pin and SATA ports on the east edge, the 8-pin on the top edge.

## Art and parts

The 2D layer stack is removed. The 3D board draws the parts (`three/board3d.ts`, which re-exports `three/world/mount.ts`; `three/machine3d.ts`). `three/world/` holds the world's mount by part: the stage, what is built, the view and its flights, the pointer and the pad, the frame's steps and the dev hook. `three/cooler/` holds the coolers, the hoses and the radiator that `three/cooler3d.ts` re-exports. The 2D art is baked into textures for them: `buildBoard` (`boardArt.ts`) gives the PCB face (`three/boardmodel3d.ts`), and `cpuArt` gives the CPU package (`three/cpu3d.ts`).

Rebuild happens only when the theme, `boardTier` or the set of `spec@slot` pairs changes. Temperature, clocks, power etc. never rebuild anything.

## Visual hierarchy

Working parts (CPU, DIMMs, cooler, PSU, monitor, the cables) use the full theme tokens at full contrast. Passive parts (VRM, chipset, M.2, SATA, I/O, connectors, PCIe slots) and all dim traces use `makePalette(theme)` in `theme.ts`, which mixes the tokens toward the board colour. Decoration (a few SMD rows, a tiny QR sticker and hex patch, silkscreen) is quieter still. The board base colour is `mix(board, bg)` (dark) or `mix(board, white)` (light), so it recedes behind the parts.

## Theme tokens

`readTheme()` reads CSS custom properties from `:root` (`--bg --board --trace --sub --die --pin --tile --ink --mute --line --dot --on --alu --mul --ld --st --br --bad`, the legacy names) and falls back to built-in dark/light palettes for any that are undefined (current; target: dark only, art-style §7, the light fallback goes with THEME1). Dark or light: `data-theme="dark|light"` on `<html>` wins, else `prefers-color-scheme`. A `MutationObserver` on `data-theme` plus a `matchMedia` listener rebuilds the scene and the background colour on change. Colours must be `#rgb` / `#rrggbb` for the heat colour blend; anything else still draws but does not blend.

## Snapshot fields consumed

`boardTier` (new), `devices[]` (`id, spec, kind, slot` (new), `burnt, effectiveClock, tempC, powerW, throttle, unstable`), `power` (`totalW, budgetW, tripped, off`), `request` (an id change means a program load), `display` (monitor text; a change lights the video path), `counters` (`cycles`, `cacheMisses`, `stallCache` for RAM traffic), `pipe` (MEM stage op for stores).

New in `Snapshot` (`src/worker/game/types.ts`, additive, existing consumers untouched):

- `boardTier: number`
- `DeviceSnap.slot: string` (e.g. `dimm1`)
- `pipe: null | PipeSnap` (`src/features/cpu/sim/pipesnap.ts`): `{ width, stages: StageSnap[width * 5] (index stage * width + lane; empty for the out-of-order engine), ooo?: OooSnap }`. `StageSnap = { kind (0 empty, 1 instruction, 2 bubble), id (dynamic instruction id, -1 for none), op (mnemonic), text (full disassembly), cause (bubble cause: 0 none, 1 load, 2 data, 3 flush, 4 struct), stalled }`. Null when no request is running. Built from `engine.view` (stage arrays plus the timeline word for the mnemonic). `OooSnap` = `{ fetchQ (mnemonics, oldest first), decode (per lane), rob (the physical ring: op + RobState), robHead, robCount, sched (op + SchedWhy per slot), units (ALU0 ALU1 MUL LSU: op, left, total), stall [fetch, dispatch, commit] }`. (Size not measured.)

## Live state mapping

- Heat glow colour: temperature blend cyan, amber, red (red when `unstable`), only above about 42 C. Burnt: dark overlay with a red X, no glow.
- Badge above the CPU: `THROTTLED n%`, `UNSTABLE`, `PSU TRIPPED`, `NO POWER`, `CPU BURNT OUT`.
- Fans (cooler or liquid pump, PSU, and the VRM heatsink fan `vrm-sink-fan`) spin faster with CPU temperature, PSU load, and CPU load (VRM sink fan). They run whenever the machine is **on**, including `halted` and `error` (a halted machine is still powered): `liveOn = snapshot.powered && !power.off && !power.tripped && !board.burnt`. A fan that loses that (off, tripped, dead) is still on the next frame (no coasting).
- CLI monitor shows `snapshot.display` (`READY.` when idle and empty): the last 8 lines, wrapped at 32 columns, in 150 world unit type so it reads at overview zoom.
- Pipeline: chips are keyed by dynamic instruction id and coloured by class (alu cyan, mul violet, load amber, store green, branch/jump magenta). Bubbles are dashed boxes labelled by cause (flush in red, with the tile tinted). Stalled occupants get an amber ring. The old per-snapshot tween (0.8 of the snapshot gap, max 0.9 s, off at 4x/16x) is not in the code and is removed from this doc. The die view moves chips along the wires at `CYCLES_PER_SEC` (4.5 cycles a second), with `FADE_S` 0.5 and `HOLD` 0.4 (`src/features/cpu/render/die/diemotion.ts`). The class colours come from the theme tokens `alu`, `mul`, `ld`, `st` and `br` (`viewvalues.ts`, `uncore.ts`); the hex values are in the theme, not repeated here.

## Known gaps

- Text is rasterised at a resolution that steps from 2 to 4 with zoom (`camera.ts`); the steps are whole numbers, so text stays sharp past 2x zoom. There is no SDF/bitmap font yet.
- At far zoom the monitor text is small (zoom scales it with everything else; it is readable down to about 0.5x of the fit zoom, a shape only below). A DIMM stick draws 8 chips, in two groups of 4 (`ramChips()` in `src/features/board/render/devices.ts`). The second row's memory taps are drawn but only lit by the shared memory bus.
- The liquid cooler is an AIO (no reservoir): two tubes run from the pump on the CPU to a radiator the player bolted along the front or the top of the case, spanning every fan of that side (`radiatorSpan(side)` in `src/features/room/render/desk/props/caseMounts.ts` is the one box round them, `ids` the mounts; those mounts' own fans are not drawn then), drawn by `radiatorArt` (`radiatorArt.ts`, a slab with one live `EdgeFan` per mount) / `tubeRoutes` (`tubes.ts`), both in `src/features/board/render/` and re-exported by `cooler.ts`. The rear has no radiator. Every fan has a cable (`src/features/board/render/wiring/fancords.ts`, plugs the player drags to their headers; a fan spins only with its cable in, `live/fans.ts`). No GPU, NVMe, SATA or USB devices exist in the sim, so those buses never light (the PCIe cable is plumbed but never drawn).
- PSU temperature and fan rpm are renderer estimates from load (see above).
- Touch was verified with synthesized touch events (CDP), not on a device: tap to select, one-finger pan, two-finger pinch, and dragging a drive from the shelf onto `sata0` (see Verification). There is no hover on touch. Installed parts cannot be dragged back out (the UI picker uninstalls). Loose cable plugs and tray keys are small at overview zoom (use the tutorial rings, `flyTo` or zoom).
- Bus lanes are 9-11 world units wide, about a pixel at overview zoom; the pulses carry the activity there.
- Two drives: the SATA data cables cross the drives' short power leads in the lane between the PSU and the bay, and all three PSU cables in the gutter (drawn beneath them).
- The OS-flow cue (`REMOVE` on an OS-flashed key) is **not verified end to end**. An OS is reachable now (the sandbox buys it and installs it on a drive), but the browser run with real clicks did not reach the state: the power button did not leave `OFF` and a click on a tray key opens the client card rather than plugging it (the card's "Plug into USB" button is the plug). It uses the same `stage` `done` path as the no-OS cue.
- The error blink was not provoked in the browser (no fault was run); its wall-time fade is by code.
- Overview on a wide canvas: the scene is about 1.7:1 and the free height is the limit, so the sides stay empty. Tightening the bounds gained about 5%.
- The die view shows no cache lines, register writes or interrupt-controller activity yet (the snapshot does not carry them): the D-cache flashes on a miss, the register file on a retire.

## Verification (last pass)

Historical. These runs were not repeated in the 2026-11 docs check. Re-run before you rely on them.

Headless Chrome (software GL), 1360x800 and 1920x1080, through `window.__board`: a no-OS job run to `JOB DONE` at 16x, then the cue checked at the overview and at 0.5x of the overview (dark and light). Paused: two frames of the key area are byte-identical 1.5 s apart, and they change again on resume. PSU readout: 27 C under load, 25 C COLD 150 ms after a hard power-off. Hover: `monitor` and `psu` write their stable ids. SATA: one drive in `sata0` routed under the PSU, checked close up. Overview: the scene is 4-6% larger than before at 1360x800. Touch (CDP): tap selects, one-finger pan moves the camera, a two-finger spread zooms 3.25x, and a drive dragged from the shelf lands on `sata0`.

**Drop targets and picks (historical, not re-run; real mouse events, headless Chrome, software GL, 1360x800; 1920x1080 for `m20`).** Each run starts from a sandbox save written by the sim: Enthusiast board with the crate parts and RAM, the drives and the OS on the shelf. Results: an NVMe drive dragged onto `m20` installs (Mainstream and Enthusiast, at both sizes); an HDD onto `sata0` and a SATA SSD onto `sata1` install (Enthusiast); the Resident OS dropped on an installed HDD (`sata0`), SATA SSD (`sata1`) and NVMe (`m20`) sets the OS badge each time. The NVMe drive cannot be bought on the Starter board ("needs an M.2 slot (bigger board)"), so the drop there never starts: the earlier report that `m20` refuses the drive is the purchase gate, not the renderer. Picks: an empty board area opens the board picker (`board`); the cooler body opens the cooler (`dev` of the cooler); the exposed CPU ring opens the CPU; hover shows the id each click picks. The inset refit: with the Enthusiast machine and the shelf open the chassis ends above the shelf (no overlap at 1360x800); with a campaign game after Start, the chassis ends above the bottom-centre `.tut` card (the reserve is 314 px there).

Not verified in this pass: the OS remove cue end to end (see Known gaps), and the two-drive power-lead crossing (seen, not fixed).
