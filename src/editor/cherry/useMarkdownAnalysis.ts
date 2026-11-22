import { useCallback, useRef, useState } from 'react';
import type { MarkdownParseResult } from '../../services/markdownPipeline';

export function useMarkdownAnalysis() {
  const analysisRef = useRef<MarkdownParseResult | null>(null);
  const [{ analysis, analysisError }, setAnalysis] = useState({
    analysis: null as MarkdownParseResult | null,
    analysisError: undefined as string | undefined,
  });
  const receiveAnalysis = useCallback((result: MarkdownParseResult | null, error?: string) => {
    analysisRef.current = result;
    setAnalysis({ analysis: result, analysisError: error });
  }, []);
  return { analysis, analysisError, analysisRef, receiveAnalysis };
}
