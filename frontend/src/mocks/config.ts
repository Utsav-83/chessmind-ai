export const domains = ["auth", "games", "analysis", "explanations", "coach", "puzzles", "learning", "historical", "integrations"] as const;
export type MockDomain = typeof domains[number];
const raw = process.env.NEXT_PUBLIC_MOCK_DOMAINS;
export const mockedDomains: MockDomain[] = raw === undefined ? [...domains] : raw.split(",").map((item) => item.trim()).filter((item): item is MockDomain => domains.includes(item as MockDomain));
