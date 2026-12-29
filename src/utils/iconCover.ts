/** Premultiplied RGBA from 0 to 255, so transparent pixels never lend their color to the visible ones. */
export interface IconPixels {
  data: Float32Array;
  width: number;
  height: number;
}

/** What stands behind art without a background of its own. */
export type CoverBackdrop = "none" | "dark" | "light";

export interface IconCover {
  image: ImageData;
  backdrop: CoverBackdrop;
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Square {
  x: number;
  y: number;
  size: number;
}

interface CubicFilter {
  b: number;
  c: number;
}

type RowColors = Float32Array;
type Fold = (accumulated: number, value: number) => number;

const COVER_HEIGHT = 288;
const COVER_WIDTH = 432;
const CHANNELS = 4;
const ALPHA = 3;
const VISIBLE_ALPHA = 16;
const SOLID_ALPHA = 250;
const PLATE_ALPHA = 200;
/** Trims the outline and the rounded edge most plates have. */
const PLATE_CROP = 0.95;
const ART_MARGIN = 1.2;

const MITCHELL: CubicFilter = { b: 1 / 3, c: 1 / 3 };
const B_SPLINE: CubicFilter = { b: 1, c: 0 };

const SHARPEN_FROM_SCALE = 1.2;
const SHARPEN_PASSES = 3;
const SHARPEN_AMOUNT = 0.9;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

const visibleBounds = ({ data, width, height }: IconPixels): Bounds | null => {
  const bounds: Bounds = { left: width, top: height, right: -1, bottom: -1 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * CHANNELS + ALPHA] < VISIBLE_ALPHA) continue;
      bounds.left = Math.min(bounds.left, x);
      bounds.right = Math.max(bounds.right, x);
      bounds.top = Math.min(bounds.top, y);
      bounds.bottom = Math.max(bounds.bottom, y);
    }
  }
  return bounds.right < 0 ? null : bounds;
};

/** Whether the art is drawn over its own background. Only the middle of each side counts, as corners may be round. */
const isPlate = ({ data, width }: IconPixels, { left, top, right, bottom }: Bounds) => {
  const inset = Math.round((right - left) * 0.03);
  const isOpaque = (x: number, y: number) =>
    data[(y * width + x) * CHANNELS + ALPHA] >= PLATE_ALPHA;
  let opaque = 0;
  let probes = 0;
  for (let position = 0.3; position <= 0.7; position += 0.02) {
    const x = Math.round(left + (right - left) * position);
    const y = Math.round(top + (bottom - top) * position);
    const sides = [
      isOpaque(x, top + inset),
      isOpaque(x, bottom - inset),
      isOpaque(left + inset, y),
      isOpaque(right - inset, y),
    ];
    probes += sides.length;
    opaque += sides.filter(Boolean).length;
  }
  return opaque / probes > 0.95;
};

const squareAround = ({ left, top, right, bottom }: Bounds, scale: number): Square => {
  const size = (Math.max(right - left, bottom - top) + 1) * scale;
  return { x: (left + right + 1 - size) / 2, y: (top + bottom + 1 - size) / 2, size };
};

const cubicWeight = (offset: number, { b, c }: CubicFilter) => {
  const d = Math.abs(offset);
  if (d < 1) {
    return ((12 - 9 * b - 6 * c) * d ** 3 + (-18 + 12 * b + 6 * c) * d ** 2 + 6 - 2 * b) / 6;
  }
  if (d < 2) {
    return (
      ((-b - 6 * c) * d ** 3 + (6 * b + 30 * c) * d ** 2 + (-12 * b - 48 * c) * d + 8 * b + 24 * c) / 6
    );
  }
  return 0;
};

/** The source samples each target position reads. Outside the image counts as transparent. */
const cubicSamples = (origin: number, scale: number, target: number, limit: number, filter: CubicFilter) => {
  const center = origin + (target + 0.5) * scale - 0.5;
  const first = Math.floor(center) - 1;
  return [first, first + 1, first + 2, first + 3]
    .filter((index) => index >= 0 && index < limit)
    .map((index) => ({ index, weight: cubicWeight(center - index, filter) }));
};

