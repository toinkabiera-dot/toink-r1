import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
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
const SCROLL_SETTLE_MS = 140;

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
  const className = `relative w-full rounded-2xl p-1.5 text-left transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${surface}`;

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
  const [resumeHold, setResumeHold] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<Array<HTMLDivElement | null>>([]);
  const programmaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollSettleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pauseAutoplay = useCallback(() => {
    setResumeHold(true);
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      resumeTimerRef.current = null;
      setResumeHold(false);
    }, RESUME_MS + RESUME_LEAD_MS);
  }, []);

  const scrollToSlide = useCallback((targetIndex: number, smooth = true) => {
    const viewport = viewportRef.current;
    const target = slideRefs.current[targetIndex];
    if (!viewport || !target) return;

    const viewportLeft = viewport.getBoundingClientRect().left;
    const targetLeft = viewport.scrollLeft + target.getBoundingClientRect().left - viewportLeft;
    setIndex(targetIndex);
    programmaticScrollRef.current = true;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);

    if (smooth) {
      viewport.scrollTo({ left: targetLeft, behavior: "smooth" });
    } else {
      viewport.scrollLeft = targetLeft;
    }

    programmaticTimerRef.current = setTimeout(() => {
      programmaticScrollRef.current = false;
      programmaticTimerRef.current = null;
    }, smooth ? 700 : 80);
  }, []);

  const nearestSlide = useCallback((includeSentinel = false) => {
    const viewport = viewportRef.current;
    if (!viewport || count === 0) return 0;
    const visibleLeft = viewport.getBoundingClientRect().left;
    const lastIndex = includeSentinel && count > 1 ? count : count - 1;
    let nearest = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;

    for (let slideIndex = 0; slideIndex <= lastIndex; slideIndex += 1) {
      const slide = slideRefs.current[slideIndex];
      if (!slide) continue;
      const distance = Math.abs(slide.getBoundingClientRect().left - visibleLeft);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = slideIndex;
      }
    }
    return nearest;
  }, [count]);

  const handleScroll = () => {
    if (count === 0) return;

    const closest = nearestSlide(true);
    if (closest < count) {
      setIndex((current) => current === closest ? current : closest);
    } else {
      setIndex((current) => current === count - 1 ? current : count - 1);
    }

    if (!programmaticScrollRef.current) pauseAutoplay();
    if (scrollSettleTimerRef.current) clearTimeout(scrollSettleTimerRef.current);
    scrollSettleTimerRef.current = setTimeout(() => {
      scrollSettleTimerRef.current = null;
      if (count > 1 && nearestSlide(true) === count) {
        scrollToSlide(0, false);
      } else {
        const settledIndex = nearestSlide();
        setIndex((current) => current === settledIndex ? current : settledIndex);
      }
    }, SCROLL_SETTLE_MS);
  };

  const handleUserInteraction = () => {
    if (disabled) return;
    programmaticScrollRef.current = false;
    if (programmaticTimerRef.current) {
      clearTimeout(programmaticTimerRef.current);
      programmaticTimerRef.current = null;
    }
    pauseAutoplay();
  };

  useEffect(() => {
    slideRefs.current.length = count + (count > 1 ? 1 : 0);
    const clamped = count === 0 ? 0 : Math.min(index, count - 1);
    if (clamped !== index) {
      setIndex(clamped);
      if (count > 0) window.requestAnimationFrame(() => scrollToSlide(clamped, false));
    }
  }, [count, index, scrollToSlide]);

  useEffect(() => {
    if (disabled || count < 2 || resumeHold) return;
    const delay = index === count - 1 ? AUTOPLAY_MS + WRAP_HOLD_MS : AUTOPLAY_MS;
    const timer = setTimeout(() => {
      const nextIndex = index === count - 1 ? 0 : index + 1;
      scrollToSlide(nextIndex, nextIndex !== 0);
    }, delay);
    return () => clearTimeout(timer);
  }, [count, disabled, index, resumeHold, scrollToSlide]);

  useEffect(() => () => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    if (scrollSettleTimerRef.current) clearTimeout(scrollSettleTimerRef.current);
  }, []);

  const handleCardToggle = (reward: RewardCarouselItem) => {
    if (disabled) return;
    onToggle?.(reward);
  };

  const goToSlide = (nextIndex: number) => {
    scrollToSlide(nextIndex);
    pauseAutoplay();
  };

  const viewportStyle: CSSProperties = {
    scrollbarWidth: "none",
    WebkitOverflowScrolling: "touch",
  };

  return (
    <section
      className={`space-y-2 ${disabled ? "opacity-55" : ""}`}
      aria-label="Available rewards"
      data-testid="reward-carousel"
    >
      <div className="flex items-end justify-between gap-3 px-2">
        <div>
          <h2 className="text-sm font-bold text-foreground">Choose rewards</h2>
          {onToggle && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Select rewards to total their points above. Swipe or scroll to browse.
            </p>
          )}
        </div>
        {selectedIds.length > 0 && (
          <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {selectedIds.length} selected
          </span>
        )}
      </div>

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
            <div className="flex items-center justify-between gap-2 px-2 pb-2 text-xs text-muted-foreground" role="status">
              <span>Could not refresh rewards. Showing the last loaded list.</span>
              {onRetry && (
                <button
                  type="button"
                  className="shrink-0 font-semibold text-primary"
                  data-testid="button-retry-rewards"
                  onClick={onRetry}
                >
                  Try again
                </button>
              )}
            </div>
          )}
          <div
            ref={viewportRef}
            className={`snap-x snap-mandatory overscroll-x-contain rounded-2xl ${
              disabled ? "overflow-hidden" : "overflow-x-auto"
            }`}
            style={viewportStyle}
            role="group"
            aria-label="Swipe or scroll and select a reward"
            onScroll={handleScroll}
            onPointerDown={handleUserInteraction}
          >
            <div className="flex w-full">
              {rewards.map((reward, slideIndex) => (
                <div
                  key={reward.id}
                  ref={(element) => { slideRefs.current[slideIndex] = element; }}
                  className="w-[44%] shrink-0 snap-start mr-1.5"
                >
                  <RewardCard
                    reward={reward}
                    selected={selectedIds.includes(reward.id)}
                    disabled={disabled}
                    onToggle={onToggle ? handleCardToggle : undefined}
                  />
                </div>
              ))}
              {count > 1 && (
                <div
                  ref={(element) => { slideRefs.current[count] = element; }}
                  className="w-[44%] shrink-0 snap-start mr-1.5"
                  aria-hidden="true"
                >
                  <RewardCard
                    reward={rewards[0]}
                    selected={selectedIds.includes(rewards[0].id)}
                    disabled
                    sentinel
                  />
                </div>
              )}
              {count > 1 && <div className="w-[56%] shrink-0 snap-none" aria-hidden="true" />}
            </div>
          </div>
          {count > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-1 px-2 pb-1 pt-3" role="group" aria-label="Reward slides">
              {rewards.map((reward, dotIndex) => (
                <button
                  key={reward.id}
                  type="button"
                  className="group grid h-8 w-8 shrink-0 place-items-center rounded-full transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-50"
                  data-testid={`button-reward-slide-${dotIndex + 1}`}
                  aria-label={`Show reward ${dotIndex + 1}: ${reward.name}`}
                  aria-current={dotIndex === index ? "true" : undefined}
                  disabled={disabled}
                  onClick={() => goToSlide(dotIndex)}
                >
                  <span
                    aria-hidden="true"
                    className={`block rounded-full transition-all duration-300 ${
                      dotIndex === index
                        ? "h-2.5 w-2.5 bg-primary ring-4 ring-primary/15"
                        : "h-2 w-2 bg-muted-foreground/40 group-hover:bg-primary/70 group-active:scale-90"
                    }`}
                  />
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
