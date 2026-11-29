import { isEventInside } from "../src/utils";

describe("isEventInside", () => {
  let parent: HTMLElement;
  let child: HTMLElement;
  let outside: HTMLElement;

  beforeEach(() => {
    parent = document.createElement("div");
    child = document.createElement("span");
    outside = document.createElement("div");
    parent.appendChild(child);
    document.body.append(parent, outside);
  });

  afterEach(() => {
    document.body.innerHTML = "";
  });

  const dispatchOn = (target: EventTarget, check: (e: Event) => void) => {
    const handler = (e: Event) => check(e);
    document.addEventListener("click", handler);
    target.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    document.removeEventListener("click", handler);
  };

  test("target 为节点自身时返回 true", () => {
    dispatchOn(parent, (e) => expect(isEventInside(e, parent)).toBe(true));
  });

  test("target 为子孙节点时返回 true", () => {
    dispatchOn(child, (e) => expect(isEventInside(e, parent)).toBe(true));
  });

  test("target 在外部时返回 false", () => {
    dispatchOn(outside, (e) => expect(isEventInside(e, parent)).toBe(false));
  });

  test("忽略 null / undefined 节点", () => {
    dispatchOn(child, (e) => {
      expect(isEventInside(e, null, undefined)).toBe(false);
      expect(isEventInside(e, null, parent)).toBe(true);
    });
  });

  test("target 在冒泡过程中被移出 DOM 时仍能通过 composedPath 判定在内部", () => {
    // 模拟：点击弹层内的按钮后，按钮被重新渲染（移除）
    child.addEventListener("click", () => child.remove());
    dispatchOn(child, (e) => {
      expect(parent.contains(child)).toBe(false);
      expect(isEventInside(e, parent)).toBe(true);
    });
  });

  test("能穿透 Shadow DOM（document 上 target 被重定向为 host）", () => {
    const host = document.createElement("div");
    parent.appendChild(host);
    const shadow = host.attachShadow({ mode: "open" });
    const inner = document.createElement("button");
    shadow.appendChild(inner);

    const handler = (e: Event) => {
      expect(isEventInside(e, inner)).toBe(true);
      expect(isEventInside(e, parent)).toBe(true);
    };
    document.addEventListener("click", handler);
    inner.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    document.removeEventListener("click", handler);
  });

  test("不支持 composedPath 时回退到 contains 判断", () => {
    const fakeEvent = { target: child } as unknown as Event;
    expect(isEventInside(fakeEvent, parent)).toBe(true);
    expect(isEventInside(fakeEvent, outside)).toBe(false);
  });

  test("target 非 Node（如 window）时不会调用 contains 抛错", () => {
    const fakeEvent = { target: window, composedPath: () => [window] } as unknown as Event;
    expect(isEventInside(fakeEvent, parent)).toBe(false);
  });

  test("target 为 null 时返回 false", () => {
    const fakeEvent = { target: null } as unknown as Event;
    expect(isEventInside(fakeEvent, parent)).toBe(false);
  });
});
