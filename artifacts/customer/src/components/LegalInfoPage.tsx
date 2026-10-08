export type PublicInfoPageId = "privacy" | "cookies" | "faq" | "terms";

export function isPublicInfoPageId(value: string | null): value is PublicInfoPageId {
  return value === "privacy" || value === "cookies" || value === "faq" || value === "terms";
}

const pageTitles: Record<PublicInfoPageId, string> = {
  privacy: "Privacy Policy",
  cookies: "Cookies & Browser Storage",
  faq: "Frequently Asked Questions",
  terms: "Terms & Conditions",
};

function DraftNotice() {
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950">
      <strong>Draft for review.</strong> Privacy, cookie, and terms details need confirmation from the
      program operator and qualified legal review before publication. This page is general
      information, not legal advice.
    </div>
  );
}

function PolicySection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="neumorphic rounded-2xl p-4 sm:p-5">
      <h2 className="font-bold text-foreground">{title}</h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

function PrivacyDraft() {
  return (
    <>
      <DraftNotice />
      <PolicySection title="Information used by the loyalty service">
        <p>
          Customer registration asks for a full name, Philippine mobile number, and selected R1
          station. The service also creates a QR code and keeps the points and transaction records
          needed to run the loyalty program.
        </p>
        <p>
          Station and admin tools also use account and session information to sign users in and
          protect access to the system.
        </p>
      </PolicySection>
      <PolicySection title="How information is used">
        <p>
          Information is used to register members, identify loyalty accounts, record eligible
          transactions, calculate points, process rewards, and help staff review account or
          transaction questions.
        </p>
      </PolicySection>
      <PolicySection title="Service providers and security">
        <p>
          The apps use Firebase services for app authentication or notifications and hosted
          infrastructure to operate the service. The program operator must confirm the exact
          providers, data they receive, and applicable storage locations before this draft is
          treated as final.
        </p>
      </PolicySection>
      <PolicySection title="Requests and details still to confirm">
        <p>
          The operator should add its exact registered legal name, a privacy contact, the process
          for access or correction requests, and the retention period for account and transaction
          records. Contact the R1 station where the membership was registered while those details
          are being confirmed.
        </p>
      </PolicySection>
    </>
  );
}

function CookiesDraft() {
  return (
    <>
      <DraftNotice />
      <PolicySection title="Browser storage">
        <p>
          The station and admin apps use browser storage to keep their sign-in sessions and app
          state. Clearing browser storage can sign a user out or reset saved app preferences.
        </p>
      </PolicySection>
      <PolicySection title="Cookies and tracking">
        <p>
          This draft does not confirm whether any analytics or advertising cookies are enabled.
          The operator should review deployed scripts and third-party tools before stating that
          tracking is or is not used, and provide any consent controls required for the users'
          locations.
        </p>
      </PolicySection>
    </>
  );
}

function TermsDraft() {
  return (
    <>
      <DraftNotice />
      <PolicySection title="Using the R1 Loyalty Program">
        <p>
          Members register with their name, mobile number, and a preferred station. The program
          uses the QR code associated with the account to help staff find the member's loyalty
          record.
        </p>
      </PolicySection>
      <PolicySection title="Earning and redeeming points">
        <p>
          Points are calculated from recorded eligible fuel transactions using the current rates
          shown in the Mechanics section. Members can present their QR code at an R1 station to
          request a reward, subject to the current reward options and station processing.
        </p>
        <p>
          If a transaction or point balance looks incorrect, ask station staff to review the
          transaction record.
        </p>
      </PolicySection>
      <PolicySection title="Program rules to confirm">
        <p>
          Before publication, the operator should confirm eligibility and minimum age, point
          expiry, changes to rates or rewards, account restrictions, complaint handling, the
          responsible legal entity, and governing law.
        </p>
      </PolicySection>
    </>
  );
}

function Faq() {
  return (
    <>
      <PolicySection title="How do I earn points?">
        <p>
          Eligible fuel purchases earn points based on the current per-litre rate for that fuel
          type. See the Mechanics section for the rates currently shown by the program.
        </p>
      </PolicySection>
      <PolicySection title="How do I redeem a reward?">
        <p>
          Visit an R1 station, show your QR code from the Home tab, and ask station staff to
          process the redemption. Reward availability may vary.
        </p>
      </PolicySection>
      <PolicySection title="How do I join?">
        <p>
          Open the Register tab and provide your name, Philippine mobile number, and nearest R1
          station. You can also ask station staff to help you enroll.
        </p>
      </PolicySection>
      <PolicySection title="What should I do if points are missing?">
        <p>
          Ask the station where the purchase was made to review the transaction. If possible,
          provide the purchase date and receipt so staff can find the correct record.
        </p>
      </PolicySection>
    </>
  );
}

export function LegalInfoPage({ page }: { page: PublicInfoPageId }) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 pb-4">
      <div className="py-1">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">R1 Loyalty</p>
        <h1 className="mt-1 text-2xl font-black text-foreground">{pageTitles[page]}</h1>
      </div>
      {page === "privacy" && <PrivacyDraft />}
      {page === "cookies" && <CookiesDraft />}
      {page === "faq" && <Faq />}
      {page === "terms" && <TermsDraft />}
    </div>
  );
}
