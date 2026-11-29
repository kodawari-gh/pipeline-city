// What the room remembers: whether the lamp is on and the blind is down, kept across visits, and the clicks that change them.

export interface RoomState {
  lamp: boolean;
  blind: boolean;
}
const KEY = 'pipeline-city.room';
export const roomState: RoomState = { lamp: true, blind: false };
/** Dev and tests: pin the hour of the day (null follows the game clock). */
export const roomDebug: { hour: number | null } = { hour: null };
try {
  const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
  if (raw !== null && raw !== '') {
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- our own stored value; every field has a default
    const o = JSON.parse(raw) as Partial<RoomState>;
    roomState.lamp = o.lamp ?? true;
    roomState.blind = o.blind ?? false;
  }
} catch {
  /* private window or blocked storage: the defaults stand */
}
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(roomState));
  } catch {
    /* nothing to keep it in */
  }
};
/** A click on a room prop (`lamp`, `blind`). Returns whether the id was one. */
export function roomClick(id: string): boolean {
  if (id === 'lamp') {
    roomState.lamp = !roomState.lamp;
  } else if (id === 'blind') {
    roomState.blind = !roomState.blind;
  } else if (id === 'clock' || id === 'mail') {
    return true; // scenery that only answers the pointer: it has a ring and a tip, no state
  } else {
    return false;
  }
  save();
  return true;
}
const ROOM_IDS = new Set(['lamp', 'blind', 'clock']);
export const isRoomId = (id: string): boolean => ROOM_IDS.has(id);
