import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { Check, Gift, Loader2, RefreshCw } from "lucide-react";

export interface RewardCarouselItem {
  id: number;
  name: string;
  imageUrl: string | null;
  pointsRequired: number;
  description: string | null;
  isActive: boolean;
}

interface RewardCarouselProps {
  rewards: RewardCarouselItem[];
  selectedIds?: number[];
  onToggle?: (reward: RewardCarouselItem) => void;
  disabled?: boolean;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

const AUTOPLAY_MS = 3000;
const WRAP_HOLD_MS = 1400;
const RESUME_MS = 1400;
const RESUME_LEAD_MS = 400;
const SWIPE_THRESHOLD = 40;
const SWIPE_VELOCITY = 0.35;
const SWIPE_CLICK_GRACE_MS = 350;

function resolveRewardImage(imageUrl: string | null): string | null {
  const value = imageUrl?.trim();
  if (!value) return null;
  if (/^(data:|https?:\/\/)/i.test(value)) return value;

  try {
    const configuredApiBase = import.meta.env.VITE_API_BASE as string | undefined;
    const base = configuredApiBase?.trim().replace(/\/+$/, "") || window.location.origin;
    return new URL(value, `${base}/`).toString();
  } catch {
    return null;
  }
}

function RewardVisual({
  reward,
  selected,
}: {
  reward: RewardCarouselItem;
  selected: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageSrc = resolveRewardImage(reward.imageUrl);

  useEffect(() => {
    setImageFailed(false);
  }, [reward.imageUrl]);

  return (
    <>
      <div className="neumorphic-inset relative aspect-square w-full overflow-hidden rounded-xl bg-background flex items-center justify-center">
        {imageSrc && !imageFailed ? (
          <img
            src={imageSrc}
            alt=""
            className="h-full w-full object-cover"
            loading="lazy"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <Gift className="h-10 w-10 text-primary/70" aria-hidden="true" />
        )}
        {selected && (
          <span className="absolute right-2 top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-white shadow-sm">
            <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
          </span>
        )}
      </div>
      <span
        className={`mt-2 block truncate text-sm font-bold ${
          selected ? "text-emerald-700 dark:text-emerald-400" : "text-foreground"
        }`}
      >
        {reward.name}
      </span>
      <span
        className={`block truncate text-xs font-semibold ${
          selected ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"
        }`}
      >
        {Math.round(Number(reward.pointsRequired)).toLocaleString()} pts
      </span>
    </>
  );
}

function RewardCard({
  reward,
  selected,
  disabled,
  onToggle,
  sentinel = false,
}: {
  reward: RewardCarouselItem;
  selected: boolean;
  disabled: boolean;
  onToggle?: (reward: RewardCarouselItem) => void;
  sentinel?: boolean;
}) {
  const surface = selected
    ? "neumorphic-inset ring-2 ring-emerald-500"
    : "neumorphic active:neumorphic-inset";
  const className = `relative w-[44%] shrink-0 mr-1.5 rounded-2xl p-1.5 text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${surface}`;

  if (sentinel) {
    return (
      <div className={className} aria-hidden="true">
        <RewardVisual reward={reward} selected={selected} />
      </div>
    );
  }

  if (!onToggle) {
    return (
      <div className={className}>
        <RewardVisual reward={reward} selected={selected} />
      </div>
    );
  }

  return (
    <button
      type="button"
      className={`${className} disabled:cursor-not-allowed`}
      data-testid={`card-reward-${reward.id}`}
      aria-label={`${reward.name}, ${Math.round(Number(reward.pointsRequired)).toLocaleString()} points`}
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onToggle(reward)}
    >
      <RewardVisual reward={reward} selected={selected} />
    </button>
  );
}

export function RewardCarousel({
  rewards,
  selectedIds = [],
  onToggle,
  disabled = false,
  loading = false,
  error = null,
  onRetry,
}: RewardCarouselProps) {
  const count = rewards.length;
  const [index, setIndex] = useState(0);
  const [transitionEnabled, setTransitionEnabled] = useState(true);
  const [isDragging, setIsDragging] = useState(false);
  const [resumeHold, setResumeHold] = useState(false);
  const indexRef = useRef(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<{ pointerId: number; startX: number; startedAt: number } | null>(null);
  const swallowClickRef = useRef(false);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setSlideIndex = useCallback((nextIndex: number) => {
    indexRef.current = nextIndex;
    setIndex(nextIndex);
  }, []);

  const stepSlide = useCallback((direction: -1 | 1) => {
    if (count < 2) return;
    const nextIndex = indexRef.current + direction;

    if (nextIndex < 0 || nextIndex >= count) {
      setTransitionEnabled(false);
      setSlideIndex(nextIndex < 0 ? count - 1 : 0);
      window.requestAnimationFrame(() => {
        if (trackRef.current) void trackRef.current.offsetWidth;
        window.requestAnimationFrame(() => setTransitionEnabled(true));
      });
      return;
    }

    setSlideIndex(nextIndex);
  }, [count, setSlideIndex]);

  const pauseAutoplay = useCallback(() => {
    setResumeHold(true);
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      resumeTimerRef.current = null;
      setResumeHold(false);
    }, RESUME_MS + RESUME_LEAD_MS);
  }, []);

