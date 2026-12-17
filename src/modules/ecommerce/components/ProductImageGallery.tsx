import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IMAGE_PLACEHOLDER_URL } from '../../../api/client';

type ProductImageGalleryProps = {
  images: string[];
  title: string;
  selectedImage: string | null;
  onSelect: (image: string) => void;
  onImageError: (image: string) => void;
  children?: ReactNode;
};

const arrowClass = 'absolute top-1/2 z-10 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-gray-200 bg-white/95 text-gray-700 shadow-sm transition-colors hover:border-[#8b3ab5] hover:text-[#8b3ab5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b3ab5]';

export default function ProductImageGallery({
  images,
  title,
  selectedImage,
  onSelect,
  onImageError,
  children,
}: ProductImageGalleryProps) {
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const selectedThumbnail = useRef<HTMLButtonElement>(null);
  const swipeStart = useRef<{ id: number; x: number; y: number } | null>(null);

  const activeIndex = selectedImage ? Math.max(images.indexOf(selectedImage), 0) : 0;
  const activeImage = images[activeIndex] ?? IMAGE_PLACEHOLDER_URL;
  const displayedImage = previewImage && images.includes(previewImage) ? previewImage : activeImage;
  const hasMultipleImages = images.length > 1;

  useEffect(() => {
    const container = strip.current;
    const thumbnail = selectedThumbnail.current;
    if (!container || !thumbnail) return;

    const viewport = container.getBoundingClientRect();
    const bounds = thumbnail.getBoundingClientRect();
    const left = Math.min(bounds.left - viewport.left, 0) + Math.max(bounds.right - viewport.right, 0);
    const top = Math.min(bounds.top - viewport.top, 0) + Math.max(bounds.bottom - viewport.bottom, 0);
    if (left || top) container.scrollBy({ left, top });
  }, [activeImage]);

  function selectImage(image: string) {
    setPreviewImage(null);
    onSelect(image);
  }

  function stepImage(direction: number) {
    const nextIndex = (activeIndex + direction + images.length) % images.length;
    selectImage(images[nextIndex]);
  }

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (!hasMultipleImages || !event.isPrimary || event.pointerType === 'mouse' ||
      (event.target as HTMLElement).closest('button')) return;

    swipeStart.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    if (!start || start.id !== event.pointerId) return;
    swipeStart.current = null;
    const horizontal = event.clientX - start.x;
    const vertical = event.clientY - start.y;
    if (hasMultipleImages && Math.abs(horizontal) >= 45 && Math.abs(horizontal) > Math.abs(vertical) * 1.25) {
      stepImage(horizontal < 0 ? 1 : -1);
    }
  }

  return (
    <section
      aria-label="Product image gallery"
      className={`grid min-w-0 gap-3 ${hasMultipleImages ? 'xl:grid-cols-[4.25rem_minmax(0,1fr)]' : ''}`}
      onKeyDown={(event) => {
        if (!hasMultipleImages || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
        event.preventDefault();
        stepImage(event.key === 'ArrowLeft' ? -1 : 1);
      }}
    >
      <div
        className={`relative isolate aspect-square w-full overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xs [touch-action:pan-y_pinch-zoom] ${hasMultipleImages ? 'xl:col-start-2 xl:row-start-1' : ''}`}
        onPointerDown={startSwipe}
        onPointerUp={finishSwipe}
        onLostPointerCapture={() => { swipeStart.current = null; }}
      >
        <img
          key={displayedImage}
          src={displayedImage}
          alt={title}
          draggable={false}
          className="absolute inset-0 size-full select-none object-contain p-4 sm:p-7 motion-safe:transition-opacity motion-safe:duration-200 motion-safe:starting:opacity-0"
          onError={() => onImageError(displayedImage)}
        />
        {children}

        {hasMultipleImages && (
          <>
            <button type="button" aria-label="Previous image" className={`${arrowClass} left-2 sm:left-3`} onClick={() => stepImage(-1)}>
              <ChevronLeft size={20} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Next image" className={`${arrowClass} right-2 sm:right-3`} onClick={() => stepImage(1)}>
              <ChevronRight size={20} aria-hidden="true" />
            </button>
            <span
              aria-live="polite"
              aria-atomic="true"
              className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-gray-200 bg-white/95 px-3 py-1 text-xs font-semibold text-gray-700 tabular-nums"
            >
              <span className="sr-only">Image </span>{activeIndex + 1}<span aria-hidden="true">/</span><span className="sr-only"> of </span>{images.length}
            </span>
          </>
        )}
      </div>

      {hasMultipleImages && (
        <div className="relative min-w-0 xl:col-start-1 xl:row-start-1">
          <div
            ref={strip}
            aria-label="Image thumbnails"
            role="group"
            className="flex gap-2 overflow-x-auto p-0.5 pb-2 xl:absolute xl:inset-0 xl:flex-col xl:overflow-x-hidden xl:overflow-y-auto xl:pb-0.5"
            onPointerLeave={() => setPreviewImage(null)}
          >
            {images.map((image, index) => (
              <button
                key={image}
                ref={activeImage === image ? selectedThumbnail : undefined}
                type="button"
                aria-label={`Show product image ${index + 1}`}
                aria-pressed={activeImage === image}
                onClick={() => selectImage(image)}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setPreviewImage(image);
                }}
                className={`size-16 shrink-0 cursor-pointer rounded-xl border-2 bg-white p-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-[#8b3ab5] xl:h-auto xl:w-full xl:aspect-square ${
                  activeImage === image ? 'border-[#8b3ab5] shadow-xs' : 'border-gray-200 hover:border-purple-300'
                }`}
              >
                <img src={image} alt="" draggable={false} className="size-full select-none object-contain" onError={() => onImageError(image)} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
