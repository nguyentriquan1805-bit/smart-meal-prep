"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { Session } from "@/lib/types";
import type { ReviewPage, ReviewTarget } from "@/lib/product-reviews";
import { prepareImage } from "./PackageImageEditor";
import { APointLoader, errorText, Notice } from "./ui";
import styles from "./DishCommerce.module.css";
const initial: ReviewPage = {
  reviews: [],
  count: 0,
  average: 0,
  nextCursor: null,
};
export default function ProductReviews({
  target,
  user,
  returnTo,
}: {
  target: ReviewTarget;
  user: Session["user"];
  returnTo: string;
}) {
  const id = useId();
  const previewUrls = useRef<string[]>([]);
  const [page, setPage] = useState(initial),
    [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState("");
  const [rating, setRating] = useState(5),
    [comment, setComment] = useState(""),
    [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const query = `type=${target.type}&productId=${encodeURIComponent(target.productId)}`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/reviews?${query}`, { signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw Error(data.error);
        return data;
      })
      .then(setPage)
      .catch((error) => {
        if (error.name !== "AbortError") setLoadError(errorText(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [query]);
  useEffect(
    () => () => {
      for (const url of previewUrls.current) URL.revokeObjectURL(url);
    },
    [],
  );
  async function loadMore() {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch(
        `/api/reviews?${query}${page.nextCursor ? `&cursor=${page.nextCursor}` : ""}`,
      );
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      setPage((current) => ({
        ...value,
        reviews: page.nextCursor
          ? [...current.reviews, ...value.reviews]
          : value.reviews,
      }));
    } catch (error) {
      setLoadError(errorText(error));
    } finally {
      setLoading(false);
    }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const form = new FormData();
      form.set("type", target.type);
      form.set("productId", target.productId);
      form.set("rating", String(rating));
      form.set("comment", comment);
      for (const photo of photos)
        form.append("photos", await prepareImage(photo.file));
      const response = await fetch("/api/reviews", {
        method: "POST",
        body: form,
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error ?? "Không gửi được đánh giá.");
      setPage((current) => ({
        ...current,
        count: current.count + 1,
        average:
          (current.average * current.count + rating) / (current.count + 1),
        reviews: [
          {
            id: value.id,
            author: user!.name,
            rating,
            comment: comment.trim(),
            createdAt: new Date().toISOString(),
            images: value.images,
            own: true,
          },
          ...current.reviews,
        ],
      }));
      setComment("");
      setSuccess("Đã gửi đánh giá của bạn.");
      setPhotos([]);
      for (const url of previewUrls.current) URL.revokeObjectURL(url);
      previewUrls.current = [];
      try {
        const refreshed = await fetch(`/api/reviews?${query}`);
        if (refreshed.ok) setPage(await refreshed.json());
      } catch {
        // The successful POST already supplied a persisted review and its image URLs.
      }
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  async function remove(reviewId: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/reviews?id=${reviewId}`, {
        method: "DELETE",
      });
      const value = await response.json();
      if (!response.ok) throw Error(value.error);
      setPage((current) => {
        const removed = current.reviews.find(
          (review) => review.id === reviewId,
        );
        const count = current.count - 1;
        return {
          ...current,
          count,
          average:
            count && removed
              ? (current.average * current.count - removed.rating) / count
              : 0,
          reviews: current.reviews.filter((review) => review.id !== reviewId),
        };
      });
    } catch (error) {
      setError(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className={styles.reviews}
      id="danh-gia"
      aria-labelledby={`${id}-heading`}
    >
      <div className={styles.reviewHeading}>
        <h2 id={`${id}-heading`}>Đánh giá từ khách hàng</h2>
        <p>
          {page.count
            ? `${page.average.toFixed(1)}/5 · ${page.count} đánh giá`
            : "Chưa có đánh giá"}
        </p>
      </div>
      <div className={styles.reviewColumns}>
        <div>
          {loading && page.reviews.length === 0 ? (
            <div style={{ padding: "16px 0" }}>
              <APointLoader size="sm" tone="green" label="Đang tải đánh giá…" />
            </div>
          ) : page.reviews.length === 0 && !loadError ? (
            <p>Chia sẻ bữa ăn của bạn bằng nhận xét và hình ảnh đầu tiên.</p>
          ) : (
            <ul className={styles.reviewList}>
              {page.reviews.map((review) => (
                <li key={review.id}>
                  <div className={styles.reviewAuthor}>
                    <strong>{review.author}</strong>
                    <time dateTime={review.createdAt}>
                      {new Intl.DateTimeFormat("vi-VN", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        timeZone: "Asia/Ho_Chi_Minh",
                      }).format(new Date(review.createdAt))}
                    </time>
                  </div>
                  <p className={styles.reviewRating}>{review.rating}/5 điểm</p>
                  <p className={styles.reviewComment}>{review.comment}</p>
                  {review.images.length > 0 && (
                    <div className={styles.reviewPhotos}>
                      {review.images.map((image, index) => (
                        <a
                          key={image}
                          href={image}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Xem ảnh ${index + 1} trong đánh giá của ${review.author}`}
                        >
                          <img
                            src={image}
                            alt={`Ảnh bữa ăn do ${review.author} chia sẻ ${index + 1}`}
                            loading="lazy"
                          />
                        </a>
                      ))}
                    </div>
                  )}
                  {review.own && (
                    <button
                      type="button"
                      className={styles.textButton}
                      disabled={busy}
                      onClick={() => void remove(review.id)}
                    >
                      Xóa đánh giá của tôi
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {loadError && (
            <>
              <Notice error>{loadError}</Notice>
              <button type="button" onClick={() => void loadMore()}>
                Tải lại đánh giá
              </button>
            </>
          )}
          {page.nextCursor && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadMore()}
            >
              {loading ? "Đang tải…" : "Xem thêm đánh giá"}
            </button>
          )}
        </div>
        {user?.role === "CUSTOMER" ? (
          <form className={styles.reviewForm} onSubmit={submit}>
            <h3>Chia sẻ trải nghiệm của bạn</h3>
            <fieldset disabled={busy}>
              <legend>Bạn chấm mấy điểm?</legend>
              <div className={styles.ratings}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <label
                    key={value}
                    className={rating === value ? styles.ratingSelected : ""}
                  >
                    <input
                      type="radio"
                      name={`${id}-rating`}
                      value={value}
                      checked={rating === value}
                      onChange={() => setRating(value)}
                    />
                    {value}
                    <span className="sr-only"> điểm</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor={`${id}-comment`}>Nhận xét của bạn</label>
            <textarea
              id={`${id}-comment`}
              minLength={2}
              maxLength={2000}
              required
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              disabled={busy}
              placeholder="Hương vị, khẩu phần và trải nghiệm nấu món của bạn…"
              rows={5}
            />
            <label htmlFor={`${id}-photos`} className={styles.photoUploadLabel}>
              Thêm ảnh bữa ăn
            </label>
            <input
              id={`${id}-photos`}
              className={styles.photoInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              disabled={busy || photos.length === 3}
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (files.length + photos.length > 3) {
                  setError("Chọn tối đa 3 ảnh.");
                  return;
                }
                if (
                  files.some(
                    (file) =>
                      !["image/jpeg", "image/png", "image/webp"].includes(
                        file.type,
                      ) || file.size > 10 * 1024 * 1024,
                  )
                ) {
                  setError("Chọn JPG, PNG hoặc WebP tối đa 10 MB mỗi ảnh.");
                  return;
                }
                setError("");
                setPhotos((current) => [
                  ...current,
                  ...files.map((file) => {
                    const url = URL.createObjectURL(file);
                    previewUrls.current.push(url);
                    return { file, url };
                  }),
                ]);
              }}
            />
            <small>Tối đa 3 ảnh JPG/PNG/WebP, mỗi ảnh 10 MB.</small>
            {photos.length > 0 && (
              <div className={styles.photoPreviews}>
                {photos.map((photo, index) => (
                  <figure key={photo.url}>
                    <img src={photo.url} alt={`Ảnh sắp gửi ${index + 1}`} />
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Bỏ ảnh ${index + 1}`}
                      onClick={() =>
                        setPhotos((current) =>
                          current.filter((_, position) => position !== index),
                        )
                      }
                    >
                      Bỏ ảnh
                    </button>
                  </figure>
                ))}
              </div>
            )}
            <button type="submit" disabled={busy}>
              {busy ? "Đang gửi…" : "Gửi đánh giá"}
            </button>
          </form>
        ) : (
          <div className={styles.reviewLogin}>
            <h3>Chia sẻ trải nghiệm của bạn</h3>
            <p>Đăng nhập tài khoản khách để gửi nhận xét kèm ảnh.</p>
            <Link
              href={`/auth?next=${encodeURIComponent(returnTo + "#danh-gia")}`}
            >
              Đăng nhập để đánh giá →
            </Link>
          </div>
        )}
      </div>
      {error && <Notice error>{error}</Notice>}
      {success && <Notice>{success}</Notice>}
    </section>
  );
}
