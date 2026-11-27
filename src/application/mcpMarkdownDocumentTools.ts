import { dispatchVideoCoverTool, videoCoverDescriptors, videoCoverQuery, videoCoverSet } from './mcpVideoCoverTools';
import { markdownInlineColorDescriptor, markdownInlineColorTool, runMarkdownInlineColorTool } from './markdownInlineColorTool';
import { imageStyleDescriptors, imageStyleSetTool, imageStylesTool, runImageStyleSet, runImageStyles } from './markdownImageStyleTool';
import { markdownPinyinDescriptor, markdownPinyinTool, runMarkdownPinyin } from './markdownPinyinTool';
import { markdownHalfWidthDescriptor, markdownHalfWidthTool, runMarkdownHalfWidth } from './markdownHalfWidthTool';
import { formulaTemplateDescriptors, formulaTemplateInsertTool, formulaTemplateListTool, listFormulaTemplates, runFormulaTemplateInsert } from './markdownFormulaTemplateTool';
import { complexTableDescriptors, markdownComplexTableEdit, markdownComplexTableQuery, runComplexTableEdit, runComplexTableQuery } from './markdownComplexTableTool';
import { markdownCodeLanguageDescriptors, markdownCodeLanguageQuery, markdownCodeLanguageSet, runMarkdownCodeLanguageQuery, runMarkdownCodeLanguageSet } from './markdownCodeLanguageTool';
import { markdownTableSizeDescriptor, markdownTableSizeTool, runMarkdownTableSize } from './markdownTableSizeTool';
import { markdownSearchDescriptor, markdownSearchTool, runMarkdownSearchTool } from './markdownSearchTool';
import { markdownTableMoveDescriptor, markdownTableMoveTool, runMarkdownTableMove } from './markdownTableMoveTool';
import { markdownTablePasteDescriptor, markdownTablePasteTool, runMarkdownTablePaste } from './markdownTablePasteTool';
import { markdownTableSortDescriptor, markdownTableSortTool, runMarkdownTableSort } from './markdownTableSortTool';
import { z } from 'zod';
import { resultSchema } from './contracts';
import { toolContent } from './mcpFrame';
import { markdownTaskDescriptors, markdownTaskSetTool, markdownTasksTool, runMarkdownTasks, runMarkdownTaskSet } from './markdownTaskTool';
import { markdownListTextDescriptors, markdownListTextQuery, markdownListTextSet, runMarkdownListTextQuery, runMarkdownListTextSet } from './markdownListTextTool';
import type { createApplicationService } from './service';
import {
  markdownLinkTool,
  markdownLinkQueryTool,
  markdownLinkDescriptors,
  runMarkdownLinkTool,
  runMarkdownLinkQueryTool,
} from './markdownLinkTool';
import { markdownTableChartDescriptors, markdownTableChartInsertTool, markdownTableChartPreviewTool,
  runMarkdownTableChartInsert, runMarkdownTableChartPreview } from './markdownTableChartTool';
import { markdownFormatDescriptor, markdownFormatTool, runMarkdownFormatTool } from './markdownFormatTool';
import { markdownColorDescriptor, markdownColorTool, runMarkdownColorTool } from './markdownColorTool';
import { markdownTableDescriptor, markdownTableTool, runMarkdownTableTool } from './markdownTableTool';
import {
  markdownTableQueryDescriptor,
  markdownTableQueryTool,
  runMarkdownTableQueryTool,
} from './markdownTableQueryTool';
import { markdownImageDescriptor, markdownImageTool, runMarkdownImageTool } from './markdownImageTool';
import {
  markdownImageQueryDescriptor,
  markdownImageQueryTool,
  runMarkdownImageQueryTool,
} from './markdownImageQueryTool';
import { markdownRichPasteDescriptor, markdownRichPasteTool, runMarkdownRichPasteTool } from './markdownRichPasteTool';
import {
  markdownTocDescriptor,
  markdownTocQueryDescriptor,
  markdownTocTool,
  markdownTocQueryTool,
  runMarkdownTocTool,
  runMarkdownTocQueryTool,
} from './markdownTocTool';

