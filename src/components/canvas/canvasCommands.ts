/** Imperative view commands. They move the stage and stay out of undo history. */

export type CanvasCommand = "zoom-in" | "zoom-out" | "fit";

const listeners = new Set<(command: CanvasCommand) => void>();

export function requestCanvasCommand(command: CanvasCommand) {
  listeners.forEach((listener) => listener(command));
}

export function subscribeCanvasCommands(listener: (command: CanvasCommand) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
