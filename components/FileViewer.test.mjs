import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@/hooks/useI18n");
const { DiffView, SplitDiffView, highlightedSourceView, lightweightSourceRows } = await jiti.import("./FileViewer.tsx");
const {
  FILE_CODE_STYLE,
  FILE_LINE_NUMBER_STYLE,
  FILE_PINNED_LINE_NUMBER_STYLE,
  SOURCE_HIGHLIGHT_MAX_LINES,
  SPLIT_DIFF_MIN_WIDTH,
  fileHasPreview,
  fileSourceView,
} = await jiti.import("@/lib/file-viewer-source");
const { HTML_PREVIEW_MAX_BYTES } = await jiti.import("@/lib/file-types");

const source = await readFile(new URL("./FileViewer.tsx", import.meta.url), "utf8");

/**
 * TextFileViewer's source views for a loaded file, without mounting the
 * file-fetching component: the lightweight rows (null when the file does not
 * take them) and the highlighted element.
 */
function render(data, displayMode, hasGitDiff = false, isDeletedDiff = false, wrapLines = false, filePath = "/tmp/file.txt", targetLines = undefined) {
  const sourceLines = data.content.split("\n");
  const { language, useLightweightSource } = fileSourceView({ data, filePath, displayMode, hasGitDiff, isDeletedDiff, lineCount: sourceLines.length });
  return {
    lightweightSourceLines: useLightweightSource ? lightweightSourceRows(sourceLines, targetLines, wrapLines) : null,
    highlightedSource: highlightedSourceView({ content: data.content, language, prismReady: true, isDark: false, wrapLines, targetLines }),
  };
}

/** The element tree a component returns, its hooks run inside a real render. */
function elementOf(Component, props) {
  let tree;
  function Capture() {
    tree = Component(props);
    return null;
  }
  renderToStaticMarkup(React.createElement(I18nProvider, null, React.createElement(Capture)));
  return tree;
}

