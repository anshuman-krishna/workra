import type { Page } from '@playwright/test';

export interface Worst {
  words: string;
  ratio: number;
}

// how well words stand out from whatever is behind them, a drawing for instance. axe only knows
// about colours in the stylesheet, so this takes a picture without the words and measures there.
export async function contrastOf(page: Page, selector: string): Promise<Worst[]> {
  const hide = await page.addStyleTag({
    content: `${selector} { color: transparent !important; text-decoration-color: transparent !important; transition: none !important; }`,
  });
  const picture = (await page.screenshot({ type: 'png' })).toString('base64');
  await hide.evaluate((style) => (style as unknown as HTMLStyleElement).remove());
  return page.evaluate(
    async ([selector, picture]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [image.width, image.height];
      const pen = canvas.getContext('2d', { willReadFrequently: true })!;
      const channel = (value: number) =>
        value <= 10.31475 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4;
      const light = (rgb: Uint8ClampedArray, at = 0) =>
        0.2126 * channel(rgb[at]) + 0.7152 * channel(rgb[at + 1]) + 0.0722 * channel(rgb[at + 2]);
      const scale = image.width / innerWidth;
      const found: { words: string; ratio: number }[] = [];
      const shown = (element: Element | null): number =>
        element ? Number(getComputedStyle(element).opacity) * shown(element.parentElement) : 1;
      for (const element of document.querySelectorAll(selector)) {
        // what is on its way in or out isn't there to be read
        if (shown(element) < 0.95) continue;
        pen.fillStyle = getComputedStyle(element).color;
        pen.fillRect(0, 0, 1, 1);
        const ink = light(pen.getImageData(0, 0, 1, 1).data);
        pen.drawImage(image, 0, 0);
        const range = document.createRange();
        range.selectNodeContents(element);
        const ratios: number[] = [];
        for (const box of range.getClientRects()) {
          const left = Math.max(0, box.left * scale);
          const top = Math.max(0, box.top * scale);
          const width = Math.min(image.width, box.right * scale) - left;
          const height = Math.min(image.height, box.bottom * scale) - top;
          if (width < 1 || height < 1) continue;
          const { data } = pen.getImageData(left, top, width, height);
          for (let at = 0; at < data.length; at += 4 * 7) {
            const behind = light(data, at);
            ratios.push((Math.max(ink, behind) + 0.05) / (Math.min(ink, behind) + 0.05));
          }
        }
        if (ratios.length === 0) continue;
        // a drawing has a little noise in it. one point in a hundred may be worse
        ratios.sort((a, b) => a - b);
        found.push({
          words: (element.textContent ?? '').trim().slice(0, 40),
          ratio: ratios[Math.floor(ratios.length / 100)],
        });
      }
      return found;
    },
    [selector, picture] as const,
  );
}
