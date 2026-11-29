import pickerProvider from "./provider";
import { isEventInside } from "./utils";

/**
 * picker 位置
 *
 * |   top    |     tl    |     tr    | bottom     |     bl     |     br     |
 * |:--------:|:---------:|:---------:|:----------:|:----------:|:----------:|
 * |  顶部中间 |  顶部左侧   |  顶部右侧  |   底部中间   |  底部左侧   |   底部右侧  |
 *
 * @public
 */
const _$PICKER_PLACEMENT$_ = ["top", "tl", "tr", "bottom", "bl", "br"];

/** 展示位置
 *
 * |   top    |     tl    |     tr    | bottom    |     bl     |     br     |
 * |:--------:|:---------:|:---------:|:----------:|:----------:|:----------:|
 * |  顶部中间  |  顶部左侧  |  顶部右侧  |   底部中间   |  底部左侧   |   底部右侧  |
 *
 */
export type PickerPlacement = "top" | "tl" | "tr" | "bottom" | "bl" | "br";

/**
 * Picker 配置项
 */
export interface PickerOptions {
  /** 弹出框外层容器($wrapperContent)的类名className */
  wrapClassName?: string;
  /** 是否展开，默认false */
  open?: boolean;
  /** 展示位置 */
  placement?: PickerPlacement;
  /** 通过x中的offset[0]和y中的offset[1]偏移源节点 */
  offset?: [number, number];
  /** 弹窗的z-index 默认 1000 */
  zIndex?: number;
  /** 弹窗内容 子元素需要能接受 mouseover、mouseleave事件 */
  content?: string | (() => string);
  /**
   * 触发行为
   *
   * |  click  |   hover  |
   * |:--------:|:--------:|
   * |   点击    |   悬停   |
   */
  trigger?: "click" | "hover";
  /**
   * container 触发关闭行为, 默认 false
   * 当 trigger 为 click 时生效，点击 container 区域会关闭弹窗
   */
  triggerClose?: boolean;
  /** 鼠标移出后(mouseleave)延时多少才隐藏，单位：秒, 默认 0.1 */
  mouseLeaveDelay?: number;
  /** 鼠标移入后（mouseover）延时多少才隐藏，单位：秒, 默认 0.1 */
  mouseEnterDelay?: number;
  /**
   * 是否移动端, getPopupContainer, placement trigger 和 offset 不在生效
   * 内容会在窗口底部展示
   */
  isMobile?: boolean;
  /** 内容挂载节点 */
  getPopupContainer?: () => HTMLElement;
  /**
   * 边界节点，弹层不会超出该节点的可视范围
   * 默认为 window 窗口（即浏览器视口）
   */
  boundaryContainer?: HTMLElement | (() => HTMLElement) | null;
  /** 面板展开或关闭变化时触发 */
  onOpenChange?: (open: boolean) => void;
}

/**
 * 默认样式前缀
 */
const _$PICKER_PREFIX_CLS$_ = "epicker";

/**
 * Picker 默认值
 */
const __$PICKER_DEFAULT_OPTIONS$__ = {
  getPopupContainer: () => document.body,
  boundaryContainer: null,
  wrapClassName: "",
  open: false,
  placement: "br",
  offset: [0, 0],
  zIndex: 1000,
  content: "",
  trigger: "click",
  mouseLeaveDelay: 0.1,
  mouseEnterDelay: 0.1,
  isMobile: false,
  triggerClose: false,
};

/**
 * Picker 弹窗, 支持 PC 和移动端
 * @remarks
 * Picker 是一个通用的弹窗组件，可以用于日期选择器、时间选择器等场景。
 * 它提供了丰富的配置选项，可以自定义弹窗的样式、位置、触发方式等。
 *
 * @example
 * ```ts
 * import "@skax/picker/dist/style/css";
 * import Picker from '@skax/picker';
 * const picker = new Picker(document.getElementById('picker-container'),
 * {
 *   placement: 'bottom',
 *   content: '<div>选择内容</div>', // or () => '<div>选择内容</div>'
 *   trigger: 'click',
 *   isMobile: false,
 * });
 * picker.open = true; // 打开弹窗
 * picker.setPlacement('top'); // 设置弹窗位置
 * picker.innerHTML('<div>新内容</div>'); // 设置弹窗内容（会覆盖之前的内容）
 * picker.destroy(); // 销毁弹窗
 * ```
 */
