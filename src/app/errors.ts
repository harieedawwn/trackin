// Error / edge-state screens: one calm full screen, one or two actions.
import { S } from './strings';

export type ErrKind = 'denied' | 'none' | 'busy' | 'unsupported' | 'nowebgl' | 'model' | 'inapp';
export interface ErrActions { retry(): void; demo(): void }

const $ = (id: string) => document.getElementById(id)!;

function howTo(): string {
  const e = window.Boot?.env;
  return e?.ios ? S.err.deniedHow.ios : e?.android ? S.err.deniedHow.android : S.err.deniedHow.desktop;
}

async function copyLink(note: HTMLElement) {
  const url = location.href.split('#')[0];
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch {
    const ta = document.createElement('textarea'); ta.value = url; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  note.textContent = ok ? S.err.copied : S.err.copyFail;
}

function openExternal() {
  const u = new URL(location.href);
  if (window.Boot?.env.android) {
    // Android in-app browsers honour an intent: URL that hands the page to Chrome.
    location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(':', '')};package=com.android.chrome;end`;
  } else { window.open(u.href, '_blank', 'noopener'); }
}

/** Decides which screen a failure maps to: in-app browsers get their own explanation. */
export function classify(kind: string | undefined): ErrKind {
  const cam = kind === 'denied' || kind === 'none' || kind === 'busy' || kind === 'unsupported';
  if (cam && window.Boot?.env.inApp && kind !== 'busy') return 'inapp';
  if (kind === 'nowebgl') return 'nowebgl';
  return cam ? (kind as ErrKind) : 'model';
}

export function renderError(kind: ErrKind, a: ErrActions) {
  const title = $('err-text'), help = $('err-help'), acts = $('err-actions'), note = $('err-note');
  acts.textContent = ''; note.textContent = '';
  const btn = (label: string, fn: () => void, quiet = false, id?: string) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    if (quiet) b.className = 'quiet';
    if (id) b.id = id;
    b.onclick = fn; acts.append(b); return b;
  };
  const touch = window.Boot?.env.touch;
  help.textContent = '';
  if (kind === 'denied') { title.textContent = S.err.denied; help.textContent = howTo(); btn(S.retry, a.retry, false, 'btn-retry'); }
  else if (kind === 'none' || kind === 'unsupported') { title.textContent = S.err.none; btn(touch ? S.err.demoTouch : S.err.demoMouse, a.demo, false, 'btn-demo'); btn(S.retry, a.retry, true, 'btn-retry'); }
  else if (kind === 'busy') { title.textContent = S.err.busy; btn(S.retry, a.retry, false, 'btn-retry'); }
  else if (kind === 'nowebgl') { title.textContent = S.err.nowebgl; btn(S.err.openOther, () => { void copyLink(note); }, false, 'btn-copy-link'); }
  else if (kind === 'inapp') {
    title.textContent = S.err.inapp;
    btn(S.err.copyLink, () => { void copyLink(note); }, false, 'btn-copy-link');
    btn(S.err.openBrowser, openExternal, true, 'btn-open-browser');
    btn(touch ? S.err.demoTouch : S.err.demoMouse, a.demo, true, 'btn-demo');
  } else { title.textContent = S.err.model; btn(S.retry, a.retry, false, 'btn-retry'); }
  (title as HTMLElement).focus({ preventScroll: true });
}
