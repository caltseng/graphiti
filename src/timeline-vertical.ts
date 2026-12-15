export function verticalPanelHeight(flowing: boolean, vertical: boolean, limit: number, windowHeight: number): number {
  return flowing && vertical ? Math.min(limit, Math.max(640, windowHeight - 130)) : 0;
}

export function verticalPanelSize(enabled: boolean, width: number, axisCross: number, laneCount: number, zoomed: boolean): number {
  const columnBudget = zoomed && width >= 600 ? 170 : 100;
  return enabled ? Math.min(laneCount, Math.max(1, Math.floor((width - axisCross - 6) / columnBudget))) : laneCount;
}
