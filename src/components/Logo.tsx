import Link from "next/link";

export default function Logo({ tagline }: { tagline?: string }) {
  return (
    <Link href="/" className="brand-logo">
      <img src="/logo.png" alt="bullone" />
      {tagline && <span className="tagline">{tagline}</span>}
    </Link>
  );
}