test("large source previews bypass the per-line syntax highlighter", () => {
  assert.match(source, /const SOURCE_HIGHLIGHT_MAX_LINES = 1_000;/);
  assert.match(source, /const useLightweightSource = sourceLines\.length > SOURCE_HIGHLIGHT_MAX_LINES/);

  // Both source trees are memoized so unrelated re-renders (panel open/close,
  // selection changes) reuse them instead of rebuilding every line element.
  assert.match(source, /const highlightedSource = useMemo\(/);

  const lightweightStart = source.indexOf("const lightweightSourceLines = useMemo(");
  const lightweightEnd = source.indexOf("[sourceLines, useLightweightSource, wrapLines]", lightweightStart);
  assert.notEqual(lightweightStart, -1);
  assert.notEqual(lightweightEnd, -1);

  const lightweightSource = source.slice(lightweightStart, lightweightEnd);
  assert.match(lightweightSource, /useLightweightSource \? sourceLines\.map\(\(line, lineIndex\) =>/);
  assert.match(lightweightSource, /className="file-source-line"/);
  assert.match(lightweightSource, /className="file-source-line-content"/);
  assert.match(lightweightSource, /style=\{FILE_LINE_NUMBER_STYLE\}/);

  // The lightweight branch still wins over the syntax highlighter in the JSX.
  const branchStart = source.indexOf(") : useLightweightSource ? (");
  assert.notEqual(branchStart, -1);
  assert.match(source.slice(branchStart), /className="file-source-view is-lightweight"/);
  assert.notEqual(source.indexOf("highlightedSource", branchStart), -1);
});

test("lightweight source rows are skipped for highlighted, diff, and preview views", () => {
  // Execute the source-view calculations without mounting the file-fetching component.
  const file = ts.createSourceFile("FileViewer.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const viewer = file.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === "TextFileViewer");
  const calculations = viewer.body.statements.filter((node) =>
    ts.isVariableStatement(node) && node.declarationList.declarations.some((declaration) =>
      ["viewerContent", "sourceLines", "language", "isBinary", "isDelimitedTable", "isHtml", "isMarkdown", "hasPreview", "effectiveDisplayMode", "useLightweightSource", "lightweightSourceLines"].includes(declaration.name.getText(file)),
    ),
  ).map((node) => node.getText(file)).join("\n");
  const { outputText } = ts.transpileModule(`
    return (data, displayMode, hasGitDiff = false, isDeletedDiff = false, wrapLines = false) => {
      const SOURCE_HIGHLIGHT_MAX_LINES = 1_000;
      const FILE_LINE_NUMBER_STYLE = {};
      const filePath = "notes.txt";
      const isDelimitedTablePath = (path) => /\.(csv|tsv)$/i.test(path);
      ${calculations}
      return lightweightSourceLines;
    };
  `, { compilerOptions: { jsx: ts.JsxEmit.React } });
  const render = new Function("React", "useMemo", outputText)(React, (calculate) => calculate());
  const large = { content: "line\n".repeat(1_000), language: "text" };

  assert.equal(rows({ ...large, content: "line\n".repeat(999) }, "source"), null);
  assert.equal(rows(large, "diff", true), null);
  assert.equal(rows(large, "source", true, true), null);
  for (const language of ["html", "markdown"]) {
    assert.equal(rows({ ...large, language }, "preview"), null);
  }
  for (const mode of ["source", "diff", "preview"]) {
    const modeRows = rows(large, mode);
    assert.equal(modeRows.length, 1_001, `${mode} must retain its source fallback`);
    assert.equal(modeRows[0].props["data-line-number"], 1);
    assert.equal(modeRows[0].props.children[1].props.children, "line");
  }
  assert.equal(rows(large, "source", false, false, true)[0].props.children[1].props.style.whiteSpace, "pre-wrap");

  // A link's lines are marked, and only those.
  const marked = rows({ ...large, content: "line\n".repeat(1_200) }, "source", false, false, false, "/tmp/file.txt", { start: 10, end: 12 })
    .filter((row) => row.props.className.includes("is-link-target"))
    .map((row) => row.props["data-line-number"]);
  assert.deepEqual(marked, [10, 11, 12]);
});

test("markdown preview links carry PDF page fragments", () => {
  assert.match(source, /parsePdfPageFragment/);
  assert.match(source, /onOpenFile\(linkedFile, parsePdfPageFragment\(href\) \?\? undefined, parseFileLine\(href\)\)/);
});

test("the split diff sets each old line beside the line that replaced it", () => {
  const patch = [
    "--- a/app.ts",
    "+++ b/app.ts",
    "@@ -1,3 +1,4 @@",
    " keep",
    "-old one",
    "-old two",
    "+new one",
    "+new two",
    "+added",
    " end",
  ].join("\n");
  const view = elementOf(SplitDiffView, { patch, language: "text", prismReady: false, isDark: false });
  const cells = view.props.children;
  const text = (cell) => cell.props.children[2].props.children;
  const number = (cell) => cell.props.children[0].props.children;
  // Two cells a row: left the old file, right the new one.
  assert.deepEqual(cells.map(text), ["keep", "keep", "old one", "new one", "old two", "new two", " ", "added", "end", "end"]);
  assert.deepEqual(cells.map(number), [1, 1, 2, 2, 3, 3, "", 4, 4, 5]);

  // Two equal halves of the box, lines wrapping inside them: an unwrapped
  // column as wide as the longest line pushed the new side off a narrow panel.
  assert.equal(view.props.style.gridTemplateColumns, "minmax(0, 1fr) minmax(0, 1fr)");
  assert.equal(view.props.style.width, undefined);
  assert.equal(cells[0].props.children[2].props.style.whiteSpace, "pre-wrap");
});

test("the diff takes two columns only where the viewer's own box has room for them", () => {
  // The box's width decides, never the window's: a desktop window holds a file
  // panel as narrow as a phone.
  assert.match(source, /setLayout\(box\.clientWidth >= SPLIT_DIFF_MIN_WIDTH \? "split" : "stacked"\)/);
  assert.match(source, /const diffLayout = useDiffLayout\(contentBox\);/);
  assert.match(source, /ref=\{attachContentBox\}\s+className="file-viewer-content"/);
  assert.match(source, /<MemoizedDiffView[\s\S]{0,400}layout=\{diffLayout\}[\s\S]{0,40}\/>/);
  // The panel's default width on a desktop (at least 360px, 42% of the window:
  // 538px at 1280) splits; a phone's 390px panel does not.
  const minWidth = SPLIT_DIFF_MIN_WIDTH;
  assert.ok(minWidth <= 0.42 * 1280 && minWidth > 390);
});

test("a link's chunks stop loading by themselves once one fails", () => {
  // Each failed chunk ends `loadingMore`, which re-runs the effect at the same
  // offset: without the error guard it asked hundreds of times a second.
  const effect = source.match(/\/\/ Load more by itself[\s\S]*?\}, \[[^\]]*\]\);/)?.[0];
  assert.ok(effect, "the auto-load effect is found");
  assert.match(effect, /if \([^)]*\berror\b[^)]*\) return;/);
  assert.match(effect, /\}, \[[^\]]*\berror\b[^\]]*\]\);$/);
});
