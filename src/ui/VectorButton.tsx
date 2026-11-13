import { Children, cloneElement, isValidElement, type ButtonHTMLAttributes, type ReactElement, type ReactNode, type Ref } from 'react';
import { VectorText } from './VectorText';
import './vector.css';

const labelTags = new Set(['span', 'strong', 'small', 'b', 'em', 'kbd']);
function paintLabels(children: ReactNode): ReactNode {
  const parts = Children.toArray(children);
  if (parts.length && parts.every(child => typeof child === 'string' || typeof child === 'number')) {
    return <VectorText>{parts.join('')}</VectorText>;
  }
  return Children.map(children, child => {
    if (typeof child === 'string' || typeof child === 'number') {
      return String(child).trim() ? <VectorText>{child}</VectorText> : child;
    }
    if (isValidElement<{ children?: ReactNode }>(child) && typeof child.type === 'string' && labelTags.has(child.type)) {
      return cloneElement(child, {}, paintLabels(child.props.children));
    }
    return child;
  });
}

/** Keep the real button for submit, disabled, keyboard activation and focus. */
export function VectorButton({ children, className = '', ref, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { ref?: Ref<HTMLButtonElement> }): ReactElement {
  return <button {...props} ref={ref} className={`vector-button ${className}`}>
    <svg className="vector-button-paint" aria-hidden="true" focusable="false" width="100%" height="100%">
      <rect className="vector-button-fill" width="100%" height="100%" rx="4" />
    </svg>
    {paintLabels(children)}
  </button>;
}