const resample = (source: IconPixels, area: Square, size: number, filter: CubicFilter): IconPixels => {
  const scale = area.size / size;
  const rowLength = size * CHANNELS;
  const rows = new Float32Array(rowLength * source.height);
  for (let x = 0; x < size; x++) {
    for (const { index, weight } of cubicSamples(area.x, scale, x, source.width, filter)) {
      for (let y = 0; y < source.height; y++) {
        const from = (y * source.width + index) * CHANNELS;
        const to = y * rowLength + x * CHANNELS;
        for (let channel = 0; channel < CHANNELS; channel++) {
          rows[to + channel] += source.data[from + channel] * weight;
        }
      }
    }
  }
  const data = new Float32Array(rowLength * size);
  for (let y = 0; y < size; y++) {
    for (const { index, weight } of cubicSamples(area.y, scale, y, source.height, filter)) {
      for (let i = 0; i < rowLength; i++) data[y * rowLength + i] += rows[index * rowLength + i] * weight;
    }
  }
  return { data, width: size, height: size };
};

const foldLines = (
  values: Float32Array,
  lines: number,
  lineStride: number,
  length: number,
  stride: number,
  radius: number,
  fold: Fold,
) => {
  const result = new Float32Array(values.length);
  for (let line = 0; line < lines; line++) {
    for (let channel = 0; channel < CHANNELS; channel++) {
      const start = line * lineStride + channel;
      for (let i = 0; i < length; i++) {
        let accumulated = values[start + clamp(i - radius, 0, length - 1) * stride];
        for (let j = i - radius + 1; j <= i + radius; j++) {
          accumulated = fold(accumulated, values[start + clamp(j, 0, length - 1) * stride]);
        }
        result[start + i * stride] = accumulated;
      }
    }
  }
  return result;
};

/** Combines the square of `radius` around every pixel, one axis at a time. */
const foldAround = ({ data, width, height }: IconPixels, radius: number, fold: Fold) => {
  const rowLength = width * CHANNELS;
  const horizontal = foldLines(data, height, rowLength, width, CHANNELS, radius, fold);
  return foldLines(horizontal, width, CHANNELS, height, rowLength, radius, fold);
};

const lowest: Fold = (accumulated, value) => (value < accumulated ? value : accumulated);
const highest: Fold = (accumulated, value) => (value > accumulated ? value : accumulated);
const sum: Fold = (accumulated, value) => accumulated + value;

const blur = (image: IconPixels, radius: number) => {
  const area = (radius * 2 + 1) ** 2;
  return foldAround(image, radius, sum).map((value) => value / area);
};

/**
 * Enlarges with a soft filter, which leaves no stair steps, then sharpens what it blurred. Every value stays
 * between the ones around it in the original, so the sharpening adds no halo.
 */
const enlarge = (source: IconPixels, area: Square, size: number): IconPixels => {
  const scale = size / area.size;
  const plain = resample(source, area, size, MITCHELL);
  if (scale < SHARPEN_FROM_SCALE) return plain;

  const reach = Math.round(scale * 1.3);
  const low = foldAround(plain, reach, lowest);
  const high = foldAround(plain, reach, highest);
  const radius = Math.max(1, Math.round(scale / 2));
  const result = resample(source, area, size, B_SPLINE);
  for (let pass = 0; pass < SHARPEN_PASSES; pass++) {
    const soft = blur({ ...result, data: blur(result, radius) }, radius);
    result.data = result.data.map((value, i) =>
      clamp(value + (value - soft[i]) * SHARPEN_AMOUNT, low[i], high[i]),
    );
  }
  return result;
};