class Picker {
  /**
   * 版本号
   * @example
   * ```ts
   * Picker.VERSION; // 输出版本号
   * ```
   */
  static VERSION = "__VERSION__";

  /** 容器触发节点，当容器不存在，可以使用 picker.open 来触发打开 */
  $container: HTMLElement | null;
  /** picker 内容挂载节点 */
  private readonly _$popupContainer: HTMLElement;
  /** 内容节点 */
  $wrapperContent: HTMLElement;
  /** 内容主体节点 */
  $body!: HTMLElement;
  /** 是否打开 */
  private _open = false;
  private _OpenChange = false;
  /** 遮罩节点 */
  private _$mask!: HTMLElement;
  private readonly _options: Required<PickerOptions>;
  private _animationTimer: number | null = null;
  private _disabled = false;
  private _timer: number | null = null;
  /** 是否已销毁 */
  private _destroyed = false;
  /** 当前实例是否持有 body 滚动锁（移动端） */
  _bodyScrollLocked = false;
  /** 位置计算帧 id */
  private _rafId: number | null = null;
  private _rafIsTimeout = false;

  // prettier-ignore
  /**
   * 创建一个 Picker 实例
   * @param {HTMLElement | (() => HTMLElement) | null} container - 容器元素，可以是 HTMLElement 或一个返回 HTMLElement 的函数。
   * @param {Partial<PickerOptions>} options - 选项对象，包含以下属性：
   * - `wrapClassName`: 前缀类名，默认为 ""。
   * - `isMobile`: 是否为移动端，默认为 false。
   */
  constructor(container: HTMLElement | (() => HTMLElement) | null, options: Partial<PickerOptions>) {
    // 过滤值为 undefined 的配置项：避免 { placement: undefined } 之类覆盖默认值（React 等封装常透传 undefined props）
    const definedOptions: Partial<PickerOptions> = {};
    Object.keys(options || {}).forEach((key) => {
      const value = (options as Record<string, unknown>)[key];
      if (value !== undefined) (definedOptions as Record<string, unknown>)[key] = value;
    });
    // prettier-ignore
    this._options = Object.assign({}, __$PICKER_DEFAULT_OPTIONS$__, definedOptions) as Required<PickerOptions>;
    // 非法 placement 回退为默认值，避免生成无效类名并按"底部居中"错误定位
    if (!_$PICKER_PLACEMENT$_.includes(this._options.placement)) {
      console.warn(`${this._options.placement} is not a valid placement`);
      this._options.placement = __$PICKER_DEFAULT_OPTIONS$__.placement as PickerPlacement;
    }
    // 移动端模式强制使用 click 触发
    if (this._options.isMobile) this._options.trigger = "click";
    pickerProvider.add(this);

    if (typeof container === "function") this.$container = container();
    else this.$container = container;

    this.$wrapperContent = document.createElement("div");
    this._initContentStyle();

    let popupContainer: HTMLElement | null | undefined = null;
    if (typeof this._options.getPopupContainer === "function") {
      popupContainer = this._options.getPopupContainer();
    }
    if (!popupContainer || typeof popupContainer.appendChild !== "function") {
      // getPopupContainer 返回 null/undefined（如 React ref 尚未挂载）时回退到 body，避免 getComputedStyle(null) 抛错
      popupContainer = document.body;
    } else if (["INPUT", "CANVAS", "VIDEO", "IMG"].includes(popupContainer.tagName)) {
      console.warn("popup container node does not support child elements, default body!");
      popupContainer = document.body;
    }
    this._$popupContainer = popupContainer;
    // 仅在挂载容器为 static 时设置定位上下文，避免覆盖 absolute / fixed / sticky
    if (this._$popupContainer !== document.body) {
      const popupPosition = window.getComputedStyle(this._$popupContainer).position;
      if (popupPosition === "static") {
        this._$popupContainer.style.position = "relative";
      }
    }
    this._$popupContainer.appendChild(this.$wrapperContent);

    this._onContentClick = this._onContentClick.bind(this);
    this._onShow = this._onShow.bind(this);
    this._onContainerClick = this._onContainerClick.bind(this);
    this._onWrapperShow = this._onWrapperShow.bind(this);
    this._onHide = this._onHide.bind(this);
    this._onDocumentClick = this._onDocumentClick.bind(this);
    this._eventListener();
    this.open = !!this._options.open;
  }

