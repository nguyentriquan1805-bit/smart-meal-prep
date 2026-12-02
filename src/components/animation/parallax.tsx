"use client";

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, type ReactNode } from "react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

export function Parallax({
  children,
  className,
  distance = 18,
}: {
  children: ReactNode;
  className?: string;
  distance?: number;
}) {
  const scope = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useGSAP(
    () => {
      const trigger = scope.current;
      const target = content.current;
      if (!trigger || !target) return;
      const media = gsap.matchMedia();
      media.add(
        "(min-width: 768px) and (prefers-reduced-motion: no-preference)",
        () => {
          const travel = gsap.utils.clamp(-32, 32, distance);
          gsap.fromTo(
            target,
            { y: -travel },
            {
              y: travel,
              ease: "none",
              scrollTrigger: {
                trigger,
                start: "top bottom",
                end: "bottom top",
                scrub: 0.35,
              },
            },
          );
        },
      );
      return () => media.revert();
    },
    { scope, dependencies: [distance], revertOnUpdate: true },
  );

  return (
    <div ref={scope} className={className}>
      <div ref={content}>{children}</div>
    </div>
  );
}
