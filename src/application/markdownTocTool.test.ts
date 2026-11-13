import { expect, it } from 'vitest';
import { markdownTocDescriptor, markdownTocQueryDescriptor } from './markdownTocTool';

it('freezes the independent automatic TOC v1 input and result descriptors', () => {
  expect([markdownTocDescriptor(), markdownTocQueryDescriptor()]).toMatchSnapshot();
});
