const PX_LENGTH = /^(-?\d*\.?\d+)px$/;
const SCALED_PROPERTIES = new Set(["font-size", "line-height", "--tw-leading"]);

export const TEXT_SCALE_VARIABLE = "--ui-text-scale";

export function scalePxLength(value, variable = TEXT_SCALE_VARIABLE) {
  const match = PX_LENGTH.exec(value.trim());
  if (!match) return null;
  return `calc(${match[1]}px * var(${variable}, 1))`;
}

export function textScalePostcssPlugin(options = {}) {
  const variable = options.variable ?? TEXT_SCALE_VARIABLE;
  return {
    postcssPlugin: "unreal-build-studio-text-scale",
    Declaration(decl) {
      if (!SCALED_PROPERTIES.has(decl.prop)) return;
      const scaled = scalePxLength(decl.value, variable);
      if (scaled) decl.value = scaled;
    },
  };
}
textScalePostcssPlugin.postcss = true;
