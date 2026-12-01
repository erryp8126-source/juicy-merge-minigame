import type { PointerHandlers } from './types';

interface TouchPoint {
  identifier: number;
  clientX: number;
  clientY: number;
}

interface TouchEvent {
  changedTouches?: TouchPoint[];
  touches?: TouchPoint[];
}

export function createTouchHandlers(handlers: PointerHandlers) {
  let active: number | null = null;
  const findActive = (points?: TouchPoint[]) => points?.find((point) => point.identifier === active);
  return {
    onTouchStart(event: TouchEvent) {
      const point = event.changedTouches?.[0] ?? event.touches?.[0];
      if (!point) return;
      if (active !== null) {
        const stillTouching = Boolean(findActive(event.touches));
        const restartedSameId = Boolean(findActive(event.changedTouches));
        if (stillTouching && !restartedSameId) return;
        active = null;
        handlers.onCancel?.();
      }
      active = point.identifier;
      handlers.onDown(point.clientX, point.clientY);
    },
    onTouchMove(event: TouchEvent) {
      const point = findActive(event.changedTouches ?? event.touches);
      if (point) handlers.onMove(point.clientX, point.clientY);
    },
    onTouchEnd(event: TouchEvent) {
      const point = findActive(event.changedTouches);
      if (!point) return;
      active = null;
      handlers.onUp(point.clientX, point.clientY);
    },
    onTouchCancel(event?: TouchEvent) {
      if (active === null) return;
      if (
        event?.changedTouches?.length &&
        !findActive(event.changedTouches) &&
        Array.isArray(event.touches) &&
        findActive(event.touches)
      ) {
        return;
      }
      active = null;
      handlers.onCancel?.();
    },
    reset() {
      if (active !== null) {
        active = null;
        handlers.onCancel?.();
      }
    },
  };
}
