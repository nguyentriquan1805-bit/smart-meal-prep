"use client";

import { useEffect, useRef, useState } from "react";

const DEFAULT_MESSAGES = [
  "CHUẨN TỪNG PHẦN, CHẤT TỪNG BỮA",
  "NGUYÊN LIỆU TƯƠI SƠ CHẾ TRONG NGÀY",
  "TỰ TAY NẤU NGON KHÔNG CẦN ĐI CHỢ",
  "ĐỊNH LƯỢNG VỪA VẶN TỪNG BỮA",
];

export default function SloganMarquee({
  messages = DEFAULT_MESSAGES,
}: {
  messages?: string[];
}) {
  const bandRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);

  useEffect(() => {
    const band = bandRef.current;
    if (!band) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(entry.isIntersecting);
    });
    observer.observe(band);
    const updateVisibility = () => setPageVisible(!document.hidden);
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  return (
    <div className="ap-slogan-band" ref={bandRef}>
      <div className="ap-slogan-viewport">
        <div
          className="ap-slogan-track font-slogan"
          style={{
            animationPlayState: !visible || !pageVisible ? "paused" : "running",
          }}
        >
          {[0, 1].map((copy) => (
            <div
              className="ap-slogan-group"
              key={copy}
              aria-hidden={copy === 1 ? true : undefined}
            >
              {messages.map((message, idx) => (
                <span className="ap-slogan-item" key={`${message}-${idx}`}>
                  <span>{message}</span>
                  <span className="ap-dot ap-dot-yellow" aria-hidden="true" />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
