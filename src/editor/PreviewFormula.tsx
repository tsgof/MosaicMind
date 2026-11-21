import { useContext, type ReactNode } from 'react';
import { FormulaCopyTrigger } from './FormulaCopyTrigger';
import { PreviewFormulaScope } from './previewFormulaScope';

export function PreviewFormula({ from, to, label, children }: {
  from: number | undefined; to: number | undefined; label: string; children: ReactNode;
}) {
  const scope = useContext(PreviewFormulaScope);
  const formula = from === undefined ? undefined : scope?.targets.get(from);
  const math = <span role="math" aria-label={label} data-source-start={from} data-source-end={to}>{children}</span>;
  if (!scope || !formula || formula.to !== to) return math;
  return <FormulaCopyTrigger formula={formula} canCopy={scope.canCopy}>{math}</FormulaCopyTrigger>;
}
