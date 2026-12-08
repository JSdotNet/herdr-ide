// The buttons an area header draws, left to right, from its props (layouts/backlog.json). Pure, so
// the tests load it without herdr.
//
// "new": New session (props.newSession), which opens backlog-sessions' dialog. "full": full screen,
// or its way out while the area is full screen; props.full false leaves it off (the Menu, whose
// column is the way to every session and is never wanted alone). "collapse": to the rail, while
// the area is not full screen.
export function headerButtons({ full = true, newSession = false, isFull = false } = {}) {
  if (isFull) return ["full"];
  return [
    ...(newSession ? ["new"] : []),
    ...(full === false ? [] : ["full"]),
    "collapse",
  ];
}
