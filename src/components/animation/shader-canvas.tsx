"use client";

import {
  LensDistortion,
  LiquidMetal,
  Water,
} from "@paper-design/shaders-react";

const canvas = {
  width: "100%",
  height: "100%",
  maxPixelCount: 600_000,
  minPixelRatio: 1,
};

export default function ShaderCanvas({
  effect,
  imageSrc,
}: {
  effect: "water" | "distortion" | "liquid";
  imageSrc?: string;
}) {
  if (effect === "water") {
    return (
      <Water
        {...canvas}
        image={imageSrc}
        fit="cover"
        speed={0.32}
        waves={0.22}
        highlights={0.16}
        caustic={0.18}
        layering={0.12}
      />
    );
  }
  if (effect === "distortion") {
    return (
      <LensDistortion
        {...canvas}
        image={imageSrc}
        fit="cover"
        speed={0.24}
        lensBulge={0.18}
        swirl={0.12}
        dispersion={0.05}
      />
    );
  }
  return (
    <LiquidMetal
      {...canvas}
      shape="none"
      speed={0.24}
      colorTint="#8b9014"
      colorBack="#ffefd4"
      distortion={0.18}
    />
  );
}