  /**
   * 获取当前打开状态
   * @example
   * ```ts
   * console.log(picker.open); // 获取当前打开状态
   * picker.open = true; // 打开
   * picker.open = false; // 关闭
   * ```
   */
  get open() {
    return this._open;
  }

  set open(open: boolean) {
    if (this._disabled || this._destroyed) return;
    open = !!open;

    if (this._open !== open) {
      this._animationTimerClear();
      this._cancelPlacementFrame();
      if (this._timer) {
        clearTimeout(this._timer);
        this._timer = null;
      }

      if (open) {
        // prettier-ignore
        this._timer = window.setTimeout(() => {
            this._timer = null;
            this.$wrapperContent.style.display = "inline-flex";
            this.$wrapperContent.style.pointerEvents = "";
            // prettier-ignore
            if (this._options.isMobile) this._lockBodyScroll();
            this._animationTimer = window.setTimeout(() => {
              this._animationTimerClear();
              this.$wrapperContent.style.opacity = "1";
            }, 0);
            this._requestPlacementFrame();
            this._OpenChange = open;
            this._onOpenChange(open);
          },
          // prettier-ignore
          (this._options.mouseEnterDelay < 0 ? 0 : this._options.mouseEnterDelay) * 1000,
        );
      } else {
        // prettier-ignore
        this._timer = window.setTimeout(() => {
          this._timer = null;
            this.$wrapperContent.style.opacity = "0";
            this.$wrapperContent.style.pointerEvents = "none";
            // prettier-ignore
            if (this._options.isMobile) this._unlockBodyScroll();
            this._animationTimer = window.setTimeout(() => {
              this._animationTimerClear();
              this.$wrapperContent.style.display = "none";
            }, 301); // css 动画是 300ms
            this._OpenChange = open;
            this._onOpenChange(open);
          },
          // prettier-ignore
          (this._options.mouseLeaveDelay < 0 ? 0 : this._options.mouseLeaveDelay) * 1000,
        );
      }

      // 目标状态与最近一次已生效的状态一致（例如 hover 快速移出又移入），直接取消待执行的切换
      // 但上面已清掉动画定时器 / 定位帧，需要把样式恢复到该状态的最终值，否则会停在中间态
      if (this._OpenChange === open) {
        clearTimeout(this._timer!);
        this._timer = null;
        this._applyVisibleStyle(open);
      }

      this._open = open;
    }
  }

  /**
   * 获取或设置禁用状态
   * @example
   * ```ts
   * picker.disabled = true; // 禁用
   * picker.disabled = false; // 启用
   * console.log(picker.disabled); // 获取禁用状态
   * ```
   */
  get disabled() {
    return this._disabled;
  }

  set disabled(disabled: boolean) {
    if (this._destroyed) return;
    disabled = !!disabled;
    if (disabled) {
      // 先关闭再禁用：否则禁用后 open setter / _onHide 都会被拦截，弹层将无法关闭
      if (this._open) this.open = false;
      this.$container?.classList?.add?.(`${_$PICKER_PREFIX_CLS$_}-disabled`);
    } else {
      this.$container?.classList?.remove?.(`${_$PICKER_PREFIX_CLS$_}-disabled`);
    }
    this._disabled = disabled;
  }

