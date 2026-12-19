/**
 * M6.3: Opening cinematic inspired by the Spire of Prisms key art (title-keyart.webp).
 * Slow zoom into the fractured grand prism, rotating brass astrolabe rings, 5-color refraction rays,
 * carved-serif title reveal, and smooth fade directly into the interactive title screen.
 * Click, tap, or press any key to skip immediately. Never runs in ?testMode=1.
 */
export const INTRO_SESSION_KEY = 'spire_of_prisms_intro_seen_v1';
export const INTRO_DURATION_MS = 4600;
export const INTRO_FADEOUT_MS = 700;

export function shouldPlayIntroCinematic(opts: {
  testMode: boolean;
  alreadySeen: boolean;
  reducedMotion: boolean;
}): boolean {
  return !opts.testMode && !opts.alreadySeen && !opts.reducedMotion;
}

function readSeenFlag(): boolean {
  try {
    return window.sessionStorage.getItem(INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSeenFlag(): void {
  try {
    window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore storage errors (e.g., private browsing)
  }
}

export function playIntroCinematic(): () => void {
  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (
    !shouldPlayIntroCinematic({
      testMode: false,
      alreadySeen: readSeenFlag(),
      reducedMotion,
    })
  ) {
    return () => {};
  }

  writeSeenFlag();

  const overlay = document.createElement('div');
  overlay.id = 'intro-cinematic';
  overlay.className = 'intro-cinematic';
  overlay.setAttribute('role', 'presentation');
  overlay.innerHTML = `
    <div class="intro-bg"></div>
    <div class="intro-rays" aria-hidden="true">
      <span class="intro-ray ray-red"></span>
      <span class="intro-ray ray-blue"></span>
      <span class="intro-ray ray-yellow"></span>
      <span class="intro-ray ray-green"></span>
      <span class="intro-ray ray-purple"></span>
    </div>
    <svg class="intro-astrolabe" viewBox="0 0 600 600" aria-hidden="true">
      <g class="intro-ring-outer">
        <circle cx="300" cy="300" r="245" fill="none" stroke="rgba(230,200,122,0.5)" stroke-width="1.2" stroke-dasharray="10 8" />
        <circle cx="300" cy="300" r="228" fill="none" stroke="rgba(196,154,69,0.38)" stroke-width="1" />
      </g>
      <g class="intro-ring-inner">
        <ellipse cx="300" cy="300" rx="205" ry="74" transform="rotate(-14 300 300)" fill="none" stroke="rgba(230,200,122,0.62)" stroke-width="1.4" />
        <ellipse cx="300" cy="300" rx="178" ry="56" transform="rotate(18 300 300)" fill="none" stroke="rgba(244,213,141,0.46)" stroke-width="1" />
      </g>
    </svg>
    <div class="intro-veil"></div>
    <div class="intro-copy">
      <div class="intro-eyebrow">SPIRE OF PRISMS · 斷光紀</div>
      <h1 class="intro-title title-heading-serif">稜鏡尖塔</h1>
      <p class="intro-line">大稜鏡既碎，蝕影自裂隙滲入。</p>
    </div>
    <button type="button" class="intro-skip">略過 ›</button>
  `;

  document.body.appendChild(overlay);

  let closed = false;
  let fadeTimer: ReturnType<typeof setTimeout> | null = null;
  let removeTimer: ReturnType<typeof setTimeout> | null = null;

  const finish = (): void => {
    if (closed) return;
    closed = true;
    if (fadeTimer !== null) clearTimeout(fadeTimer);
    window.removeEventListener('keydown', onKey);
    overlay.classList.add('intro-fade-out');
    removeTimer = setTimeout(() => {
      overlay.remove();
    }, INTRO_FADEOUT_MS);
  };

  const onKey = (): void => finish();
  overlay.addEventListener('click', finish);
  window.addEventListener('keydown', onKey);

  fadeTimer = setTimeout(finish, INTRO_DURATION_MS);

  return () => {
    if (removeTimer !== null) clearTimeout(removeTimer);
    finish();
  };
}
