import { useEffect, useState } from "react";
import { composeIconCover, type CoverBackdrop, type IconPixels } from "../utils/iconCover";

export interface IconCoverImage {
  url: string;
  backdrop: CoverBackdrop;
}

/** Larger sources gain nothing on a card and would only take longer to read. */
const MAX_SOURCE_SIZE = 512;

const covers = new Map<string, Promise<IconCoverImage>>();
let lastCover: Promise<unknown> = Promise.resolve();

const nextTask = () => new Promise<void>((resolve) => window.setTimeout(resolve));

const createCanvas = (width: number, height: number) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas 2D unavailable");
  return { canvas, context };
};

const readPixels = async (iconUrl: string): Promise<IconPixels> => {
  const image = new Image();
  image.src = iconUrl;
  await image.decode();
  const scale = Math.min(1, MAX_SOURCE_SIZE / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const { context } = createCanvas(width, height);
  context.drawImage(image, 0, 0, width, height);
  const { data } = context.getImageData(0, 0, width, height);
  const pixels = Float32Array.from(data, (value, i) => (i % 4 === 3 ? value : (value * data[i | 3]) / 255));
  return { data: pixels, width, height };
};

const createCover = async (iconUrl: string): Promise<IconCoverImage> => {
  await nextTask();
  const cover = composeIconCover(await readPixels(iconUrl));
  if (!cover) return { url: iconUrl, backdrop: "none" };
  const { canvas, context } = createCanvas(cover.image.width, cover.image.height);
  context.putImageData(cover.image, 0, 0);
  return { url: canvas.toDataURL(), backdrop: cover.backdrop };
};

/** One at a time, so a long list of plugins never holds the window. */
const loadCover = (iconUrl: string) => {
  const known = covers.get(iconUrl);
  if (known) return known;
  const cover = lastCover
    .then(() => createCover(iconUrl))
    .catch((): IconCoverImage => ({ url: iconUrl, backdrop: "none" }));
  lastCover = cover;
  covers.set(iconUrl, cover);
  return cover;
};

/** Card image made from a small icon, or null while it is being made. */
export function useIconCover(iconUrl: string | null): IconCoverImage | null {
  const [loaded, setLoaded] = useState<{ iconUrl: string; cover: IconCoverImage } | null>(null);

  useEffect(() => {
    if (!iconUrl) return;
    let active = true;
    void loadCover(iconUrl).then((cover) => {
      if (active) setLoaded({ iconUrl, cover });
    });
    return () => {
      active = false;
    };
  }, [iconUrl]);

  return loaded && loaded.iconUrl === iconUrl ? loaded.cover : null;
}
