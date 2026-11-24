// Modified by MosaicMind: injected commits/settings, disposable listeners, keyboard HSV and one commit per drag.
/**
 * Copyright (C) 2021 Tencent.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import { hexToRgb, hsvToRgb, rgbToHex, rgbToHsv } from './color.js';

export class BubbleColor {
  /**
   * 定义调色盘每个色块的颜色值
   */
  presetColors = [
    // 蓝色系
    ['#e6f3ff', '#cce7ff', '#99d6ff', '#66c5ff', '#33b4ff', '#0099ff', '#0080e6', '#0066cc', '#004d99', '#003366'],
    // 红色系
    ['#ffe6e6', '#ffcccc', '#ff9999', '#ff6666', '#ff3333', '#ff0000', '#e60000', '#cc0000', '#990000', '#660000'],
    // 橙色系
    ['#fff2e6', '#ffe6cc', '#ffcc99', '#ffb366', '#ff9933', '#ff8000', '#e6730d', '#cc6600', '#995500', '#663300'],
    // 绿色系
    ['#e6ffe6', '#ccffcc', '#99ff99', '#66ff66', '#33ff33', '#00ff00', '#00e600', '#00cc00', '#009900', '#006600'],
    // 灰色系
    ['#fafafa', '#f5f5f5', '#e5e5e5', '#d4d4d4', '#a3a3a3', '#737373', '#525252', '#404040', '#262626', '#171717'],
  ];

  constructor(host, locale, recent, apply) {
    this.host = host;
    this.locale = locale;
    this.readRecent = recent;
    this.apply = apply;
    this.controller = new AbortController();

    // 当前选中的颜色（十六进制格式）
    this.currentColor = '#ff0000';
    // 当前操作类型：'text' 或 'background'
    this.currentType = 'text';

    // HSV色彩空间的三个分量
    this.currentHue = 0; // 色相（0-360度）
    this.currentSaturation = 1; // 饱和度（0-1）
    this.currentBrightness = 1; // 明度（0-1）

    // 当前是否正在拖拽操作，可能的值：'saturation'（饱和度/明度区域）、'hue'（色相条）、''（无拖拽）
    this.isDragging = '';
    // DOM元素缓存
    this.cachedElements = new Map();
    this.recentColors = this.getRecentColors();
    this.init();
    this.initAction();
  }

  init() {
    this.dom = this.getDom();
    this.host.appendChild(this.dom);
  }

  /**
   * 获取并缓存DOM元素，避免重复查询
   * @param {string} selector CSS选择器
   * @returns {HTMLElement|null} DOM元素
   */
  getElement(selector) {
    if (!this.cachedElements.has(selector)) {
      const element = this.dom.querySelector(selector);
      this.cachedElements.set(selector, element);
    }
    return this.cachedElements.get(selector);
  }

  /**
   * 清理DOM元素缓存
   */
  clearElementCache() {
    this.cachedElements.clear();
  }

  getDom() {
    const $colorWrap = this.host.ownerDocument.createElement('div');
    $colorWrap.classList.add('cherry-color-wrap');
    $colorWrap.classList.add('cherry-dropdown');

    $colorWrap.innerHTML = `
      <div class="cherry-color-tabs">
        <div class="cherry-color-tab-group">
          <div class="cherry-color-tab active" data-type="text">${this.locale.colorPickerText}</div>
          <div class="cherry-color-tab" data-type="background">${this.locale.colorPickerBackground}</div>
        </div>
        <div class="cherry-color-clear">${this.locale.colorPickerClear}</div>
      </div>
      ${this.createColorPicker()}
      ${this.createRecentColors()}
      ${this.createPresetColors()}
    `;

    return $colorWrap;
  }

  /**
   * 创建颜色选择器主体区域
   */
  createColorPicker() {
    return `
      <div class="cherry-color-picker">
        <div class="cherry-color-main" style="background: linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%);">
          <div class="cherry-color-saturation" style="background: linear-gradient(to top, #000 0%, transparent 100%), linear-gradient(to right, #fff 0%, transparent 100%);">
            <div class="cherry-color-pointer" style="left: 100%; top: 0%;"></div>
          </div>
        </div>
        <div class="cherry-color-hue-container">
          <div class="cherry-color-hue">
            <div class="cherry-color-hue-pointer" style="left: 0%;"></div>
          </div>
          <div class="cherry-color-preview" style="background-color: #ff0000;"></div>
        </div>
      </div>
    `;
  }

  /**
   * 创建颜色项的通用方法
   * @param {string} color 颜色值
   * @param {boolean} isEmpty 是否为空项
   * @param {string} itemClass 项目类名
   * @returns {string} HTML字符串
   */
  createColorItem(color, isEmpty = false, itemClass = 'cherry-color-item') {
    const emptyClass = isEmpty ? 'cherry-color-recent-empty' : 'cherry-color-recent-item';
    const dataAttr = !isEmpty ? `data-color="${color}" style="background-color: ${color};"` : '';
    return `<div class="${itemClass} ${emptyClass}" ${dataAttr}></div>`;
  }

  /**
   * 创建最近使用颜色区域
   */
  createRecentColors() {
    const recentColorsHTML = this.recentColors.map((color) => this.createColorItem(color)).join('');
    const emptyHTML = Array(Math.max(0, 6 - this.recentColors.length))
      .fill(this.createColorItem('', true))
      .join('');

    return `
      <div class="cherry-color-recent">
        <div class="cherry-color-section-title">${this.locale.colorPickerRecentColors}</div>
        <div class="cherry-color-recent-grid">
          ${recentColorsHTML}${emptyHTML}
        </div>
      </div>
    `;
  }

  /**
   * 创建预设颜色区域
   */
  createPresetColors() {
    const presetsHTML = this.presetColors
      .map(
        (row) =>
          `<div class="cherry-color-preset-row">
          ${row
            .map((color) => this.createColorItem(color, false, 'cherry-color-item cherry-color-preset-item'))
            .join('')}
        </div>`,
      )
      .join('');

    return `
      <div class="cherry-color-presets">
        <div class="cherry-color-section-title">${this.locale.colorPickerPresetColors}</div>
        <div class="cherry-color-preset-grid">
          ${presetsHTML}
        </div>
      </div>
    `;
  }

  initAction() {
    this.setupMouseInteractions();
    this.setupClickHandlers();
  }

  /**
   * 设置鼠标交互事件
   */
  setupMouseInteractions() {
    // 鼠标按下事件：开始颜色选择或拖拽操作
    this.dom.addEventListener('mousedown', (evt) => {
      const { target } = evt;

      if (this.isColorPickerElement(target, 'saturation')) {
        this.handleColorInteraction(evt, 'saturation');
      } else if (this.isColorPickerElement(target, 'hue')) {
        this.handleColorInteraction(evt, 'hue');
      }
    });

    // 鼠标移动事件：处理拖拽过程中的颜色更新
    this.host.ownerDocument.addEventListener('mousemove', (evt) => {
      if (this.isDragging) {
        this.handleColorInteraction(evt, this.isDragging);
      }
    }, { signal: this.controller.signal });

    // 鼠标松开事件：结束拖拽操作
    this.host.ownerDocument.addEventListener('mouseup', () => {
      // 在鼠标松开时，如果之前正在取色，则保存当前颜色为最近使用颜色
      if (this.isDragging) this.updateColorSelection(this.currentColor);
      this.isDragging = '';
    }, { signal: this.controller.signal });
  }

  /**
   * 检查元素是否属于颜色选择器的特定区域
   */
  isColorPickerElement(target, type) {
    const selectors = {
      saturation: ['.cherry-color-saturation', '.cherry-color-pointer'],
      hue: ['.cherry-color-hue', '.cherry-color-hue-pointer'],
    };

    return selectors[type].some((selector) => target.classList.contains(selector.slice(1)) || target.closest(selector));
  }

  /**
   * 处理颜色交互（点击或拖拽）
   */
  handleColorInteraction(evt, type) {
    this.isDragging = type;
    if (type === 'saturation') this.getColorFromPicker(evt);
    else this.getHueFromPicker(evt);
    evt.preventDefault();
  }

  /**
   * 设置点击事件处理器
   */
  setupClickHandlers() {
    this.dom.addEventListener('click', ({ target }) => {
      const targetEl = /** @type {HTMLElement} */ (target);

      // 切换文字/背景颜色选项卡
      if (targetEl.classList.contains('cherry-color-tab')) {
        this.handleTabSwitch(targetEl);
        return;
      }

      // 清除颜色按钮
      if (targetEl.classList.contains('cherry-color-clear')) {
        this.handleClearColor();
        return;
      }

      // 颜色项点击
      if (
        targetEl.classList.contains('cherry-color-preset-item') ||
        targetEl.classList.contains('cherry-color-recent-item')
      ) {
        this.handleColorItemClick(targetEl);
      }
    });
  }

  /**
   * 处理文字颜色/背景颜色切换
   */
  handleTabSwitch(target) {
    this.dom.querySelectorAll('.cherry-color-tab').forEach((tab) => tab.classList.remove('active'));
    target.classList.add('active');
    this.currentType = target.dataset.type;
  }

  /**
   * 处理清除颜色
   */
  handleClearColor() {
    this.apply({ layer: 'clear' });
  }

  /**
   * 处理颜色项点击
   */
  handleColorItemClick(target) {
    const { color } = target.dataset;
    this.setColor(color);
    this.updateColorSelection(color);
  }

  /**
   * 在对应的坐标展示/关闭调色盘
   * @param {object} [options={}]
   * @param {number} [options.left] 调色盘显示的左边距位置（像素）
   * @param {number} [options.top] 调色盘显示的上边距位置（像素）
   * @param {object} [options.$color] 颜色组件实例的引用
   * @param {boolean} [options.forceHide=false] 强制隐藏调色盘。主要用于清除颜色操作后强制关闭面板
   */
  show() {
    this.dom.style.display = 'block';
    this.setColor(this.currentColor);
  }

  dispose() {
    this.controller.abort();
    this.dom.remove();
    this.clearElementCache();
  }

  nudge(part, key) {
    if (part === 'hue') this.currentHue = (this.currentHue + (key === 'ArrowLeft' || key === 'ArrowDown' ? 355 : 5)) % 360;
    else if (key === 'ArrowLeft' || key === 'ArrowRight') this.currentSaturation = Math.max(0, Math.min(1, this.currentSaturation + (key === 'ArrowLeft' ? -.05 : .05)));
    else this.currentBrightness = Math.max(0, Math.min(1, this.currentBrightness + (key === 'ArrowDown' ? -.05 : .05)));
    this.updateColorFromHsv();
  }

  commit() { this.updateColorSelection(this.currentColor); }

  /**
   * 设置颜色并更新HSV值
   */
  setColor(color) {
    this.currentColor = color;
    const rgb = hexToRgb(color);
    // 将RGB转换为HSV色彩空间，便于在颜色选择器中定位
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    this.currentHue = hsv.h; // 色相：0-360度
    this.currentSaturation = hsv.s; // 饱和度：0-1
    this.currentBrightness = hsv.v; // 明度：0-1

    // 更新界面显示
    this.updateColorDisplay(color);
  }

  /**
   * 更新颜色相关的所有显示元素
   * @param {string} color 颜色值
   */
  updateColorDisplay(color) {
    this.currentColor = color;
    // 预览区域和色相条指示点的颜色
    const previewEl = /** @type {HTMLElement} */ (this.getElement('.cherry-color-preview'));
    const previewHuePointer = /** @type {HTMLElement} */ (this.getElement('.cherry-color-hue-pointer'));
    previewHuePointer.style.backgroundColor = color;
    previewEl.style.backgroundColor = color;
    this.updateHueBackground();
    this.updatePointers();
  }

  /**
   * 从HSV值更新当前颜色
   */
  updateColorFromHsv() {
    const rgb = hsvToRgb(this.currentHue, this.currentSaturation, this.currentBrightness);
    this.currentColor = rgbToHex(rgb.r, rgb.g, rgb.b);
    this.updateColorDisplay(this.currentColor);
  }

  /**
   * 从颜色选择器获取颜色
   * 根据鼠标在饱和度/明度区域的位置计算对应的颜色值
   * @param {MouseEvent} e 鼠标事件，用于获取点击位置
   * @returns {string} 计算得到的十六进制颜色值
   */
  getColorFromPicker(e) {
    const saturationEl = this.getElement('.cherry-color-saturation');
    // 获取饱和度/明度选择区域的位置和尺寸
    const rect = saturationEl.getBoundingClientRect();
    // 计算鼠标在区域内的相对位置，并限制在有效范围内
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

    // 将位置转换为饱和度和明度值
    // x轴代表饱和度：左边是0（白色），右边是1（纯色）
    this.currentSaturation = x / rect.width;
    // y轴代表明度：上面是1（亮），下面是0（暗）
    this.currentBrightness = 1 - y / rect.height;

    // 根据新的HSV值计算颜色
    this.updateColorFromHsv();
    return this.currentColor;
  }

  /**
   * 从色相条获取色相值
   * 根据鼠标在色相条上的位置计算对应的色相值
   * @param {MouseEvent} e 鼠标事件，用于获取点击位置
   * @returns {string} 计算得到的十六进制颜色值
   */
  getHueFromPicker(e) {
    const hueEl = this.getElement('.cherry-color-hue');
    // 获取色相条的位置和尺寸
    const rect = hueEl.getBoundingClientRect();
    // 下面的 7px 都是中间指示点带来的偏移量
    // 计算鼠标在色相条上的相对位置，并限制在有效范围内
    const x = Math.max(7, Math.min(rect.width - 7, e.clientX - rect.left));

    // 将位置转换为色相值：0度到360度的范围，映射到有效区域
    this.currentHue = ((x - 7) / (rect.width - 14)) * 360;

    // 根据新的色相值重新计算颜色
    this.updateColorFromHsv();
    return this.currentColor;
  }

  /**
   * 更新颜色选择
   */
  updateColorSelection(color) {
    if (this.apply({ layer: this.currentType, color })) this.saveRecentColor(color);
  }

  /**
   * 更新颜色指针位置
   */
  updatePointers() {
    const pointer = /** @type {HTMLElement} */ (this.getElement('.cherry-color-pointer'));
    const huePointer = /** @type {HTMLElement} */ (this.getElement('.cherry-color-hue-pointer'));

    // 饱和度/明度区域的指针位置
    // 水平位置代表饱和度：0%（左）到100%（右）
    pointer.style.left = `${this.currentSaturation * 100}%`;
    // 垂直位置代表明度：0%（上）到100%（下）
    pointer.style.top = `${(1 - this.currentBrightness) * 100}%`;

    // 色相条指针位置：映射到有效区域（7px到width-7px）
    const hueEl = this.getElement('.cherry-color-hue');
    const rect = hueEl.getBoundingClientRect();
    const effectiveWidth = rect.width - 14; // 减去两端各7px（指示点半径）
    const position = 7 + (this.currentHue / 360) * effectiveWidth;
    huePointer.style.left = `${position}px`;
  }

  /**
   * 更新色相条背景
   */
  updateHueBackground() {
    const saturationEl = this.getElement('.cherry-color-saturation');
    const hueColor = hsvToRgb(this.currentHue, 1, 1);
    const hueHex = rgbToHex(hueColor.r, hueColor.g, hueColor.b);
    saturationEl.parentElement.style.background = `linear-gradient(to right, ${hueHex} 0%, ${hueHex} 100%)`;
  }

  /**
   * 更新最近使用颜色的显示
   */
  updateRecentColorsDisplay() {
    const recentGrid = this.getElement('.cherry-color-recent-grid');
    const recentColorsHTML = this.recentColors.map((color) => this.createColorItem(color)).join('');
    const emptyHTML = Array(Math.max(0, 6 - this.recentColors.length))
      .fill(this.createColorItem('', true))
      .join('');

    recentGrid.innerHTML = `${recentColorsHTML}${emptyHTML}`;
  }

  /**
   * 获取最近使用的颜色
   */
  getRecentColors() {
    return this.readRecent().slice(0, 6).filter(color => /^#[\da-f]{6}$/i.test(color));
  }

  /**
   * 保存最近使用的颜色
   */
  saveRecentColor(color) {
    // 将新颜色添加到列表开头，移除已存在的相同颜色，并限制为最多6个
    this.recentColors = [color, ...this.recentColors.filter((c) => c !== color)].slice(0, 6);
    this.updateRecentColorsDisplay(); // 每次保存后立即刷新显示
  }
}
