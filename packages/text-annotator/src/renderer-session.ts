import type { Filter } from '@annotorious/core';
import type { HighlightStyleExpression, Renderer } from './rendering';
import type { TextAnnotationLike } from './model';

/**
 * Owns the active renderer, and remembers its settings,
 * so that they survive a renderer swap.
 */
export const createRendererSession = <I extends TextAnnotationLike>(
  initialRenderer: Renderer,
  initialStyle?: HighlightStyleExpression<I>
) => {
  let renderer = initialRenderer;

  let visible = true;
  let filter: Filter<I> | undefined;
  let style = initialStyle;

  const styleOverrides = new Map<string, HighlightStyleExpression<I>>();

  const applySettings = () => {
    if (style) renderer.setStyle(style);
    styleOverrides.forEach((override, id) => renderer.setStyle(override, id));
    if (filter) renderer.setFilter(filter);
    if (!visible) renderer.setVisible(false);
  }

  const swap = (next: Renderer) => {
    renderer.destroy();
    renderer = next;
    applySettings();
  }

  const setStyle = (next?: HighlightStyleExpression<I>, id?: string) => {
    if (!id)
      style = next;
    else if (next)
      styleOverrides.set(id, next);
    else
      styleOverrides.delete(id);

    renderer.setStyle(next, id);
  }

  const setFilter = (next?: Filter<I>) => {
    filter = next;
    renderer.setFilter(next);
  }

  const setVisible = (next: boolean) => {
    visible = next;
    renderer.setVisible(next);
  }

  const destroy = () => renderer.destroy();

  applySettings();

  return {
    get renderer() { return renderer; },
    swap,
    setStyle,
    setFilter,
    setVisible,
    destroy
  };
}