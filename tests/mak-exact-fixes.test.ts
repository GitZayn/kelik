import { describe, it, expect } from "vitest";
import { compile } from "../src/index.js";

// Regressions found comparing the MAK Driving School build against
// the live site (desktop + mobile screenshots).
const src = `// kelik: 3.20
PAGE "T"
  HEAD
    TITLE "T"
    FAVICON "assets/logo.png"
  END HEAD
  BODY
    SECTION
      MAPADDRESS "Meadway, Birmingham B33 8NP"
      H1 "Hi"
      IMAGE
        SOURCE "assets/logo.png"
        ALT "Logo"
        WIDTH "180"
        HEIGHT "72"
      END IMAGE
      FORM "Enquiry"
        ACTION "web3forms"
        INPUT
          TYPE "TEXT"
          NAME "availability_time"
          LABEL "Preferred Availability Time *"
          REQUIRED TRUE
        END
        INPUT
          TYPE "TEXT"
          NAME "test_booked"
        END
        BUTTON
          TEXT "Send"
          ACTION "SUBMIT_FORM"
        END
      END
    END SECTION
  END BODY
END PAGE
`;

describe("MAK exact fixes", () => {
  it("emits favicon, map CSS without a carousel, px units and field labels", () => {
    const r = compile(src);
    expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(r.html).toContain('<link rel="icon" href="assets/logo.png">');
    // .k-map styling must not depend on a CAROUSEL being present.
    expect(r.html).toContain(".k-map iframe");
    // Unitless WIDTH/HEIGHT become valid CSS lengths.
    expect(r.html).toContain("width:180px");
    expect(r.html).not.toContain("width:180;");
    // LABEL is the visible label; NAME stays the submission key.
    expect(r.html).toContain(">Preferred Availability Time *</label>");
    expect(r.html).toContain('name="availability_time"');
    // Without LABEL the name is humanised, never shown raw.
    expect(r.html).toContain(">Test booked</label>");
    expect(r.html).not.toContain(">test_booked</label>");
  });
});
