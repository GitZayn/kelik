/**
 * Missing Builder blocks (Slice A): audio, footnotes, pullquote,
 * page-break, read-more, the post family, comments list + form,
 * log in/out, page list, archives, categories, tag cloud, latest
 * comments, calendar, RSS, avatar, template part, and extension
 * component placement.
 *
 * Each block is a language construct in src/grammar.ts that parses
 * onto existing node shapes (QUERY/BIND for dynamic data, FORM for
 * the comment form, INCLUDE for template parts, USE for extension
 * components) and carries an `origin` marker for validation
 * (KL3178), formatting, and print round-trips. Dynamic blocks read
 * build-supplied snapshot rows (liveSnapshots) and render honest
 * fallback/empty text when no rows are supplied — never invented
 * posts, comments, or counts.
 */

import { describe, expect, it } from "vitest";

import { compile } from "../src/compiler.js";
import { formatSource } from "../src/fmt.js";
import {
  BODY_COMMANDS,
  COMMANDS,
  ERROR_CODES,
  QUERY_BUILTIN_SOURCES,
} from "../src/grammar.js";
import { parse } from "../src/parser.js";
import { canonicalize, print } from "../src/printer.js";
import {
  BLOCK_PALETTE,
  addBlock,
  builderBlock,
  listBlocks,
} from "../src/builder/kelik-builder.js";
import { blankPageSource } from "../src/builder/studio-core.js";

const NEW_IDS = [
  "audio",
  "footnotes",
  "pullquote",
  "page-break",
  "read-more",
  "post-title",
  "post-content",
  "post-excerpt",
  "post-featured-image",
  "post-date",
  "post-author",
  "post-categories",
  "post-tags",
  "post-navigation",
  "comments",
  "comment-form",
  "login-out",
  "page-list",
  "archives",
  "categories",
  "tag-cloud",
  "latest-comments",
  "calendar",
  "rss",
  "avatar",
  "template-part",
  "extension-component",
] as const;

const NEW_COMMANDS = [
  "AUDIO", "PULLQUOTE", "FOOTNOTES", "NOTE", "PAGEBREAK", "READMORE",
  "POSTTITLE", "POSTCONTENT", "POSTEXCERPT", "POSTIMAGE", "POSTDATE",
  "POSTAUTHOR", "POSTCATEGORIES", "POSTTAGS", "POSTNAV", "COMMENTS",
  "COMMENTFORM", "LOGINOUT", "PAGELIST", "ARCHIVES", "CATEGORIES",
  "TAGCLOUD", "LATESTCOMMENTS", "CALENDAR", "RSS", "AVATAR",
  "TEMPLATEPART", "EXTENSION",
];

const BASE = blankPageSource("Missing Blocks Test");

function page(body: string): string {
  return [
    'PAGE "T"',
    "HEAD",
    '    TITLE "T"',
    "END HEAD",
    "BODY",
    "    MAIN",
    '        H1 "T"',
    body,
    "    END MAIN",
    "END BODY",
    "END PAGE",
    "",
  ].join("\n");
}

function errors(source: string, options?: Parameters<typeof compile>[1]) {
  return compile(source, options).diagnostics.filter(
    (d) => d.severity === "error",
  );
}

