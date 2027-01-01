import { applyTranslationUpdate } from "./translationUpdate";
import { lineIdsField, type LineIdState } from "./lineIds";
import { edgeLineNumbers } from "./edgeLineNumbers";
import { searchHighlightPlugin } from "./searchHighlights";
import { useEffect, useLayoutEffect, useRef } from "react";
import { EditorState, RangeSetBuilder, Extension, Compartment, Transaction, type Text } from "@codemirror/state";
import { EditorView, lineNumbers, highlightActiveLineGutter, ViewPlugin, ViewUpdate, keymap, placeholder, layer, RectangleMarker, Decoration, DecorationSet } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, redo } from "@codemirror/commands";
import { search } from "@codemirror/search";
import { useDocumentText, useFileActions, useWorkspaceMetadata, useParsedScreenplay, useUI, useEditor, useCursor } from "../context";
import { STORAGE_KEYS } from "../constants";
import { emptyLineSelectionPlugin } from "./emptyLineSelection";
import { selectionGuard } from "./selectionGuard";
import { rephraseHighlightField } from "./rephraseState";
import { hydrateText, revisionExtension, revisionField } from "./revisions/state";
import { revisionDisplay } from "./revisions/display";
import { contextMenuHighlightField } from "./contextMenuState";
import { pendingScrollTargetY } from "./cursorScroll";
import { typewriterCompartment, typewriterScrollPlugin } from "./typewriter";
import { spellcheckCompartment, spellcheckExtension, triggerSpellRecheck } from "./spellcheck";
import DiffMatchPatch from "diff-match-patch";
import { readEditorPosition, trackEditorPosition, type EditorPositionSession } from "../utils/editorPosition";
import { registerPendingEditor } from "./pendingEdits";
import type { DocumentTarget } from "../context/FileContext";
const lineNumbersCompartment = new Compartment();
export const readOnlyCompartment = new Compartment();

let scriptSwitchToken = 0;
export const getScriptSwitchToken = () => scriptSwitchToken;

export function getScrollArea(view: EditorView): HTMLElement | null {
  return view.dom.closest(".editor-scroll-area") as HTMLElement | null;
}

export const cursorLayer = layer({
  above: true,
  markers(view) {
    const cursors: RectangleMarker[] = [];
    for (const r of view.state.selection.ranges) {
      const prim = r === view.state.selection.main;
      if (r.empty) {
        const className = prim ? "cm-cursor cm-cursor-primary" : "cm-cursor cm-cursor-secondary";
        for (const piece of RectangleMarker.forRange(view, className, r)) {
          cursors.push(piece);
        }
      }
    }
    return cursors;
  },
  update(update, dom) {
    if (update.transactions.some((tr) => tr.selection)) {
      dom.style.animationName = dom.style.animationName === "cm-blink" ? "cm-blink2" : "cm-blink";
    }
    return update.docChanged || update.selectionSet;
  },
  mount(dom) {
    dom.style.animationDuration = "1200ms";
  },
  class: "cm-cursorLayer",
});

