import type { TextboxInnerInsetsEditors } from './textbox-inner-insets-form.ts';
import type { ObjectBodyFlowEditor } from './object-body-flow-form.ts';
import type { ObjectOuterMarginsEditor } from './object-outer-margins-form.ts';
import type { ObjectGeometryEditor } from './object-geometry-form.ts';
import {
  createDrawingPropertiesPort,
  type DrawingPropertiesEditor,
  type DrawingPropertiesTarget,
} from './drawing-properties-port.ts';
import { createDrawingPropertiesController } from './drawing-properties-controller.ts';
import { createDrawingPropertiesView } from './drawing-properties-view.ts';

export interface DrawingPropertiesToolOptions {
  root: HTMLElement;
  editor: DrawingPropertiesEditor &
    Partial<ObjectGeometryEditor & ObjectOuterMarginsEditor & ObjectBodyFlowEditor>;
  innerInsets?: TextboxInnerInsetsEditors;
  onStatus?(text: string): void;
  onClose?(): void;
  onPresentationChange?(): void;
  onError?(error: unknown): void;
}

export interface DrawingPropertiesTool {
  open(target: DrawingPropertiesTarget): void;
  dispose(): void;
}

/** Source observation and fresh typed Native geometry edits use separate authority. */
export function createDrawingPropertiesTool(
  options: DrawingPropertiesToolOptions,
): DrawingPropertiesTool {
  const port = createDrawingPropertiesPort(options.editor);
  const controller = createDrawingPropertiesController({
    ...options,
    port,
    createView: (capture, onDismiss) =>
      createDrawingPropertiesView(
        options.root,
        capture,
        onDismiss,
        typeof options.editor.getObjectGeometry === 'function' &&
          typeof options.editor.dispatchCommand === 'function'
          ? (options.editor as ObjectGeometryEditor)
          : undefined,
        typeof options.editor.getObjectOuterMargins === 'function' &&
          typeof options.editor.dispatchCommand === 'function'
          ? (options.editor as ObjectOuterMarginsEditor)
          : undefined,
        () => port.current(capture),
        typeof options.editor.getObjectBodyFlow === 'function' &&
          typeof options.editor.dispatchCommand === 'function'
          ? (options.editor as ObjectBodyFlowEditor)
          : undefined,
        options.innerInsets,
      ),
  });
  return {
    open(target) {
      controller.open(target);
    },
    dispose() {
      controller.dispose();
    },
  };
}