describe("missing Builder blocks — palette", () => {
  it("offers every new block exactly once (palette is 101)", () => {
    const ids = BLOCK_PALETTE.map((b) => b.id);
    for (const id of NEW_IDS) expect(ids).toContain(id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(101);
  });

  it("each block inserts as one block and compiles with zero errors", () => {
    for (const id of NEW_IDS) {
      const { source } = addBlock(BASE, id);
      expect(listBlocks(source), id).toHaveLength(listBlocks(BASE).length + 1);
      expect(
        errors(source).map((d) => `${d.code} ${d.message}`),
        id,
      ).toEqual([]);
    }
  });

  it("only template-part and extension-component add a warning (KL3178 placeholder)", () => {
    const baseWarnings = compile(BASE)
      .diagnostics.filter((d) => d.severity !== "error")
      .map((d) => d.code);
    for (const id of NEW_IDS) {
      const { source } = addBlock(BASE, id);
      const warnings = compile(source)
        .diagnostics.filter((d) => d.severity !== "error")
        .map((d) => d.code);
      for (const code of baseWarnings) {
        const at = warnings.indexOf(code);
        if (at >= 0) warnings.splice(at, 1);
      }
      expect(warnings, id).toEqual(
        id === "template-part" || id === "extension-component"
          ? ["KL3178"]
          : [],
      );
    }
  });

  it("no placeholder invents a price; image blocks carry alt text", () => {
    for (const id of NEW_IDS) {
      expect(builderBlock(id).source, id).not.toMatch(/[£$€]\s?\d/);
    }
    expect(builderBlock("post-featured-image").source).toMatch(/ALT "[^"]+"/);
    expect(builderBlock("avatar").source).toMatch(/ALT "[^"]+"/);
  });

  it("dynamic blocks show honest fallback text with no snapshot rows", () => {
    const expectations: Record<string, string> = {
      "post-title": "Your post title",
      "post-content": "Your post text appears here on a post page.",
      "post-excerpt": "A one or two sentence summary of this post.",
      "post-date": "Published on your publish date",
      "post-author": "By Your name",
      "post-categories": "Filed under Your categories",
      "post-tags": "Tagged Your tags",
      "post-navigation": "Previous and next post links appear here",
      comments: "No comments yet",
      archives: "Monthly archives appear here",
      categories: "Your categories appear here",
      "tag-cloud": "Your tags appear here",
      "latest-comments": "New comments will appear here.",
      "page-list": "Your page links appear here",
    };
    for (const [id, text] of Object.entries(expectations)) {
      const { source } = addBlock(BASE, id);
      expect(compile(source).html, id).toContain(text);
    }
    // Featured image falls back to the placeholder image, not text.
    const { source } = addBlock(BASE, "post-featured-image");
    expect(compile(source).html).toContain("images/your-photo.jpg");
  });
});

describe("missing Builder blocks — grammar", () => {
  it("registers every new command and KL3178", () => {
    const names = COMMANDS.map((c) => c.name);
    for (const name of NEW_COMMANDS) {
      expect(names, name).toContain(name);
      expect(BODY_COMMANDS, name).toContain(name);
    }
    expect(ERROR_CODES.map((e) => e.code)).toContain("KL3178");
    for (const source of [
      "post", "comments", "pages", "categories", "tags", "archives", "feed",
    ]) {
      expect(QUERY_BUILTIN_SOURCES).toContain(source);
    }
  });
});

describe("audio", () => {
  const source = page(
    [
      "        AUDIO",
      '            SOURCE "audio/episode-1.mp3"',
      '            TITLE "Episode one"',
      "        END AUDIO",
    ].join("\n"),
  );

  it("renders a native audio player with an accessible name", () => {
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("<audio");
    expect(result.html).toContain("controls");
    expect(result.html).toContain('src="audio/episode-1.mp3"');
    expect(result.html).toContain('aria-label="Episode one"');
  });

  it("canvas target carries a play-audio mirror link", () => {
    const result = compile(source, { target: "canvas" });
    expect(errors(source, { target: "canvas" })).toEqual([]);
    expect(result.html).toContain("Play audio: Episode one");
  });

  it("requires SOURCE", () => {
    const bad = page("        AUDIO\n        END AUDIO");
    // AUDIO is a real prop block, so the generic required-prop
    // check (KL3002) fires rather than KL3178.
    expect(errors(bad).map((d) => d.code)).toContain("KL3002");
  });
});

describe("footnotes, pullquote, page break, read more", () => {
  it("numbers footnotes in order", () => {
    const source = page(
      [
        '        P "A claim [1] and another [2]."',
        "        FOOTNOTES",
        '            NOTE "First source."',
        '            NOTE "Second source."',
        "        END FOOTNOTES",
      ].join("\n"),
    );
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("1. First source.");
    expect(result.html).toContain("2. Second source.");
  });

  it("rejects a NOTE outside FOOTNOTES and empty FOOTNOTES", () => {
    expect(errors(page('        NOTE "Orphan."')).map((d) => d.code)).toContain("KL3178");
    expect(
      errors(page("        FOOTNOTES\n        END FOOTNOTES")).map((d) => d.code),
    ).toContain("KL3178");
  });

  it("renders pullquote children and a page break", () => {
    const source = page(
      [
        "        PULLQUOTE",
        '            P "The line to remember."',
        '            TEXT "— The author"',
        "        END PULLQUOTE",
        '        P "Before."',
        "        PAGEBREAK",
        '        P "After."',
      ].join("\n"),
    );
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("The line to remember.");
    expect(result.html).toContain("break-after");
  });

  it("renders read-more as a link and requires URL", () => {
    const source = page(
      [
        "        READMORE",
        '            URL "/posts/hello"',
        '            TEXT "Read the full post"',
        "        END READMORE",
      ].join("\n"),
    );
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain('href="/posts/hello"');
    expect(result.html).toContain("Read the full post");
    expect(
      errors(page("        READMORE\n        END READMORE")).map((d) => d.code),
    ).toContain("KL3178");
  });
});

describe("post family", () => {
  const postRow = {
    slug: "hello",
    title: "Hello World",
    body: "The full post text.",
    excerpt: "A short summary.",
    cover: "images/hello.jpg",
    cover_alt: "A hello sign",
    date: "2026-12-01",
    date_label: "1 December 2026",
    url: "/posts/hello",
    categories: "News, Guides",
    tags: "intro, welcome",
    author: "Sam",
    prev_title: "Earlier Post",
    prev_url: "/posts/earlier",
    next_title: "Later Post",
    next_url: "/posts/later",
  };
  const body = [
    "        POSTTITLE",
    '            LEVEL "2"',
    "        END POSTTITLE",
    "        POSTDATE",
    '            PREFIX "Published "',
    "        END POSTDATE",
    "        POSTAUTHOR",
    '            PREFIX "By "',
    "        END POSTAUTHOR",
    "        POSTIMAGE",
    "        END POSTIMAGE",
    "        POSTEXCERPT",
    "        END POSTEXCERPT",
    "        POSTCONTENT",
    "        END POSTCONTENT",
    "        POSTCATEGORIES",
    '            PREFIX "Filed under "',
    "        END POSTCATEGORIES",
    "        POSTTAGS",
    '            PREFIX "Tagged "',
    "        END POSTTAGS",
    "        POSTNAV",
    "        END POSTNAV",
  ].join("\n");

  it("renders the current post from the post snapshot", () => {
    const source = page(body);
    const result = compile(source, { liveSnapshots: { post: [postRow] } });
    expect(errors(source, { liveSnapshots: { post: [postRow] } })).toEqual([]);
    expect(result.html).toContain("Hello World");
    expect(result.html).toContain("Published 1 December 2026");
    expect(result.html).toContain("By Sam");
    expect(result.html).toContain("images/hello.jpg");
    expect(result.html).toContain("A hello sign");
    expect(result.html).toContain("A short summary.");
    expect(result.html).toContain("The full post text.");
    expect(result.html).toContain("Filed under News, Guides");
    expect(result.html).toContain("Tagged intro, welcome");
    expect(result.html).toContain("Earlier Post");
    expect(result.html).toContain("/posts/earlier");
    expect(result.html).toContain("Later Post");
    expect(result.html).toContain("/posts/later");
  });

  it("rejects an unknown prop and a bad LEVEL", () => {
    const unknown = page(
      "        POSTTITLE\n            COLOUR \"red\"\n        END POSTTITLE",
    );
    expect(errors(unknown).map((d) => d.code)).toContain("KL3178");
    const badLevel = page(
      "        POSTTITLE\n            LEVEL \"9\"\n        END POSTTITLE",
    );
    expect(errors(badLevel).map((d) => d.code)).toContain("KL3178");
  });
});

describe("comments", () => {
  const commentRows = [
    {
      id: "1",
      author: "Ana",
      body: "First!",
      date: "2026-12-02",
      date_label: "2 December 2026",
      post_slug: "hello",
      post_title: "Hello World",
      url: "/posts/hello",
    },
    {
      id: "2",
      author: "Ben",
      body: "Great read.",
      date: "2026-12-03",
      date_label: "3 December 2026",
      post_slug: "hello",
      post_title: "Hello World",
      url: "/posts/hello",
    },
  ];

  it("renders approved comments from the comments snapshot", () => {
    const source = page("        COMMENTS\n        END COMMENTS");
    const result = compile(source, {
      liveSnapshots: { comments: commentRows },
    });
    expect(errors(source, { liveSnapshots: { comments: commentRows } })).toEqual([]);
    expect(result.html).toContain("Ana");
    expect(result.html).toContain("First!");
    expect(result.html).toContain("Ben");
    expect(result.html).toContain("Great read.");
  });

  it("latest comments are newest first and respect LIMIT", () => {
    const source = page(
      "        LATESTCOMMENTS\n            LIMIT \"1\"\n        END LATESTCOMMENTS",
    );
    const result = compile(source, {
      liveSnapshots: { comments: commentRows },
    });
    expect(result.html).toContain("Ben on Hello World");
    expect(result.html).not.toContain("First!");
  });

  it("rejects an out-of-range LIMIT", () => {
    const source = page(
      "        COMMENTS\n            LIMIT \"0\"\n        END COMMENTS",
    );
    expect(errors(source).map((d) => d.code)).toContain("KL3178");
  });

  it("comment form renders name, email, comment and submit", () => {
    const source = page(
      [
        "        COMMENTFORM",
        '            ACTION "https://example.com/api/comments"',
        "        END COMMENTFORM",
      ].join("\n"),
    );
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("Leave a comment");
    expect(result.html).toContain("Your name");
    expect(result.html).toContain("Email address");
    expect(result.html).toContain("Post comment");
    expect(result.html).toContain("https://example.com/api/comments");
  });
});

describe("site blocks", () => {
  it("login/out renders both links by default and honours MODE", () => {
    const both = compile(page("        LOGINOUT\n        END LOGINOUT"));
    expect(both.html).toContain("Log in");
    expect(both.html).toContain("Log out");
    const loginOnly = compile(
      page('        LOGINOUT\n            MODE "login"\n        END LOGINOUT'),
    );
    expect(loginOnly.html).toContain("Log in");
    expect(loginOnly.html).not.toContain("Log out");
  });

  it("page list links project pages, empty note without them", () => {
    const source = page("        PAGELIST\n        END PAGELIST");
    const withPages = compile(source, {
      expand: {
        pages: [
          { file: "index.kelik", path: "index.html", label: "Home" },
          { file: "about.kelik", path: "about.html", label: "About" },
        ],
        pagePath: "about.html",
      },
    });
    expect(withPages.html).toContain("Home");
    expect(withPages.html).toContain("About");
    const without = compile(source);
    expect(errors(source)).toEqual([]);
    expect(without.html).toContain("Page list appears here");
    expect(
      without.diagnostics.filter((d) => d.code === "KL3039"),
    ).toEqual([]);
  });

  it("archives, categories and tag cloud render snapshot rows", () => {
    const source = page(
      [
        "        ARCHIVES",
        "        END ARCHIVES",
        "        CATEGORIES",
        "        END CATEGORIES",
        "        TAGCLOUD",
        "        END TAGCLOUD",
      ].join("\n"),
    );
    const options = {
      liveSnapshots: {
        archives: [
          { label: "December 2026", url: "/archives/2026-12", count: "3", date: "2026-12-01" },
        ],
        categories: [
          { name: "Guides", slug: "guides", url: "/categories/guides", count: "4" },
        ],
        tags: [{ name: "intro", slug: "intro", url: "/tags/intro", count: "2" }],
      },
    };
    const result = compile(source, options);
    expect(errors(source, options)).toEqual([]);
    expect(result.html).toContain("December 2026 (3)");
    expect(result.html).toContain("Guides (4)");
    expect(result.html).toContain("/tags/intro");
  });

  it("calendar renders the named month deterministically", () => {
    // 1 December 2026 is a Tuesday; Monday-first means one blank
    // cell before day 1, and the month has 31 days.
    const source = page(
      '        CALENDAR\n            MONTH "2026-12"\n        END CALENDAR',
    );
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("December 2026");
    expect(result.html).toContain(">Mon<");
    expect(result.html).toContain(">31<");
    expect(result.html).not.toContain(">32<");
    const bad = page('        CALENDAR\n            MONTH "Dec 2026"\n        END CALENDAR');
    expect(errors(bad).map((d) => d.code)).toContain("KL3178");
  });

  it("RSS renders a subscribe link plus feed snapshot entries", () => {
    const source = page(
      '        RSS\n            URL "blog.xml"\n        END RSS',
    );
    const options = {
      liveSnapshots: {
        feed: [
          {
            title: "Hello World",
            url: "/posts/hello",
            date: "2026-12-01",
            date_label: "1 December 2026",
          },
        ],
      },
    };
    const result = compile(source, options);
    expect(errors(source, options)).toEqual([]);
    expect(result.html).toContain("Subscribe via RSS");
    expect(result.html).toContain('href="blog.xml"');
    expect(result.html).toContain("Hello World");
    // No rows: subscribe link still renders, no invented entries.
    const empty = compile(source);
    expect(empty.html).toContain("Subscribe via RSS");
    expect(empty.html).not.toContain("Hello World");
  });

  it("avatar renders an image, or initials without one", () => {
    const withImage = compile(
      page(
        [
          "        AVATAR",
          '            SOURCE "images/sam.jpg"',
          '            ALT "Portrait of Sam"',
          '            NAME "Sam Taylor"',
          "        END AVATAR",
        ].join("\n"),
      ),
    );
    expect(withImage.html).toContain("images/sam.jpg");
    expect(withImage.html).toContain("Portrait of Sam");
    expect(withImage.html).toContain("Sam Taylor");

    const initials = compile(
      page('        AVATAR\n            NAME "Sam Taylor"\n        END AVATAR'),
    );
    expect(initials.html).toContain("ST");
    expect(initials.html).toContain("Sam Taylor");

    const neither = page("        AVATAR\n        END AVATAR");
    expect(errors(neither).map((d) => d.code)).toContain("KL3178");
  });
});

describe("template part and extension component", () => {
  it("template part inlines the named partial", () => {
    const source = page('        TEMPLATEPART "header"');
    const options = {
      expand: {
        resolveInclude: (path: string) =>
          path === "partials/header.kelik"
            ? { source: 'P "Shared header."\n', file: path }
            : null,
      },
    };
    const result = compile(source, options);
    expect(errors(source, options)).toEqual([]);
    expect(result.html).toContain("Shared header.");
  });

  it("missing template part is a visible placeholder plus KL3178 warning", () => {
    const source = page('        TEMPLATEPART "header"');
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("partials/header.kelik");
    expect(
      result.diagnostics.filter((d) => d.code === "KL3178"),
    ).toHaveLength(1);
  });

  it("extension component expands a declared component with props", () => {
    const source = [
      'PAGE "T"',
      "HEAD",
      '    TITLE "T"',
      "END HEAD",
      'COMPONENT "Badge"',
      '    PROP "label" TEXT REQUIRED',
      '    P "{{label}}"',
      "END COMPONENT",
      "BODY",
      "    MAIN",
      '        H1 "T"',
      '        EXTENSION "Badge"',
      '            label "New"',
      "        END EXTENSION",
      "    END MAIN",
      "END BODY",
      "END PAGE",
      "",
    ].join("\n");
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("New");
  });

  it("missing extension component is a visible placeholder plus KL3178 warning", () => {
    const source = page(
      '        EXTENSION "YourComponent"\n        END EXTENSION',
    );
    const result = compile(source);
    expect(errors(source)).toEqual([]);
    expect(result.html).toContain("YourComponent");
    expect(
      result.diagnostics.filter((d) => d.code === "KL3178"),
    ).toHaveLength(1);
  });
});

describe("QUERY built-in sources", () => {
  it("validates placeholders against the new sources", () => {
    const source = page(
      [
        '        QUERY "categories" SORT "title" ORDER "asc"',
        "            TEMPLATE",
        '                LINK',
        '                    TEXT "{name} ({count})"',
        '                    URL "{url}"',
        "                END LINK",
        "            END TEMPLATE",
        "        END QUERY",
      ].join("\n"),
    );
    const options = {
      liveSnapshots: {
        categories: [
          { name: "Guides", slug: "guides", url: "/categories/guides", count: "4" },
        ],
      },
    };
    const result = compile(source, options);
    expect(errors(source, options)).toEqual([]);
    expect(result.html).toContain("Guides (4)");
  });

  it("unknown field and unknown source still error", () => {
    const badField = page(
      [
        '        QUERY "comments"',
        "            TEMPLATE",
        '                P "{nope}"',
        "            END TEMPLATE",
        "        END QUERY",
      ].join("\n"),
    );
    expect(errors(badField).map((d) => d.code)).toContain("KL3122");
    const badSource = page(
      [
        '        QUERY "nope"',
        "            TEMPLATE",
        '                P "{title}"',
        "            END TEMPLATE",
        "        END QUERY",
      ].join("\n"),
    );
    expect(errors(badSource).map((d) => d.code)).toContain("KL3121");
  });
});

describe("print and format round-trips", () => {
  const source = page(
    [
      "        POSTTITLE",
      '            LEVEL "2"',
      '            FALLBACK "Your post title"',
      "        END POSTTITLE",
      "        FOOTNOTES",
      '            NOTE "A source."',
      "        END FOOTNOTES",
      "        PAGEBREAK",
      '        TEMPLATEPART "header"',
      '        EXTENSION "YourComponent"',
      "        END EXTENSION",
      "        COMMENTS",
      '            LIMIT "20"',
      "        END COMMENTS",
    ].join("\n"),
  );

  it("printer keeps the authored construct form", () => {
    const { ast, diagnostics } = parse(source);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(ast).not.toBeNull();
    const printed = print(ast as NonNullable<typeof ast>);
    expect(printed).toContain("POSTTITLE");
    expect(printed).toContain("END POSTTITLE");
    expect(printed).toContain('NOTE "A source."');
    expect(printed).toContain("PAGEBREAK");
    expect(printed).toContain('TEMPLATEPART "header"');
    expect(printed).toContain('EXTENSION "YourComponent"');
    expect(printed).toContain("END COMMENTS");
    const reparsed = parse(printed);
    expect(reparsed.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(canonicalize(reparsed.ast as NonNullable<typeof reparsed.ast>)).toEqual(
      canonicalize(ast as NonNullable<typeof ast>),
    );
  });

  it("formatter is idempotent and keeps END labels", () => {
    const once = formatSource(source);
    const twice = formatSource(once.output);
    expect(twice.output).toBe(once.output);
    expect(once.output).toContain("END POSTTITLE");
    expect(once.output).toContain("END COMMENTS");
    expect(errors(once.output)).toEqual([]);
  });
});
