import { weiToToken, scoreToPct, shortHex } from "@/lib/format";
import type { Address } from "@/lib/chain/config";

export interface AgentProfileCardProps {
  name: string;
  bond: bigint;
  score: bigint;
  coverageCap: bigint;
  identityURI: string;
  owner: Address;
}

export function AgentProfileCard(props: AgentProfileCardProps) {
  const { name, bond, score, coverageCap, identityURI, owner } = props;
  return (
    <section
      data-testid="agent-profile-card"
      className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5"
    >
      <header className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-[var(--text)]">{name}</h2>
        <span className="rounded-full bg-[var(--accent)]/15 px-2 py-0.5 text-xs font-medium text-[var(--accent)]">
          ERC-8004
        </span>
      </header>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-[var(--muted)]">Bonded</dt>
          <dd data-testid="profile-bond" className="font-mono text-[var(--text)]">
            {weiToToken(bond)} MNT
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Reputation</dt>
          <dd
            data-testid="profile-score"
            className="font-mono text-[var(--accent)]"
          >
            {scoreToPct(score)}
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Coverage cap</dt>
          <dd
            data-testid="profile-coverage"
            className="font-mono text-[var(--text)]"
          >
            {weiToToken(coverageCap)} MNT
          </dd>
        </div>
        <div>
          <dt className="text-[var(--muted)]">Owner</dt>
          <dd className="font-mono text-[var(--muted)]">{shortHex(owner)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[var(--muted)]">Identity</dt>
          <dd
            data-testid="profile-identity"
            className="truncate font-mono text-[var(--text)]"
          >
            {identityURI}
          </dd>
        </div>
      </dl>
    </section>
  );
}
