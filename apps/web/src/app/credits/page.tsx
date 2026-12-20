import type { Metadata } from "next";
import Link from "next/link";
import { CREDITS } from "@/lib/credits";

export const metadata: Metadata = {
  title: "Credits and licenses",
  description: "The people and projects whose work Khelghar uses, and their licenses.",
};

export default function CreditsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
      <Link href="/" className="text-sm text-muted hover:text-fg">
        ← All games
      </Link>
      <h1 className="mt-2 text-3xl sm:text-4xl">Credits and licences</h1>
      <p className="mt-2 text-muted">
        Khelghar is made for fun, with help from the people and projects below. Thank you.
      </p>

      {CREDITS.map((section) => (
        <section key={section.title} className="mt-10">
          <h2 className="text-2xl">{section.title}</h2>
          {section.intro && <p className="mt-2 text-sm text-muted">{section.intro}</p>}
          <ul className="mt-4 border-t border-line">
            {section.items.map((c) => (
              <li key={c.id} id={c.id} className="scroll-mt-20 border-b border-line py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-semibold">
                    {c.sourceUrl ? (
                      <a
                        href={c.sourceUrl}
                        className="underline decoration-line hover:decoration-fg"
                        rel="noreferrer"
                      >
                        {c.name}
                      </a>
                    ) : (
                      c.name
                    )}
                  </h3>
                  <span className="text-sm text-muted">
                    {c.licenseUrl ? (
                      <a href={c.licenseUrl} className="underline" rel="noreferrer">
                        {c.license}
                      </a>
                    ) : (
                      c.license
                    )}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted">By {c.by}</p>
                <p className="mt-1 text-sm">Used in: {c.usedIn}</p>
                {c.note && <p className="mt-1 text-sm text-muted">{c.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
