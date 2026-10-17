/* eslint-disable @typescript-eslint/consistent-type-imports -- Inline imports preserve relative schema types in an ambient virtual module. */
declare module 'virtual:mosaicmind-ai-validators' {
  export const summarize: import('ajv').ValidateFunction<import('./ai/schemaDefinitions').SummaryResult>;
  export const entities: import('ajv').ValidateFunction<import('./ai/schemaDefinitions').EntityStageResult>;
  export const relations: import('ajv').ValidateFunction<import('./ai/schemaDefinitions').RelationStageResult>;
  export const analysis: import('ajv').ValidateFunction<import('./ai/schemaDefinitions').AnalysisResult>;
  export const ocr: import('ajv').ValidateFunction<import('./ai/schemaDefinitions').OcrResult>;
}
