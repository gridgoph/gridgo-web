// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useProductHistory } from "../useProductHistory";

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
const go = async (delta: number) => {
  history.go(delta);
  await settle();
};
const open = () => renderHook(() => useProductHistory("board"));
type Flow = ReturnType<typeof open>["result"];
const push = (flow: Flow, ...pages: string[]) =>
  act(() => pages.forEach((p) => flow.current.push(p)));
const finish = async (flow: Flow, next?: string) => {
  act(() => flow.current.finish(next));
  await settle();
};
beforeEach(() => {
  history.pushState({ outside: true }, "", "/before");
  history.pushState({}, "", "/supplier/products");
});
afterEach(cleanup);

it.each([1, 2])("finishes again after %i Forward into finished work", async (steps) => {
  const { result } = open();
  push(result, "edit", "preview");
  await finish(result);
  expect(result.current.page).toBe("board");
  for (let i = 0; i < steps; i++) await go(1);
  expect(result.current.page).toBe("board");
  push(result, "second edit");
  await finish(result, "receipt");
  expect(result.current.page).toBe("receipt");
  await finish(result);
  expect(result.current.page).toBe("board");
  await go(1);
  expect(result.current.page).toBe("board");
});

it("does not reopen finished work with Back after skipping forward", async () => {
  const { result } = open();
  push(result, "edit", "preview");
  await finish(result);
  await go(2);
  push(result, "second edit");
  await go(-1);
  expect(result.current.page).toBe("board");
  await go(-1);
  expect(result.current.page).toBe("board");
});

it("finishes when Forward gets in before the step back", async () => {
  const { result } = open();
  push(result, "edit", "preview");
  await go(-1);
  expect(result.current.page).toBe("edit");
  history.forward();
  act(() => result.current.finish("receipt"));
  await settle(150);
  expect(result.current.page).toBe("receipt");
  expect(location.pathname).toBe("/supplier/products");
});

it("steps back once when finish is called twice", async () => {
  const { result } = open();
  push(result, "edit");
  act(() => {
    result.current.finish();
    result.current.finish();
  });
  await settle();
  expect(result.current.page).toBe("board");
  expect(location.pathname).toBe("/supplier/products");
});

it("finishes from entries left by an earlier load of the page", async () => {
  const first = open();
  push(first.result, "edit", "preview");
  first.unmount();
  const { result } = open();
  await go(-1);
  expect(result.current.page).toBe("board");
  push(result, "edit");
  await finish(result, "receipt");
  expect(result.current.page).toBe("receipt");
});

it("holds unsaved work when Back jumps past this load of the page", async () => {
  const first = open();
  push(first.result, "old edit");
  first.unmount();
  const { result } = open();
  push(result, "edit", "preview");
  const guard = vi.fn(() => false);
  result.current.guard.current = guard;
  await go(-3);
  expect(guard).toHaveBeenCalledWith("board", -2);
  expect(result.current.page).toBe("preview");
  // The steps are laid again, so leaving afterwards still works.
  result.current.guard.current = null;
  await go(-1);
  expect(result.current.page).toBe("edit");
  await finish(result);
  expect(result.current.page).toBe("board");
});

it("repeats a refused jump in one go", async () => {
  const { result } = open();
  push(result, "detail", "edit", "photos", "time");
  const guard = vi.fn<(target: string, delta: number) => boolean>(() => false);
  result.current.guard.current = guard;
  await go(-4);
  expect(guard).toHaveBeenCalledExactlyOnceWith("board", -4);
  expect(result.current.page).toBe("time");
  result.current.guard.current = null;
  act(() => result.current.jump(-4));
  await settle();
  expect(result.current.page).toBe("board");
  await go(1);
  expect(result.current.page).toBe("detail");
});
