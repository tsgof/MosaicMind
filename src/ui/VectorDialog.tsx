import type { ComponentPropsWithRef } from 'react';
import { VectorSurface } from './VectorSurface';

export function VectorDialog({ children, className = '', ...props }: ComponentPropsWithRef<'dialog'>) {
  return (
    <dialog {...props} className={`vector-panel vector-dialog ${className}`}>
      <VectorSurface tone="surface" />
      {children}
    </dialog>
  );
}
