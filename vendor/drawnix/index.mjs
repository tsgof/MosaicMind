import { jsx as o, jsxs as w, Fragment as $ } from "react/jsx-runtime";
import { useBoard as N, useListRender as uo, isTwoFingerMode as Fe, Wrapper as zt, Board as Ht } from "@plait-board/react-board";
import { getSelectedElements as ne, getHitElementByPoint as At, toViewBoxPoint as Ce, toHostPoint as ke, isSelectionMoving as _t, isDragging as We, toImage as ho, IS_APPLE as Ut, IS_MAC as mo, ThemeColorMode as ie, DEFAULT_COLOR as Be, BoardTransforms as O, PlaitBoard as b, PlaitPointerType as G, ATTACHED_ELEMENT_CLASS_NAME as oe, toFixed as go, isNullOrUndefined as qe, MERGING as ht, PlaitHistoryBoard as po, Transforms as te, getRectangleByElements as fo, RectangleClient as ge, toScreenPointFromHostPoint as mt, toHostPointFromViewBoxPoint as gt, isMovingElements as Ze, duplicateElements as wo, deleteFragment as yo, rotateAntiPointsByElement as vo, isPointInPolygon as Co, idCreator as ko, setStrokeLinecap as xo, ACTIVE_STROKE_WIDTH as Lo, distanceBetweenPointAndPoint as Kt, addOrCreateClipboardContext as bo, WritableClipboardType as Po, throttleRAF as Wt, PlaitElement as Mo, CoreTransforms as So, isPencilEvent as pt, IS_IOS as To, getViewportOrigination as Zt, PlaitGroupElement as Eo, WritableClipboardOperationType as Gt } from "@plait/core";
import * as I from "react";
import de, { createContext as jt, useContext as Le, useState as M, useMemo as Do, forwardRef as $t, useRef as X, useEffect as U, useCallback as ft, useDeferredValue as Vt } from "react";
import { getElementOfFocusedImage as Yt, isResizing as Xt, setCreationMode as A, BoardCreationMode as _, PropertyTransforms as fe, StrokeStyle as ce, getFirstTextEditor as Io, Generator as Fo, CommonElementFlavour as Oo, createActiveGenerator as Ro, hasResizeHandle as No, isDrawingMode as Oe, buildClipboardData as Bo, insertClipboardData as zo, withGroup as qt } from "@plait/common";
import { DrawTransforms as Ho, DrawI18nKey as wt, BasicShapes as K, FlowchartSymbols as Jt, ArrowLineShape as le, PlaitDrawElement as R, isClosedDrawElement as Qt, isClosedCustomGeometry as Je, getFillByElement as Ao, getStrokeColorByElement as en, getMemorizeKey as be, isDrawElementsIncludeText as _o, getStrokeStyleByElement as tn, isRectangleHitRotatedPoints as Uo, isClosedPoints as Ko, isHitPolyLine as yt, DefaultDrawStyle as Wo, getStrokeWidthByElement as Zo, getHitDrawElement as Go, WithDrawPluginKey as jo, withDraw as nn } from "@plait/draw";
import { WithMindPluginKey as $o, MindElement as ee, MindTransforms as vt, isHitImage as Vo, MindI18nKey as Ct, MindPointerType as Ge, getFillByElement as Yo, getStrokeColorByElement as on, withMind as rn, MindThemeColors as an } from "@plait/mind";
import Xo from "mobile-detect";
import { createRoot as ln } from "react-dom/client";
import P from "classnames";
import { useMergeRefs as ze, FloatingPortal as sn, FloatingFocusManager as cn, useFloating as He, offset as Qe, flip as et, shift as qo, autoUpdate as Jo, useClick as dn, useDismiss as un, useRole as hn, useInteractions as mn, FloatingOverlay as Qo, useId as gn } from "@floating-ui/react";
import { getTextMarksByElement as tt, TextTransforms as je, LinkEditor as ue } from "@plait/text-plugins";
import { throttle as er } from "lodash";
import { ReactEditor as he } from "slate-react";
import { drainPoints as tr, setColor as nr, setDelay as or, setRoundCap as rr, setMaxWidth as ir, setMinWidth as ar, setOpacity as lr, drawLaserPen as sr } from "laser-pen";
import { Transforms as Ue } from "slate";
const kt = (e) => /* @__PURE__ */ o(
  "span",
  {
    className: "mind-node-emoji",
    style: { fontSize: `${e.fontSize}px` },
    children: e.emojiItem.name
  }
), cr = (e) => {
  const t = e;
  return e.setPluginOptions(
    $o,
    {
      emojiPadding: 0,
      spaceBetweenEmojis: 4
    }
  ), t.renderEmoji = (n, r) => {
    const i = document.createElement("span");
    n.appendChild(i);
    const a = ln(i);
    a.render(/* @__PURE__ */ o(kt, { ...r }));
    let l = { ...r };
    return {
      destroy: () => {
        setTimeout(() => {
          a.unmount();
        }, 0);
      },
      update: (c) => {
        l = { ...l, ...c }, a.render(/* @__PURE__ */ o(kt, { ...l }));
      }
    };
  }, t;
}, xt = (e) => {
  const t = {
    src: e.imageItem.url,
    draggable: !1,
    width: "100%"
  };
  return /* @__PURE__ */ o("div", { style: { display: "flex" }, children: /* @__PURE__ */ o(
    "img",
    {
      ...t,
      className: P("image-origin", {
        "image-origin--focus": e.isFocus
      })
    }
  ) });
};
var pe = /* @__PURE__ */ ((e) => (e.COPY = "copy", e.PASTE = "paste", e.CUT = "cut", e.KEYDOWN = "keydown", e.KEYUP = "keyup", e.MOUSE_MOVE = "mousemove", e.RESIZE = "resize", e.UNLOAD = "unload", e.FOCUS = "focus", e.BLUR = "blur", e.DRAG_OVER = "dragover", e.DROP = "drop", e.GESTURE_END = "gestureend", e.BEFORE_UNLOAD = "beforeunload", e.GESTURE_START = "gesturestart", e.GESTURE_CHANGE = "gesturechange", e.POINTER_MOVE = "pointermove", e.POINTER_DOWN = "pointerdown", e.POINTER_UP = "pointerup", e.STATE_CHANGE = "statechange", e.WHEEL = "wheel", e.TOUCH_START = "touchstart", e.TOUCH_END = "touchend", e.HASHCHANGE = "hashchange", e.VISIBILITY_CHANGE = "visibilitychange", e.SCROLL = "scroll", e.MENU_ITEM_SELECT = "menu.itemSelect", e.MESSAGE = "message", e.FULLSCREENCHANGE = "fullscreenchange", e))(pe || {});
const nt = {
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
  avif: "image/avif",
  jfif: "image/jfif"
}, ot = {
  json: "application/json",
  drawnix: "application/vnd.drawnix+json",
  // image
  ...nt
}, dr = {
  drawnix: 1
}, rt = (() => {
  if (typeof self > "u") return !1;
  if ("top" in self && self !== top) try {
    top.window.document._ = 0;
  } catch {
    return !1;
  }
  return "showOpenFilePicker" in self;
})(), ur = rt ? Promise.resolve().then(function() {
  return wr;
}) : Promise.resolve().then(function() {
  return Lr;
});
async function hr(...e) {
  return (await ur).default(...e);
}
rt ? Promise.resolve().then(function() {
  return vr;
}) : Promise.resolve().then(function() {
  return Pr;
});
const mr = rt ? Promise.resolve().then(function() {
  return kr;
}) : Promise.resolve().then(function() {
  return Sr;
});
async function gr(...e) {
  return (await mr).default(...e);
}
const pr = async (e) => {
  const t = await e.getFile();
  return t.handle = e, t;
};
var fr = async (e = [{}]) => {
  Array.isArray(e) || (e = [e]);
  const t = [];
  e.forEach((i, a) => {
    t[a] = { description: i.description || "Files", accept: {} }, i.mimeTypes ? i.mimeTypes.map((l) => {
      t[a].accept[l] = i.extensions || [];
    }) : t[a].accept["*/*"] = i.extensions || [];
  });
  const n = await window.showOpenFilePicker({ id: e[0].id, startIn: e[0].startIn, types: t, multiple: e[0].multiple || !1, excludeAcceptAllOption: e[0].excludeAcceptAllOption || !1 }), r = await Promise.all(n.map(pr));
  return e[0].multiple ? r : r[0];
}, wr = { __proto__: null, default: fr };
function Te(e) {
  function t(n) {
    if (Object(n) !== n) return Promise.reject(new TypeError(n + " is not an object."));
    var r = n.done;
    return Promise.resolve(n.value).then(function(i) {
      return { value: i, done: r };
    });
  }
  return Te = function(n) {
    this.s = n, this.n = n.next;
  }, Te.prototype = { s: null, n: null, next: function() {
    return t(this.n.apply(this.s, arguments));
  }, return: function(n) {
    var r = this.s.return;
    return r === void 0 ? Promise.resolve({ value: n, done: !0 }) : t(r.apply(this.s, arguments));
  }, throw: function(n) {
    var r = this.s.return;
    return r === void 0 ? Promise.reject(n) : t(r.apply(this.s, arguments));
  } }, new Te(e);
}
const pn = async (e, t, n = e.name, r) => {
  const i = [], a = [];
  var l, s = !1, c = !1;
  try {
    for (var u, m = function(g) {
      var d, h, p, f = 2;
      for (typeof Symbol < "u" && (h = Symbol.asyncIterator, p = Symbol.iterator); f--; ) {
        if (h && (d = g[h]) != null) return d.call(g);
        if (p && (d = g[p]) != null) return new Te(d.call(g));
        h = "@@asyncIterator", p = "@@iterator";
      }
      throw new TypeError("Object is not async iterable");
    }(e.values()); s = !(u = await m.next()).done; s = !1) {
      const g = u.value, d = `${n}/${g.name}`;
      g.kind === "file" ? a.push(g.getFile().then((h) => (h.directoryHandle = e, h.handle = g, Object.defineProperty(h, "webkitRelativePath", { configurable: !0, enumerable: !0, get: () => d })))) : g.kind !== "directory" || !t || r && r(g) || i.push(pn(g, t, d, r));
    }
  } catch (g) {
    c = !0, l = g;
  } finally {
    try {
      s && m.return != null && await m.return();
    } finally {
      if (c) throw l;
    }
  }
  return [...(await Promise.all(i)).flat(), ...await Promise.all(a)];
};
var yr = async (e = {}) => {
  e.recursive = e.recursive || !1, e.mode = e.mode || "read";
  const t = await window.showDirectoryPicker({ id: e.id, startIn: e.startIn, mode: e.mode });
  return (await (await t.values()).next()).done ? [t] : pn(t, e.recursive, void 0, e.skipDirectory);
}, vr = { __proto__: null, default: yr }, Cr = async (e, t = [{}], n = null, r = !1, i = null) => {
  Array.isArray(t) || (t = [t]), t[0].fileName = t[0].fileName || "Untitled";
  const a = [];
  let l = null;
  if (e instanceof Blob && e.type ? l = e.type : e.headers && e.headers.get("content-type") && (l = e.headers.get("content-type")), t.forEach((u, m) => {
    a[m] = { description: u.description || "Files", accept: {} }, u.mimeTypes ? (m === 0 && l && u.mimeTypes.push(l), u.mimeTypes.map((g) => {
      a[m].accept[g] = u.extensions || [];
    })) : l ? a[m].accept[l] = u.extensions || [] : a[m].accept["*/*"] = u.extensions || [];
  }), n) try {
    await n.getFile();
  } catch (u) {
    if (n = null, r) throw u;
  }
  const s = n || await window.showSaveFilePicker({ suggestedName: t[0].fileName, id: t[0].id, startIn: t[0].startIn, types: a, excludeAcceptAllOption: t[0].excludeAcceptAllOption || !1 });
  !n && i && i(s);
  const c = await s.createWritable();
  return "stream" in e ? (await e.stream().pipeTo(c), s) : "body" in e ? (await e.body.pipeTo(c), s) : (await c.write(await e), await c.close(), s);
}, kr = { __proto__: null, default: Cr }, xr = async (e = [{}]) => (Array.isArray(e) || (e = [e]), new Promise((t, n) => {
  const r = document.createElement("input");
  r.type = "file";
  const i = [...e.map((c) => c.mimeTypes || []), ...e.map((c) => c.extensions || [])].join();
  r.multiple = e[0].multiple || !1, r.accept = i || "", r.style.display = "none", document.body.append(r);
  const a = (c) => {
    typeof l == "function" && l(), t(c);
  }, l = e[0].legacySetup && e[0].legacySetup(a, () => l(n), r), s = () => {
    window.removeEventListener("focus", s), r.remove();
  };
  r.addEventListener("click", () => {
    window.addEventListener("focus", s);
  }), r.addEventListener("change", () => {
    window.removeEventListener("focus", s), r.remove(), a(r.multiple ? Array.from(r.files) : r.files[0]);
  }), "showPicker" in HTMLInputElement.prototype ? r.showPicker() : r.click();
})), Lr = { __proto__: null, default: xr }, br = async (e = [{}]) => (Array.isArray(e) || (e = [e]), e[0].recursive = e[0].recursive || !1, new Promise((t, n) => {
  const r = document.createElement("input");
  r.type = "file", r.webkitdirectory = !0;
  const i = (l) => {
    typeof a == "function" && a(), t(l);
  }, a = e[0].legacySetup && e[0].legacySetup(i, () => a(n), r);
  r.addEventListener("change", () => {
    let l = Array.from(r.files);
    e[0].recursive ? e[0].recursive && e[0].skipDirectory && (l = l.filter((s) => s.webkitRelativePath.split("/").every((c) => !e[0].skipDirectory({ name: c, kind: "directory" })))) : l = l.filter((s) => s.webkitRelativePath.split("/").length === 2), i(l);
  }), "showPicker" in HTMLInputElement.prototype ? r.showPicker() : r.click();
})), Pr = { __proto__: null, default: br }, Mr = async (e, t = {}) => {
  Array.isArray(t) && (t = t[0]);
  const n = document.createElement("a");
  let r = e;
  "body" in e && (r = await async function(l, s) {
    const c = l.getReader(), u = new ReadableStream({ start: (d) => async function h() {
      return c.read().then(({ done: p, value: f }) => {
        if (!p) return d.enqueue(f), h();
        d.close();
      });
    }() }), m = new Response(u), g = await m.blob();
    return c.releaseLock(), new Blob([g], { type: s });
  }(e.body, e.headers.get("content-type"))), n.download = t.fileName || "Untitled", n.href = URL.createObjectURL(await r);
  const i = () => {
    typeof a == "function" && a();
  }, a = t.legacySetup && t.legacySetup(i, () => a(), n);
  return n.addEventListener("click", () => {
    setTimeout(() => URL.revokeObjectURL(n.href), 3e4), i();
  }), n.click(), null;
}, Sr = { __proto__: null, default: Mr };
const fn = (e) => {
  var r, i;
  const t = (r = e.extensions) == null ? void 0 : r.reduce((a, l) => (a.push(ot[l]), a), []), n = (i = e.extensions) == null ? void 0 : i.reduce((a, l) => l === "jpg" ? a.concat(".jpg", ".jpeg") : a.concat(`.${l}`), []);
  return hr({
    description: e.description,
    extensions: n,
    mimeTypes: t,
    multiple: e.multiple ?? !1
  });
}, Tr = (e, t) => gr(
  e,
  {
    fileName: `${t.name}.${t.extension}`,
    description: t.description,
    extensions: [`.${t.extension}`]
  },
  t.fileHandle
);
var it = /* @__PURE__ */ ((e) => (e.drawnix = "drawnix", e))(it || {});
const Er = () => (/* @__PURE__ */ new Date()).getTime().toString(), wn = async (e, t = Er()) => {
  const n = Fr(e), r = new Blob([n], {
    type: ot.drawnix
  });
  return { fileHandle: await Tr(r, {
    name: t,
    extension: "drawnix",
    description: "Drawnix file"
  }) };
}, Dr = async (e) => {
  const t = await fn({
    description: "Drawnix files"
    // ToDo: Be over-permissive until https://bugs.webkit.org/show_bug.cgi?id=34442
    // gets resolved. Else, iOS users cannot open `.drawnix` files.
    // extensions: ["json", "drawnix", "png", "svg"],
  });
  return Or(e, await Br(t));
}, Ir = (e) => e && e.type === it.drawnix && Array.isArray(e.elements) && typeof e.viewport == "object", Fr = (e) => {
  const t = {
    type: it.drawnix,
    version: dr.drawnix,
    source: "web",
    elements: e.children,
    viewport: e.viewport
  };
  return JSON.stringify(t, null, 2);
}, Or = async (e, t) => {
  const n = await zr(t);
  let r;
  try {
    if (r = JSON.parse(n), Ir(r))
      return r;
    throw new Error("Error: invalid file");
  } catch {
    throw new Error("Error: invalid file");
  }
}, Rr = (e, t, n) => new File([e], n || "", {
  type: t
}), Nr = (e) => "arrayBuffer" in e ? e.arrayBuffer() : new Promise((t, n) => {
  const r = new FileReader();
  r.onload = (i) => {
    var a;
    if (!((a = i.target) != null && a.result))
      return n(new Error("Couldn't convert blob to ArrayBuffer"));
    t(i.target.result);
  }, r.readAsArrayBuffer(e);
}), Br = async (e) => {
  var t;
  return e.type || (t = e == null ? void 0 : e.name) != null && t.endsWith(".drawnix") && (e = Rr(
    await Nr(e),
    ot.drawnix,
    e.name
  )), e;
}, zr = async (e) => {
  let t;
  return "text" in Blob ? t = await e.text() : t = await new Promise((n) => {
    const r = new FileReader();
    r.readAsText(e, "utf8"), r.onloadend = () => {
      r.readyState === FileReader.DONE && n(r.result);
    };
  }), t;
}, Hr = async (e) => new Promise((t, n) => {
  const r = new FileReader();
  r.onload = () => {
    const i = r.result;
    t(i);
  }, r.onerror = (i) => n(i), r.readAsDataURL(e);
}), Lt = (e) => !!e && Object.values(nt).includes(e), Ar = (e) => new Promise((t, n) => {
  const r = new Image();
  r.onload = () => {
    t(r);
  }, r.onerror = (i) => {
    n(i);
  }, r.src = e;
}), _r = (e, t, n) => {
  const r = e.width > n ? n : e.width, i = r / e.width * e.height;
  return {
    url: t,
    width: r,
    height: i
  };
}, $e = async (e, t, n, r) => {
  const i = ne(e)[0] || Yt(e), a = i ? 240 : 400, l = await Hr(t), s = await Ar(l), c = _r(s, l, a), u = n && At(e, n);
  if (r && u && ee.isMindElement(e, u)) {
    vt.setImage(e, u, c);
    return;
  }
  i && ee.isMindElement(e, i) && !r ? vt.setImage(e, i, c) : Ho.insertImage(e, c, n);
};
class Ur {
  constructor(t = {}) {
    this.overlay = null, this.imageContainer = null, this.image = null, this.closeButton = null, this.controlsContainer = null, this.delegationHandler = null, this.dragHandler = null, this.mouseUpHandler = null, this.animationFrameId = null, this.pendingUpdate = !1, this.state = {
      zoom: 1,
      x: 0,
      y: 0,
      isDragging: !1,
      dragStartX: 0,
      dragStartY: 0,
      imageStartX: 0,
      imageStartY: 0
    }, this.styleElement = null, this.options = {
      zoomStep: t.zoomStep || 0.2,
      minZoom: t.minZoom || 0.1,
      maxZoom: t.maxZoom || 5,
      enableKeyboard: t.enableKeyboard !== !1
    }, this.addStyles(), this.bindEvents();
  }
  // 打开图片查看器
  open(t, n = "") {
    this.createOverlay(), this.createImage(t, n), this.resetState(), document.body.style.overflow = "hidden";
  }
  // 关闭图片查看器
  close() {
    this.overlay && (this.cleanupDragEvents(), document.removeEventListener("mousemove", this.delegationHandler), document.removeEventListener("mouseup", this.delegationHandler), document.removeEventListener("keydown", this.delegationHandler), document.removeEventListener("wheel", this.delegationHandler), this.animationFrameId && (cancelAnimationFrame(this.animationFrameId), this.animationFrameId = null), document.body.removeChild(this.overlay), this.overlay = null, this.image = null, this.imageContainer = null, this.closeButton = null, this.controlsContainer = null, this.delegationHandler = null, this.dragHandler = null, this.mouseUpHandler = null, this.pendingUpdate = !1), document.body.style.overflow = "";
  }
  // 创建遮罩层
  createOverlay() {
    this.overlay = document.createElement("div"), this.overlay.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(45, 45, 45, 0.95);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 9999;
      cursor: grab;
    `, this.overlay.addEventListener("click", (t) => {
      t.target === this.overlay && this.close();
    }), this.createCloseButton(), this.createControls(), document.body.appendChild(this.overlay);
  }
  // 创建关闭按钮
  createCloseButton() {
    this.closeButton = document.createElement("div"), this.closeButton.innerHTML = "×", this.closeButton.className = "image-viewer-close-btn", this.closeButton.addEventListener("click", () => this.close()), this.overlay.appendChild(this.closeButton);
  }
  // 创建控制按钮
  createControls() {
    this.controlsContainer = document.createElement("div"), this.controlsContainer.style.cssText = `
      position: absolute;
      bottom: 30px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 10px;
      z-index: 10001;
    `, this.addStyles();
    const t = document.createElement("button");
    t.innerHTML = "+", t.className = "image-viewer-control-btn", t.addEventListener("click", () => this.zoomIn());
    const n = document.createElement("button");
    n.innerHTML = "-", n.className = "image-viewer-control-btn", n.addEventListener("click", () => this.zoomOut());
    const r = document.createElement("button");
    r.innerHTML = "⌂", r.className = "image-viewer-control-btn", r.addEventListener("click", () => this.resetState()), this.controlsContainer.appendChild(n), this.controlsContainer.appendChild(r), this.controlsContainer.appendChild(t), this.overlay.appendChild(this.controlsContainer);
  }
  // 创建图片元素
  createImage(t, n) {
    this.imageContainer = document.createElement("div"), this.imageContainer.style.cssText = `
      position: relative;
      cursor: grab;
      display: flex;
      align-items: center;
      justify-content: center;
      max-width: calc(100vw - 80px);
      max-height: calc(100vh - 160px);
    `, this.image = document.createElement("img"), this.image.src = t, this.image.alt = n, this.image.style.cssText = `
      max-width: calc(100vw - 80px);
      max-height: calc(100vh - 160px);
      width: auto;
      height: auto;
      display: block;
      user-select: none;
      pointer-events: none;
      object-fit: contain;
    `, this.imageContainer.appendChild(this.image), this.overlay.appendChild(this.imageContainer), this.bindDragEvents();
  }
  // 绑定拖拽事件
  bindDragEvents() {
    this.imageContainer && (this.dragHandler = (t) => {
      if (!this.state.isDragging) return;
      const n = t.clientX - this.state.dragStartX, r = t.clientY - this.state.dragStartY;
      this.state.x = this.state.imageStartX + n, this.state.y = this.state.imageStartY + r, this.pendingUpdate || (this.pendingUpdate = !0, this.animationFrameId = requestAnimationFrame(() => {
        this.updateImageTransform(), this.pendingUpdate = !1;
      }));
    }, this.mouseUpHandler = () => {
      this.state.isDragging && (this.state.isDragging = !1, this.imageContainer && (this.imageContainer.style.cursor = "grab"), this.overlay && (this.overlay.style.cursor = "grab"), this.cleanupDragEvents());
    }, this.imageContainer.addEventListener("mousedown", (t) => {
      t.preventDefault(), this.state.isDragging = !0, this.state.dragStartX = t.clientX, this.state.dragStartY = t.clientY, this.state.imageStartX = this.state.x, this.state.imageStartY = this.state.y, this.imageContainer && (this.imageContainer.style.cursor = "grabbing"), this.overlay && (this.overlay.style.cursor = "grabbing"), this.dragHandler && this.mouseUpHandler && (document.addEventListener("mousemove", this.dragHandler, { passive: !0 }), document.addEventListener("mouseup", this.mouseUpHandler, { once: !0 }));
    }));
  }
  // 清理拖动事件监听器
  cleanupDragEvents() {
    this.dragHandler && document.removeEventListener("mousemove", this.dragHandler), this.mouseUpHandler && document.removeEventListener("mouseup", this.mouseUpHandler);
  }
  // 绑定全局事件
  bindEvents() {
    this.delegationHandler = (t) => {
      if (this.overlay) {
        if (t.type === "keydown" && this.options.enableKeyboard) {
          const n = t;
          switch (n.key) {
            case "Escape":
              this.close();
              break;
            case "+":
            case "=":
              n.preventDefault(), this.zoomIn();
              break;
            case "-":
              n.preventDefault(), this.zoomOut();
              break;
            case "0":
              n.preventDefault(), this.resetState();
              break;
          }
        } else if (t.type === "wheel") {
          const n = t;
          n.preventDefault(), n.deltaY < 0 ? this.zoomIn() : this.zoomOut();
        }
      }
    }, document.addEventListener("keydown", this.delegationHandler), document.addEventListener("wheel", this.delegationHandler, {
      passive: !1
    });
  }
  // 放大
  zoomIn() {
    this.state.zoom = Math.min(
      this.state.zoom + this.options.zoomStep,
      this.options.maxZoom
    ), this.updateImageTransform();
  }
  // 缩小
  zoomOut() {
    this.state.zoom = Math.max(
      this.state.zoom - this.options.zoomStep,
      this.options.minZoom
    ), this.updateImageTransform();
  }
  // 重置状态
  resetState() {
    this.state.zoom = 1, this.state.x = 0, this.state.y = 0, this.updateImageTransform();
  }
  // 更新图片变换
  updateImageTransform() {
    this.imageContainer && (this.imageContainer.style.transform = `
      translate(${this.state.x}px, ${this.state.y}px) 
      scale(${this.state.zoom})
    `);
  }
  // 添加样式
  addStyles() {
    this.styleElement || (this.styleElement = document.createElement("style"), this.styleElement.textContent = `
        .image-viewer-control-btn {
          background: rgba(0, 0, 0, 0.8);
          color: white;
          border: none;
          padding: 8px 14px;
          border-radius: 4px;
          cursor: pointer;
          font-size: 18px;
          transition: background 0.2s;
          user-select: none;
        }
        
        .image-viewer-control-btn:hover {
          background: rgba(0, 0, 0, 0.4);
        }
        
        .image-viewer-close-btn {
          position: absolute;
          top: 20px;
          right: 30px;
          color: white;
          font-size: 18px;
          cursor: pointer;
          z-index: 10001;
          user-select: none;
          width: 36px;
          height: 34px;
          display: flex;
          border-radius: 50%;
          justify-content: center;
          background: rgba(0, 0, 0, 0.8);
          transition: all 0.2s ease;
          line-height: 34px;
          padding-bottom:2px;
        }
        
        .image-viewer-close-btn:hover {
          background: rgba(0, 0, 0, 0.4);
        }
      `, document.head.appendChild(this.styleElement));
  }
  // 移除样式
  removeStyles() {
    this.styleElement && (document.head.removeChild(this.styleElement), this.styleElement = null);
  }
  // 销毁实例
  destroy() {
    this.close(), this.removeStyles();
  }
}
const Kr = (e) => {
  const t = e, { insertFragment: n, drop: r, pointerUp: i } = t, a = new Ur({
    zoomStep: 0.3,
    minZoom: 0.1,
    maxZoom: 5,
    enableKeyboard: !0
  });
  return t.insertFragment = (l, s, c) => {
    var u;
    if ((u = l == null ? void 0 : l.files) != null && u.length && Lt(l.files[0].type)) {
      const m = l.files[0];
      $e(e, m, s, !1);
      return;
    }
    n(l, s, c);
  }, t.drop = (l) => {
    var s, c;
    if ((c = (s = l.dataTransfer) == null ? void 0 : s.files) != null && c.length) {
      const u = l.dataTransfer.files[0];
      if (Lt(u.type)) {
        const m = Ce(
          e,
          ke(e, l.x, l.y)
        );
        return $e(e, u, m, !0), !0;
      }
    }
    return r(l);
  }, t.pointerUp = (l) => {
    const s = Yt(e);
    if (s && !Xt(e) && !_t(e) && !We(e)) {
      const c = Ce(e, ke(e, l.x, l.y)), u = At(e, c);
      u && ee.isMindElement(e, u) && ee.hasImage(u) && Vo(e, u, c) && s === u && a.open(u.data.image.url);
    }
    i(l);
  }, t;
}, Wr = {
  // Toolbar items
  "toolbar.hand": "手形工具 — H",
  "toolbar.selection": "选择 — V",
  "toolbar.mind": "思维导图 — M",
  "toolbar.text": "文本 — T",
  "toolbar.arrow": "箭头 — A",
  "toolbar.shape": "形状",
  "toolbar.image": "图片 — Cmd+U",
  "toolbar.extraTools": "更多工具",
  "toolbar.pen": "画笔 — P",
  "toolbar.eraser": "橡皮擦 — E",
  "toolbar.arrow.straight": "直线",
  "toolbar.arrow.elbow": "肘线",
  "toolbar.arrow.curve": "曲线",
  "toolbar.shape.rectangle": "长方形 — R",
  "toolbar.shape.ellipse": "圆 — O",
  "toolbar.shape.triangle": "三角形",
  "toolbar.shape.terminal": "椭圆角矩形",
  "toolbar.shape.diamond": "菱形",
  "toolbar.shape.parallelogram": "平行四边形",
  "toolbar.shape.roundRectangle": "圆角矩形",
  // Zoom controls
  "zoom.in": "放大 — Cmd++",
  "zoom.out": "缩小 — Cmd+-",
  "zoom.fit": "自适应",
  "zoom.100": "缩放至 100%",
  // Themes
  "theme.default": "默认",
  "theme.colorful": "缤纷",
  "theme.soft": "柔和",
  "theme.retro": "复古",
  "theme.dark": "暗夜",
  "theme.starry": "星空",
  // Colors
  "color.none": "主题颜色",
  "color.unknown": "其他颜色",
  "color.default": "黑色",
  "color.white": "白色",
  "color.gray": "灰色",
  "color.deepBlue": "深蓝色",
  "color.red": "红色",
  "color.green": "绿色",
  "color.yellow": "黄色",
  "color.purple": "紫色",
  "color.orange": "橙色",
  "color.pastelPink": "淡粉色",
  "color.cyan": "青色",
  "color.brown": "棕色",
  "color.forestGreen": "森绿色",
  "color.lightGray": "浅灰色",
  // General
  "general.undo": "撤销",
  "general.redo": "重做",
  "general.menu": "应用菜单",
  "general.duplicate": "复制",
  "general.delete": "删除",
  // Language
  "language.switcher": "Language",
  "language.chinese": "中文",
  "language.english": "English",
  "language.russian": "Русский",
  "language.arabic": "عربي",
  // Menu items
  "menu.open": "打开",
  "menu.saveFile": "保存文件",
  "menu.exportImage": "导出图片",
  "menu.exportImage.png": "PNG",
  "menu.exportImage.jpg": "JPG",
  "menu.cleanBoard": "清除画布",
  "menu.github": "GitHub",
  // Dialog translations
  "dialog.mermaid.title": "Mermaid 转 Drawnix",
  "dialog.mermaid.description": "目前仅支持",
  "dialog.mermaid.flowchart": "流程图",
  "dialog.mermaid.sequence": "序列图",
  "dialog.mermaid.class": "类图",
  "dialog.mermaid.otherTypes": "。其他类型在 Drawnix 中将以图片呈现。",
  "dialog.mermaid.syntax": "Mermaid 语法",
  "dialog.mermaid.placeholder": "在此处编写 Mermaid 图表定义…",
  "dialog.mermaid.preview": "预览",
  "dialog.mermaid.insert": "插入",
  "dialog.markdown.description": "支持 Markdown 语法自动转换为思维导图。",
  "dialog.markdown.syntax": "Markdown 语法",
  "dialog.markdown.placeholder": "在此处编写 Markdown 文本定义…",
  "dialog.markdown.preview": "预览",
  "dialog.markdown.insert": "插入",
  "dialog.error.loadMermaid": "加载 Mermaid 库失败",
  // Extra tools menu items
  "extraTools.mermaidToDrawnix": "Mermaid 到 Drawnix",
  "extraTools.markdownToDrawnix": "Markdown 到 Drawnix",
  // Clean confirm dialog
  "cleanConfirm.title": "清除画布",
  "cleanConfirm.description": "这将会清除整个画布。你是否要继续?",
  "cleanConfirm.cancel": "取消",
  "cleanConfirm.ok": "确认",
  // Link popup items
  "popupLink.delLink": "移除连结",
  // Tool popup items
  "popupToolbar.fillColor": "填充颜色",
  "popupToolbar.fontColor": "字体颜色",
  "popupToolbar.link": "链接",
  "popupToolbar.stroke": "边框",
  // Text placeholders
  "textPlaceholders.link": "链接",
  "textPlaceholders.text": "文本",
  // Line tool
  "line.source": "起点",
  "line.target": "终点",
  "line.arrow": "箭头",
  "line.none": "无",
  // Stroke style
  "stroke.solid": "实线",
  "stroke.dashed": "虚线",
  "stroke.dotted": "点线",
  // Draw elements text
  "draw.lineText": "文本",
  "draw.geometryText": "文本",
  // Mind map elements text
  "mind.centralText": "中心主题",
  "mind.abstractNodeText": "摘要",
  //markdown example
  "markdown.example": `# 我开始了
  
  - 让我看看是谁搞出了这个 bug 🕵️ ♂️ 🔍
    - 😯 💣
      - 原来是我 👈 🎯 💘
  
  - 竟然不可以运行，为什么呢 🚫 ⚙️ ❓
    - 竟然可以运行了，为什么呢？🎢 ✨
      - 🤯 ⚡ ➡️ 🎉
  
  - 能运行起来的 🐞 🚀
    - 就不要去动它 🛑 ✋
      - 👾 💥 🏹 🎯
      
  ## 男孩还是女孩 👶 ❓ 🤷 ♂️ ♀️
  
  ### Hello world 👋 🌍 ✨ 💻
  
  #### 哇 是个程序员 🤯 ⌨️ 💡 👩 💻`,
  "tutorial.title": "Drawnix",
  "tutorial.description": "All-in-one 白板，包含思维导图、流程图、自由画笔等",
  "tutorial.dataDescription": "所有数据被存在你的浏览器本地",
  "tutorial.appToolbar": "导出，语言设置，...",
  "tutorial.creationToolbar": "选择一个工具开始你的创作",
  "tutorial.themeDescription": "在明亮和黑暗主题之间切换"
}, Zr = {
  // Toolbar items
  "toolbar.hand": "Hand — H",
  "toolbar.selection": "Selection — V",
  "toolbar.mind": "Mind — M",
  "toolbar.text": "Text — T",
  "toolbar.arrow": "Arrow — A",
  "toolbar.shape": "Shape",
  "toolbar.image": "Image — Cmd+U",
  "toolbar.extraTools": "Extra Tools",
  "toolbar.pen": "Pen — P",
  "toolbar.eraser": "Eraser — E",
  "toolbar.arrow.straight": "Straight Arrow Line",
  "toolbar.arrow.elbow": "Elbow Arrow Line",
  "toolbar.arrow.curve": "Curve Arrow Line",
  "toolbar.shape.rectangle": "Rectangle — R",
  "toolbar.shape.ellipse": "Ellipse — O",
  "toolbar.shape.triangle": "Triangle",
  "toolbar.shape.terminal": "Terminal",
  "toolbar.shape.diamond": "Diamond",
  "toolbar.shape.parallelogram": "Parallelogram",
  "toolbar.shape.roundRectangle": "Round Rectangle",
  // Zoom controls
  "zoom.in": "Zoom In — Cmd++",
  "zoom.out": "Zoom Out — Cmd+-",
  "zoom.fit": "Fit to Screen",
  "zoom.100": "Zoom to 100%",
  // Themes
  "theme.default": "Default",
  "theme.colorful": "Colorful",
  "theme.soft": "Soft",
  "theme.retro": "Retro",
  "theme.dark": "Dark",
  "theme.starry": "Starry",
  // Colors
  "color.none": "Topic Color",
  "color.unknown": "Other Color",
  "color.default": "Basic Black",
  "color.white": "White",
  "color.gray": "Grey",
  "color.deepBlue": "Deep Blue",
  "color.red": "Red",
  "color.green": "Green",
  "color.yellow": "Yellow",
  "color.purple": "Purple",
  "color.orange": "Orange",
  "color.pastelPink": "Paster Pink",
  "color.cyan": "Cyan",
  "color.brown": "Brown",
  "color.forestGreen": "Forest Green",
  "color.lightGray": "Light Grey",
  // General
  "general.undo": "Undo",
  "general.redo": "Redo",
  "general.menu": "App Menu",
  "general.duplicate": "Duplicate",
  "general.delete": "Delete",
  // Language
  "language.switcher": "Language",
  "language.chinese": "中文",
  "language.english": "English",
  "language.russian": "Русский",
  "language.arabic": "عربي",
  // Menu items
  "menu.open": "Open",
  "menu.saveFile": "Save File",
  "menu.exportImage": "Export Image",
  "menu.exportImage.png": "PNG",
  "menu.exportImage.jpg": "JPG",
  "menu.cleanBoard": "Clear Board",
  "menu.github": "GitHub",
  // Dialog translations
  "dialog.mermaid.title": "Mermaid to Drawnix",
  "dialog.mermaid.description": "Currently supports",
  "dialog.mermaid.flowchart": "flowcharts",
  "dialog.mermaid.sequence": "sequence diagrams",
  "dialog.mermaid.class": "class diagrams",
  "dialog.mermaid.otherTypes": ", and other diagram types (rendered as images).",
  "dialog.mermaid.syntax": "Mermaid Syntax",
  "dialog.mermaid.placeholder": "Write your Mermaid chart definition here…",
  "dialog.mermaid.preview": "Preview",
  "dialog.mermaid.insert": "Insert",
  "dialog.markdown.description": "Supports automatic conversion of Markdown syntax to mind map.",
  "dialog.markdown.syntax": "Markdown Syntax",
  "dialog.markdown.placeholder": "Write your Markdown text definition here...",
  "dialog.markdown.preview": "Preview",
  "dialog.markdown.insert": "Insert",
  "dialog.error.loadMermaid": "Failed to load Mermaid library",
  // Extra tools menu items
  "extraTools.mermaidToDrawnix": "Mermaid to Drawnix",
  "extraTools.markdownToDrawnix": "Markdown to Drawnix",
  // Clean confirm dialog
  "cleanConfirm.title": "Clear Board",
  "cleanConfirm.description": "This will clear the entire board. Do you want to continue?",
  "cleanConfirm.cancel": "Cancel",
  "cleanConfirm.ok": "OK",
  // Link popup items
  "popupLink.delLink": "Delete Link",
  // Tool popup items
  "popupToolbar.fillColor": "Fill Color",
  "popupToolbar.fontColor": "Font Color",
  "popupToolbar.link": "Insert Link",
  "popupToolbar.stroke": "Stroke",
  // Text placeholders
  "textPlaceholders.link": "Link",
  "textPlaceholders.text": "Text",
  // Line tool
  "line.source": "Start",
  "line.target": "End",
  "line.arrow": "Arrow",
  "line.none": "None",
  // Stroke style
  "stroke.solid": "Solid",
  "stroke.dashed": "Dashed",
  "stroke.dotted": "Dotted",
  //markdown example
  "markdown.example": `# I have started

  - Let me see who made this bug 🕵️ ♂️ 🔍
    - 😯 💣
      - Turns out it was me 👈 🎯 💘

  - Unexpectedly, it cannot run; why is that 🚫 ⚙️ ❓
    - Unexpectedly, it can run now; why is that? 🎢 ✨
      - 🤯 ⚡ ➡️ 🎉

  - What can run 🐞 🚀
    - then do not touch it 🛑 ✋
      - 👾 💥 🏹 🎯
    
  ## Boy or girl 👶 ❓ 🤷 ♂️ ♀️

  ### Hello world 👋 🌍 ✨ 💻

  #### Wow, a programmer 🤯 ⌨️ 💡 👩 💻`,
  // Draw elements text
  "draw.lineText": "Text",
  "draw.geometryText": "Text",
  // Mind map elements text
  "mind.centralText": "Central Topic",
  "mind.abstractNodeText": "Summary",
  "tutorial.title": "Drawnix",
  "tutorial.description": "All-in-one whiteboard, including mind maps, flowcharts, free drawing, and more",
  "tutorial.dataDescription": "All data is stored locally in your browser",
  "tutorial.appToolbar": "Export, language settings, ...",
  "tutorial.creationToolbar": "Select a tool to start your creation",
  "tutorial.themeDescription": "Switch between light and dark themes"
}, Gr = {
  // Toolbar items
  "toolbar.hand": "Рука — H",
  "toolbar.selection": "Выделение — V",
  "toolbar.mind": "Mind-карта — M",
  "toolbar.text": "Текст — T",
  "toolbar.arrow": "Стрелка — A",
  "toolbar.shape": "Фигуры",
  "toolbar.image": "Изображение — Cmd+U",
  "toolbar.extraTools": "Дополнительно",
  "toolbar.pen": "Карандаш — P",
  "toolbar.eraser": "Ластик — E",
  "toolbar.arrow.straight": "Прямая стрелка",
  "toolbar.arrow.elbow": "Ломаная стрелка",
  "toolbar.arrow.curve": "Кривая стрелка",
  "toolbar.shape.rectangle": "Прямоугольник — R",
  "toolbar.shape.ellipse": "Эллипс — O",
  "toolbar.shape.triangle": "Треугольник",
  "toolbar.shape.terminal": "Останов",
  "toolbar.shape.diamond": "Ромб",
  "toolbar.shape.parallelogram": "Параллелограмм",
  "toolbar.shape.roundRectangle": "Скруглённый прямоугольник",
  // Zoom controls
  "zoom.in": "Увеличить — Cmd++",
  "zoom.out": "Уменьшить — Cmd+-",
  "zoom.fit": "По размеру экрана",
  "zoom.100": "Сбросить к 100%",
  // Themes
  "theme.default": "Стандартная",
  "theme.colorful": "Красочная",
  "theme.soft": "Мягкая",
  "theme.retro": "Старинная",
  "theme.dark": "Тёмная",
  "theme.starry": "Звёздная",
  // Colors
  "color.none": "Автоматически",
  "color.unknown": "Другой цвет",
  "color.default": "Чёрный",
  "color.white": "Белый",
  "color.gray": "Серый",
  "color.deepBlue": "Голубой",
  "color.red": "Красный",
  "color.green": "Зелёный",
  "color.yellow": "Жёлтый",
  "color.purple": "Фиолетовый",
  "color.orange": "Оранжевый",
  "color.pastelPink": "Розовый",
  "color.cyan": "Лиловый",
  "color.brown": "Коричневый",
  "color.forestGreen": "Сосновный",
  "color.lightGray": "Светло-серый",
  // General
  "general.undo": "Отменить",
  "general.redo": "Вернуть",
  "general.menu": "Меню приложения",
  "general.duplicate": "Дублировать",
  "general.delete": "Удалить",
  // Language
  "language.switcher": "Language",
  "language.chinese": "中文",
  "language.english": "English",
  "language.russian": "Русский",
  "language.arabic": "عربي",
  // Menu items
  "menu.open": "Открыть",
  "menu.saveFile": "Сохранить",
  "menu.exportImage": "Экспортировать",
  "menu.exportImage.png": "PNG",
  "menu.exportImage.jpg": "JPG",
  "menu.cleanBoard": "Очистить доску",
  "menu.github": "GitHub",
  // Dialog translations
  "dialog.mermaid.title": "Mermaid в Drawnix",
  "dialog.mermaid.description": "Поддерживаются",
  "dialog.mermaid.flowchart": "блок-схемы",
  "dialog.mermaid.sequence": "диаграммы последовательностей",
  "dialog.mermaid.class": "диаграммы классов",
  "dialog.mermaid.otherTypes": " и другие диаграммы (преобразуются в изображения).",
  "dialog.mermaid.syntax": "Синтаксис Mermaid",
  "dialog.mermaid.placeholder": "Введите сюда описание вашей Mermaid-диаграммы…",
  "dialog.mermaid.preview": "Предпросмотр",
  "dialog.mermaid.insert": "Вставить",
  "dialog.markdown.description": "Поддерживается автоматическое преобразование синтаксиса Markdown в mind-карты.",
  "dialog.markdown.syntax": "Синтаксис Markdown",
  "dialog.markdown.placeholder": "Введите сюда описание вашего текста Markdown…",
  "dialog.markdown.preview": "Предпросмотр",
  "dialog.markdown.insert": "Вставить",
  "dialog.error.loadMermaid": "Не удалось загрузить библотеку Mermaid",
  // Extra tools menu items
  "extraTools.mermaidToDrawnix": "Mermaid в Drawnix",
  "extraTools.markdownToDrawnix": "Markdown в Drawnix",
  // Clean confirm dialog
  "cleanConfirm.title": "Очистить доску",
  "cleanConfirm.description": "Это удалит всё содержимое доски. Вы хотите продолжить?",
  "cleanConfirm.cancel": "Отмена",
  "cleanConfirm.ok": "ОК",
  // Link popup items
  "popupLink.delLink": "Удалить ссылку",
  // Tool popup items
  "popupToolbar.fillColor": "Цвет заливки",
  "popupToolbar.fontColor": "Цвет текста",
  "popupToolbar.link": "Вставить ссылку",
  "popupToolbar.stroke": "Контур",
  // Text placeholders
  "textPlaceholders.link": "Ссылка",
  "textPlaceholders.text": "Текст",
  // Line tool
  "line.source": "Начало",
  "line.target": "Конец",
  "line.arrow": "Стрелка",
  "line.none": "Нет",
  // Stroke style
  "stroke.solid": "Сплошной",
  "stroke.dashed": "Штриховой",
  "stroke.dotted": "Пунктирный",
  //markdown example
  "markdown.example": `# I have started

  - Let me see who made this bug 🕵️ ♂️ 🔍
    - 😯 💣
      - Turns out it was me 👈 🎯 💘

  - Unexpectedly, it cannot run; why is that 🚫 ⚙️ ❓
    - Unexpectedly, it can run now; why is that? 🎢 ✨
      - 🤯 ⚡ ➡️ 🎉

  - What can run 🐞 🚀
    - then do not touch it 🛑 ✋
      - 👾 💥 🏹 🎯
    
  ## Boy or girl 👶 ❓ 🤷 ♂️ ♀️

  ### Hello world 👋 🌍 ✨ 💻

  #### Wow, a programmer 🤯 ⌨️ 💡 👩 💻`,
  // Draw elements text
  "draw.lineText": "Текст",
  "draw.geometryText": "Текст",
  // Mind map elements text
  "mind.centralText": "Центральная тема",
  "mind.abstractNodeText": "Резюме"
}, jr = {
  // Toolbar items
  "toolbar.hand": "اليد — H",
  "toolbar.selection": "التحديد — V",
  "toolbar.mind": "خريطة ذهنية — M",
  "toolbar.eraser": "ممحاة — E",
  "toolbar.text": "نص — T",
  "toolbar.pen": "قلم — P",
  "toolbar.arrow": "سهم — A",
  "toolbar.shape": "أشكال",
  "toolbar.image": "صورة — Cmd+U",
  "toolbar.extraTools": "أدوات إضافية",
  "toolbar.arrow.straight": "سهم مستقيم",
  "toolbar.arrow.elbow": "سهم بزوايا",
  "toolbar.arrow.curve": "سهم منحني",
  "toolbar.shape.rectangle": "مستطيل — R",
  "toolbar.shape.ellipse": "بيضاوي — O",
  "toolbar.shape.triangle": "مثلث",
  "toolbar.shape.terminal": "نهائي",
  "toolbar.shape.diamond": "معين",
  "toolbar.shape.parallelogram": "متوازي أضلاع",
  "toolbar.shape.roundRectangle": "مستطيل دائري الحواف",
  // Zoom controls
  "zoom.in": "تكبير — Cmd++",
  "zoom.out": "تصغير — Cmd+-",
  "zoom.fit": "ملاءمة الشاشة",
  "zoom.100": "تكبير إلى 100%",
  // Themes
  "theme.default": "افتراضي",
  "theme.colorful": "ملون",
  "theme.soft": "ناعم",
  "theme.retro": "كلاسيكي",
  "theme.dark": "داكن",
  "theme.starry": "ليلي",
  // Colors
  "color.none": "لون الموضوع",
  "color.unknown": "لون آخر",
  "color.default": "أسود أساسي",
  "color.white": "أبيض",
  "color.gray": "رمادي",
  "color.deepBlue": "أزرق غامق",
  "color.red": "أحمر",
  "color.green": "أخضر",
  "color.yellow": "أصفر",
  "color.purple": "بنفسجي",
  "color.orange": "برتقالي",
  "color.pastelPink": "وردي فاتح",
  "color.cyan": "سماوي",
  "color.brown": "بني",
  "color.forestGreen": "أخضر غامق (غابة)",
  "color.lightGray": "رمادي فاتح",
  // General
  "general.undo": "تراجع",
  "general.redo": "إعادة",
  "general.menu": "قائمة التطبيق",
  "general.duplicate": "تكرار",
  "general.delete": "حذف",
  // Language
  "language.switcher": "اللغة",
  "language.chinese": "中文",
  "language.english": "English",
  "language.russian": "Русский",
  "language.arabic": "عربي",
  // Menu items
  "menu.open": "فتح",
  "menu.saveFile": "حفظ الملف",
  "menu.exportImage": "تصدير صورة",
  "menu.exportImage.png": "PNG",
  "menu.exportImage.jpg": "JPG",
  "menu.cleanBoard": "مسح اللوحة",
  "menu.github": "غيت هب",
  // Dialog translations
  "dialog.mermaid.title": "من Mermaid إلى Drawnix",
  "dialog.mermaid.description": "يدعم حاليًا",
  "dialog.mermaid.flowchart": "المخططات الانسيابية",
  "dialog.mermaid.sequence": "مخططات التسلسل",
  "dialog.mermaid.class": "مخططات الفئات",
  "dialog.mermaid.otherTypes": "، وأنواع أخرى من المخططات (تُعرض كصور).",
  "dialog.mermaid.syntax": "صيغة Mermaid",
  "dialog.mermaid.placeholder": "اكتب تعريف المخطط هنا...",
  "dialog.mermaid.preview": "معاينة",
  "dialog.mermaid.insert": "إدراج",
  "dialog.markdown.description": "يدعم التحويل التلقائي من Markdown إلى خريطة ذهنية.",
  "dialog.markdown.syntax": "صيغة Markdown",
  "dialog.markdown.placeholder": "اكتب نص Markdown هنا...",
  "dialog.markdown.preview": "معاينة",
  "dialog.markdown.insert": "إدراج",
  "dialog.error.loadMermaid": "فشل في تحميل مكتبة Mermaid",
  // Extra tools menu items
  "extraTools.mermaidToDrawnix": "من Mermaid إلى Drawnix",
  "extraTools.markdownToDrawnix": "من Markdown إلى Drawnix",
  // Clean confirm dialog
  "cleanConfirm.title": "مسح اللوحة",
  "cleanConfirm.description": "سيؤدي هذا إلى مسح اللوحة بالكامل. هل تريد المتابعة؟",
  "cleanConfirm.cancel": "إلغاء",
  "cleanConfirm.ok": "موافق",
  // Link popup items
  "popupLink.delLink": "حذف الرابط",
  // Tool popup items
  "popupToolbar.fillColor": "لون التعبئة",
  "popupToolbar.fontColor": "لون الخط",
  "popupToolbar.link": "إدراج رابط",
  "popupToolbar.stroke": "الحد",
  // Text placeholders
  "textPlaceholders.link": "رابط",
  "textPlaceholders.text": "نص",
  // Line tool
  "line.source": "بداية",
  "line.target": "نهاية",
  "line.arrow": "سهم",
  "line.none": "لا شيء",
  // Stroke style
  "stroke.solid": "صلب",
  "stroke.dashed": "متقطع",
  "stroke.dotted": "منقط",
  //markdown example
  //   "markdown.example": "# لقد بدأت\n\n- دعني أرى من تسبب بهذا الخطأ 🕵️ ♂️ 🔍\n  - 😯 💣\n    - اتضح أنه أنا 👈 🎯 💘\n\n- بشكل غير متوقع، لا يعمل؛ لماذا 🚫 ⚙️ ❓\n  - بشكل غير متوقع، أصبح يعمل الآن؛ لماذا؟ 🎢 ✨\n    - 🤯 ⚡ ➡️ 🎉\n\n- ما الذي يمكن تشغيله 🐞 🚀\n  - إذًا لا تلمسه 🛑 ✋\n    - 👾 💥 🏹 🎯\n\n## ولد أم بنت 👶 ❓ 🤷 ♂️ ♀️\n\n### مرحبًا بالعالم 👋 🌍 ✨ 💻\n\n#### واو، مبرمج 🤯 ⌨️ 💡 👩 💻",
  "markdown.example": `# I have started

  - دعني أرى من تسبب بهذا الخطأ  🕵️ ♂️ 🔍
    - 😯 💣
      - اتضح أنه أنا 👈 🎯 💘

  - بشكل غير متوقع، لا يعمل؛ لماذا  🚫 ⚙️ ❓
    - بشكل غير متوقع، أصبح يعمل الآن؛ لماذا؟ 🎢 ✨
      - 🤯 ⚡ ➡️ 🎉

  - ما الذي يمكن تشغيله 🐞 🚀
    - إذًا لا تلمسه 🛑 ✋
      - 👾 💥 🏹 🎯
    
  ## ولد أم بنت  👶 ❓ 🤷 ♂️ ♀️

  ### Hello world 👋 🌍 ✨ 💻

  #### Wow, a programmer 🤯 ⌨️ 💡 👩 💻`,
  // Draw elements text
  "draw.lineText": "نص",
  "draw.geometryText": "نص",
  // Mind map elements text
  "mind.centralText": "الموضوع المركزي",
  "mind.abstractNodeText": "ملخص"
}, yn = {
  zh: Wr,
  en: Zr,
  ru: Gr,
  ar: jr
}, vn = jt(void 0), $r = ({
  children: e,
  defaultLanguage: t = "zh"
}) => {
  const [n, r] = M(() => localStorage.getItem("language") || t), i = (s) => {
    localStorage.setItem("language", s), r(s);
  }, a = (s) => yn[n][s] || s, l = Do(
    () => ({
      language: n,
      setLanguage: i,
      t: a
    }),
    [n]
  );
  return /* @__PURE__ */ o(vn.Provider, { value: l, children: e });
}, D = () => {
  const e = Le(vn);
  if (!e)
    throw new Error("useI18n must be used within I18nProvider");
  return e;
}, Vr = () => ({
  t: (t) => {
    const n = localStorage.getItem("language") || "zh";
    return yn[n][t] || t;
  },
  language: localStorage.getItem("language") || "zh"
}), Cn = (e) => {
  const t = e;
  t.renderImage = (r, i) => {
    const a = ln(r);
    a.render(/* @__PURE__ */ o(xt, { ...i }));
    let l = { ...i };
    return {
      destroy: () => {
        setTimeout(() => {
          a.unmount();
        }, 0);
      },
      update: (c) => {
        l = { ...l, ...c }, a.render(/* @__PURE__ */ o(xt, { ...l }));
      }
    };
  };
  const { t: n } = Vr();
  return t.getI18nValue = (r) => r === wt.lineText ? n("draw.lineText") : r === wt.geometryText ? n("draw.geometryText") : r === Ct.mindCentralText ? n("mind.centralText") : r === Ct.abstractNodeText ? n("mind.abstractNodeText") : null, Kr(t);
}, Z = de.forwardRef(
  ({ children: e, padding: t, className: n, style: r, ...i }, a) => /* @__PURE__ */ o(
    "div",
    {
      className: P("island", n),
      style: { "--padding": t, ...r },
      ref: a,
      ...i,
      children: e
    }
  )
), Yr = $t(
  ({ children: e, gap: t, align: n, justifyContent: r, className: i, style: a }, l) => /* @__PURE__ */ o(
    "div",
    {
      className: P("stack stack_horizontal", i),
      style: {
        "--gap": t,
        alignItems: n,
        justifyContent: r,
        ...a
      },
      ref: l,
      children: e
    }
  )
), Xr = $t(
  ({ children: e, gap: t, align: n, justifyContent: r, className: i, style: a }, l) => /* @__PURE__ */ o(
    "div",
    {
      className: P("stack stack_vertical", i),
      style: {
        "--gap": t,
        justifyItems: n,
        justifyContent: r,
        ...a
      },
      ref: l,
      children: e
    }
  )
), z = {
  Row: Yr,
  Col: Xr
};
class qr extends DOMException {
  constructor(t = "Request Aborted") {
    super(t, "AbortError");
  }
}
const Jr = (e) => !!e && typeof e == "object" && "then" in e && "catch" in e && "finally" in e, Qr = (e, t, { checkForDefaultPrevented: n = !0 } = {}) => function(i) {
  if (e == null || e(i), !n || !(i != null && i.defaultPrevented))
    return t == null ? void 0 : t(i);
}, ei = (e) => {
  const t = e.split(","), n = t[0].match(/:(.*?);/)[1], r = atob(t[1]);
  let i = r.length;
  const a = new Uint8Array(i);
  for (; i--; )
    a[i] = r.charCodeAt(i);
  return new Blob([a], {
    type: n
  });
}, ti = (e, t = {}) => ho(e, {
  fillStyle: "transparent",
  inlineStyleClassNames: ".extend,.emojis,.text",
  padding: 20,
  ratio: 4,
  ...t
});
function ni(e, t) {
  const n = document.createElement("a"), r = window.URL.createObjectURL(e);
  n.href = r, n.download = t, document.body.append(n), n.click(), window.URL.revokeObjectURL(r), n.remove();
}
const at = (e, t) => {
  const n = [];
  for (let r = 0; r < e.length; r += t)
    n.push(e.slice(r, r + t));
  return n;
}, xe = (e) => (e = e.replace(/\bAlt\b/i, "Alt").replace(/\bShift\b/i, "Shift").replace(/\b(Enter|Return)\b/i, "Enter"), Ut || mo ? e.replace(/\bCtrlOrCmd\b/gi, "Cmd").replace(/\bAlt\b/i, "Option") : e.replace(/\bCtrlOrCmd\b/gi, "Ctrl")), T = de.forwardRef((e, t) => {
  const { id: n } = { id: "drawnix" }, r = de.useRef(null);
  de.useImperativeHandle(t, () => r.current);
  const i = `tool-icon_size_${e.size || "medium"}`, [a, l] = M(!1), s = X(!0), c = async (m) => {
    var d;
    const g = "onClick" in e && ((d = e.onClick) == null ? void 0 : d.call(e, m));
    if (Jr(g))
      try {
        l(!0), await g;
      } catch (h) {
        if (h instanceof qr)
          console.warn(h);
        else
          throw h;
      } finally {
        s.current && l(!1);
      }
  };
  U(() => (s.current = !0, () => {
    s.current = !1;
  }), []);
  const u = X(null);
  if (e.type === "button" || e.type === "icon" || e.type === "submit") {
    const m = e.type === "icon" ? "button" : e.type;
    return /* @__PURE__ */ w(
      "button",
      {
        className: P(
          "tool-icon_type_button",
          i,
          e.className,
          e.visible && !e.hidden ? "tool-icon_type_button--show" : "tool-icon_type_button--hide",
          {
            "tool-icon": !e.hidden,
            "tool-icon--selected": e.selected
          }
        ),
        style: e.style,
        "data-testid": e["data-testid"],
        hidden: e.hidden,
        title: e.title,
        "aria-label": e["aria-label"],
        type: m,
        onClick: c,
        onPointerDown: (g) => {
          var d;
          (d = e.onPointerDown) == null || d.call(e, {
            pointerType: g.pointerType || null,
            event: g
          });
        },
        onPointerUp: (g) => {
          var d;
          (d = e.onPointerUp) == null || d.call(e, { pointerType: g.pointerType || null });
        },
        ref: r,
        disabled: a || !!e.disabled,
        children: [
          (e.icon || e.label) && /* @__PURE__ */ w(
            "div",
            {
              className: "tool-icon__icon",
              "aria-hidden": "true",
              "aria-disabled": !!e.disabled,
              children: [
                e.icon || e.label,
                e.keyBindingLabel && /* @__PURE__ */ o("span", { className: "tool-icon__keybinding", children: e.keyBindingLabel })
              ]
            }
          ),
          e.showAriaLabel && /* @__PURE__ */ o("div", { className: "tool-icon__label", children: e["aria-label"] }),
          e.children && /* @__PURE__ */ o("div", { className: "tool-icon__icon", children: e.children })
        ]
      }
    );
  }
  return /* @__PURE__ */ w(
    "label",
    {
      className: P("tool-icon", e.className),
      title: e.title,
      onPointerDown: (m) => {
        var g;
        u.current = m.pointerType || null, (g = e.onPointerDown) == null || g.call(e, {
          pointerType: m.pointerType || null,
          event: m
        });
      },
      onPointerUp: (m) => {
        var g;
        (g = e.onPointerUp) == null || g.call(e, { pointerType: m.pointerType || null }), requestAnimationFrame(() => {
          u.current = null;
        });
      },
      children: [
        /* @__PURE__ */ o(
          "input",
          {
            className: `tool-icon_type_radio ${i}`,
            type: "radio",
            name: e.name,
            "aria-label": e["aria-label"],
            "aria-keyshortcuts": e["aria-keyshortcuts"],
            "data-testid": e["data-testid"],
            id: `${n}-${e.id}`,
            onChange: () => {
              var m;
              (m = e.onChange) == null || m.call(e, { pointerType: u.current });
            },
            checked: e.checked,
            ref: r
          }
        ),
        /* @__PURE__ */ w("div", { className: "tool-icon__icon", children: [
          e.icon,
          e.keyBindingLabel && /* @__PURE__ */ o("span", { className: "tool-icon__keybinding", children: e.keyBindingLabel })
        ] })
      ]
    }
  );
});
T.displayName = "ToolButton";
const L = (e) => e, oi = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", version: "1.1", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "Hand", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M8.44583468,0.500225887 C9.07406934,0.510185679 9.54739531,0.839591366 9.86192311,1.34305279 C9.89696656,1.39914649 9.92878401,1.45492964 9.9576026,1.50991157 L9.9576026,1.50991157 L10.0210033,1.64201027 L10.061978,1.62350755 C10.1972891,1.56834247 10.3444107,1.53218464 10.5027907,1.51755353 L10.5027907,1.51755353 L10.6649031,1.51019133 C11.4883708,1.51019133 12.0208782,1.99343346 12.3023042,2.66393278 C12.3903714,2.87392911 12.4344191,3.10047818 12.4339446,3.3257952 L12.4339446,3.3257952 L12.4360033,3.80501027 L12.5160535,3.78341501 C12.6124478,3.76124046 12.7138812,3.74739854 12.820201,3.74250274 L12.820201,3.74250274 L12.9833264,3.74194533 C13.6121166,3.7657478 14.0645887,4.0801724 14.3087062,4.56112689 C14.4521117,4.8436609 14.4987984,5.11349437 14.4999262,5.33449618 L14.4999262,5.33449618 L14.3922653,12.049414 C14.3784752,12.909177 14.0717787,13.7360948 13.5212406,14.3825228 C13.4055676,14.5183496 13.2843697,14.643961 13.1582361,14.7596335 C12.4634771,15.3967716 11.755103,15.6538706 11.1897396,15.7000055 L11.1897396,15.7000055 L7.4723083,15.6798158 C7.14276373,15.634268 6.81580098,15.5154267 6.49455235,15.3472501 C6.25643701,15.2225944 6.06881706,15.0975452 5.88705731,14.9494308 L5.88705731,14.9494308 L2.55198782,11.500873 C2.39559475,11.3769079 2.17626793,11.1748532 1.9548636,10.9139403 C1.57867502,10.4706225 1.33501976,10.0139923 1.30330257,9.52833025 C1.28093191,9.18578476 1.37200912,8.85641102 1.5826788,8.56872564 C1.82538833,8.23725279 2.12881965,8.02107162 2.47470569,7.92957033 C2.95807982,7.80169771 3.42705723,7.92468989 3.86509644,8.18731167 C4.04431391,8.29475961 4.1816109,8.40304483 4.26225571,8.47866867 L4.26225571,8.47866867 L4.61400328,8.79701027 L4.57247249,3.59275349 L4.57628524,3.46204923 C4.5897691,3.23444442 4.64087578,2.95701848 4.75937106,2.66961597 C5.01017272,2.06131302 5.49670227,1.64692543 6.21363856,1.60818786 C6.44223508,1.59583681 6.65042099,1.62176802 6.83696985,1.68057551 L6.83696985,1.68057551 L6.86400328,1.69001027 C6.88501862,1.63593052 6.90764242,1.58175442 6.9331867,1.52672633 L6.9331867,1.52672633 L7.01883595,1.35955614 C7.31549194,0.832047939 7.79476072,0.48993549 8.44583468,0.500225887 Z M8.42684173,1.70001476 C8.26825412,1.69756905 8.16339456,1.77242008 8.06478367,1.94776814 C8.03967773,1.99241107 8.01831703,2.03811495 8.00083464,2.07855067 L8.00083464,2.07855067 L7.94879157,2.2035905 L7.94354455,2.20731401 L7.943,3.161 L7.97170661,3.16123746 L7.97170661,7.60991883 L6.77170661,7.60991883 L6.771,3.338 L6.74362358,3.33880359 C6.74284189,3.29064626 6.73014163,3.20282206 6.7002616,3.11094408 L6.66446012,3.01903385 C6.58982025,2.85766739 6.49843292,2.79455071 6.27838133,2.80644008 C6.07001018,2.81769881 5.95642108,2.91444507 5.86877664,3.12702089 C5.79792279,3.29887224 5.77228127,3.48655908 5.77246879,3.58977183 L5.77246879,3.58977183 L5.83613619,11.5252021 L3.41863956,9.33477657 L3.31637296,9.25979571 L3.24805011,9.21651224 C3.06096922,9.10434987 2.89279975,9.06024641 2.78159879,9.0896637 C2.71007735,9.10858411 2.63607367,9.1613084 2.55086305,9.27768211 C2.51020424,9.33320478 2.49638061,9.38319687 2.50075171,9.4501283 C2.51206889,9.62341997 2.64503022,9.87260054 2.86983366,10.1375191 C3.03268834,10.3294345 3.19762053,10.4813781 3.35554956,10.6131022 L3.35554956,10.6131022 L6.68454317,14.0569073 C6.71106575,14.0773808 6.74806086,14.1037158 6.79369091,14.1335929 L6.79369091,14.1335929 L6.95464838,14.2315311 L7.05111031,14.2841211 C7.25978123,14.3933622 7.46253523,14.4670573 7.55685495,14.4854708 L7.55685495,14.4854708 L11.1407985,14.5022108 C11.1503576,14.5013899 11.1627905,14.4997539 11.1779002,14.4971772 L11.1779002,14.4971772 L11.2991076,14.4694224 C11.3491682,14.4557375 11.4083624,14.437284 11.4751158,14.4130563 C11.769383,14.3062543 12.066676,14.1324596 12.3471758,13.8752234 C12.4371203,13.7927386 12.5240597,13.7026333 12.607654,13.6044743 C12.9760464,13.1719172 13.183059,12.6137678 13.1924195,12.030173 L13.1924195,12.030173 L13.3000132,5.32832551 C13.2997939,5.29016685 13.2826117,5.19085946 13.2386527,5.10425262 C13.1843838,4.99733326 13.1129774,4.94771265 12.9379578,4.94108739 C12.6814739,4.93138871 12.534132,5.11189595 12.4756792,5.39480062 L12.4768718,7.52734922 L11.2768718,7.52734922 L11.276,5.688 L11.2462883,5.6883208 L11.2339541,3.32771285 C11.2341,3.2560396 11.2209054,3.18817621 11.1957482,3.12818892 C11.0820579,2.85732094 10.9199288,2.71019133 10.6649031,2.71019133 C10.456829,2.71019133 10.3197487,2.87378067 10.2524297,3.11264939 L10.2530225,7.512783 L9.05302254,7.512783 L9.053,3.288 L9.01554331,3.28724203 L8.98800328,2.29901027 L8.9629175,2.22263368 C8.94515567,2.17417174 8.92167756,2.11937748 8.8924232,2.06330056 L8.8924232,2.06330056 L8.84420197,1.9788544 C8.72758855,1.79219249 8.59915015,1.70280728 8.42684173,1.70001476 Z" }) }) })
), ri = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", version: "1.1", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "selection", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M1.38232686,2.38218266 L5.4143451,14.2246629 L5.45540179,14.3136477 C5.6738376,14.7029541 6.25143564,14.7273637 6.49230627,14.3232393 L8.11486037,11.5990854 L10.8833927,14.4351257 C11.1162256,14.673686 11.4988798,14.6767204 11.7354668,14.4418826 L14.1933351,12.0021862 L14.263123,11.9192708 C14.4260847,11.6858139 14.4039042,11.3621027 14.1959502,11.1531274 L11.3598604,8.30408543 L14.0003903,6.44278167 C14.4042341,6.15799031 14.3099422,5.5344405 13.8399491,5.38178897 L2.13023795,1.60291226 C1.65322163,1.44797961 1.20794286,1.91192855 1.38232686,2.38218266 Z M2.93689198,3.12556703 L12.3288604,6.15308543 L10.0883903,7.73315528 L10.0121747,7.79676991 C9.78025886,8.02517222 9.77056424,8.40723513 10.0088753,8.64671667 L12.9218604,11.5730854 L11.3198604,13.1630854 L8.42938714,10.2026992 L8.35682877,10.1391916 C8.07802132,9.93187508 7.66955488,10.0042813 7.48460396,10.3145856 L6.10286037,12.6310854 L2.93689198,3.12556703 Z" }) }) })
), ii = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", version: "1.1", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "Mind", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M14.5,1.5 C15.3284271,1.5 16,2.17157288 16,3 L16,4.5 C16,5.32842712 15.3284271,6 14.5,6 L10.5,6 C9.70541385,6 9.05512881,5.38217354 9.00332687,4.60070262 L7.75,4.6 C6.70187486,4.6 5.75693372,5.0417832 5.09122946,5.7492967 L5.5,5.75 C6.32842712,5.75 7,6.42157288 7,7.25 L7,8.75 C7,9.57842712 6.32842712,10.25 5.5,10.25 L4.69703093,10.2512226 C5.3493111,11.2442937 6.47308134,11.9 7.75,11.9 L9.004,11.9 L9.00686658,11.85554 C9.07955132,11.0948881 9.72030388,10.5 10.5,10.5 L14.5,10.5 C15.3284271,10.5 16,11.1715729 16,12 L16,13.5 C16,14.3284271 15.3284271,15 14.5,15 L10.5,15 C9.67157288,15 9,14.3284271 9,13.5 L9,13.1 L7.75,13.1 C5.78479628,13.1 4.09258608,11.9311758 3.33061658,10.2507745 L1.5,10.25 C0.671572875,10.25 0,9.57842712 0,8.75 L0,7.25 C0,6.42157288 0.671572875,5.75 1.5,5.75 L3.5932906,5.74973863 C4.44206161,4.34167555 5.98606075,3.4 7.75,3.4 L9,3.4 L9,3 C9,2.17157288 9.67157288,1.5 10.5,1.5 L14.5,1.5 Z M14.5,11.7 L10.5,11.7 C10.3343146,11.7 10.2,11.8343146 10.2,12 L10.2,13.5 C10.2,13.6656854 10.3343146,13.8 10.5,13.8 L14.5,13.8 C14.6656854,13.8 14.8,13.6656854 14.8,13.5 L14.8,12 C14.8,11.8343146 14.6656854,11.7 14.5,11.7 Z M5.5,6.95 L1.5,6.95 C1.33431458,6.95 1.2,7.08431458 1.2,7.25 L1.2,8.75 C1.2,8.91568542 1.33431458,9.05 1.5,9.05 L5.5,9.05 C5.66568542,9.05 5.8,8.91568542 5.8,8.75 L5.8,7.25 C5.8,7.08431458 5.66568542,6.95 5.5,6.95 Z M14.5,2.7 L10.5,2.7 C10.3343146,2.7 10.2,2.83431458 10.2,3 L10.2,4.5 C10.2,4.66568542 10.3343146,4.8 10.5,4.8 L14.5,4.8 C14.6656854,4.8 14.8,4.66568542 14.8,4.5 L14.8,3 C14.8,2.83431458 14.6656854,2.7 14.5,2.7 Z" }) }) })
), ai = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", version: "1.1", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "geometry", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M9.3,6.7 L1.7,6.7 L1.7,14.3 L9.3,14.3 L9.3,6.7 Z M10.5,9.8 C12.8748244,9.8 14.8,7.87482442 14.8,5.5 C14.8,3.12517558 12.8748244,1.2 10.5,1.2 C8.12517558,1.2 6.2,3.12517558 6.2,5.5 L9.5,5.5 C10.0522847,5.5 10.5,5.94771525 10.5,6.5 L10.5,9.8 Z M10.5,14.5 C10.5,15.0522847 10.0522847,15.5 9.5,15.5 L1.5,15.5 C0.94771525,15.5 0.5,15.0522847 0.5,14.5 L0.5,6.5 C0.5,5.94771525 0.94771525,5.5 1.5,5.5 L5,5.5 C5,2.46243388 7.46243388,0 10.5,0 C13.5375661,0 16,2.46243388 16,5.5 C16,8.53756612 13.5375661,11 10.5,11 L10.5,14.5 Z" }) }) })
), li = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", version: "1.1", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "font", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M4.75,14.5069828 C4.41862915,14.5069828 4.15,14.2383536 4.15,13.9069828 C4.15,13.5756119 4.41862915,13.3069828 4.75,13.3069828 L7.3993606,13.306 L7.3993606,2.7 L2.7113606,2.7 L2.7113606,4.10415313 C2.7113606,4.40238689 2.49377099,4.64979988 2.20868371,4.69630014 L2.1113606,4.70415313 C1.77998975,4.70415313 1.5113606,4.43552397 1.5113606,4.10415313 L1.5113606,2.1 C1.5113606,1.76862915 1.77998975,1.5 2.1113606,1.5 L13.8810378,1.5 C14.2124087,1.5 14.4810378,1.76862915 14.4810378,2.1 L14.4810378,4.10415313 C14.4810378,4.43552397 14.2124087,4.70415313 13.8810378,4.70415313 C13.549667,4.70415313 13.2810378,4.43552397 13.2810378,4.10415313 L13.2810378,2.7 L8.5993606,2.7 L8.5993606,13.306 L11.25,13.3069828 C11.5813708,13.3069828 11.85,13.5756119 11.85,13.9069828 C11.85,14.2383536 11.5813708,14.5069828 11.25,14.5069828 L4.75,14.5069828 Z" }) }) })
), si = L(
  /* @__PURE__ */ w(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      children: [
        /* @__PURE__ */ o("path", { stroke: "none", d: "M0 0h24v24H0z" }),
        /* @__PURE__ */ o("path", { d: "M19 20h-10.5l-4.21 -4.3a1 1 0 0 1 0 -1.41l10 -10a1 1 0 0 1 1.41 0l5 5a1 1 0 0 1 0 1.41l-9.2 9.3" }),
        /* @__PURE__ */ o("path", { d: "M18 13.3l-6.3 -6.3" })
      ]
    }
  )
), ci = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { id: "straight-line", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o(
    "path",
    {
      d: "M8.55595221,-1.5261864 C8.88741773,-1.5261864 9.15621426,-1.25765205 9.15653772,-0.926186684 L9.16739175,10.3828136 L10.9946787,10.3836977 C11.2708211,10.3836977 11.4946787,10.6075553 11.4946787,10.8836977 C11.4946787,10.9607525 11.4768694,11.0367648 11.4426413,11.1058002 L8.8378495,16.3594519 C8.7642512,16.5078936 8.58425218,16.5685662 8.43581043,16.4949679 C8.37895485,16.4667786 8.33250284,16.4212859 8.30313336,16.3650308 L5.56226325,11.1150985 C5.43446412,10.8703088 5.52930372,10.5682659 5.77409341,10.4404667 C5.84552557,10.4031736 5.92491301,10.3836977 6.0054942,10.3836977 L7.96739175,10.3828136 L7.95653772,-0.926186684 C7.95621467,-1.25723416 8.22431979,-1.52586306 8.55536727,-1.52618611 Z",
      id: "",
      transform: "translate(8.500035, 7.500035) rotate(-135.000000) translate(-8.500035, -7.500035) "
    }
  ) }) })
), di = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", children: /* @__PURE__ */ o(
    "path",
    {
      d: "M3 3h18v18H3z",
      stroke: "currentColor",
      strokeWidth: "2",
      fill: "none"
    }
  ) })
), ui = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", children: /* @__PURE__ */ o("g", { id: "terminal", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M11,3 C13.7614237,3 16,5.23857625 16,8 C16,10.7614237 13.7614237,13 11,13 L5,13 C2.23857625,13 0,10.7614237 0,8 C0,5.23857625 2.23857625,3 5,3 L11,3 Z M11,4.2 L5,4.2 C2.90131795,4.2 1.2,5.90131795 1.2,8 C1.2,10.0330982 2.79664702,11.6932796 4.8044525,11.7950555 L5,11.8 L11,11.8 C13.098682,11.8 14.8,10.098682 14.8,8 C14.8,5.96690176 13.203353,4.30672042 11.1955475,4.20494454 L11,4.2 Z" }) }) })
), hi = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { id: "ellipse", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M8,1 C11.8659932,1 15,4.13400675 15,8 C15,11.8659932 11.8659932,15 8,15 C4.13400675,15 1,11.8659932 1,8 C1,4.13400675 4.13400675,1 8,1 Z M8,2.2 C4.79674845,2.2 2.2,4.79674845 2.2,8 C2.2,11.2032515 4.79674845,13.8 8,13.8 C11.2032515,13.8 13.8,11.2032515 13.8,8 C13.8,4.79674845 11.2032515,2.2 8,2.2 Z" }) }) })
), mi = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { id: "triangle", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M8.23125547,1.21366135 C8.3114266,1.25857939 8.37766784,1.32472334 8.42270367,1.40482837 L15.6471754,14.2549655 C15.7825042,14.4956743 15.6970768,14.800513 15.456368,14.9358418 C15.3815505,14.977905 15.2971646,15 15.2113335,15 L0.787227066,15 C0.511084691,15 0.287227066,14.7761424 0.287227066,14.5 C0.287227066,14.414418 0.309194147,14.3302684 0.351025556,14.2556064 L7.55066033,1.40546924 C7.6856352,1.1645618 7.99034802,1.07868648 8.23125547,1.21366135 Z M7.98695902,3.07926294 L1.98095902,13.7992629 L14.014959,13.7992629 L7.98695902,3.07926294 Z" }) }) })
), gi = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o(
    "path",
    {
      d: "M13.7636471,2.6449804 C13.7716713,2.69552516 13.7718878,2.74700226 13.7642892,2.79761274 L12.3875778,11.9671885 C12.3550099,12.1841069 12.184864,12.3544698 11.9679874,12.3873141 L2.78433018,13.7781116 C2.511301,13.8194599 2.25644773,13.6316454 2.21509947,13.3586162 C2.20737253,13.307594 2.20759072,13.2556831 2.21574631,13.2047277 L3.67471119,4.08923146 C3.70888725,3.87570215 3.87646006,3.70834166 4.09003253,3.67443635 L13.1914362,2.22955927 C13.4641633,2.18626298 13.7203508,2.37225335 13.7636471,2.6449804 Z M12.4355704,3.5645263 L4.77957044,4.7795263 L3.55157044,12.4485263 L11.2775704,11.2775263 L12.4355704,3.5645263 Z",
      transform: "translate(7.989647, 8.003560) rotate(-315.000000) translate(-7.989647, -8.003560) "
    }
  ) }) })
), pi = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M15.3062871,3.5 C15.5824294,3.5 15.8062871,3.72385763 15.8062871,4 C15.8062871,4.05374105 15.7976231,4.10713065 15.7806287,4.15811388 L13.113962,12.1581139 C13.045905,12.362285 12.8548356,12.5 12.6396204,12.5 L0.693712943,12.5 C0.417570568,12.5 0.193712943,12.2761424 0.193712943,12 C0.193712943,11.946259 0.202376883,11.8928694 0.219371294,11.8418861 L2.88603796,3.84188612 C2.95409498,3.63771505 3.14516441,3.5 3.36037961,3.5 L15.3062871,3.5 Z M14.335,4.7 L3.864,4.7 L1.664,11.3 L12.134,11.3 L14.335,4.7 Z" }) }) })
), fi = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M11,3 C13.7614237,3 16,5.23857625 16,8 C16,10.7614237 13.7614237,13 11,13 L5,13 C2.23857625,13 0,10.7614237 0,8 C0,5.23857625 2.23857625,3 5,3 L11,3 Z M11,4.2 L5,4.2 C2.90131795,4.2 1.2,5.90131795 1.2,8 C1.2,10.0330982 2.79664702,11.6932796 4.8044525,11.7950555 L5,11.8 L11,11.8 C13.098682,11.8 14.8,10.098682 14.8,8 C14.8,5.96690176 13.203353,4.30672042 11.1955475,4.20494454 L11,4.2 Z" }) }) })
), wi = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o(
    "path",
    {
      d: "M8.55595221,-1.5261864 C8.88741773,-1.5261864 9.15621426,-1.25765205 9.15653772,-0.926186684 L9.16739175,10.3828136 L10.9946787,10.3836977 C11.2708211,10.3836977 11.4946787,10.6075553 11.4946787,10.8836977 C11.4946787,10.9607525 11.4768694,11.0367648 11.4426413,11.1058002 L8.8378495,16.3594519 C8.7642512,16.5078936 8.58425218,16.5685662 8.43581043,16.4949679 C8.37895485,16.4667786 8.33250284,16.4212859 8.30313336,16.3650308 L5.56226325,11.1150985 C5.43446412,10.8703088 5.52930372,10.5682659 5.77409341,10.4404667 C5.84552557,10.4031736 5.92491301,10.3836977 6.0054942,10.3836977 L7.96739175,10.3828136 L7.95653772,-0.926186684 C7.95621467,-1.25723416 8.22431979,-1.52586306 8.55536727,-1.52618611 Z",
      transform: "translate(8.500035, 7.500035) rotate(-135.000000) translate(-8.500035, -7.500035) "
    }
  ) }) })
), yi = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M10.0153197,2.75391207 C10.0923746,2.75391207 10.1683869,2.77172133 10.2374222,2.80594949 L15.4910739,5.41074126 C15.6395156,5.48433956 15.7001882,5.66433859 15.6265899,5.81278033 C15.5984006,5.86963592 15.5529079,5.91608792 15.4966529,5.9454574 L10.2467205,8.68632752 C10.0019308,8.81412664 9.69988791,8.71928704 9.57208878,8.47449735 C9.53479568,8.40306519 9.51531974,8.32367776 9.51531974,8.24309656 L9.51458753,6.62591207 L6.16858753,6.62651279 L6.16914066,12.0061269 C6.16914066,12.3043606 5.95155104,12.5517736 5.66646377,12.5982739 L5.56914066,12.6061269 L0.534587532,12.6061269 C0.203216682,12.6061269 -0.0654124678,12.3374977 -0.0654124678,12.0061269 C-0.0654124678,11.674756 0.203216682,11.4061269 0.534587532,11.4061269 L4.96858753,11.4055128 L4.96914066,6.02651279 C4.96914066,5.72827903 5.18673027,5.48086604 5.47181754,5.43436578 L5.56914066,5.42651279 L9.51458753,5.42591207 L9.51531974,3.25391207 C9.51531974,2.9777697 9.73917736,2.75391207 10.0153197,2.75391207 Z" }) }) })
), vi = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M10.0153197,2.75391207 C10.0923746,2.75391207 10.1683869,2.77172133 10.2374222,2.80594949 L15.4910739,5.41074126 C15.6395156,5.48433956 15.7001882,5.66433859 15.6265899,5.81278033 C15.5984006,5.86963592 15.5529079,5.91608792 15.4966529,5.9454574 L10.2467205,8.68632752 C10.0019308,8.81412664 9.69988791,8.71928704 9.57208878,8.47449735 C9.53479568,8.40306519 9.51531974,8.32367776 9.51531974,8.24309656 L9.51423005,6.39035523 C5.97984781,6.85936966 3.21691607,9.08498364 1.18879108,13.1285821 C1.04022695,13.4247836 0.679673152,13.5444674 0.383471635,13.3959033 C0.0872701176,13.2473391 -0.0324136308,12.8867853 0.116150501,12.5905838 C2.34388813,8.14900524 5.48945543,5.65776043 9.51468497,5.18078677 L9.51531974,3.25391207 C9.51531974,2.9777697 9.73917736,2.75391207 10.0153197,2.75391207 Z" }) }) })
), kn = L(
  /* @__PURE__ */ o(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      children: /* @__PURE__ */ w("g", { strokeWidth: "1.5", children: [
        /* @__PURE__ */ o("path", { stroke: "none", d: "M0 0h24v24H0z" }),
        /* @__PURE__ */ o("line", { x1: "4", y1: "6", x2: "20", y2: "6" }),
        /* @__PURE__ */ o("line", { x1: "4", y1: "12", x2: "20", y2: "12" }),
        /* @__PURE__ */ o("line", { x1: "4", y1: "18", x2: "20", y2: "18" })
      ] })
    }
  )
), Ci = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 20 20", children: /* @__PURE__ */ o(
    "path",
    {
      stroke: "currentColor",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      fill: "none",
      d: "M7.5 15.833c-3.583 1.167-3.583-2.083-5-2.5m10 4.167v-2.917c0-.833.083-1.166-.417-1.666 2.334-.25 4.584-1.167 4.584-5a3.833 3.833 0 0 0-1.084-2.667 3.5 3.5 0 0 0-.083-2.667s-.917-.25-2.917 1.084a10.25 10.25 0 0 0-5.166 0C5.417 2.333 4.5 2.583 4.5 2.583a3.5 3.5 0 0 0-.083 2.667 3.833 3.833 0 0 0-1.084 2.667c0 3.833 2.25 4.75 4.584 5-.5.5-.5 1-.417 1.666V17.5",
      strokeWidth: "1.25"
    }
  ) })
), ki = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", children: /* @__PURE__ */ w(
    "g",
    {
      strokeWidth: "1.25",
      stroke: "currentColor",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      fill: "none",
      children: [
        /* @__PURE__ */ o("path", { stroke: "none", d: "M0 0h24v24H0z" }),
        /* @__PURE__ */ o("path", { d: "M15 8h.01" }),
        /* @__PURE__ */ o("path", { d: "M12 20h-5a3 3 0 0 1 -3 -3v-10a3 3 0 0 1 3 -3h10a3 3 0 0 1 3 3v5" }),
        /* @__PURE__ */ o("path", { d: "M4 15l4 -4c.928 -.893 2.072 -.893 3 0l4 4" }),
        /* @__PURE__ */ o("path", { d: "M14 14l1 -1c.617 -.593 1.328 -.793 2.009 -.598" }),
        /* @__PURE__ */ o("path", { d: "M19 16v6" }),
        /* @__PURE__ */ o("path", { d: "M22 19l-3 3l-3 -3" })
      ]
    }
  ) })
), xi = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "zoom-out", stroke: "none", fill: "currentColor", strokeWidth: "1", children: /* @__PURE__ */ o(
    "path",
    {
      fillRule: "nonzero",
      d: "M6.85,2.73225886e-13 C10.6331505,2.73225886e-13 13.7,3.06684946 13.7,6.85 C13.7,8.54194045 13.0865836,10.0906098 12.0700142,11.2857448 L15.4201976,14.5717081 C15.6567367,14.8037768 15.6603607,15.1836585 15.4282919,15.4201976 C15.1962232,15.6567367 14.8163415,15.6603607 14.5798024,15.4282919 L14.5798024,15.4282919 L11.2163456,12.128262 C10.0309427,13.1099691 8.50937591,13.7 6.85,13.7 C3.06684946,13.7 4.58522109e-14,10.6331505 4.58522109e-14,6.85 C4.58522109e-14,3.06684946 3.06684946,2.73225886e-13 6.85,2.73225886e-13 Z M6.85,1.2 C3.72959116,1.2 1.2,3.72959116 1.2,6.85 C1.2,9.97040884 3.72959116,12.5 6.85,12.5 C8.31753357,12.5 9.65438791,11.9404957 10.6588859,11.0231643 C10.6855412,10.9625408 10.7245275,10.9050898 10.7743982,10.8542584 C10.8288931,10.7987137 10.8915387,10.7560124 10.9585649,10.7261903 C11.9144009,9.71595758 12.5,8.35136579 12.5,6.85 C12.5,3.72959116 9.97040884,1.2 6.85,1.2 Z M4.6,6.2 L9.12944565,6.2 C9.4608165,6.2 9.72944565,6.46862915 9.72944565,6.8 C9.72944565,7.09823376 9.51185604,7.34564675 9.22676876,7.39214701 L9.12944565,7.4 L4.6,7.4 C4.26862915,7.4 4,7.13137085 4,6.8 C4,6.50176624 4.21758961,6.25435325 4.50267688,6.20785299 L4.6,6.2 L9.12944565,6.2 Z"
    }
  ) }) })
), Li = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", version: "1.1", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "zoom-in", stroke: "none", fill: "currentColor", strokeWidth: "1", children: /* @__PURE__ */ o(
    "path",
    {
      fillRule: "nonzero",
      d: "M6.85,-1.81188398e-13 C10.6331505,-1.81188398e-13 13.7,3.06684946 13.7,6.85 C13.7,8.54194045 13.0865836,10.0906098 12.0700142,11.2857448 L15.4201976,14.5717081 C15.6567367,14.8037768 15.6603607,15.1836585 15.4282919,15.4201976 C15.1962232,15.6567367 14.8163415,15.6603607 14.5798024,15.4282919 L14.5798024,15.4282919 L11.2163456,12.128262 C10.0309427,13.1099691 8.50937591,13.7 6.85,13.7 C3.06684946,13.7 4.61852778e-14,10.6331505 4.61852778e-14,6.85 C4.61852778e-14,3.06684946 3.06684946,-1.81188398e-13 6.85,-1.81188398e-13 Z M6.85,1.2 C3.72959116,1.2 1.2,3.72959116 1.2,6.85 C1.2,9.97040884 3.72959116,12.5 6.85,12.5 C8.31753357,12.5 9.65438791,11.9404957 10.6588859,11.0231643 C10.6855412,10.9625408 10.7245275,10.9050898 10.7743982,10.8542584 C10.8288931,10.7987137 10.8915387,10.7560124 10.9585649,10.7261903 C11.9144009,9.71595758 12.5,8.35136579 12.5,6.85 C12.5,3.72959116 9.97040884,1.2 6.85,1.2 Z M6.86472282,3.93527718 C7.16295659,3.93527718 7.41036958,4.15286679 7.45686984,4.43795406 L7.46472282,4.53527718 L7.464,6.19927718 L9.12944565,6.2 C9.42767941,6.2 9.6750924,6.41758961 9.72159266,6.70267688 L9.72944565,6.8 C9.72944565,7.09823376 9.51185604,7.34564675 9.22676876,7.39214701 L9.12944565,7.4 L7.464,7.39927718 L7.46472282,9.06472282 C7.46472282,9.36295659 7.24713321,9.61036958 6.96204594,9.65686984 L6.86472282,9.66472282 C6.56648906,9.66472282 6.31907607,9.44713321 6.27257581,9.16204594 L6.26472282,9.06472282 L6.264,7.39927718 L4.6,7.4 C4.30176624,7.4 4.05435325,7.18241039 4.00785299,6.89732312 L4,6.8 C4,6.50176624 4.21758961,6.25435325 4.50267688,6.20785299 L4.6,6.2 L6.264,6.19927718 L6.26472282,4.53527718 C6.26472282,4.2701805 6.43664548,4.0452385 6.67507642,3.96586557 L6.76739971,3.94313016 L6.86472282,3.93527718 Z"
    }
  ) }) })
), bi = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 18 18", version: "1.1", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "save-file", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o(
    "path",
    {
      fillRule: "nonzero",
      d: "M11.064 9.1l2.645 2.595.03-.029.848.849-3.523 3.323-.848-.848 1.994-1.883H7.5v-1.2h4.712l-1.996-1.958.848-.849zM9.356.3L13.7 3.71V7.9h-1.2l-.001-2.633H8.5V1.5L3.1 1.5a.4.4 0 0 0-.392.32L2.7 1.9v12a.4.4 0 0 0 .32.392l.08.008h3.418v1.2H3.1a1.6 1.6 0 0 1-1.593-1.454L1.5 13.9v-12A1.6 1.6 0 0 1 2.954.307L3.1.3h6.256zM9.7 2.095v1.973l2.51-.001L9.7 2.095z"
    }
  ) }) })
), Pi = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 18 18", version: "1.1", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "save-file", stroke: "currentColor", fill: "none", children: /* @__PURE__ */ o(
    "path",
    {
      d: "m9.257 6.351.183.183H15.819c.34 0 .727.182 1.051.506.323.323.505.708.505 1.05v5.819c0 .316-.183.7-.52 1.035-.337.338-.723.522-1.037.522H4.182c-.352 0-.74-.181-1.058-.5-.318-.318-.499-.705-.499-1.057V5.182c0-.351.181-.736.5-1.054.32-.321.71-.503 1.057-.503H6.53l2.726 2.726Z",
      strokeWidth: "1.25"
    }
  ) }) })
), Mi = L(
  /* @__PURE__ */ o(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: "0 0 24 24",
      className: "background-color-icon",
      children: /* @__PURE__ */ w("g", { transform: "translate(1 1)", fillRule: "evenodd", fill: "#000", stroke: "none", children: [
        /* @__PURE__ */ o("circle", { fillOpacity: ".04", r: "11", cy: "11", cx: "11" }),
        /* @__PURE__ */ o(
          "path",
          {
            d: "M17 20.221V17h3.221A11.06 11.06 0 0 1 17 20.221zm-12 0A11.06 11.06 0 0 1 1.779 17H5v3.221zM20.221 5H17V1.779A11.06 11.06 0 0 1 20.221 5zM9 .181V1H6.411A10.919 10.919 0 0 1 9 .181zM15.589 1H13V.181c.907.167 1.775.445 2.589.819zM13 21.819V21h2.589c-.814.374-1.682.652-2.589.819zm-4 0A10.919 10.919 0 0 1 6.411 21H9v.819zm-8-6.23A10.919 10.919 0 0 1 .181 13H1v2.589zm0-9.178V9H.181C.348 8.093.626 7.225 1 6.411zM21.819 9H21V6.411c.374.814.652 1.682.819 2.589zM21 15.589V13h.819A10.919 10.919 0 0 1 21 15.589zM5 1.779V5H1.779A11.06 11.06 0 0 1 5 1.779zM5 13h4v4H5v-4zm8 0h4v4h-4v-4zM5 5h4v4H5V5zm8 0h4v4h-4V5zm0 12v4H9v-4h4zm8-8v4h-4V9h4zm-8 0v4H9V9h4zM5 9v4H1V9h4zm8-8v4H9V1h4z",
            fillOpacity: ".12"
          }
        )
      ] })
    }
  )
), Si = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 32 32", className: "no-color-icon", children: /* @__PURE__ */ w(
    "g",
    {
      xmlns: "http://www.w3.org/2000/svg",
      fillRule: "nonzero",
      fill: "currentColor",
      stroke: "none",
      children: [
        /* @__PURE__ */ o("path", { d: "M2 16c0 7.733 6.267 14 14 14s14-6.267 14-14S23.733 2 16 2 2 8.267 2 16zm-1 0C1 7.716 7.714 1 16 1c8.284 0 15 6.714 15 15 0 8.284-6.714 15-15 15-8.284 0-15-6.714-15-15z" }),
        /* @__PURE__ */ o("path", { d: "M6.354 26.354l-.708-.708 20-20 .708.708z" })
      ]
    }
  ) })
), Ti = L(
  /* @__PURE__ */ o(
    "svg",
    {
      className: "selected-icon",
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "2",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      children: /* @__PURE__ */ o("polyline", { points: "20 6 9 17 4 12" })
    }
  )
), Ei = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 24 24", className: "stroke-icon", children: /* @__PURE__ */ w(
    "g",
    {
      xmlns: "http://www.w3.org/2000/svg",
      stroke: "none",
      fillRule: "evenodd",
      fill: "#000",
      children: [
        /* @__PURE__ */ o(
          "path",
          {
            d: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm0-4c6.075 0 11 4.925 11 11s-4.925 11-11 11S1 18.075 1 12 5.925 1 12 1z",
            fillRule: "nonzero",
            fillOpacity: ".04"
          }
        ),
        /* @__PURE__ */ o(
          "path",
          {
            d: "M12 5V1c1.491 0 2.914.297 4.21.835L14.68 5.53A6.979 6.979 0 0 0 12 5zm4.95 2.048l2.828-2.828a11.016 11.016 0 0 1 2.388 3.568l-3.697 1.53a7.01 7.01 0 0 0-1.519-2.27zM19 12h4c0 1.491-.297 2.914-.835 4.21l-3.696-1.53c.342-.826.531-1.73.531-2.68zm-2.05 4.95l2.828 2.828a11.016 11.016 0 0 1-3.567 2.387l-1.532-3.696a7.01 7.01 0 0 0 2.27-1.52zM12 19v4c-1.491 0-2.914-.297-4.21-.835l1.53-3.696c.826.342 1.73.531 2.68.531zm-4.95-2.05l-2.828 2.828a11.016 11.016 0 0 1-2.387-3.567l3.696-1.532a7.01 7.01 0 0 0 1.52 2.27zM5 12H1c0-1.491.297-2.914.835-4.21L5.53 9.32A6.979 6.979 0 0 0 5 12zm2.05-4.95L4.222 4.222a11.016 11.016 0 0 1 3.567-2.387L9.321 5.53a7.01 7.01 0 0 0-2.27 1.52z",
            fillOpacity: ".12"
          }
        )
      ]
    }
  ) })
), Di = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 24 24", children: /* @__PURE__ */ o(
    "g",
    {
      xmlns: "http://www.w3.org/2000/svg",
      id: "icon-border-white",
      stroke: "none",
      strokeWidth: "1",
      fill: "none",
      fillRule: "evenodd",
      opacity: "0.1",
      children: /* @__PURE__ */ w("g", { id: "Group", children: [
        /* @__PURE__ */ o(
          "path",
          {
            d: "M12,22 C17.5228475,22 22,17.5228475 22,12 C22,6.4771525 17.5228475,2 12,2 C6.4771525,2 2,6.4771525 2,12 C2,17.5228475 6.4771525,22 12,22 Z M12,23 C5.92486775,23 1,18.0751322 1,12 C1,5.92486775 5.92486775,1 12,1 C18.0751322,1 23,5.92486775 23,12 C23,18.0751322 18.0751322,23 12,23 Z",
            fill: "#000000",
            fillRule: "nonzero"
          }
        ),
        /* @__PURE__ */ o(
          "path",
          {
            d: "M12,19 C15.8659932,19 19,15.8659932 19,12 C19,8.13400675 15.8659932,5 12,5 C8.13400675,5 5,8.13400675 5,12 C5,15.8659932 8.13400675,19 12,19 Z M12,20 C7.581722,20 4,16.418278 4,12 C4,7.581722 7.581722,4 12,4 C16.418278,4 20,7.581722 20,12 C20,16.418278 16.418278,20 12,20 Z",
            fill: "#000000",
            fillRule: "nonzero"
          }
        )
      ] })
    }
  ) })
), Ii = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 24 32", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ w("g", { transform: "translate(0 14)", fillRule: "evenodd", fill: "none", children: [
    /* @__PURE__ */ o("path", { d: "M-18-19h60v40h-60z" }),
    /* @__PURE__ */ o("path", { d: "M0 0h24v2H0z", fill: "currentColor" })
  ] }) })
), Fi = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 24 32", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { transform: "translate(0 14)", fillRule: "evenodd", fill: "none", children: /* @__PURE__ */ o("g", { fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M0 0h6v2H0zM9 0h6v2H9zM18 0h6v2h-6z" }) }) }) })
), Oi = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 24 32", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { transform: "translate(0 14)", fillRule: "evenodd", fill: "none", children: /* @__PURE__ */ w("g", { fill: "currentColor", children: [
    /* @__PURE__ */ o("rect", { rx: "1", height: "2", width: "2" }),
    /* @__PURE__ */ o("rect", { rx: "1", x: "4", height: "2", width: "2" }),
    /* @__PURE__ */ o("rect", { rx: "1", x: "8", height: "2", width: "2" }),
    /* @__PURE__ */ o("rect", { rx: "1", x: "12", height: "2", width: "2" }),
    /* @__PURE__ */ o("rect", { rx: "1", x: "16", height: "2", width: "2" }),
    /* @__PURE__ */ o("rect", { rx: "1", x: "20", height: "2", width: "2" })
  ] }) }) })
), Ri = ({
  currentColor: e
}) => /* @__PURE__ */ o(
  "svg",
  {
    viewBox: "0 0 16 16",
    xmlns: "http://www.w3.org/2000/svg",
    className: "font-color-icon",
    children: /* @__PURE__ */ w(
      "g",
      {
        id: "font-color",
        strokeWidth: "1",
        fillRule: "evenodd",
        stroke: "none",
        fill: "currentColor",
        children: [
          /* @__PURE__ */ o(
            "path",
            {
              id: "secondary-color",
              d: "M1.999 15.011h11.998V13.81H1.999z",
              fill: e || "#333333"
            }
          ),
          /* @__PURE__ */ o(
            "path",
            {
              d: "M6.034 7.59h4.104L8.086 2.297 6.034 7.59zm-.465 1.2l-1.437 3.707H2.845L7.301 1h1.287l-.001.004h.286l4.454 11.492h-1.288L10.603 8.79H5.569z",
              id: "A"
            }
          )
        ]
      }
    )
  }
), Ni = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("g", { id: "undo-cion", transform: "translate(1 1)", children: /* @__PURE__ */ o(
    "path",
    {
      d: "M3.84 5.825a.6.6 0 0 1 .063.774l-.064.075a.6.6 0 0 1-.774.063l-.074-.063L.176 3.859a.6.6 0 0 1-.064-.775l.064-.074L3.01.176a.6.6 0 0 1 .912.774l-.063.074-1.795 1.794h6.851a5.1 5.1 0 0 1 .216 10.196l-.216.004h-4a.6.6 0 0 1-.097-1.192l.097-.008h4a3.9 3.9 0 0 0 .201-7.795l-.2-.005H2.033l1.805 1.807z",
      id: "undo-icon-path"
    }
  ) }) }) })
), Bi = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("g", { id: "redo-cion", transform: "matrix(-1 0 0 1 15.015 1)", children: /* @__PURE__ */ o(
    "path",
    {
      d: "M3.84 5.825a.6.6 0 0 1 .063.774l-.064.075a.6.6 0 0 1-.774.063l-.074-.063L.176 3.859a.6.6 0 0 1-.064-.775l.064-.074L3.01.176a.6.6 0 0 1 .912.774l-.063.074-1.795 1.794h6.851a5.1 5.1 0 0 1 .216 10.196l-.216.004h-4a.6.6 0 0 1-.097-1.192l.097-.008h4a3.9 3.9 0 0 0 .201-7.795l-.2-.005H2.033l1.805 1.807z",
      id: "redo-icon-path"
    }
  ) }) }) })
), Re = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", children: /* @__PURE__ */ o(
    "path",
    {
      strokeWidth: "1.25",
      d: "M3.333 5.833h13.334M8.333 9.167v5M11.667 9.167v5M4.167 5.833l.833 10c0 .92.746 1.667 1.667 1.667h6.666c.92 0 1.667-.746 1.667-1.667l.833-10M7.5 5.833v-2.5c0-.46.373-.833.833-.833h3.334c.46 0 .833.373.833.833v2.5"
    }
  ) })
), zi = L(
  /* @__PURE__ */ o(
    "svg",
    {
      viewBox: "0 0 20 20",
      fill: "none",
      stroke: "currentColor",
      xmlns: "http://www.w3.org/2000/svg",
      children: /* @__PURE__ */ w("g", { strokeWidth: "1.25", children: [
        /* @__PURE__ */ o("path", { d: "M14.375 6.458H8.958a2.5 2.5 0 0 0-2.5 2.5v5.417a2.5 2.5 0 0 0 2.5 2.5h5.417a2.5 2.5 0 0 0 2.5-2.5V8.958a2.5 2.5 0 0 0-2.5-2.5Z" }),
        /* @__PURE__ */ o("path", { d: "M11.667 3.125c.517 0 .986.21 1.325.55.34.338.55.807.55 1.325v1.458H8.333c-.485 0-.927.185-1.26.487-.343.312-.57.75-.609 1.24l-.005 5.357H5a1.87 1.87 0 0 1-1.326-.55 1.87 1.87 0 0 1-.549-1.325V5c0-.518.21-.987.55-1.326.338-.34.807-.549 1.325-.549h6.667Z" })
      ] })
    }
  )
), lt = L(
  /* @__PURE__ */ o(
    "svg",
    {
      viewBox: "0 0 1024 1024",
      fill: "currentColor",
      xmlns: "http://www.w3.org/2000/svg",
      children: /* @__PURE__ */ o("path", { d: "M170.794667 896c3.456 0 6.912-0.426667 10.325333-1.28l170.666667-42.666667c7.509333-1.877333 14.378667-5.76 19.84-11.221333L896.128 316.330667c16.128-16.128 25.002667-37.546667 25.002667-60.330667s-8.874667-44.202667-25.002667-60.330667L828.458667 128c-32.256-32.256-88.405333-32.256-120.661334 0L183.296 652.501333a42.794667 42.794667 0 0 0-11.221333 19.797334l-42.666667 170.666666A42.666667 42.666667 0 0 0 170.794667 896z m597.333333-707.669333L835.797333 256l-67.669333 67.669333L700.458667 256l67.669333-67.669333zM251.989333 704.469333l388.138667-388.138666L707.797333 384l-388.181333 388.138667-90.197333 22.528 22.570666-90.197334z" })
    }
  )
), Hi = L(
  /* @__PURE__ */ o("svg", { viewBox: "0 0 16 16", xmlns: "http://www.w3.org/2000/svg", children: /* @__PURE__ */ o("g", { id: "image", stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M10.496 7c-.824 0-1.572-.675-1.498-1.5 0-.825.674-1.5 1.498-1.5.823 0 1.497.675 1.497 1.5S11.319 7 10.496 7zM13.8 9.476V2.2H2.2v5.432l.1-.078C3.132 6.904 4.029 6.5 5 6.5c.823 0 1.552.27 2.342.778.226.145.449.304.735.518.06.045.546.413.69.52 1.634 1.21 2.833 1.6 4.798 1.207l.235-.047zm0 1.523V10.7c-5 1-6.3-3-8.8-3-1.5 0-2.8 1.6-2.8 1.6v4.6h11.6V11zM14 1c.6 0 1 .536 1 1.071v11.784c0 .642-.4 1.071-1 1.071H2c-.6 0-1-.429-1-1.07V2.07c0-.535.4-1.07 1-1.07h12z" }) }) })
), xn = L(
  /* @__PURE__ */ o(
    "svg",
    {
      stroke: "currentColor",
      viewBox: "0 0 24 24",
      xmlns: "http://www.w3.org/2000/svg",
      children: /* @__PURE__ */ w("g", { strokeWidth: 1.8, fill: "none", children: [
        /* @__PURE__ */ o("path", { stroke: "none", d: "M0 0h24v24H0z", fill: "none" }),
        /* @__PURE__ */ o("path", { d: "M12 3l-4 7h8z" }),
        /* @__PURE__ */ o("path", { d: "M17 17m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0" }),
        /* @__PURE__ */ o("path", { d: "M4 14m0 1a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1z" })
      ] })
    }
  )
), Ai = L(
  /* @__PURE__ */ o(
    "svg",
    {
      stroke: "currentColor",
      viewBox: "0 0 512 512",
      xmlns: "http://www.w3.org/2000/svg",
      children: /* @__PURE__ */ o(
        "path",
        {
          stroke: "none",
          fill: "currentColor",
          d: "M407.48,111.18C335.587,108.103 269.573,152.338 245.08,220C220.587,152.338 154.573,108.103 82.68,111.18C80.285,168.229 107.577,222.632 154.74,254.82C178.908,271.419 193.35,298.951 193.27,328.27L193.27,379.13L296.9,379.13L296.9,328.27C296.816,298.953 311.255,271.42 335.42,254.82C382.596,222.644 409.892,168.233 407.48,111.18Z"
        }
      )
    }
  )
), _i = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", version: "1.1", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o("path", { d: "M14.85,2.5 C15.4851275,2.5 16,3.01487254 16,3.65 L16,12.35 C16,12.9851275 15.4851275,13.5 14.85,13.5 L1.15,13.5 C0.514872538,13.5 0,12.9851275 0,12.35 L0,3.65 C0,3.01487254 0.514872538,2.5 1.15,2.5 L14.85,2.5 Z M14.85,3.7 L1.15,3.7 C1.17735931,3.7 1.2,3.72264069 1.2,3.75 L1.2,12.25 C1.2,12.2773593 1.17735931,12.3 1.15,12.3 L14.85,12.3 C14.8226407,12.3 14.8,12.2773593 14.8,12.25 L14.8,3.75 C14.8,3.72264069 14.8226407,3.7 14.85,3.7 Z M3.5,10.5 L3.5,5.5 L5.25,5.5 L7,7.8 L8.75,5.5 L10.5,5.5 L10.5,10.5 L8.75,10.5 L8.75,7.5 L7,9.8 L5.25,7.5 L5.25,10.5 L3.5,10.5 Z M12.5,10.5 L11,8.5 L12.5,8.5 L12.5,5.5 L11,5.5 L12.5,5.5 L12.5,8.5 L14,8.5 L12.5,10.5 Z" }) }) })
), Ui = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", children: /* @__PURE__ */ o("g", { stroke: "none", fill: "currentColor", children: /* @__PURE__ */ o(
    "path",
    {
      d: "M12.253 4.13h-1.2v-1a2.8 2.8 0 0 0-5.6 0v4a2.8 2.8 0 0 0 2.8 2.8v1.2a4 4 0 0 1-4-4v-4a4 4 0 0 1 8 0v1zm-8 8h1.2v1a2.8 2.8 0 0 0 5.6 0v-4a2.8 2.8 0 0 0-2.8-2.8v-1.2a4 4 0 0 1 4 4v4a4 4 0 0 1-8 0v-1z",
      transform: "rotate(46 8.253 8.13)"
    }
  ) }) })
), Ln = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", children: /* @__PURE__ */ o("g", { stroke: "none", children: /* @__PURE__ */ o("path", { d: "M8.44521878,4.21103025 C8.58299906,3.97171622 8.8886944,3.88940684 9.12800843,4.02718711 L15.242109,7.54725833 C15.3194119,7.59176394 15.3834015,7.65613893 15.4274422,7.73370766 C15.5637831,7.97384463 15.4796398,8.27904026 15.2395028,8.41538118 L9.12748155,11.8855614 C9.0176214,11.947936 8.88822223,11.9664118 8.76529593,11.9372749 C8.4965984,11.8735862 8.33040588,11.604134 8.39409456,11.3354364 L9.018,8.69941945 L1.5,8.7 C1.22385763,8.7 1,8.47614237 1,8.2 L1,8 C1,7.72385763 1.22385763,7.5 1.5,7.5 L9.075,7.49941945 L8.39165922,4.57430951 C8.3700078,4.48168206 8.37536432,4.38547957 8.40609313,4.29679626 Z" }) }) })
), bn = L(
  /* @__PURE__ */ o("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", children: /* @__PURE__ */ o("g", { stroke: "none", children: /* @__PURE__ */ o("rect", { x: "1", y: "7.5", width: "14", height: "1.2", rx: ".5" }) }) })
), Pn = {
  [ie.default]: {
    strokeColor: Be,
    fill: "#FFFFFF"
  },
  [ie.colorful]: {
    strokeColor: "#06ADBF",
    fill: "#CDEFF2"
  },
  [ie.soft]: {
    strokeColor: "#6D89C1",
    fill: "#DADFEB"
  },
  [ie.retro]: {
    strokeColor: "#E9C358",
    fill: "#F6EDCF"
  },
  [ie.dark]: {
    strokeColor: "#FFFFFF",
    fill: "#434343"
  },
  [ie.starry]: {
    strokeColor: "#42ABE5",
    fill: "#163F5A"
  }
};
var W = /* @__PURE__ */ ((e) => (e.eraser = "eraser", e.nibPen = "nibPen", e.feltTipPen = "feltTipPen", e.artisticBrush = "artisticBrush", e.markerHighlight = "markerHighlight", e))(W || {});
const Mn = "freehand", j = {
  isFreehand: (e) => e.type === Mn
}, Sn = [
  {
    icon: lt,
    pointer: W.feltTipPen,
    titleKey: "toolbar.pen"
  },
  {
    icon: si,
    pointer: W.eraser,
    titleKey: "toolbar.eraser"
  }
], Ki = at(Sn, 5), Wi = ({
  onPointerUp: e
}) => {
  const { t } = D(), n = N();
  return /* @__PURE__ */ o(Z, { padding: 1, children: /* @__PURE__ */ o(z.Col, { gap: 1, children: Ki.map((r, i) => /* @__PURE__ */ o(z.Row, { gap: 1, children: r.map((a, l) => /* @__PURE__ */ o(
    T,
    {
      className: P({ fillable: !1 }),
      selected: n.pointer === a.pointer,
      type: "icon",
      size: "small",
      visible: !0,
      icon: a.icon,
      title: t(a.titleKey),
      "aria-label": t(a.titleKey),
      onPointerDown: () => {
        A(n, _.dnd), O.updatePointerType(n, a.pointer);
      },
      onPointerUp: () => {
        A(n, _.drawing), e(a.pointer);
      }
    },
    l
  )) }, i)) }) });
}, Ee = [
  {
    icon: di,
    title: "toolbar.shape.rectangle",
    pointer: K.rectangle
  },
  {
    icon: hi,
    title: "toolbar.shape.ellipse",
    pointer: K.ellipse
  },
  {
    icon: mi,
    title: "toolbar.shape.triangle",
    pointer: K.triangle
  },
  {
    icon: ui,
    title: "toolbar.shape.terminal",
    pointer: Jt.terminal
  },
  {
    icon: gi,
    title: "toolbar.shape.diamond",
    pointer: K.diamond
  },
  {
    icon: pi,
    title: "toolbar.shape.parallelogram",
    pointer: K.parallelogram
  },
  {
    icon: fi,
    title: "toolbar.shape.roundRectangle",
    pointer: K.roundRectangle
  }
], Zi = at(Ee, 5), Gi = ({
  onPointerUp: e
}) => {
  const t = N(), { t: n } = D();
  return /* @__PURE__ */ o(Z, { padding: 1, children: /* @__PURE__ */ o(z.Col, { gap: 1, children: Zi.map((r, i) => /* @__PURE__ */ o(z.Row, { gap: 1, children: r.map((a, l) => /* @__PURE__ */ o(
    T,
    {
      className: P({ fillable: !1 }),
      type: "icon",
      size: "small",
      visible: !0,
      selected: b.isPointer(t, a.pointer),
      icon: a.icon,
      title: n(a.title || "toolbar.shape"),
      "aria-label": n(a.title || "toolbar.shape"),
      onPointerDown: () => {
        A(t, _.dnd), O.updatePointerType(t, a.pointer);
      },
      onPointerUp: () => {
        A(t, _.drawing), e(a.pointer);
      }
    },
    l
  )) }, i)) }) });
}, De = [
  {
    icon: wi,
    title: "toolbar.arrow.straight",
    pointer: le.straight
  },
  {
    icon: yi,
    title: "toolbar.arrow.elbow",
    pointer: le.elbow
  },
  {
    icon: vi,
    title: "toolbar.arrow.curve",
    pointer: le.curve
  }
], ji = ({ onPointerUp: e }) => {
  const t = N(), { t: n } = D();
  return /* @__PURE__ */ o(Z, { padding: 1, children: /* @__PURE__ */ o(z.Row, { gap: 1, children: De.map((r, i) => /* @__PURE__ */ o(
    T,
    {
      className: P({ fillable: !1 }),
      type: "icon",
      size: "small",
      visible: !0,
      selected: b.isPointer(t, r.pointer),
      icon: r.icon,
      title: n(r.title),
      "aria-label": n(r.title),
      onPointerDown: () => {
        A(t, _.drawing), O.updatePointerType(t, r.pointer);
      },
      onPointerUp: () => {
        e(r.pointer);
      }
    },
    i
  )) }) });
};
function $i({
  initialOpen: e = !1,
  placement: t = "bottom",
  modal: n,
  sideOffset: r,
  open: i,
  onOpenChange: a
} = {}) {
  const [l, s] = I.useState(e), [c, u] = I.useState(), [m, g] = I.useState(), d = i ?? l, h = a ?? s, p = He({
    placement: t,
    open: d,
    onOpenChange: h,
    whileElementsMounted: Jo,
    middleware: [
      Qe(r || 4),
      et({
        crossAxis: t.includes("-"),
        fallbackAxisSideDirection: "end",
        padding: 5
      }),
      qo({ padding: 5 })
    ]
  }), f = p.context, y = dn(f, {
    enabled: i == null
  }), k = un(f), x = hn(f), S = mn([y, k, x]);
  return I.useMemo(
    () => ({
      open: d,
      setOpen: h,
      ...S,
      ...p,
      modal: n,
      labelId: c,
      descriptionId: m,
      setLabelId: u,
      setDescriptionId: g
    }),
    [d, h, S, p, n, c, m]
  );
}
const Tn = I.createContext(null), En = () => {
  const e = I.useContext(Tn);
  if (e == null)
    throw new Error("Popover components must be wrapped in <Popover />");
  return e;
};
function q({
  children: e,
  modal: t = !1,
  ...n
}) {
  const r = $i({ modal: t, ...n });
  return /* @__PURE__ */ o(Tn.Provider, { value: r, children: e });
}
const J = I.forwardRef(function({ children: t, asChild: n = !1, ...r }, i) {
  const a = En(), l = t.ref, s = ze([a.refs.setReference, i, l]);
  return n && I.isValidElement(t) ? I.cloneElement(
    t,
    a.getReferenceProps({
      ref: s,
      ...r,
      ...t.props,
      "data-state": a.open ? "open" : "closed"
    })
  ) : /* @__PURE__ */ o(
    "button",
    {
      ref: s,
      type: "button",
      "data-state": a.open ? "open" : "closed",
      ...a.getReferenceProps(r),
      children: t
    }
  );
}), Q = I.forwardRef(function({ container: t, style: n, ...r }, i) {
  const { context: a, ...l } = En(), s = ze([l.refs.setFloating, i]);
  return a.open ? /* @__PURE__ */ o(sn, { root: t, children: /* @__PURE__ */ o(cn, { context: a, modal: l.modal, children: /* @__PURE__ */ o(
    "div",
    {
      ref: s,
      style: { ...l.floatingStyles, ...n },
      "aria-labelledby": l.labelId,
      "aria-describedby": l.descriptionId,
      ...l.getFloatingProps(r),
      children: r.children
    }
  ) }) }) : null;
});
var ae = /* @__PURE__ */ ((e) => (e.mermaidToDrawnix = "mermaidToDrawnix", e.markdownToDrawnix = "markdownToDrawnix", e))(ae || {});
const Dn = jt(null), V = () => {
  const e = Le(Dn);
  if (!e)
    throw new Error(
      "The `useDrawnix` hook must be used inside the <Drawnix> component's context."
    );
  return e;
}, Vi = () => {
  const { appState: e, setAppState: t } = V();
  return (n) => {
    t({ ...e, pointer: n });
  };
}, Ae = de.createContext({}), Ve = (e = "", t = !1) => `menu-item menu-item-base ${e} ${t ? "menu-item--active" : ""}`.trim(), In = (e, t) => {
  const n = Le(Ae);
  return Qr(e, (r) => {
    var a;
    const i = new CustomEvent(pe.MENU_ITEM_SELECT, {
      bubbles: !0,
      cancelable: !0
    });
    t == null || t(i), i.defaultPrevented || (a = n.onSelect) == null || a.call(n, i);
  });
}, we = ({
  children: e,
  className: t = "",
  onSelect: n,
  style: r
}) => {
  const i = P(`menu ${t}`).trim();
  return /* @__PURE__ */ o(Ae.Provider, { value: { onSelect: n }, children: /* @__PURE__ */ o("div", { className: i, style: r, "data-testid": "menu", children: /* @__PURE__ */ o(Z, { className: "menu-container", padding: 2, children: e }) }) });
};
we.displayName = "Menu";
const Fn = ({
  icon: e,
  shortcut: t,
  children: n
}) => /* @__PURE__ */ w($, { children: [
  e && /* @__PURE__ */ o("div", { className: "menu-item__icon", children: e }),
  /* @__PURE__ */ o("div", { className: "menu-item__text", children: n }),
  t && /* @__PURE__ */ o("div", { className: "menu-item__shortcut", children: t })
] }), B = ({
  icon: e,
  onSelect: t,
  children: n,
  shortcut: r,
  className: i,
  selected: a,
  submenu: l,
  ...s
}) => {
  const [c, u] = M(!1), m = X(), g = In(s.onClick, t), d = /* @__PURE__ */ o(Fn, { icon: e, shortcut: r, children: n }), h = () => {
    m.current && window.clearTimeout(m.current), u(!0);
  }, p = () => {
    m.current = window.setTimeout(() => {
      u(!1);
    }, 100);
  }, f = (y) => {
    var k;
    l ? (u(!c), (k = s.onClick) == null || k.call(s, y)) : g(y);
  };
  return l ? /* @__PURE__ */ w(
    q,
    {
      open: c,
      onOpenChange: u,
      placement: "right-start",
      children: [
        /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
          "button",
          {
            ...s,
            type: "button",
            className: Ve(i, a || c),
            title: s.title ?? s["aria-label"],
            onClick: f,
            onMouseEnter: h,
            onMouseLeave: p,
            children: d
          }
        ) }),
        /* @__PURE__ */ o(Q, { onMouseEnter: h, onMouseLeave: p, children: l })
      ]
    }
  ) : /* @__PURE__ */ o(
    "button",
    {
      ...s,
      onClick: g,
      type: "button",
      className: Ve(i, a),
      title: s.title ?? s["aria-label"],
      children: d
    }
  );
};
B.displayName = "MenuItem";
const On = ({
  children: e
}) => /* @__PURE__ */ o(
  "div",
  {
    style: {
      display: "inline-flex",
      marginLeft: "auto",
      padding: "2px 4px",
      background: "var(--color-promo)",
      color: "var(--color-surface-lowest)",
      borderRadius: 6,
      fontSize: 9,
      fontFamily: "Cascadia, monospace"
    },
    children: e
  }
);
On.displayName = "MenuItemBadge";
B.Badge = On;
const Rn = () => {
  const { appState: e, setAppState: t } = V(), { t: n } = D();
  return /* @__PURE__ */ o(
    B,
    {
      "data-testid": "marmaid-to-drawnix-button",
      onSelect: () => {
        t({
          ...e,
          openDialogType: ae.mermaidToDrawnix
        });
      },
      icon: Ai,
      "aria-label": n("extraTools.mermaidToDrawnix"),
      children: n("extraTools.mermaidToDrawnix")
    }
  );
};
Rn.displayName = "MermaidToDrawnix";
const Nn = () => {
  const { appState: e, setAppState: t } = V(), { t: n } = D();
  return /* @__PURE__ */ o(
    B,
    {
      "data-testid": "markdown-to-drawnix-button",
      onSelect: () => {
        t({
          ...e,
          openDialogType: ae.markdownToDrawnix
        });
      },
      icon: _i,
      "aria-label": n("extraTools.markdownToDrawnix"),
      children: n("extraTools.markdownToDrawnix")
    }
  );
};
Nn.displayName = "MarkdownToDrawnix";
const Yi = () => {
  const e = N(), { t } = D(), n = b.getBoardContainer(e), [r, i] = M(!1);
  if (e.hostManaged) return null;
  return /* @__PURE__ */ w(
    q,
    {
      sideOffset: 12,
      open: r,
      onOpenChange: (a) => {
        i(a);
      },
      placement: "bottom-start",
      children: [
        /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
          T,
          {
            type: "icon",
            visible: !0,
            selected: r,
            icon: xn,
            title: t("toolbar.extraTools"),
            "aria-label": t("toolbar.extraTools"),
            onPointerDown: () => {
              i(!r);
            }
          }
        ) }),
        /* @__PURE__ */ o(Q, { container: n, children: /* @__PURE__ */ w(
          we,
          {
            onSelect: () => {
              i(!1);
            },
            children: [
              /* @__PURE__ */ o(Rn, {}),
              /* @__PURE__ */ o(Nn, {})
            ]
          }
        ) })
      ]
    },
    0
  );
}, Ie = (e, t) => {
  const n = ne(e);
  ti(e, {
    elements: n.length > 0 ? n : void 0,
    fillStyle: t ? "transparent" : "white"
  }).then((r) => {
    if (r) {
      const i = t ? "png" : "jpg", a = ei(r), l = `drawnix-${(/* @__PURE__ */ new Date()).getTime()}.${i}`;
      ni(a, l);
    }
  });
}, Bn = async (e) => {
  if (e.hostSelectImage) return e.hostSelectImage();
  const t = await fn({
    description: "Image",
    extensions: Object.keys(
      nt
    )
  });
  $e(e, t);
}, Ke = (e) => e === G.hand || e === G.selection, bt = [
  {
    icon: oi,
    pointer: G.hand,
    titleKey: "toolbar.hand"
  },
  {
    icon: ri,
    pointer: G.selection,
    titleKey: "toolbar.selection"
  },
  {
    icon: ii,
    pointer: Ge.mind,
    titleKey: "toolbar.mind"
  },
  {
    icon: li,
    pointer: K.text,
    titleKey: "toolbar.text"
  },
  {
    icon: lt,
    pointer: W.feltTipPen,
    titleKey: "toolbar.pen",
    key: "freehand"
    /* freehand */
  },
  {
    icon: ci,
    titleKey: "toolbar.arrow",
    key: "arrow",
    pointer: le.straight
  },
  {
    icon: ai,
    titleKey: "toolbar.shape",
    key: "shape",
    pointer: K.rectangle
  },
  {
    icon: Hi,
    titleKey: "toolbar.image",
    key: "image"
  },
  {
    icon: xn,
    titleKey: "toolbar.extraTools",
    key: "extra-tools"
  }
], Pt = (e) => Object.keys(le).includes(e.pointer), Mt = (e) => Object.keys(K).includes(e.pointer) || Object.keys(Jt).includes(e.pointer), Xi = () => {
  const e = N(), { appState: t } = V(), { t: n } = D(), r = Vi(), i = b.getBoardContainer(e), [a, l] = M(!1), [s, c] = M(!1), [u, m] = M(!1), [g, d] = M(
    bt.find(
      (v) => v.key === "freehand"
      /* freehand */
    )
  ), [h, p] = M(Ee[0].pointer), [f, y] = M(De[0].pointer), k = (v) => {
    A(e, _.dnd), O.updatePointerType(e, v), r(v);
  }, x = () => {
    A(e, _.drawing);
  }, S = (v) => b.isPointer(e, v.pointer) && !s && !u && !a, C = (v) => b.isInPointer(v, [
    W.feltTipPen,
    W.eraser
  ]);
  return /* @__PURE__ */ o(
    Z,
    {
      padding: 1,
      className: P("draw-toolbar", oe),
      children: /* @__PURE__ */ o(z.Row, { gap: 1, children: bt.map((v, E) => t.isMobile && v.pointer === G.hand ? /* @__PURE__ */ o($, {}) : v.key === "freehand" ? /* @__PURE__ */ w(
        q,
        {
          open: a || C(e),
          sideOffset: 12,
          onOpenChange: (F) => {
            l(F);
          },
          children: [
            /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
              T,
              {
                type: "icon",
                visible: !0,
                selected: a || C(e),
                icon: g.icon,
                title: g.titleKey ? n(g.titleKey) : "Freehand",
                "aria-label": g.titleKey ? n(g.titleKey) : "Freehand",
                onPointerDown: () => {
                  l(!a), k(g.pointer);
                },
                onPointerUp: () => {
                  x();
                }
              }
            ) }),
            /* @__PURE__ */ o(Q, { container: i, children: /* @__PURE__ */ o(
              Wi,
              {
                onPointerUp: (F) => {
                  r(F), d(
                    Sn.find((H) => H.pointer === F)
                  );
                }
              }
            ) })
          ]
        },
        E
      ) : v.key === "shape" ? /* @__PURE__ */ w(
        q,
        {
          open: u,
          sideOffset: 12,
          onOpenChange: (F) => {
            m(F);
          },
          children: [
            /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
              T,
              {
                type: "icon",
                visible: !0,
                selected: u || Mt(e) && !b.isPointer(e, K.text),
                icon: v.icon,
                title: v.titleKey ? n(v.titleKey) : "Shape",
                "aria-label": v.titleKey ? n(v.titleKey) : "Shape",
                onPointerDown: () => {
                  m(!u), Mt(e) ? O.updatePointerType(e, e.pointer) : (r(h || Ee[0].pointer), A(e, _.drawing), O.updatePointerType(e, h || Ee[0].pointer));
                }
              }
            ) }),
            /* @__PURE__ */ o(Q, { container: i, children: /* @__PURE__ */ o(
              Gi,
              {
                onPointerUp: (F) => {
                  m(!1), r(F), p(F);
                }
              }
            ) })
          ]
        },
        E
      ) : v.key === "arrow" ? /* @__PURE__ */ w(
        q,
        {
          open: s,
          sideOffset: 12,
          onOpenChange: (F) => {
            c(F);
          },
          children: [
            /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
              T,
              {
                type: "icon",
                visible: !0,
                selected: s || Pt(e),
                icon: v.icon,
                title: v.titleKey ? n(v.titleKey) : "",
                "aria-label": v.titleKey ? n(v.titleKey) : "",
                onPointerDown: () => {
                  c(!s), Pt(e) ? O.updatePointerType(e, e.pointer) : (A(e, _.drawing), O.updatePointerType(e, f || De[0].pointer), r(f || De[0].pointer));
                }
              }
            ) }),
            /* @__PURE__ */ o(Q, { container: i, children: /* @__PURE__ */ o(
              ji,
              {
                onPointerUp: (F) => {
                  c(!1), r(F), y(F);
                }
              }
            ) })
          ]
        },
        E
      ) : v.key === "extra-tools" ? /* @__PURE__ */ o(Yi, {}, E) : /* @__PURE__ */ o(
        T,
        {
          type: "radio",
          icon: v.icon,
          checked: S(v),
          title: v.titleKey ? n(v.titleKey) : "",
          "aria-label": v.titleKey ? n(v.titleKey) : "",
          onPointerDown: () => {
            v.pointer && !Ke(v.pointer) && k(v.pointer);
          },
          onPointerUp: () => {
            v.pointer && !Ke(v.pointer) ? x() : v.pointer && Ke(v.pointer) && (O.updatePointerType(e, v.pointer), r(v.pointer)), v.key === "image" && Bn(e);
          }
        },
        E
      )) })
    }
  );
}, qi = () => {
  var a;
  const e = N(), { t } = D(), n = b.getBoardContainer(e), [r, i] = M(!1);
  return /* @__PURE__ */ o(
    Z,
    {
      padding: 1,
      className: P("zoom-toolbar", oe),
      children: /* @__PURE__ */ w(z.Row, { gap: 1, children: [
        /* @__PURE__ */ o(
          T,
          {
            type: "button",
            icon: xi,
            visible: !0,
            title: t("zoom.out"),
            "aria-label": t("zoom.out"),
            onPointerUp: () => {
              O.updateZoom(e, e.viewport.zoom - 0.1);
            },
            className: "zoom-out-button"
          },
          0
        ),
        /* @__PURE__ */ w(
          q,
          {
            sideOffset: 12,
            open: r,
            onOpenChange: (l) => {
              i(l);
            },
            placement: "bottom-end",
            children: [
              /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ w(
                "div",
                {
                  title: t("zoom.fit"),
                  "aria-label": t("zoom.fit"),
                  className: P("zoom-menu-trigger", {
                    active: r
                  }),
                  onPointerUp: () => {
                    i(!r);
                  },
                  children: [
                    Number(((((a = e == null ? void 0 : e.viewport) == null ? void 0 : a.zoom) || 1) * 100).toFixed(0)),
                    "%"
                  ]
                },
                1
              ) }),
              /* @__PURE__ */ o(Q, { container: n, children: /* @__PURE__ */ w(
                we,
                {
                  onSelect: () => {
                    i(!1);
                  },
                  children: [
                    /* @__PURE__ */ o(
                      B,
                      {
                        "data-testid": "open-button",
                        onSelect: () => {
                          O.fitViewport(e);
                        },
                        "aria-label": t("zoom.fit"),
                        shortcut: "Cmd+Shift+=",
                        children: t("zoom.fit")
                      }
                    ),
                    /* @__PURE__ */ o(
                      B,
                      {
                        "data-testid": "open-button",
                        onSelect: () => {
                          O.updateZoom(e, 1);
                        },
                        "aria-label": t("zoom.100"),
                        shortcut: "Cmd+0",
                        children: t("zoom.100")
                      }
                    )
                  ]
                }
              ) })
            ]
          }
        ),
        /* @__PURE__ */ o(
          T,
          {
            type: "button",
            icon: Li,
            visible: !0,
            title: t("zoom.in"),
            "aria-label": t("zoom.in"),
            onPointerUp: () => {
              O.updateZoom(e, e.viewport.zoom + 0.1);
            },
            className: "zoom-in-button"
          },
          2
        )
      ] })
    }
  );
}, zn = "TRANSPARENT", st = "NO_COLOR", ct = "#FFFFFF", Hn = [
  { name: "color.none", value: st },
  { name: "color.default", value: Be },
  { name: "color.white", value: ct },
  { name: "color.gray", value: "#808080" },
  { name: "color.deepBlue", value: "#1E90FF" },
  { name: "color.red", value: "#FF4500" },
  { name: "color.green", value: "#2ECC71" },
  { name: "color.yellow", value: "#FFD700" },
  { name: "color.purple", value: "#8A2BE2" },
  { name: "color.orange", value: "#FFA500" },
  { name: "color.pastelPink", value: "#FFB3BA" },
  { name: "color.cyan", value: "#00CED1" },
  { name: "color.brown", value: "#8B4513" },
  { name: "color.forestGreen", value: "#228B22" },
  { name: "color.lightGray", value: "#D3D3D3" }
];
function Ji(e) {
  return Math.round((100 - e) / 100 * 255);
}
function Qi(e) {
  return Math.round((1 - e / 255) * 100);
}
function ye(e, t) {
  const r = Ji(100 - t).toString(16).padStart(2, "0");
  return `${e}${r}`;
}
function ve(e) {
  e = e.replace(/^#/, "");
  let t;
  if (e.length === 8)
    t = parseInt(e.slice(6, 8), 16);
  else if (e.length === 4)
    t = parseInt(e.slice(3, 4).repeat(2), 16);
  else
    return 100;
  return 100 - Qi(t);
}
function ea(e) {
  return e !== "none";
}
function se(e) {
  const t = e.replace(/^#/, "").toUpperCase();
  return t.length === 8 ? "#" + t.slice(0, 6) : t.length === 4 ? "#" + t.slice(0, 3) : t.length === 6 || t.length === 3 ? "#" + t : e;
}
function gl(e) {
  return e === zn;
}
function An(e) {
  return e === ct;
}
function _n(e) {
  return e === 0;
}
function Pe(e) {
  return e === 100;
}
function me(e) {
  return e === st;
}
function ta(e) {
  return !e || e === Be;
}
const na = ({
  min: e = 0,
  max: t = 100,
  step: n = 1,
  defaultValue: r = 100,
  disabled: i = !1,
  onChange: a,
  beforeStart: l,
  afterEnd: s
}) => {
  const [c, u] = M(!1), [m, g] = M(r), d = X(0), h = X(null), p = X(null);
  U(() => {
    if (h.current && p.current) {
      const x = h.current.getBoundingClientRect(), S = p.current.getBoundingClientRect();
      d.current = go(
        S.width / 2 / x.width * 100
      );
    }
  }, [p, h]), U(() => {
    g(r);
  }, [r]);
  const f = ft(
    er(
      (x) => {
        if (h.current && p.current) {
          const S = h.current.getBoundingClientRect(), C = x.clientX - S.left;
          let v = Math.min(Math.max(C / S.width, 0), 1);
          v >= (100 - d.current) / 100 ? v = 1 : v <= d.current / 100 && (v = 0);
          const E = Math.round(v * (t - e) / n) * n + e;
          g(E), a && a(E);
        }
      },
      50,
      { leading: !0, trailing: !0 }
    ),
    [e, t, n, a]
  ), y = ft(() => {
    const x = (C) => {
      u(!0), f(C);
    }, S = () => {
      document.removeEventListener("pointermove", x), document.removeEventListener("pointerup", S), s && s(), setTimeout(() => {
        u(!1);
      }, 0);
    };
    document.addEventListener("pointermove", x), document.addEventListener("pointerup", S);
  }, [f]);
  let k = (m - e) / (t - e) * 100;
  return k >= 100 - d.current && (k = 100 - d.current), k <= d.current && (k = d.current), /* @__PURE__ */ o("div", { className: P("slider-container", { disabled: i }), children: /* @__PURE__ */ w(
    "div",
    {
      ref: h,
      className: "slider-track",
      onClick: (x) => {
        i || c || f(x);
      },
      onPointerDown: (x) => {
        x.preventDefault(), !i && (l && l(), y());
      },
      children: [
        /* @__PURE__ */ o(
          "div",
          {
            className: "slider-range",
            style: {
              width: `${k}%`
            }
          }
        ),
        /* @__PURE__ */ o(
          "div",
          {
            ref: p,
            className: "slider-thumb",
            style: {
              left: `${k}%`
            }
          }
        )
      ]
    }
  ) });
}, St = at(Hn, 4), dt = de.forwardRef((e, t) => {
  const n = N(), { t: r } = D(), { currentColor: i, onColorChange: a, onOpacityChange: l } = e, [s, c] = M(
    i && se(i) || St[0][0].value
  ), [u, m] = M(() => {
    const g = i && ve(i);
    return qe(g) ? 100 : g;
  });
  return /* @__PURE__ */ w(z.Col, { gap: 3, children: [
    /* @__PURE__ */ o(
      na,
      {
        step: 5,
        defaultValue: u,
        onChange: (g) => {
          m(g), l(g);
        },
        beforeStart: () => {
          ht.set(n, !0), po.setSplittingOnce(n, !0);
        },
        afterEnd: () => {
          ht.set(n, !1);
        },
        disabled: s === Hn[0].value
      }
    ),
    /* @__PURE__ */ o(z.Col, { gap: 2, children: St.map((g, d) => /* @__PURE__ */ o(z.Row, { gap: 2, children: g.map((h) => /* @__PURE__ */ w(
      "button",
      {
        className: `color-select-item ${s === h.value ? "active" : ""} ${me(h.value) ? "no-color" : ""}`,
        style: {
          backgroundColor: me(h.value) ? zn : h.value,
          color: ta(h.value) ? ct : Be
        },
        onClick: () => {
          c(h.value), h.value === st && m(100), a(h.value);
        },
        title: r(h.name || "color.unknown"),
        "aria-label": r(h.name || "color.unknown"),
        children: [
          me(h.value) && Si,
          s === h.value && Ti
        ]
      },
      h.value
    )) }, d)) })
  ] });
}), Un = (e, t) => ee.isMindElement(e, t) || R.isDrawElement(t) && Qt(t) || Je(e, t), Kn = (e, t) => {
  let n = t.fill;
  return n || (ee.isMindElement(e, t) && (n = Yo(e, t)), (R.isDrawElement(t) || R.isCustomGeometryElement(e, t)) && (n = Ao(e, t))), n;
}, Wn = (e, t) => {
  let n = t.strokeColor;
  return n || (ee.isMindElement(e, t) && (n = on(e, t)), (R.isDrawElement(t) || R.isCustomGeometryElement(e, t)) && (n = en(e, t))), n;
}, pl = (e, t) => tt(t).color, oa = (e, t) => {
  fe.setFillColor(e, null, {
    getMemorizeKey: be,
    callback: (n, r) => {
      if (!Un(e, n))
        return;
      const i = Kn(e, n);
      if (!ea(i))
        return;
      const a = se(i), l = Pe(t) ? a : ye(a, t);
      te.setNode(e, { fill: l }, r);
    }
  });
}, ra = (e, t) => {
  fe.setFillColor(e, null, {
    getMemorizeKey: be,
    callback: (n, r) => {
      if (!Un(e, n))
        return;
      const i = Kn(e, n), a = ve(i);
      me(t) ? te.setNode(e, { fill: null }, r) : qe(a) || Pe(a) ? te.setNode(e, { fill: t }, r) : te.setNode(
        e,
        { fill: ye(t, a) },
        r
      );
    }
  });
}, ia = (e, t) => {
  fe.setStrokeColor(e, null, {
    getMemorizeKey: be,
    callback: (n, r) => {
      const i = Wn(e, n), a = se(i), l = Pe(t) ? a : ye(a, t);
      te.setNode(e, { strokeColor: l }, r);
    }
  });
}, aa = (e, t) => {
  fe.setStrokeColor(e, null, {
    getMemorizeKey: be,
    callback: (n, r) => {
      const i = Wn(e, n), a = ve(i);
      me(t) ? te.setNode(e, { strokeColor: null }, r) : qe(a) || Pe(a) ? te.setNode(e, { strokeColor: t }, r) : te.setNode(
        e,
        { strokeColor: ye(t, a) },
        r
      );
    }
  });
}, la = (e, t, n) => {
  const r = ve(t);
  me(n) ? je.setTextColor(e, null) : je.setTextColor(
    e,
    ye(n, r)
  );
}, sa = (e, t, n) => {
  const r = se(t), i = Pe(n) ? r : ye(r, n);
  je.setTextColor(e, i);
}, ca = ({
  board: e,
  currentColor: t,
  fontColorIcon: n,
  title: r
}) => {
  const [i, a] = M(!1), l = b.getBoardContainer(e);
  return /* @__PURE__ */ w(
    q,
    {
      sideOffset: 12,
      open: i,
      onOpenChange: (s) => {
        a(s);
      },
      placement: "top",
      children: [
        /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
          T,
          {
            className: P("property-button"),
            selected: i,
            visible: !0,
            icon: n,
            type: "button",
            title: r,
            "aria-label": r,
            onPointerUp: () => {
              a(!i);
            }
          }
        ) }),
        /* @__PURE__ */ o(Q, { container: l, children: /* @__PURE__ */ o(
          Z,
          {
            padding: 4,
            className: P(`${oe}`),
            children: /* @__PURE__ */ o(
              dt,
              {
                onColorChange: (s) => {
                  la(
                    e,
                    t || s,
                    s
                  );
                },
                onOpacityChange: (s) => {
                  t && sa(e, t, s);
                },
                currentColor: t
              }
            )
          }
        ) })
      ]
    }
  );
}, da = ({
  board: e,
  currentColor: t,
  currentStyle: n,
  title: r,
  hasStrokeStyle: i,
  children: a
}) => {
  const [l, s] = M(!1), c = t && se(t), u = t ? ve(t) : 100, m = b.getBoardContainer(e), { t: g } = D(), d = _n(u) ? Ei : An(c) ? Di : void 0, h = (p) => {
    fe.setStrokeStyle(e, p, { getMemorizeKey: be });
  };
  return /* @__PURE__ */ w(
    q,
    {
      sideOffset: 12,
      open: l,
      onOpenChange: (p) => {
        s(p);
      },
      placement: "top",
      children: [
        /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
          T,
          {
            className: P("property-button"),
            visible: !0,
            icon: d,
            type: "button",
            title: r,
            "aria-label": r,
            onPointerUp: () => {
              s(!l);
            },
            children: !d && a
          }
        ) }),
        /* @__PURE__ */ o(Q, { container: m, children: /* @__PURE__ */ o(
          Z,
          {
            padding: 4,
            className: P(
              `${oe}`,
              "stroke-setting",
              { "has-stroke-style": i }
            ),
            children: /* @__PURE__ */ w(z.Col, { children: [
              i && /* @__PURE__ */ w(z.Row, { className: P("stroke-style-picker"), children: [
                /* @__PURE__ */ o(
                  T,
                  {
                    visible: !0,
                    selected: !n || n === ce.solid,
                    icon: Ii,
                    type: "button",
                    title: `${r} — ${g("stroke.solid")}`,
                    "aria-label": `${r} — ${g("stroke.solid")}`,
                    onPointerUp: () => {
                      h(ce.solid);
                    }
                  }
                ),
                /* @__PURE__ */ o(
                  T,
                  {
                    visible: !0,
                    selected: n === ce.dashed,
                    icon: Fi,
                    type: "button",
                    title: `${r} — ${g("stroke.dashed")}`,
                    "aria-label": `${r} — ${g("stroke.dashed")}`,
                    onPointerUp: () => {
                      h(ce.dashed);
                    }
                  }
                ),
                /* @__PURE__ */ o(
                  T,
                  {
                    visible: !0,
                    selected: n === ce.dotted,
                    icon: Oi,
                    type: "button",
                    title: `${r} — ${g("stroke.dotted")}`,
                    "aria-label": `${r} — ${g("stroke.dotted")}`,
                    onPointerUp: () => {
                      h(ce.dotted);
                    }
                  }
                )
              ] }),
              /* @__PURE__ */ o(
                dt,
                {
                  onColorChange: (p) => {
                    aa(e, p);
                  },
                  onOpacityChange: (p) => {
                    ia(e, p);
                  },
                  currentColor: t
                }
              )
            ] })
          }
        ) })
      ]
    }
  );
}, ua = ({
  board: e,
  currentColor: t,
  title: n,
  children: r
}) => {
  const [i, a] = M(!1), l = t && se(t), s = t ? ve(t) : 100, c = b.getBoardContainer(e), u = !l || _n(s) ? Mi : void 0;
  return /* @__PURE__ */ w(
    q,
    {
      sideOffset: 12,
      open: i,
      onOpenChange: (m) => {
        a(m);
      },
      placement: "top",
      children: [
        /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
          T,
          {
            className: P("property-button"),
            visible: !0,
            icon: u,
            type: "button",
            title: n,
            "aria-label": n,
            onPointerUp: () => {
              a(!i);
            },
            children: !u && r
          }
        ) }),
        /* @__PURE__ */ o(Q, { container: c, children: /* @__PURE__ */ o(
          Z,
          {
            padding: 4,
            className: P(`${oe}`),
            children: /* @__PURE__ */ o(
              dt,
              {
                onColorChange: (m) => {
                  ra(e, m);
                },
                onOpacityChange: (m) => {
                  oa(e, m);
                },
                currentColor: t
              }
            )
          }
        ) })
      ]
    }
  );
}, ha = ({
  board: e,
  title: t
}) => {
  const { t: n } = D(), { appState: r, setAppState: i } = V();
  return /* @__PURE__ */ o(
    T,
    {
      className: P("property-button"),
      visible: !0,
      icon: Ui,
      type: "button",
      title: t,
      "aria-label": t,
      onPointerUp: () => {
        const a = ne(e)[0], l = Io(a);
        ue.getLinkElement(l) || ue.wrapLink(l, n("textPlaceholders.link"), ""), setTimeout(() => {
          const u = ue.getLinkElement(l)[0], m = he.toDOMNode(l, u);
          i({
            ...r,
            linkState: {
              editor: l,
              targetDom: m,
              targetElement: u,
              isEditing: !0,
              isHovering: !1,
              isHoveringOrigin: !1
            }
          });
        }, 0);
      }
    }
  );
}, ma = ({
  end: e,
  property: t
}) => {
  const n = N(), { marker: r } = t, { t: i } = D(), a = (l) => {
    fe.setProperty(n, {
      [e]: {
        ...t,
        marker: l
      }
    });
  };
  return /* @__PURE__ */ o(
    Z,
    {
      padding: 2,
      className: P(
        `${oe} ${e === "source" ? "source-arrow-island" : ""} `
      ),
      children: /* @__PURE__ */ w(z.Row, { gap: 1, children: [
        /* @__PURE__ */ o(
          T,
          {
            className: P("property-button"),
            visible: !0,
            icon: bn,
            type: "button",
            title: i("line.none"),
            "aria-label": i("line.none"),
            selected: r === "none",
            onPointerUp: () => {
              a("none");
            }
          }
        ),
        /* @__PURE__ */ o(
          T,
          {
            className: P("property-button"),
            visible: !0,
            icon: Ln,
            type: "button",
            title: i("line.arrow"),
            "aria-label": i("line.arrow"),
            selected: r === "arrow",
            onPointerUp: () => {
              a("arrow");
            }
          }
        )
      ] })
    }
  );
}, Tt = ({
  board: e,
  end: t,
  endProperty: n
}) => {
  const [r, i] = M(!1), a = n == null ? void 0 : n.marker, l = b.getBoardContainer(e), { t: s } = D(), c = `${s(`line.${t}`)} — ${s(`line.${a}`)}`;
  return /* @__PURE__ */ w(
    q,
    {
      sideOffset: 12,
      open: r,
      onOpenChange: (u) => {
        i(u);
      },
      placement: "top",
      children: [
        /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
          T,
          {
            className: P(
              `property-button  ${t === "source" ? "source-arrow-button" : ""}`
            ),
            visible: !0,
            icon: a === "none" ? bn : Ln,
            type: "button",
            title: c,
            "aria-label": c,
            selected: r,
            onPointerUp: () => {
              i(!r);
            }
          }
        ) }),
        /* @__PURE__ */ o(Q, { container: l, children: /* @__PURE__ */ o(ma, { end: t, property: n }) })
      ]
    }
  );
}, ga = () => {
  var h, p;
  const e = N(), { t } = D(), n = ne(e), [r, i] = M(!1), a = X(r), l = n.length > 0 && !_t(e) && !n.some(R.isImage), { viewport: s, selection: c, children: u } = e, { refs: m, floatingStyles: g } = He({
    placement: "right-start",
    middleware: [Qe(32), et()]
  });
  let d = {
    fill: "red"
  };
  if (l && !r) {
    const f = n.some((C) => ya(e, C)) && !b.hasBeenTextEditing(e), y = n.some(
      (C) => Ca(e, C)
    ), k = n.some((C) => Zn(e, C)) && !b.hasBeenTextEditing(e), x = n.some((C) => va(e, C)) && !b.hasBeenTextEditing(e), S = n.every(
      (C) => R.isArrowLine(C)
    );
    d = {
      ...wa(e),
      hasFill: f,
      hasFontColor: y,
      hasStroke: k,
      hasStrokeStyle: x,
      hasText: y,
      isLine: S
    };
  }
  return U(() => {
    if (l) {
      const f = n.length > 0;
      if (!r && f) {
        const y = ne(e), k = fo(e, y, !1), [x, S] = ge.getPoints(k), C = mt(
          e,
          gt(e, x)
        ), v = mt(
          e,
          gt(e, S)
        ), E = v[0] - C[0], F = v[1] - C[1];
        m.setPositionReference({
          getBoundingClientRect() {
            return {
              width: E,
              height: F,
              x: C[0],
              y: C[1],
              top: C[1],
              left: C[0],
              right: C[0] + E,
              bottom: C[1] + F
            };
          }
        });
      }
    }
  }, [s, c, u, r]), U(() => {
    a.current = r;
  }, [r]), U(() => {
    const { pointerUp: f, pointerMove: y } = e;
    return e.pointerMove = (k) => {
      (Ze(e) || We(e)) && !a.current && i(!0), y(k);
    }, e.pointerUp = (k) => {
      a.current && (Ze(e) || We(e)) && i(!1), f(k);
    }, () => {
      e.pointerUp = f, e.pointerMove = y;
    };
  }, [e]), /* @__PURE__ */ o($, { children: l && !r && /* @__PURE__ */ o(
    Z,
    {
      padding: 1,
      className: P("popup-toolbar", oe),
      ref: m.setFloating,
      style: g,
      children: /* @__PURE__ */ w(z.Row, { gap: 1, children: [
        d.hasFontColor && /* @__PURE__ */ o(
          ca,
          {
            board: e,
            currentColor: (h = d.marks) == null ? void 0 : h.color,
            title: t("popupToolbar.fontColor"),
            fontColorIcon: /* @__PURE__ */ o(Ri, { currentColor: (p = d.marks) == null ? void 0 : p.color })
          },
          0
        ),
        d.hasStroke && /* @__PURE__ */ o(
          da,
          {
            board: e,
            currentColor: d.strokeColor,
            currentStyle: d.strokeStyle,
            title: t("popupToolbar.stroke"),
            hasStrokeStyle: d.hasStrokeStyle || !1,
            children: /* @__PURE__ */ o(
              "label",
              {
                className: P("stroke-label", "color-label"),
                style: { borderColor: d.strokeColor }
              }
            )
          },
          1
        ),
        d.hasFill && /* @__PURE__ */ o(
          ua,
          {
            board: e,
            currentColor: d.fill,
            title: t("popupToolbar.fillColor"),
            children: /* @__PURE__ */ o(
              "label",
              {
                className: P("fill-label", "color-label", {
                  "color-white": d.fill && An(se(d.fill))
                }),
                style: { backgroundColor: d.fill }
              }
            )
          },
          2
        ),
        d.hasText && /* @__PURE__ */ o(
          ha,
          {
            board: e,
            title: t("popupToolbar.link")
          },
          3
        ),
        d.isLine && /* @__PURE__ */ w($, { children: [
          /* @__PURE__ */ o(
            Tt,
            {
              board: e,
              end: "source",
              endProperty: d.source
            },
            4
          ),
          /* @__PURE__ */ o(
            Tt,
            {
              board: e,
              end: "target",
              endProperty: d.target
            },
            5
          )
        ] })
      ] })
    }
  ) });
}, pa = (e, t) => {
  const n = tt(t);
  return {
    fill: t.fill,
    strokeColor: on(e, t),
    strokeStyle: tn(e, t),
    marks: n
  };
}, fa = (e, t) => {
  const n = tt(t);
  return {
    fill: t.fill,
    strokeColor: en(e, t),
    strokeStyle: tn(e, t),
    marks: n,
    source: (t == null ? void 0 : t.source) || {},
    target: (t == null ? void 0 : t.target) || {}
  };
}, wa = (e) => {
  const t = ne(e)[0];
  return ee.isMindElement(e, t) ? pa(e, t) : fa(e, t);
}, ya = (e, t) => ee.isMindElement(e, t) || Je(e, t) ? !0 : R.isDrawElement(t) ? R.isShapeElement(t) && !R.isImage(t) && !R.isText(t) && Qt(t) : !1, Zn = (e, t) => ee.isMindElement(e, t) || j.isFreehand(t) ? !0 : R.isDrawElement(t) ? R.isShapeElement(t) && !R.isImage(t) && !R.isText(t) || R.isArrowLine(t) || R.isVectorLine(t) || R.isTable(t) : !1, va = (e, t) => Zn(e, t), Ca = (e, t) => ee.isMindElement(e, t) ? !0 : R.isDrawElement(t) ? _o([t]) : !1, Gn = ({
  icon: e,
  shortcut: t,
  href: n,
  children: r,
  onSelect: i,
  className: a = "",
  selected: l,
  ...s
}) => {
  const c = In(s.onClick, i);
  return /* @__PURE__ */ o(
    "a",
    {
      ...s,
      href: n,
      target: "_blank",
      rel: "noreferrer",
      className: Ve(a, l),
      title: s.title ?? s["aria-label"],
      onClick: c,
      children: /* @__PURE__ */ o(Fn, { icon: e, shortcut: t, children: r })
    }
  );
};
Gn.displayName = "MenuItemLink";
const jn = () => {
  const e = N(), { t } = D();
  return /* @__PURE__ */ o(
    B,
    {
      "data-testid": "save-button",
      onSelect: () => {
        wn(e);
      },
      icon: bi,
      "aria-label": t("menu.saveFile"),
      shortcut: xe("CtrlOrCmd+S"),
      children: t("menu.saveFile")
    }
  );
};
jn.displayName = "SaveToFile";
const $n = () => {
  const e = N(), t = uo(), { t: n } = D(), r = (i, a, l) => {
    e.children = i, e.viewport = a || { zoom: 1 }, e.theme = { themeColorMode: ie.default }, t.update(e.children, {
      board: e,
      parent: e,
      parentG: b.getElementHost(e)
    }), O.fitViewport(e);
  };
  return /* @__PURE__ */ o(
    B,
    {
      "data-testid": "open-button",
      onSelect: () => {
        Dr(e).then((i) => {
          r(i.elements, i.viewport);
        });
      },
      icon: Pi,
      "aria-label": n("menu.open"),
      children: n("menu.open")
    }
  );
};
$n.displayName = "OpenFile";
const Vn = () => {
  const e = N(), t = Le(Ae), { t: n } = D();
  return /* @__PURE__ */ o(
    B,
    {
      icon: ki,
      "data-testid": "image-export-button",
      onSelect: () => {
        Ie(e, !0);
      },
      submenu: /* @__PURE__ */ w(we, { onSelect: () => {
        var i;
        const r = new CustomEvent(pe.MENU_ITEM_SELECT, {
          bubbles: !0,
          cancelable: !0
        });
        (i = t.onSelect) == null || i.call(t, r);
      }, children: [
        /* @__PURE__ */ o(
          B,
          {
            onSelect: () => {
              Ie(e, !0);
            },
            "aria-label": n("menu.exportImage.png"),
            children: n("menu.exportImage.png")
          }
        ),
        /* @__PURE__ */ o(
          B,
          {
            onSelect: () => {
              Ie(e, !1);
            },
            "aria-label": n("menu.exportImage.jpg"),
            children: n("menu.exportImage.jpg")
          }
        )
      ] }),
      shortcut: xe("CtrlOrCmd+Shift+E"),
      "aria-label": n("menu.exportImage"),
      children: n("menu.exportImage")
    }
  );
};
Vn.displayName = "SaveAsImage";
const Yn = () => {
  const { appState: e, setAppState: t } = V(), { t: n } = D();
  return /* @__PURE__ */ o(
    B,
    {
      icon: Re,
      "data-testid": "reset-button",
      onSelect: () => {
        t({
          ...e,
          openCleanConfirm: !0
        });
      },
      shortcut: xe("CtrlOrCmd+Backspace"),
      "aria-label": n("menu.cleanBoard"),
      children: n("menu.cleanBoard")
    }
  );
};
Yn.displayName = "CleanBoard";
const Xn = () => /* @__PURE__ */ o(
  Gn,
  {
    icon: Ci,
    href: "https://github.com/plait-board/drawnix",
    "aria-label": "GitHub",
    children: "GitHub"
  }
);
Xn.displayName = "Socials";
const qn = () => {
  const { language: e, setLanguage: t, t: n } = D(), r = Le(Ae);
  return /* @__PURE__ */ o(
    B,
    {
      icon: kn,
      "data-testid": "language-switcher-button",
      onSelect: () => {
      },
      submenu: /* @__PURE__ */ w(we, { onSelect: () => {
        var a;
        const i = new CustomEvent(pe.MENU_ITEM_SELECT, {
          bubbles: !0,
          cancelable: !0
        });
        (a = r.onSelect) == null || a.call(r, i);
      }, children: [
        /* @__PURE__ */ o(
          B,
          {
            onSelect: () => {
              t("zh");
            },
            "aria-label": n("language.chinese"),
            selected: e === "zh",
            children: n("language.chinese")
          }
        ),
        /* @__PURE__ */ o(
          B,
          {
            onSelect: () => {
              t("en");
            },
            "aria-label": n("language.english"),
            selected: e === "en",
            children: n("language.english")
          }
        ),
        /* @__PURE__ */ o(
          B,
          {
            onSelect: () => {
              t("ru");
            },
            "aria-label": n("language.russian"),
            selected: e === "ru",
            children: n("language.russian")
          }
        ),
        /* @__PURE__ */ o(
          B,
          {
            onSelect: () => {
              t("ar");
            },
            "aria-label": n("language.arabic"),
            selected: e === "ar",
            children: n("language.arabic")
          }
        )
      ] }),
      "aria-label": n("language.switcher"),
      children: n("language.switcher")
    }
  );
};
qn.displayName = "LanguageSwitcherMenu";
const Jn = () => /* @__PURE__ */ o(
  "div",
  {
    style: {
      height: "1px",
      backgroundColor: "var(--color-gray-10)",
      margin: ".5rem 0"
    }
  }
);
Jn.displayName = "MenuSeparator";
const ka = () => {
  const e = N(), { t } = D(), n = b.getBoardContainer(e), r = ne(e), [i, a] = M(!1), l = e.history.undos.length <= 0, s = e.history.redos.length <= 0;
  return /* @__PURE__ */ o(
    Z,
    {
      padding: 1,
      className: P("app-toolbar", oe),
      children: /* @__PURE__ */ w(z.Row, { gap: 1, children: [
        /* @__PURE__ */ w(
          q,
          {
            sideOffset: 12,
            open: i,
            onOpenChange: (c) => {
              a(c);
            },
            placement: "bottom-start",
            children: [
              /* @__PURE__ */ o(J, { asChild: !0, children: /* @__PURE__ */ o(
                T,
                {
                  type: "icon",
                  visible: !0,
                  selected: i,
                  icon: kn,
                  title: t("general.menu"),
                  "aria-label": t("general.menu"),
                  onPointerDown: () => {
                    a(!i);
                  }
                }
              ) }),
              /* @__PURE__ */ o(Q, { container: n, children: /* @__PURE__ */ w(
                we,
                {
                  onSelect: () => {
                    a(!1);
                  },
                  children: [
                    /* @__PURE__ */ o($n, {}),
                    /* @__PURE__ */ o(jn, {}),
                    /* @__PURE__ */ o(Vn, {}),
                    /* @__PURE__ */ o(Yn, {}),
                    /* @__PURE__ */ o(Jn, {}),
                    /* @__PURE__ */ o(qn, {}),
                    /* @__PURE__ */ o(Xn, {})
                  ]
                }
              ) })
            ]
          },
          0
        ),
        /* @__PURE__ */ o(
          T,
          {
            type: "icon",
            icon: Ni,
            visible: !0,
            title: t("general.undo"),
            "aria-label": t("general.undo"),
            onPointerUp: () => {
              e.undo();
            },
            disabled: l
          },
          1
        ),
        /* @__PURE__ */ o(
          T,
          {
            type: "icon",
            icon: Bi,
            visible: !0,
            title: t("general.redo"),
            "aria-label": t("general.redo"),
            onPointerUp: () => {
              e.redo();
            },
            disabled: s
          },
          2
        ),
        r.length > 0 && /* @__PURE__ */ o(
          T,
          {
            className: "duplicate",
            type: "icon",
            icon: zi,
            visible: !0,
            title: t("general.duplicate"),
            "aria-label": t("general.duplicate"),
            onPointerUp: () => {
              wo(e);
            }
          },
          3
        ),
        r.length > 0 && /* @__PURE__ */ o(
          T,
          {
            className: "trash",
            type: "icon",
            icon: Re,
            visible: !0,
            title: t("general.delete"),
            "aria-label": t("general.delete"),
            onPointerUp: () => {
              yo(e);
            }
          },
          4
        )
      ] })
    }
  );
};
var Y = {}, Et;
function xa() {
  if (Et) return Y;
  Et = 1, Object.defineProperty(Y, "__esModule", {
    value: !0
  });
  for (var e = typeof window < "u" && /Mac|iPod|iPhone|iPad/.test(window.navigator.platform), t = {
    alt: "altKey",
    control: "ctrlKey",
    meta: "metaKey",
    shift: "shiftKey"
  }, n = {
    add: "+",
    break: "pause",
    cmd: "meta",
    command: "meta",
    ctl: "control",
    ctrl: "control",
    del: "delete",
    down: "arrowdown",
    esc: "escape",
    ins: "insert",
    left: "arrowleft",
    mod: e ? "meta" : "control",
    opt: "alt",
    option: "alt",
    return: "enter",
    right: "arrowright",
    space: " ",
    spacebar: " ",
    up: "arrowup",
    win: "meta",
    windows: "meta"
  }, r = {
    backspace: 8,
    tab: 9,
    enter: 13,
    shift: 16,
    control: 17,
    alt: 18,
    pause: 19,
    capslock: 20,
    escape: 27,
    " ": 32,
    pageup: 33,
    pagedown: 34,
    end: 35,
    home: 36,
    arrowleft: 37,
    arrowup: 38,
    arrowright: 39,
    arrowdown: 40,
    insert: 45,
    delete: 46,
    meta: 91,
    numlock: 144,
    scrolllock: 145,
    ";": 186,
    "=": 187,
    ",": 188,
    "-": 189,
    ".": 190,
    "/": 191,
    "`": 192,
    "[": 219,
    "\\": 220,
    "]": 221,
    "'": 222
  }, i = 1; i < 20; i++)
    r["f" + i] = 111 + i;
  function a(d, h, p) {
    h && !("byKey" in h) && (p = h, h = null), Array.isArray(d) || (d = [d]);
    var f = d.map(function(x) {
      return c(x, h);
    }), y = function(S) {
      return f.some(function(C) {
        return u(C, S);
      });
    }, k = p == null ? y : y(p);
    return k;
  }
  function l(d, h) {
    return a(d, h);
  }
  function s(d, h) {
    return a(d, { byKey: !0 }, h);
  }
  function c(d, h) {
    var p = h && h.byKey, f = {};
    d = d.replace("++", "+add");
    var y = d.split("+"), k = y.length;
    for (var x in t)
      f[t[x]] = !1;
    var S = !0, C = !1, v = void 0;
    try {
      for (var E = y[Symbol.iterator](), F; !(S = (F = E.next()).done); S = !0) {
        var H = F.value, ut = H.endsWith("?") && H.length > 1;
        ut && (H = H.slice(0, -1));
        var _e = g(H), Se = t[_e];
        if (H.length > 1 && !Se && !n[H] && !r[_e])
          throw new TypeError('Unknown modifier: "' + H + '"');
        (k === 1 || !Se) && (p ? f.key = _e : f.which = m(H)), Se && (f[Se] = ut ? null : !0);
      }
    } catch (co) {
      C = !0, v = co;
    } finally {
      try {
        !S && E.return && E.return();
      } finally {
        if (C)
          throw v;
      }
    }
    return f;
  }
  function u(d, h) {
    for (var p in d) {
      var f = d[p], y = void 0;
      if (f != null && (p === "key" && h.key != null ? y = h.key.toLowerCase() : p === "which" ? y = f === 91 && h.which === 93 ? 91 : h.which : y = h[p], !(y == null && f === !1) && y !== f))
        return !1;
    }
    return !0;
  }
  function m(d) {
    d = g(d);
    var h = r[d] || d.toUpperCase().charCodeAt(0);
    return h;
  }
  function g(d) {
    return d = d.toLowerCase(), d = n[d] || d, d;
  }
  return Y.default = a, Y.isHotkey = a, Y.isCodeHotkey = l, Y.isKeyHotkey = s, Y.parseHotkey = c, Y.compareHotkey = u, Y.toKeyCode = m, Y.toKeyName = g, Y;
}
var re = xa();
const La = (e) => (n) => {
  const { globalKeyDown: r, keyDown: i } = n;
  return n.globalKeyDown = (a) => {
    if (!(a.target instanceof HTMLInputElement || a.target instanceof HTMLTextAreaElement) && (b.getMovingPointInBoard(n) || b.isMovingPointInBoard(n)) && !b.hasBeenTextEditing(n)) {
      if (re.isHotkey(["mod+shift+e"], { byKey: !0 })(a)) {
        Ie(n, !0), a.preventDefault();
        return;
      }
      if (re.isHotkey(["mod+s"], { byKey: !0 })(a)) {
        wn(n), a.preventDefault();
        return;
      }
      if (re.isHotkey(["mod+backspace"])(a) || re.isHotkey(["mod+delete"])(a)) {
        e({
          openCleanConfirm: !0
        }), a.preventDefault();
        return;
      }
      if (re.isHotkey(["mod+u"])(a)) {
        Bn(n), a.preventDefault();
        return;
      }
      if (!a.altKey && !a.metaKey && !a.ctrlKey) {
        if (a.key === "h") {
          O.updatePointerType(n, G.hand), e({ pointer: G.hand }), a.preventDefault();
          return;
        }
        if (a.key === "v") {
          O.updatePointerType(
            n,
            G.selection
          ), e({ pointer: G.selection }), a.preventDefault();
          return;
        }
        if (a.key === "m") {
          A(n, _.dnd), O.updatePointerType(n, Ge.mind), e({ pointer: Ge.mind }), a.preventDefault();
          return;
        }
        if (a.key === "e") {
          A(n, _.drawing), O.updatePointerType(n, W.eraser), e({ pointer: W.eraser }), a.preventDefault();
          return;
        }
        if (a.key === "p") {
          A(n, _.drawing), O.updatePointerType(n, W.feltTipPen), e({ pointer: W.feltTipPen }), a.preventDefault();
          return;
        }
        if (a.key === "a" && !re.isHotkey(["mod+a"])(a) && ne(n).length === 0) {
          A(n, _.drawing), O.updatePointerType(n, le.straight), e({ pointer: le.straight }), a.preventDefault();
          return;
        }
        if (a.key === "r" || a.key === "o" || a.key === "t") {
          const s = {
            r: K.rectangle,
            o: K.ellipse,
            t: K.text
          };
          s[a.key] === K.text ? A(n, _.dnd) : A(n, _.drawing), O.updatePointerType(n, s[a.key]), e({ pointer: s[a.key] }), a.preventDefault();
          return;
        }
      }
    }
    r(a);
  }, n.keyDown = (a) => {
    if (re.isHotkey(["mod+z"], { byKey: !0 })(a)) {
      n.undo(), a.preventDefault();
      return;
    }
    if (re.isHotkey(["mod+shift+z"], { byKey: !0 })(a)) {
      n.redo(), a.preventDefault();
      return;
    }
    i(a);
  }, n;
};
function Dt() {
  return [W.feltTipPen, W.eraser];
}
const It = (e, t) => ({
  id: ko(),
  type: "freehand",
  shape: e,
  points: t
}), Qn = (e, t, n) => {
  const r = vo(e, n, t) || n, i = t.points;
  return Ko(t.points) ? Co(r, i) || yt(i, r) : yt(i, r);
}, ba = (e, t, n) => {
  const r = ge.getRectangleByPoints([
    n.anchor,
    n.focus
  ]);
  return Uo(
    r,
    t.points,
    t.angle
  );
}, Ft = (e) => ne(e).filter((t) => j.isFreehand(t)), Pa = (e) => Pn[e].strokeColor, Ma = (e) => Pn[e].fill, Sa = (e, t) => {
  const n = Pa(
    e.theme.themeColorMode
  );
  return t.strokeColor || n;
}, Ta = (e, t) => {
  const n = j.isFreehand(t) && Je(e, t) ? Ma(e.theme.themeColorMode) : Wo.fill;
  return t.fill || n;
};
function Ea(e, t) {
  return Math.exp(-(e * e) / (2 * t * t));
}
function Da(e, t, n) {
  if (e.length < 2) return e;
  const r = Math.floor(n / 2), i = [];
  function a(s) {
    if (s < 0) {
      const c = -s - 1;
      if (c < e.length)
        return [
          2 * e[0][0] - e[c][0],
          2 * e[0][1] - e[c][1]
        ];
    } else if (s >= e.length) {
      const c = 2 * e.length - s - 1;
      if (c >= 0)
        return [
          2 * e[e.length - 1][0] - e[c][0],
          2 * e[e.length - 1][1] - e[c][1]
        ];
    }
    return e[s];
  }
  function l(s) {
    const c = Math.min(s, e.length - 1 - s);
    return Math.min(r, c + Math.floor(r / 2));
  }
  for (let s = 0; s < e.length; s++) {
    let c = 0, u = 0, m = 0;
    const g = l(s);
    for (let d = -g; d <= g; d++) {
      const h = s + d, p = a(h);
      let f = Ea(d, t);
      if (s < r || s >= e.length - r) {
        const y = 1 + 0.5 * (1 - Math.abs(d) / g);
        f *= d === 0 ? y : 1;
      }
      c += p[0] * f, u += p[1] * f, m += f;
    }
    s === 0 || s === e.length - 1 ? i.push([e[s][0], e[s][1]]) : i.push([c / m, u / m]);
  }
  return i;
}
class eo extends Fo {
  draw(t) {
    const n = Zo(t), r = Sa(this.board, t), i = Ta(this.board, t), a = { strokeWidth: n, stroke: r, fill: i, fillStyle: "solid" }, l = b.getRoughSVG(this.board).curve(
      Da(t.points, 1, 3),
      a
    );
    return xo(l, "round"), l;
  }
  canDraw(t) {
    return !0;
  }
}
class Ia extends Oo {
  constructor() {
    super();
  }
  initializeGenerator() {
    this.activeGenerator = Ro(this.board, {
      getRectangle: (t) => ge.getRectangleByPoints(t.points),
      getStrokeWidth: () => Lo,
      getStrokeOpacity: () => 1,
      hasResizeHandle: () => No(this.board, this.element)
    }), this.generator = new eo(this.board);
  }
  initialize() {
    super.initialize(), this.initializeGenerator(), this.generator.processDrawing(this.element, this.getElementG());
  }
  onContextChanged(t, n) {
    t.element !== n.element || t.hasThemeChanged ? (this.generator.processDrawing(this.element, this.getElementG()), this.activeGenerator.processDrawing(
      this.element,
      b.getActiveHost(this.board),
      {
        selected: this.selected
      }
    )) : (t.selected !== n.selected || t.selected) && this.activeGenerator.processDrawing(
      this.element,
      b.getActiveHost(this.board),
      {
        selected: this.selected
      }
    );
  }
  destroy() {
    var t;
    super.destroy(), (t = this.activeGenerator) == null || t.destroy();
  }
}
class Fa {
  constructor(t = {}) {
    this.defaultOptions = {
      smoothing: 0.65,
      velocityWeight: 0.2,
      curvatureWeight: 0.3,
      minDistance: 0.2,
      // 降低最小距离阈值
      maxPoints: 8,
      pressureSensitivity: 0.5,
      tiltSensitivity: 0.3,
      velocityThreshold: 800,
      samplingRate: 5
      // 降低采样间隔
    }, this.points = [], this.lastProcessedTime = 0, this.movingAverageVelocity = [], this.velocityWindowSize = 3, this.options = { ...this.defaultOptions, ...t };
  }
  process(t, n = {}) {
    const r = n.timestamp ?? Date.now();
    if (this.points.length === 0) {
      const c = { point: t, timestamp: r, ...n };
      return this.points.push(c), this.lastProcessedTime = r, t;
    }
    if (r - this.lastProcessedTime < this.options.samplingRate && r - this.lastProcessedTime < 2)
      return null;
    const i = {
      point: t,
      timestamp: r,
      ...n
    };
    if (!this.checkDistance(t) && this.points.length > 1 && r - this.lastProcessedTime < 32)
      return null;
    this.updatePoints(i);
    const l = this.calculateDynamicParameters(i), s = this.smooth(t, l);
    return this.lastProcessedTime = r, s;
  }
  reset() {
    this.points = [], this.lastProcessedTime = 0, this.movingAverageVelocity = [];
  }
  updatePoints(t) {
    this.points.push(t), this.points.length > this.options.maxPoints && this.points.shift();
  }
  checkDistance(t) {
    if (this.points.length === 0) return !0;
    const n = this.points[this.points.length - 1].point, r = this.getDistance(n, t);
    let i = this.options.minDistance;
    if (this.movingAverageVelocity.length > 0) {
      const a = this.getAverageVelocity();
      i *= Math.max(0.5, Math.min(1.5, a / 200));
    }
    return r >= i;
  }
  calculateDynamicParameters(t) {
    const n = this.calculateVelocity(t);
    this.updateMovingAverage(n);
    const r = this.getAverageVelocity(), i = { ...this.options };
    if (t.pressure !== void 0) {
      const l = Math.pow(t.pressure, 1.2);
      i.smoothing *= 1 - l * i.pressureSensitivity * 0.8;
    }
    const a = Math.min(r / i.velocityThreshold, 1);
    if (i.velocityWeight = 0.2 + a * 0.3, i.smoothing *= 1 + a * 0.2, t.tiltX !== void 0 && t.tiltY !== void 0) {
      const l = Math.sqrt(t.tiltX ** 2 + t.tiltY ** 2) / 90;
      i.smoothing *= 1 + l * i.tiltSensitivity * 0.7;
    }
    return i;
  }
  smooth(t, n) {
    if (this.points.length < 2) return t;
    const r = this.calculateWeights(n), i = r.reduce((l, s) => l + s, 0);
    if (i === 0) return t;
    const a = [0, 0];
    for (let l = 0; l < this.points.length; l++) {
      const s = r[l] / i;
      a[0] += this.points[l].point[0] * s, a[1] += this.points[l].point[1] * s;
    }
    return a;
  }
  calculateWeights(t) {
    const n = [], r = this.points.length - 1;
    for (let i = 0; i < this.points.length; i++) {
      let a = Math.pow(t.smoothing, (r - i) * 0.8);
      if (i < r) {
        const l = this.getPointVelocity(i);
        a *= 1 + l * t.velocityWeight * 0.8;
      }
      if (i > 0 && i < r) {
        const l = this.getPointCurvature(i);
        a *= 1 + l * t.curvatureWeight * 0.7;
      }
      n.push(a);
    }
    return n;
  }
  // 工具方法保持不变
  getDistance(t, n) {
    return Kt(t[0], t[1], n[0], n[1]);
  }
  calculateVelocity(t) {
    if (this.points.length < 2) return 0;
    const n = this.points[this.points.length - 1], r = this.getDistance(n.point, t.point), i = t.timestamp - n.timestamp;
    return i > 0 ? r / i : 0;
  }
  updateMovingAverage(t) {
    this.movingAverageVelocity.push(t), this.movingAverageVelocity.length > this.velocityWindowSize && this.movingAverageVelocity.shift();
  }
  getAverageVelocity() {
    return this.movingAverageVelocity.length === 0 ? 0 : this.movingAverageVelocity.reduce((t, n) => t + n) / this.movingAverageVelocity.length;
  }
  getPointVelocity(t) {
    if (t >= this.points.length - 1) return 0;
    const n = this.points[t], r = this.points[t + 1], i = this.getDistance(n.point, r.point), a = r.timestamp - n.timestamp;
    return a > 0 ? i / a : 0;
  }
  getPointCurvature(t) {
    if (t <= 0 || t >= this.points.length - 1) return 0;
    const n = this.points[t - 1].point, r = this.points[t].point, i = this.points[t + 1].point, a = this.getDistance(n, r), l = this.getDistance(r, i), s = this.getDistance(n, i), c = (a + l + s) / 2;
    return 4 * Math.sqrt(Math.max(0, c * (c - a) * (c - l) * (c - s))) / (a * l * s + 1e-4);
  }
}
const Oa = (e) => {
  const { pointerDown: t, pointerMove: n, pointerUp: r, globalPointerUp: i, touchStart: a } = e;
  let l = !1, s = !1, c = [], u = null;
  const m = new eo(e), g = new Fa({
    smoothing: 0.7,
    pressureSensitivity: 0.6
  });
  let d = null;
  const h = (p) => {
    if (l) {
      const f = b.getPointer(e);
      s && c.push(c[0]), d = It(f, c);
    }
    d && !p && te.insertNode(e, d, [e.children.length]), m == null || m.destroy(), d = null, l = !1, c = [], g.reset();
  };
  return e.touchStart = (p) => {
    const f = Dt();
    if (b.isInPointer(e, f) && Oe(e))
      return p.preventDefault();
    a(p);
  }, e.pointerDown = (p) => {
    const f = Dt();
    if (b.isInPointer(e, f) && Oe(e)) {
      l = !0, u = [p.x, p.y];
      const k = g.process(u), x = Ce(
        e,
        ke(e, k[0], k[1])
      );
      c.push(x);
    }
    t(p);
  }, e.pointerMove = (p) => {
    if (l && !Fe(e)) {
      const f = [p.x, p.y];
      u && Kt(
        u[0],
        u[1],
        f[0],
        f[1]
      ) < 8 ? s = !0 : s = !1;
      const y = g.process(f);
      if (y) {
        m == null || m.destroy();
        const k = Ce(
          e,
          ke(e, y[0], y[1])
        );
        c.push(k);
        const x = b.getPointer(e);
        d = It(x, c), m.processDrawing(
          d,
          b.getElementTopHost(e)
        );
      }
      return;
    }
    if (Fe(e) && l) {
      h(!0);
      return;
    }
    n(p);
  }, e.pointerUp = (p) => {
    h(), r(p);
  }, e.globalPointerUp = (p) => {
    h(!0), i(p);
  }, e;
}, Ra = (e) => {
  const t = e, { getDeletedFragment: n, buildFragment: r, insertFragment: i } = t;
  return t.getDeletedFragment = (a) => {
    const l = Ft(t);
    return l.length && a.push(...l), n(a);
  }, t.buildFragment = (a, l, s, c) => {
    const u = Ft(t);
    if (u.length) {
      const m = Bo(
        t,
        u,
        l ? [l.x, l.y] : [0, 0]
      );
      a = bo(a, {
        text: "",
        type: Po.elements,
        elements: m
      });
    }
    return r(
      a,
      l,
      s,
      c
    );
  }, t.insertFragment = (a, l, s) => {
    var u;
    const c = (u = a == null ? void 0 : a.elements) == null ? void 0 : u.filter(
      (m) => j.isFreehand(m)
    );
    c && c.length > 0 && zo(t, c, l), i(a, l, s);
  }, t;
}, to = "laser-pointer", Na = (e) => {
  const t = e.backingStorePixelRatio || e.webkitBackingStorePixelRatio || e.mozBackingStorePixelRatio || e.msBackingStorePixelRatio || e.oBackingStorePixelRatio || e.backingStorePixelRatio || 1;
  return (window.devicePixelRatio || 1) / t;
};
class Ba {
  constructor() {
    this.mouseTrack = [], this.mouseMoveHandler = null, this.resizeHandler = null, this.cvsDom = null, this.ctx = null, this.canvasPos = null, this.drawing = !1, this.container = null;
  }
  init(t) {
    this.container = b.getBoardContainer(t).closest(
      ".drawnix"
    ), this.cvsDom = this.container.querySelector(
      `.${to}`
    ), this.ctx = this.cvsDom.getContext("2d"), this.canvasPos = this.cvsDom.getBoundingClientRect(), this.mouseMoveHandler = (n) => {
      if (!this.canvasPos) return;
      const r = n.clientX - this.canvasPos.x, i = n.clientY - this.canvasPos.y;
      this.mouseTrack.push({
        x: r,
        y: i,
        time: Date.now()
      }), this.ctx && this.startDraw();
    }, this.resizeHandler = () => this.setCanvasSize(), this.container.addEventListener("pointermove", this.mouseMoveHandler), window.addEventListener("resize", this.resizeHandler), this.setCanvasSize();
  }
  destroy() {
    this.mouseMoveHandler && this.container && (this.container.removeEventListener("pointermove", this.mouseMoveHandler), this.mouseMoveHandler = null), this.resizeHandler && (window.removeEventListener("resize", this.resizeHandler), this.resizeHandler = null), this.ctx && this.cvsDom && this.ctx.clearRect(0, 0, this.cvsDom.width, this.cvsDom.height), this.cvsDom = null, this.ctx = null, this.canvasPos = null, this.drawing = !1;
  }
  startDraw() {
    this.drawing || (this.drawing = !0, this.draw());
  }
  draw() {
    if (!this.ctx || !this.cvsDom) return;
    this.ctx.clearRect(0, 0, this.cvsDom.width, this.cvsDom.height);
    let t = !1;
    if (this.mouseTrack = tr(this.mouseTrack), this.mouseTrack.length >= 3)
      nr(211, 211, 211), or(180), rr(!0), ir(10), ar(0), lr(0.6), sr(this.ctx, this.mouseTrack), t = !0;
    else {
      const n = this.mouseTrack[this.mouseTrack.length - 1];
      if (!n) return;
      this.ctx.save(), this.ctx.beginPath(), this.ctx.fillStyle = "rgba(211, 211, 211)", this.ctx.arc(n.x, n.y, 5, 0, Math.PI * 2, !1), this.ctx.closePath(), this.ctx.fill(), this.ctx.restore();
    }
    t ? requestAnimationFrame(() => this.draw()) : this.drawing = !1;
  }
  setCanvasSize() {
    if (!this.cvsDom || !this.ctx) return;
    const t = this.cvsDom.getBoundingClientRect(), n = Na(this.ctx);
    this.cvsDom.setAttribute("width", `${t.width * n}px`), this.cvsDom.setAttribute("height", `${t.height * n}px`), this.ctx.scale(n, n), this.canvasPos = this.cvsDom.getBoundingClientRect();
  }
}
const za = (e) => {
  const { pointerDown: t, pointerMove: n, pointerUp: r, globalPointerUp: i, touchStart: a } = e, l = new Ba();
  let s = !1;
  const c = /* @__PURE__ */ new Set(), u = (d) => {
    const h = Ce(
      e,
      ke(e, d[0], d[1])
    );
    e.children.filter(
      (f) => j.isFreehand(f)
    ).forEach((f) => {
      !c.has(f.id) && Qn(e, f, h) && (Mo.getElementG(f).style.opacity = "0.2", c.add(f.id));
    });
  }, m = () => {
    if (c.size > 0) {
      const d = e.children.filter(
        (h) => c.has(h.id)
      );
      d.length > 0 && So.removeElements(e, d);
    }
  }, g = () => {
    s && (m(), s = !1, c.clear(), l.destroy());
  };
  return e.touchStart = (d) => {
    if (b.isInPointer(e, [
      W.eraser
    ]) && Oe(e))
      return d.preventDefault();
    a(d);
  }, e.pointerDown = (d) => {
    if (b.isInPointer(e, [
      W.eraser
    ]) && Oe(e)) {
      s = !0, c.clear();
      const p = [d.x, d.y];
      u(p), l.init(e);
      return;
    }
    t(d);
  }, e.pointerMove = (d) => {
    if (s && !Fe(e)) {
      Wt(e, "with-freehand-erase", () => {
        const h = [d.x, d.y];
        u(h);
      });
      return;
    }
    if (s && Fe(e)) {
      g();
      return;
    }
    n(d);
  }, e.pointerUp = (d) => {
    if (s) {
      g();
      return;
    }
    r(d);
  }, e.globalPointerUp = (d) => {
    if (s) {
      g();
      return;
    }
    i(d);
  }, e;
}, Ha = (e) => {
  const {
    getRectangle: t,
    drawElement: n,
    isHit: r,
    isRectangleHit: i,
    getOneHitElement: a,
    isMovable: l,
    isAlign: s
  } = e;
  return e.drawElement = (c) => j.isFreehand(c.element) ? Ia : n(c), e.getRectangle = (c) => j.isFreehand(c) ? ge.getRectangleByPoints(c.points) : t(c), e.isRectangleHit = (c, u) => j.isFreehand(c) ? ba(e, c, u) : i(c, u), e.isHit = (c, u, m) => j.isFreehand(c) ? Qn(e, c, u) : r(c, u, m), e.getOneHitElement = (c) => c.every((m) => j.isFreehand(m)) ? Go(e, c) : a(c), e.isMovable = (c) => j.isFreehand(c) ? !0 : l(c), e.isAlign = (c) => j.isFreehand(c) ? !0 : s(c), e.setPluginOptions(
    jo,
    { customGeometryTypes: [Mn] }
  ), za(Ra(Oa(e)));
}, Aa = () => {
  const e = N(), { t } = D(), n = e.theme;
  return /* @__PURE__ */ o(
    Z,
    {
      padding: 1,
      className: P("theme-toolbar", oe),
      children: /* @__PURE__ */ w(
        "select",
        {
          onChange: (r) => {
            const i = r.target.value;
            O.updateThemeColor(e, i);
          },
          value: n.themeColorMode,
          children: [
            /* @__PURE__ */ o("option", { value: "default", children: t("theme.default") }),
            /* @__PURE__ */ o("option", { value: "colorful", children: t("theme.colorful") }),
            /* @__PURE__ */ o("option", { value: "soft", children: t("theme.soft") }),
            /* @__PURE__ */ o("option", { value: "retro", children: t("theme.retro") }),
            /* @__PURE__ */ o("option", { value: "dark", children: t("theme.dark") }),
            /* @__PURE__ */ o("option", { value: "starry", children: t("theme.starry") })
          ]
        }
      )
    }
  );
}, no = /* @__PURE__ */ new WeakMap(), Ot = (e) => !!no.get(e), oo = (e, t) => {
  no.set(e, t);
}, _a = (e) => (n) => {
  const { pointerDown: r } = n;
  return n.pointerDown = (i) => {
    pt(i) && !Ot(n) && (oo(n, !0), e({ isPencilMode: !0 })), !(Ot(n) && !pt(i)) && r(i);
  }, n;
}, Ua = () => {
  const e = N(), { appState: t, setAppState: n } = V();
  return /* @__PURE__ */ o($, { children: t.isPencilMode && /* @__PURE__ */ o("div", { className: "pencil-mode-toolbar", children: /* @__PURE__ */ o(
    T,
    {
      type: "button",
      visible: !0,
      title: "X Pencil",
      "aria-label": "Arrow",
      label: "Pencil X",
      onPointerDown: () => {
        n({ ...t, isPencilMode: !1 }), oo(e, !1);
      }
    }
  ) }) });
};
function Ka({
  initialOpen: e = !1,
  open: t,
  onOpenChange: n
} = {}) {
  const [r, i] = I.useState(e), [a, l] = I.useState(), [s, c] = I.useState(), u = t ?? r, m = n ?? i, g = He({
    open: u,
    onOpenChange: m
  }), d = g.context, h = dn(d, {
    enabled: t == null
  }), p = un(d, { outsidePressEvent: "mousedown" }), f = hn(d), y = mn([h, p, f]);
  return I.useMemo(
    () => ({
      open: u,
      setOpen: m,
      ...y,
      ...g,
      labelId: a,
      descriptionId: s,
      setLabelId: l,
      setDescriptionId: c
    }),
    [u, m, y, g, a, s]
  );
}
const ro = I.createContext(null), Me = () => {
  const e = I.useContext(ro);
  if (e == null)
    throw new Error("Dialog components must be wrapped in <Dialog />");
  return e;
};
function Ye({
  children: e,
  ...t
}) {
  const n = Ka(t);
  return /* @__PURE__ */ o(ro.Provider, { value: n, children: e });
}
I.forwardRef(function({ children: t, asChild: n = !1, ...r }, i) {
  const a = Me(), l = t.ref, s = ze([a.refs.setReference, i, l]);
  return n && I.isValidElement(t) ? I.cloneElement(
    t,
    a.getReferenceProps({
      ref: s,
      ...r,
      ...t.props,
      "data-state": a.open ? "open" : "closed"
    })
  ) : /* @__PURE__ */ o(
    "button",
    {
      ref: s,
      "data-state": a.open ? "open" : "closed",
      ...a.getReferenceProps(r),
      children: t
    }
  );
});
const Xe = I.forwardRef(function(t, n) {
  const { context: r, ...i } = Me(), a = ze([i.refs.setFloating, n]);
  return r.open ? /* @__PURE__ */ o(sn, { root: t.container, children: /* @__PURE__ */ o(Qo, { className: "Dialog-overlay", lockScroll: !0, children: /* @__PURE__ */ o(cn, { context: r, children: /* @__PURE__ */ o(
    "div",
    {
      ref: a,
      "aria-labelledby": i.labelId,
      "aria-describedby": i.descriptionId,
      ...i.getFloatingProps(t),
      children: t.children
    }
  ) }) }) }) : null;
});
I.forwardRef(function({ children: t, ...n }, r) {
  const { setLabelId: i } = Me(), a = gn();
  return I.useLayoutEffect(() => (i(a), () => i(void 0)), [a, i]), /* @__PURE__ */ o("h2", { ...n, ref: r, id: a, children: t });
});
I.forwardRef(function({ children: t, ...n }, r) {
  const { setDescriptionId: i } = Me(), a = gn();
  return I.useLayoutEffect(() => (i(a), () => i(void 0)), [a, i]), /* @__PURE__ */ o("p", { ...n, ref: r, id: a, children: t });
});
I.forwardRef(function(t, n) {
  const { setOpen: r } = Me();
  return /* @__PURE__ */ o("button", { type: "button", ...t, ref: n, onClick: () => r(!1) });
});
const io = ({ children: e }) => /* @__PURE__ */ o("div", { className: "ttd-dialog-panels", children: e }), Ne = ({
  label: e,
  children: t,
  panelAction: n,
  panelActionDisabled: r = !1,
  onTextSubmitInProgress: i,
  renderTopRight: a,
  renderSubmitShortcut: l,
  renderBottomRight: s
}) => /* @__PURE__ */ w("div", { className: "ttd-dialog-panel", children: [
  /* @__PURE__ */ w("div", { className: "ttd-dialog-panel__header", children: [
    /* @__PURE__ */ o("label", { children: e }),
    a == null ? void 0 : a()
  ] }),
  t,
  /* @__PURE__ */ w(
    "div",
    {
      className: P("ttd-dialog-panel-button-container", {
        invisible: !n
      }),
      style: { display: "flex", alignItems: "center" },
      children: [
        /* @__PURE__ */ o(
          "button",
          {
            className: "ttd-dialog-panel-button drawnix-button ",
            onClick: n && n.action,
            disabled: r || i,
            children: /* @__PURE__ */ w("div", { className: P({ invisible: i }), children: [
              n == null ? void 0 : n.label,
              (n == null ? void 0 : n.icon) && /* @__PURE__ */ o("span", { children: n.icon })
            ] })
          }
        ),
        !r && !i && (l == null ? void 0 : l()),
        s == null ? void 0 : s()
      ]
    }
  )
] }), Rt = {
  CTRL_OR_CMD: To || Ut ? "metaKey" : "ctrlKey",
  ENTER: "Enter"
}, ao = ({
  input: e,
  placeholder: t,
  onChange: n,
  onKeyboardSubmit: r
}) => {
  const i = X(null), a = X(r);
  return a.current = r, U(() => {
    if (!a.current)
      return;
    const l = i.current;
    if (l) {
      const s = (c) => {
        var u;
        c[Rt.CTRL_OR_CMD] && c.key === Rt.ENTER && (c.preventDefault(), (u = a.current) == null || u.call(a));
      };
      return l.addEventListener(pe.KEYDOWN, s), () => {
        l.removeEventListener(pe.KEYDOWN, s);
      };
    }
  }, []), /* @__PURE__ */ o(
    "textarea",
    {
      className: "ttd-dialog-input",
      onChange: n,
      value: e,
      placeholder: t,
      autoFocus: !0,
      ref: i
    }
  );
}, Wa = ({ error: e }) => /* @__PURE__ */ w(
  "div",
  {
    "data-testid": "ttd-dialog-output-error",
    className: "ttd-dialog-output-error",
    children: [
      "Error! ",
      /* @__PURE__ */ o("p", { children: e })
    ]
  }
), lo = ({
  error: e,
  value: t,
  loaded: n
}) => {
  const r = [nn, rn, qt, Cn], i = {
    readonly: !0,
    hideScrollbar: !1,
    disabledScrollOnNonFocus: !0,
    themeColors: an,
    ...hostOptions
  };
  return /* @__PURE__ */ w("div", { className: "ttd-dialog-output-wrapper", children: [
    e && /* @__PURE__ */ o(Wa, { error: e.message }),
    /* @__PURE__ */ o(
      "div",
      {
        style: { opacity: e ? "0.15" : 1 },
        className: "ttd-dialog-output-canvas-container",
        children: /* @__PURE__ */ o(zt, { value: t, options: i, plugins: r, children: /* @__PURE__ */ o(Ht, {}) })
      }
    )
  ] });
}, so = () => /* @__PURE__ */ w("div", { className: "ttd-dialog-submit-shortcut", children: [
  /* @__PURE__ */ o("div", { className: "ttd-dialog-submit-shortcut__key", children: xe("CtrlOrCmd") }),
  /* @__PURE__ */ o("div", { className: "ttd-dialog-submit-shortcut__key", children: xe("Enter") })
] }), Za = `flowchart TD
 A[Christmas] -->|Get money| B(Go shopping)
 B --> C{Let me think}
 C -->|One| D[Laptop]
 C -->|Two| E[iPhone]
 C -->|Three| F[Car]`, Ga = () => {
  const { appState: e, setAppState: t } = V(), { t: n, language: r } = D(), [i, a] = M({
    loaded: !1,
    api: Promise.resolve({
      parseMermaidToDrawnix: async () => ({ elements: [] })
    })
  });
  U(() => {
    (async () => {
      try {
        const y = await Promise.reject(new Error("Mermaid conversion is not part of the hosted editor"));
        a({
          loaded: !0,
          api: Promise.resolve(y)
        });
      } catch (y) {
        console.error("Failed to load mermaid library:", y), d(new Error(n("dialog.error.loadMermaid")));
      }
    })();
  }, []);
  const [l, s] = M(() => Za), [c, u] = M(() => []), m = Vt(l.trim()), [g, d] = M(null), h = N();
  U(() => {
    (async () => {
      try {
        const y = await i.api;
        let k;
        try {
          k = await y.parseMermaidToDrawnix(m);
        } catch {
          k = await y.parseMermaidToDrawnix(
            m.replace(/"/g, "'")
          );
        }
        const { elements: x } = k;
        u(x), d(null);
      } catch (y) {
        d(y);
      }
    })();
  }, [m, i]);
  const p = () => {
    if (!c.length)
      return;
    const f = b.getBoardContainer(h).getBoundingClientRect(), y = [
      f.width / 2,
      f.height / 2
    ], k = h.viewport.zoom, x = Zt(h), S = x[0] + y[0] / k, C = x[1] + y[1] / k, v = c, E = ge.getBoundingRectangle(
      v.filter((H) => !Eo.isGroup(H)).map(
        (H) => ge.getRectangleByPoints(H.points)
      )
    ), F = [
      S - E.width / 2,
      C - E.height / 2
    ];
    h.insertFragment(
      {
        elements: JSON.parse(JSON.stringify(v))
      },
      F,
      Gt.paste
    ), t({ ...e, openDialogType: null });
  };
  return /* @__PURE__ */ w($, { children: [
    /* @__PURE__ */ o("div", { className: "ttd-dialog-desc", children: r === "zh" ? /* @__PURE__ */ w($, { children: [
      n("dialog.mermaid.description"),
      " ",
      /* @__PURE__ */ o(
        "a",
        {
          href: "https://mermaid.js.org/syntax/flowchart.html",
          target: "_blank",
          rel: "noreferrer",
          children: n("dialog.mermaid.flowchart")
        }
      ),
      "、",
      /* @__PURE__ */ o(
        "a",
        {
          href: "https://mermaid.js.org/syntax/sequenceDiagram.html",
          target: "_blank",
          rel: "noreferrer",
          children: n("dialog.mermaid.sequence")
        }
      ),
      " ",
      "和",
      " ",
      /* @__PURE__ */ o(
        "a",
        {
          href: "https://mermaid.js.org/syntax/classDiagram.html",
          target: "_blank",
          rel: "noreferrer",
          children: n("dialog.mermaid.class")
        }
      ),
      n("dialog.mermaid.otherTypes")
    ] }) : /* @__PURE__ */ w($, { children: [
      n("dialog.mermaid.description"),
      " ",
      /* @__PURE__ */ o(
        "a",
        {
          href: "https://mermaid.js.org/syntax/flowchart.html",
          target: "_blank",
          rel: "noreferrer",
          children: n("dialog.mermaid.flowchart")
        }
      ),
      ",",
      " ",
      /* @__PURE__ */ o(
        "a",
        {
          href: "https://mermaid.js.org/syntax/sequenceDiagram.html",
          target: "_blank",
          rel: "noreferrer",
          children: n("dialog.mermaid.sequence")
        }
      ),
      ",",
      " ",
      /* @__PURE__ */ o(
        "a",
        {
          href: "https://mermaid.js.org/syntax/classDiagram.html",
          target: "_blank",
          rel: "noreferrer",
          children: n("dialog.mermaid.class")
        }
      ),
      n("dialog.mermaid.otherTypes")
    ] }) }),
    /* @__PURE__ */ w(io, { children: [
      /* @__PURE__ */ o(Ne, { label: n("dialog.mermaid.syntax"), children: /* @__PURE__ */ o(
        ao,
        {
          input: l,
          placeholder: n("dialog.mermaid.placeholder"),
          onChange: (f) => s(f.target.value),
          onKeyboardSubmit: () => {
            p();
          }
        }
      ) }),
      /* @__PURE__ */ o(
        Ne,
        {
          label: n("dialog.mermaid.preview"),
          panelAction: {
            action: () => {
              p();
            },
            label: n("dialog.mermaid.insert")
          },
          renderSubmitShortcut: () => /* @__PURE__ */ o(so, {}),
          children: /* @__PURE__ */ o(
            lo,
            {
              value: c,
              loaded: i.loaded,
              error: g
            }
          )
        }
      )
    ] })
  ] });
}, ja = () => {
  const { appState: e, setAppState: t } = V(), { t: n, language: r } = D(), [i, a] = M({
    loaded: !1,
    api: Promise.resolve({
      parseMarkdownToDrawnix: (f, y) => null
    })
  });
  U(() => {
    (async () => {
      try {
        const y = await Promise.reject(new Error("Markdown conversion requires a separate host import workflow"));
        a({
          loaded: !0,
          api: Promise.resolve(y)
        });
      } catch (y) {
        console.error("Failed to load mermaid library:", y), d(new Error(n("dialog.error.loadMermaid")));
      }
    })();
  }, []);
  const [l, s] = M(() => n("markdown.example")), [c, u] = M(() => []), m = Vt(l.trim()), [g, d] = M(null), h = N();
  U(() => {
    s(n("markdown.example"));
  }, [r]), U(() => {
    (async () => {
      try {
        const y = await i.api;
        let k;
        try {
          k = await y.parseMarkdownToDrawnix(m);
        } catch {
          k = await y.parseMarkdownToDrawnix(
            m.replace(/"/g, "'")
          );
        }
        const x = k;
        x.points = [[0, 0]], x && (u([x]), d(null));
      } catch (y) {
        d(y);
      }
    })();
  }, [m, i]);
  const p = () => {
    if (!c.length)
      return;
    const f = b.getBoardContainer(h).getBoundingClientRect(), y = [
      f.width / 4,
      f.height / 2 - 20
    ], k = h.viewport.zoom, x = Zt(h), S = x[0] + y[0] / k, C = x[1] + y[1] / k, v = c;
    h.insertFragment(
      {
        elements: JSON.parse(JSON.stringify(v))
      },
      [S, C],
      Gt.paste
    ), t({ ...e, openDialogType: null });
  };
  return /* @__PURE__ */ w($, { children: [
    /* @__PURE__ */ o("div", { className: "ttd-dialog-desc", children: n("dialog.markdown.description") }),
    /* @__PURE__ */ w(io, { children: [
      /* @__PURE__ */ o(Ne, { label: n("dialog.markdown.syntax"), children: /* @__PURE__ */ o(
        ao,
        {
          input: l,
          placeholder: n("dialog.markdown.placeholder"),
          onChange: (f) => s(f.target.value),
          onKeyboardSubmit: () => {
            p();
          }
        }
      ) }),
      /* @__PURE__ */ o(
        Ne,
        {
          label: n("dialog.markdown.preview"),
          panelAction: {
            action: () => {
              p();
            },
            label: n("dialog.markdown.insert")
          },
          renderSubmitShortcut: () => /* @__PURE__ */ o(so, {}),
          children: /* @__PURE__ */ o(
            lo,
            {
              value: c,
              loaded: i.loaded,
              error: g
            }
          )
        }
      )
    ] })
  ] });
}, $a = ({ container: e }) => {
  const { appState: t, setAppState: n } = V();
  return /* @__PURE__ */ w($, { children: [
    /* @__PURE__ */ o(
      Ye,
      {
        open: t.openDialogType === ae.mermaidToDrawnix,
        onOpenChange: (r) => {
          n({
            ...t,
            openDialogType: r ? ae.mermaidToDrawnix : null
          });
        },
        children: /* @__PURE__ */ o(Xe, { className: "Dialog ttd-dialog", container: e, children: /* @__PURE__ */ o(Ga, {}) })
      }
    ),
    /* @__PURE__ */ o(
      Ye,
      {
        open: t.openDialogType === ae.markdownToDrawnix,
        onOpenChange: (r) => {
          n({
            ...t,
            openDialogType: r ? ae.markdownToDrawnix : null
          });
        },
        children: /* @__PURE__ */ o(Xe, { className: "Dialog ttd-dialog", container: e, children: /* @__PURE__ */ o(ja, {}) })
      }
    )
  ] });
}, Va = ({
  container: e
}) => {
  const { appState: t, setAppState: n } = V(), { t: r } = D(), i = N();
  return /* @__PURE__ */ o(
    Ye,
    {
      open: t.openCleanConfirm,
      onOpenChange: (a) => {
        n({ ...t, openCleanConfirm: a });
      },
      children: /* @__PURE__ */ w(Xe, { className: "clean-confirm", container: e, children: [
        /* @__PURE__ */ o("h2", { className: "clean-confirm__title", children: r("cleanConfirm.title") }),
        /* @__PURE__ */ o("p", { className: "clean-confirm__description", children: r("cleanConfirm.description") }),
        /* @__PURE__ */ w("div", { className: "clean-confirm__actions", children: [
          /* @__PURE__ */ o(
            "button",
            {
              className: "clean-confirm__button clean-confirm__button--cancel",
              onClick: () => {
                n({ ...t, openCleanConfirm: !1 });
              },
              children: r("cleanConfirm.cancel")
            }
          ),
          /* @__PURE__ */ o(
            "button",
            {
              className: "clean-confirm__button clean-confirm__button--ok",
              autoFocus: !0,
              onClick: () => {
                i.deleteFragment(i.children), n({ ...t, openCleanConfirm: !1 });
              },
              children: r("cleanConfirm.ok")
            }
          )
        ] })
      ] })
    }
  );
}, Nt = (e) => {
  const { appState: t } = e;
  return t && t.linkState && t.linkState.isHovering;
}, Bt = (e) => {
  const { appState: t } = e;
  return t && t.linkState && t.linkState.isEditing;
}, Ya = (e) => (n) => {
  const { pointerMove: r } = n;
  let i = null, a = null;
  return n.pointerMove = (l) => {
    (b.isPointer(n, G.selection) || b.isPointer(n, G.hand)) && !Ze(n) && !Xt(n) && !Nt(n) && !Bt(n) && Wt(n, "with-text-link", () => {
      const s = l.target.closest(
        ".plait-board-link"
      );
      if (s && s !== i) {
        const c = s.closest(
          ".plait-text-container"
        ), u = he.toSlateNode(
          void 0,
          c
        ), m = he.toSlateNode(
          void 0,
          s
        );
        i = s, e({
          linkState: {
            targetDom: s,
            targetElement: m,
            editor: u,
            isEditing: !1,
            isHovering: !1,
            isHoveringOrigin: !0
          }
        }), clearTimeout(a);
      } else
        !s && i && (a = setTimeout(() => {
          !Nt(n) && !Bt(n) && e({
            linkState: null
          });
        }, 300), i = null);
    }), r(l);
  }, n;
}, Xa = () => {
  var y, k, x, S;
  const { t: e } = D(), [t, n] = M(""), { appState: r, setAppState: i } = V(), a = N(), { refs: l, floatingStyles: s } = He({
    placement: "top",
    middleware: [Qe(20), et()]
  }), c = r.linkState, u = ((y = r.linkState) == null ? void 0 : y.targetDom) || null, m = ((k = r.linkState) == null ? void 0 : k.isEditing) || !1, g = ((x = r.linkState) == null ? void 0 : x.isHoveringOrigin) || !1, d = ((S = r.linkState) == null ? void 0 : S.isHovering) || !1, h = m || g || d, p = X(r.linkState);
  U(() => {
    p.current = r.linkState, r.linkState ? n(r.linkState.targetElement.url) : n("");
  }, [r.linkState]), U(() => {
    if (u) {
      const C = u.getBoundingClientRect();
      l.setPositionReference({
        getBoundingClientRect() {
          return {
            x: C.x,
            y: C.y,
            width: C.width,
            height: C.height,
            top: C.y,
            left: C.x,
            right: C.x + C.width,
            bottom: C.y + C.height
          };
        }
      });
    }
  }, [a.viewport, u]), U(() => {
    const C = (v) => {
      if (l.floating.current && !l.floating.current.contains(v.target)) {
        if (p.current) {
          const E = ue.getLinkElement(
            p.current.editor
          );
          E && !E[0].url.trim() && ue.unwrapLink(p.current.editor);
        }
        i({
          ...r,
          linkState: null
        });
      }
    };
    return document.addEventListener("mousedown", C), () => {
      document.removeEventListener("mousedown", C);
    };
  }, []);
  const f = () => {
    if (t !== c.targetElement.url) {
      const v = c.editor, E = c.targetElement, F = he.findPath(v, E);
      Ue.setNodes(v, { url: t }, { at: F });
    }
    const C = ue.getLinkElement(c.editor);
    i({
      ...r,
      linkState: {
        ...r.linkState,
        targetElement: C[0],
        isEditing: !1,
        isHoveringOrigin: !0
      }
    });
  };
  return h && /* @__PURE__ */ o(
    Z,
    {
      ref: l.setFloating,
      style: s,
      padding: 1,
      className: P("link-popup"),
      onPointerEnter: () => {
        d || i({
          ...r,
          linkState: {
            ...r.linkState,
            isHovering: !0
          }
        });
      },
      onPointerLeave: () => {
        m || i({
          ...r,
          linkState: {
            ...r.linkState,
            isHovering: !1
          }
        });
      },
      children: /* @__PURE__ */ o(z.Row, { gap: 1, align: "center", children: m ? /* @__PURE__ */ w($, { children: [
        /* @__PURE__ */ o(
          "input",
          {
            type: "text",
            value: t,
            onChange: (C) => {
              n(C.target.value);
            },
            onKeyDown: (C) => {
              C.key === "Enter" && f();
            },
            className: "link-popup__input",
            autoFocus: !0
          }
        ),
        /* @__PURE__ */ o(
          T,
          {
            type: "icon",
            visible: !0,
            icon: Re,
            title: e("popupLink.delLink"),
            "aria-label": e("popupLink.delLink"),
            onPointerDown: () => {
              const C = c.editor, v = c.targetElement, E = he.findPath(C, v);
              Ue.unwrapNodes(C, {
                at: E
              }), i({
                ...r,
                linkState: null
              });
            }
          }
        )
      ] }) : /* @__PURE__ */ w($, { children: [
        /* @__PURE__ */ o(
          "a",
          {
            href: t,
            target: "_blank",
            rel: "noopener noreferrer",
            className: "link-popup__link",
            children: t
          }
        ),
        /* @__PURE__ */ o(
          T,
          {
            className: "link-popup__edit",
            type: "icon",
            visible: !0,
            icon: lt,
            title: "Edit link",
            "aria-label": "Edit link",
            onPointerDown: ({ event: C }) => {
              C.preventDefault(), i({
                ...r,
                linkState: {
                  ...r.linkState,
                  isEditing: !0
                }
              });
            }
          }
        ),
        /* @__PURE__ */ o(
          T,
          {
            type: "icon",
            visible: !0,
            icon: Re,
            title: e("popupLink.delLink"),
            "aria-label": e("popupLink.delLink"),
            onPointerDown: () => {
              const C = c.editor, v = c.targetElement, E = he.findPath(C, v);
              Ue.unwrapNodes(C, {
                at: E
              }), i({
                ...r,
                linkState: null
              });
            }
          }
        )
      ] }) })
    }
  );
}, qa = () => {
  const { t: e } = D();
  return /* @__PURE__ */ o("div", { className: "drawnix-tutorial", children: /* @__PURE__ */ o("div", { className: "tutorial-overlay", children: /* @__PURE__ */ w("div", { className: "tutorial-content", children: [
    /* @__PURE__ */ o("h1", { className: "brand-title", children: e("tutorial.title") }),
    /* @__PURE__ */ o("p", { className: "brand-description", children: e("tutorial.description") }),
    /* @__PURE__ */ o("p", { className: "brand-tooltip", children: e("tutorial.dataDescription") }),
    /* @__PURE__ */ w("div", { className: "feature-pointer top-left", children: [
      /* @__PURE__ */ w("svg", { className: "pointer-arrow-svg", width: "130", height: "100", viewBox: "0 0 130 100", children: [
        /* @__PURE__ */ o("defs", { children: /* @__PURE__ */ o("marker", { id: "arrow-left", markerWidth: "10", markerHeight: "10", refX: "0", refY: "3", orient: "auto", markerUnits: "strokeWidth", children: /* @__PURE__ */ o("path", { d: "M0,0 L0,6 L6,3 z", fill: "#888" }) }) }),
        /* @__PURE__ */ o("path", { d: "M 80,70 Q 35,60 15,15", fill: "none", stroke: "#aaa", strokeWidth: "1.5", markerEnd: "url(#arrow-left)" })
      ] }),
      /* @__PURE__ */ o("div", { className: "pointer-content", children: /* @__PURE__ */ o("p", { children: e("tutorial.appToolbar") }) })
    ] }),
    /* @__PURE__ */ w("div", { className: "feature-pointer top-center", children: [
      /* @__PURE__ */ w("svg", { className: "pointer-arrow-svg", width: "100", height: "130", viewBox: "0 0 100 130", children: [
        /* @__PURE__ */ o("defs", { children: /* @__PURE__ */ o("marker", { id: "arrow-top", markerWidth: "10", markerHeight: "10", refX: "0", refY: "3", orient: "auto", markerUnits: "strokeWidth", children: /* @__PURE__ */ o("path", { d: "M0,0 L0,6 L6,3 z", fill: "#888" }) }) }),
        /* @__PURE__ */ o("path", { d: "M 45,90 Q 20,50 45,10", fill: "none", stroke: "#aaa", strokeWidth: "1.5", markerEnd: "url(#arrow-top)" })
      ] }),
      /* @__PURE__ */ o("div", { className: "pointer-content", children: /* @__PURE__ */ o("p", { children: e("tutorial.creationToolbar") }) })
    ] }),
    /* @__PURE__ */ w("div", { className: "feature-pointer bottom-right", children: [
      /* @__PURE__ */ w("svg", { className: "pointer-arrow-svg", width: "180", height: "100", viewBox: "0 0 180 100", children: [
        /* @__PURE__ */ o("defs", { children: /* @__PURE__ */ o("marker", { id: "arrow-right", markerWidth: "10", markerHeight: "10", refX: "0", refY: "3", orient: "auto", markerUnits: "strokeWidth", children: /* @__PURE__ */ o("path", { d: "M0,0 L0,6 L6,3 z", fill: "#888" }) }) }),
        /* @__PURE__ */ o("path", { d: "M 20,25 Q 75,20 105,70", fill: "none", stroke: "#aaa", strokeWidth: "1.5", markerEnd: "url(#arrow-right)" })
      ] }),
      /* @__PURE__ */ o("div", { className: "pointer-content", children: /* @__PURE__ */ o("p", { children: e("tutorial.themeDescription") }) })
    ] })
  ] }) }) });
}, fl = ({
  value: e,
  viewport: t,
  theme: n,
  onChange: r,
  onSelectionChange: i,
  onViewportChange: a,
  onThemeChange: l,
  onValueChange: s,
  afterInit: c,
  tutorial: u = !1,
  hostPlugins = [],
  hostOptions = {},
  hostManaged = false
}) => {
  const m = {
    readonly: !1,
    hideScrollbar: !1,
    disabledScrollOnNonFocus: !1,
    themeColors: an
  }, [g, d] = M(() => {
    const x = new Xo(window.navigator.userAgent);
    return {
      pointer: G.hand,
      isMobile: x.mobile() !== null,
      isPencilMode: !1,
      openDialogType: null,
      openCleanConfirm: !1
    };
  }), [h, p] = M(null);
  h && (h.appState = g);
  const f = (x) => {
    d({
      ...g,
      ...x
    });
  }, y = [
    nn,
    qt,
    rn,
    cr,
    Cn,
    La(f),
    Ha,
    _a(f),
    Ya(f),
    ...hostPlugins
  ], k = X(null);
  return /* @__PURE__ */ o($r, { children: /* @__PURE__ */ o(Dn.Provider, { value: { appState: g, setAppState: d }, children: /* @__PURE__ */ w(
    "div",
    {
      className: P("drawnix", {
        "drawnix--mobile": g.isMobile
      }),
      ref: k,
      children: [
        /* @__PURE__ */ w(
          zt,
          {
            value: e,
            viewport: t,
            theme: n,
            options: m,
            plugins: y,
            onChange: (x) => {
              r && r(x);
            },
            onSelectionChange: i,
            onViewportChange: a,
            onThemeChange: l,
            onValueChange: s,
            children: [
              /* @__PURE__ */ o(
                Ht,
                {
                  afterInit: (x) => {
                    p(x), c && c(x);
                  },
                  children: u && h && b.isPointer(h, G.selection) && /* @__PURE__ */ o(qa, {})
                }
              ),
              hostManaged ? null : /* @__PURE__ */ o(ka, {}),
              /* @__PURE__ */ o(Xi, {}),
              /* @__PURE__ */ o(qi, {}),
              /* @__PURE__ */ o(Aa, {}),
              /* @__PURE__ */ o(ga, {}),
              /* @__PURE__ */ o(Xa, {}),
              /* @__PURE__ */ o(Ua, {}),
              hostManaged ? null : /* @__PURE__ */ o($a, { container: k.current }),
              /* @__PURE__ */ o(Va, { container: k.current })
            ]
          }
        ),
        /* @__PURE__ */ o("canvas", { className: `${to} mouse-course-hidden` })
      ]
    }
  ) }) });
};
export {
  fl as Drawnix,
  $r as I18nProvider,
  Bn as addImage,
  ye as applyOpacityToHex,
  ei as base64ToBlob,
  ti as boardToImage,
  Qr as composeEventHandlers,
  ni as download,
  Kn as getCurrentFill,
  pl as getCurrentFontColor,
  Wn as getCurrentStrokeColor,
  xe as getShortcutKey,
  ve as hexAlphaToOpacity,
  Vr as i18nInsidePlaitHook,
  Un as isClosedElement,
  ta as isDefaultStroke,
  Pe as isFullyOpaque,
  _n as isFullyTransparent,
  me as isNoColor,
  Jr as isPromiseLike,
  gl as isTransparent,
  ea as isValidColor,
  An as isWhite,
  se as removeHexAlpha,
  Ie as saveAsImage,
  at as splitRows,
  D as useI18n
};
