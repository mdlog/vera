// === REAL INTEGRATION SEAM: IPFS gateway ===
// thesisHash on-chain -> natural-language thesis text pinned to IPFS.
// Default fetcher hits a public gateway. Tests inject a fake fetcher.
type ThesisFetcher = (hash: string) => Promise<string>;

const GATEWAY =
  process.env.NEXT_PUBLIC_IPFS_GATEWAY ?? "https://ipfs.io/ipfs/";

const defaultFetcher: ThesisFetcher = async (hash: string) => {
  // MVP: thesisHash is treated as the IPFS CID path segment.
  const res = await fetch(`${GATEWAY}${hash}`);
  if (!res.ok) throw new Error(`ipfs ${res.status}`);
  return (await res.text()).trim();
};

let fetcher: ThesisFetcher = defaultFetcher;

export async function resolveThesis(thesisHash: string): Promise<string> {
  try {
    return await fetcher(thesisHash);
  } catch {
    return "Thesis unavailable (IPFS resolution pending)";
  }
}

export function __setThesisFetcherForTest(f: ThesisFetcher | null): void {
  fetcher = f ?? defaultFetcher;
}
