import { useEffect, useState, type FormEvent } from "react";
import {
  CalendarDays,
  Heart,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  Share2,
} from "lucide-react";

type FeedPost = {
  id: number;
  postType: "post" | "reminder";
  content: string;
  mediaType: "image" | "video" | null;
  mediaUrl: string | null;
  likeCount: number;
  commentCount: number;
  likedByViewer: boolean;
  createdAt: string;
};

type FeedComment = {
  id: number;
  postId: number;
  authorName: "Guest";
  content: string;
  createdAt: string;
};

const VISITOR_ID_KEY = "r1_customer_feed_visitor_id";

function createVisitorId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function getVisitorId() {
  try {
    const existing = localStorage.getItem(VISITOR_ID_KEY);
    if (existing) return existing;
    const created = createVisitorId();
    localStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return createVisitorId();
  }
}

function formatPostDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

async function responseError(response: Response) {
  try {
    const data = await response.json();
    if (typeof data?.error === "string") return data.error;
  } catch {}
  return `Request failed (${response.status}).`;
}

export default function CustomerPostsFeed() {
  const [visitorId] = useState(getVisitorId);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [activeCommentPost, setActiveCommentPost] = useState<number | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<number, FeedComment[]>>({});
  const [commentsLoading, setCommentsLoading] = useState<number | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentSending, setCommentSending] = useState(false);
  const [likeBusyPost, setLikeBusyPost] = useState<number | null>(null);
  const [shareMessage, setShareMessage] = useState("");

  async function loadPosts(isRefresh = false) {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError("");
    try {
      const response = await fetch(
        `/api/public/posts?visitorId=${encodeURIComponent(visitorId)}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error(await responseError(response));
      const data = await response.json();
      setPosts(Array.isArray(data) ? data : []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load posts.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void loadPosts();
  }, [visitorId]);

  useEffect(() => {
    const sharedPostId = new URLSearchParams(window.location.search).get("post");
    if (!sharedPostId || posts.length === 0) return;
    document
      .getElementById(`customer-post-${sharedPostId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [posts]);

  async function loadComments(postId: number) {
    setCommentsLoading(postId);
    setActionError("");
    try {
      const response = await fetch(`/api/public/posts/${postId}/comments`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(await responseError(response));
      const data = await response.json();
      setCommentsByPost((current) => ({
        ...current,
        [postId]: Array.isArray(data) ? data : [],
      }));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not load comments.");
    } finally {
      setCommentsLoading(null);
    }
  }

  async function toggleComments(postId: number) {
    setActionError("");
    if (activeCommentPost === postId) {
      setActiveCommentPost(null);
      return;
    }
    setActiveCommentPost(postId);
    if (!commentsByPost[postId]) await loadComments(postId);
  }

  async function toggleLike(post: FeedPost) {
    setLikeBusyPost(post.id);
    setActionError("");
    try {
      const response = await fetch(`/api/public/posts/${post.id}/like`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitorId,
          liked: !post.likedByViewer,
        }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const result = await response.json();
      setPosts((current) =>
        current.map((item) =>
          item.id === post.id
            ? {
                ...item,
                likedByViewer: result.liked,
                likeCount: result.likeCount,
              }
            : item,
        ),
      );
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not update the like.");
    } finally {
      setLikeBusyPost(null);
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>, postId: number) {
    event.preventDefault();
    const content = commentDraft.trim();
    if (!content || commentSending) return;
    setCommentSending(true);
    setActionError("");
    try {
      const response = await fetch(`/api/public/posts/${postId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId, content }),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const comment = (await response.json()) as FeedComment;
      setCommentsByPost((current) => ({
        ...current,
        [postId]: [...(current[postId] ?? []), comment],
      }));
      setPosts((current) =>
        current.map((post) =>
          post.id === postId
            ? { ...post, commentCount: post.commentCount + 1 }
            : post,
        ),
      );
      setCommentDraft("");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not post your comment.");
    } finally {
      setCommentSending(false);
    }
  }

  async function sharePost(post: FeedPost) {
    setActionError("");
    const url = new URL(window.location.href);
    url.searchParams.set("post", String(post.id));
    const shareData = {
      title: post.postType === "reminder" ? "R1 reminder" : "R1 Fuel & Oil",
      text: post.content || "See this update from R1 Fuel & Oil.",
      url: url.toString(),
    };
    try {
      const shareNavigator = navigator as Navigator & {
        share?: (data: ShareData) => Promise<void>;
      };
      if (shareNavigator.share) {
        await shareNavigator.share(shareData);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareData.url);
        setShareMessage("Post link copied.");
        window.setTimeout(() => setShareMessage(""), 2500);
      } else {
        window.prompt("Copy this post link", shareData.url);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setActionError("Could not share this post.");
    }
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="customer-posts-heading">
      <div className="neumorphic rounded-3xl p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 id="customer-posts-heading" className="font-bold text-foreground text-base">
            R1 Posts &amp; Reminders
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Updates from R1 Fuel &amp; Oil
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPosts(true)}
          disabled={refreshing || loading}
          aria-label="Refresh posts"
          className="neumorphic w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-muted-foreground hover:text-primary disabled:opacity-50"
        >
          {refreshing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
        </button>
      </div>

      {shareMessage && (
        <p className="text-xs text-center text-emerald-700" role="status">
          {shareMessage}
        </p>
      )}
      {actionError && (
        <p className="text-xs text-center text-destructive" role="alert">
          {actionError}
        </p>
      )}
      {loadError && (
        <div className="neumorphic rounded-2xl p-4 text-center space-y-2">
          <p className="text-sm text-destructive">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadPosts(true)}
            className="text-sm font-semibold text-primary underline"
          >
            Try again
          </button>
        </div>
      )}
      {loading && (
        <div className="neumorphic rounded-2xl p-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading posts…
        </div>
      )}
      {!loading && !loadError && posts.length === 0 && (
        <div className="neumorphic rounded-2xl p-5 text-center text-sm text-muted-foreground">
          No posts yet. Check back for R1 updates.
        </div>
      )}

      <div className="flex flex-col gap-3">
        {posts.map((post) => {
          const commentsOpen = activeCommentPost === post.id;
          const comments = commentsByPost[post.id] ?? [];
          return (
            <article
              key={post.id}
              id={`customer-post-${post.id}`}
              className="neumorphic rounded-3xl p-4 flex flex-col gap-3 scroll-mt-6"
            >
              <header className="flex items-center gap-3">
                <div className="w-10 h-10 shrink-0 rounded-full neumorphic-inset flex items-center justify-center text-primary font-black text-sm">
                  R1
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-sm text-foreground">R1 Fuel &amp; Oil</p>
                  <p className="text-[11px] text-muted-foreground">
                    {formatPostDate(post.createdAt)}
                  </p>
                </div>
                <span
                  className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold ${
                    post.postType === "reminder"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-primary/10 text-primary"
                  }`}
                >
                  {post.postType === "reminder" && <CalendarDays className="w-3 h-3" />}
                  {post.postType === "reminder" ? "Reminder" : "Post"}
                </span>
              </header>

              {post.content && (
                <p className="text-sm text-foreground whitespace-pre-wrap break-words leading-relaxed">
                  {post.content}
                </p>
              )}

              {post.mediaUrl && post.mediaType === "image" && (
                <img
                  src={post.mediaUrl}
                  alt="R1 post"
                  loading="lazy"
                  className="block w-full max-h-[520px] rounded-2xl object-contain bg-black/5"
                />
              )}
              {post.mediaUrl && post.mediaType === "video" && (
                <video
                  src={post.mediaUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="block w-full max-h-[520px] rounded-2xl bg-black"
                >
                  Your browser does not support video playback.
                </video>
              )}

              <div className="flex items-center gap-2 border-t border-border/40 pt-3">
                <button
                  type="button"
                  onClick={() => void toggleLike(post)}
                  disabled={likeBusyPost === post.id}
                  aria-pressed={post.likedByViewer}
                  aria-label={post.likedByViewer ? "Unlike post" : "Like post"}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition-colors ${
                    post.likedByViewer
                      ? "text-primary bg-primary/10"
                      : "text-muted-foreground hover:text-primary"
                  }`}
                >
                  {likeBusyPost === post.id ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Heart className={`w-4 h-4 ${post.likedByViewer ? "fill-current" : ""}`} />
                  )}
                  {post.likeCount}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleComments(post.id)}
                  aria-expanded={commentsOpen}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-primary"
                >
                  <MessageCircle className="w-4 h-4" />
                  {post.commentCount}
                  <span className="sr-only">comments</span>
                </button>
                <button
                  type="button"
                  onClick={() => void sharePost(post)}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-primary"
                >
                  <Share2 className="w-4 h-4" />
                  Share
                </button>
              </div>

              {commentsOpen && (
                <div className="neumorphic-inset rounded-2xl p-3 flex flex-col gap-3">
                  {commentsLoading === post.id ? (
                    <div className="flex items-center justify-center gap-2 py-2 text-xs text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Loading comments…
                    </div>
                  ) : comments.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-1">
                      No comments yet. Start the conversation.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                      {comments.map((comment) => (
                        <div key={comment.id} className="rounded-xl bg-background/60 px-3 py-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-foreground">Guest</span>
                            <time className="text-[10px] text-muted-foreground">
                              {formatPostDate(comment.createdAt)}
                            </time>
                          </div>
                          <p className="mt-1 text-xs text-foreground whitespace-pre-wrap break-words">
                            {comment.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(event) => void submitComment(event, post.id)}
                    className="flex items-end gap-2"
                  >
                    <textarea
                      value={commentDraft}
                      onChange={(event) => setCommentDraft(event.target.value.slice(0, 1000))}
                      placeholder="Write a comment as Guest…"
                      rows={2}
                      maxLength={1000}
                      aria-label="Write a comment as Guest"
                      className="min-h-11 max-h-32 flex-1 resize-y rounded-xl neumorphic-inset border-none bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    />
                    <button
                      type="submit"
                      disabled={!commentDraft.trim() || commentSending}
                      aria-label="Post comment"
                      className="neumorphic w-11 h-11 shrink-0 rounded-xl flex items-center justify-center text-primary disabled:opacity-50"
                    >
                      {commentSending ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                    </button>
                  </form>
                  <p className="text-[10px] text-muted-foreground">
                    Comments are public and appear as Guest.
                  </p>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