/** Background color of the plate along one side. The median ignores art that touches the edge. */
const plateSideColors = ({ data, width, height }: IconPixels, side: "left" | "right"): RowColors => {
  const inset = Math.round(width * 0.02);
  const pixel = (x: number, y: number) =>
    (y * width + (side === "left" ? x : width - 1 - x)) * CHANNELS;
  const samples: number[] = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width / 2 && data[pixel(x, y) + ALPHA] < SOLID_ALPHA) x++;
    samples.push(x < width / 2 ? pixel(x + inset, y) : -1);
  }
  const reach = Math.round(height / 4);
  const colors = new Float32Array(height * 3);
  for (let y = 0; y < height; y++) {
    const nearby = samples.slice(Math.max(0, y - reach), y + reach + 1).filter((from) => from >= 0);
    for (let channel = 0; channel < 3; channel++) {
      const values = nearby.map((from) => data[from + channel]).sort((a, b) => a - b);
      colors[y * 3 + channel] = values[values.length >> 1] ?? 0;
    }
  }
  return colors;
};

/** How much of the art stays at each pixel: none on the rounded corners, and less as it reaches the right edge. */
const plateMask = (art: IconPixels) => {
  const solid = art.data.map((_, i) => (art.data[i - (i % CHANNELS) + ALPHA] >= SOLID_ALPHA ? 1 : 0));
  const eroded = foldAround({ ...art, data: solid }, Math.round(art.width * 0.035), lowest);
  const soft = blur({ ...art, data: eroded }, Math.round(art.width * 0.015));
  const fade = art.width * 0.2;
  return (x: number, y: number) =>
    soft[(y * art.width + x) * CHANNELS] * Math.min(1, (art.width - x) / fade);
};

/** Art with its own background, which goes on to the end of the cover. */
const composePlate = (art: IconPixels): IconCover => {
  const image = new ImageData(COVER_WIDTH, COVER_HEIGHT);
  const left = plateSideColors(art, "left");
  const right = plateSideColors(art, "right");
  const mask = plateMask(art);
  for (let y = 0; y < COVER_HEIGHT; y++) {
    for (let x = 0; x < COVER_WIDTH; x++) {
      const to = (y * COVER_WIDTH + x) * CHANNELS;
      const from = (y * art.width + x) * CHANNELS;
      const kept = x < art.width ? mask(x, y) : 0;
      const side = x < art.width / 2 ? left : right;
      for (let channel = 0; channel < 3; channel++) {
        const color = side[y * 3 + channel];
        image.data[to + channel] = kept > 0 ? color + (art.data[from + channel] - color) * kept : color;
      }
      image.data[to + ALPHA] = 255;
    }
  }
  return { image, backdrop: "none" };
};

const composeArt = (art: IconPixels): IconCover => {
  const image = new ImageData(COVER_WIDTH, COVER_HEIGHT);
  let light = 0;
  let coverage = 0;
  for (let y = 0; y < art.height; y++) {
    for (let x = 0; x < art.width; x++) {
      const from = (y * art.width + x) * CHANNELS;
      const alpha = art.data[from + ALPHA];
      if (alpha <= 0) continue;
      const [red, green, blue] = art.data.subarray(from, from + 3);
      image.data.set(
        [(red * 255) / alpha, (green * 255) / alpha, (blue * 255) / alpha, alpha],
        (y * COVER_WIDTH + x) * CHANNELS,
      );
      light += 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      coverage += alpha;
    }
  }
  return { image, backdrop: light / Math.max(1, coverage) > 0.4 ? "dark" : "light" };
};

/** Turns a small square icon into the wide image of a card, or null when the icon is empty. */
export const composeIconCover = (icon: IconPixels): IconCover | null => {
  const bounds = visibleBounds(icon);
  if (!bounds) return null;
  return isPlate(icon, bounds)
    ? composePlate(enlarge(icon, squareAround(bounds, PLATE_CROP), COVER_HEIGHT))
    : composeArt(enlarge(icon, squareAround(bounds, ART_MARGIN), COVER_HEIGHT));
};
