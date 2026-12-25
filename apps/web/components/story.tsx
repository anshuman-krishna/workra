'use client';

import clsx from 'clsx';
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { Rooms } from '@/scene/rooms';
import { beyond, LAST, sheetFrom, wordsAt, type Screen, type View } from '@/scene/walk';
import css from './story.module.css';

const ABOVE = '(max-width: 860px), (max-aspect-ratio: 9/10)';

export const Stop = ({ title, opening, children }: { title?: string; opening?: boolean; children: ReactNode }) => (
  <section data-stop className={clsx(css.stop, opening && css.opening)}>
    <div className={css.pinned}>
      {opening ? (
        <div>{children}</div>
      ) : (
        <div className="max-w-[40ch] text-lg min-[861px]:max-w-[min(40ch,38vw)]">
          <h2 className="mb-4 !text-3xl min-[861px]:!text-4xl">{title}</h2>
          {children}
        </div>
      )}
    </div>
  </section>
);

// what the walk depends on besides webgl. on a low screen, a phone on its side or a page made four
// times as big, words and rooms don't fit above each other
const ROOMY = '(min-height: 520px)';
const CALM = '(prefers-reduced-motion: reduce)';
const wayOf = () => (!matchMedia(ROOMY).matches ? 'none' : matchMedia(CALM).matches ? 'still' : 'live');
const follow = (changed: () => void) => {
  const both = [ROOMY, CALM].map((query) => matchMedia(query));
  both.forEach((query) => query.addEventListener('change', changed));
  return () => both.forEach((query) => query.removeEventListener('change', changed));
};

// a walk through the rooms, with words on the way and the statement at the end. without webgl it
// is a page like any other. whoever asked for less motion, or has no graphics chip, gets one still
// picture per stop.
export function Story({ names, sheet, children }: { names: readonly string[]; sheet: ReactNode; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLCanvasElement>(null);
  const hang = useRef<HTMLDivElement>(null);
  const figure = useRef<HTMLDivElement>(null);

  const way = useSyncExternalStore(follow, wayOf, () => 'none');

  useEffect(() => {
    if (way === 'none') return;
    const [story, canvas, wall, paper] = [root.current!, stage.current!, hang.current!, figure.current!];
    const ends = new AbortController();
    const { signal } = ends;
    const above = matchMedia(ABOVE);
    const stops = [...story.querySelectorAll<HTMLElement>('[data-stop]')];
    const pinned = stops.map((stop) => stop.firstElementChild as HTMLElement);
    let rooms: Rooms | null = null;
    // how far down the page each stop is
    let places: number[] = [];
    let screen: Screen | null = null;

    const plain = () => {
      ends.abort();
      observer.disconnect();
      rooms?.destroy();
      rooms = null;
      delete story.dataset.scene;
      delete story.dataset.drawn;
      paper.style.transform = '';
      for (const words of pinned) words.style.opacity = '';
    };

    const show = (at: number) => {
      pinned.forEach((words, stop) => {
        const much = wordsAt(stop, at);
        words.style.opacity = `${much}`;
        words.toggleAttribute('data-gone', much < 0.5);
      });
    };

    const moved = (view: View, at: number) => {
      if (story.dataset.scene !== 'live' || !screen) return;
      show(at);
      const { left, top, width } = sheetFrom(view, screen);
      const own = wall.getBoundingClientRect();
      const base = canvas.getBoundingClientRect();
      const size = width / screen.sheet.width;
      const full = Math.abs(size - 1) < 0.001;
      const x = left + base.left - own.left - paper.offsetLeft;
      const y = top + base.top - own.top - paper.offsetTop;
      paper.style.transform = full ? `translate(${Math.round(x)}px, ${Math.round(y)}px)` : `translate(${x}px, ${y}px) scale(${size})`;
      story.toggleAttribute('data-near', size > 0.6);
    };

    const scrolled = () => {
      const top = scrollY;
      let from = 0;
      while (from < LAST - 1 && top > places[from + 1]) from += 1;
      const way = Math.min(1, Math.max(0, (top - places[from]) / Math.max(1, places[from + 1] - places[from])));
      const at = from + way;
      if (rooms?.still) show(at);
      rooms?.go(at, Math.max(0, top - places[LAST]));
    };

    const measure = () => {
      const sheetBox = paper.firstElementChild as HTMLElement;
      const words = pinned.map((one) => one.firstElementChild!.getBoundingClientRect());
      // somebody's letters are so big that one stop is more than a screen
      if (words.some(({ height }) => height > innerHeight * 0.86)) return plain();
      screen = {
        width: canvas.clientWidth,
        height: canvas.clientHeight,
        beside: !above.matches,
        wordsEnd: words[0].bottom - pinned[0].getBoundingClientRect().top,
        sheet: { width: sheetBox.offsetWidth, height: sheetBox.offsetHeight },
      };
      const rest = beyond(screen);
      story.style.setProperty('--beyond', `${rest}px`);
      // words stay where they are for a while. the first ones from the start, the others are read
      // halfway through that
      places = stops.map((stop, index) => stop.offsetTop + (index === 0 ? 0 : (stop.offsetHeight - innerHeight) / 2));
      places.push(story.offsetHeight - innerHeight - rest);
      places = places.map((place) => place + story.offsetTop);
      rooms?.fit(screen);
      scrolled();
    };
    const observer = new ResizeObserver(measure);

    const settle = (still: boolean) => {
      story.dataset.scene = still ? 'still' : 'live';
      if (still) paper.style.transform = '';
    };

    const start = async () => {
      if (!('OffscreenCanvas' in window) || !('WebGL2RenderingContext' in window)) return;
      settle(way === 'still');
      try {
        const { createRooms } = await import('@/scene/rooms');
        const made = await createRooms(canvas, names, {
          calm: way === 'still',
          moved,
          tired() {
            settle(true);
            measure();
          },
        });
        if (signal.aborted) return made?.destroy();
        if (!made) return plain();
        rooms = made;
        settle(made.still);
      } catch (error) {
        console.error(error);
        return plain();
      }
      measure();
      if (signal.aborted) return;
      story.dataset.drawn = '';
      observer.observe(canvas);
      observer.observe(paper);
      addEventListener('scroll', scrolled, { passive: true, signal });
      // a phone short of memory takes the drawing away. the words were never on it
      canvas.addEventListener('webglcontextlost', plain, { signal });
    };
    void start();
    return plain;
  }, [names, way]);

  return (
    <div ref={root} className={css.story}>
      <div className={css.behind} aria-hidden="true">
        <canvas ref={stage} className={css.stage} />
      </div>
      {children}
      <div className={css.approach} />
      <div ref={hang} className={css.hang}>
        <div ref={figure} className={css.sheet}>
          {sheet}
        </div>
      </div>
    </div>
  );
}