export function markdownDocumentCalls<T extends z.ZodRawShape>(callSchema: z.ZodObject<T>) {
  const formatCallSchema = callSchema.extend({ name: z.literal('markdown_format_v1') });
  const colorCallSchema = callSchema.extend({ name: z.literal('markdown_color_v1') });
  const tableCallSchema = callSchema.extend({ name: z.literal('markdown_table_v1') });
  const tableQueryCallSchema = callSchema.extend({ name: z.literal('markdown_tables_v1') });
  const imageCallSchema = callSchema.extend({ name: z.literal('markdown_image_v1') });
  const imageQueryCallSchema = callSchema.extend({ name: z.literal('markdown_images_v1') });
  const richPasteCallSchema = callSchema.extend({ name: z.literal('markdown_rich_paste_v1') });
  const tocCallSchema = callSchema.extend({ name: z.literal('markdown_toc_v1') });
  const tocQueryCallSchema = callSchema.extend({ name: z.literal('markdown_toc_query_v1') });
  return [
    formatCallSchema,
    callSchema.extend({ name: z.literal(formulaTemplateListTool.name) }),
    callSchema.extend({ name: z.literal(formulaTemplateInsertTool.name) }),
    callSchema.extend({ name: z.literal(markdownPinyinTool.name) }),
    callSchema.extend({ name: z.literal(markdownHalfWidthTool.name) }),
    colorCallSchema,
    callSchema.extend({ name: z.literal(markdownInlineColorTool.name) }),
    tableCallSchema,
    tableQueryCallSchema,
    callSchema.extend({ name: z.literal(markdownComplexTableQuery.name) }),
    callSchema.extend({ name: z.literal(markdownComplexTableEdit.name) }),
    callSchema.extend({ name: z.literal(markdownTableSortTool.name) }),
    callSchema.extend({ name: z.literal(markdownTableMoveTool.name) }),
    callSchema.extend({ name: z.literal(markdownTableSizeTool.name) }),
    callSchema.extend({ name: z.literal(markdownTablePasteTool.name) }),
    callSchema.extend({ name: z.literal(markdownTableChartPreviewTool.name) }),
    callSchema.extend({ name: z.literal(markdownTableChartInsertTool.name) }),
    imageCallSchema,
    imageQueryCallSchema,
    callSchema.extend({ name: z.literal(imageStylesTool.name) }),
    callSchema.extend({ name: z.literal(imageStyleSetTool.name) }),
    callSchema.extend({ name: z.literal(videoCoverQuery.name) }),
    callSchema.extend({ name: z.literal(videoCoverSet.name) }),
    richPasteCallSchema,
    tocCallSchema,
    tocQueryCallSchema,
    callSchema.extend({ name: z.literal(markdownSearchTool.name) }),
    callSchema.extend({ name: z.literal(markdownCodeLanguageQuery.name) }),
    callSchema.extend({ name: z.literal(markdownCodeLanguageSet.name) }),
    callSchema.extend({ name: z.literal(markdownListTextQuery.name) }),
    callSchema.extend({ name: z.literal(markdownListTextSet.name) }),
    callSchema.extend({ name: z.literal(markdownTasksTool.name) }),
    callSchema.extend({ name: z.literal(markdownTaskSetTool.name) }),
    callSchema.extend({ name: z.literal(markdownLinkTool.name) }),
    callSchema.extend({ name: z.literal(markdownLinkQueryTool.name) }),
  ];
}
export const markdownDocumentDescriptors = () => [
  markdownFormatDescriptor(),
  ...formulaTemplateDescriptors(),
  markdownPinyinDescriptor(),
  markdownHalfWidthDescriptor(),
  markdownColorDescriptor(),
  markdownInlineColorDescriptor(),
  markdownTableDescriptor(),
  markdownTableQueryDescriptor(),
  ...complexTableDescriptors(),
  markdownTableSortDescriptor(),
  markdownTableMoveDescriptor(),
  markdownTableSizeDescriptor(),
  markdownTablePasteDescriptor(),
  ...markdownTableChartDescriptors(),
  markdownImageDescriptor(),
  markdownImageQueryDescriptor(),
  ...imageStyleDescriptors(),
  ...videoCoverDescriptors(),
  markdownRichPasteDescriptor(),
  markdownTocDescriptor(),
  markdownTocQueryDescriptor(),
  markdownSearchDescriptor(),
  ...markdownLinkDescriptors(),
  ...markdownTaskDescriptors(),
  ...markdownListTextDescriptors(),
  ...markdownCodeLanguageDescriptors(),
];

