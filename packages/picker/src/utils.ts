/**
 * 判断事件是否发生在指定节点（或其子孙节点）内部
 *
 * 优先使用 `event.composedPath()`：
 * - 事件派发时就已确定传播路径，即使 target 在冒泡过程中被移出 DOM（例如点击后内容被重新渲染），仍能正确判断；
 * - 能穿透 Shadow DOM（document 上监听到的 target 会被重定向为 shadow host）。
 *
 * 不支持 composedPath 的环境回退为 `target === node || node.contains(target)`。
 *
 * @param event - 事件对象
 * @param nodes - 待检测的节点列表
 * @returns 事件是否发生在任意节点内部
 */
export function isEventInside(event: Event, ...nodes: Array<Node | null | undefined>): boolean {
  const path: EventTarget[] = typeof event.composedPath === "function" ? event.composedPath() : [];
  const target = event.target as Node | null;
  const isNodeTarget = !!target && typeof target.nodeType === "number";

  return nodes.some((node) => {
    if (!node) return false;
    if (path.includes(node)) return true;
    return node === target || (isNodeTarget && node.contains(target));
  });
}
