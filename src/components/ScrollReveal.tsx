"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";

export type RevealVariant = "up" | "image" | "fade" | "hero";

const EDITORIAL_EASE = [0.22, 1, 0.36, 1] as const;

export default function ScrollReveal({
  children,
  variant = "up",
  delay = 0,
  className,
}: {
  children: ReactNode;
  variant?: RevealVariant;
  delay?: number;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  if (variant === "hero") {
    return (
      <motion.div
        className={className}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay, ease: EDITORIAL_EASE }}
      >
        {children}
      </motion.div>
    );
  }

  const initial =
    variant === "fade"
      ? { opacity: 0 }
      : variant === "image"
        ? { opacity: 0, y: 24, scale: 0.97 }
        : { opacity: 0, y: 24 };

  const visible =
    variant === "fade"
      ? { opacity: 1 }
      : variant === "image"
        ? { opacity: 1, y: 0, scale: 1 }
        : { opacity: 1, y: 0 };

  return (
    <motion.div
      className={className}
      initial={initial}
      whileInView={visible}
      viewport={{ once: true, amount: 0.15, margin: "0px 0px -60px 0px" }}
      transition={{ duration: 0.6, delay, ease: EDITORIAL_EASE }}
    >
      {children}
    </motion.div>
  );
}
