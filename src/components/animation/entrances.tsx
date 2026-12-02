"use client";

import { motion, stagger, type Variants } from "motion/react";
import type { ReactNode } from "react";
import { useMediaQuery } from "./use-media-query";

type AnimationProps = { children: ReactNode; className?: string };

const ease = [0.22, 1, 0.36, 1] as const;
const reveal = {
  opacity: [0.35, 1],
  y: [12, 0],
  transition: { duration: 0.45, ease },
};
const viewport = { once: true, amount: "some" } as const;

export function ScrollReveal({ children, className }: AnimationProps) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", true);
  return (
    <motion.div
      className={className}
      initial={false}
      viewport={viewport}
      whileInView={reduced ? undefined : reveal}
    >
      {children}
    </motion.div>
  );
}

export function TextReveal({ children, className }: AnimationProps) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", true);
  return (
    <motion.span
      className={className}
      style={{ display: "inline-block" }}
      initial={false}
      viewport={viewport}
      whileInView={
        reduced
          ? undefined
          : {
              clipPath: ["inset(0 0 100% 0)", "inset(0 0 0 0)"],
              transition: { duration: 0.42, ease },
            }
      }
    >
      {children}
    </motion.span>
  );
}

const staggerContainer: Variants = {
  entered: { transition: { delayChildren: stagger(0.055) } },
};
const staggerItem: Variants = { entered: reveal };

export function Stagger({ children, className }: AnimationProps) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", true);
  return (
    <motion.div
      className={className}
      initial={false}
      variants={staggerContainer}
      viewport={viewport}
      whileInView={reduced ? undefined : "entered"}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: AnimationProps) {
  return (
    <motion.div className={className} variants={staggerItem}>
      {children}
    </motion.div>
  );
}

export function AmbientMotion({
  children,
  className,
  effect = "float",
}: AnimationProps & { effect?: "float" | "bounce" }) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", true);
  const bounce = effect === "bounce";
  return (
    <motion.div
      className={className}
      initial={false}
      viewport={viewport}
      whileInView={
        reduced
          ? undefined
          : {
              y: bounce ? [0, -8, 0, -3, 0] : [0, -6, 0],
              transition: { duration: bounce ? 0.65 : 1.8, ease },
            }
      }
    >
      {children}
    </motion.div>
  );
}

/** Entry animation for a route's content. Keep navigation and focus outside this wrapper. */
export function PageTransition({ children, className }: AnimationProps) {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)", true);
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0.7, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.22, ease }}
    >
      {children}
    </motion.div>
  );
}
