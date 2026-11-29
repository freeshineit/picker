import type Picker from ".";
import { isEventInside } from "./utils";

/** 全局共享 provider 的 key */
const PROVIDER_KEY = "__SKAX_PICKER_PROVIDER__";

/**
 * PickerProvider 单例类
 */
class PickerProvider {
  pickers: Picker[] = [];
  private constructor() {
    // Private constructor to prevent instantiation
  }

  /**
   * 获取单例实例
   * @returns Picker 实例
   */
  public static getInstance(): PickerProvider {
    // 挂到 globalThis 上：同一页面被打包进多份 picker（如微前端、多版本依赖）时共享同一个 provider，
    // 否则不同副本的 picker 之间 closeOther 互相看不到
    const g = globalThis as unknown as Record<string, PickerProvider | undefined>;
    if (!g[PROVIDER_KEY]) g[PROVIDER_KEY] = new PickerProvider();
    return g[PROVIDER_KEY]!;
  }

  /**
   * 添加picker
   * @param picker Picker 实例
   */
  public add(picker: Picker) {
    this.pickers.push(picker);
  }

  /**
   * 移除picker
   * @param picker Picker 实例
   */
  public remove(picker: Picker) {
    const index = this.pickers.indexOf(picker);
    if (index > -1) {
      this.pickers.splice(index, 1);
    } else {
      console.warn("Picker not found in the provider.");
    }
  }

  /**
   * 关闭其他picker
   * @param e 事件
   */
  public closeOther(e: Event) {
    for (const p of this.pickers) {
      if (p && !isEventInside(e, p.$container, p.$wrapperContent)) {
        p.open = false;
      }
    }
  }
}

const pickerProvider = PickerProvider.getInstance();

export default pickerProvider;
