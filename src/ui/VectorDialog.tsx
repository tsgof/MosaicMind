import type { ComponentPropsWithRef } from 'react';
import './vector.css';

export function VectorDialog({ children, className = '', ...props }: ComponentPropsWithRef<'dialog'>) {
  return (
    <dialog {...props} className={`vector-panel vector-dialog ${className}`}>
      {children}
    </dialog>
  );
}
