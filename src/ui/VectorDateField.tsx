import type { InputHTMLAttributes, Ref } from 'react';
import { VectorField } from './VectorField';
import './vectorDateSession.css';
type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { ref?: Ref<HTMLInputElement> };
/** Native date segments, validation and calendar share one original control. */
export function VectorDateField(props: Props) {
  return <span className="vector-date-session" hidden={props.hidden}><VectorField {...props} type="date" /></span>;
}
