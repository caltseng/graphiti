export function wheelDeltaPixels(event: WheelEvent, pagePixels: number): number {
  return event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? pagePixels : 1);
}