  /**
   * 设置弹出位置(移动端不生效)
   * @param placement - 弹出位置
   * @example
   * ```ts
   * picker.setPlacement("top");
   * picker.setPlacement("tl");
   * picker.setPlacement("tr");
   * picker.setPlacement("bottom");
   * picker.setPlacement("bl");
   * picker.setPlacement("br");
   * ```
   */
  setPlacement(placement: PickerPlacement) {
    if (this._disabled || this._destroyed) return;
    if (_$PICKER_PLACEMENT$_.includes(placement)) {
      this._options.placement = placement;
      // 先拷贝再删除：边遍历边修改实时 DOMTokenList 会跳过元素
      Array.from(this.$wrapperContent.classList).forEach((cls) => {
        if (cls.startsWith(`${_$PICKER_PREFIX_CLS$_}-placement-`)) {
          this.$wrapperContent.classList.remove(cls);
        }
      });
      this.$wrapperContent.classList.add(`${_$PICKER_PREFIX_CLS$_}-placement-${placement}`);
    } else {
      console.warn(`${placement} is not a valid placement`);
    }
    this._setPlacement();
  }

  /**
   * 销毁
   * @example
   * ```ts
   * picker.destroy();
   * ```
   */
  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;

    this._animationTimerClear();
    this._cancelPlacementFrame();
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    this._open = false;

    this._removeHtml();
    pickerProvider.remove(this);

