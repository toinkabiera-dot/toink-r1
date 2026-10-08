import type { PublicInfoPageId } from "./LegalInfoPage";

const links: { id: PublicInfoPageId; label: string }[] = [
  { id: "privacy", label: "Privacy" },
  { id: "cookies", label: "Cookies" },
  { id: "faq", label: "FAQ" },
  { id: "terms", label: "Terms" },
];

export function LegalFooter({
  onNavigate,
}: {
  onNavigate?: (page: PublicInfoPageId) => void;
}) {
  return (
    <footer className="mt-8 border-t border-border/50 px-2 py-5">
      <nav aria-label="Privacy, cookie, FAQ, and terms links" className="flex flex-wrap justify-center gap-x-5 gap-y-2">
        {links.map(({ id, label }) => (
          <a
            key={id}
            href={`/?info=${id}`}
            onClick={onNavigate ? (event) => {
              event.preventDefault();
              onNavigate(id);
            } : undefined}
            className="text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
          >
            {label}
          </a>
        ))}
      </nav>
      <p className="mt-3 text-center text-[10px] text-muted-foreground/70">
        R1 Loyalty
      </p>
    </footer>
  );
}