const invalid = (message: string) => ({ kind: 'invalid' as const, message });
const resultOf = (value: unknown) => ({ kind: 'result' as const, value });
export async function dispatchMarkdownDocumentTool(
  run: ReturnType<typeof createApplicationService>['run'],
  call: { name: string; arguments?: unknown },
  signal: AbortSignal,
) {
  if (call.name === videoCoverQuery.name || call.name === videoCoverSet.name) return dispatchVideoCoverTool(run, call, signal);
  if (call.name === markdownPinyinTool.name) {
    if (!markdownPinyinTool.input.safeParse(call.arguments).success) return invalid('Invalid pinyin parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownPinyin(run, call.arguments, signal))));
  }
  if (call.name === markdownHalfWidthTool.name) {
    if (!markdownHalfWidthTool.input.safeParse(call.arguments).success) return invalid('Invalid half-width parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownHalfWidth(run, call.arguments, signal))));
  }
  if (call.name === formulaTemplateListTool.name) {
    if (!formulaTemplateListTool.input.safeParse(call.arguments).success) return invalid('Invalid formula template directory parameters');
    const result = listFormulaTemplates();
    return resultOf({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: false });
  }
  if (call.name === formulaTemplateInsertTool.name) {
    if (!formulaTemplateInsertTool.input.safeParse(call.arguments).success) return invalid('Invalid formula template insert parameters');
    return resultOf(toolContent(resultSchema.parse(await runFormulaTemplateInsert(run, call.arguments, signal))));
  }
  if (call.name === markdownComplexTableQuery.name) {
    if (!markdownComplexTableQuery.input.safeParse(call.arguments).success) return invalid('Invalid complex table query parameters');
    const result = await runComplexTableQuery(run, call.arguments, signal);
    return resultOf({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
  }
  if (call.name === markdownComplexTableEdit.name) {
    if (!markdownComplexTableEdit.input.safeParse(call.arguments).success) return invalid('Invalid complex table edit parameters');
    return resultOf(toolContent(resultSchema.parse(await runComplexTableEdit(run, call.arguments, signal))));
  }
  if (call.name === markdownCodeLanguageQuery.name) {
    if (!markdownCodeLanguageQuery.input.safeParse(call.arguments).success) return invalid('Invalid code language query parameters');
    const result = await runMarkdownCodeLanguageQuery(run, call.arguments, signal);
    return resultOf({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
  }
  if (call.name === markdownCodeLanguageSet.name) {
    if (!markdownCodeLanguageSet.input.safeParse(call.arguments).success) return invalid('Invalid code language replacement parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownCodeLanguageSet(run, call.arguments, signal))));
  }
  if (call.name === markdownListTextQuery.name) {
    if (!markdownListTextQuery.input.safeParse(call.arguments).success) return invalid('Invalid list text query parameters');
    const result = await runMarkdownListTextQuery(run, call.arguments, signal);
    return resultOf({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
  }
  if (call.name === markdownListTextSet.name) {
    if (!markdownListTextSet.input.safeParse(call.arguments).success) return invalid('Invalid list text replacement parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownListTextSet(run, call.arguments, signal))));
  }
  if (call.name === markdownTasksTool.name) {
    if (!markdownTasksTool.input.safeParse(call.arguments).success) return invalid('Invalid task query parameters');
    const result = await runMarkdownTasks(run, call.arguments, signal);
    return resultOf({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
  }
  if (call.name === markdownTaskSetTool.name) {
    if (!markdownTaskSetTool.input.safeParse(call.arguments).success) return invalid('Invalid task state parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownTaskSet(run, call.arguments, signal))));
  }
  if (call.name === markdownTocTool.name) {
    if (!markdownTocTool.input.safeParse(call.arguments).success) return invalid('Invalid automatic TOC parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownTocTool(run, call.arguments, signal))));
  }
  if (call.name === markdownSearchTool.name) {
    if (!markdownSearchTool.input.safeParse(call.arguments).success) return invalid('Invalid Markdown search parameters');
    const result = await runMarkdownSearchTool(run, call.arguments, signal);
    return resultOf({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
  }
  if (call.name === markdownTocQueryTool.name) {
    if (!markdownTocQueryTool.input.safeParse(call.arguments).success) return invalid('Invalid TOC query parameters');
    const result = await runMarkdownTocQueryTool(run, call.arguments, signal);
    return resultOf({
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
      isError: result.result.error !== null,
    });
  }
  if (call.name === markdownRichPasteTool.name) {
    if (!markdownRichPasteTool.input.safeParse(call.arguments).success) return invalid('Invalid rich paste parameters');
    const result = await runMarkdownRichPasteTool(run, call.arguments, signal);
    return resultOf({
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
      isError: result.result.error !== null,
    });
  }
  if (call.name === markdownColorTool.name) {
    if (!markdownColorTool.input.safeParse(call.arguments).success) return invalid('Invalid custom color parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownColorTool(run, call.arguments, signal))));
  }
  if (call.name === markdownInlineColorTool.name) {
    if (!markdownInlineColorTool.input.safeParse(call.arguments).success) return invalid('Invalid custom color parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownInlineColorTool(run, call.arguments, signal))));
  }
  if (call.name === markdownTableSizeTool.name) {
    if (!markdownTableSizeTool.input.safeParse(call.arguments).success) return invalid('Invalid table size parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownTableSize(run, call.arguments, signal))));
  }
  if (call.name === markdownTablePasteTool.name) {
    if (!markdownTablePasteTool.input.safeParse(call.arguments).success) return invalid('Invalid table paste parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownTablePaste(run, call.arguments, signal))));
  }
  if (call.name === markdownTableMoveTool.name) {
    if (!markdownTableMoveTool.input.safeParse(call.arguments).success) return invalid('Invalid table move parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownTableMove(run, call.arguments, signal))));
  }
  if (call.name === markdownTableSortTool.name) {
    if (!markdownTableSortTool.input.safeParse(call.arguments).success) return invalid('Invalid table sort parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownTableSort(run, call.arguments, signal))));
  }
  if (call.name === markdownTableTool.name) {
    if (!markdownTableTool.input.safeParse(call.arguments).success) return invalid('Invalid table parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownTableTool(run, call.arguments, signal))));
  }
  if (call.name === imageStylesTool.name) {
    if (!imageStylesTool.input.safeParse(call.arguments).success) return invalid('Invalid image style query parameters');
    const result = await runImageStyles(run, call.arguments, signal);
    return resultOf({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
  }
  if (call.name === imageStyleSetTool.name) {
    if (!imageStyleSetTool.input.safeParse(call.arguments).success) return invalid('Invalid image style parameters');
    return resultOf(toolContent(resultSchema.parse(await runImageStyleSet(run, call.arguments, signal))));
  }
  if (call.name === markdownImageTool.name) {
    if (!markdownImageTool.input.safeParse(call.arguments).success) return invalid('Invalid image parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownImageTool(run, call.arguments, signal))));
  }
  if (call.name === markdownImageQueryTool.name) {
    if (!markdownImageQueryTool.input.safeParse(call.arguments).success)
      return invalid('Invalid image query parameters');
    const result = await runMarkdownImageQueryTool(run, call.arguments, signal);
    return resultOf({
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
      isError: result.result.error !== null,
    });
  }
  if (call.name === markdownTableChartPreviewTool.name) {
    if (!markdownTableChartPreviewTool.input.safeParse(call.arguments).success) return invalid('Invalid table chart preview parameters');
    const result = await runMarkdownTableChartPreview(run, call.arguments, signal);
    return resultOf({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
  }
  if (call.name === markdownTableChartInsertTool.name) {
    if (!markdownTableChartInsertTool.input.safeParse(call.arguments).success) return invalid('Invalid table chart insert parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownTableChartInsert(run, call.arguments, signal))));
  }
  if (call.name === markdownTableQueryTool.name) {
    if (!markdownTableQueryTool.input.safeParse(call.arguments).success)
      return invalid('Invalid table query parameters');
    const result = await runMarkdownTableQueryTool(run, call.arguments, signal);
    return resultOf({
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
      isError: result.result.error !== null,
    });
  }
  if (call.name === markdownFormatTool.name) {
    if (!markdownFormatTool.input.safeParse(call.arguments).success) return invalid('Invalid formatting parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownFormatTool(run, call.arguments, signal))));
  }
  if (call.name === markdownLinkTool.name) {
    if (!markdownLinkTool.input.safeParse(call.arguments).success) return invalid('Invalid link parameters');
    return resultOf(toolContent(resultSchema.parse(await runMarkdownLinkTool(run, call.arguments, signal))));
  }
  if (call.name === markdownLinkQueryTool.name) {
    if (!markdownLinkQueryTool.input.safeParse(call.arguments).success) return invalid('Invalid link query parameters');
    const result = await runMarkdownLinkQueryTool(run, call.arguments, signal);
    return resultOf({
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result,
      isError: result.result.error !== null,
    });
  }
  return null;
}
