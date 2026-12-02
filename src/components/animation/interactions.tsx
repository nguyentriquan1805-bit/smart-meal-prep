"use client";

import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from "motion/react";
import {
  useState,
  type ComponentPropsWithoutRef,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useMediaQuery } from "./use-media-query";
import styles from "./motion-effects.module.css";

type ButtonProps = ComponentPropsWithoutRef<"button">;
type SurfaceProps = { children: ReactNode; className?: string };

const spring = { stiffness: 300, damping: 28 };

function pointerOffset(event: PointerEvent<HTMLElement>) {
  const { left, top, width, height } =
    event.currentTarget.getBoundingClientRect();
  return {
    x: (event.clientX - left) / (width || 1) - 0.5,
    y: (event.clientY - top) / (height || 1) - 0.5,
  };
}

function usePointerMotion() {
  const enabled = useMediaQuery(
    "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  );
  const x = useSpring(0, spring);
  const y = useSpring(0, spring);
  const reset = () => {
    x.set(0);
    y.set(0);
  };
  return { enabled, x, y, reset };
}

export function MagneticButton({
  children,
  type = "button",
  onPointerMove,
  onPointerLeave,
  ...props
}: ButtonProps) {
  const { enabled, x, y, reset } = usePointerMotion();
  return (
    <button
      {...props}
      type={type}
      onPointerMove={(event) => {
        onPointerMove?.(event);
        if (!enabled || event.pointerType !== "mouse") return;
        const offset = pointerOffset(event);
        x.set(offset.x * 14);
        y.set(offset.y * 10);
      }}
      onPointerLeave={(event) => {
        reset();
        onPointerLeave?.(event);
      }}
    >
      <motion.span
        className={styles.magneticLabel}
        style={enabled ? { x, y } : undefined}
      >
        {children}
      </motion.span>
    </button>
  );
}

export function HoverTilt({ children, className }: SurfaceProps) {
  const { enabled, x, y, reset } = usePointerMotion();
  return (
    <div
      className={className}
      onPointerMove={(event) => {
        if (!enabled || event.pointerType !== "mouse") return;
        const offset = pointerOffset(event);
        x.set(-offset.y * 10);
        y.set(offset.x * 10);
      }}
      onPointerLeave={reset}
    >
      <motion.div
        style={
          enabled
            ? { rotateX: x, rotateY: y, transformPerspective: 600 }
            : undefined
        }
      >
        {children}
      </motion.div>
    </div>
  );
}

export function InteractiveBackground({ children, className }: SurfaceProps) {
  const enabled = useMediaQuery(
    "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
  );
  const x = useMotionValue("50%");
  const y = useMotionValue("50%");
  const background = useMotionTemplate`radial-gradient(circle at ${x} ${y}, color-mix(in srgb, var(--color-green, #0e8223) 14%, transparent), transparent min(50%, 16rem))`;
  return (
    <div
      className={[styles.interactive, className].filter(Boolean).join(" ")}
      onPointerMove={(event) => {
        if (!enabled || event.pointerType !== "mouse") return;
        const offset = pointerOffset(event);
        x.set(`${(offset.x + 0.5) * 100}%`);
        y.set(`${(offset.y + 0.5) * 100}%`);
      }}
    >
      {enabled && (
        <motion.div
          aria-hidden="true"
          className={styles.spotlight}
          style={{ background }}
        />
      )}
      {children}
    </div>
  );
}

export function RippleButton({
  children,
  className,
  type = "button",
  onClick,
  ...props
}: ButtonProps) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", true);
  const [ripple, setRipple] = useState<{
    id: number;
    x: number;
    y: number;
    size: number;
  }>();
  return (
    <button
      {...props}
      type={type}
      className={[styles.rippleButton, className].filter(Boolean).join(" ")}
      onClick={(event) => {
        onClick?.(event);
        if (reduced || event.defaultPrevented) return;
        const { left, top, width, height } =
          event.currentTarget.getBoundingClientRect();
        const x = event.detail === 0 ? width / 2 : event.clientX - left;
        const y = event.detail === 0 ? height / 2 : event.clientY - top;
        const size =
          2 * Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
        setRipple((current) => ({ id: (current?.id ?? 0) + 1, x, y, size }));
      }}
    >
      {children}
      {!reduced && ripple && (
        <span
          key={ripple.id}
          aria-hidden="true"
          className={styles.ripple}
          style={
            {
              "--ripple-x": `${ripple.x}px`,
              "--ripple-y": `${ripple.y}px`,
              "--ripple-size": `${ripple.size}px`,
            } as CSSProperties
          }
          onAnimationEnd={() => setRipple(undefined)}
        />
      )}
    </button>
  );
}
