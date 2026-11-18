import { readingPresetDescriptor, readingPresetHandler, readingPresetTool } from './markdownReadingPresetTool';
import { imageThemeDescriptor, imageThemeHandler, imageThemeTool } from './imageThemeTool';
import { navigationInput } from './navigationHandler';
import { navigationDescriptor, type NavigationTool } from './navigationTool';
import { z } from 'zod';
import { boardDescriptor, boardToolInput, type WhiteboardTool } from '../whiteboard/tool';
import { toolContent } from './mcpFrame';
import { commandRegistry, requests, resultSchema, type CommandName } from './contracts';
import type { createApplicationService } from './service';
import { markdownFormatDescriptor, markdownFormatTool, runMarkdownFormatTool } from './markdownFormatTool';
import { markdownColorDescriptor, markdownColorTool, runMarkdownColorTool } from './markdownColorTool';
import { markdownTableDescriptor, markdownTableTool, runMarkdownTableTool } from './markdownTableTool';
import { markdownTableQueryDescriptor, markdownTableQueryTool, runMarkdownTableQueryTool } from './markdownTableQueryTool';
import { markdownImageDescriptor, markdownImageTool, runMarkdownImageTool } from './markdownImageTool';
import { markdownImageQueryDescriptor, markdownImageQueryTool, runMarkdownImageQueryTool } from './markdownImageQueryTool';
import { markdownRichPasteDescriptor, markdownRichPasteTool, runMarkdownRichPasteTool } from './markdownRichPasteTool';
import { markdownTocDescriptor, markdownTocQueryDescriptor, markdownTocTool, markdownTocQueryTool, runMarkdownTocTool, runMarkdownTocQueryTool } from './markdownTocTool';
import { backdropHandler, markdownBackdropDescriptor, markdownBackdropTool, type BackdropGrant } from './markdownBackdropTool';
import type { markdownSettings } from '../editor/markdownSettings';
import { markdownTextAppearanceDescriptor, markdownTextAppearanceTool, textAppearanceHandler } from './markdownTextAppearanceTool';
import { markdownReadingPlateDescriptor, markdownReadingPlateTool, readingPlateHandler } from './markdownReadingPlateTool';
import { markdownTextHaloDescriptor, markdownTextHaloTool, textHaloHandler } from './markdownTextHaloTool';
import { markdownReadingEnhancementDescriptor, markdownReadingEnhancementTool, readingEnhancementHandler } from './markdownReadingEnhancementTool';
import { adaptiveEnhancementDescriptor, adaptiveEnhancementHandler, markdownReadingEnhancementV3 } from './markdownReadingEnhancementV3';
import { glassClarityDescriptor, glassClarityHandler, markdownGlassClarityTool } from './markdownGlassClarityTool';

const messageSchema = z.strictObject({ jsonrpc: z.literal('2.0'), id: z.union([z.string().max(128), z.number().int()]).optional(),
  method: z.string().max(128), params: z.unknown().optional() });
const callSchema = z.strictObject({ name: z.enum(Object.keys(requests) as [CommandName, ...CommandName[]]), arguments: z.unknown().optional(),
  _meta: z.record(z.string(), z.unknown()).optional() });
