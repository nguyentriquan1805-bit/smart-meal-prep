"use client";

import { type ReactNode, useRef, useState } from "react";
import {
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";

const EDITORIAL_EASE = [0.22, 1, 0.36, 1] as const;

export function ReadingProgressBar() {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 280,
    damping: 32,
    restDelta: 0.001,
  });

  if (prefersReducedMotion) return null;

  return (
    <motion.div
      className="ap-reading-progress"
      style={{ scaleX }}
      aria-hidden="true"
    />
  );
}

export function SmartHeaderShell({
  children,
  forceVisible = false,
}: {
  children: ReactNode;
  forceVisible?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);

  useMotionValueEvent(scrollY, "change", (latest) => {
    if (prefersReducedMotion || forceVisible) {
      if (hidden) setHidden(false);
      return;
    }
    const previous = scrollY.getPrevious() ?? 0;
    if (latest > 140 && latest > previous + 4) {
      setHidden(true);
    } else if (latest < previous - 4 || latest <= 140) {
      setHidden(false);
    }
  });

  return (
    <motion.header
      className="ap-header-wrap"
      initial={false}
      animate={
        prefersReducedMotion || forceVisible
          ? { y: 0, opacity: 1 }
          : hidden
            ? { y: -110, opacity: 0 }
            : { y: 0, opacity: 1 }
      }
      transition={{ duration: 0.28, ease: EDITORIAL_EASE }}
    >
      {children}
    </motion.header>
  );
}

export function CulinarySteam({ className }: { className?: string }) {
  const prefersReducedMotion = useReducedMotion();
  const wisps = [
    { d: "M12 30 C9 23, 15 17, 11 9", delay: 0 },
    { d: "M24 32 C27 24, 21 16, 25 7", delay: 0.7 },
    { d: "M36 29 C33 22, 39 16, 35 10", delay: 1.3 },
  ];

  return (
    <svg
      className={className ? `ap-culinary-steam ${className}` : "ap-culinary-steam"}
      width="48"
      height="36"
      viewBox="0 0 48 36"
      fill="none"
      aria-hidden="true"
    >
      {wisps.map((wisp, index) =>
        prefersReducedMotion ? (
          <path
            key={index}
            d={wisp.d}
            stroke="#2B2118"
            strokeOpacity="0.16"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        ) : (
          <motion.path
            key={index}
            d={wisp.d}
            stroke="#2B2118"
            strokeWidth="1.6"
            strokeLinecap="round"
            initial={{ opacity: 0, y: 4 }}
            animate={{
              opacity: [0, 0.16, 0.16, 0],
              y: [4, -4, -10, -14],
            }}
            transition={{
              duration: 3.2,
              delay: wisp.delay,
              repeat: Infinity,
              ease: "easeInOut",
            }}
          />
        ),
      )}
    </svg>
  );
}

