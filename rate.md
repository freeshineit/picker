# 挂载节点（或其祖先）被旋转时的定位思路

> 仅为设计思路，未实现。

## 1. 问题本质

当前 `_setPlacement` 的流程是：

```
触发节点 rect (视口坐标)  ─┐
挂载节点 rect (视口坐标)  ─┼─>  相减得到 left/top  ─> 写入 style.left / style.top
边界 rect     (视口坐标)  ─┘
```

这个流程隐含一个假设：**视口坐标系与挂载节点的局部坐标系之间只差一个平移**。

一旦挂载节点自身或任一祖先带有 `transform: rotate()`（同理 `scale` / `skew` / `matrix` / 3D）：

- `getBoundingClientRect()` 返回的是变换后图形的**轴对齐外接矩形（AABB）**，宽高被放大，`left/top` 也不是局部原点；
- `style.left / top` 却是在挂载节点**变换前的局部坐标系**里生效，随后整体被 transform 一起旋转；
- 所以"视口坐标相减"得到的偏移量，被旋转后会落到错误的位置。旋转 90° 时，"下方"会变成"左侧/右侧"。

此外，`transform` 不为 `none` 的元素会成为 `position: fixed` 后代的包含块，并创建新的层叠上下文。这意味着 `z-index` 无法越过该祖先。

## 2. 方案总览

| 方案                      | 思路                                                                                       | 优点                           | 缺点                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------- |
| A. 逃逸挂载（推荐默认）   | 检测到挂载链上有 transform 时，改挂到 `body`（或第一个无 transform 的祖先）                | 简单可靠，`z-index` 不受困     | 弹层不随容器一起旋转，滚动/动画中不同步                           |
| B. 矩阵逆变换（精确跟随） | 求出挂载节点的累计变换矩阵 M，把视口坐标经 M⁻¹ 换算回局部坐标后再写 left/top               | 弹层跟随容器旋转，视觉上"贴合" | 实现复杂，需要逐级解析 transform、transform-origin、滚动和 border |
| C. 局部坐标直接计算       | 触发节点也在挂载节点内部时，用 `offsetLeft/offsetTop` 链在局部坐标系下计算，完全不经过视口 | 不需要矩阵，天然正确           | 只适用于"触发节点是挂载节点的后代"；边界检测仍需视口坐标          |

建议：**C 优先 → B 兜底 → A 作为可配置降级**。

## 3. 关键步骤

### 3.1 检测是否存在变换

从 `_$popupContainer` 向上遍历到 `document.documentElement`，读取每一级的 `getComputedStyle(el).transform`（以及 `rotate` / `scale` / `translate` 这几个独立属性）。只要有一个不是 `none` 就标记 `hasTransform`。

- 结果可以缓存，在 `open` 时重新计算一次即可。不要放进每帧逻辑，`getComputedStyle` 会触发样式计算。
- 只有平移（`matrix(1,0,0,1,tx,ty)`）时，现有算法依然正确，可以跳过。

### 3.2 方案 C：局部坐标（触发节点在挂载节点内）

```
local(el) = Σ (offsetLeft, offsetTop)  沿 offsetParent 链累加，直到 offsetParent === popupContainer
           - 中间各级的 scrollLeft / scrollTop
           + 中间各级的 clientLeft / clientTop (border)
```

- `offsetLeft/Top/Width/Height` 都是**变换前**的布局值，正好与 `style.left/top` 处于同一坐标系；
- 如果中间某一级也有自己的 transform（嵌套旋转），这条链就失效，需要转用方案 B；
- 弹层尺寸改用 `offsetWidth/offsetHeight`（布局尺寸），不用 `getBoundingClientRect`。

### 3.3 方案 B：累计矩阵 + 逆变换

1. **构建累计矩阵** `M`（局部 → 视口）：从挂载节点向上逐级拼接。

   ```
   M = T(视口 → 根) · … · T(parent) · Translate(origin) · transform · Translate(-origin) · Translate(offset + border - scroll) · …
   ```

   - 用 `new DOMMatrix(getComputedStyle(el).transform)` 解析每一级（老浏览器回退到 `WebKitCSSMatrix`，或者手动解析 `matrix()/matrix3d()` 字符串）；
   - 需要叠加 `transform-origin`，并且同时考虑独立属性 `translate` / `rotate` / `scale`。它们的应用顺序是 translate → rotate → scale → transform。

2. **更省事的做法：三点反推**。不逐级解析，只在挂载节点里放一个隐藏的探针元素（`position:absolute; left:0; top:0; width:0; height:0`），再分别把它移到 (0,0)、(1000,0)、(0,1000)，读取三次 `getBoundingClientRect()`，由这 3 个点就能解出 2D 仿射矩阵 M。
   - 自动包含所有祖先变换、origin、滚动、border，不用关心 CSS 细节；
   - 3 次强制布局的成本只在打开 / 重新定位时付出，可以接受；
   - 3D 透视（`perspective`）下不是仿射变换，这个方法只能近似，这种情况直接回退到方案 A。

3. **换算触发节点**：
   - 触发节点如果在同一旋转子树中，直接用方案 C 拿局部坐标；
   - 否则取触发节点 AABB 的 4 个角点，经 `M⁻¹` 映射到局部坐标，再取外接矩形作为 anchor。

4. **按局部坐标计算 placement**：沿用现有 `top/bottom/tl/...` 的逻辑，只是全部在局部坐标系内运算。

5. **边界检测与翻转**：
   - 把弹层候选矩形的 4 个角经 `M` 映射回视口，判断是否超出 `boundaryRect`；
   - 超出就尝试翻转（局部"上"↔"下"）；
   - 夹紧（clamp）不能直接在视口坐标做，否则会破坏旋转关系。做法是在局部坐标下沿局部 x/y 轴做二分或线性收缩，直到 4 个角都在边界内，或者退回不夹紧。

6. **写入** `style.left/top`（局部坐标）。

### 3.4 方向语义（需要产品决策）

容器旋转 90° 后，`placement: "bottom"` 指的是哪一边？

- **局部语义**（跟随容器）：弹层出现在容器自身的"下边"，视觉上可能在右侧。方案 B/C 天然就是这种行为；
- **视觉语义**（屏幕下方）：需要根据旋转角 θ（`atan2(M.b, M.a)`）把 placement 映射到最接近的局部方向。例如 θ≈90° 时，视觉 bottom 对应局部 left。同时弹层自身也应反向旋转 `-θ` 来保持正立，此时其实等价于方案 A。

建议新增配置项 `rotateMode: "follow" | "screen"`，默认取 `"screen"`，走方案 A，与现有行为最兼容。

## 4. 附带问题

- **层叠上下文**：有 transform 的祖先会把弹层的 `z-index` 限制在内部，这一点只有方案 A 能解决；
- **fixed 失效**：移动端的 mask 和 body 用了 `position: fixed`，在有 transform 的祖先下会相对该祖先定位，无法铺满屏幕。移动端模式建议强制挂到 `body`；
- **动画中的旋转**：容器持续旋转时，需要在 `transitionend` 时重新定位，或者在打开期间用 `ResizeObserver` + rAF 节流跟随；
- **性能**：矩阵和检测结果应在 `open` 时计算并缓存；滚动 / resize 时节流重算，不要在每次 mousemove 时计算；
- **测试**：jsdom 不支持布局和 transform，这部分只能写 Playwright e2e。现有 `e2e/fixtures/rotate-test.html` 可以扩展为 0/45/90/180/270° 加嵌套旋转，断言"弹层中心相对于触发节点中心的方向向量"与期望方向的夹角在容差内。
