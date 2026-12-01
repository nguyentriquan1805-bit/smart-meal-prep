"use client";

import { useEffect, useRef, useState } from "react";

type DishImageProps = {
  candidates: string[];
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "low" | "auto";
};

export default function DishImage(props: DishImageProps) {
  const candidates = [
    ...new Set([
      ...props.candidates.filter(Boolean),
      "/images/recipe-placeholder.svg",
    ]),
  ];
  return (
    <ImageCandidates
      key={candidates.join("|")}
      {...props}
      candidates={candidates}
    />
  );
}

function ImageCandidates({
  candidates,
  alt,
  className,
  loading = "lazy",
  fetchPriority,
}: DishImageProps) {
  const [index, setIndex] = useState(0);
  const imageRef = useRef<HTMLImageElement>(null);
  const src = candidates[index];
  useEffect(() => {
    // Recover if an image fails before hydration attaches the error handler.
    if (imageRef.current?.complete && imageRef.current.naturalWidth === 0) {
      setIndex((current) =>
        current === index
          ? Math.min(current + 1, candidates.length - 1)
          : current,
      );
    }
  }, [src, candidates.length, index]);
  return (
    <img
      ref={imageRef}
      src={src}
      alt={alt}
      className={className}
      loading={loading}
      fetchPriority={fetchPriority}
      onError={() =>
        setIndex((current) =>
          current === index
            ? Math.min(current + 1, candidates.length - 1)
            : current,
        )
      }
    />
  );
}
