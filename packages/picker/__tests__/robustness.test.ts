import Picker from "../src/index";
import pickerProvider from "../src/provider";

/**
 * 针对健壮性修复（内存泄漏、兼容性、边界条件）的补充测试
 */
describe("Picker 健壮性", () => {
  let container: HTMLElement;
  let pickers: Picker[];

  const createPicker = (options: ConstructorParameters<typeof Picker>[1], target: HTMLElement | (() => HTMLElement) | null = container) => {
    const picker = new Picker(target, options);
    pickers.push(picker);
    return picker;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    container = document.createElement("div");
    document.body.appendChild(container);
    pickers = [];
    pickerProvider.pickers = [];
  });

  afterEach(() => {
    pickers.forEach((p) => p.destroy());
    pickers = [];
    pickerProvider.pickers = [];
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    document.body.innerHTML = "";
    document.body.className = "";
  });

  describe("配置项", () => {
    test("值为 undefined 的配置项不覆盖默认值", () => {
      const picker = createPicker({ placement: undefined, zIndex: undefined, trigger: undefined });
      expect(picker.$wrapperContent.classList.contains("epicker-placement-br")).toBe(true);
      picker.open = true;
      jest.runAllTimers();
      expect(picker.$wrapperContent.style.zIndex).toBe("1000");
    });

    test("options 为 null / undefined 时使用默认值", () => {
      const p1 = createPicker(null as any);
      const p2 = createPicker(undefined as any);
      expect(p1.$wrapperContent.classList.contains("epicker-placement-br")).toBe(true);
      expect(p2.$wrapperContent.classList.contains("epicker-placement-br")).toBe(true);
    });

    test("wrapClassName 含多余空白 / 制表符时仍能正确添加", () => {
      const picker = createPicker({ wrapClassName: "  a\tb  c " });
      ["a", "b", "c"].forEach((c) => expect(picker.$wrapperContent.classList.contains(c)).toBe(true));
    });

    test("wrapClassName 为纯空白时不抛错", () => {
      expect(() => createPicker({ wrapClassName: "   " })).not.toThrow();
    });

    test("wrapClassName 非字符串时忽略", () => {
      const picker = createPicker({ wrapClassName: 123 as any });
      expect(picker.$wrapperContent.className).not.toContain("123");
    });

    test("content 为函数时使用其返回值", () => {
      const picker = createPicker({ content: () => "<i>fn</i>" });
      expect(picker.$body.innerHTML).toBe("<i>fn</i>");
    });

    test("content 非字符串非函数时内容为空", () => {
      const picker = createPicker({ content: 1 as any });
      expect(picker.$body.innerHTML).toBe("");
    });

    test("getPopupContainer 非函数时回退到 body", () => {
      const picker = createPicker({ getPopupContainer: "x" as any });
      expect(picker.$wrapperContent.parentElement).toBe(document.body);
    });

    test("getPopupContainer 返回 null（ref 未挂载）时回退到 body 而不是抛错", () => {
      let picker!: Picker;
      expect(() => {
        picker = createPicker({ getPopupContainer: () => null as any });
      }).not.toThrow();
      expect(picker.$wrapperContent.parentElement).toBe(document.body);
    });

    test("getPopupContainer 返回非 DOM 对象时回退到 body", () => {
      const picker = createPicker({ getPopupContainer: () => ({}) as any });
      expect(picker.$wrapperContent.parentElement).toBe(document.body);
    });
  });

  describe("disabled", () => {
    test("打开状态下设置 disabled=true 会先关闭弹层", () => {
      const onOpenChange = jest.fn();
      const picker = createPicker({ onOpenChange });
      picker.open = true;
      jest.runAllTimers();
      expect(onOpenChange).toHaveBeenLastCalledWith(true);

      picker.disabled = true;
      jest.runAllTimers();
      expect(picker.open).toBe(false);
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
      expect(picker.$wrapperContent.style.display).toBe("none");
    });

    test("disabled 会被转换为布尔值", () => {
      const picker = createPicker({});
      picker.disabled = 1 as any;
      expect(picker.disabled).toBe(true);
      picker.disabled = 0 as any;
      expect(picker.disabled).toBe(false);
    });

    test("销毁后设置 disabled 无效", () => {
      const picker = createPicker({});
      picker.destroy();
      picker.disabled = true;
      expect(picker.disabled).toBe(false);
    });

    test("container 为 null 时设置 disabled 不抛错", () => {
      const picker = createPicker({}, null);
      expect(() => {
        picker.disabled = true;
        picker.disabled = false;
      }).not.toThrow();
    });

    test("disabled 状态下 hover 不会打开", () => {
      const picker = createPicker({ trigger: "hover" });
      picker.disabled = true;
      container.dispatchEvent(new MouseEvent("mouseenter"));
      picker.$wrapperContent.dispatchEvent(new MouseEvent("mouseenter"));
      jest.runAllTimers();
      expect(picker.open).toBe(false);
    });

    test("disabled 状态下点击 container 不会打开", () => {
      const picker = createPicker({});
      picker.disabled = true;
      container.click();
      jest.runAllTimers();
      expect(picker.open).toBe(false);
    });
  });

  describe("setPlacement", () => {
    test("切换 placement 时只保留一个 placement 类名", () => {
      const picker = createPicker({ wrapClassName: "keep-me" });
      picker.setPlacement("top");
      picker.setPlacement("bl");
      const placementClasses = Array.from(picker.$wrapperContent.classList).filter((c) => c.startsWith("epicker-placement-"));
      expect(placementClasses).toEqual(["epicker-placement-bl"]);
      expect(picker.$wrapperContent.classList.contains("keep-me")).toBe(true);
    });

    test("不会误删包含 placement 字样的用户类名", () => {
      const picker = createPicker({ wrapClassName: "my-epicker-placement-x" });
      picker.setPlacement("top");
      expect(picker.$wrapperContent.classList.contains("my-epicker-placement-x")).toBe(true);
    });
  });

  describe("取消待执行切换时的样式恢复", () => {
    test("打开回调执行后立刻关闭再打开（淡入定时器被清掉），弹层仍为完全可见", () => {
      const picker = createPicker({});
      picker.open = true;
      jest.advanceTimersByTime(100); // 打开回调执行：display=inline-flex，opacity 定时器待执行
      expect(picker.$wrapperContent.style.opacity).not.toBe("1");

      picker.open = false; // 清掉 opacity 定时器
      picker.open = true; // 取消关闭
      jest.runAllTimers();

      expect(picker.$wrapperContent.style.opacity).toBe("1");
      expect(picker.$wrapperContent.style.display).toBe("inline-flex");
      expect(picker.$wrapperContent.style.pointerEvents).toBe("");
    });

    test("关闭回调执行后立刻打开再关闭（隐藏定时器被清掉），弹层最终 display:none", () => {
      const picker = createPicker({});
      picker.open = true;
      jest.runAllTimers();

      picker.open = false;
      jest.advanceTimersByTime(100); // 关闭回调执行：opacity=0，display:none 定时器待执行
      picker.open = true; // 清掉 display:none 定时器
      picker.open = false; // 取消打开
      jest.runAllTimers();

      expect(picker.$wrapperContent.style.display).toBe("none");
      expect(picker.$wrapperContent.style.opacity).toBe("0");
      expect(picker.$wrapperContent.style.pointerEvents).toBe("none");
    });

    test("hover 移出后弹层淡出期间再次移入，弹层恢复可见", () => {
      const picker = createPicker({ trigger: "hover" });
      container.dispatchEvent(new MouseEvent("mouseenter"));
      jest.runAllTimers();

      container.dispatchEvent(new MouseEvent("mouseleave"));
      jest.advanceTimersByTime(100); // 开始淡出
      container.dispatchEvent(new MouseEvent("mouseenter"));
      jest.advanceTimersByTime(100);
      container.dispatchEvent(new MouseEvent("mouseleave"));
      container.dispatchEvent(new MouseEvent("mouseenter"));
      jest.runAllTimers();

      expect(picker.open).toBe(true);
      expect(picker.$wrapperContent.style.display).toBe("inline-flex");
      expect(picker.$wrapperContent.style.opacity).toBe("1");
    });
  });

  describe("配置校验", () => {
    test("非法 placement 回退为 br 并警告", () => {
      const warn = jest.spyOn(console, "warn");
      const picker = createPicker({ placement: "left" as any });
      expect(warn).toHaveBeenCalledWith("left is not a valid placement");
      expect(picker.$wrapperContent.classList.contains("epicker-placement-br")).toBe(true);
      expect(picker.$wrapperContent.classList.contains("epicker-placement-left")).toBe(false);
    });

    test("移动端模式下 zIndex 配置生效", () => {
      const picker = createPicker({ isMobile: true, zIndex: 2000 });
      expect(picker.$wrapperContent.style.zIndex).toBe("2000");
    });
  });

  describe("定时器与 requestAnimationFrame", () => {
    test("打开后立即关闭会取消尚未执行的 rAF", () => {
      const cancelSpy = jest.spyOn(window, "cancelAnimationFrame");
      const picker = createPicker({ mouseLeaveDelay: 0 });
      picker.open = true;
      jest.advanceTimersByTime(100); // 执行打开回调，安排 rAF
      expect((picker as any)._rafId).not.toBeNull();

      picker.open = false;
      expect(cancelSpy).toHaveBeenCalled();
      expect((picker as any)._rafId).toBeNull();
    });

    test("destroy 会取消尚未执行的 rAF，回调不会访问已置空的节点", () => {
      const picker = createPicker({});
      picker.open = true;
      jest.advanceTimersByTime(100);
      expect((picker as any)._rafId).not.toBeNull();
      picker.destroy();
      expect((picker as any)._rafId).toBeNull();
      expect(() => jest.runAllTimers()).not.toThrow();
    });

    test("rAF 回调执行后会清空 _rafId 并计算位置", () => {
      const picker = createPicker({});
      picker.open = true;
      jest.runAllTimers();
      expect((picker as any)._rafId).toBeNull();
      expect(picker.$wrapperContent.style.left).not.toBe("");
    });

    test("不支持 requestAnimationFrame 时回退为 setTimeout", () => {
      const raf = window.requestAnimationFrame;
      // @ts-expect-error 模拟旧环境
      window.requestAnimationFrame = undefined;
      try {
        const picker = createPicker({});
        picker.open = true;
        jest.advanceTimersByTime(100);
        expect((picker as any)._rafIsTimeout).toBe(true);
        expect((picker as any)._rafId).not.toBeNull();

        // 关闭时通过 clearTimeout 取消
        picker.open = false;
        expect((picker as any)._rafId).toBeNull();

        picker.open = true;
        jest.runAllTimers();
        expect(picker.$wrapperContent.style.left).not.toBe("");
      } finally {
        window.requestAnimationFrame = raf;
      }
    });

    test("不支持 cancelAnimationFrame 时取消不抛错", () => {
      const caf = window.cancelAnimationFrame;
      // @ts-expect-error 模拟旧环境
      window.cancelAnimationFrame = undefined;
      try {
        const picker = createPicker({});
        picker.open = true;
        jest.advanceTimersByTime(100);
        expect(() => picker.destroy()).not.toThrow();
      } finally {
        window.cancelAnimationFrame = caf;
      }
    });

    test("回调执行后 _timer 被清空", () => {
      const picker = createPicker({});
      picker.open = true;
      jest.advanceTimersByTime(100);
      expect((picker as any)._timer).toBeNull();
    });

    test("mouseLeaveDelay 为负数时按 0 处理", () => {
      const onOpenChange = jest.fn();
      const picker = createPicker({ mouseLeaveDelay: -1, onOpenChange });
      picker.open = true;
      jest.runAllTimers();
      picker.open = false;
      jest.advanceTimersByTime(0);
      expect(onOpenChange).toHaveBeenLastCalledWith(false);
    });

    test("打开后在关闭延时内重新打开，会补一次定位", () => {
      const picker = createPicker({});
      picker.open = true;
      jest.advanceTimersByTime(100); // 打开回调执行，rAF 待执行
      picker.open = false; // 取消 rAF，安排关闭
      picker.open = true; // 关闭未生效即重新打开
      expect((picker as any)._rafId).not.toBeNull();
      jest.runAllTimers();
      expect(picker.$wrapperContent.style.left).toMatch(/px$/);
    });

    test("hover 快速移出再移入不会触发关闭", () => {
      const onOpenChange = jest.fn();
      const picker = createPicker({ trigger: "hover", onOpenChange });
      container.dispatchEvent(new MouseEvent("mouseenter"));
      jest.runAllTimers();
      expect(onOpenChange).toHaveBeenCalledTimes(1);

      container.dispatchEvent(new MouseEvent("mouseleave"));
      jest.advanceTimersByTime(50);
      picker.$wrapperContent.dispatchEvent(new MouseEvent("mouseenter"));
      jest.runAllTimers();

      expect(picker.open).toBe(true);
      expect(onOpenChange).toHaveBeenCalledTimes(1);
    });
  });

  describe("移动端 body 滚动锁", () => {
    const NOSCROLL = "epicker-body-noscroll";

    test("多个移动端 picker：关闭其中一个不会解除另一个的滚动锁", () => {
      const c2 = document.createElement("div");
      document.body.appendChild(c2);
      const p1 = createPicker({ isMobile: true });
      const p2 = createPicker({ isMobile: true }, c2);

      p1.open = true;
      p2.open = true;
      jest.runAllTimers();
      expect(document.body.classList.contains(NOSCROLL)).toBe(true);

      p1.open = false;
      jest.runAllTimers();
      expect(document.body.classList.contains(NOSCROLL)).toBe(true);

      p2.open = false;
      jest.runAllTimers();
      expect(document.body.classList.contains(NOSCROLL)).toBe(false);
    });

    test("销毁未打开的移动端 picker 不会移除其他实例的滚动锁", () => {
      const c2 = document.createElement("div");
      document.body.appendChild(c2);
      const p1 = createPicker({ isMobile: true });
      const p2 = createPicker({ isMobile: true }, c2);

      p1.open = true;
      jest.runAllTimers();
      p2.destroy();
      expect(document.body.classList.contains(NOSCROLL)).toBe(true);
    });

    test("销毁打开中的移动端 picker 会释放滚动锁", () => {
      const p1 = createPicker({ isMobile: true });
      p1.open = true;
      jest.runAllTimers();
      p1.destroy();
      expect(document.body.classList.contains(NOSCROLL)).toBe(false);
    });

    test("点击遮罩时阻止事件冒泡", () => {
      const picker = createPicker({ isMobile: true });
      picker.open = true;
      jest.runAllTimers();
      const docClick = jest.fn();
      document.addEventListener("click", docClick);
      picker.$wrapperContent.querySelector<HTMLElement>(".epicker-mask")!.click();
      document.removeEventListener("click", docClick);
      expect(docClick).not.toHaveBeenCalled();
      expect(picker.open).toBe(false);
    });
  });

  describe("内存泄漏", () => {
    test("destroy 后移除 window / document 上的全部监听", () => {
      const winRemove = jest.spyOn(window, "removeEventListener");
      const docRemove = jest.spyOn(document, "removeEventListener");
      const picker = createPicker({ trigger: "hover" });
      picker.destroy();

      const winEvents = winRemove.mock.calls.map((c) => c[0]);
      const docEvents = docRemove.mock.calls.map((c) => c[0]);
      expect(winEvents).toEqual(expect.arrayContaining(["blur", "resize"]));
      expect(docEvents).toEqual(expect.arrayContaining(["visibilitychange", "click"]));
    });

    test("destroy 后从 provider 中移除，不再持有引用", () => {
      const picker = createPicker({});
      expect(pickerProvider.pickers).toContain(picker);
      picker.destroy();
      expect(pickerProvider.pickers).not.toContain(picker);
    });

    test("批量创建销毁后 provider 与 DOM 无残留", () => {
      for (let i = 0; i < 200; i++) {
        const p = new Picker(container, { content: `<b>${i}</b>`, open: true });
        jest.advanceTimersByTime(100);
        p.destroy();
      }
      jest.runAllTimers();
      expect(pickerProvider.pickers.length).toBe(0);
      expect(document.querySelectorAll(".epicker-wrapper").length).toBe(0);
    });

    test("destroy 后 window resize 不会调用已销毁实例", () => {
      const picker = createPicker({});
      picker.open = true;
      jest.runAllTimers();
      picker.destroy();
      expect(() => window.dispatchEvent(new Event("resize"))).not.toThrow();
    });
  });

  describe("document 点击", () => {
    test("点击弹层内部后节点被重新渲染（移出 DOM）不应关闭弹层", () => {
      const picker = createPicker({ content: `<button id="inner">x</button>` });
      picker.open = true;
      jest.runAllTimers();
      const inner = picker.$body.querySelector<HTMLElement>("#inner")!;
      inner.addEventListener("click", () => picker.innerHTML("<span>re-rendered</span>"));
      inner.click();
      jest.runAllTimers();
      expect(picker.open).toBe(true);
    });

    test("点击外部关闭弹层", () => {
      const picker = createPicker({});
      picker.open = true;
      jest.runAllTimers();
      document.body.click();
      jest.runAllTimers();
      expect(picker.open).toBe(false);
    });

    test("container 为 null 时点击 document 也能关闭", () => {
      const picker = createPicker({}, null);
      picker.open = true;
      jest.runAllTimers();
      document.body.click();
      expect(picker.open).toBe(false);
    });
  });

  describe("_setPlacement 边界", () => {
    test("挂载容器 border 为非数字时按 0 处理", () => {
      const original = window.getComputedStyle.bind(window);
      jest.spyOn(window, "getComputedStyle").mockImplementation((el, pseudo) => {
        const style = original(el as Element, pseudo);
        if (el === document.body) return { ...style, borderLeftWidth: "", borderTopWidth: "medium" } as CSSStyleDeclaration;
        return style;
      });
      const picker = createPicker({});
      picker.open = true;
      jest.runAllTimers();
      expect(picker.$wrapperContent.style.left).toMatch(/px$/);
      expect(picker.$wrapperContent.style.top).toMatch(/px$/);
    });

    test("offset 缺省项时按 0 处理", () => {
      const picker = createPicker({ offset: [] as any });
      picker.open = true;
      jest.runAllTimers();
      expect(picker.$wrapperContent.style.left).toMatch(/px$/);
    });

    test("offset 为 null 时按 0 处理", () => {
      const picker = createPicker({ offset: null as any });
      picker.open = true;
      jest.runAllTimers();
      expect(picker.$wrapperContent.style.left).toMatch(/px$/);
    });

    test("window.innerWidth 为 0 时回退到 documentElement.clientWidth", () => {
      Object.defineProperty(window, "innerWidth", { value: 0, configurable: true, writable: true });
      Object.defineProperty(window, "innerHeight", { value: 0, configurable: true, writable: true });
      jest.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(800);
      jest.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(600);
      try {
        const picker = createPicker({});
        picker.open = true;
        jest.runAllTimers();
        expect(picker.$wrapperContent.style.left).toMatch(/px$/);
      } finally {
        Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true, writable: true });
        Object.defineProperty(window, "innerHeight", { value: 768, configurable: true, writable: true });
      }
    });

    test("boundaryContainer 为函数时使用其返回节点", () => {
      const boundary = document.createElement("div");
      const spy = jest.spyOn(boundary, "getBoundingClientRect");
      const picker = createPicker({ boundaryContainer: () => boundary });
      picker.open = true;
      jest.runAllTimers();
      expect(spy).toHaveBeenCalled();
    });

    test("boundaryContainer 函数返回 null 时回退到视口", () => {
      const picker = createPicker({ boundaryContainer: () => null as any });
      picker.open = true;
      expect(() => jest.runAllTimers()).not.toThrow();
    });

    test("上下空间都不足时保持原 placement（top）", () => {
      Object.defineProperty(window, "innerHeight", { value: 100, configurable: true, writable: true });
      jest.spyOn(container, "getBoundingClientRect").mockReturnValue({ left: 0, top: 40, right: 50, bottom: 60, width: 50, height: 20, x: 0, y: 40, toJSON: () => ({}) });
      try {
        const picker = createPicker({ placement: "top" });
        jest.spyOn(picker.$wrapperContent, "clientHeight", "get").mockReturnValue(80);
        picker.open = true;
        jest.runAllTimers();
        // 无法翻转，被边界裁剪到 top=0（不是 bottom 位置 60）
        expect(parseFloat(picker.$wrapperContent.style.top)).toBe(0);
      } finally {
        Object.defineProperty(window, "innerHeight", { value: 768, configurable: true, writable: true });
      }
    });

    test("上下空间都不足时保持原 placement（bottom）", () => {
      Object.defineProperty(window, "innerHeight", { value: 100, configurable: true, writable: true });
      jest.spyOn(container, "getBoundingClientRect").mockReturnValue({ left: 0, top: 40, right: 50, bottom: 60, width: 50, height: 20, x: 0, y: 40, toJSON: () => ({}) });
      try {
        const picker = createPicker({ placement: "bottom" });
        jest.spyOn(picker.$wrapperContent, "clientHeight", "get").mockReturnValue(80);
        picker.open = true;
        jest.runAllTimers();
        // 无法翻转，bottom=60 被裁剪到 maxTop = 100-80 = 20
        expect(parseFloat(picker.$wrapperContent.style.top)).toBe(20);
      } finally {
        Object.defineProperty(window, "innerHeight", { value: 768, configurable: true, writable: true });
      }
    });
  });
});

describe("style.ts", () => {
  test("引入样式入口不抛错", () => {
    expect(() => {
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require("../src/style");
      });
    }).not.toThrow();
  });
});
