import { assetUrl } from './assets';
import { el, prefersReducedMotion, trapTabKey } from './dom';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  age: number;
  color: string;
  angle: number;
  spin: number;
  frame: number;
}

export interface Celebration {
  play(count: number): void;
}

function startParticles(canvas: HTMLCanvasElement, spriteUrl: string | null): () => void {
  const context = canvas.getContext('2d');
  if (context === null) {
    return () => undefined;
  }

  const styles = window.getComputedStyle(document.documentElement);
  const palette = ['--neon-lime', '--neon-cyan', '--neon-magenta'].map((name) => {
    const value = styles.getPropertyValue(name).trim();
    return value.length > 0 ? value : '#ffffff';
  });

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width === 0 || height === 0) {
    return () => undefined;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  context.setTransform(dpr, 0, 0, dpr, 0, 0);

  const centerX = width / 2;
  const centerY = height * 0.45;
  const particles: Particle[] = Array.from({ length: 120 }, (_, index) => {
    const angle = (Math.PI * 2 * index) / 120 + Math.random() * 0.09;
    const speed = 140 + Math.random() * 380;
    return {
      x: centerX,
      y: centerY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 4 + Math.random() * 10,
      life: 1.2 + Math.random() * 1.1,
      age: 0,
      color: palette[index % palette.length] ?? '#ffffff',
      angle: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 6,
      frame: Math.floor(Math.random() * 16),
    };
  });

  const sprite = spriteUrl === null ? null : new Image();
  if (sprite !== null && spriteUrl !== null) {
    sprite.src = spriteUrl;
  }

  let raf = 0;
  let last = performance.now();
  let elapsed = 0;
  let stopped = false;
  const gravity = 260;

  const draw = (now: number): void => {
    const delta = Math.min((now - last) / 1000, 0.05);
    last = now;
    elapsed += delta;
    context.clearRect(0, 0, width, height);

    for (const particle of particles) {
      particle.age += delta;
      const progress = particle.age / particle.life;
      if (progress >= 1) {
        continue;
      }
      particle.vy += gravity * delta;
      particle.x += particle.vx * delta;
      particle.y += particle.vy * delta;
      particle.angle += particle.spin * delta;

      context.globalAlpha = 1 - progress;
      if (sprite !== null && sprite.complete && sprite.naturalWidth > 0) {
        const side = particle.size * 2.4;
        const cell = sprite.naturalWidth / 4;
        const column = particle.frame % 4;
        const row = Math.floor(particle.frame / 4);
        context.drawImage(
          sprite,
          column * cell,
          row * cell,
          cell,
          cell,
          particle.x - side / 2,
          particle.y - side / 2,
          side,
          side,
        );
      } else {
        context.save();
        context.translate(particle.x, particle.y);
        context.rotate(particle.angle);
        context.fillStyle = particle.color;
        context.shadowColor = particle.color;
        context.shadowBlur = 14;
        context.beginPath();
        context.arc(0, 0, particle.size * 0.34, 0, Math.PI * 2);
        context.fill();
        context.restore();
      }
    }

    context.globalAlpha = 1;
    if (!stopped && elapsed < 2.6) {
      raf = window.requestAnimationFrame(draw);
    }
  };

  raf = window.requestAnimationFrame(draw);

  return () => {
    stopped = true;
    window.cancelAnimationFrame(raf);
    context.clearRect(0, 0, width, height);
  };
}

/** Overlay di celebrazione: flash, BINGO lettera per lettera, particelle canvas. */
export function createCelebration(host: HTMLElement): Celebration {
  const overlay = el('div', 'celebration');
  overlay.tabIndex = -1;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'celebration-count');
  overlay.setAttribute('aria-hidden', 'true');

  const flash = el('div', 'celebration__flash');
  flash.setAttribute('aria-hidden', 'true');

  const canvas = document.createElement('canvas');
  canvas.className = 'celebration__canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const content = el('div', 'celebration__content');
  const trophy = el('div', 'celebration__trophy');
  trophy.setAttribute('aria-hidden', 'true');

  const word = el('p', 'celebration__word');
  word.setAttribute('aria-hidden', 'true');
  Array.from('BINGO').forEach((letter, index) => {
    const node = el('span', 'celebration__letter', letter);
    node.style.setProperty('--letter', String(index));
    word.append(node);
  });

  const countNode = el('p', 'celebration__count', 'BINGO ×1');
  countNode.id = 'celebration-count';
  const lineNode = el('p', 'celebration__line', 'Cinque di fila. Continua così.');

  content.append(trophy, word, countNode, lineNode);
  overlay.append(flash, canvas, content);
  host.append(overlay);

  let timers: number[] = [];
  let stopParticles: (() => void) | null = null;
  let previousFocus: HTMLElement | null = null;
  let playing = false;

  const clearTimers = (): void => {
    for (const timer of timers) {
      window.clearTimeout(timer);
    }
    timers = [];
  };

  const later = (callback: () => void, delay: number): void => {
    timers.push(window.setTimeout(callback, delay));
  };

  const reset = (): void => {
    clearTimers();
    if (stopParticles !== null) {
      stopParticles();
      stopParticles = null;
    }
    overlay.classList.remove('is-open', 'is-letters', 'is-content', 'is-reduced');
    overlay.setAttribute('aria-hidden', 'true');
  };

  const close = (): void => {
    if (!playing) {
      return;
    }
    playing = false;
    reset();
    if (previousFocus !== null) {
      previousFocus.focus({ preventScroll: true });
      previousFocus = null;
    }
  };

  overlay.addEventListener('click', close);
  overlay.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    trapTabKey(overlay, event);
  });

  const play = (count: number): void => {
    if (playing) {
      reset();
    }
    playing = true;
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    countNode.textContent = `BINGO ×${count}`;
    overlay.classList.add('is-open');
    overlay.setAttribute('aria-hidden', 'false');
    overlay.focus({ preventScroll: true });

    const reduced = prefersReducedMotion();
    overlay.classList.toggle('is-reduced', reduced);

    if (reduced) {
      overlay.classList.add('is-content');
      later(close, 2800);
      return;
    }

    later(() => {
      overlay.classList.add('is-letters');
    }, 60);
    later(() => {
      overlay.classList.add('is-content');
    }, 1000);
    later(() => {
      const sprite = assetUrl('sparks');
      stopParticles = startParticles(canvas, sprite);
    }, 180);
    later(() => {
      if (stopParticles !== null) {
        stopParticles();
        stopParticles = null;
      }
    }, 2500);
    later(close, 2800);
  };

  return { play };
}
