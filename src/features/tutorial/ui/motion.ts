/** Whether the player asked the system for less motion; false where the page cannot ask. */
export const reducedMotion = (): boolean => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};
