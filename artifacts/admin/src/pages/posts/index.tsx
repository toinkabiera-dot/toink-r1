import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  CalendarDays,
  Heart,
  ImagePlus,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  Send,
  Trash2,
  Video,
  X,
} from "lucide-react";
import { Layout } from "@/components/layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { getAdminAccessToken, useAuth } from "@/lib/auth";
import { useLocation } from "wouter";

type PostType = "post" | "reminder";
type MediaType = "image" | "video";

interface SocialPost {
  id: number;
  postType: PostType;
  content: string;
  mediaKey: string | null;
  mediaType: MediaType | null;
  mediaUrl: string | null;
  createdBy: string;
  likeCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
}

interface UploadedMedia {
  mediaKey: string;
  mediaType: MediaType;
}

const MAX_MEDIA_BYTES = 100 * 1024 * 1024;
const MEDIA_ACCEPT =
  "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime";

async function getErrorMessage(response: Response) {
  try {
    const data = await response.json();
    if (typeof data?.error === "string") return data.error;
  } catch {}
  return `Request failed (${response.status}).`;
}

async function authorizedFetch(
  url: string,
  method: string,
  body?: unknown,
) {
  const token = await getAdminAccessToken();
  if (!token) throw new Error("Your admin session expired. Sign in again.");
  return fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function postDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-PH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function PostsPage() {
  const { isAuthenticated, isMaster } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const fileInput = useRef<HTMLInputElement>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<SocialPost | null>(null);
  const [postType, setPostType] = useState<PostType>("post");
  const [content, setContent] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [removeExistingMedia, setRemoveExistingMedia] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const previewUrl = useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : null),
    [selectedFile],
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    if (!isAuthenticated) {
      setLocation("/login");
      return;
    }
    if (!isMaster) {
      setLoading(false);
      return;
    }
    void loadPosts();
  }, [isAuthenticated, isMaster]);

  async function loadPosts() {
    setLoading(true);
    try {
      const response = await authorizedFetch("/api/admin/posts", "GET");
      if (!response.ok) throw new Error(await getErrorMessage(response));
      const result = await response.json();
      setPosts(Array.isArray(result) ? result : []);
    } catch (error) {
      toast({
        title: "Could not load posts",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  function resetEditor() {
    setEditorOpen(false);
    setEditing(null);
    setPostType("post");
    setContent("");
    setSelectedFile(null);
    setRemoveExistingMedia(false);
    if (fileInput.current) fileInput.current.value = "";
  }

  function startNewPost() {
    setEditing(null);
    setPostType("post");
    setContent("");
    setSelectedFile(null);
    setRemoveExistingMedia(false);
    setEditorOpen(true);
  }

  function startEditing(post: SocialPost) {
    setEditing(post);
    setPostType(post.postType);
    setContent(post.content);
    setSelectedFile(null);
    setRemoveExistingMedia(false);
    setEditorOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    if (file.size > MAX_MEDIA_BYTES) {
      event.target.value = "";
      toast({
        title: "File is too large",
        description: "Choose an image or video that is 100 MB or smaller.",
        variant: "destructive",
      });
      return;
    }
    setSelectedFile(file);
    setRemoveExistingMedia(false);
  }

  async function uploadSelectedMedia(file: File): Promise<UploadedMedia> {
    const token = await getAdminAccessToken();
    if (!token) throw new Error("Your admin session expired. Sign in again.");
    const response = await fetch("/api/admin/posts/media", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: file.name,
        size: file.size,
        contentType: file.type,
      }),
    });
    if (!response.ok) throw new Error(await getErrorMessage(response));
    const ticket = (await response.json()) as UploadedMedia & { uploadUrl: string };
    if (
      typeof ticket.uploadUrl !== "string" ||
      !ticket.uploadUrl ||
      typeof ticket.mediaKey !== "string"
    ) {
      throw new Error("Storage returned an invalid upload link. Please try again.");
    }

    try {
      const uploadResponse = await fetch(ticket.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploadResponse.ok) {
        throw new Error(`Storage rejected the upload (${uploadResponse.status}). Please try again.`);
      }
      return {
        mediaKey: ticket.mediaKey,
        mediaType: ticket.mediaType,
      };
    } catch (error) {
      await discardUploadedMedia(ticket.mediaKey);
      if (error instanceof TypeError) {
        throw new Error("Could not connect to Replit App Storage. Check your connection and try again.");
      }
      throw error;
    }
  }

  async function discardUploadedMedia(mediaKey: string) {
    try {
      await authorizedFetch("/api/admin/posts/media", "DELETE", { mediaKey });
    } catch {
      // The server also removes replaced media after a successful save.
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedContent = content.trim();
    if (postType === "reminder" && !trimmedContent) {
      toast({
        title: "Reminder message required",
        description: "Add a message so customers know what the reminder is about.",
        variant: "destructive",
      });
      return;
    }
    if (
      !trimmedContent &&
      !selectedFile &&
      !(editing?.mediaKey && !removeExistingMedia)
    ) {
      toast({
        title: "Add text or media",
        description: "A post needs a message, an image, or a video.",
        variant: "destructive",
      });
      return;
    }

    setSaving(true);
    let newlyUploadedKey: string | null = null;
    try {
      let mediaKey = editing?.mediaKey ?? null;
      let mediaType = editing?.mediaType ?? null;
      if (removeExistingMedia) {
        mediaKey = null;
        mediaType = null;
      }
      if (selectedFile) {
        const uploaded = await uploadSelectedMedia(selectedFile);
        mediaKey = uploaded.mediaKey;
        mediaType = uploaded.mediaType;
        newlyUploadedKey = uploaded.mediaKey;
      }

      const body = {
        postType,
        content: trimmedContent,
        mediaKey,
        mediaType,
      };
      const url = editing ? `/api/admin/posts/${editing.id}` : "/api/admin/posts";
      const response = await authorizedFetch(url, editing ? "PATCH" : "POST", body);
      if (!response.ok) throw new Error(await getErrorMessage(response));

      newlyUploadedKey = null;
      toast({
        title: editing ? "Post updated" : "Post published",
        description: "The customer feed is now up to date.",
      });
      resetEditor();
      await loadPosts();
    } catch (error) {
      if (newlyUploadedKey) await discardUploadedMedia(newlyUploadedKey);
      toast({
        title: "Could not save post",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }

  async function deletePost(post: SocialPost) {
    const confirmed = window.confirm(
      `Delete this ${post.postType === "reminder" ? "reminder" : "post"}? Its likes and comments will also be deleted.`,
    );
    if (!confirmed) return;
    setDeletingId(post.id);
    try {
      const response = await authorizedFetch(`/api/admin/posts/${post.id}`, "DELETE");
      if (!response.ok) throw new Error(await getErrorMessage(response));
      setPosts((current) => current.filter((item) => item.id !== post.id));
      toast({ title: "Post deleted" });
    } catch (error) {
      toast({
        title: "Could not delete post",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setDeletingId(null);
    }
  }

  const currentMediaUrl = selectedFile
    ? previewUrl
    : removeExistingMedia
      ? null
      : editing?.mediaUrl ?? null;
  const currentMediaType: MediaType | null = selectedFile
    ? selectedFile.type.startsWith("video/")
      ? "video"
      : "image"
    : removeExistingMedia
      ? null
      : editing?.mediaType ?? null;

  return (
    <Layout>
      <div className="flex flex-col gap-6 pb-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-foreground">Customer Posts</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Publish posts and reminders to the customer website feed.
            </p>
          </div>
          {isMaster && (
            <Button
              onClick={startNewPost}
              className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold gap-2"
            >
              <Plus className="w-4 h-4" />
              New Post
            </Button>
          )}
        </div>

        {!isMaster ? (
          <div className="neumorphic rounded-3xl p-6 text-sm text-muted-foreground">
            Only the master admin can create or manage customer posts.
          </div>
        ) : (
          <>
            {editorOpen && (
              <form
                onSubmit={(event) => void handleSubmit(event)}
                className="neumorphic rounded-3xl p-5 sm:p-6 flex flex-col gap-5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-bold text-foreground">
                      {editing ? "Edit post" : "Create a post"}
                    </h2>
                    <p className="text-xs text-muted-foreground mt-1">
                      Published posts appear in the customer feed immediately.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetEditor}
                    disabled={saving}
                    aria-label="Close editor"
                    className="neumorphic w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPostType("post")}
                    aria-pressed={postType === "post"}
                    className={`neumorphic rounded-2xl p-3 text-left flex items-center gap-3 ${
                      postType === "post" ? "ring-2 ring-primary" : ""
                    }`}
                  >
                    <Send className="w-5 h-5 text-primary" />
                    <span>
                      <span className="block text-sm font-bold text-foreground">Post</span>
                      <span className="block text-xs text-muted-foreground">General update</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPostType("reminder")}
                    aria-pressed={postType === "reminder"}
                    className={`neumorphic rounded-2xl p-3 text-left flex items-center gap-3 ${
                      postType === "reminder" ? "ring-2 ring-primary" : ""
                    }`}
                  >
                    <CalendarDays className="w-5 h-5 text-amber-600" />
                    <span>
                      <span className="block text-sm font-bold text-foreground">Reminder</span>
                      <span className="block text-xs text-muted-foreground">Highlighted reminder post</span>
                    </span>
                  </button>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="social-post-content" className="text-sm font-semibold">
                    Message
                  </Label>
                  <textarea
                    id="social-post-content"
                    value={content}
                    onChange={(event) => setContent(event.target.value.slice(0, 5000))}
                    maxLength={5000}
                    rows={5}
                    placeholder={
                      postType === "reminder"
                        ? "Write the reminder for customers…"
                        : "Write an update for customers…"
                    }
                    className="w-full rounded-2xl neumorphic-inset border-none bg-background px-4 py-3 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <p className="text-right text-[11px] text-muted-foreground">
                    {content.length}/5000
                  </p>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Image or video (optional)</Label>
                  <input
                    ref={fileInput}
                    type="file"
                    accept={MEDIA_ACCEPT}
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => fileInput.current?.click()}
                      disabled={saving}
                      className="h-10 rounded-xl gap-2"
                    >
                      <ImagePlus className="w-4 h-4" />
                      {selectedFile ? "Choose another file" : "Upload image or video"}
                    </Button>
                    {editing?.mediaKey && !selectedFile && !removeExistingMedia && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setRemoveExistingMedia(true)}
                        disabled={saving}
                        className="h-10 rounded-xl text-destructive"
                      >
                        Remove current media
                      </Button>
                    )}
                    {selectedFile && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setSelectedFile(null);
                          if (fileInput.current) fileInput.current.value = "";
                        }}
                        disabled={saving}
                        className="h-10 rounded-xl"
                      >
                        Clear selection
                      </Button>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    JPG, PNG, WEBP, GIF, MP4, WEBM, or MOV. Maximum file size: 100 MB.
                  </p>
                  {currentMediaUrl && currentMediaType === "image" && (
                    <img
                      src={currentMediaUrl}
                      alt="Post media preview"
                      className="max-h-72 w-full rounded-2xl object-contain bg-black/5"
                    />
                  )}
                  {currentMediaUrl && currentMediaType === "video" && (
                    <video
                      src={currentMediaUrl}
                      controls
                      playsInline
                      className="max-h-72 w-full rounded-2xl bg-black"
                    />
                  )}
                  {removeExistingMedia && (
                    <p className="text-xs text-muted-foreground">Current media will be removed when saved.</p>
                  )}
                  {selectedFile && (
                    <p className="text-xs text-muted-foreground break-all">
                      Selected: {selectedFile.name}
                    </p>
                  )}
                </div>

                <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetEditor}
                    disabled={saving}
                    className="h-11 rounded-2xl"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={saving}
                    className="h-11 rounded-2xl bg-primary text-primary-foreground font-bold gap-2"
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                    {saving ? "Uploading and publishing…" : editing ? "Save changes" : "Publish"}
                  </Button>
                </div>
              </form>
            )}

            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-foreground">
                Published posts <span className="text-sm text-muted-foreground">({posts.length})</span>
              </h2>
              <Button
                variant="outline"
                onClick={() => void loadPosts()}
                disabled={loading}
                className="h-9 rounded-xl"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Refresh"}
              </Button>
            </div>

            {loading ? (
              <div className="neumorphic rounded-2xl p-8 text-center text-sm text-muted-foreground">
                Loading posts…
              </div>
            ) : posts.length === 0 ? (
              <div className="neumorphic rounded-3xl p-8 text-center">
                <div className="mx-auto mb-3 w-12 h-12 rounded-full neumorphic flex items-center justify-center text-primary">
                  <ImagePlus className="w-5 h-5" />
                </div>
                <p className="font-bold text-foreground">No posts yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Create a post or reminder to show it on the customer website.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {posts.map((post) => (
                  <article
                    key={post.id}
                    className="neumorphic rounded-3xl p-4 sm:p-5 flex flex-col gap-3 min-w-0"
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`w-10 h-10 shrink-0 rounded-full neumorphic-inset flex items-center justify-center ${
                          post.postType === "reminder" ? "text-amber-600" : "text-primary"
                        }`}
                      >
                        {post.postType === "reminder" ? (
                          <CalendarDays className="w-5 h-5" />
                        ) : (
                          <Send className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-foreground">
                            {post.postType === "reminder" ? "Reminder" : "Post"}
                          </h3>
                          <span className="text-[11px] text-muted-foreground">
                            {postDate(post.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Published by {post.createdBy}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => startEditing(post)}
                          aria-label="Edit post"
                          className="neumorphic w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-primary"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void deletePost(post)}
                          disabled={deletingId === post.id}
                          aria-label="Delete post"
                          className="neumorphic w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-destructive disabled:opacity-50"
                        >
                          {deletingId === post.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {post.content && (
                      <p className="text-sm text-foreground whitespace-pre-wrap break-words">
                        {post.content}
                      </p>
                    )}
                    {post.mediaUrl && post.mediaType === "image" && (
                      <img
                        src={post.mediaUrl}
                        alt="Published post"
                        loading="lazy"
                        className="block max-h-80 w-full rounded-2xl object-contain bg-black/5"
                      />
                    )}
                    {post.mediaUrl && post.mediaType === "video" && (
                      <video
                        src={post.mediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="block max-h-80 w-full rounded-2xl bg-black"
                      />
                    )}

                    <div className="flex items-center gap-4 border-t border-border/40 pt-3 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <Heart className="w-4 h-4" />
                        {post.likeCount} likes
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MessageCircle className="w-4 h-4" />
                        {post.commentCount} comments
                      </span>
                      {post.mediaType && (
                        <span className="ml-auto inline-flex items-center gap-1">
                          {post.mediaType === "video" ? (
                            <Video className="w-4 h-4" />
                          ) : (
                            <ImagePlus className="w-4 h-4" />
                          )}
                          {post.mediaType}
                        </span>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
