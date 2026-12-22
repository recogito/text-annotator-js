import {
  type Annotator, 
  type AnnotatorState, 
  type Filter, 
  type Lifecycle, 
  type Store, 
  type User,
  createAnonymousGuest, 
  createBaseAnnotator,
  createLifecycleObserver,
  createUndoStack 
} from '@annotorious/core';
import type { HighlightStyleExpression, Renderer, RendererFactory } from './rendering';
import { createSpansRenderer } from './rendering/renderer-spans';
import { createCSSHighlightRenderer } from './rendering/renderer-css-highlight';
import type { RevivedTextAnnotationLike, TextAnnotation, TextAnnotationLike } from './model';
import { 
  type TextAnnotationStore, 
  type TextAnnotatorState, 
  createTextAnnotatorState 
} from './state';
import { scrollIntoView } from './utils/annotation';
import { programmaticallyFocusable } from './utils/dom';
import { cancelSingleClickEvents } from './utils/events';
import { createRendererSession } from './renderer-session';
import { createSelectionHandler } from './selection-handler';
import { 
  type RendererType, 
  type TextAnnotatorOptions,
  fillDefaults
} from './text-annotator-options';

import './text-annotator.css';

const DEFAULT_RENDERER: RendererType = 'SPANS';

export interface TextAnnotator<I extends TextAnnotationLike = TextAnnotation, E extends unknown = TextAnnotation> 
  extends Omit<Annotator<I, E>, 'setStyle' | 'state'> {

  element: HTMLElement;

  renderer: Renderer;

  setRenderer(renderer?: RendererFactory<I>): void;

  setStyle(style?: HighlightStyleExpression<I>, id?: string): void;

  // Returns true if successful (or false if the annotation is not currently rendered)
  scrollIntoView(annotationOrId: I | string, scrollParentOrId?: string | Element): boolean;

  setAnnotatingEnabled(enabled?: boolean): void;

  setAnnotatingMode(mode?: AnnotatingMode): void;

  state: TextAnnotatorState<I, E>;

}

export type AnnotatingMode = 'CREATE_NEW' | 'ADD_TO_CURRENT' | 'REPLACE_CURRENT';

export const createTextAnnotator = <I extends TextAnnotationLike = TextAnnotationLike, E extends unknown = TextAnnotationLike>(
  container: HTMLElement,
  options: TextAnnotatorOptions<I, E> = {}
): TextAnnotator<I, E> => {
  // Prevent mobile browsers from triggering word selection on single click.
  cancelSingleClickEvents(container);

  // Make sure that the container is focusable and can receive both pointer and keyboard events
  programmaticallyFocusable(container);

  const opts = fillDefaults<I, E>(options, {
    annotatingEnabled: true,
    user: createAnonymousGuest()
  });

  const state: TextAnnotatorState<I, E> = createTextAnnotatorState<I, E>(container, opts);

  const { selection, viewport } = state;

  const store: TextAnnotationStore<I> = state.store;

  const undoStack = createUndoStack<I>(store as unknown as Store<I>);

  const lifecycle = 
    createLifecycleObserver<I, E>(state as unknown as AnnotatorState<I, E>, undoStack, opts.adapter);

  let currentUser: User = opts.user!;

  // Use the selected built-in renderer, or fall back to default. If 
  // CSS_HIGHLIGHT is selected, check if CSS Custom Highlights are 
  // supported, and fall back to default renderer if not.
  const useBuiltInRenderer: RendererType | null =
    typeof opts.renderer !== 'function' ? 
      opts.renderer === 'CSS_HIGHLIGHTS'
        ? Boolean(CSS.highlights) ? 'CSS_HIGHLIGHTS' : DEFAULT_RENDERER
        : opts.renderer || DEFAULT_RENDERER :
    null;

  const getInitialRenderer = () =>
    useBuiltInRenderer === null ? (opts.renderer as RendererFactory<I>)(
      container, 
      state, 
      viewport) :
    useBuiltInRenderer === 'SPANS' ? createSpansRenderer(
      container, 
      state as unknown as TextAnnotatorState<TextAnnotationLike, E>, 
      viewport) :
    useBuiltInRenderer === 'CSS_HIGHLIGHTS' ? createCSSHighlightRenderer(
      container, 
      state as unknown as TextAnnotatorState<TextAnnotationLike, E>, 
      viewport) :
    undefined;

  if (useBuiltInRenderer)
    console.debug(`Using ${useBuiltInRenderer} renderer`);
  else 
    console.debug('Using custom renderer implementation');

  const initialRenderer = getInitialRenderer();
  if (!initialRenderer)
    throw `Unknown renderer implementation: ${opts.renderer}`;

  const rendererSession = createRendererSession<I>(initialRenderer, opts.style);

  const selectionHandler = createSelectionHandler(
    container, 
    state as unknown as TextAnnotatorState<RevivedTextAnnotationLike, E>, 
    lifecycle as unknown as Lifecycle<TextAnnotationLike, E>,
    opts as unknown as TextAnnotatorOptions<TextAnnotationLike, E>);

  selectionHandler.setUser(currentUser);

  /*************************/
  /*      External API     */
  /******++++++*************/

  // Most of the external API functions are covered in the base annotator
  const base = createBaseAnnotator<I, E>(state as unknown as AnnotatorState<I, E>, undoStack, opts.adapter);

  const getUser = () => currentUser;

  const setAnnotatingEnabled = (enabled?: boolean) => {
    selectionHandler.setAnnotatingEnabled(
      enabled === undefined ? true : enabled
    );
  }

  const setAnnotatingMode = (mode?: AnnotatingMode) => {
    selectionHandler.setAnnotatingMode(mode);
  }

  const setRenderer = (factory?: RendererFactory<I>) =>
    rendererSession.swap(factory ? factory(container, state, viewport) : getInitialRenderer()!);

  const setVisible = (v: boolean) =>
    rendererSession.setVisible(v);

  const setFilter = (filter?: Filter<I>) => {
    rendererSession.setFilter(filter);
    selectionHandler.setFilter(filter);
  }

  const setStyle = (style?: HighlightStyleExpression<I>, id?: string) =>
    rendererSession.setStyle(style, id);

  const setUser = (user: User) => {
    currentUser = user;
    selectionHandler.setUser(user);
  }

  const setSelected = (arg?: string | string[]) => {
    if (arg) {
      selection.setSelected(arg);
    } else {
      selection.clear();
    }
  }

  const destroy = () => {
    rendererSession.destroy();
    selectionHandler.destroy();

    // Other cleanup actions
    undoStack.destroy();
  }

  return {
    ...base,
    destroy,
    element: container,
    getUser,
    get renderer() {
      return rendererSession.renderer;
    },
    setRenderer,
    setAnnotatingEnabled,
    setAnnotatingMode,
    setFilter,
    setStyle,
    setUser,
    setSelected,
    setVisible,
    on: lifecycle.on,
    off: lifecycle.off,
    scrollIntoView: scrollIntoView(container, store),
    state
  }

}
