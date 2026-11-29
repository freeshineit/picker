import pickerProvider from "../src/provider";
import Picker from "../src/index";

describe("PickerProvider", () => {
  let container: HTMLElement;
  let pickers: Picker[];

  const createPicker = (target: HTMLElement, options: ConstructorParameters<typeof Picker>[1] = {}) => {
    const picker = new Picker(target, options);
    pickers.push(picker);
    return picker;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    container = document.createElement("div");
    document.body.appendChild(container);
    pickers = [];
    // 清空 pickers 数组
    pickerProvider.pickers = [];
  });

  afterEach(() => {
    pickers.forEach((picker) => {
      try {
        picker.destroy();
      } catch (_error) {
        // ignore cleanup errors in tests
      }
    });
    pickers = [];
    pickerProvider.pickers = [];
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
    document.body.innerHTML = "";
  });

  test("应该是单例模式", () => {
    const instance1 = pickerProvider;
    const instance2 = pickerProvider;
    expect(instance1).toBe(instance2);
  });

  test("应该能添加 picker", () => {
    const picker = createPicker(container);
    expect(pickerProvider.pickers).toContain(picker);
  });

  test("应该能移除 picker", () => {
    const picker = createPicker(container);
    expect(pickerProvider.pickers).toContain(picker);

    pickerProvider.remove(picker);
    expect(pickerProvider.pickers).not.toContain(picker);
  });

  test("移除不存在的 picker 应该显示警告", () => {
    const picker = createPicker(container);
    pickerProvider.remove(picker);

    const consoleSpy = jest.spyOn(console, "warn");
    pickerProvider.remove(picker);
    expect(consoleSpy).toHaveBeenCalledWith("Picker not found in the provider.");
  });

  test("closeOther 应该关闭其他 picker", () => {
    const container1 = document.createElement("div");
    const container2 = document.createElement("div");
    document.body.appendChild(container1);
    document.body.appendChild(container2);

    const picker1 = createPicker(container1, { open: true });
    const picker2 = createPicker(container2, { open: true });

    expect(picker1.open).toBe(true);
    expect(picker2.open).toBe(true);

    const event = new MouseEvent("click", { bubbles: true });
    Object.defineProperty(event, "target", { value: container1, enumerable: true });

    pickerProvider.closeOther(event);

    expect(picker1.open).toBe(true);
    expect(picker2.open).toBe(false);
  });

  test("provider 挂载到 globalThis，多份打包副本共享同一实例", () => {
    expect((globalThis as any).__SKAX_PICKER_PROVIDER__).toBe(pickerProvider);
  });

  test("模块重新加载时复用 globalThis 上已有的 provider", () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const reloaded = require("../src/provider").default;
      expect(reloaded).toBe(pickerProvider);
    });
  });

  test("globalThis 上没有 provider 时创建新实例并写回", () => {
    const saved = (globalThis as any).__SKAX_PICKER_PROVIDER__;
    delete (globalThis as any).__SKAX_PICKER_PROVIDER__;
    try {
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fresh = require("../src/provider").default;
        expect(fresh).not.toBe(pickerProvider);
        expect((globalThis as any).__SKAX_PICKER_PROVIDER__).toBe(fresh);
      });
    } finally {
      (globalThis as any).__SKAX_PICKER_PROVIDER__ = saved;
    }
  });

  test("closeOther 应跳过空项，且点击弹层内部不关闭该 picker", () => {
    const picker = createPicker(container, { open: true });
    jest.runAllTimers();
    pickerProvider.pickers.push(null as unknown as Picker);

    const event = new MouseEvent("click", { bubbles: true });
    Object.defineProperty(event, "target", { value: picker.$body });
    expect(() => pickerProvider.closeOther(event)).not.toThrow();
    expect(picker.open).toBe(true);
    pickerProvider.pickers = pickerProvider.pickers.filter(Boolean);
  });
});