    this.$container = null;
    // this._$popupContainer 的 position 样式不会被移除
  }

  /**
   * 设置内容（会覆盖之前内容）
   * @param html - html 字符串内容
   * @example
   * ```ts
   * picker.innerHTML('<div>内容</div>');
   * ```
   */
  innerHTML(html?: string) {
    if (!this._destroyed && this.$body) {
      this.$body.innerHTML = html || "";
      this._setPlacement();
    }
  }

  // --------------------------------------------------------------------------
  // Private methods
  // --------------------------------------------------------------------------

  /**
   * picker 面板展开或关闭变化时触发
   * @param open - true: 展开, false:关闭
   */
  protected _onOpenChange(open: boolean) {
    this._options.onOpenChange?.(!!open);
  }

  /**
   * 移除动画定时器
   */
  private _animationTimerClear() {
    if (this._animationTimer) {
      clearTimeout(this._animationTimer);
      this._animationTimer = null;
    }
  }

  /**
   * 恢复到已生效状态的最终样式（用于取消待执行的切换时）
   * - open：可见、可交互，并补一次定位（定位帧可能已被取消）
   * - close：透明、不可交互，等淡出动画结束后再隐藏（display:none 的定时器可能已被取消）
   * @param open - 已生效的展开状态
   */
  private _applyVisibleStyle(open: boolean) {
    const style = this.$wrapperContent.style;
    if (open) {
      style.display = "inline-flex";
      style.pointerEvents = "";
      style.opacity = "1";
      this._requestPlacementFrame();
    } else {
      style.opacity = "0";
      style.pointerEvents = "none";
      this._animationTimer = window.setTimeout(() => {
        this._animationTimerClear();
        this.$wrapperContent.style.display = "none";
      }, 301);
    }
  }

  /**
   * 下一帧计算位置（等待 display 生效后才能拿到弹层尺寸）
   * 不支持 requestAnimationFrame 的环境回退为 setTimeout
   */
  private _requestPlacementFrame() {
    this._cancelPlacementFrame();
    const run = () => {
      this._rafId = null;
      this._setPlacement();
    };
    if (typeof window.requestAnimationFrame === "function") {
      this._rafId = window.requestAnimationFrame(run);
      this._rafIsTimeout = false;
    } else {
      this._rafId = window.setTimeout(run, 16);
      this._rafIsTimeout = true;
    }
  }

  /**
   * 取消尚未执行的位置计算帧
   */
  private _cancelPlacementFrame() {
    if (this._rafId === null) return;
    if (this._rafIsTimeout) clearTimeout(this._rafId);
    else window.cancelAnimationFrame?.(this._rafId);
    this._rafId = null;
  }

  /**
   * 锁定 body 滚动（移动端）
   */
  private _lockBodyScroll() {
    this._bodyScrollLocked = true;
    document.body.classList.add(`${_$PICKER_PREFIX_CLS$_}-body-noscroll`);
  }

  /**
   * 解除 body 滚动锁定（移动端）
   * 多个移动端 picker 共享同一个 body 类名，只有当没有其他实例持有锁时才真正移除
   */
  private _unlockBodyScroll() {
    if (!this._bodyScrollLocked) return;
    this._bodyScrollLocked = false;
    const stillLocked = pickerProvider.pickers.some((p) => p !== this && p._bodyScrollLocked);
    if (!stillLocked) document.body.classList.remove(`${_$PICKER_PREFIX_CLS$_}-body-noscroll`);
  }

  /**
   * 移除html
   */
  private _removeHtml() {
    this.$wrapperContent.removeEventListener("click", this._onContentClick);
    this.$container?.removeEventListener?.("click", this._onContentClick);
    if (this._options.trigger === "click") this.$container?.removeEventListener?.("click", this._onContainerClick);
    if (this._options.trigger === "hover") {
      this.$container?.removeEventListener?.("mouseenter", this._onShow);
      this.$container?.removeEventListener?.("mouseover", this._onShow);
      this.$container?.removeEventListener?.("mouseleave", this._onHide);
      // prettier-ignore
      this.$wrapperContent.removeEventListener("mouseenter", this._onWrapperShow);
      this.$wrapperContent.removeEventListener("mouseleave", this._onHide);
    }
    if (!this._options.isMobile) {
      window.removeEventListener("blur", this._onHide);
      document.removeEventListener("visibilitychange", this._onHide);
      window.removeEventListener("resize", this._onHide);
      document.removeEventListener("click", this._onDocumentClick);
    }

    if (this._$mask) {
      this._$mask.removeEventListener("click", this._onHide);
      this._$mask.remove();
      this._$mask = null!;
    }
    if (this._options.isMobile) this._unlockBodyScroll();

    this.$wrapperContent.remove();
    this.$wrapperContent = null!;
    this.$body = null!;
  }

  /**
   * 获取边界节点在视口中的位置和尺寸
   * 未指定 boundaryContainer 时默认为 window 窗口（浏览器视口）
   */
  private _getBoundaryRect(): { left: number; top: number; right: number; bottom: number } {
    const boundary = typeof this._options.boundaryContainer === "function" ? this._options.boundaryContainer() : this._options.boundaryContainer;

    if (boundary && typeof boundary.getBoundingClientRect === "function") {
      const rect = boundary.getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    }

    // 默认 window 窗口
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    return { left: 0, top: 0, right: viewportWidth, bottom: viewportHeight };
  }

  /**
   * 设置弹出位置 (移动端不生效)
   * 位置计算逻辑：
   * 1. 根据 options.placement 获取初始位置
   * 2. 检测上下方向空间是否足够，不足则翻转
   * 3. 计算 left 和 top，转换为浏览器可视窗口坐标系
   * 4. 边界裁剪，确保弹框在边界节点内（默认 window 窗口，可通过 boundaryContainer 指定）
   * 5. 转换回挂载容器坐标系，设置样式
   */
  private _setPlacement() {
    if (!this._open || this._options.isMobile || !this.$container || !this.$wrapperContent) return;

    const $containerRect = this.$container.getBoundingClientRect();
    const $popupContainerRect = this._$popupContainer.getBoundingClientRect();

    // getBoundingClientRect 返回 border-box 尺寸（含 border），用于位置计算更准确
    const containerWidth = Math.ceil($containerRect.width);
    const containerHeight = Math.ceil($containerRect.height);
    const wrapperWidth = Math.ceil(this.$wrapperContent.clientWidth);
    const wrapperHeight = Math.ceil(this.$wrapperContent.clientHeight);

    const offsetX = this._options.offset?.[0] || 0;
    const offsetY = this._options.offset?.[1] || 0;

    // 绝对定位的子元素是相对于挂载容器的 padding box 定位的，
    // 而 getBoundingClientRect 返回的是 border box（含 border），
    // 因此需要减去挂载容器的 border 宽度做坐标换算
    const popupContainerStyle = window.getComputedStyle(this._$popupContainer);
    const popupBorderLeft = parseFloat(popupContainerStyle.borderLeftWidth) || 0;
    const popupBorderTop = parseFloat(popupContainerStyle.borderTopWidth) || 0;

    // 挂载容器 padding box（绝对定位原点）在视口中的位置
    const popupPaddingEdgeLeft = Math.ceil($popupContainerRect.left) + popupBorderLeft;
    const popupPaddingEdgeTop = Math.ceil($popupContainerRect.top) + popupBorderTop;

    // 容器坐标换算到挂载容器 padding box 坐标系
    const containerLeft = Math.ceil($containerRect.left) - popupPaddingEdgeLeft;
    const containerTop = Math.ceil($containerRect.top) - popupPaddingEdgeTop;

    // 边界节点（默认为 window 窗口）在视口中的位置和尺寸
    const boundaryRect = this._getBoundaryRect();

    // 容器在视口中的绝对位置
    const containerAbsTop = Math.ceil($containerRect.top);
    const containerAbsBottom = Math.ceil($containerRect.bottom);

    // 检测上下方向是否需要翻转
    let actualPlacement = this._options.placement;
    const isTopPlacement = /^t/.test(actualPlacement);

    if (isTopPlacement) {
      // 原本要放在上方，检查上方空间是否足够
      const topSpace = containerAbsTop - boundaryRect.top;
      const needSpace = wrapperHeight + Math.abs(offsetY);

      if (topSpace < needSpace) {
        // 上方空间不够，检查下方空间
        const bottomSpace = boundaryRect.bottom - containerAbsBottom;
        if (bottomSpace >= needSpace) {
          // 翻转到下方
          actualPlacement = actualPlacement.replace(/^t/, "b") as PickerPlacement;
        }
      }
    } else {
      // 原本要放在下方，检查下方空间是否足够
      const bottomSpace = boundaryRect.bottom - containerAbsBottom;
      const needSpace = wrapperHeight + Math.abs(offsetY);

      if (bottomSpace < needSpace) {
        // 下方空间不够，检查上方空间
        const topSpace = containerAbsTop - boundaryRect.top;
        if (topSpace >= needSpace) {
          // 翻转到上方
          actualPlacement = actualPlacement.replace(/^b/, "t") as PickerPlacement;
        }
      }
    }

    // 计算初始 left 位置（相对于挂载容器）
    let left = containerLeft + (containerWidth - wrapperWidth) / 2;
    if (actualPlacement === "tl" || actualPlacement === "bl") {
      left = containerLeft;
    } else if (actualPlacement === "tr" || actualPlacement === "br") {
      left = containerLeft + containerWidth - wrapperWidth;
    }

    // 计算初始 top 位置（相对于挂载容器）
    const baseTop = /^t/.test(actualPlacement) ? containerTop - wrapperHeight : containerTop + containerHeight;

    // 转换为浏览器可视窗口坐标系
    const absLeft = popupPaddingEdgeLeft + left + offsetX;
    const absTop = popupPaddingEdgeTop + baseTop + offsetY;

    // 边界裁剪（确保弹框在边界节点内）
    const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
    const maxAbsLeft = Math.max(boundaryRect.left, boundaryRect.right - wrapperWidth);
    const maxAbsTop = Math.max(boundaryRect.top, boundaryRect.bottom - wrapperHeight);

    const clampedAbsLeft = clamp(absLeft, boundaryRect.left, maxAbsLeft);
    const clampedAbsTop = clamp(absTop, boundaryRect.top, maxAbsTop);

    // 转换回挂载容器 padding box 坐标系（绝对定位原点）
    const nextLeft = clampedAbsLeft - popupPaddingEdgeLeft;
    const nextTop = clampedAbsTop - popupPaddingEdgeTop;

    // 直接写入单个属性：避免 cssText 字符串拼接带来的整段样式重新解析
    const style = this.$wrapperContent.style;
    style.left = `${nextLeft}px`;
    style.top = `${nextTop}px`;
    style.zIndex = `${this._options.zIndex}`;
  }

  /**
   * 初始化内容样式
   */
  private _initContentStyle() {
    // prettier-ignore
    this.$wrapperContent.classList.add(`${_$PICKER_PREFIX_CLS$_}`,`${_$PICKER_PREFIX_CLS$_}-wrapper`, `${_$PICKER_PREFIX_CLS$_}-placement-${this._options.placement}`);
    // 提升优先级
    this.$wrapperContent.style.display = "none";
    // 初始化即写入 z-index：移动端不走 _setPlacement，否则 zIndex 配置永远不生效
    this.$wrapperContent.style.zIndex = `${this._options.zIndex}`;
    if (this._options.isMobile) {
      this.$wrapperContent.classList.add(`${_$PICKER_PREFIX_CLS$_}-mobile`);
      this._$mask = document.createElement("div");
      this._$mask.classList.add(`${_$PICKER_PREFIX_CLS$_}-mask`);
      this.$wrapperContent.appendChild(this._$mask);
    }
    this.$body = document.createElement("div");
    this.$body.classList.add(`${_$PICKER_PREFIX_CLS$_}-body`);
    this.$wrapperContent.appendChild(this.$body);

    if (typeof this._options.content === "string") {
      this.innerHTML(this._options.content);
    } else if (typeof this._options.content === "function") {
      this.innerHTML(this._options.content());
    }
    if (typeof this._options.wrapClassName === "string") {
      // 按任意空白切分并过滤空串：classList.add("") 会抛 SyntaxError 导致所有类名都加不上
      const classNames = this._options.wrapClassName.split(/\s+/).filter(Boolean);
      if (classNames.length) this.$wrapperContent.classList.add(...classNames);
    }
  }

  /**
   * 绑定事件
   */
  private _eventListener() {
    this.$wrapperContent.addEventListener("click", this._onContentClick);
    this.$container?.addEventListener?.("click", this._onContentClick);
    //
    if (this._options.trigger === "click") this.$container?.addEventListener?.("click", this._onContainerClick);
    if (this._options.trigger === "hover") {
      this.$container?.addEventListener?.("mouseenter", this._onShow);
      this.$container?.addEventListener?.("mouseover", this._onShow);
      this.$container?.addEventListener?.("mouseleave", this._onHide);
      this.$wrapperContent.addEventListener("mouseenter", this._onWrapperShow);
      this.$wrapperContent.addEventListener("mouseleave", this._onHide);
    }
    if (this._$mask) this._$mask.addEventListener("click", this._onHide);
    if (!this._options.isMobile) {
      window.addEventListener("blur", this._onHide);
      document.addEventListener("visibilitychange", this._onHide);
      window.addEventListener("resize", this._onHide);
      document.addEventListener("click", this._onDocumentClick);
    }
  }

  /**
   * $wrapperContent click event
   * @param e - 内容点击事件
   */
  private _onContentClick(e: Event) {
    pickerProvider.closeOther(e);
  }

  /**
   * $container click event
   * @param event - 鼠标点击事件
   * @returns
   */
  protected _onContainerClick(event: Event) {
    // disabled 状态由 open setter 统一拦截
    const contain = isEventInside(event, this.$wrapperContent);
    // open 状态下触发关闭
    if (this._options.triggerClose && this._options.trigger === "click" && !contain) {
      this.open = !this.open;
    } else {
      this.open = true;
    }
  }

  /**
   * 显示事件
   */
  protected _onShow() {
    this.open = true;
  }

  /**
   * $wrapperContent 显示事件（鼠标从触发节点移入弹层时，取消待执行的关闭）
   */
  private _onWrapperShow() {
    this._onShow();
  }

  /**
   * 隐藏事件
   */
  protected _onHide(e?: Event) {
    // disabled 时弹层必然已关闭（设置 disabled=true 会先关闭），因此只需判断 _open
    if (!this._open) return;
    if (e && e.target === this._$mask) e.stopPropagation();
    this.open = false;
  }

  /**
   * document 点击事件
   * @param event - 鼠标点击事件
   */
  private _onDocumentClick(event: Event) {
    if (!isEventInside(event, this.$wrapperContent, this.$container)) {
      this._onHide();
    }
  }
}

export default Picker;
