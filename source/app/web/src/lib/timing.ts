// Preview only: notes how long things took, on this server, so slowness can be traced. The preview page switches it on.
type W = { __dorfTiming?: string }; const url = () => (window as W).__dorfTiming;
export function note(what: string, ms: number, more = '') { const u = url(); if (u) navigator.sendBeacon?.(u, JSON.stringify({ what, ms: Math.round(ms), more, tv: document.getElementById('dorf-root')?.classList.contains('tv') })); }
/** Starts a clock; the first call to the result records it. */
export function clockFor(what: string) { const t = performance.now(); let done = false; return (more = '') => { if (!done) { done = true; note(what, performance.now() - t, more); } }; }