const metadata = { _meta: z.record(z.string(), z.unknown()).optional() };
const formatCallSchema = callSchema.extend({ name: z.literal('markdown_format_v1') });
const colorCallSchema = callSchema.extend({ name: z.literal('markdown_color_v1') });
const tableCallSchema = callSchema.extend({ name: z.literal('markdown_table_v1') });
const tableQueryCallSchema = callSchema.extend({ name: z.literal('markdown_tables_v1') });
const imageCallSchema = callSchema.extend({ name: z.literal('markdown_image_v1') });
const imageQueryCallSchema = callSchema.extend({ name: z.literal('markdown_images_v1') });
const richPasteCallSchema = callSchema.extend({ name: z.literal('markdown_rich_paste_v1') });
const tocCallSchema = callSchema.extend({ name: z.literal('markdown_toc_v1') });
const tocQueryCallSchema = callSchema.extend({ name: z.literal('markdown_toc_query_v1') });
const backdropCallSchema = callSchema.extend({ name: z.literal('markdown_backdrop_v1') });
const readingPlateCallSchema = callSchema.extend({ name: z.literal('markdown_reading_plate_v1') });
const textHaloCallSchema = callSchema.extend({ name: z.literal('markdown_text_halo_v1') });
const enhancementCallSchema = callSchema.extend({ name: z.literal('markdown_reading_enhancement_v2') });
const adaptiveCallSchema = callSchema.extend({ name: z.literal('markdown_reading_enhancement_v3') });
const textAppearanceCallSchema = callSchema.extend({ name: z.literal('markdown_text_appearance_v1') });
/** Deliberately pinned to the audited 2025-06-18 lifecycle; optional protocol tasks/resources are not advertised. */
export function createMcpSession(service: Pick<ReturnType<typeof createApplicationService>, 'run'>, options: { navigation?: NavigationTool; whiteboards?: WhiteboardTool; markdownFormatting?: boolean; backdrop?: { authorize(): BackdropGrant | null; settings?: typeof markdownSettings }; textAppearance?: { authorize(): BackdropGrant | null; settings?: typeof markdownSettings } } = {}) {
  let closed = false;
  let phase: 'new' | 'initializing' | 'ready' = 'new';
  const inflight = new Map<string | number, AbortController>();
  const baseTools = Object.entries(commandRegistry).map(([name, entry]) => ({ name, description: entry.description,
    inputSchema: z.toJSONSchema(entry.input), outputSchema: { ...z.toJSONSchema(entry.output, { reused: 'ref' }), type: 'object' }, annotations: entry.annotations }));
  const tools = [...baseTools, ...(options.navigation ? [navigationDescriptor()] : []), ...(options.whiteboards ? [boardDescriptor()] : []), ...(options.markdownFormatting ? [markdownFormatDescriptor(), markdownColorDescriptor(), markdownTableDescriptor(), markdownTableQueryDescriptor(), markdownImageDescriptor(), markdownImageQueryDescriptor(), markdownRichPasteDescriptor(), markdownTocDescriptor(), markdownTocQueryDescriptor()] : []), ...(options.backdrop ? [markdownBackdropDescriptor(), markdownReadingPlateDescriptor(), markdownTextHaloDescriptor(), markdownReadingEnhancementDescriptor(), adaptiveEnhancementDescriptor(), glassClarityDescriptor(), imageThemeDescriptor(), readingPresetDescriptor()] : []), ...(options.textAppearance ? [markdownTextAppearanceDescriptor()] : [])];
  const handle = async (raw: unknown): Promise<unknown | null> => {
    const parsed = messageSchema.safeParse(raw);
    if (!parsed.success) return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
    const m = parsed.data;
    const error = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } });
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result });
    if (m.id === undefined) {
      if (m.method === 'notifications/initialized' && phase === 'initializing' && z.strictObject(metadata).safeParse(m.params ?? {}).success) phase = 'ready';
      if (m.method === 'notifications/cancelled') {
        const p = z.strictObject({ ...metadata, requestId: z.union([z.string().max(128), z.number().int()]), reason: z.string().max(1024).optional() }).safeParse(m.params);
        if (p.success) inflight.get(p.data.requestId)?.abort();
      }
      return null;
    }
    if (closed) return error(-32603, 'Session closed; reconnect and authorize again');
    if (inflight.has(m.id)) return error(-32600, 'Duplicate in-flight request ID');
    if (m.method === 'initialize') {
      if (phase !== 'new') return error(-32600, 'Already initialized');
      const args = z.object({ ...metadata, protocolVersion: z.string(), capabilities: z.object({}).loose(), clientInfo: z.object({ name: z.string().max(200), version: z.string().max(100) }).loose() }).strict().safeParse(m.params);
      if (!args.success) return error(-32602, 'Invalid initialization parameters');
      phase = 'initializing';
      return ok({ protocolVersion: '2025-06-18', capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'MosaicMind', version: '0.1.1' }, instructions: 'Local transport does not imply local data use by the client. Grants and approvals are managed in the MosaicMind window.' });
    }
    if (m.method === 'ping') return z.strictObject(metadata).safeParse(m.params ?? {}).success ? ok({}) : error(-32602, 'Invalid ping parameters');
    if (m.method === 'server/discover') return error(-32601, 'Modern discovery lifecycle not supported; use initialize');
    if (phase !== 'ready') return error(-32002, 'Initialization incomplete');
    if (m.method === 'tools/list') {
      const p = z.strictObject({ ...metadata, cursor: z.string().optional() }).safeParse(m.params ?? {});
      if (!p.success || p.data.cursor) return error(-32602, 'Invalid cursor');
      return ok({ tools });
    }
    if (m.method !== 'tools/call') return error(-32601, 'Method not found');
    const call = z.union([callSchema, ...(options.navigation ? [callSchema.extend({ name: z.literal('markdown_navigation_v1') })] : []), ...(options.whiteboards ? [callSchema.extend({ name: z.literal('whiteboards_v1') })] : []), ...(options.markdownFormatting ? [formatCallSchema, colorCallSchema, tableCallSchema, tableQueryCallSchema, imageCallSchema, imageQueryCallSchema, richPasteCallSchema, tocCallSchema, tocQueryCallSchema] : []), ...(options.backdrop ? [backdropCallSchema, readingPlateCallSchema, textHaloCallSchema, enhancementCallSchema, adaptiveCallSchema, callSchema.extend({ name: z.literal(markdownGlassClarityTool.name) }), callSchema.extend({ name: z.literal(imageThemeTool.name) }), callSchema.extend({ name: z.literal(readingPresetTool.name) })] : []), ...(options.textAppearance ? [textAppearanceCallSchema] : [])]).safeParse(m.params);
    if (!call.success) return error(-32602, 'Invalid tool call');
    if (inflight.size >= 16) return error(-32000, 'Request budget exceeded');
    const controller = new AbortController(); inflight.set(m.id, controller);
    try {
      if (call.data.name === imageThemeTool.name && options.backdrop) {
        if (!imageThemeTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid image theme parameters');
        const result = await imageThemeHandler(options.backdrop.settings)(call.data.arguments, options.backdrop.authorize, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === readingPresetTool.name && options.backdrop) {
        if (!readingPresetTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid reading preset parameters');
        const result = await readingPresetHandler(options.backdrop.settings)(call.data.arguments, options.backdrop.authorize, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === markdownGlassClarityTool.name && options.backdrop) {
        if (!markdownGlassClarityTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid glass clarity parameters');
        const result = await glassClarityHandler(options.backdrop.settings)(call.data.arguments, options.backdrop.authorize, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === markdownReadingEnhancementV3.name && options.backdrop) {
        if (!markdownReadingEnhancementV3.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid adaptive enhancement parameters');
        const result = await adaptiveEnhancementHandler(options.backdrop.settings)(call.data.arguments, options.backdrop.authorize, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === 'markdown_navigation_v1' && options.navigation) {
        if (!navigationInput.safeParse(call.data.arguments).success) return error(-32602, 'Invalid navigation parameters');
        const result = await options.navigation.run(call.data.arguments, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === 'whiteboards_v1' && options.whiteboards) {
        if (!boardToolInput.safeParse(call.data.arguments).success) return error(-32602, 'Invalid whiteboard parameters');
        const result = await options.whiteboards.run(call.data.arguments, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === markdownTocTool.name) {
        if (!markdownTocTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid automatic TOC parameters');
        return ok(toolContent(resultSchema.parse(await runMarkdownTocTool(service.run, call.data.arguments, controller.signal))));
      }
      if (call.data.name === markdownTocQueryTool.name) {
        if (!markdownTocQueryTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid TOC query parameters');
        const result = await runMarkdownTocQueryTool(service.run, call.data.arguments, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
      }
      if (call.data.name === markdownRichPasteTool.name) {
        if (!markdownRichPasteTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid rich paste parameters');
        const result = await runMarkdownRichPasteTool(service.run, call.data.arguments, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
      }
      if (call.data.name === markdownReadingEnhancementTool.name && options.backdrop) {
        if (!markdownReadingEnhancementTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid reading enhancement parameters');
        const result = await readingEnhancementHandler(options.backdrop.settings)(call.data.arguments, options.backdrop.authorize, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === markdownTextHaloTool.name && options.backdrop) {
        if (!markdownTextHaloTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid text halo parameters');
        const result = await textHaloHandler(options.backdrop.settings)(call.data.arguments, options.backdrop.authorize, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === markdownReadingPlateTool.name && options.backdrop) {
        if (!markdownReadingPlateTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid reading plate parameters');
        const result = await readingPlateHandler(options.backdrop.settings)(call.data.arguments, options.backdrop.authorize, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === markdownTextAppearanceTool.name && options.textAppearance) {
        if (!markdownTextAppearanceTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid text appearance parameters');
        const result = await textAppearanceHandler(options.textAppearance.settings)(call.data.arguments, options.textAppearance.authorize, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === markdownBackdropTool.name && options.backdrop) {
        if (!markdownBackdropTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid backdrop parameters');
        const result = markdownBackdropTool.output.parse(await backdropHandler(options.backdrop.settings)(call.data.arguments, options.backdrop.authorize, controller.signal));
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.error !== null });
      }
      if (call.data.name === markdownColorTool.name) {
        if (!markdownColorTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid custom color parameters');
        return ok(toolContent(resultSchema.parse(await runMarkdownColorTool(service.run, call.data.arguments, controller.signal))));
      }
      if (call.data.name === markdownTableTool.name) {
        if (!markdownTableTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid table parameters');
        return ok(toolContent(resultSchema.parse(await runMarkdownTableTool(service.run, call.data.arguments, controller.signal))));
      }
      if (call.data.name === markdownImageTool.name) {
        if (!markdownImageTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid image parameters');
        return ok(toolContent(resultSchema.parse(await runMarkdownImageTool(service.run, call.data.arguments, controller.signal))));
      }
      if (call.data.name === markdownImageQueryTool.name) {
        if (!markdownImageQueryTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid image query parameters');
        const result = await runMarkdownImageQueryTool(service.run, call.data.arguments, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
      }
      if (call.data.name === markdownTableQueryTool.name) {
        if (!markdownTableQueryTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid table query parameters');
        const result = await runMarkdownTableQueryTool(service.run, call.data.arguments, controller.signal);
        return ok({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result, isError: result.result.error !== null });
      }
      if (call.data.name === markdownFormatTool.name) {
        if (!markdownFormatTool.input.safeParse(call.data.arguments).success) return error(-32602, 'Invalid formatting parameters');
        return ok(toolContent(resultSchema.parse(await runMarkdownFormatTool(service.run, call.data.arguments, controller.signal))));
      }
      const result = resultSchema.parse(commandRegistry[call.data.name]!.output.parse(await service.run(call.data.name, call.data.arguments === undefined ? {} : call.data.arguments, controller.signal)));
      return ok(toolContent(result));
    } catch {
      return error(-32603, 'Internal error; a write may have committed. Query the original operationId.');
    } finally { inflight.delete(m.id); }
  };
  return { handle, dispose: () => { closed = true; for (const c of inflight.values()) c.abort(); inflight.clear(); } };
}
