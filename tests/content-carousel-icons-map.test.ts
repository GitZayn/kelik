import { describe, it, expect } from "vitest";
import { compile } from "../src/index.js";

const src = `// kelik: 3.20
PAGE "T"
  HEAD
    TITLE "T"
  END HEAD
  BODY
    SECTION
      MAPADDRESS "Meadway, Birmingham B33 8NP"
      H1 "Hi"
      CAROUSEL
        VISIBLE "3"
        DIV
          H2 "Card one"
          P "First"
        END
        DIV
          H2 "Card two"
          P "Second"
        END
      END
      LINK
        TEXT "Facebook"
        ICON "facebook"
        ICONONLY TRUE
        URL "https://facebook.com/"
      END
    END SECTION
  END BODY
END PAGE
`;

describe("content carousel, social icons, map", () => {
  it("compiles DIV slides, inline SVG icon and map embed", () => {
    const r = compile(src);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.html).toContain("car-slide");
    expect(r.html).toContain("Card one");
    expect(r.html).toContain("k-soc");
    expect(r.html).toContain('aria-label="Facebook"');
    expect(r.html).toContain("google.com/maps?q=");
  });
});
