"use client";
import { useEffect, useRef, useState } from "react";
import DishImage from "./DishImage";

export async function prepareImage(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error("Chọn ảnh JPG, PNG hoặc WebP tối đa 10 MB mỗi ảnh.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error("Không đọc được ảnh này. Chọn ảnh JPG, PNG hoặc WebP khác.");
  });
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context)
      throw Error(
        "Trình duyệt không xử lý được ảnh. Thử lại bằng Chrome hoặc Edge.",
      );
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.86),
    );
    if (!blob || blob.size > 2 * 1024 * 1024)
      throw Error("Ảnh sau xử lý còn quá lớn. Chọn ảnh nhỏ hơn.");
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".webp", {
      type: blob.type,
    });
  } finally {
    bitmap.close();
  }
}
export default function PackageImageEditor({
  images,
  onChange,
  busy,
  onBusy,
  onError,
}: {
  images: string[];
  onChange: (images: string[]) => void;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onError: (message: string) => void;
}) {
  const alive = useRef(true);
  const [uploadError, setUploadError] = useState("");
  function reportError(message: string) {
    setUploadError(message);
    onError(message);
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      onBusy(false);
    };
  }, [onBusy]);
  async function upload(files: File[]) {
    if (!files.length) return;
    if (files.length + images.length > 6) {
      reportError("Mỗi gói có tối đa 6 ảnh riêng. Ảnh món được thêm tự động.");
      return;
    }
    onBusy(true);
    reportError("");
    const next = [...images];
    try {
      for (const file of files) {
        const prepared = await prepareImage(file);
        if (!alive.current) return;
        const form = new FormData();
        form.set("file", prepared);
        const response = await fetch("/api/kitchen/package-images", {
          method: "POST",
          body: form,
        });
        const result = await response.json();
        if (!response.ok)
          throw Error(result.error ?? "Tải ảnh thất bại. Thử lại.");
        if (!alive.current) return;
        next.push(result.url);
        onChange([...next]);
      }
    } catch (error) {
      if (alive.current)
        reportError(
          error instanceof Error
            ? error.message
            : "Không tải được ảnh. Thử lại.",
        );
    } finally {
      if (alive.current) onBusy(false);
    }
  }
  return (
    <div className="package-image-editor">
      <label className="package-image-upload">
        Tải ảnh gói lên
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={busy || images.length >= 6}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = "";
            void upload(files);
          }}
        />
      </label>
      <p>
        Thêm tối đa 6 ảnh riêng, JPG/PNG/WebP, tối đa 10 MB mỗi ảnh. Ảnh đầu
        tiên là ảnh đại diện. Ảnh được lưu khi tải lên; bấm lưu gói để gắn ảnh
        vào gói.
      </p>
      {busy && <p role="status">Đang xử lý và tải ảnh…</p>}
      {uploadError && (
        <p className="notice error" role="alert">
          {uploadError}
        </p>
      )}
      {!!images.length && (
        <ol className="package-image-uploads">
          {images.map((src, index) => (
            <li key={src}>
              <DishImage
                candidates={[src]}
                alt={`Ảnh riêng ${index + 1} của gói`}
              />
              <div>
                {index === 0 ? (
                  <strong>Ảnh đại diện</strong>
                ) : (
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      onChange([
                        src,
                        ...images.filter((image) => image !== src),
                      ])
                    }
                  >
                    Làm ảnh đại diện
                  </button>
                )}
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  aria-label={`Bỏ ảnh gói ${index + 1}`}
                  onClick={() =>
                    onChange(images.filter((image) => image !== src))
                  }
                >
                  Bỏ ảnh
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