export const editorTheme = EditorView.theme({
  "&": {
    height: "auto",
    minHeight: "100%",
    caretColor: "transparent",
  },
  ".cm-scroller": {
    overflow: "visible",
  },
  ".cm-content": {
    padding: "0",
    caretColor: "transparent",
  },
  ".cm-cursor, .cm-dropCursor": {
    borderLeftColor: "var(--editor-cursor, #000000) !important",
    borderLeftWidth: "2.5px !important",
  },
  "&.cm-focused": {
    outline: "none",
  },
  "& .cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--selection-bg, rgba(46, 170, 220, 0.3)) !important",
    color: "var(--selection-text, inherit)",
  },
  ".cm-placeholder": {
    color: "var(--placeholder-color, rgba(128, 128, 128, 0.3))",
    fontStyle: "italic",
    fontWeight: 400,
  },
  ".cm-gutters": {
    backgroundColor: "transparent !important",
    border: "none !important",
    userSelect: "none",
  },
  ".cm-lineNumbers": { position: "absolute", left: "var(--line-number-edge, 0px)", top: "0", pointerEvents: "auto" },
  ".cm-lineNumbers .cm-gutterElement.cm-activeLineGutter": {
    color: "var(--editor-text, var(--text-main)) !important",
    backgroundColor: "var(--selection-bg, rgba(128, 128, 128, 0.2))",
    fontWeight: "700",
    borderRadius: '0px',
  },
  ".cm-lineNumbers .cm-gutterElement": { color: "var(--text-secondary, #888)", fontSize: "11px", padding: "0 8px", minWidth: "36px", justifyContent: "flex-end !important" },
  ".cm-gutter": {
    minWidth: "16px",
  },
  ".cm-gutterElement": {
    display: "flex !important",
    alignItems: "center !important",
    justifyContent: "center !important",
  },
  ".cm-rephrasing-pulse": {
    animation: "cm-rephrase-pulse-anim var(--duration-breathe) infinite var(--ease-flow)",
  },
  "@keyframes cm-rephrase-pulse-anim": {
    "0%": { opacity: 1, backgroundColor: "rgba(100, 149, 237, 0.2)" },
    "50%": { opacity: 0.4, backgroundColor: "rgba(100, 149, 237, 0.45)" },
    "100%": { opacity: 1, backgroundColor: "rgba(100, 149, 237, 0.2)" }
  }
});

export const rightClickSelectionPreservePlugin = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 2) return false;
    const sel = view.state.selection.main;
    if (sel.empty) return false;

    const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (pos !== null && pos >= sel.from && pos <= sel.to) {
      return true;
    }
    return false;
  },
});

const activeLineDeco = Decoration.line({ class: "cm-activeLine-always" });

export const activeLineAlwaysPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    lastLineNumber: number;

    constructor(view: EditorView) {
      const head = Math.max(0, Math.min(view.state.selection.main.head, view.state.doc.length));
      this.lastLineNumber = view.state.doc.lineAt(head).number;
      this.decorations = this.getDecos(view);
    }

    update(update: ViewUpdate) {
      if (update.selectionSet || update.docChanged) {
        const head = Math.max(0, Math.min(update.state.selection.main.head, update.state.doc.length));
        const newLineNum = update.state.doc.lineAt(head).number;
        if (newLineNum !== this.lastLineNumber || update.docChanged) {
          this.lastLineNumber = newLineNum;
          this.decorations = this.getDecos(update.view);
        }
      }
    }

    getDecos(view: EditorView): DecorationSet {
      const pos = Math.max(0, Math.min(view.state.selection.main.head, view.state.doc.length));
      const activeLine = view.state.doc.lineAt(pos);
      const focusEnabled = localStorage.getItem(STORAGE_KEYS.LINE_FOCUS_ENABLED) === "true";
      const builder = new RangeSetBuilder<Decoration>();
      builder.add(activeLine.from, activeLine.from, activeLineDeco);

      if (focusEnabled) {
        const editorDom = view.dom;
        if (!editorDom.classList.contains("cm-line-focus-mode")) {
          editorDom.classList.add("cm-line-focus-mode");
        }
      } else {
        const editorDom = view.dom;
        editorDom.classList.remove("cm-line-focus-mode");
      }

      return builder.finish();
    }
  },
  {
    decorations: (v) => v.decorations,
  }
);

export { searchHighlightPlugin } from "./searchHighlights";

export interface CoreCodeMirrorProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  extraExtensions?: Extension[];
  onScriptSwitch?: (view: EditorView) => void;
  onInit?: (view: EditorView) => void;
}

