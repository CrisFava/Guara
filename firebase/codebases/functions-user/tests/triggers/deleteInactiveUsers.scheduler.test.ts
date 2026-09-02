import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O trigger está desativado de propósito (o export está comentado no index.ts),
// mas o código segue vivo — estes testes o protegem caso volte a ser exportado.
vi.mock("firebase-functions/scheduler", () => ({
  onSchedule: (_config: unknown, handler: () => Promise<void>) => handler,
}));

const { deleteInactiveUsers } = await import(
  "../../src/triggers/deleteInactiveUsers.scheduler"
);
const { auth } = await import("functions-shared");

const NOW = Date.UTC(2026, 5, 30);
const DAY = 24 * 60 * 60 * 1000;

function user(overrides: Record<string, unknown> = {}) {
  return {
    uid: "u1",
    customClaims: undefined,
    metadata: { creationTime: new Date(NOW - 30 * DAY).toISOString() },
    ...overrides,
  };
}

describe("deleteInactiveUsers (scheduler)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.mocked(auth.listUsers).mockResolvedValue({
      users: [],
      pageToken: undefined,
    });
    vi.mocked(auth.deleteUsers).mockResolvedValue(undefined as any);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("deletes nothing when there are no users", async () => {
    await deleteInactiveUsers();
    expect(auth.deleteUsers).not.toHaveBeenCalled();
  });

  it("deletes an incomplete signup older than 7 days", async () => {
    vi.mocked(auth.listUsers).mockResolvedValueOnce({
      users: [user()],
      pageToken: undefined,
    });

    await deleteInactiveUsers();

    expect(auth.deleteUsers).toHaveBeenCalledWith(["u1"]);
  });

  it("keeps a user who already completed signup, however old", async () => {
    vi.mocked(auth.listUsers).mockResolvedValueOnce({
      users: [user({ customClaims: { complete: true } })],
      pageToken: undefined,
    });

    await deleteInactiveUsers();

    expect(auth.deleteUsers).not.toHaveBeenCalled();
  });

  it("keeps an incomplete signup younger than 7 days", async () => {
    vi.mocked(auth.listUsers).mockResolvedValueOnce({
      users: [
        user({
          metadata: { creationTime: new Date(NOW - 2 * DAY).toISOString() },
        }),
      ],
      pageToken: undefined,
    });

    await deleteInactiveUsers();

    expect(auth.deleteUsers).not.toHaveBeenCalled();
  });

  it("keeps a signup sitting exactly on the 7-day boundary", async () => {
    vi.mocked(auth.listUsers).mockResolvedValueOnce({
      users: [
        user({
          metadata: { creationTime: new Date(NOW - 7 * DAY).toISOString() },
        }),
      ],
      pageToken: undefined,
    });

    await deleteInactiveUsers();

    expect(auth.deleteUsers).not.toHaveBeenCalled();
  });

  it("deletes only the expired users in a mixed page", async () => {
    vi.mocked(auth.listUsers).mockResolvedValueOnce({
      users: [
        user({ uid: "old-incomplete" }),
        user({ uid: "complete", customClaims: { complete: true } }),
        user({
          uid: "fresh",
          metadata: { creationTime: new Date(NOW - DAY).toISOString() },
        }),
      ],
      pageToken: undefined,
    });

    await deleteInactiveUsers();

    expect(auth.deleteUsers).toHaveBeenCalledWith(["old-incomplete"]);
  });

  it("walks every page until the pageToken runs out", async () => {
    vi.mocked(auth.listUsers)
      .mockResolvedValueOnce({
        users: [user({ uid: "page1" })],
        pageToken: "token-2",
      })
      .mockResolvedValueOnce({
        users: [user({ uid: "page2" })],
        pageToken: undefined,
      });

    await deleteInactiveUsers();

    expect(auth.listUsers).toHaveBeenCalledTimes(2);
    expect(auth.listUsers).toHaveBeenNthCalledWith(2, 1000, "token-2");
    expect(auth.deleteUsers).toHaveBeenCalledWith(["page1"]);
    expect(auth.deleteUsers).toHaveBeenCalledWith(["page2"]);
  });

  it("skips the delete call for a page with nothing expired", async () => {
    vi.mocked(auth.listUsers)
      .mockResolvedValueOnce({
        users: [user({ uid: "complete", customClaims: { complete: true } })],
        pageToken: "token-2",
      })
      .mockResolvedValueOnce({
        users: [user({ uid: "expired" })],
        pageToken: undefined,
      });

    await deleteInactiveUsers();

    expect(auth.deleteUsers).toHaveBeenCalledTimes(1);
    expect(auth.deleteUsers).toHaveBeenCalledWith(["expired"]);
  });
});
