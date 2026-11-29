import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProposalText, parseProposalText } from "@/components/admin/proposal-text";
import { buildDraft } from "@/lib/drafts";

const html = (text: string): string => renderToStaticMarkup(createElement(ProposalText, { text }));

describe("reading a proposal draft into blocks", () => {
  it("turns '# ' and '## ' lines into headings", () => {
    expect(parseProposalText("# Proposal\n\n## Fee")).toEqual([
      { type: "h1", text: "Proposal" },
      { type: "h2", text: "Fee" },
    ]);
  });

  it("needs the space after the hashes, and leaves deeper levels as text", () => {
    expect(parseProposalText("#Proposal\n\n### Third level")).toEqual([
      { type: "p", lines: ["#Proposal"] },
      { type: "p", lines: ["### Third level"] },
    ]);
  });

  it("gathers consecutive '- ' lines into one bulleted list and starts a new one after a blank line", () => {
    expect(parseProposalText("- one\n- two\n\n- three")).toEqual([
      { type: "ul", items: [["one"], ["two"]] },
      { type: "ul", items: [["three"]] },
    ]);
  });

  it("gathers numbered lines into one list and keeps an indented line inside its item", () => {
    const blocks = parseProposalText("1. Review. We map the workflow.\n   You keep: the written map.\n2. Set-up.\n   You keep: the register.");
    expect(blocks).toEqual([
      {
        type: "ol",
        start: 1,
        items: [
          ["Review. We map the workflow.", "You keep: the written map."],
          ["Set-up.", "You keep: the register."],
        ],
      },
    ]);
  });

  it("remembers the number a list starts at, so a list split by a blank line keeps counting", () => {
    expect(parseProposalText("1. one\n\n2. two")).toEqual([
      { type: "ol", start: 1, items: [["one"]] },
      { type: "ol", start: 2, items: [["two"]] },
    ]);
  });

  it("keeps an indented line under a bullet inside that bullet", () => {
    expect(parseProposalText("- Weeks 1 to 2: review\n  with the principal")).toEqual([
      { type: "ul", items: [["Weeks 1 to 2: review", "with the principal"]] },
    ]);
  });

  it("separates paragraphs at blank lines and keeps the lines of one paragraph apart", () => {
    expect(parseProposalText("Prepared for: Sample Person\nDate: 4 Dec 2026\n\n\nSecond paragraph.\r\nStill the second.")).toEqual([
      { type: "p", lines: ["Prepared for: Sample Person", "Date: 4 Dec 2026"] },
      { type: "p", lines: ["Second paragraph.", "Still the second."] },
    ]);
  });

  it("ends a list at the first line that is neither an item nor indented", () => {
    expect(parseProposalText("- one\nPlain text\n1. first\n## Heading\nAfter")).toEqual([
      { type: "ul", items: [["one"]] },
      { type: "p", lines: ["Plain text"] },
      { type: "ol", start: 1, items: [["first"]] },
      { type: "h2", text: "Heading" },
      { type: "p", lines: ["After"] },
    ]);
  });

  it("treats an indented line that follows a paragraph as part of the paragraph", () => {
    expect(parseProposalText("First line\n   indented line")).toEqual([{ type: "p", lines: ["First line", "indented line"] }]);
  });

  it("returns nothing for empty text", () => {
    expect(parseProposalText("")).toEqual([]);
    expect(parseProposalText("\n  \n\t\n")).toEqual([]);
  });
});

describe("rendering a proposal draft", () => {
  it("produces headings, lists and paragraphs", () => {
    expect(html("# Proposal\n\nPrepared for: Sample Person\nDate: 4 Dec 2026\n\n## Timeline\n\n- Weeks 1 to 2\n- Weeks 3 to 4")).toBe(
      "<h1>Proposal</h1><p>Prepared for: Sample Person<br/>Date: 4 Dec 2026</p><h2>Timeline</h2><ul><li>Weeks 1 to 2</li><li>Weeks 3 to 4</li></ul>",
    );
  });

  it("renders a numbered list with its continuation lines inside the items", () => {
    expect(html("1. Review.\n   You keep: the map.\n2. Set-up.")).toBe(
      '<ol start="1"><li>Review.<br/>You keep: the map.</li><li>Set-up.</li></ol>',
    );
  });

  it("prints markup in the text as text, never as elements", () => {
    const out = html('# <script>alert("x")</script>\n\n<img src=x onerror=alert(1)>\n\n- <b>bold</b>\n\n1. <a href="javascript:alert(1)">link</a>');
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
    expect(out).not.toContain("<b>");
    expect(out).not.toContain("<a ");
    expect(out).toContain("<h1>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</h1>");
    expect(out).toContain("<p>&lt;img src=x onerror=alert(1)&gt;</p>");
    expect(out).toContain("<li>&lt;b&gt;bold&lt;/b&gt;</li>");
  });

  it("only ever emits the six plain elements it knows", () => {
    const hostile = '# a\n## b\n- c\n1. d\n   e\n\nf <iframe src="//x"></iframe>\n<style>body{display:none}</style>';
    const tags = new Set(Array.from(html(hostile).matchAll(/<\/?([a-z0-9]+)/g), (match) => match[1]));
    expect([...tags].sort()).toEqual(["br", "h1", "h2", "li", "ol", "p", "ul"]);
  });

  it("lays out the real proposal template: one main heading, its sections, a numbered list of deliverables", () => {
    const draft = buildDraft(
      "proposal",
      {
        reference: "LG-TEST22",
        name: "Sample Person",
        firmName: "Example & Co (sample)",
        currentTools: "",
        mainProblem: "New matters arrive by WhatsApp <b>and</b> nobody records them.",
        proposalFeeSen: null,
        proposalMonthlySen: null,
      },
      "Sample Sender",
      "2026-12-04",
    );
    const blocks = parseProposalText(draft.body);
    expect(blocks.filter((block) => block.type === "h1")).toEqual([{ type: "h1", text: "Proposal: Practice Operations Pilot" }]);
    expect(blocks.filter((block) => block.type === "h2").length).toBeGreaterThanOrEqual(8);
    const deliverables = blocks.find((block) => block.type === "ol");
    expect(deliverables?.type === "ol" && deliverables.items.length).toBeGreaterThan(1);
    expect(deliverables?.type === "ol" && deliverables.items.every((item) => item.length === 2 && item[1]?.startsWith("You keep: "))).toBe(true);
    const out = html(draft.body);
    expect(out).toContain("Example &amp; Co (sample)");
    expect(out).toContain("&lt;b&gt;and&lt;/b&gt;");
    expect(out).not.toContain("<b>");
  });
});