export function useCoreCodeMirror({ containerRef, extraExtensions = [], onScriptSwitch, onInit }: CoreCodeMirrorProps) {
  const viewRef = useRef<EditorView | null>(null);
  const lineSessions = useRef(new Map<string, { text: Text; ids: LineIdState }>());
  const rawText = useDocumentText();
  const { setRawText } = useFileActions();
  const { activeScriptIndex, activeFileId, scriptFileName, filePath, activeScriptId, activeRevisions, isProse } = useWorkspaceMetadata();
  const documentId = isProse ? undefined : activeScriptId;
  const parsedDoc = useParsedScreenplay();
  const { typewriterMode, lineNumbersEnabled, lineFocusEnabled, isZenMode, spellcheckEnabled, translationState, translatingTarget } = useUI();
  useEffect(() => { viewRef.current?.dispatch({ effects: lineNumbersCompartment.reconfigure(lineNumbersEnabled ? [lineNumbers(), highlightActiveLineGutter()] : []) }); }, [lineNumbersEnabled]);

  const { setEditorView } = useEditor();
  const { setActiveLineNumber } = useCursor();
  
  const isScriptTranslating = (translationState === "running" || translationState === "paused") && translatingTarget?.fileId === activeFileId && translatingTarget?.scriptIndex === activeScriptIndex;
  
  const translatedDocRef = useRef<Text | null>(null);
  const lastScriptKeyRef = useRef("");
  const currentScriptKey = `${activeFileId}::${documentId || scriptFileName || activeScriptIndex}`;
  const positionSessionRef = useRef<EditorPositionSession | null>(null);
  const extensionsRef = useRef<Extension[]>([]);

  const setRawTextRef = useRef(setRawText);
  useEffect(() => {
    setRawTextRef.current = setRawText;
  }, [setRawText]);

  const rawTextDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRawTextRef = useRef<{ doc: Text; original: Text; target: DocumentTarget } | null>(null);
  const documentTargetRef = useRef<DocumentTarget>({ fileId: activeFileId, scriptIndex: activeScriptIndex, scriptFileName });
  const flushPendingRef = useRef(() => {});
  flushPendingRef.current = () => {
    positionSessionRef.current?.flush();
    if (rawTextDebounceTimerRef.current !== null) {
      clearTimeout(rawTextDebounceTimerRef.current);
      rawTextDebounceTimerRef.current = null;
    }
    const pending = pendingRawTextRef.current;
    if (!pending) return;
    pendingRawTextRef.current = null;
    const text = pending.doc.toString();
    if (pending.target.revisionEdit) pending.target.revisionEdit.previousContent = pending.original.toString();
    lastDispatchedTextRef.current = text;
    setRawTextRef.current(text, pending.target);
  };
  useEffect(() => registerPendingEditor(activeFileId, () => flushPendingRef.current(), (script) => {
    const target = documentTargetRef.current;
    if (target.fileId === activeFileId && target.scriptFileName === script) {
      return viewRef.current?.state.doc.toString();
    }
  }, (scriptId, text, translation) => {
    const view = viewRef.current;
    const live = view?.state.field(revisionField, false);
    if (!view || live?.target.documentId !== scriptId || live.target.projectId !== activeFileId) return false;
    if (translation) {
      applyTranslationUpdate(view, text, getScrollArea(view));
      translatedDocRef.current = view.state.doc;
    } else if (view.state.doc.toString() !== text) {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: "rewrite" });
    }
    flushPendingRef.current();
    return true;
  }), [activeFileId]);
  const cursorDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setActiveLineNumberRef = useRef(setActiveLineNumber);
  useEffect(() => {
    setActiveLineNumberRef.current = setActiveLineNumber;
  }, [setActiveLineNumber]);

  const pendingScrollToRef = useRef<number | null>(null);
  const lastDispatchedTextRef = useRef("");
  const lastDispatchedParsedDocRef = useRef<unknown>(null);
  const scrollPositionsRef = useRef<Record<string, number>>({});

  const typewriterModeRef = useRef(typewriterMode);
  useEffect(() => { typewriterModeRef.current = typewriterMode; }, [typewriterMode]);

  useEffect(() => {
    if (viewRef.current) {
      viewRef.current.dispatch({
        effects: typewriterCompartment.reconfigure(
          typewriterMode ? typewriterScrollPlugin : []
        ),
      });
      if (typewriterMode) {
        const token = scriptSwitchToken;
        setTimeout(() => {
          if (scriptSwitchToken !== token || !viewRef.current) return;
          if (viewRef.current) {
            viewRef.current.dispatch({
              effects: EditorView.scrollIntoView(viewRef.current.state.selection.main.head, { y: "center" })
            });
          }
        }, 50);
      }
    }
  }, [typewriterMode]);

  useEffect(() => {
    if (!viewRef.current) return;
    const timer = setTimeout(() => viewRef.current?.requestMeasure(), 500);
    return () => clearTimeout(timer);
  }, [isZenMode]);

  useEffect(() => {
    if (viewRef.current) {
      viewRef.current.dispatch({});
    }
  }, [lineFocusEnabled]);

  useEffect(() => {
    if (viewRef.current) {
      viewRef.current.dispatch({
        effects: spellcheckCompartment.reconfigure(
          spellcheckEnabled ? spellcheckExtension : []
        ),
      });
    }
  }, [spellcheckEnabled]);

  useEffect(() => {
    const handler = () => {
      if (viewRef.current) {
        triggerSpellRecheck(viewRef.current);
      }
    };
    window.addEventListener("dictionary-changed", handler);
    return () => window.removeEventListener("dictionary-changed", handler);
  }, []);

  useEffect(() => {
    if (viewRef.current) {
      viewRef.current.dispatch({
        effects: readOnlyCompartment.reconfigure(
          isScriptTranslating ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []
        ),
      });
    }
  }, [isScriptTranslating]);

  useEffect(() => {
    if (!containerRef.current) return;

    const extensions = [
      selectionGuard,
      history(),
      edgeLineNumbers,
      lineNumbersCompartment.of(lineNumbersEnabled ? [lineNumbers(), highlightActiveLineGutter()] : []),
      cursorLayer,
      ...extraExtensions,
      activeLineAlwaysPlugin,
      keymap.of([
        { key: "Mod-Shift-z", run: redo, preventDefault: true },
        { key: "Alt-ArrowUp", run: () => true },
        { key: "Alt-ArrowDown", run: () => true },
        ...defaultKeymap,
        ...historyKeymap
      ]),
      emptyLineSelectionPlugin,
      rightClickSelectionPreservePlugin,
      editorTheme,
      placeholder("Start writing here"),
      search(),
      searchHighlightPlugin,
      rephraseHighlightField,
      contextMenuHighlightField,
      revisionDisplay,
      readOnlyCompartment.of(isScriptTranslating ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []),
      spellcheckCompartment.of(spellcheckEnabled ? spellcheckExtension : []),
      typewriterCompartment.of(typewriterMode ? typewriterScrollPlugin : []),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet && !update.docChanged) window.dispatchEvent(new Event("plugin-selection"));
        const live = update.state.field(revisionField, false);
        if (live && (update.selectionSet || update.docChanged || live !== update.startState.field(revisionField, false))) {
          window.dispatchEvent(new Event("actone-revision-update"));
        }
        const previous = update.startState.field(revisionField, false);
        if (update.docChanged || live?.revisions !== previous?.revisions) {
          const target = { ...documentTargetRef.current };
          const hydrating = update.transactions.some(tr => tr.annotation(hydrateText));
          const original = pendingRawTextRef.current?.original ?? (hydrating ? update.state.doc : update.startState.doc);
          if (live && (live.revisions || previous?.revisions)) {
            target.scriptId = live.target.documentId;
            target.revisionEdit = { previousContent: "", revisions: live.revisions };
          }
          pendingRawTextRef.current = { doc: update.state.doc, original, target };
          if (rawTextDebounceTimerRef.current !== null) {
            clearTimeout(rawTextDebounceTimerRef.current);
          }
          rawTextDebounceTimerRef.current = setTimeout(() => {
            rawTextDebounceTimerRef.current = null;
            flushPendingRef.current();
          }, 50);
        }

        if (update.selectionSet || update.docChanged) {
          positionSessionRef.current?.schedule();
          const pos = Math.max(0, Math.min(update.state.selection.main.head, update.state.doc.length));
          const lineNum = update.state.doc.lineAt(pos).number;
          const idx = lineNum - 1;
          if (cursorDebounceTimerRef.current !== null) {
            clearTimeout(cursorDebounceTimerRef.current);
            cursorDebounceTimerRef.current = null;
          }
          setActiveLineNumberRef.current(idx);
        }
      }),
    ];

    extensionsRef.current = extensions;

    const savedPosition = readEditorPosition(filePath, scriptFileName);
    const startState = EditorState.create({
      doc: rawText,
      selection: savedPosition ? {
        anchor: Math.min(savedPosition.anchor, rawText.length),
        head: Math.min(savedPosition.head, rawText.length),
      } : undefined,
      extensions: [extensions, revisionExtension(activeFileId, documentId, activeRevisions)],
    });

    const view = new EditorView({
      state: startState,
      parent: containerRef.current,
    });

    viewRef.current = view;
    setEditorView(view);
    
    if (onInit) {
      onInit(view);
    }

    requestAnimationFrame(() => {
      if (viewRef.current === view) view.focus();
    });

    if (typewriterMode && !readEditorPosition(filePath, scriptFileName)) {
      setTimeout(() => {
        if (viewRef.current) {
          viewRef.current.dispatch({
            effects: EditorView.scrollIntoView(viewRef.current.state.selection.main.head, { y: "center" })
          });
        }
      }, 100);
    }

    return () => {
      if (rawTextDebounceTimerRef.current !== null) {
        clearTimeout(rawTextDebounceTimerRef.current);
      }
      flushPendingRef.current();
      positionSessionRef.current?.destroy();
      positionSessionRef.current = null;
      view.destroy();
      viewRef.current = null;
      lastScriptKeyRef.current = "";
      setEditorView(null);
    };
  }, []);

  useEffect(() => {
    if (viewRef.current) {
      const view = viewRef.current;
      const isDifferentScript = lastScriptKeyRef.current !== currentScriptKey;

      if (isDifferentScript) {
        const isInitialDocument = lastScriptKeyRef.current === "";
        if (rawTextDebounceTimerRef.current !== null) {
          clearTimeout(rawTextDebounceTimerRef.current);
          rawTextDebounceTimerRef.current = null;
        }
        flushPendingRef.current();
        documentTargetRef.current = { fileId: activeFileId, scriptIndex: activeScriptIndex, scriptFileName };

        const scrollArea = getScrollArea(view);

        if (lastScriptKeyRef.current) {
          const ids = view.state.field(lineIdsField, false);
          if (lineSessions.current.size >= 64) {
            const oldest = lineSessions.current.keys().next().value;
            if (oldest) lineSessions.current.delete(oldest);
          }
          if (ids) lineSessions.current.set(lastScriptKeyRef.current, { text: view.state.doc, ids });
          if (scrollArea) {
            scrollPositionsRef.current[lastScriptKeyRef.current] = scrollArea.scrollTop;
          }
        }

        lastScriptKeyRef.current = currentScriptKey;
        scriptSwitchToken += 1;
        const token = scriptSwitchToken;

        const savedPosition = readEditorPosition(filePath, scriptFileName);
        if (savedPosition) {
          scrollPositionsRef.current[currentScriptKey] = savedPosition.scrollTop;
        }

        if (!isInitialDocument) {
          const cached = lineSessions.current.get(currentScriptKey);
          lineSessions.current.delete(currentScriptKey);
          const restore = cached && cached.text.toString() === rawText
            ? [lineIdsField.init(() => cached.ids)] : [];
          const newState = EditorState.create({
            doc: rawText,
            selection: savedPosition ? {
              anchor: Math.min(savedPosition.anchor, rawText.length),
              head: Math.min(savedPosition.head, rawText.length),
            } : undefined,
            extensions: [restore, extensionsRef.current, revisionExtension(activeFileId, documentId, activeRevisions)]
          });
          view.setState(newState);
        }

        setActiveLineNumberRef.current(view.state.doc.lineAt(view.state.selection.main.head).number - 1);

        const effects = [
          lineNumbersCompartment.reconfigure(lineNumbersEnabled ? [lineNumbers(), highlightActiveLineGutter()] : []),
          readOnlyCompartment.reconfigure(isScriptTranslating ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : []),
          spellcheckCompartment.reconfigure(
            spellcheckEnabled ? spellcheckExtension : []
          ),
          typewriterCompartment.reconfigure(
            typewriterModeRef.current ? typewriterScrollPlugin : []
          )
        ];
        
        view.dispatch({ effects });
        
        if (onScriptSwitch) {
          onScriptSwitch(view);
        }

        pendingScrollToRef.current = null;

        requestAnimationFrame(() => {
          if (scriptSwitchToken !== token || !viewRef.current) return;
          view.focus();
        });

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (scriptSwitchToken !== token || !viewRef.current) return;
            if (scrollPositionsRef.current[currentScriptKey] === undefined) {
              view.dispatch({
                effects: EditorView.scrollIntoView(view.state.selection.main.head, {
                  y: typewriterModeRef.current ? "center" : "nearest"
                })
              });
            }
          });
        });
      } else {
        if (pendingRawTextRef.current !== null || rawText === lastDispatchedTextRef.current) return;
        const docCurrent = view.state.doc.toString();
        if (isScriptTranslating && rawText !== docCurrent) {
          applyTranslationUpdate(view, rawText, getScrollArea(view));
          translatedDocRef.current = view.state.doc;
          return;
        }
        if (rawText !== docCurrent) {
          const scrollArea = getScrollArea(view);
          const savedScrollTop = scrollArea ? scrollArea.scrollTop : null;

          const currentSel = view.state.selection.main;
          const newAnchor = Math.min(currentSel.anchor, rawText.length);
          const newHead = Math.min(currentSel.head, rawText.length);

          try {
            const dmp = new DiffMatchPatch();
            const diffs = dmp.diff_main(docCurrent, rawText);
            dmp.diff_cleanupEfficiency(diffs);

            const changes: { from: number; to: number; insert: string }[] = [];
            let pos = 0;
            for (const [op, text] of diffs) {
              if (op === 0) {
                pos += text.length;
              } else if (op === -1) {
                changes.push({ from: pos, to: pos + text.length, insert: "" });
                pos += text.length;
              } else if (op === 1) {
                changes.push({ from: pos, to: pos, insert: text });
              }
            }

            if (changes.length > 0) {
              view.dispatch({
                changes,
                annotations: [hydrateText.of(true), Transaction.addToHistory.of(false)],
                selection: { anchor: newAnchor, head: newHead },
                scrollIntoView: false
              });
            }
          } catch {
            view.dispatch({
              changes: { from: 0, to: view.state.doc.length, insert: rawText },
              annotations: [hydrateText.of(true), Transaction.addToHistory.of(false)],
              selection: { anchor: newAnchor, head: newHead },
              scrollIntoView: false
            });
          }

          if (savedScrollTop !== null && scrollArea) {
            const token = scriptSwitchToken;
            scrollArea.scrollTop = savedScrollTop;
            requestAnimationFrame(() => {
              if (scriptSwitchToken === token) {
                scrollArea.scrollTop = savedScrollTop;
              }
            });
          }
        }
      }
    }
  }, [rawText, currentScriptKey]);

  // Passive cleanup runs after React removes the editor DOM, when the browser
  // may already have clamped the shared scroll area to zero. Save before removal.
  useLayoutEffect(() => () => {
    positionSessionRef.current?.destroy();
  }, [filePath, currentScriptKey, scriptFileName]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const session = trackEditorPosition(
      view, getScrollArea(view), filePath, scriptFileName,
      readEditorPosition(filePath, scriptFileName) ?? (
        scrollPositionsRef.current[currentScriptKey] !== undefined
          ? { scrollTop: scrollPositionsRef.current[currentScriptKey], scrollLeft: 0 }
          : null
      ),
    );
    positionSessionRef.current = session;
    return () => {
      session.destroy();
      if (positionSessionRef.current === session) positionSessionRef.current = null;
    };
  }, [filePath, currentScriptKey, scriptFileName]);

  useEffect(() => {
    if (viewRef.current) {
      const view = viewRef.current;
      // During reopening, parser/layout updates must not preserve a temporary
      // top-of-document viewport over the saved viewport restoration.
      if (positionSessionRef.current?.isRestoring()) return;
      if (translatedDocRef.current === view.state.doc && pendingScrollToRef.current === null) return;
      translatedDocRef.current = null;
      const screenText = parsedDoc.screenplayText;
      const pendingTarget = pendingScrollToRef.current;

      if (screenText === lastDispatchedTextRef.current && parsedDoc === lastDispatchedParsedDocRef.current && pendingTarget === null) return;

      let prevCursorY: number | null = null;
      try {
        const coords = view.coordsAtPos(view.state.selection.main.head);
        if (coords) prevCursorY = coords.top;
      } catch {
        void 0;
      }

      const isExternalTextChange = screenText !== lastDispatchedTextRef.current;

      if (isExternalTextChange) {
        lastDispatchedTextRef.current = screenText;
        lastDispatchedParsedDocRef.current = parsedDoc;
      } else if (parsedDoc !== lastDispatchedParsedDocRef.current) {
        lastDispatchedParsedDocRef.current = parsedDoc;
      }

      const scrollToPendingTarget = () => {
        const target = pendingScrollToRef.current;
        if (target === null) return;
        pendingScrollToRef.current = null;
        const token = scriptSwitchToken;

        view.requestMeasure({
          read(v) {
            if (scriptSwitchToken !== token) return null;
            const targetPos = Math.min(target, v.state.doc.length);
            const coords = v.coordsAtPos(targetPos);
            const scrollArea = getScrollArea(v);
            if (!coords || !scrollArea) return null;
            const areaRect = scrollArea.getBoundingClientRect();
            const targetY = pendingScrollTargetY(
              scrollArea.scrollTop,
              coords.top,
              areaRect.top,
              areaRect.height
            );
            return { scrollArea, targetY };
          },
          write(measureResult) {
            if (!measureResult) return;
            measureResult.scrollArea.scrollTo({ top: measureResult.targetY, behavior: 'auto' });
          }
        });
      };

      if (prevCursorY !== null && view.hasFocus && pendingScrollToRef.current === null && !isExternalTextChange && !typewriterModeRef.current) {
        const token = scriptSwitchToken;
        const savedPrevCursorY = prevCursorY;

        view.requestMeasure({
          read(v) {
            if (scriptSwitchToken !== token) return null;
            const currentHead = v.state.selection.main.head;
            const coords = v.coordsAtPos(currentHead);
            if (!coords) return null;
            const diff = coords.top - savedPrevCursorY;
            if (Math.abs(diff) <= 0.5) return null;
            const scrollArea = getScrollArea(v);
            return scrollArea ? { scrollArea, diff } : null;
          },
          write(measureResult) {
            if (!measureResult) return;
            measureResult.scrollArea.scrollTop += measureResult.diff;
          }
        });
        scrollToPendingTarget();
      } else if (isExternalTextChange && pendingScrollToRef.current === null) {
        const scrollArea = getScrollArea(view);
        if (scrollArea) {
          const currentScrollTop = scrollArea.scrollTop;
          const token = scriptSwitchToken;
          view.requestMeasure({
            read() {
              if (scriptSwitchToken !== token) return null;
              return { scrollArea, currentScrollTop };
            },
            write(measureResult) {
              if (!measureResult) return;
              measureResult.scrollArea.scrollTop = measureResult.currentScrollTop;
            }
          });
        }
        scrollToPendingTarget();
      } else {
        scrollToPendingTarget();
      }
    }
  }, [parsedDoc]);

  return viewRef;
}
