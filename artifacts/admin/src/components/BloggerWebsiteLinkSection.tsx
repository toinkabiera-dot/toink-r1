//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useEffect, useState } from "react";
import { CheckCircle2, Globe, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

const DEFAULT_BLOGGER_URL = "https://r1loyalty.blogspot.com/";

export function BloggerWebsiteLinkSection() {
  const [blogUrl, setBlogUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/admin/blogger-settings", { cache: "no-store" })
      .then((response) => response.json())
      .then((data: { blogUrl?: string }) => setBlogUrl(data.blogUrl || DEFAULT_BLOGGER_URL))
      .catch(() => setBlogUrl(DEFAULT_BLOGGER_URL));
  }, []);

  const handleSave = async () => {
    setMessage("");
    setSaving(true);
    try {
      const response = await fetch("/api/admin/blogger-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blogUrl }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage(data.error || "Failed to save link. Try again.");
        return;
      }

      setBlogUrl(data.blogUrl);
      setMessage("✓ Link saved!");
      try {
        new BroadcastChannel("r1-blogger-settings").postMessage({ blogUrl: data.blogUrl });
      } catch {}
      window.localStorage.setItem("r1-blogger-settings-updated", String(Date.now()));
    } catch {
      setMessage("Failed to save link. Try again.");
    } finally {
      setSaving(false);
      window.setTimeout(() => setMessage(""), 3500);
    }
  };

  return (
    <div className="neumorphic p-6 rounded-3xl space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-11 h-11 rounded-2xl neumorphic-inset flex items-center justify-center text-primary shrink-0">
          <Globe className="w-5 h-5" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-foreground">Blogger Website Link</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Set the public blog page shown in the Customer Portal.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <Label className="text-sm font-semibold text-foreground">Blogger Website Link</Label>
        <div className="flex flex-col sm:flex-row gap-2">
          <Input
            type="url"
            value={blogUrl}
            onChange={(event) => setBlogUrl(event.target.value)}
            placeholder={DEFAULT_BLOGGER_URL}
            className="h-11 rounded-2xl neumorphic-inset border-none bg-background px-4 text-sm"
          />
          <Button
            onClick={handleSave}
            disabled={saving}
            className="h-11 rounded-2xl font-bold px-5 shrink-0"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save Link"}
          </Button>
        </div>
        {message && (
          <p className={`text-xs font-semibold px-1 flex items-center gap-1 ${message.startsWith("✓") ? "text-emerald-600" : "text-destructive"}`}>
            {message.startsWith("✓") && <CheckCircle2 className="w-3.5 h-3.5" />}
            {message}
          </p>
        )}
      </div>
    </div>
  );
}