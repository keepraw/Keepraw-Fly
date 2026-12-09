import { beforeEach, afterEach, expect, it, vi } from "vitest";

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

it("deduplicates in-flight loads and does not depend on CacheStorage permission", async () => {
  vi.stubGlobal("caches", {
    open: async () => {
      throw new Error("denied");
    },
  });
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  const fetch = vi.fn(async () => {
    await ready;
    return Response.json({ app: { loading: "Chargement" } });
  });
  vi.stubGlobal("fetch", fetch);
  const { loadTranslation } = await import("./resources");
  const first = loadTranslation("fr-FR");
  expect(loadTranslation("fr-FR")).toBe(first);
  release();
  await expect(first).resolves.toEqual({ app: { loading: "Chargement" } });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("reads cached resources offline without a network request", async () => {
  const fetch = vi.fn(() => {
    throw new Error("offline");
  });
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async () => Response.json({ app: { loading: "読み込み中" } }),
    }),
  });
  const { loadTranslation } = await import("./resources");
  await expect(loadTranslation("ja-JP")).resolves.toEqual({
    app: { loading: "読み込み中" },
  });
  expect(fetch).not.toHaveBeenCalled();
});

it("retries a failed fetch and serves the translation before its cache write settles", async () => {
  const translation = { app: { loading: "불러오는 중" } };
  const fetch = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json(translation));
  let rejectWrite!: (error: Error) => void;
  const put = vi.fn(
    () =>
      new Promise<void>((_, reject) => {
        rejectWrite = reject;
      }),
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("caches", {
    open: async () => ({ match: async () => undefined, put }),
  });
  const { loadTranslation } = await import("./resources");
  await expect(loadTranslation("ko-KR")).rejects.toThrow("offline");
  await expect(loadTranslation("ko-KR")).resolves.toEqual(translation);
  expect(put).toHaveBeenCalledOnce();
  rejectWrite(new Error("quota"));
  await expect(loadTranslation("ko-KR")).resolves.toEqual(translation);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("repairs a malformed cached resource online instead of failing every retry", async () => {
  const remove = vi.fn(async () => true);
  const put = vi.fn(async () => {});
  const fetch = vi.fn(async () =>
    Response.json({ app: { loading: "Chargement" } }),
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("caches", {
    open: async () => ({
      match: async () => new Response("{broken"),
      delete: remove,
      put,
    }),
  });
  const { loadTranslation, resourceUrls } = await import("./resources");
  await expect(loadTranslation("fr-FR")).resolves.toEqual({
    app: { loading: "Chargement" },
  });
  expect(remove).toHaveBeenCalledWith(resourceUrls["./fr-FR.json"]);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(put).toHaveBeenCalledTimes(1);
});
