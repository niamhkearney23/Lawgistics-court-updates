import { Fragment, type ReactElement } from "react";

/**
 * Turns the plain text of a saved proposal draft into headings, lists and paragraphs for the print view.
 *
 * The text is written by staff but quotes what an enquirer typed, so it is never treated as markup: every
 * character ends up as React text, and anything that looks like a tag is printed as it was typed.
 *
 * The rules, and nothing more:
 *   "# Title"           a main heading
 *   "## Title"          a section heading
 *   "- item"            consecutive lines make a bulleted list
 *   "1. item"           consecutive lines make a numbered list
 *   "   more"           an indented line directly under a list item stays inside that item
 *   a blank line        ends the paragraph or list before it
 *   anything else       paragraph text; lines that follow one another stay on separate lines
 */

export type ProposalBlock =
  | { type: "h1" | "h2"; text: string }
  | { type: "p"; lines: string[] }
  | { type: "ul"; items: string[][] }
  | { type: "ol"; start: number; items: string[][] };

const HEADING_1 = /^# +(\S.*)$/;
const HEADING_2 = /^## +(\S.*)$/;
const BULLET = /^- +(.*)$/;
const NUMBERED = /^(\d{1,4})\. +(.*)$/;
const INDENTED = /^[ \t]+\S/;

export function parseProposalText(text: string): ProposalBlock[] {
  const blocks: ProposalBlock[] = [];
  let open: ProposalBlock | null = null;

  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();

    if (line.trim() === "") {
      open = null;
      continue;
    }

    // An indented line under a list item belongs to that item ("   You keep: ...").
    if (INDENTED.test(line) && open && (open.type === "ul" || open.type === "ol")) {
      open.items[open.items.length - 1]?.push(line.trim());
      continue;
    }

    const second = HEADING_2.exec(line);
    if (second?.[1] !== undefined) {
      blocks.push({ type: "h2", text: second[1] });
      open = null;
      continue;
    }

    const first = HEADING_1.exec(line);
    if (first?.[1] !== undefined) {
      blocks.push({ type: "h1", text: first[1] });
      open = null;
      continue;
    }

    const bullet = BULLET.exec(line);
    if (bullet) {
      if (open?.type !== "ul") {
        open = { type: "ul", items: [] };
        blocks.push(open);
      }
      open.items.push([bullet[1] ?? ""]);
      continue;
    }

    const numbered = NUMBERED.exec(line);
    if (numbered) {
      if (open?.type !== "ol") {
        open = { type: "ol", start: Number(numbered[1]), items: [] };
        blocks.push(open);
      }
      open.items.push([numbered[2] ?? ""]);
      continue;
    }

    if (open?.type !== "p") {
      open = { type: "p", lines: [] };
      blocks.push(open);
    }
    open.lines.push(line.trim());
  }

  return blocks;
}

/** Lines of one paragraph or list item, each on its own line. */
function Lines({ lines }: { lines: readonly string[] }) {
  return (
    <>
      {lines.map((line, index) => (
        <Fragment key={index}>
          {index > 0 ? <br /> : null}
          {line}
        </Fragment>
      ))}
    </>
  );
}

function renderBlock(block: ProposalBlock, key: number): ReactElement {
  switch (block.type) {
    case "h1":
      return <h1 key={key}>{block.text}</h1>;
    case "h2":
      return <h2 key={key}>{block.text}</h2>;
    case "ul":
      return (
        <ul key={key}>
          {block.items.map((item, index) => (
            <li key={index}>
              <Lines lines={item} />
            </li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol key={key} start={block.start}>
          {block.items.map((item, index) => (
            <li key={index}>
              <Lines lines={item} />
            </li>
          ))}
        </ol>
      );
    case "p":
      return (
        <p key={key}>
          <Lines lines={block.lines} />
        </p>
      );
  }
}

export function renderProposalBlocks(blocks: readonly ProposalBlock[]): ReactElement[] {
  return blocks.map(renderBlock);
}

/** The whole draft as React elements. Nothing in `text` is ever interpreted as HTML. */
export function ProposalText({ text }: { text: string }) {
  return <>{renderProposalBlocks(parseProposalText(text))}</>;
}
