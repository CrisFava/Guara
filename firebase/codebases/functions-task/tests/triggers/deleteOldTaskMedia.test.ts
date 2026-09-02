import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("firebase-functions/scheduler", () => ({
  onSchedule: (_config: unknown, handler: () => Promise<void>) => handler,
}));
vi.mock("../../src/repositories/task.repository", () => ({
  TaskRepository: { listWithMedia: vi.fn(), clearMedia: vi.fn() },
}));

const { deleteOldTaskMedia } = await import(
  "../../src/triggers/deleteOldTaskMedia"
);
const { TaskRepository } = await import("../../src/repositories/task.repository");
const { bucket } = await import("functions-shared");

const NOW = Date.UTC(2026, 5, 1);
const DAY = 24 * 60 * 60 * 1000;

function task(overrides: Record<string, unknown> = {}) {
  return {
    taskId: "task-1",
    companyId: "company-1",
    createdAt: NOW - 40 * DAY,
    ...overrides,
  } as any;
}

describe("deleteOldTaskMedia (scheduler)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.mocked(TaskRepository.listWithMedia).mockResolvedValue([]);
    vi.mocked(TaskRepository.clearMedia).mockResolvedValue(undefined as any);
    vi.mocked(bucket.deleteFiles).mockResolvedValue(undefined as any);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does nothing when no task has media", async () => {
    await deleteOldTaskMedia();
    expect(bucket.deleteFiles).not.toHaveBeenCalled();
    expect(TaskRepository.clearMedia).not.toHaveBeenCalled();
  });

  it("deletes media older than 31 days and clears it on the task", async () => {
    vi.mocked(TaskRepository.listWithMedia).mockResolvedValueOnce([task()]);

    await deleteOldTaskMedia();

    expect(bucket.deleteFiles).toHaveBeenCalledWith({
      prefix: "client/company-1/tasks/task-1/",
    });
    expect(TaskRepository.clearMedia).toHaveBeenCalledWith("task-1");
  });

  it("keeps media younger than 31 days", async () => {
    vi.mocked(TaskRepository.listWithMedia).mockResolvedValueOnce([
      task({ createdAt: NOW - 10 * DAY }),
    ]);

    await deleteOldTaskMedia();

    expect(bucket.deleteFiles).not.toHaveBeenCalled();
    expect(TaskRepository.clearMedia).not.toHaveBeenCalled();
  });

  it("keeps media that is exactly one day short of the cutoff", async () => {
    vi.mocked(TaskRepository.listWithMedia).mockResolvedValueOnce([
      task({ createdAt: NOW - 30 * DAY }),
    ]);

    await deleteOldTaskMedia();

    expect(bucket.deleteFiles).not.toHaveBeenCalled();
  });

  it("deletes media that is exactly at the 31-day cutoff", async () => {
    vi.mocked(TaskRepository.listWithMedia).mockResolvedValueOnce([
      task({ createdAt: NOW - 31 * DAY }),
    ]);

    await deleteOldTaskMedia();

    expect(bucket.deleteFiles).toHaveBeenCalledTimes(1);
  });

  it("still clears the task's media when the bucket deletion fails", async () => {
    vi.mocked(TaskRepository.listWithMedia).mockResolvedValueOnce([task()]);
    vi.mocked(bucket.deleteFiles).mockRejectedValueOnce(new Error("gcs down"));

    await deleteOldTaskMedia();

    expect(TaskRepository.clearMedia).toHaveBeenCalledWith("task-1");
  });

  it("processes only the expired tasks in a mixed batch", async () => {
    vi.mocked(TaskRepository.listWithMedia).mockResolvedValueOnce([
      task({ taskId: "old-1", createdAt: NOW - 60 * DAY }),
      task({ taskId: "fresh", createdAt: NOW - 2 * DAY }),
      task({ taskId: "old-2", companyId: "company-2", createdAt: NOW - 32 * DAY }),
    ]);

    await deleteOldTaskMedia();

    expect(TaskRepository.clearMedia).toHaveBeenCalledTimes(2);
    expect(TaskRepository.clearMedia).toHaveBeenCalledWith("old-1");
    expect(TaskRepository.clearMedia).toHaveBeenCalledWith("old-2");
    expect(bucket.deleteFiles).toHaveBeenCalledWith({
      prefix: "client/company-2/tasks/old-2/",
    });
  });
});