export function TactileFrame({
  children,
  className,
  restingRotate = 0,
}: {
  children: ReactNode;
  className?: string;
  restingRotate?: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const sheenX = useMotionValue(50);
  const sheenY = useMotionValue(50);
  const [hovered, setHovered] = useState(false);

  const rotateX = useSpring(rawX, { stiffness: 260, damping: 22 });
  const rotateY = useSpring(rawY, { stiffness: 260, damping: 22 });
  const rotateZ = useSpring(restingRotate, { stiffness: 260, damping: 22 });

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (prefersReducedMotion || e.pointerType !== "mouse" || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rawX.set((0.5 - py) * 6);
    rawY.set((px - 0.5) * 6);
    sheenX.set(px * 100);
    sheenY.set(py * 100);
  }

  function handlePointerEnter() {
    setHovered(true);
    if (!prefersReducedMotion && restingRotate !== 0) {
      rotateZ.set(0);
    }
  }

  function handlePointerLeave() {
    setHovered(false);
    rawX.set(0);
    rawY.set(0);
    if (!prefersReducedMotion && restingRotate !== 0) {
      rotateZ.set(restingRotate);
    }
  }

  const sheenBg = useTransform(
    [sheenX, sheenY],
    ([x, y]) =>
      `radial-gradient(circle at ${x}% ${y}%, rgba(255, 250, 235, 0.34), transparent 62%)`,
  );

  if (prefersReducedMotion) {
    return (
      <div
        className={className}
        style={restingRotate ? { transform: `rotate(${restingRotate}deg)` } : undefined}
      >
        {children}
      </div>
    );
  }

  return (
    <motion.div
      ref={ref}
      className={className ? `ap-tactile-wrap ${className}` : "ap-tactile-wrap"}
      data-hovered={hovered ? "true" : "false"}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      style={{
        transformPerspective: 900,
        rotateX,
        rotateY,
        rotateZ,
      }}
    >
      {children}
      <motion.div
        className="ap-tactile-sheen"
        aria-hidden="true"
        style={{
          background: sheenBg,
          opacity: hovered ? 1 : 0,
        }}
      />
    </motion.div>
  );
}

export function KitchenDial({ className }: { className?: string }) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const outerRotate = useTransform(scrollYProgress, [0, 1], [0, 180]);
  const innerRotate = useTransform(scrollYProgress, [0, 1], [0, -180]);

  return (
    <div ref={ref} style={{ display: "inline-flex" }} aria-hidden="true">
      <svg
        className={className}
        width="84"
        height="84"
        viewBox="0 0 84 84"
        fill="none"
      >
        <motion.g
          style={
            prefersReducedMotion
              ? undefined
              : { rotate: outerRotate, transformOrigin: "42px 42px" }
          }
        >
          <circle
            cx="42"
            cy="42"
            r="39"
            stroke="currentColor"
            strokeDasharray="3 4"
            opacity=".55"
          />
          <path
            d="M42 1v5m0 72v5M1 42h5m72 0h5"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </motion.g>
        <motion.g
          style={
            prefersReducedMotion
              ? undefined
              : { rotate: innerRotate, transformOrigin: "42px 42px" }
          }
        >
          <circle
            cx="42"
            cy="42"
            r="26"
            stroke="var(--color-green)"
            strokeWidth="8"
            strokeDasharray="135 28"
            strokeLinecap="round"
          />
        </motion.g>
        <motion.circle
          cx="42"
          cy="42"
          r="10"
          fill="var(--color-red)"
          animate={
            prefersReducedMotion
              ? undefined
              : { scale: [1, 1.14, 1] }
          }
          transition={{
            duration: 2.4,
            repeat: Infinity,
            ease: "easeInOut",
          }}
          style={{ transformOrigin: "42px 42px" }}
        />
      </svg>
    </div>
  );
}

export function StepTrackLine() {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) {
    return <div className="ap-steps-track-line" aria-hidden="true" />;
  }
  return (
    <motion.div
      className="ap-steps-track-line"
      aria-hidden="true"
      initial={{ scaleX: 0 }}
      whileInView={{ scaleX: 1 }}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration: 0.75, ease: EDITORIAL_EASE }}
      style={{ transformOrigin: "left" }}
    />
  );
}

export function StepStampBadge({
  children,
  delay = 0,
}: {
  children: ReactNode;
  delay?: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) {
    return <span className="ap-step-num">{children}</span>;
  }
  return (
    <motion.span
      className="ap-step-num"
      initial={{ scale: 1.35, opacity: 0 }}
      whileInView={{ scale: 1, opacity: 1 }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        type: "spring",
        stiffness: 360,
        damping: 20,
        delay,
      }}
    >
      {children}
    </motion.span>
  );
}

export function SampleTicketRow({
  children,
  index,
  className,
}: {
  children: ReactNode;
  index: number;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) {
    return <tr className={className}>{children}</tr>;
  }
  return (
    <motion.tr
      className={className}
      initial={{ opacity: 0, x: 24 }}
      whileInView={{ opacity: 1, x: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        duration: 0.45,
        delay: index * 0.1,
        ease: EDITORIAL_EASE,
      }}
    >
      {children}
    </motion.tr>
  );
}

export function PackDeckCard({
  children,
  index,
}: {
  children: ReactNode;
  index: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) {
    return <div className="ap-pack-deck-item">{children}</div>;
  }
  const centerOffset = (index - 2) * -18;
  const startRotate = index % 2 === 0 ? -4 : 4;
  return (
    <motion.div
      className="ap-pack-deck-item"
      initial={{ opacity: 0, x: centerOffset, y: 24, rotate: startRotate }}
      whileInView={{ opacity: 1, x: 0, y: 0, rotate: 0 }}
      whileHover={{ y: -10, scale: 1.03 }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        type: "spring",
        stiffness: 320,
        damping: 24,
        delay: index * 0.07,
      }}
    >
      {children}
    </motion.div>
  );
}
