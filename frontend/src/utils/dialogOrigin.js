// Where a dialog opens from, for its motion and for giving focus back.
export function dialogOrigin(element) {
  if (!element) return null
  const { left, top, width, height } = element.getBoundingClientRect()
  return { left, top, width, height, trigger: element }
}
