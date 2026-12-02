"use client";

import dynamic from "next/dynamic";
import { useInView } from "motion/react";
import { Component, useRef, useState, type ReactNode } from "react";
import { useMediaQuery } from "./use-media-query";
import styles from "./motion-effects.module.css";

const ShaderCanvas = dynamic(() => import("./shader-canvas"), { ssr: false });

type ShaderEffect =
  | { effect: "water" | "distortion"; imageSrc: string; alt: string }
  | { effect: "liquid"; imageSrc?: undefined; alt?: undefined };

let webGLAvailable: boolean | undefined;

function supportsWebGL() {
  if (webGLAvailable === undefined) {
    try {
      const context = document.createElement("canvas").getContext("webgl2");
      webGLAvailable = Boolean(context);
      context?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webGLAvailable = false;
    }
  }
  return webGLAvailable;
}

class ShaderFallback extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Optional decoration. The original image stays in the DOM for accessibility and as a fallback. */
export function ShaderSurface({
  className,
  ...props
}: ShaderEffect & { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { amount: "some" });
  const enabled = useMediaQuery(
    "(min-width: 768px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  );
  const [hovered, setHovered] = useState(false);

  return (
    <div
      ref={ref}
      className={[styles.shaderSurface, className].filter(Boolean).join(" ")}
      onPointerEnter={(event) => {
        if (enabled && event.pointerType === "mouse")
          setHovered(supportsWebGL());
      }}
      onPointerLeave={() => setHovered(false)}
    >
      {props.imageSrc && (
        <img src={props.imageSrc} alt={props.alt} draggable={false} />
      )}
      {enabled && hovered && visible && (
        <div className={styles.shaderLayer} aria-hidden="true">
          <ShaderFallback>
            <ShaderCanvas effect={props.effect} imageSrc={props.imageSrc} />
          </ShaderFallback>
        </div>
      )}
    </div>
  );
}
