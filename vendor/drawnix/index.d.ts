import type { FC } from 'react';
import type { PlaitBoard, PlaitElement, PlaitPlugin, PlaitBoardOptions, PlaitTheme, Viewport } from '@plait/core';
import type { BoardChangeData } from '@plait-board/react-board';
export interface DrawnixProps {
  value: PlaitElement[];
  viewport?: Viewport;
  theme?: PlaitTheme;
  onChange?: (value: BoardChangeData) => void;
  afterInit?: (board: PlaitBoard) => void;
  hostPlugins?: PlaitPlugin[];
  hostOptions?: PlaitBoardOptions;
  hostManaged?: boolean;
  tutorial?: boolean;
}
export declare const Drawnix: FC<DrawnixProps>;
