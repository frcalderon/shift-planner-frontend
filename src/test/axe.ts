import axe from 'axe-core'

/**
 * Runs axe-core on a DOM subtree and returns the violations as readable lines (empty when clean).
 * jsdom has no layout or styles, so the `color-contrast` rule cannot run; contrast is guaranteed by the palette
 * (see `employeeColor.ts`) and checked by hand.
 */
export async function axeViolations(root: Element = document.body): Promise<string[]> {
  const { violations } = await axe.run(root, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })
  return violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`)
}
