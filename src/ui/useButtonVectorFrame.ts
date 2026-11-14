import { useVectorFrame } from './useVectorFrame';

export function useButtonVectorFrame() {
  return useVectorFrame<HTMLButtonElement>('button');
}
