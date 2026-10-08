const links = [
  { info: "privacy", label: "Privacy" },
  { info: "cookies", label: "Cookies" },
  { info: "faq", label: "FAQ" },
  { info: "terms", label: "Terms" },
];

export function LegalFooter() {
  return (
    <footer className="mx-auto w-full max-w-xl border-t border-border/50 px-4 py-5">
      <nav aria-label="Privacy, cookie, FAQ, and terms links" className="neumorphic mx-auto w-fit max-w-full flex flex-wrap justify-center gap-x-5 gap-y-2 px-4 py-2">
        {links.map(({ info, label }) => (
          <a
            key={info}
            href={`/?info=${info}`}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-muted-foreground underline-offset-4 hover:text-primary hover:underline"
          >
            {label}
          </a>
        ))}
      </nav>
    </footer>
  );
}
