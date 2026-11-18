export const markdownDisplayModes = [['source', '源码'], ['split', '分栏'], ['live', '即时编辑'], ['preview', '阅读预览']] as const;
export type DisplayMode = typeof markdownDisplayModes[number][0];
