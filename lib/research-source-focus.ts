type FocusableField = { focus: () => void };

export function getResearchSourceFocusIndexAfterRemoval(index: number, sourceCount: number): number | null {
  if (!Number.isInteger(index) || !Number.isInteger(sourceCount) || sourceCount <= 1 || index < 0 || index >= sourceCount) {
    return null;
  }

  return Math.min(index, sourceCount - 2);
}

export function focusResearchSourceField(fields: readonly (FocusableField | null)[], index: number) {
  if (Number.isInteger(index) && index >= 0) fields[index]?.focus();
}