  useEffect(() => {
    const clamped = count === 0 ? 0 : Math.min(indexRef.current, count - 1);
    if (clamped !== indexRef.current) setSlideIndex(clamped);
  }, [count, setSlideIndex]);

  useEffect(() => {
    if (disabled || count < 2 || isDragging || resumeHold) return;
    const delay = index === count - 1 ? AUTOPLAY_MS + WRAP_HOLD_MS : AUTOPLAY_MS;
    const timer = setTimeout(() => stepSlide(1), delay);
    return () => clearTimeout(timer);
  }, [count, disabled, index, isDragging, resumeHold, stepSlide]);

  useEffect(() => () => {
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
  }, []);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (disabled || count < 2 || (event.pointerType === "mouse" && event.button !== 0)) return;
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startedAt: performance.now(),
    };
    setIsDragging(true);
    try {
      const target = event.target instanceof HTMLElement ? event.target : event.currentTarget;
      const captureTarget = target.closest("button") ?? target;
      captureTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional; swipes still work while the pointer stays over the strip.
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    setIsDragging(false);
    pauseAutoplay();

    const distance = event.clientX - gesture.startX;
    const elapsed = Math.max(1, performance.now() - gesture.startedAt);
    const isSwipe = Math.abs(distance) >= SWIPE_THRESHOLD || Math.abs(distance) / elapsed >= SWIPE_VELOCITY;
    if (!isSwipe) return;

    swallowClickRef.current = true;
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    clickTimerRef.current = setTimeout(() => {
      swallowClickRef.current = false;
      clickTimerRef.current = null;
    }, SWIPE_CLICK_GRACE_MS);
    stepSlide(distance < 0 ? 1 : -1);
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (gestureRef.current?.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    setIsDragging(false);
    pauseAutoplay();
  };

  const handleCardToggle = (reward: RewardCarouselItem) => {
    if (disabled || swallowClickRef.current) {
      swallowClickRef.current = false;
      if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      return;
    }
    onToggle?.(reward);
  };

  const goToSlide = (nextIndex: number) => {
    setSlideIndex(nextIndex);
    pauseAutoplay();
  };

  const trackStyle: CSSProperties = {
    transform: `translateX(calc(-${index * 44}% - ${index * 6}px))`,
    transition: transitionEnabled ? "transform 500ms var(--neo-easing)" : "none",
    touchAction: "pan-y",
  };

  return (
    <section className="space-y-2" aria-label="Available rewards" data-testid="reward-carousel">
      <div className="flex items-end justify-between gap-3 px-2">
        <div>
          <h2 className="text-sm font-bold text-foreground">Choose rewards</h2>
          {onToggle && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Select rewards to total their points above.
            </p>
          )}
        </div>
        {selectedIds.length > 0 && (
          <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {selectedIds.length} selected
          </span>
        )}
      </div>

      <div
        className={`neumorphic select-none rounded-3xl p-1.5 ${disabled ? "opacity-55" : ""}`}
        style={{ touchAction: "pan-y" }}
      >
        {loading && rewards.length === 0 ? (
          <div className="flex min-h-24 items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading rewards…
          </div>
        ) : error && rewards.length === 0 ? (
          <div className="flex min-h-24 flex-col items-center justify-center gap-2 px-3 text-center">
            <p className="text-sm text-destructive">Rewards could not be loaded.</p>
            <p className="text-xs text-muted-foreground">{error}</p>
            {onRetry && (
              <button
                type="button"
                className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10"
                data-testid="button-retry-rewards"
                onClick={onRetry}
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Try again
              </button>
            )}
          </div>
        ) : rewards.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            No active rewards are available right now.
          </p>
        ) : (
          <>
            {error && (
              <p className="px-3 pb-2 text-xs text-muted-foreground" role="status">
                Could not refresh rewards. Showing the last loaded list.
              </p>
            )}
            <div
              className="overflow-hidden rounded-2xl"
              role="group"
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              aria-label="Swipe or select a reward"
            >
              <div ref={trackRef} className="flex w-full" style={trackStyle}>
                {rewards.map((reward) => (
                  <RewardCard
                    key={reward.id}
                    reward={reward}
                    selected={selectedIds.includes(reward.id)}
                    disabled={disabled}
                    onToggle={onToggle ? handleCardToggle : undefined}
                  />
                ))}
                {count > 1 && (
                  <RewardCard
                    key={`sentinel-${rewards[0].id}`}
                    reward={rewards[0]}
                    selected={selectedIds.includes(rewards[0].id)}
                    disabled
                    sentinel
                  />
                )}
              </div>
            </div>
            {count > 1 && (
              <div className="flex items-center justify-center gap-1.5 px-2 pb-1 pt-3" aria-label="Reward slides">
                {rewards.map((reward, dotIndex) => (
                  <button
                    key={reward.id}
                    type="button"
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      dotIndex === index ? "w-4 bg-primary" : "w-1.5 bg-muted-foreground/40"
                    }`}
                    data-testid={`button-reward-slide-${dotIndex + 1}`}
                    aria-label={`Show reward ${dotIndex + 1}: ${reward.name}`}
                    aria-current={dotIndex === index ? "true" : undefined}
                    disabled={disabled}
                    onClick={() => goToSlide(dotIndex)}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
