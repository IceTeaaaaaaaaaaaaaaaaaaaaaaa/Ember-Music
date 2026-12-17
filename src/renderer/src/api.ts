// The bridge to the main process (see src/preload).
declare global {
  interface Window {
    ember: {
      call: (name: string, ...args: unknown[]) => Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
      on: (channel: string, cb: (payload: any) => void) => () => void; // eslint-disable-line @typescript-eslint/no-explicit-any
      platform: string;
    };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function call<T = any>(name: string, ...args: unknown[]): Promise<T> {
  return window.ember.call(name, ...args) as Promise<T>;
}

export const on = (channel: string, cb: (payload: any) => void) => window.ember.on(channel, cb); // eslint-disable-line @typescript-eslint/no-explicit-any

/** Electron wraps thrown errors as "Error invoking remote method 'call': Error: …"; keep the message. */
export function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
}
